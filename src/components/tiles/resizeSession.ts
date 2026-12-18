import { sameTile, type TileLayout } from "@/lib/config/tileSize";
import type { Lift } from "./engine";

/*
 * What a grid shows while one of its tiles is resized, as React state: the size being previewed and
 * the lifted tile. A tile shows `preview.layout` while it is previewed, else its saved size.
 */

export interface ResizeState {
  preview: { id: string; layout: TileLayout } | null;
  /** The tile whose corner is dragged. `landing`: released, its card eases into the cell. */
  lift: (Lift & { landing?: boolean }) | null;
  /** The last tile resized, for the announcement of its size. */
  said: string | null;
}

export type ResizeAction =
  | { type: "lift"; lift: Lift }
  | { type: "preview"; id: string; layout: TileLayout }
  /** The preview ends: saved or cancelled. A lifted card lands. */
  | { type: "drop"; id: string }
  /** The lifted card is back in its cell. */
  | { type: "landed"; id: string };

export const idle: ResizeState = { preview: null, lift: null, said: null };

export function resizeReducer(s: ResizeState, a: ResizeAction): ResizeState {
  switch (a.type) {
    case "lift":
      return { ...s, lift: a.lift, said: a.lift.id };
    case "preview":
      if (s.preview?.id === a.id && sameTile(s.preview.layout, a.layout)) return s;
      return { ...s, preview: { id: a.id, layout: a.layout }, said: a.id };
    case "drop":
      return {
        preview: s.preview?.id === a.id ? null : s.preview,
        lift: s.lift?.id === a.id ? { ...s.lift, landing: true } : s.lift,
        said: a.id,
      };
    case "landed":
      return s.lift?.id === a.id && s.lift.landing ? { ...s, lift: null } : s;
  }
}

/** The size a tile shows: the preview while it is resized, else its saved size. */
export const shownLayout = (s: ResizeState, id: string, saved: TileLayout) => (s.preview?.id === id ? s.preview.layout : saved);
