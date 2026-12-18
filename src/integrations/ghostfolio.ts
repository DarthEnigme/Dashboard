import { z } from "zod";
import type { WidgetField } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect, type Session } from "./client";
import { httpSettings, urlField, selfSigned } from "./common";

const schema = httpSettings.extend({
  /** The security token shown in Ghostfolio's account settings. */
  token: z.string().min(1),
  currency: z.string().optional(),
});

export interface GhostfolioPerformance {
  performance: {
    currentNetWorth?: number;
    currentValueInBaseCurrency?: number;
    currentValue?: number;
    netPerformancePercentage?: number;
    netPerformancePercentageWithCurrencyEffect?: number;
  };
}

const pctOf = (p: GhostfolioPerformance["performance"]) =>
  (p.netPerformancePercentageWithCurrencyEffect ?? p.netPerformancePercentage ?? 0) * 100;

const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

export function parseGhostfolio(today: GhostfolioPerformance, max: GhostfolioPerformance, currency?: string): WidgetField[] {
  const worth = today.performance.currentNetWorth ?? today.performance.currentValueInBaseCurrency ?? today.performance.currentValue ?? 0;
  const value = currency
    ? new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(worth)
    : Math.round(worth).toLocaleString("en-US");
  const d = pctOf(today.performance);
  const t = pctOf(max.performance);
  return [
    { label: "Net worth", value },
    { label: "Today", value: signed(d), status: d < 0 ? "error" : "ok" },
    { label: "Total return", value: signed(t), status: t < 0 ? "error" : "ok" },
  ];
}

/** The security token buys a JWT, kept for an hour. */
const session = (token: string): Session => ({
  key: token,
  async login(c) {
    const { authToken } = await c.json<{ authToken: string }>("/api/v1/auth/anonymous", { method: "POST", json: { accessToken: token } });
    return { headers: { Authorization: `Bearer ${authToken}` }, expiresAt: Date.now() + 60 * 60_000 };
  },
});

export const ghostfolio = defineIntegration<typeof schema>({
  type: "ghostfolio",
  label: msg("Ghostfolio"),
  category: "finance",
  description: msg("Net worth, today, total return"),
  icon: "ghostfolio",
  docs: "https://github.com/ghostfolio/ghostfolio",
  detect: { ports: [3333], images: ["ghostfolio/ghostfolio"] },
  stability: "experimental",
  fields: [
    urlField("https://ghostfolio.local"),
    { key: "token", label: "Security token", secret: true },
    { key: "currency", label: "Base currency", placeholder: "USD" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, session: session(cfg.token) });
    const perf = (range: string) => c.json<GhostfolioPerformance>(`/api/v2/portfolio/performance?range=${range}`);
    const [today, max] = await Promise.all([perf("1d"), perf("max")]);
    return parseGhostfolio(today, max, cfg.currency);
  },
});
