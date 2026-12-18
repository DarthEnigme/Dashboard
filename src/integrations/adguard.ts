import { z } from "zod";
import type { WidgetField } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect } from "./client";
import { httpSettings, urlField, selfSigned, optionalLogin } from "./common";

const schema = httpSettings.extend({
  username: z.string().optional(),
  password: z.string().optional(),
});

export interface AdGuardStats {
  num_dns_queries: number;
  num_blocked_filtering: number;
  num_replaced_safebrowsing?: number;
  num_replaced_parental?: number;
  avg_processing_time: number; // seconds
}

export function parseAdGuard(s: AdGuardStats): WidgetField[] {
  const blocked = s.num_blocked_filtering + (s.num_replaced_safebrowsing ?? 0) + (s.num_replaced_parental ?? 0);
  const pct = s.num_dns_queries ? (blocked / s.num_dns_queries) * 100 : 0;
  return [
    { label: "Queries", value: s.num_dns_queries.toLocaleString("en-US") },
    { label: "Blocked", value: blocked.toLocaleString("en-US") },
    { label: "Blocked %", value: `${pct.toFixed(1)}%` },
    { label: "Latency", value: `${(s.avg_processing_time * 1000).toFixed(1)} ms` },
  ];
}

export const adguard = defineIntegration<typeof schema>({
  type: "adguard",
  label: msg("AdGuard Home"),
  category: "network",
  description: msg("Queries, blocked, % blocked, latency"),
  icon: "adguard-home",
  docs: "https://github.com/AdguardTeam/AdGuardHome/tree/master/openapi",
  detect: { ports: [3000, 80], images: ["adguard/adguardhome"] },
  stability: "stable",
  fields: [
    urlField("http://adguard.local:3000"),
    ...optionalLogin,
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "basic", username: cfg.username, password: cfg.password } });
    return parseAdGuard(await c.json<AdGuardStats>("/control/stats"));
  },
});
