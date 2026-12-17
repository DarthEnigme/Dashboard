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
import { reducedMotion, type TileGridEngine } from "./engine";
import { measureMin } from "./fit";

interface Options {
  engine: TileGridEngine;
  id: string;
  /** Default width of the group's tiles (for presets on save). */
  base: number;
  /** Shown size changed: render the content and the size tag again. */
  onChange: (id: string) => void;
  /** Save a new size. */
  onCommit: (id: string, t: TileLayout) => void;
}

interface Drag {
  x: number;
  y: number;
  w: number;
  h: number;
  saved: TileLayout;
  /** The pointer went up or down: the height becomes fixed. */
  vertical: boolean;
}

const KEY_COMMIT_MS = 700;

/**
 * Resize a tile from its corner handle. The card follows the pointer 1:1 (stretching with resistance
 * past the limits) while its slot, the drop outline, snaps to the grid and the other tiles glide out of
 * the way. Arrow keys resize too (Shift for bigger steps), Backspace or a double-click fits the height
 * to the content, and Escape cancels.
 */
export function useTileResize({ engine, id, base, onChange, onCommit }: Options) {
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const last = useRef({ x: 0, y: 0 });
  /** Size before a run of key presses, saved once the keys stop. */
  const keys = useRef<{ saved: TileLayout; timer: number } | null>(null);
  const latest = useRef({ base, onChange, onCommit });
  useEffect(() => {
    latest.current = { base, onChange, onCommit };
  });

  const parts = () => {
    const slot = engine.slot(id);
    const card = slot && engine.card(slot);
    return slot && card ? { slot, card } : null;
  };

  const show = (next: TileLayout) => {
    if (!engine.preview(id, next)) return;
    engine.flip(() => engine.layout());
    latest.current.onChange(id);
  };

  const commit = (saved: TileLayout) => {
    const p = parts();
    const t = engine.size(id);
    if (!t || !p) return;
    const settled = settleTile(t, latest.current.base, p.slot.offsetHeight);
    engine.live.delete(id);
    if (sameTile(settled, saved)) return;
    engine.sizes.set(id, settled);
    latest.current.onCommit(id, settled);
  };

  const revert = () => {
    engine.live.delete(id);
    engine.flip(() => engine.layout());
    latest.current.onChange(id);
  };

  const flushKeys = () => {
    const k = keys.current;
    if (!k) return;
    window.clearTimeout(k.timer);
    keys.current = null;
    commit(k.saved);
  };
  // Leaving edit mode mid-adjustment still saves it.
  useEffect(() => () => flushKeys(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const move = () => {
    frame.current = 0;
    const d = drag.current;
    const p = parts();
    const grid = engine.grid;
    if (!d || !p || !grid || !engine.lift) return;
    const cols = engine.gridCols();
    const colw = engine.colWidth(cols);
    const units = cols === GRID_COLS ? MIN_COLS : 1;
    const minW = colw * units + GAP * (units - 1);
    const maxW = grid.clientWidth - engine.lift.left;
    const dx = last.current.x - d.x;
    const dy = last.current.y - d.y;
    if (Math.abs(dy) > 4) d.vertical = true;
    const keepFit = !d.vertical && d.saved.height === "fit";

    // Live size: exactly under the pointer; the floor is this tile's essentials at this width.
    const rawW = rubberBand(d.w + dx, minW, maxW);
    p.card.style.width = `${rawW}px`;
    const minH = measureMin(p.card, engine.more);
    engine.setMinHeight(id, minH);
    const rawH = rubberBand(d.h + dy, minH, MAX_HEIGHT);
    p.card.style.height = keepFit ? "auto" : `${rawH}px`;
    engine.lift.fixed = !keepFit;

    // Snapped size: drives the drop outline and the other tiles.
    const w = colsForWidth(Math.min(maxW, Math.max(minW, rawW)), colw, cols);
    const h = Math.max(minH, snapHeight(Math.min(MAX_HEIGHT, rawH)));
    show(resizeTile(d.saved, keepFit ? { cols: w } : { cols: w, height: h }));
    engine.placeLifted();
    engine.fitLifted();
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || engine.narrow() || drag.current) return;
    const p = parts();
    const saved = engine.size(id);
    if (!p || !saved) return;
    e.preventDefault();
    flushKeys();
    p.card.getAnimations().forEach((a) => a.finish());
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    const r = p.card.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, saved, vertical: false };
    last.current = { x: e.clientX, y: e.clientY };
    // Lift: the slot keeps the cell (it becomes the drop outline), the card floats at the same spot.
    engine.lift = { id, left: p.slot.offsetLeft, top: p.slot.offsetTop, fixed: typeof saved.height === "number" };
    Object.assign(p.card.style, { left: "0px", top: "0px", width: `${r.width}px`, height: `${r.height}px` });
    p.slot.setAttribute("data-resizing", "");
    document.body.setAttribute("data-tile-resizing", "");
    latest.current.onChange(id);
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    last.current = { x: e.clientX, y: e.clientY };
    if (!frame.current) frame.current = requestAnimationFrame(move);
  };

  /** Drop: ease the card from its live size into the slot, then let it rejoin the grid. */
  const end = (cancel: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (cancel) {
      engine.live.delete(id);
      engine.flip(() => engine.layout());
    } else commit(d.saved);
    const p = parts();
    document.body.removeAttribute("data-tile-resizing");
    const finish = () => {
      if (engine.lift?.id !== id) return;
      engine.lift = null;
      if (p) {
        Object.assign(p.card.style, { left: "", top: "", width: "", height: "" });
        p.slot.removeAttribute("data-resizing");
        engine.clearLifted(p.slot);
      }
      engine.layout();
      latest.current.onChange(id);
    };
    if (!p) return finish();
    // Settle the layout first so the slot holds the final cell.
    engine.layout();
    const from = { left: p.card.style.left, top: p.card.style.top, width: `${p.card.offsetWidth}px`, height: `${p.card.offsetHeight}px` };
    const to = { left: "0px", top: "0px", width: `${p.slot.offsetWidth}px`, height: `${p.slot.offsetHeight}px` };
    Object.assign(p.card.style, to);
    if (reducedMotion()) return finish();
    p.card.animate([from, to], { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" }).finished.then(finish, finish);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Escape") {
      if (drag.current) end(true);
      else if (keys.current) {
        window.clearTimeout(keys.current.timer);
        keys.current = null;
        revert();
      } else return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (drag.current || engine.narrow()) return;
    const s = engine.size(id);
    const p = parts();
    if (!s || !p) return;
    const cur = typeof s.height === "number" ? s.height : p.slot.offsetHeight;
    const step = e.shiftKey ? 40 : 16;
    let change: Parameters<typeof resizeTile>[1] | undefined;
    if (e.key === "ArrowRight") change = { cols: s.cols + 1 };
    else if (e.key === "ArrowLeft") change = { cols: Math.max(MIN_COLS, s.cols - 1) };
    else if (e.key === "ArrowDown") change = { height: Math.min(MAX_HEIGHT, cur + step) };
    else if (e.key === "ArrowUp") change = { height: Math.max(measureMin(p.card, engine.more), cur - step) };
    else if (e.key === "Backspace" || e.key === "Delete") change = { height: "fit" };
    if (!change) return;
    e.preventDefault();
    const saved = keys.current?.saved ?? s;
    if (keys.current) window.clearTimeout(keys.current.timer);
    keys.current = { saved, timer: window.setTimeout(flushKeys, KEY_COMMIT_MS) };
    show(resizeTile(s, change));
  };

  const onDoubleClick = () => {
    const s = engine.size(id);
    if (!s || s.height === "fit" || drag.current) return;
    show(resizeTile(s, { height: "fit" }));
    commit(s);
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
