import { GAP, GRID_COLS, MIN_HEIGHT, ceilHeight, rowSpan, sameTile, tileSpans, type TileLayout } from "@/lib/config/tileSize";
import { fitCard, measureMin, overflows } from "./fit";

export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A tile lifted out of the flow while its corner is dragged: its card stays where it started. */
export interface Lift {
  id: string;
  /** Card's top-left in the grid when the drag started. */
  left: number;
  top: number;
  /** The card has a fixed live height (else it fits its content). */
  fixed: boolean;
}

/**
 * Packs the tiles of one grid: column spans, 8px row spans, heights and content fitting. Pure DOM, so
 * a resize can drive it every frame without React rendering. Each tile is a slot (`[data-tile]`, the
 * grid item) holding its card (`[data-tile-card]`).
 */
export class TileGridEngine {
  grid: HTMLElement | null = null;
  /** Saved sizes, from the config. */
  sizes = new Map<string, TileLayout>();
  /** Sizes being previewed by a resize. */
  live = new Map<string, TileLayout>();
  lift: Lift | null = null;
  more: (n: number) => string = (n) => `+${n}`;
  private minCache = new Map<string, number>();
  private mins = new Map<string, number>();

  size(id: string): TileLayout | undefined {
    return this.live.get(id) ?? this.sizes.get(id);
  }

  /** Preview a size; false when it is the size already shown. */
  preview(id: string, t: TileLayout): boolean {
    const cur = this.size(id);
    if (cur && sameTile(cur, t)) return false;
    this.live.set(id, t);
    return true;
  }

  slots(): HTMLElement[] {
    return this.grid ? [...this.grid.querySelectorAll<HTMLElement>(":scope > [data-tile]")] : [];
  }

  slot(id: string): HTMLElement | undefined {
    return this.slots().find((s) => s.dataset.tile === id);
  }

  card(slot: HTMLElement): HTMLElement | null {
    return slot.querySelector<HTMLElement>(":scope > [data-tile-card]");
  }

  /** Columns the grid has at this screen width (12, 6 on tablets, 2 or 1 on phones). */
  gridCols(): number {
    if (!this.grid) return GRID_COLS;
    return parseInt(getComputedStyle(this.grid).getPropertyValue("--grid-cols"), 10) || GRID_COLS;
  }

  colWidth(cols = this.gridCols()): number {
    return this.grid ? (this.grid.clientWidth - GAP * (cols - 1)) / cols : 0;
  }

  /** Phones stack tiles at their content height and don't resize. */
  narrow(): boolean {
    return this.gridCols() < 6;
  }

  /** Smallest height for a tile, as last measured. */
  minHeight(id: string): number {
    return this.mins.get(id) ?? MIN_HEIGHT;
  }

  setMinHeight(id: string, h: number) {
    this.mins.set(id, h);
  }

  /** Content changed: minimum heights must be measured again. */
  contentChanged() {
    this.minCache.clear();
  }

  layout() {
    const grid = this.grid;
    if (!grid) return;
    const narrow = this.narrow();
    grid.style.setProperty("--colw", `${this.colWidth()}px`);
    const tiles = this.slots().flatMap((slot) => {
      const id = slot.dataset.tile!;
      const t = this.size(id);
      const card = this.card(slot);
      if (!t || !card) return [];
      return [{ slot, id, t, card, lifted: this.lift?.id === id, fixed: !narrow && typeof t.height === "number" }];
    });

    // Writes: widths; fit-height tiles show everything at their natural height.
    for (const { slot, t, card, lifted, fixed } of tiles) {
      const s = tileSpans(t.cols);
      slot.style.setProperty("--w-lg", String(s.lg));
      slot.style.setProperty("--w-md", String(s.md));
      slot.style.setProperty("--w-sm", String(s.sm));
      slot.toggleAttribute("data-fixed", fixed);
      if (lifted) continue;
      slot.style.height = "auto";
      if (!fixed) fitCard(card, false, this.more);
    }
    // Reads: natural heights; the lifted card is measured at its live width.
    const natural = tiles.map(({ card, lifted }) => {
      if (!lifted) return card.offsetHeight;
      const prev = card.style.height;
      card.style.height = "auto";
      const h = card.offsetHeight;
      card.style.height = prev;
      return h;
    });
    // Minimum heights of fixed tiles, cached per tile and width.
    const mins = tiles.map(({ id, card, lifted, fixed }) => {
      if (!fixed || lifted) return this.minHeight(id);
      const key = `${id}:${Math.round(card.offsetWidth)}`;
      let m = this.minCache.get(key);
      if (m === undefined) {
        m = measureMin(card, this.more);
        this.minCache.set(key, m);
      }
      this.mins.set(id, m);
      return m;
    });
    // Writes: heights snapped to the rows; a fixed height never goes below the essentials.
    tiles.forEach(({ slot, t, card, lifted, fixed }, i) => {
      const h = fixed ? Math.max(t.height as number, mins[i]) : ceilHeight(natural[i]);
      slot.style.height = `${h}px`;
      slot.style.gridRowEnd = `span ${rowSpan(h)}`;
      if (lifted) return;
      fitCard(card, fixed, this.more);
      card.toggleAttribute("data-clipped", fixed && overflows(card));
    });
    grid.setAttribute("data-packed", "");
    this.placeLifted();
    this.fitLifted();
  }

  /** The lifted card at its live size: fit its content again (after a re-render or a move). */
  fitLifted() {
    const slot = this.lift && this.slot(this.lift.id);
    const card = slot && this.card(slot);
    if (!this.lift || !card) return;
    fitCard(card, this.lift.fixed, this.more);
    card.toggleAttribute("data-clipped", this.lift.fixed && overflows(card));
  }

  /** Keep the lifted card where the drag started while its slot moves in the grid. */
  placeLifted() {
    if (!this.lift || !this.grid) return;
    const slot = this.slot(this.lift.id);
    const card = slot && this.card(slot);
    if (!slot || !card) return;
    // offsetLeft/Top ignore running FLIP transforms.
    const left = this.lift.left - slot.offsetLeft;
    const top = this.lift.top - slot.offsetTop;
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    // The handle and size tag ride on the card's corner.
    const right = slot.offsetWidth - (left + card.offsetWidth);
    const bottom = slot.offsetHeight - (top + card.offsetHeight);
    const handle = slot.querySelector<HTMLElement>(":scope > .tile-handle");
    const tag = slot.querySelector<HTMLElement>(":scope > .tile-size-tag");
    if (handle) Object.assign(handle.style, { right: `${right + 4}px`, bottom: `${bottom + 4}px` });
    if (tag) Object.assign(tag.style, { right: `${right + 36}px`, bottom: `${bottom + 9}px` });
  }

  /** Back in the grid: the handle and tag return to the slot's corner. */
  clearLifted(slot: HTMLElement) {
    for (const el of slot.querySelectorAll<HTMLElement>(":scope > .tile-handle, :scope > .tile-size-tag")) {
      el.style.right = "";
      el.style.bottom = "";
    }
  }

  /**
   * FLIP: run `change`, then let every tile that moved or changed size glide there from where it was.
   * Rects are read before running animations are cancelled, so a retarget starts mid-flight. A lifted
   * tile's slot is the drop outline: its ::before glides instead, so the dragged card stays put.
   */
  flip(change: () => void) {
    if (!this.grid || reducedMotion()) {
      change();
      return;
    }
    const slots = this.slots();
    const before = new Map(slots.map((s) => [s, s.getBoundingClientRect()]));
    for (const s of slots) {
      for (const a of s.getAnimations({ subtree: true })) if ((a.effect as KeyframeEffect | null)?.target === s) a.cancel();
    }
    change();
    for (const s of slots) {
      if (!s.isConnected) continue;
      glide(s, before.get(s)!, this.lift?.id === s.dataset.tile ? "::before" : undefined);
    }
  }
}

/** Animate a slot from where it was (`a`) to where it is now. */
function glide(s: HTMLElement, a: DOMRect, pseudoElement?: string) {
  const b = s.getBoundingClientRect();
  const dx = a.left - b.left;
  const dy = a.top - b.top;
  const resized = Math.abs(a.width - b.width) >= 0.5 || Math.abs(a.height - b.height) >= 0.5;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !resized) return;
  const from: Keyframe = { transform: `translate(${dx}px, ${dy}px)` };
  const to: Keyframe = { transform: "none" };
  if (resized) {
    Object.assign(from, { width: `${a.width}px`, height: `${a.height}px` });
    Object.assign(to, { width: `${b.width}px`, height: `${b.height}px` });
  }
  s.animate([from, to], { duration: 260, easing: EASE_OUT, pseudoElement });
}

/**
 * FLIP across several grids, for tiles moved in the editor. Take the snapshot before the change is
 * rendered (it includes running glides, so a retarget starts mid-flight), play it once the grids are
 * packed again. Tiles are matched by id, so one that changed group glides there too.
 */
export function snapshotTiles(root: HTMLElement): Map<string, DOMRect> {
  return new Map([...root.querySelectorAll<HTMLElement>("[data-tile]")].map((s) => [s.dataset.tile!, s.getBoundingClientRect()]));
}

export function playTiles(root: HTMLElement, before: Map<string, DOMRect>) {
  if (reducedMotion()) return;
  for (const s of root.querySelectorAll<HTMLElement>("[data-tile]")) {
    const a = before.get(s.dataset.tile!);
    if (!a) continue;
    for (const anim of s.getAnimations()) anim.cancel();
    glide(s, a);
  }
}
