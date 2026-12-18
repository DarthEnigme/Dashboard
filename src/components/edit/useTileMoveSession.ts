"use client";

import { useEffect, useLayoutEffect, useReducer, useRef, type RefObject } from "react";
import { findTile, sameArrangement, type Arranged, type Box, type Direction, type Over } from "../tiles/arrange";
import { moveReducer, noMove, overKey, type MoveState } from "../tiles/moveSession";
import { play, snapshot } from "../tiles/motion";

/**
 * A move of tiles in the editor (tiles/moveSession), with its effects: the tiles glide to each new
 * arrangement, a tile moved with the keys keeps the focus, a drop saves the arrangement if it changed.
 */
export function useTileMoveSession<G extends Arranged>(groups: G[], onSave: (next: G[]) => void, rootRef: RefObject<HTMLElement | null>) {
  const [s, dispatch] = useReducer(moveReducer<G>, noMove as MoveState<G>);
  const shown = s.preview ?? groups;
  const flipFrom = useRef<Map<string, DOMRect> | null>(null);

  /** Call before a change of arrangement is rendered: the tiles glide there from where they are. */
  const glide = () => {
    if (rootRef.current) flipFrom.current = snapshot(rootRef.current);
  };

  // Dropped: save in the same commit, so the tiles never flash back to the old arrangement.
  useLayoutEffect(() => {
    if (!s.dropped) return;
    if (s.preview && !sameArrangement(s.preview, groups)) onSave(s.preview);
    dispatch({ type: "saved" });
  }, [s.dropped, s.preview, groups, onSave]);

  // Once the grids are packed (their layout effects ran first), glide the tiles; keep focus on a tile moved with keys.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root && flipFrom.current) play(root, flipFrom.current);
    flipFrom.current = null;
    if (s.keyed && root) {
      const el = root.querySelector<HTMLElement>(`[data-move="${s.keyed}"]`);
      if (el && document.activeElement !== el) el.focus({ preventScroll: true });
    }
  }, [s.preview, s.keyed, rootRef]);

  const moving = s.drag?.type === "tile";
  useEffect(() => {
    if (!moving) return;
    document.body.setAttribute("data-tile-moving", "");
    return () => document.body.removeAttribute("data-tile-moving");
  }, [moving]);

  /** The group's tiles in grid coordinates (offsets ignore running glides). */
  const boxesOf = (key: string) => {
    const boxes = new Map<string, Box>();
    const p = findTile(shown, key);
    const root = rootRef.current;
    if (!p || !root) return boxes;
    for (const t of shown[p.g].services) {
      const el = root.querySelector<HTMLElement>(`[data-tile="${t._key}"]`);
      if (el) boxes.set(t._key, { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    }
    return boxes;
  };

  return {
    ...s,
    shown,
    start: (drag: { key: string; type: "tile" | "group" }) => dispatch({ type: "start", drag, groups }),
    /** The pointer reached a place; nothing happens until it reaches another. */
    over: (target: Over) => {
      if (overKey(target) === s.lastOver) return;
      glide();
      dispatch({ type: "over", target });
    },
    pick: (key: string) => {
      if (s.keyed) dispatch({ type: "drop" });
      dispatch({ type: "pick", key, groups });
    },
    step: (dir: Direction) => {
      if (!s.keyed) return;
      glide();
      dispatch({ type: "step", dir, boxes: boxesOf(s.keyed) });
    },
    drop: () => dispatch({ type: "drop" }),
    cancel: () => {
      if (s.preview) glide();
      dispatch({ type: "cancel" });
    },
    /** Focus leaving a tile being moved drops it there; not when it went to the same tile, back in another group. */
    blur: (key: string, to: EventTarget | null) => {
      if (s.keyed !== key) return;
      if (to instanceof Element && to.getAttribute("data-move") === key) return;
      if (!to && !document.hasFocus()) return;
      dispatch({ type: "drop" });
    },
  };
}
