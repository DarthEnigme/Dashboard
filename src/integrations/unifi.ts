import { z } from "zod";
import type { WidgetField } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect, type Session } from "./client";
import { applianceSettings, urlField, selfSigned } from "./common";

const schema = applianceSettings.extend({
  username: z.string().min(1),
  password: z.string().min(1),
  site: z.string().default("default"),
});
type Cfg = z.infer<typeof schema>;

export interface UnifiHealth {
  subsystem: string;
  status?: string;
  num_user?: number;
  num_adopted?: number;
  num_disconnected?: number;
  latency?: number;
  wan_ip?: string;
}

export function parseUnifi(health: UnifiHealth[]): WidgetField[] {
  const by = (s: string) => health.find((h) => h.subsystem === s);
  const clients = (by("wlan")?.num_user ?? 0) + (by("lan")?.num_user ?? 0);
  const adopted = health.reduce((a, h) => a + (h.num_adopted ?? 0), 0);
  const offline = health.reduce((a, h) => a + (h.num_disconnected ?? 0), 0);
  const wan = by("wan")?.status;
  const latency = by("www")?.latency;
  return [
    { label: "Clients", value: clients },
    { label: "Devices", value: `${adopted - offline} / ${adopted}`, status: offline ? "warn" : "ok" },
    { label: "WAN", value: wan === "ok" ? "Up" : wan ?? "–", status: wan === "ok" ? "ok" : "error" },
    ...(latency !== undefined ? [{ label: "Latency", value: `${latency} ms` }] : []),
  ];
}

/** A cookie session; UniFi OS consoles (UDM, Cloud Key Gen2+) proxy the Network app under /proxy/network. */
const session = (cfg: Cfg): Session => ({
  key: `${cfg.username}|${cfg.password}`,
  async login(c) {
    const init = { method: "POST", json: { username: cfg.username, password: cfg.password, remember: true } };
    let res = await c.fetch("/api/auth/login", init);
    let basePath = "/proxy/network";
    if (res.status === 404 || res.status === 405) {
      await res.body?.cancel();
      res = await c.fetch("/api/login", init); // classic controller
      basePath = "";
    }
    await res.body?.cancel();
    if (!res.ok) throw new Error(res.status === 400 || res.status === 401 ? "UniFi rejected the login" : `HTTP ${res.status} from UniFi login`);
    const cookie = res.headers
      .getSetCookie()
      .map((x) => x.split(";")[0])
      .join("; ");
    const csrf = res.headers.get("x-csrf-token");
    return { headers: { Cookie: cookie, ...(csrf ? { "X-CSRF-Token": csrf } : {}) }, basePath };
  },
});

export const unifi = defineIntegration<typeof schema>({
  type: "unifi",
  label: msg("UniFi Network"),
  category: "network",
  description: msg("Clients, devices online, WAN, latency"),
  icon: "unifi",
  aliases: ["UniFi OS", "UDM", "Cloud Key"],
  detect: { ports: [8443, 443], images: ["unifi-network-application", "jacobalberty/unifi"] },
  stability: "stable",
  fields: [
    urlField("https://unifi.local"),
    { key: "username", label: "Local account username" },
    { key: "password", label: "Password", secret: true },
    { key: "site", label: "Site", placeholder: "default" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const health = await connect(cfg, { signal, session: session(cfg) }).json<{ data: UnifiHealth[] }>(`/api/s/${encodeURIComponent(cfg.site)}/stat/health`);
    return parseUnifi(health.data);
  },
});
