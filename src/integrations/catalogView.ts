import type { Category, IntegrationInfo } from "./types";
import { byCategory, search } from "./catalog";

// Settings → Integrations: every integration by category, narrowed by a search and three filters.
// Pure and client-safe; the search and the grouping are the catalog's own (catalog.ts).

/** How many services use each integration type. */
export type Usage = Readonly<Record<string, number>>;

/** The filters people can turn on; each one narrows the list (they combine with "and"). */
export interface CatalogFilters {
  query: string;
  /** Used by at least one service. */
  inUse: boolean;
  /** Offers admin actions (start, stop…). */
  hasActions: boolean;
  /** Run against a live server (not experimental). */
  stable: boolean;
}

export const noFilters: CatalogFilters = { query: "", inUse: false, hasActions: false, stable: false };

export type Filter = Exclude<keyof CatalogFilters, "query">;
export const FILTERS: readonly Filter[] = ["inUse", "hasActions", "stable"];

/** What each filter keeps. `hasActions` comes from the registry (integrationInfo: the integration declares `actions`). */
const keeps: Record<Filter, (i: IntegrationInfo, usage: Usage) => boolean> = {
  inUse: (i, usage) => (usage[i.type] ?? 0) > 0,
  hasActions: (i) => i.hasActions,
  stable: (i) => i.stability === "stable",
};

/** A widget as the config has it: the type alone (the browser's config) or the whole widget (the file). */
type WidgetRef = string | { type?: unknown } | undefined;

/** Services per integration type, over every group (services without an integration are left out). */
export function usageByType(groups: readonly { services: readonly { widget?: WidgetRef }[] }[]): Record<string, number> {
  const usage: Record<string, number> = {};
  for (const g of groups)
    for (const s of g.services) {
      const type = typeof s.widget === "string" ? s.widget : typeof s.widget?.type === "string" ? s.widget.type : undefined;
      if (type) usage[type] = (usage[type] ?? 0) + 1;
    }
  return usage;
}

export interface CatalogView<I> {
  /** The matching integrations by category, in CATEGORIES order; inside one, best search match first. */
  groups: { category: Category; items: I[] }[];
  /** How many match. */
  shown: number;
  /** How many there are in all. */
  total: number;
}

/** Integrations matching the search and every filter that is on, grouped by category. */
export function catalogView<I extends IntegrationInfo>(list: readonly I[], filters: CatalogFilters, usage: Usage, t?: (text: string) => string): CatalogView<I> {
  const on = FILTERS.filter((f) => filters[f]);
  const matching = search(filters.query, list, t).filter((i) => on.every((f) => keeps[f](i, usage)));
  return { groups: byCategory(matching), shown: matching.length, total: list.length };
}

/** How many integrations each filter would leave on its own (shown next to it), out of the whole list. */
export function filterCounts(list: readonly IntegrationInfo[], usage: Usage): Record<Filter, number> {
  return Object.fromEntries(FILTERS.map((f) => [f, list.filter((i) => keeps[f](i, usage)).length])) as Record<Filter, number>;
}
