"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type RefObject } from "react";
import { GAP, ROW, tileSpans, type TileLayout } from "@/lib/config/tileSize";
import { useT } from "@/i18n/client";
import { bodyOf, geometry, pack, slotOf, type MinHeights } from "./engine";
import { glideBox, play, snapshot } from "./motion";
import { idle, resizeReducer, shownLayout, type ResizeAction } from "./resizeSession";
import { useTileResize } from "./useTileResize";
import { LOOK_ATTRS } from "@/lib/look";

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
  /** A new size, to save. The new `items` must come with the same update, so the tile doesn't flash back. */
  onResize?: (id: string, layout: TileLayout) => void;
  /** Edit mode: more controls over each tile (moving, actions), drawn above its card. */
  editLayer?: (item: T, layout: TileLayout) => ReactNode;
}

/** What a tile's resize handle needs from its grid. */
export interface ResizeApi {
  gridRef: RefObject<HTMLDivElement | null>;
  dispatch: Dispatch<ResizeAction>;
  /** Call before a change is rendered: the tiles glide to where it puts them. */
  glide: () => void;
  /** A card still easing into its cell gets there at once (a new drag starts). */
  landNow: () => void;
  base: number;
  more: (n: number) => string;
  onCommit: (id: string, layout: TileLayout) => void;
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
  const gridRef = useRef<HTMLDivElement>(null);
  const [state, dispatch] = useReducer(resizeReducer, idle);
  /** Phones stack tiles at their content height and don't resize. */
  const [narrow, setNarrow] = useState(false);
  /** Measured content heights by tile id: a cache, not render state. */
  const mins = useRef<MinHeights>(new Map()).current;
  const flipFrom = useRef<Map<string, DOMRect> | null>(null);
  const repack = useRef(() => {});
  const landNow = useRef<(() => void) | null>(null);
  const label = useSizeLabel();
  const more = useCallback((n: number) => t("+{n} more", { n }), [t]);
  const shown = (item: T) => shownLayout(state, item.id, item.layout);

  // Pack once React rendered new tiles or sizes, then let the tiles glide there.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    repack.current = () => pack(grid, { lift: state.lift, more, mins });
    repack.current();
    if (flipFrom.current) play(grid, flipFrom.current, { liftedId: state.lift?.id });
    flipFrom.current = null;
  }, [items, state, narrow, more, mins]); // mins: the same Map every render (a ref)

  // Pack again when the width changes, or a tile's content (data arriving, fonts loading): only that
  // tile's minimum height is measured again.
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => repack.current());
    };
    let width = -1;
    const ro = new ResizeObserver(() => {
      if (grid.clientWidth === width) return;
      width = grid.clientWidth;
      setNarrow(geometry(grid).narrow);
      schedule();
    });
    ro.observe(grid);
    setNarrow(geometry(grid).narrow);
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target instanceof Element ? r.target : r.target.parentElement;
        const id = el?.closest<HTMLElement>("[data-tile]")?.dataset.tile;
        if (id) mins.delete(id);
      }
      schedule();
    });
    mo.observe(grid, { childList: true, subtree: true, characterData: true });
    const remeasure = () => {
      mins.clear();
      schedule();
    };
    void document.fonts?.ready.then(remeasure);
    // A look change (font, card style, theme: attributes and variables on <html>) changes every
    // tile's height without touching its content.
    const look = new MutationObserver(remeasure);
    look.observe(document.documentElement, { attributes: true, attributeFilter: ["style", ...LOOK_ATTRS] });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      look.disconnect();
    };
  }, [mins]);

  // Released: the lifted body eases from its live size into the cell, then rejoins the grid.
  const lift = state.lift;
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!lift?.landing || !grid) return;
    const slot = slotOf(grid, lift.id);
    const body = slot && bodyOf(slot);
    const landed = () => dispatch({ type: "landed", id: lift.id });
    if (!slot || !body) return landed();
    const { left, top } = body.style;
    const anim = glideBox(
      body,
      { left, top, width: `${body.offsetWidth}px`, height: `${body.offsetHeight}px` },
      { left: "0px", top: "0px", width: `${slot.offsetWidth}px`, height: `${slot.offsetHeight}px` },
    );
    // Back in the flow: cleared in the commit that ends the lift, so no frame shows it half-way.
    let cleared = false;
    const clear = () => {
      if (cleared) return;
      cleared = true;
      anim?.cancel();
      Object.assign(body.style, { left: "", top: "", width: "", height: "" });
    };
    landNow.current = () => {
      clear();
      landed();
    };
    if (anim) anim.finished.then(landed, () => {});
    else landed();
    return () => {
      landNow.current = null;
      clear();
    };
  }, [lift]);

  const resizing = !!lift && !lift.landing;
  useEffect(() => {
    if (!resizing) return;
    document.body.setAttribute("data-tile-resizing", "");
    return () => document.body.removeAttribute("data-tile-resizing");
  }, [resizing]);

  const api: ResizeApi = {
    gridRef,
    dispatch,
    glide: () => {
      if (gridRef.current) flipFrom.current = snapshot(gridRef.current);
    },
    landNow: () => landNow.current?.(),
    base,
    more,
    onCommit: (id, layout) => onResize?.(id, layout),
  };
  const said = state.said ? items.find((i) => i.id === state.said) : undefined;

  return (
    <>
      <div ref={gridRef} className="tile-grid" data-editing={editing ? "" : undefined} style={{ "--gap": `${GAP}px`, "--row": `${ROW}px` } as CSSProperties}>
        {items.map((item) => {
          const layout = shown(item);
          const s = tileSpans(layout.cols);
          const fixed = !narrow && typeof layout.height === "number";
          return (
            <div
              key={item.id}
              data-tile={item.id}
              data-fixed={fixed ? "" : undefined}
              data-height={fixed ? layout.height : undefined}
              data-resizing={lift?.id === item.id ? "" : undefined}
              className="tile-slot"
              style={{ "--w-lg": s.lg, "--w-md": s.md, "--w-sm": s.sm } as CSSProperties}
            >
              <div className="tile-body">
                {render(item, layout)}
                {editing && !narrow && <ResizeHandle api={api} item={item} layout={layout} label={label(layout)} />}
              </div>
              {editing && editLayer?.(item, layout)}
            </div>
          );
        })}
      </div>
      {editing && (
        <div role="status" className="sr-only">
          {said ? `${said.name}: ${label(shown(said))}` : ""}
        </div>
      )}
    </>
  );
}

function ResizeHandle({ api, item, layout, label }: { api: ResizeApi; item: TileItem; layout: TileLayout; label: string }) {
  const t = useT();
  const tagId = useId();
  const handlers = useTileResize({ api, id: item.id, layout });
  return (
    <>
      <button
        type="button"
        className="tile-handle"
        aria-label={t("Resize {name}", { name: item.name })}
        aria-describedby={tagId}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Backspace Escape"
        {...handlers}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 15 15 21M21 8 8 21" />
        </svg>
      </button>
      <span id={tagId} className="tile-size-tag" aria-hidden="true">
        {label}
      </span>
    </>
  );
}
