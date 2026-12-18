import type { z } from "zod";
import type { Flow } from "@/lib/finance/aggregate";
import type { FieldSpec } from "./fields";

export type FieldStatus = "ok" | "warn" | "error";

export interface WidgetField {
  label: string;
  value: string | number;
  status?: FieldStatus;
  /** List rows only: open this link (e.g. an RSS article). */
  href?: string;
  /** The number behind `value` when it is formatted (bytes, rates…), for history and thresholds. */
  raw?: number;
  /** Something with its own charts (Integration.series), e.g. a Proxmox guest; rows open them on the service page. */
  target?: string;
  /**
   * A one-tap action on this field (a Home Assistant light): runs `action` on `target` through
   * the service's actions, for people allowed to. `on` makes it a switch; without it, a button.
   */
  control?: { action: string; target: string; on?: boolean; label?: string };
}

/**
 * `fields` show on every tile; `list` rows (per-monitor detail…) only on large tiles,
 * unless `compactList` is set: then the list is the main content (calendar, RSS) and small
 * tiles show that many rows, wide tiles twice as many, tall and large tiles all of them.
 */
export interface WidgetResult {
  fields: WidgetField[];
  list?: WidgetField[];
  compactList?: number;
  /** Chart data (finance tile); which charts show depends on the tile size. */
  charts?: WidgetCharts;
  /** Small trend lines (metrics), oldest value first; shown on all but small tiles. */
  sparks?: WidgetSpark[];
  /** Pages embedded on the service detail page (e.g. Grafana panels). */
  embeds?: { title: string; url: string }[];
  /** Extra titled lists for the service page (nodes, storage, backups…). */
  sections?: { title: string; rows: WidgetField[] }[];
}

/** Time series for one target, as small multiples (each chart has one unit). */
export interface SeriesSet {
  charts: { title: string; unit?: string; x: number[]; series: { name: string; values: (number | null)[] }[] }[];
}

export interface WidgetSpark {
  label: string;
  values: number[];
  /** Pre-formatted latest value, shown next to the label. */
  current: string;
  /** Unit appended to hover values (e.g. "%"). */
  unit?: string;
  /** Fixed top of the y-scale (100 for percentages); otherwise the max of the data. */
  max?: number;
}

export interface WidgetCharts {
  currency: string;
  /** Spending by category; slot = palette slot 1–8, null = "Other". */
  donut?: { name: string; cents: number; slot: number | null; color?: string | null }[];
  /** Income and spending per month. */
  bars?: { month: string; income: number; expense: number }[];
  /** Running balance at month end. */
  balance?: { month: string; cents: number }[];
  /** Income → spending flow for the period (Sankey). */
  flow?: Flow;
  /** Main chart: the category donut (default) or the money-flow Sankey. */
  main?: "donut" | "sankey";
}

/** Something an admin can do to the service, e.g. restart a container or start a VM. */
export interface ServiceAction {
  id: string;
  label: string;
  /** Sub-resource the action applies to (e.g. a Proxmox guest); omitted for the service itself. */
  target?: string;
  targetLabel?: string;
  /** Disruptive (stop, hard reset): shown in red and confirmed more firmly. */
  danger?: boolean;
}

/**
 * The fixed set of groups integrations are sorted into (picker, README). Kept small on purpose:
 * a category is a shelf to browse, not a tag; "games" holds game servers and their panel.
 */
export const CATEGORIES = [
  "infrastructure", "storage", "network", "monitoring", "media", "downloads",
  "home", "security", "productivity", "finance", "dev", "games",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Hints for finding an instance of the service (catalog search, auto-detection). */
export interface Detection {
  /** Ports the service listens on by default. */
  ports?: number[];
  /** Text found in its Docker image names, e.g. "portainer/portainer" (no registry or tag needed). */
  images?: string[];
  /** URL paths that answer on it without credentials, e.g. "/api/health". */
  paths?: string[];
}

/** Everything about an integration but its code: what the editor, the catalog and the README show. */
export interface IntegrationMeta {
  /** `widget.type` in services.yaml. */
  type: string;
  /** Name shown to people (English, wrapped in msg() so it gets translated where shown). */
  label: string;
  category: Category;
  /** One line on what the tile shows (msg()). */
  description: string;
  /** Default icon, in the same form as a service's `icon:` (a dashboardicons.com name, mdi-…, si-…). */
  icon: string;
  /** Other products it works with or names people search for (Emby, Forgejo, Radarr…). */
  aliases?: string[];
  /** The upstream API or setup docs. */
  docs?: string;
  detect?: Detection;
  /** "stable": run against a live server. "experimental": written from the API docs, tested on recorded responses. */
  stability: "stable" | "experimental";
  /**
   * The editor's form: one field per schema key, saying how to show it. `secret: true` fields are
   * masked before the config reaches the editor; the first secret field's `help` is where to get
   * the key. What is required, which switches are on by default and an enum's options come from
   * the schema (defineIntegration fills them in: define.ts), so they aren't written here.
   */
  fields: FieldSpec[];
}

/** What a fetch is run for. */
export interface FetchContext {
  serviceName: string;
  /** Aborted when nobody waits for the answer any more (a connection test that timed out): pass it to connect(). */
  signal?: AbortSignal;
}

/** An integration: its metadata next to its schema and code. One per `widget.type`. */
export interface Integration<C extends z.ZodTypeAny = z.ZodTypeAny> extends IntegrationMeta {
  schema: C;
  fetch(config: z.infer<C>, ctx: FetchContext): Promise<WidgetResult | WidgetField[]>;
  /** Charts for a list row's `target` over a range ("1h", "24h", "7d"). */
  series?(config: z.infer<C>, target: string, range: "1h" | "24h" | "7d"): Promise<SeriesSet>;
  actions?: {
    /** Actions that make sense right now (depends on current state). */
    list(config: z.infer<C>): Promise<ServiceAction[]>;
    /** Perform it; resolves to a short human-readable result. */
    run(config: z.infer<C>, action: string, target?: string): Promise<string>;
  };
}

/** What the browser gets about an integration (no code, no schema): JSON-safe. */
export interface IntegrationInfo extends IntegrationMeta {
  /** It offers admin actions (start, stop…). */
  hasActions: boolean;
  /** Where to get the key or token, from the first secret field's help. */
  keyHint?: string;
}

export const toResult = (r: WidgetResult | WidgetField[]): WidgetResult => (Array.isArray(r) ? { fields: r } : r);
