import { z } from "zod";
import type { WidgetField } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect, type Session } from "./client";
import { httpSettings, urlField, selfSigned } from "./common";

const schema = httpSettings.extend({
  /** v6: the web/app password. v5: the API token. */
  key: z.string().optional(),
  version: z.coerce.number().int().min(5).max(6).default(6),
});

export interface PiholeV6Summary {
  queries: { total: number; blocked: number; percent_blocked: number };
  clients: { active: number; total: number };
}

export interface PiholeV5Summary {
  dns_queries_today: number;
  ads_blocked_today: number;
  ads_percentage_today: number;
  unique_clients: number;
}

const fields = (total: number, blocked: number, percent: number, clients: number): WidgetField[] => [
  { label: "Queries", value: total.toLocaleString("en-US") },
  { label: "Blocked", value: blocked.toLocaleString("en-US") },
  { label: "Blocked %", value: `${percent.toFixed(1)}%` },
  { label: "Clients", value: clients },
];

export const parsePiholeV6 = (s: PiholeV6Summary) =>
  fields(s.queries.total, s.queries.blocked, s.queries.percent_blocked, s.clients.active);

export const parsePiholeV5 = (s: PiholeV5Summary) =>
  fields(s.dns_queries_today, s.ads_blocked_today, Number(s.ads_percentage_today), s.unique_clients);

/** v6: sessions are limited, so one is reused until it expires. Pi-hole without a password needs none. */
const v6Session = (password: string | undefined): Session | undefined =>
  password
    ? {
        key: password,
        async login(c) {
          const r = await c.json<{ session: { valid: boolean; sid: string; validity: number } }>("/api/auth", { method: "POST", json: { password } });
          if (!r.session.valid) throw new Error("Pi-hole rejected the password");
          return { headers: { "X-FTL-SID": r.session.sid }, expiresAt: Date.now() + (r.session.validity - 30) * 1000 };
        },
      }
    : undefined;

export const pihole = defineIntegration<typeof schema>({
  type: "pihole",
  label: msg("Pi-hole"),
  category: "network",
  description: msg("Queries, blocked, % blocked, clients"),
  icon: "pi-hole",
  docs: "https://docs.pi-hole.net/api/",
  detect: { ports: [80], images: ["pihole/pihole"], paths: ["/admin/"] },
  stability: "stable",
  fields: [
    urlField("http://pi.hole"),
    { key: "key", label: "Password (v6) / API token (v5)", secret: true },
    { key: "version", label: "Version", kind: "select", options: ["6", "5"] },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    if (cfg.version === 5) {
      const q = new URLSearchParams({ summaryRaw: "", ...(cfg.key ? { auth: cfg.key } : {}) });
      return parsePiholeV5(await connect(cfg, { signal }).json<PiholeV5Summary>(`/admin/api.php?${q}`));
    }
    return parsePiholeV6(await connect(cfg, { signal, session: v6Session(cfg.key) }).json<PiholeV6Summary>("/api/stats/summary"));
  },
});
