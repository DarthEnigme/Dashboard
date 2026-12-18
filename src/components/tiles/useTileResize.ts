"use client";

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import {
  GAP,
  GRID_COLS,
  MAX_HEIGHT,
  MIN_COLS,
  colsForWidth,
  resizeTile,
  rubberBand,
  sameTile,
  settleTile,
  snapHeight,
  type TileLayout,
} from "@/lib/config/tileSize";
import { bodyOf, cardOf, geometry, slotOf } from "./engine";
import { fitTo, measureMin } from "./fit";
import type { ResizeApi } from "./TileGrid";

interface Options {
  api: ResizeApi;
  id: string;
  /** The size the tile shows. */
  layout: TileLayout;
}

interface Drag {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Slot's top-left in the grid when the drag started. */
  left: number;
  top: number;
  saved: TileLayout;
  /** Size previewed: the pointer moves faster than React renders. */
  shown: TileLayout;
  /** The pointer went up or down: the height becomes fixed. */
  vertical: boolean;
}

const KEY_COMMIT_MS = 700;

/**
 * Resize a tile from its corner handle. The card follows the pointer 1:1 (stretching with resistance
 * past the limits) while its slot, the drop outline, snaps to the grid and the other tiles glide out of
 * the way. Arrow keys resize too (Shift for bigger steps), Backspace or a double-click fits the height
 * to the content, and Escape cancels. The grid holds the preview; this hook dispatches to it.
 */
export function useTileResize({ api, id, layout }: Options) {
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  /** Size before a run of key presses, saved once the keys stop. */
  const keys = useRef<{ saved: TileLayout; timer: number } | null>(null);
  // For the frame, the key timer and unmounting, which run after the render that made them.
  const latest = useRef({ api, layout });
  useEffect(() => {
    latest.current = { api, layout };
  });

  const parts = () => {
    const grid = latest.current.api.gridRef.current;
    const slot = grid && slotOf(grid, id);
    const body = slot && bodyOf(slot);
    const card = slot && cardOf(slot);
    return grid && slot && body && card ? { grid, slot, body, card } : null;
  };

  const show = (from: TileLayout, next: TileLayout) => {
    if (sameTile(from, next)) return;
    latest.current.api.glide();
    latest.current.api.dispatch({ type: "preview", id, layout: next });
  };

  /** Save the size shown (if it changed) and end the preview. */
  const commit = (saved: TileLayout, shown: TileLayout) => {
    const { api } = latest.current;
    const slot = parts()?.slot;
    const settled = slot ? settleTile(shown, api.base, slot.offsetHeight) : shown;
    if (!sameTile(settled, saved)) api.onCommit(id, settled);
    api.dispatch({ type: "drop", id });
  };

  const flushKeys = () => {
    const k = keys.current;
    if (!k) return;
    window.clearTimeout(k.timer);
    keys.current = null;
    commit(k.saved, latest.current.layout);
  };
  // Leaving edit mode mid-adjustment still saves it.
  useEffect(() => () => flushKeys(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const move = () => {
    frame.current = 0;
    const d = drag.current;
    const p = parts();
    if (!d || !p) return;
    const { more } = latest.current.api;
    const { cols, colw } = geometry(p.grid);
    const units = cols === GRID_COLS ? MIN_COLS : 1;
    const minW = colw * units + GAP * (units - 1);
    const maxW = p.grid.clientWidth - d.left;
    const dx = pointer.current.x - d.x;
    const dy = pointer.current.y - d.y;
    if (Math.abs(dy) > 4) d.vertical = true;
    const keepFit = !d.vertical && d.saved.height === "fit";

    // Live size: exactly under the pointer; the floor is this tile's essentials at this width.
    const rawW = rubberBand(d.w + dx, minW, maxW);
    p.body.style.width = `${rawW}px`;
    const minH = measureMin(p.card, more);
    const rawH = rubberBand(d.h + dy, minH, MAX_HEIGHT);
    p.body.style.height = keepFit ? "auto" : `${rawH}px`;

    // Snapped size: drives the drop outline and the other tiles.
    const w = colsForWidth(Math.min(maxW, Math.max(minW, rawW)), colw, cols);
    const h = Math.max(minH, snapHeight(Math.min(MAX_HEIGHT, rawH)));
    const next = resizeTile(d.saved, keepFit ? { cols: w } : { cols: w, height: h });
    show(d.shown, next);
    d.shown = next;
    fitTo(p.card, !keepFit, more);
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || drag.current) return;
    const p = parts();
    if (!p) return;
    e.preventDefault();
    flushKeys();
    api.landNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    // Lift: the slot keeps the cell (it becomes the drop outline), the body floats at the same spot.
    const r = p.body.getBoundingClientRect();
    const at = { left: p.slot.offsetLeft, top: p.slot.offsetTop };
    drag.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, ...at, saved: layout, shown: layout, vertical: false };
    pointer.current = { x: e.clientX, y: e.clientY };
    Object.assign(p.body.style, { left: "0px", top: "0px", width: `${r.width}px`, height: `${r.height}px` });
    api.dispatch({ type: "lift", lift: { id, ...at } });
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    pointer.current = { x: e.clientX, y: e.clientY };
    if (!frame.current) frame.current = requestAnimationFrame(move);
  };

  /** Drop or cancel: the grid eases the card into its cell. */
  const end = (cancel: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    api.glide();
    if (cancel) api.dispatch({ type: "drop", id });
    else commit(d.saved, d.shown);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      if (drag.current) end(true);
      else if (keys.current) {
        window.clearTimeout(keys.current.timer);
        keys.current = null;
        api.glide();
        api.dispatch({ type: "drop", id });
      } else return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const p = parts();
    if (drag.current || !p) return;
    const cur = typeof layout.height === "number" ? layout.height : p.slot.offsetHeight;
    const step = e.shiftKey ? 40 : 16;
    let change: Parameters<typeof resizeTile>[1] | undefined;
    if (e.key === "ArrowRight") change = { cols: layout.cols + 1 };
    else if (e.key === "ArrowLeft") change = { cols: Math.max(MIN_COLS, layout.cols - 1) };
    else if (e.key === "ArrowDown") change = { height: Math.min(MAX_HEIGHT, cur + step) };
    else if (e.key === "ArrowUp") change = { height: Math.max(measureMin(p.card, api.more), cur - step) };
    else if (e.key === "Backspace" || e.key === "Delete") change = { height: "fit" };
    if (!change) return;
    e.preventDefault();
    const saved = keys.current?.saved ?? layout;
    if (keys.current) window.clearTimeout(keys.current.timer);
    keys.current = { saved, timer: window.setTimeout(flushKeys, KEY_COMMIT_MS) };
    show(layout, resizeTile(layout, change));
  };

  const onDoubleClick = () => {
    if (layout.height === "fit" || drag.current) return;
    const next = resizeTile(layout, { height: "fit" });
    show(layout, next);
    commit(layout, next);
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: () => end(false),
    onPointerCancel: () => end(true),
    onLostPointerCapture: () => end(false),
    onKeyDown,
    onDoubleClick,
    onBlur: flushKeys,
  };
}
