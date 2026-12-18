import { dropPosition, keyStep, moveTile, type Arranged, type Box, type Direction, type Over } from "./arrange";

/*
 * Moving tiles in the editor, as React state: the arrangement shown while a tile is dragged (dnd-kit)
 * or moved with the keys, saved when it is dropped. Pure: the hook (edit/useTileMoveSession) does the
 * saving, the gliding and the focus.
 */

export interface MoveState<G extends Arranged> {
  /** Arrangement shown while a tile is moved; null: the saved one. */
  preview: G[] | null;
  /** A pointer drag (dnd-kit): of a tile or a group. */
  drag: { key: string; type: "tile" | "group" } | null;
  /** Tile being moved with the keys. */
  keyed: string | null;
  /** The last place the pointer reached: acting once per place, tiles that just moved can't make it swing back and forth. */
  lastOver: string;
  /** Dropped: the preview is to be saved, then shown until the saved arrangement catches up. */
  dropped: boolean;
  /** What to announce for keyboard moves. */
  said: { kind: "picked" | "moved" | "dropped" | "cancelled"; key: string } | null;
}

export type MoveAction<G extends Arranged> =
  | { type: "start"; drag: { key: string; type: "tile" | "group" }; groups: G[] }
  | { type: "pick"; key: string; groups: G[] }
  /** The pointer is over a place (dnd-kit's drag move). */
  | { type: "over"; target: Over }
  /** An arrow key on the tile being moved; `boxes`: its group's tiles on screen. */
  | { type: "step"; dir: Direction; boxes: Map<string, Box> }
  | { type: "drop" }
  | { type: "cancel" }
  | { type: "saved" };

export const noMove = { preview: null, drag: null, keyed: null, lastOver: "", dropped: false, said: null };

export const overKey = (target: Over) => JSON.stringify(target);

export function moveReducer<G extends Arranged>(s: MoveState<G>, a: MoveAction<G>): MoveState<G> {
  switch (a.type) {
    case "start":
      return { ...s, drag: a.drag, lastOver: "", preview: a.drag.type === "tile" ? (s.preview ?? a.groups) : s.preview };
    case "pick":
      return { ...s, keyed: a.key, preview: s.preview ?? a.groups, said: { kind: "picked", key: a.key } };
    case "over": {
      const key = s.drag?.type === "tile" ? s.drag.key : null;
      const sig = overKey(a.target);
      if (!key || !s.preview || sig === s.lastOver) return s;
      const to = dropPosition(s.preview, key, a.target);
      return { ...s, lastOver: sig, preview: to ? moveTile(s.preview, key, to) : s.preview };
    }
    case "step": {
      if (!s.keyed || !s.preview) return s;
      const to = keyStep(s.preview, s.keyed, a.dir, a.boxes);
      return to ? { ...s, preview: moveTile(s.preview, s.keyed, to), said: { kind: "moved", key: s.keyed } } : s;
    }
    case "drop":
      return { ...s, drag: null, keyed: null, lastOver: "", dropped: !!s.preview, said: s.keyed ? { kind: "dropped", key: s.keyed } : s.said };
    case "cancel":
      return { ...s, drag: null, keyed: null, lastOver: "", preview: null, dropped: false, said: s.keyed ? { kind: "cancelled", key: s.keyed } : s.said };
    case "saved":
      // A tile picked up meanwhile moves on from the arrangement just saved.
      return { ...s, dropped: false, preview: s.drag || s.keyed ? s.preview : null };
  }
}
