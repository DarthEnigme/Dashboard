/*
 * Tile motion: one FLIP for every way tiles move (resizing, moving in the editor) and the drop of a
 * resized card into its cell, all on the same duration and curve.
 */

export const MOTION = { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" } as const;

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const slots = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>("[data-tile]")];

/**
 * Where every tile is, by id. Take it before the change is rendered: it includes running glides, so a
 * retarget starts mid-flight.
 */
export function snapshot(root: ParentNode): Map<string, DOMRect> {
  return new Map(slots(root).map((s) => [s.dataset.tile!, s.getBoundingClientRect()]));
}

/**
 * Once the grids are packed again, let every tile that moved or changed size glide there from where it
 * was. Tiles are matched by id, so one that changed group glides there too. A lifted tile's slot is the
 * drop outline: its ::before glides instead, so the card being dragged stays put.
 */
export function play(root: ParentNode, before: Map<string, DOMRect>, { liftedId }: { liftedId?: string } = {}) {
  if (reducedMotion()) return;
  for (const s of slots(root)) {
    const a = before.get(s.dataset.tile!);
    if (!a) continue;
    // The slot's own glides (and its ::before's), not the card's drop.
    for (const anim of s.getAnimations({ subtree: true })) if ((anim.effect as KeyframeEffect | null)?.target === s) anim.cancel();
    const b = s.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    const resized = Math.abs(a.width - b.width) >= 0.5 || Math.abs(a.height - b.height) >= 0.5;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !resized) continue;
    const from: Keyframe = { transform: `translate(${dx}px, ${dy}px)` };
    const to: Keyframe = { transform: "none" };
    if (resized) {
      Object.assign(from, { width: `${a.width}px`, height: `${a.height}px` });
      Object.assign(to, { width: `${b.width}px`, height: `${b.height}px` });
    }
    s.animate([from, to], { ...MOTION, pseudoElement: s.dataset.tile === liftedId ? "::before" : undefined });
  }
}

/** Ease an element between two boxes (inline styles); `to` stays set. Null with reduced motion. */
export function glideBox(el: HTMLElement, from: Partial<CSSStyleDeclaration>, to: Partial<CSSStyleDeclaration>): Animation | null {
  Object.assign(el.style, to);
  if (reducedMotion()) return null;
  return el.animate([from as Keyframe, to as Keyframe], MOTION);
}
