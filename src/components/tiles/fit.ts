import { ceilHeight } from "@/lib/config/tileSize";

/*
 * Fit a tile's content to its height instead of cropping it. Inside a tile card:
 *   [data-drop="1"]  extras (captions, chart labels) go first,
 *   [data-drop="2"]  then charts,
 *   [data-fit-list]  then list rows, whole rows only, with "+N more" (from the list's data-more).
 * The header, the fields and the uptime bars have no marker: they always stay.
 * Hidden parts get a data-hide attribute, which React leaves alone.
 */

const HIDE = "data-hide";

/** Bottom of the last in-flow child: open menus and other floating parts don't count. */
function contentBottom(card: HTMLElement): number {
  let bottom = 0;
  for (const el of card.children) {
    if (!(el instanceof HTMLElement) || el.hasAttribute(HIDE)) continue;
    const pos = getComputedStyle(el).position;
    if (pos === "absolute" || pos === "fixed") continue;
    bottom = Math.max(bottom, el.offsetTop + el.offsetHeight);
  }
  return bottom;
}

function overflows(card: HTMLElement): boolean {
  const pad = parseFloat(getComputedStyle(card).paddingBottom) || 0;
  return contentBottom(card) > card.clientHeight - pad + 1;
}

function reset(card: HTMLElement) {
  card.querySelectorAll(`[${HIDE}]`).forEach((e) => e.removeAttribute(HIDE));
  card.querySelectorAll("[data-more]").forEach((e) => e.removeAttribute("data-more"));
}

const listRows = (card: HTMLElement) =>
  [...card.querySelectorAll<HTMLElement>("[data-fit-list]")].map((ul) => ({ ul, rows: [...ul.children] as HTMLElement[] }));

/** Show everything (fit-height tiles), or drop parts in order until the content fits the card's height. */
function fitCard(card: HTMLElement, fixed: boolean, more: (n: number) => string) {
  reset(card);
  if (!fixed || !overflows(card)) return;
  for (const level of ["1", "2"]) {
    card.querySelectorAll(`[data-drop="${level}"]`).forEach((e) => e.setAttribute(HIDE, ""));
    if (!overflows(card)) return;
  }
  for (const { ul, rows } of listRows(card).reverse()) {
    for (let i = rows.length - 1, n = 1; i >= 1; i--, n++) {
      rows[i].setAttribute(HIDE, "");
      ul.setAttribute("data-more", more(n));
      if (!overflows(card)) return;
    }
  }
}

/** Fit the card's content to its height (or show everything), and fade its bottom edge if the essentials still overflow. */
export function fitTo(card: HTMLElement, fixed: boolean, more: (n: number) => string) {
  fitCard(card, fixed, more);
  card.toggleAttribute("data-clipped", fixed && overflows(card));
}

/** Smallest height that still shows the essentials at the card's current width. Leaves the card as it found it. */
export function measureMin(card: HTMLElement, more: (n: number) => string): number {
  const prev = card.style.height;
  card.style.height = "auto";
  card.querySelectorAll("[data-drop]").forEach((e) => e.setAttribute(HIDE, ""));
  for (const { ul, rows } of listRows(card)) {
    rows.slice(1).forEach((r) => r.setAttribute(HIDE, ""));
    if (rows.length > 1) ul.setAttribute("data-more", more(rows.length - 1));
  }
  const min = ceilHeight(card.offsetHeight);
  reset(card);
  card.style.height = prev;
  return min;
}
