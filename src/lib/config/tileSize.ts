import { z } from "zod";

/**
 * Tile sizes. The service grid has 12 columns and 8px rows: a tile has a width in columns and a height
 * that is "fit" (as tall as its content) or fixed in px (snapped to the rows). The old presets still
 * load: they map to a width relative to the group's default width.
 */
export const tileSizes = ["small", "wide", "tall", "large"] as const;
export type TileSize = (typeof tileSizes)[number];

export const GRID_COLS = 12;
/** Row height of the grid, px: fixed heights snap to it. */
export const ROW = 8;
/** Space between tiles, px. */
export const GAP = 16;
/** Narrowest tile a resize can make, in columns of 12. */
export const MIN_COLS = 2;
export const MIN_HEIGHT = 80;
export const MAX_HEIGHT = 960;
/** Width of a tile when nothing sets one: four per row. */
export const DEFAULT_COLS = 3;

export const tileSizeSchema = z.union([
  z.enum(tileSizes),
  z
    .object({
      cols: z.number().int().min(1).max(GRID_COLS).optional(),
      height: z.union([z.literal("fit"), z.number().int().min(MIN_HEIGHT).max(MAX_HEIGHT)]).optional(),
    })
    .strict(),
]);
export type TileSizeConfig = z.infer<typeof tileSizeSchema>;

/** A tile's size as the grid uses it. `full` tiles show their whole content (lists, charts) and drop what doesn't fit. */
export interface TileLayout {
  cols: number;
  height: "fit" | number;
  full: boolean;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Default tile width from a "columns" (tiles per row) setting. */
export function baseCols(columns?: number): number {
  if (!columns || !Number.isFinite(columns)) return DEFAULT_COLS;
  return clamp(Math.round(GRID_COLS / columns), 1, GRID_COLS);
}

const wideCols = (base: number) => Math.min(GRID_COLS, base * 2);

export const snapHeight = (h: number) => clamp(Math.round(h / ROW) * ROW, MIN_HEIGHT, MAX_HEIGHT);

/** The size a config value stands for; anything invalid is the default size. */
export function resolveTile(size: unknown, base: number): TileLayout {
  switch (size) {
    case "wide":
      return { cols: wideCols(base), height: "fit", full: false };
    case "tall":
      return { cols: base, height: "fit", full: true };
    case "large":
      return { cols: wideCols(base), height: "fit", full: true };
  }
  const parsed = tileSizeSchema.safeParse(size);
  if (!parsed.success || typeof parsed.data === "string") return { cols: base, height: "fit", full: false };
  const { cols, height } = parsed.data;
  const h = typeof height === "number" ? snapHeight(height) : "fit";
  return { cols: cols ?? base, height: h, full: typeof h === "number" };
}

/** Change width and/or height. A fixed height shows the full content; an explicit "fit" shows the normal content. */
export function resizeTile(t: TileLayout, next: { cols?: number; height?: "fit" | number }): TileLayout {
  const cols = clamp(next.cols ?? t.cols, 1, GRID_COLS);
  const height = next.height === undefined ? t.height : typeof next.height === "number" ? snapHeight(next.height) : "fit";
  const full = typeof height === "number" || (next.height === undefined && t.full);
  return { cols, height, full };
}

export const sameTile = (a: TileLayout, b: TileLayout) => a.cols === b.cols && a.height === b.height && a.full === b.full;

/** Which content a tile shows, in the words of the old presets: wide adds fields and charts, tall/large lists. */
export function tileShape(t: TileLayout, base: number): TileSize {
  const wide = t.cols > base && t.cols >= wideCols(base);
  if (t.full) return wide ? "large" : "tall";
  return wide ? "wide" : "small";
}

/**
 * A fit-height tile with the full content can only be written as the presets tall (default width) or
 * large (twice that). At any other width it keeps its look by taking its current height as a fixed one.
 */
export function settleTile(t: TileLayout, base: number, measuredHeight: number): TileLayout {
  if (!t.full || t.height !== "fit" || t.cols === base || t.cols === wideCols(base)) return t;
  return { ...t, height: snapHeight(measuredHeight) };
}

/** The value written to services.yaml: a preset where one fits, else { cols, height }; undefined for the default. */
export function toSizeConfig(t: TileLayout, base: number): TileSizeConfig | undefined {
  if (t.height === "fit") {
    if (t.cols === base) return t.full ? "tall" : undefined;
    if (t.cols === wideCols(base)) return t.full ? "large" : "wide";
  }
  return { cols: t.cols, height: t.height };
}

/** Columns spanned at each breakpoint: 12-column desktop, 6-column tablet, 2-up and 1-up phones. */
export function tileSpans(cols: number) {
  return { lg: clamp(cols, 1, GRID_COLS), md: clamp(Math.ceil(cols / 2), 1, 6), sm: cols <= 4 ? 1 : 2 };
}

/** Grid rows a tile of this height takes, the gap below it included. */
export const rowSpan = (height: number) => Math.ceil((height + GAP) / ROW);

/** A measured height rounded up to whole rows, never below the smallest tile. */
export const ceilHeight = (h: number) => Math.max(MIN_HEIGHT, Math.ceil(h / ROW) * ROW);

/** Past a limit the edge keeps following with growing resistance, up to `reach` px beyond it. */
export function rubberBand(v: number, min: number, max: number, reach = 36, softness = 120): number {
  if (v < min) return min - reach * (1 - Math.exp((v - min) / softness));
  if (v > max) return max + reach * (1 - Math.exp((max - v) / softness));
  return v;
}

/** Columns of 12 nearest to a width in px, for a grid of `gridCols` columns of `colWidth` px. */
export function colsForWidth(width: number, colWidth: number, gridCols: number): number {
  const units = Math.round((width + GAP) / (colWidth + GAP));
  const cols = gridCols === GRID_COLS ? units : units * (GRID_COLS / gridCols);
  return clamp(Math.round(cols), MIN_COLS, GRID_COLS);
}
