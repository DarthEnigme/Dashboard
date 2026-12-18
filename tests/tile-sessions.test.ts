import { describe, expect, it } from "vitest";
import { resolveTile, type TileLayout } from "@/lib/config/tileSize";
import { idle, resizeReducer, shownLayout } from "@/components/tiles/resizeSession";
import { moveReducer, noMove, type MoveState } from "@/components/tiles/moveSession";
import { tileContent } from "@/components/tiles/content";
import type { Box } from "@/components/tiles/arrange";

const fit = (cols: number, full = false): TileLayout => ({ cols, height: "fit", full });

describe("resizeReducer", () => {
  const saved = fit(3);

  it("previews a size, then drops it (saved or cancelled)", () => {
    let s = resizeReducer(idle, { type: "preview", id: "a", layout: fit(5) });
    expect(shownLayout(s, "a", saved)).toEqual(fit(5));
    expect(shownLayout(s, "b", saved)).toBe(saved);
    expect(s.said).toBe("a");
    s = resizeReducer(s, { type: "drop", id: "a" });
    expect(s.preview).toBeNull();
    expect(shownLayout(s, "a", saved)).toBe(saved);
  });

  it("keeps the same state for the same preview", () => {
    const s = resizeReducer(idle, { type: "preview", id: "a", layout: fit(5) });
    expect(resizeReducer(s, { type: "preview", id: "a", layout: fit(5) })).toBe(s);
  });

  it("lands a lifted tile after the drop, and only then", () => {
    let s = resizeReducer(idle, { type: "lift", lift: { id: "a", left: 10, top: 20 } });
    expect(resizeReducer(s, { type: "landed", id: "a" })).toBe(s);
    s = resizeReducer(s, { type: "preview", id: "a", layout: fit(6) });
    s = resizeReducer(s, { type: "drop", id: "a" });
    expect(s.lift).toEqual({ id: "a", left: 10, top: 20, landing: true });
    expect(s.preview).toBeNull();
    s = resizeReducer(s, { type: "landed", id: "a" });
    expect(s.lift).toBeNull();
  });

  it("a new lift replaces a landing one", () => {
    let s = resizeReducer(idle, { type: "lift", lift: { id: "a", left: 0, top: 0 } });
    s = resizeReducer(s, { type: "drop", id: "a" });
    s = resizeReducer(s, { type: "lift", lift: { id: "a", left: 0, top: 0 } });
    expect(resizeReducer(s, { type: "landed", id: "a" }).lift).toEqual({ id: "a", left: 0, top: 0 });
  });
});

describe("moveReducer", () => {
  type G = { name: string; services: { _key: string; name: string }[] };
  const group = (name: string, keys: string[]): G => ({ name, services: keys.map((k) => ({ _key: k, name: k })) });
  const groups = [group("A", ["a", "b", "c"]), group("B", ["d"])];
  const order = (gs: G[] | null) => gs?.map((g) => g.services.map((s) => s._key).join(""));
  const init = noMove as MoveState<G>;
  const none = new Map<string, Box>();

  it("previews a pointer drag once per place, and saves on drop", () => {
    let s = moveReducer(init, { type: "start", drag: { key: "a", type: "tile" }, groups });
    expect(s.preview).toBe(groups);
    s = moveReducer(s, { type: "over", target: { tile: "b", side: "after" } });
    expect(order(s.preview)).toEqual(["bac", "d"]);
    // Same place again: the tile that just moved under the pointer doesn't swing it back.
    expect(moveReducer(s, { type: "over", target: { tile: "b", side: "after" } })).toBe(s);
    s = moveReducer(s, { type: "drop" });
    expect(s).toMatchObject({ drag: null, dropped: true });
    expect(order(s.preview)).toEqual(["bac", "d"]);
    s = moveReducer(s, { type: "saved" });
    expect(s).toMatchObject({ preview: null, dropped: false });
  });

  it("joins another group at its end", () => {
    let s = moveReducer(init, { type: "start", drag: { key: "a", type: "tile" }, groups });
    s = moveReducer(s, { type: "over", target: { group: 1 } });
    expect(order(s.preview)).toEqual(["bc", "da"]);
  });

  it("a group drag doesn't preview tiles", () => {
    let s = moveReducer(init, { type: "start", drag: { key: "A", type: "group" }, groups });
    expect(s.preview).toBeNull();
    s = moveReducer(s, { type: "over", target: { group: 1 } });
    expect(s.preview).toBeNull();
    expect(moveReducer(s, { type: "drop" }).dropped).toBe(false);
  });

  it("keyboard: pick, step, cancel puts it back", () => {
    let s = moveReducer(init, { type: "pick", key: "a", groups });
    expect(s.said).toEqual({ kind: "picked", key: "a" });
    s = moveReducer(s, { type: "step", dir: "right", boxes: none });
    expect(order(s.preview)).toEqual(["bac", "d"]);
    expect(s.said).toEqual({ kind: "moved", key: "a" });
    s = moveReducer(s, { type: "cancel" });
    expect(s).toMatchObject({ preview: null, keyed: null, dropped: false, said: { kind: "cancelled", key: "a" } });
  });

  it("keyboard: a step with nowhere to go changes nothing; drop announces", () => {
    let s = moveReducer(init, { type: "pick", key: "d", groups });
    expect(moveReducer(s, { type: "step", dir: "right", boxes: none })).toBe(s);
    s = moveReducer(s, { type: "drop" });
    expect(s).toMatchObject({ keyed: null, dropped: true, said: { kind: "dropped", key: "d" } });
  });

  it("a tile picked up right after a drop moves on from the dropped arrangement", () => {
    let s = moveReducer(init, { type: "pick", key: "a", groups });
    s = moveReducer(s, { type: "step", dir: "right", boxes: none });
    s = moveReducer(s, { type: "drop" });
    s = moveReducer(s, { type: "pick", key: "c", groups });
    s = moveReducer(s, { type: "saved" });
    expect(s.keyed).toBe("c");
    expect(order(s.preview)).toEqual(["bac", "d"]);
  });
});

describe("tileContent", () => {
  it("keeps the default tiles' content: four fields, the compact list, no trend lines", () => {
    const c = tileContent(resolveTile(undefined, 3));
    expect(c).toMatchObject({ fields: 4, sparks: 0, charts: "small", big: false, detail: false });
    expect(c.listRows(10, 3)).toBe(3);
    expect(c.listRows(10)).toBe(0);
  });

  it("grows with every column up to half the grid, then shows every field", () => {
    expect([2, 3, 4, 5, 6, 12].map((cols) => tileContent(fit(cols)).fields)).toEqual([4, 4, 5, 6, undefined, undefined]);
    expect([3, 4, 5, 6, 12].map((cols) => tileContent(fit(cols)).listRows(20, 3))).toEqual([3, 4, 5, 6, 6]);
    expect([3, 4, 5, 6, 12].map((cols) => tileContent(fit(cols)).sparks)).toEqual([0, 0, 1, 2, 2]);
    expect(tileContent(resolveTile("wide", 3))).toMatchObject({ fields: undefined, sparks: 2, charts: "wide" });
  });

  it("full tiles get everything (fit.ts drops by height); lists without a compact count need the width", () => {
    const tall = tileContent(resolveTile("tall", 3));
    expect(tall).toMatchObject({ fields: undefined, sparks: undefined, charts: "tall", big: true });
    expect(tall.listRows(10)).toBe(0);
    expect(tall.listRows(10, 3)).toBe(10);
    const large = tileContent(resolveTile("large", 3));
    expect(large.charts).toBe("large");
    expect(large.listRows(10)).toBe(10);
    expect(tileContent({ cols: 4, height: 240, full: true }).charts).toBe("tall");
  });

  it("the service page shows everything", () => {
    const c = tileContent();
    expect(c).toMatchObject({ fields: undefined, sparks: undefined, charts: "detail", detail: true });
    expect(c.listRows(10)).toBe(10);
  });
});
