import { DEFAULT_COLS, type TileLayout, type TileSize } from "@/lib/config/tileSize";

/*
 * How much of a widget a tile shows, from its size alone. A tile with the full content (`full`: a
 * fixed height, or the tall and large presets) gets everything and fit.ts drops what its height can't
 * hold. A normal tile is as tall as its content, so its width sets the budget: more fields, list rows
 * and trend lines as it widens, all of them from half the grid on.
 */

/** Half the grid: the width of the old "wide" preset at four tiles per row. */
export const WIDE_COLS = DEFAULT_COLS * 2;

export interface TileContent {
  /** Most fields shown; undefined: all. */
  fields?: number;
  /** Most list rows shown. */
  listRows: (length: number, compactList?: number) => number;
  /** Most trend lines shown; undefined: all. */
  sparks?: number;
  /** Which finance charts show. */
  charts: TileSize | "detail";
  /** Larger icon and detailed uptime bars. */
  big: boolean;
  /** The service page: extra sections, embeds, expandable rows. */
  detail: boolean;
}

const all = (n: number) => n;

/** The content budget of a tile of this size; without one, the service page (everything). */
export function tileContent(tile?: TileLayout): TileContent {
  if (!tile) return { fields: undefined, listRows: all, sparks: undefined, charts: "detail", big: true, detail: true };
  const wide = tile.cols >= WIDE_COLS;
  if (tile.full) {
    // Lists without a compact count (per-monitor detail…) need the width.
    return { fields: undefined, listRows: (n, compact) => (wide || compact ? n : 0), sparks: undefined, charts: wide ? "large" : "tall", big: true, detail: false };
  }
  // Between the default width and half the grid, the budget grows with every column.
  const scale = Math.min(tile.cols, WIDE_COLS) / DEFAULT_COLS;
  return {
    fields: wide ? undefined : Math.max(4, Math.floor(4 * scale)),
    listRows: (n, compact) => (compact ? Math.min(n, Math.round(compact * Math.max(1, scale))) : 0),
    sparks: Math.max(0, Math.min(2, tile.cols - 4)),
    charts: wide ? "wide" : "small",
    big: false,
    detail: false,
  };
}
