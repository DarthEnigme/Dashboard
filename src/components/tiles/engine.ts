import { GAP, GRID_COLS, ceilHeight, rowSpan } from "@/lib/config/tileSize";
import { fitTo, measureMin } from "./fit";

/*
 * Packs the tiles of one grid: 8px row spans, heights and content fitting. It reads what React rendered
 * and writes heights, so a resize can run it every time the preview changes. Each tile is a slot
 * (`[data-tile]`, the grid item, with `data-fixed` and `data-height` for a fixed height) holding a body
 * (`.tile-body`: the card and the resize handle) holding the card (`[data-tile-card]`).
 */

/** A tile lifted out of the flow while its corner is dragged: its body stays where the drag started. */
export interface Lift {
  id: string;
  /** Slot's top-left in the grid when the drag started. */
  left: number;
  top: number;
}

/** Smallest height of fixed tiles, by tile, for the width it was measured at. */
export type MinHeights = Map<string, { width: number; min: number }>;

export const slotsOf = (grid: HTMLElement) => [...grid.querySelectorAll<HTMLElement>(":scope > [data-tile]")];
export const slotOf = (grid: HTMLElement, id: string) => slotsOf(grid).find((s) => s.dataset.tile === id);
export const bodyOf = (slot: HTMLElement) => slot.querySelector<HTMLElement>(":scope > .tile-body");
export const cardOf = (slot: HTMLElement) => slot.querySelector<HTMLElement>(":scope > .tile-body > [data-tile-card]");

/** Columns the grid has at this screen width (12, 6 on tablets, 2 or 1 on phones: the CSS decides), and their width. */
export function geometry(grid: HTMLElement) {
  const cols = parseInt(getComputedStyle(grid).getPropertyValue("--grid-cols"), 10) || GRID_COLS;
  return { cols, colw: (grid.clientWidth - GAP * (cols - 1)) / cols, narrow: cols < 6 };
}

/** The fixed height a slot was rendered with, or null when it fits its content. */
const fixedHeight = (slot: HTMLElement) => (slot.hasAttribute("data-fixed") ? Number(slot.dataset.height) : null);

export function pack(grid: HTMLElement, { lift, more, mins }: { lift: Lift | null; more: (n: number) => string; mins: MinHeights }) {
  const tiles = slotsOf(grid).flatMap((slot) => {
    const body = bodyOf(slot);
    const card = cardOf(slot);
    if (!body || !card) return [];
    return [{ slot, id: slot.dataset.tile!, body, card, lifted: lift?.id === slot.dataset.tile, fixed: fixedHeight(slot) }];
  });

  // Writes: fit-height tiles show everything at their natural height.
  for (const { slot, card, lifted, fixed } of tiles) {
    if (lifted) continue;
    slot.style.height = "auto";
    if (fixed === null) fitTo(card, false, more);
  }
  // Reads: natural heights; the lifted body is measured at its live width.
  const natural = tiles.map(({ body, card, lifted }) => {
    if (!lifted) return card.offsetHeight;
    const prev = body.style.height;
    body.style.height = "auto";
    const h = card.offsetHeight;
    body.style.height = prev;
    return h;
  });
  // Minimum heights of fixed tiles, measured again only for a new width or new content.
  const floors = tiles.map(({ id, card, lifted, fixed }) => {
    if (fixed === null || lifted) return 0;
    const width = Math.round(card.offsetWidth);
    const known = mins.get(id);
    if (known?.width === width) return known.min;
    const min = measureMin(card, more);
    mins.set(id, { width, min });
    return min;
  });
  // Writes: heights snapped to the rows; a fixed height never goes below the essentials.
  tiles.forEach(({ slot, card, lifted, fixed }, i) => {
    const h = fixed !== null ? Math.max(fixed, floors[i]) : ceilHeight(natural[i]);
    slot.style.height = `${h}px`;
    slot.style.gridRowEnd = `span ${rowSpan(h)}`;
    if (!lifted) fitTo(card, fixed !== null, more);
  });
  grid.setAttribute("data-packed", "");

  // The lifted body stays where the drag started while its slot moves; the handle rides on its corner.
  const lifted = tiles.find((x) => x.lifted);
  if (lift && lifted) {
    lifted.body.style.left = `${lift.left - lifted.slot.offsetLeft}px`;
    lifted.body.style.top = `${lift.top - lifted.slot.offsetTop}px`;
    fitTo(lifted.card, lifted.fixed !== null, more);
  }
}
