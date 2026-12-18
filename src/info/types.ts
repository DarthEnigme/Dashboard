import type { z } from "zod";
import type { FieldSpec } from "@/integrations/fields";
import type { Quote } from "@/lib/stocks/yahoo";

/** What the editor shows about an info bar widget: JSON-safe, served at /api/info. */
export interface InfoWidgetInfo {
  /** `type` in widgets.yaml. */
  type: string;
  /** Name shown to people (English, wrapped in msg() so it gets translated where shown). */
  label: string;
  /**
   * The editor's form: one field per schema key, saying how to show it. `secret: true` fields are
   * masked before the config reaches the browser. What is required, which switches are on by
   * default and an enum's options come from the schema (defineInfoWidget fills them in).
   */
  fields: FieldSpec[];
}

/**
 * An info bar widget: its form next to its schema and, for data the browser can't get on its own,
 * the server fetch behind /api/info/[index]. One per `type`; the registry is index.ts.
 */
export interface InfoWidgetDefinition<C extends z.ZodTypeAny = z.ZodTypeAny, D = unknown> extends InfoWidgetInfo {
  /** The widget's settings (`type` and `visible` are the config file's). Checked before a save. */
  schema: C;
  /** Fetched on the server and cached for `ttlMs`; without it the widget renders in the browser. */
  server?: { ttlMs: number; fetch(config: z.infer<C>): Promise<D> };
}

export interface WeatherData {
  label?: string;
  temp: number;
  high: number;
  low: number;
  wind: number;
  code: number;
  isDay: boolean;
  units: "metric" | "imperial";
}

export interface ResourcesData {
  cpu: number; // 0-1
  mem: { used: number; total: number };
  disks: { mount: string; used: number; total: number }[];
  temp: number | null; // °C
  uptime: number; // seconds
}

export type { Quote };

export interface MarketsData {
  quotes: Quote[];
  errors: string[];
}

/** Labelled numbers (Prometheus queries). */
export interface StatsData {
  label?: string;
  stats: { label: string; value: string | number; status?: "ok" | "warn" | "error" }[];
}

export interface CurrencyData {
  base: string;
  date: string;
  rates: { symbol: string; rate: number }[];
}
