import { z } from "zod";
import { history } from "@/lib/stocks/service";
import { SYMBOL } from "@/lib/stocks/types";
import { daysBefore, localDay } from "@/lib/day";
import type { WidgetField, WidgetSpark } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";

const schema = z.object({
  /** Yahoo Finance symbols: shares, funds, indexes, currencies. */
  symbols: z
    .union([z.array(z.string()), z.string()])
    .transform((v) => (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim().toUpperCase()).filter((s) => SYMBOL.test(s)))
    .refine((v) => v.length > 0, "Give at least one symbol"),
});

const price = (n: number, currency: string) => `${n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 0 : 2 })} ${currency}`.trim();
const pct = (n: number | null) => (n === null ? "–" : `${n > 0 ? "+" : ""}${n.toFixed(2)} %`);

/** Prices of a few symbols (public market data, nobody's portfolio): today's change, and their last month as a trend line. */
export const stocks = defineIntegration<typeof schema>({
  type: "stocks",
  label: msg("Stock prices"),
  category: "finance",
  description: msg("Latest prices and the day's change of Yahoo Finance symbols, with sparklines"),
  icon: "mdi-chart-line",
  aliases: ["Yahoo Finance", "Shares"],
  stability: "stable",
  fields: [{ key: "symbols", label: "Symbols", kind: "list", placeholder: "AAPL, MC.PA, ^GSPC, EURUSD=X", help: "Yahoo Finance symbols. Public prices, the same for everyone: portfolios stay in the Stocks app." }],
  schema,
  async fetch(cfg) {
    const from = daysBefore(localDay(), 31);
    const quotes = await Promise.all(cfg.symbols.slice(0, 12).map((s) => history(s, from).then((h) => ({ s, h })).catch(() => ({ s, h: undefined }))));
    const fields: WidgetField[] = quotes.map(({ s, h }) =>
      h ? { label: s, value: `${price(h.price, h.currency)} · ${pct(h.change)}`, status: h.change === null || h.change >= 0 ? "ok" : "error", raw: h.price, href: `/stocks/${encodeURIComponent(s)}` } : { label: s, value: "no data", status: "warn" },
    );
    const sparks: WidgetSpark[] = quotes.flatMap(({ s, h }) => (h && h.closes.length > 1 ? [{ label: s, values: h.closes, current: price(h.price, h.currency) }] : []));
    return { fields: fields.slice(0, 4), list: fields, sparks };
  },
});
