/*
 * Moving tiles in the editor's layout, as pure functions over the groups of services.yaml.
 * Tiles are keyed by the editor's stable `_key`. A position is a group index and an index in that
 * group, counted after the moved tile was taken out.
 */

export type Keyed = { _key: string };
export type Arranged<S extends Keyed = Keyed> = { services: S[] };
export interface Pos {
  g: number;
  i: number;
}
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** What the pointer is over: a tile (and which half of it), or a group with no tile under the pointer. */
export type Over = { tile: string; side: "before" | "after" } | { group: number };
export type Direction = "left" | "right" | "up" | "down";

export function findTile(groups: Arranged[], key: string): Pos | undefined {
  for (let g = 0; g < groups.length; g++) {
    const i = groups[g].services.findIndex((s) => s._key === key);
    if (i !== -1) return { g, i };
  }
}

/** The tile moved to `to`. Groups that don't change keep their identity. */
export function moveTile<S extends Keyed, G extends Arranged<S>>(groups: G[], key: string, to: Pos): G[] {
  const from = findTile(groups, key);
  if (!from || !groups[to.g]) return groups;
  const tile = groups[from.g].services[from.i];
  const out = groups.map((g, gi) => (gi === from.g ? { ...g, services: g.services.filter((s) => s._key !== key) } : g));
  const target = out[to.g];
  const i = Math.max(0, Math.min(to.i, target.services.length));
  out[to.g] = { ...target, services: [...target.services.slice(0, i), tile, ...target.services.slice(i)] };
  return out;
}

/** Which half of a tile the pointer is in: the left half drops before it, the right half after. */
export const sideOf = (x: number, box: Pick<Box, "left" | "width">): "before" | "after" => (x < box.left + box.width / 2 ? "before" : "after");

/** Where a dragged tile goes for what the pointer is over, or undefined when it stays put. */
export function dropPosition(groups: Arranged[], key: string, over: Over): Pos | undefined {
  const from = findTile(groups, key);
  if (!from) return;
  if ("group" in over) {
    // Over a group but not over one of its tiles: join it at the end, or stay where it is.
    if (over.group === from.g || !groups[over.group]) return;
    return { g: over.group, i: groups[over.group].services.length };
  }
  if (over.tile === key) return;
  const t = findTile(groups, over.tile);
  if (!t) return;
  let i = over.side === "before" ? t.i : t.i + 1;
  if (t.g === from.g && from.i < t.i + (over.side === "after" ? 1 : 0)) i -= 1;
  if (t.g === from.g && i === from.i) return;
  return { g: t.g, i };
}

const overlapX = (a: Box, b: Box) => Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1;
const centerX = (b: Box) => b.left + b.width / 2;

/**
 * Keyboard moves. Left and right step one place in reading order, into the next group at the ends.
 * Up and down go to the tile above or below on screen (`boxes` holds the group's tiles, in grid
 * coordinates); past the first or last row they go to the end of the group above or the start of the
 * group below. Undefined when there is nowhere to go.
 */
export function keyStep(groups: Arranged[], key: string, dir: Direction, boxes: Map<string, Box>): Pos | undefined {
  const from = findTile(groups, key);
  if (!from) return;
  const list = groups[from.g].services;
  const prevGroup = from.g > 0 ? { g: from.g - 1, i: groups[from.g - 1].services.length } : undefined;
  const nextGroup = from.g < groups.length - 1 ? { g: from.g + 1, i: 0 } : undefined;
  if (dir === "left") return from.i > 0 ? { g: from.g, i: from.i - 1 } : prevGroup;
  if (dir === "right") return from.i < list.length - 1 ? { g: from.g, i: from.i + 1 } : nextGroup;

  const me = boxes.get(key);
  if (!me) return dir === "up" ? prevGroup : nextGroup;
  const up = dir === "up";
  const candidates = list.flatMap((s, i) => {
    const b = boxes.get(s._key);
    if (!b || s._key === key) return [];
    const beyond = up ? b.top + b.height <= me.top + 1 : b.top >= me.top + me.height - 1;
    return beyond ? [{ i, b }] : [];
  });
  if (!candidates.length) return up ? prevGroup : nextGroup;
  // Prefer tiles straight above or below, then the nearest row, then the nearest column.
  const dist = (b: Box) => (up ? me.top - (b.top + b.height) : b.top - (me.top + me.height));
  candidates.sort(
    (a, b) =>
      Number(overlapX(b.b, me)) - Number(overlapX(a.b, me)) ||
      dist(a.b) - dist(b.b) ||
      Math.abs(centerX(a.b) - centerX(me)) - Math.abs(centerX(b.b) - centerX(me)),
  );
  // Same semantics as moving in a list: the tile takes the target's index.
  return { g: from.g, i: candidates[0].i };
}

/** Same tiles in the same groups and order. */
export function sameArrangement(a: Arranged[], b: Arranged[]): boolean {
  return a.length === b.length && a.every((g, gi) => g.services.length === b[gi].services.length && g.services.every((s, i) => s._key === b[gi].services[i]._key));
}

/** Every tile back to its default size. */
export function withoutSizes<S extends { size?: unknown }, G extends { services: S[] }>(groups: G[]): G[] {
  return groups.map((g) => ({ ...g, services: g.services.map((s) => withSize(s, undefined)) }));
}

/** The service with a new size, or without one (the default) for undefined. */
export function withSize<S extends { size?: unknown }>(s: S, size: unknown): S {
  const { size: _old, ...rest } = s; // eslint-disable-line @typescript-eslint/no-unused-vars
  return (size === undefined ? rest : { ...rest, size }) as S;
}
