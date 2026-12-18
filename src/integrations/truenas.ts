import { z } from "zod";
import type { WidgetField, WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { bytes, duration, pct } from "./format";
import { msg } from "@/i18n";
import { connect } from "./client";
import { httpSettings, urlField, selfSigned, keyField } from "./common";

const schema = httpSettings.extend({
  /** API key (user menu → API Keys). */
  key: z.string().min(1),
});

export interface TruenasPool {
  name: string;
  status: string;
  healthy: boolean;
  size?: number;
  allocated?: number;
}
export interface TruenasAlert {
  level: string;
  dismissed: boolean;
}

export function parseTruenas(pools: TruenasPool[], alerts: TruenasAlert[], uptimeSeconds?: number): WidgetResult {
  const healthy = pools.filter((p) => p.healthy).length;
  const active = alerts.filter((a) => !a.dismissed);
  const critical = active.some((a) => /CRITICAL|ERROR|ALERT|EMERGENCY/.test(a.level));
  const fields: WidgetField[] = [
    { label: "Pools", value: `${healthy} / ${pools.length}`, status: healthy < pools.length ? "error" : "ok" },
    { label: "Alerts", value: active.length, status: critical ? "error" : active.length ? "warn" : "ok" },
  ];
  const used = pools.reduce((a, p) => a + (p.allocated ?? 0), 0);
  const total = pools.reduce((a, p) => a + (p.size ?? 0), 0);
  if (total) fields.push({ label: "Used", value: pct(used / total), status: used / total > 0.9 ? "error" : used / total > 0.8 ? "warn" : "ok" });
  if (uptimeSeconds) fields.push({ label: "Uptime", value: duration(uptimeSeconds) });
  return {
    fields,
    list: pools.map((p) => ({
      label: p.name,
      value: p.size ? `${bytes(p.allocated ?? 0)} / ${bytes(p.size)} · ${p.status}` : p.status,
      status: p.healthy ? undefined : "error",
    })),
  };
}

/** TrueNAS SCALE REST API v2.0 (deprecated upstream in 25.x in favour of JSON-RPC, still served). */
export const truenas = defineIntegration<typeof schema>({
  type: "truenas",
  label: msg("TrueNAS SCALE"),
  category: "storage",
  description: msg("Pool health and usage, alerts, uptime; pool list on large tiles"),
  icon: "truenas-scale",
  aliases: ["TrueNAS SCALE"],
  docs: "https://www.truenas.com/docs/api/",
  stability: "experimental",
  fields: [
    urlField("https://truenas.local"),
    keyField("API key"),
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "bearer", token: cfg.key } });
    const get = <T,>(path: string) => c.json<T>(`/api/v2.0/${path}`);
    const [pools, alerts, info] = await Promise.all([
      get<TruenasPool[]>("pool"),
      get<TruenasAlert[]>("alert/list"),
      get<{ uptime_seconds?: number }>("system/info").catch(() => ({ uptime_seconds: undefined })),
    ]);
    return parseTruenas(pools, alerts, info.uptime_seconds);
  },
});
