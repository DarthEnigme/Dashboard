"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { sameTile, tileSpans, type TileLayout } from "@/lib/config/tileSize";
import { useT } from "@/i18n/client";
import { TileGridEngine } from "./engine";
import { useTileResize } from "./useTileResize";

export interface TileItem {
  id: string;
  name: string;
  layout: TileLayout;
}

interface Props<T extends TileItem> {
  items: T[];
  /** Default width of these tiles (12 / the group's columns). */
  base: number;
  /** The tile's card: its root must carry `data-tile-card`. Gets the size being shown, live while resizing. */
  render: (item: T, layout: TileLayout) => ReactNode;
  /** Edit mode: a resize handle on each tile. */
  editing?: boolean;
  onResize?: (id: string, layout: TileLayout) => void;
  /** Edit mode: more controls over each tile (moving, actions), drawn above its card. */
  editLayer?: (item: T, layout: TileLayout) => ReactNode;
}

/** "4 col × fit" or "4 col × 240 px". */
export function useSizeLabel() {
  const t = useT();
  return (s: TileLayout) =>
    s.height === "fit" ? t("{cols} col × fit", { cols: s.cols }) : t("{cols} col × {height} px", { cols: s.cols, height: s.height });
}

/**
 * The service grid: 12 columns and 8px rows, densely packed so small tiles sit next to tall ones.
 * Tiles are as tall as their content unless they have a fixed height, which their content is fitted to.
 */
export function TileGrid<T extends TileItem>({ items, base, render, editing, onResize, editLayer }: Props<T>) {
  const t = useT();
  const [engine] = useState(() => new TileGridEngine());
  const gridRef = useRef<HTMLDivElement>(null);
  const [, setTick] = useState(0);
  const [message, setMessage] = useState("");
  const label = useSizeLabel();

  // After every render: take the saved sizes, drop previews they caught up with, and pack.
  useLayoutEffect(() => {
    engine.grid = gridRef.current;
    engine.more = (n) => t("+{n} more", { n });
    engine.sizes = new Map(items.map((i) => [i.id, i.layout]));
    for (const [id, live] of engine.live) {
      const saved = engine.sizes.get(id);
      if (!saved || (sameTile(saved, live) && engine.lift?.id !== id)) engine.live.delete(id);
    }
    engine.layout();
  });

  // Pack again when the width or a tile's content changes (data arriving, fonts loading).
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    let frame = 0;
    let width = grid.clientWidth;
    const schedule = (content: boolean) => {
      if (content) engine.contentChanged();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => engine.layout());
    };
    const ro = new ResizeObserver(() => {
      if (grid.clientWidth === width) return;
      width = grid.clientWidth;
      schedule(true);
    });
    ro.observe(grid);
    const mo = new MutationObserver(() => schedule(true));
    mo.observe(grid, { childList: true, subtree: true, characterData: true });
    void document.fonts?.ready.then(() => schedule(true));
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
    };
  }, [engine]);

  const onChange = useCallback(
    (id: string) => {
      setTick((n) => n + 1);
      const item = items.find((i) => i.id === id);
      const s = engine.size(id);
      if (item && s) setMessage(`${item.name}: ${label(s)}`);
    },
    [items, engine, label],
  );
  const onCommit = useCallback((id: string, layout: TileLayout) => onResize?.(id, layout), [onResize]);

  return (
    <>
      <div ref={gridRef} className="tile-grid" data-editing={editing ? "" : undefined}>
        {items.map((item) => {
          const layout = engine.size(item.id) ?? item.layout;
          const s = tileSpans(layout.cols);
          return (
            <div
              key={item.id}
              data-tile={item.id}
              className="tile-slot"
              style={{ "--w-lg": s.lg, "--w-md": s.md, "--w-sm": s.sm } as CSSProperties}
            >
              {render(item, layout)}
              {editing && editLayer?.(item, layout)}
              {editing && (
                <ResizeHandle engine={engine} item={item} base={base} label={label(layout)} onChange={onChange} onCommit={onCommit} />
              )}
            </div>
          );
        })}
      </div>
      {editing && (
        <div role="status" className="sr-only">
          {message}
        </div>
      )}
    </>
  );
}

function ResizeHandle(props: {
  engine: TileGridEngine;
  item: TileItem;
  base: number;
  label: string;
  onChange: (id: string) => void;
  onCommit: (id: string, t: TileLayout) => void;
}) {
  const t = useT();
  const tagId = useId();
  const handlers = useTileResize({ engine: props.engine, id: props.item.id, base: props.base, onChange: props.onChange, onCommit: props.onCommit });
  return (
    <>
      <button
        type="button"
        className="tile-handle"
        aria-label={t("Resize {name}", { name: props.item.name })}
        aria-describedby={tagId}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Backspace Escape"
        {...handlers}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 15 15 21M21 8 8 21" />
        </svg>
      </button>
      <span id={tagId} className="tile-size-tag" aria-hidden="true">
        {props.label}
      </span>
    </>
  );
}
