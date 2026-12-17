import { describe, expect, it } from "vitest";
import { dropPosition, findTile, keyStep, moveTile, sameArrangement, sideOf, withoutSizes, type Box } from "@/components/tiles/arrange";

const group = (name: string, keys: string[]) => ({ name, services: keys.map((k) => ({ _key: k, name: k.toUpperCase() })) });
const groups = () => [group("Infra", ["a", "b", "c", "d"]), group("Media", ["e", "f"]), group("Empty", [])];
const order = (gs: { services: { _key: string }[] }[]) => gs.map((g) => g.services.map((s) => s._key).join(""));

describe("moveTile", () => {
  it("moves within a group like a list", () => {
    expect(order(moveTile(groups(), "a", { g: 0, i: 2 }))).toEqual(["bcad", "ef", ""]);
    expect(order(moveTile(groups(), "d", { g: 0, i: 0 }))).toEqual(["dabc", "ef", ""]);
  });

  it("moves across groups, into empty ones too", () => {
    expect(order(moveTile(groups(), "b", { g: 1, i: 1 }))).toEqual(["acd", "ebf", ""]);
    expect(order(moveTile(groups(), "e", { g: 2, i: 0 }))).toEqual(["abcd", "f", "e"]);
  });

  it("keeps untouched groups and clamps the index", () => {
    const gs = groups();
    const next = moveTile(gs, "a", { g: 0, i: 99 });
    expect(order(next)).toEqual(["bcda", "ef", ""]);
    expect(next[1]).toBe(gs[1]);
    expect(moveTile(gs, "zz", { g: 0, i: 0 })).toBe(gs);
  });
});

describe("dropPosition", () => {
  const drop = (key: string, over: Parameters<typeof dropPosition>[2]) => {
    const gs = groups();
    const to = dropPosition(gs, key, over);
    return to && order(moveTile(gs, key, to));
  };

  it("drops before or after the tile under the pointer", () => {
    expect(drop("a", { tile: "c", side: "before" })).toEqual(["bacd", "ef", ""]);
    expect(drop("a", { tile: "c", side: "after" })).toEqual(["bcad", "ef", ""]);
    expect(drop("d", { tile: "a", side: "before" })).toEqual(["dabc", "ef", ""]);
    expect(drop("d", { tile: "b", side: "after" })).toEqual(["abdc", "ef", ""]);
    expect(drop("a", { tile: "f", side: "after" })).toEqual(["bcd", "efa", ""]);
  });

  it("does nothing where the tile already is", () => {
    expect(drop("a", { tile: "a", side: "after" })).toBeUndefined();
    expect(drop("a", { tile: "b", side: "before" })).toBeUndefined();
    expect(drop("b", { tile: "a", side: "after" })).toBeUndefined();
    expect(drop("a", { group: 0 })).toBeUndefined();
  });

  it("joins a group at its end when over the group but no tile", () => {
    expect(drop("a", { group: 1 })).toEqual(["bcd", "efa", ""]);
    expect(drop("a", { group: 2 })).toEqual(["bcd", "ef", "a"]);
  });

  it("is stable: once moved, the same pointer position asks for no further move", () => {
    // Pointer in the left half of c: a goes before c; c shifts right, so the pointer stays in its left half.
    const gs = groups();
    const once = moveTile(gs, "a", dropPosition(gs, "a", { tile: "c", side: "before" })!);
    expect(dropPosition(once, "a", { tile: "c", side: "before" })).toBeUndefined();
    const after = moveTile(gs, "a", dropPosition(gs, "a", { tile: "c", side: "after" })!);
    expect(dropPosition(after, "a", { tile: "c", side: "after" })).toBeUndefined();
  });
});

describe("sideOf", () => {
  it("splits a tile in halves", () => {
    expect(sideOf(10, { left: 0, width: 100 })).toBe("before");
    expect(sideOf(60, { left: 0, width: 100 })).toBe("after");
  });
});

describe("keyStep", () => {
  // Infra on a 4-wide row: a b c on the first row (c is twice as wide), d below a.
  const box = (left: number, top: number, width = 100, height = 100): Box => ({ left, top, width, height });
  const boxes = new Map([
    ["a", box(0, 0)],
    ["b", box(116, 0)],
    ["c", box(232, 0, 216)],
    ["d", box(0, 116)],
    ["e", box(0, 0)],
    ["f", box(116, 0)],
  ]);
  const step = (key: string, dir: Parameters<typeof keyStep>[2]) => {
    const gs = groups();
    const to = keyStep(gs, key, dir, boxes);
    return to && order(moveTile(gs, key, to));
  };

  it("steps left and right in reading order, across group ends", () => {
    expect(step("b", "left")).toEqual(["bacd", "ef", ""]);
    expect(step("b", "right")).toEqual(["acbd", "ef", ""]);
    expect(step("d", "right")).toEqual(["abc", "def", ""]);
    expect(step("e", "left")).toEqual(["abcde", "f", ""]);
    expect(step("f", "right")).toEqual(["abcd", "e", "f"]);
    expect(step("a", "left")).toBeUndefined();
  });

  it("goes to the tile above or below on screen", () => {
    expect(step("a", "down")).toEqual(["bcda", "ef", ""]);
    expect(step("d", "up")).toEqual(["dabc", "ef", ""]);
  });

  it("leaves the group past the first or last row", () => {
    expect(step("b", "up")).toBeUndefined();
    expect(step("d", "down")).toEqual(["abc", "def", ""]);
    expect(step("e", "up")).toEqual(["abcde", "f", ""]);
  });

  it("finds the group by its tiles when it has no boxes", () => {
    expect(findTile(groups(), "f")).toEqual({ g: 1, i: 1 });
    const gs = groups();
    expect(keyStep(gs, "a", "down", new Map())).toEqual({ g: 1, i: 0 });
  });
});

describe("sameArrangement and withoutSizes", () => {
  it("compares order only", () => {
    expect(sameArrangement(groups(), groups())).toBe(true);
    expect(sameArrangement(groups(), moveTile(groups(), "a", { g: 0, i: 1 }))).toBe(false);
  });

  it("drops every size", () => {
    const gs = [{ name: "G", services: [{ _key: "a", name: "A", size: "wide" }, { _key: "b", name: "B" }] }];
    expect(withoutSizes(gs)[0].services).toEqual([{ _key: "a", name: "A" }, { _key: "b", name: "B" }]);
  });
});
