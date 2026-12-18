import { z } from "zod";
import type { WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { bytes, loadStatus, pct } from "./format";
import { msg } from "@/i18n";
import { connect, type HttpClient, type Session } from "./client";
import { httpSettings, urlField, selfSigned } from "./common";

const schema = httpSettings.extend({
  username: z.string().min(1),
  password: z.string().min(1),
});
type Cfg = z.infer<typeof schema>;

interface SynoResponse<T> {
  success: boolean;
  data?: T;
  error?: { code: number };
}

export interface SynoUtilization {
  cpu: { user_load: number; system_load: number; other_load: number };
  memory: { real_usage: number };
}
export interface SynoVolume {
  vol_path: string;
  status: string;
  size: { total: string; used: string };
}

export function parseSynology(util: SynoUtilization, volumes: SynoVolume[]): WidgetResult {
  const cpu = (util.cpu.user_load + util.cpu.system_load + util.cpu.other_load) / 100;
  const mem = util.memory.real_usage / 100;
  const total = volumes.reduce((a, v) => a + Number(v.size.total), 0);
  const used = volumes.reduce((a, v) => a + Number(v.size.used), 0);
  const bad = volumes.filter((v) => v.status !== "normal");
  return {
    fields: [
      { label: "CPU", value: pct(cpu), status: loadStatus(cpu) },
      { label: "RAM", value: pct(mem), status: loadStatus(mem) },
      ...(total ? [{ label: "Storage", value: pct(used / total), status: loadStatus(used / total) }] : []),
      { label: "Volumes", value: bad.length ? `${bad.length} degraded` : "OK", status: bad.length ? ("error" as const) : ("ok" as const) },
    ],
    list: volumes.map((v) => ({
      label: v.vol_path,
      value: `${bytes(Number(v.size.used))} / ${bytes(Number(v.size.total))} · ${v.status}`,
      status: v.status === "normal" ? undefined : "error",
    })),
  };
}

/** Session expired / not logged in (DSM error codes 106, 107, 119). */
const SESSION_ERRORS = new Set([106, 107, 119]);

/** DSM sessions: a sid in the query; an expired one is reported in the body, not by status. */
const session = (cfg: Cfg): Session => ({
  key: `${cfg.username}|${cfg.password}`,
  async login(c) {
    const q = new URLSearchParams({ api: "SYNO.API.Auth", version: "6", method: "login", account: cfg.username, passwd: cfg.password, session: "Dashboard", format: "sid" });
    const r = await c.json<SynoResponse<{ sid: string }>>(`/webapi/auth.cgi?${q}`);
    if (!r.success || !r.data) {
      const code = r.error?.code;
      throw new Error(code === 403 || code === 406 ? "DSM requires 2-step verification for this account" : `DSM login failed (code ${code})`);
    }
    return { query: { _sid: r.data.sid } };
  },
  expired: async (res) => SESSION_ERRORS.has(((await res.clone().json().catch(() => ({}))) as SynoResponse<unknown>).error?.code ?? 0),
});

async function call<T>(c: HttpClient, api: string, method: string, version = 1): Promise<T> {
  const r = await c.json<SynoResponse<T>>(`/webapi/entry.cgi?${new URLSearchParams({ api, version: String(version), method })}`);
  if (r.success && r.data) return r.data;
  throw new Error(`DSM ${api} failed (code ${r.error?.code})`);
}

export const synology = defineIntegration<typeof schema>({
  type: "synology",
  label: msg("Synology DSM"),
  category: "storage",
  description: msg("CPU, RAM, storage, volume status"),
  icon: "synology",
  aliases: ["DSM", "NAS"],
  detect: { ports: [5000, 5001] },
  stability: "experimental",
  fields: [
    urlField("https://nas.local:5001"),
    { key: "username", label: "Username", help: "Use an account without 2-step verification." },
    { key: "password", label: "Password", secret: true },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, session: session(cfg) });
    const [util, storage] = await Promise.all([
      call<SynoUtilization>(c, "SYNO.Core.System.Utilization", "get"),
      call<{ volumes: SynoVolume[] }>(c, "SYNO.Storage.CGI.Storage", "load_info"),
    ]);
    return parseSynology(util, storage.volumes ?? []);
  },
});
