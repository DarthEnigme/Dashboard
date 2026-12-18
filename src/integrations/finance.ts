import { z } from "zod";
import { loadConfig } from "@/lib/config/load";
import { summarize, type Summary } from "@/lib/finance/aggregate";
import { allForSummary, listCategories } from "@/lib/finance/store";
import { ratesForSummary } from "@/lib/finance/rates";
import { money } from "@/lib/finance/format";
import type { WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";

const schema = z.object({
  /** This month or this year. */
  period: z.enum(["month", "year"]).default("month"),
  /** Main chart on wide and large tiles. */
  chart: z.enum(["donut", "sankey"]).default("donut"),
});

export function financeResult(s: Summary, main: "donut" | "sankey" = "donut"): WidgetResult {
  return {
    fields: [
      { label: "Spent", value: money(s.expense, s.currency) },
      { label: "Income", value: money(s.income, s.currency) },
      { label: s.period.label, value: money(s.net, s.currency, true), status: s.net < 0 ? "error" : "ok" },
    ],
    charts: { currency: s.currency, donut: s.categories, bars: s.months, balance: s.balance, flow: s.flow, main },
  };
}

/** Reads Dashboard's own finance tracker (no external service). */
export const finance = defineIntegration<typeof schema>({
  type: "finance",
  label: msg("Finance tracker"),
  category: "finance",
  description: msg("Dashboard's own finance tracker: totals, category donut or money flow, monthly bars, balance (by tile size)"),
  icon: "mdi-cash",
  stability: "stable",
  fields: [
    { key: "period", label: "Period", kind: "select", options: ["month", "year"], help: "Data comes from the Finance page (signed-in users only by default)." },
    { key: "chart", label: "Main chart", kind: "select", options: ["donut", "sankey"], help: "Wide and large tiles: spending by category, or the money flow from income to spending." },
  ],
  schema,
  async fetch(cfg) {
    const now = new Date().toISOString();
    const period = cfg.period === "year" ? now.slice(0, 4) : now.slice(0, 7);
    const currency = loadConfig().settings.finance.currency;
    return financeResult(summarize(allForSummary(), listCategories(), period, currency, (await ratesForSummary(currency))?.rates), cfg.chart);
  },
});
