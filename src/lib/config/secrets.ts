import { MASK } from "./schema";

// Secrets reach the editor masked (sanitize.ts). Whatever comes back from it, to save or to test,
// gets its masks replaced by the saved values here, by one rule: the value at the same place in
// the saved data, with list items matched as the YAML writer matches them, and never across a
// change of `type` (a widget's or a check's secret doesn't move to another integration).

const ORIG = "_orig";

/** The name an item had when the editor loaded it (`_orig`), else its name. */
export function itemKey(v: unknown): string | undefined {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const k = o[ORIG] ?? o.name;
    return typeof k === "string" ? k : undefined;
  }
  return undefined;
}

/**
 * The old item each new item continues, or undefined for a new one. Named items find theirs by
 * name; nameless ones (info widgets) take the old item at the same position if no one claimed it.
 * Each old item is used once.
 */
export function matchItems<T>(values: readonly unknown[], olds: readonly T[], nameOf: (old: T) => string | undefined): (T | undefined)[] {
  const byName = new Map<string, T>();
  for (const o of olds) {
    const k = nameOf(o);
    if (k !== undefined && !byName.has(k)) byName.set(k, o);
  }
  const used = new Set<T>();
  const matches = values.map((v) => {
    const k = itemKey(v);
    const m = k !== undefined ? byName.get(k) : undefined;
    if (m !== undefined) {
      byName.delete(k!);
      used.add(m);
    }
    return m;
  });
  values.forEach((v, i) => {
    if (matches[i] !== undefined || itemKey(v) !== undefined) return;
    const m = olds[i];
    if (m !== undefined && !used.has(m)) {
      matches[i] = m;
      used.add(m);
    }
  });
  return matches;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const plainName = (o: unknown) => (isRecord(o) && typeof o.name === "string" ? o.name : undefined);

/** `value` with each mask replaced by the saved value at the same place; a mask with nothing to take stays. */
export function restoreSecrets(value: unknown, saved: unknown): unknown {
  if (value === MASK) return saved !== undefined && saved !== null && typeof saved !== "object" ? saved : MASK;
  if (Array.isArray(value)) {
    const matches = matchItems(value, Array.isArray(saved) ? saved : [], plainName);
    return value.map((v, i) => restoreSecrets(v, matches[i]));
  }
  if (isRecord(value)) {
    const from = isRecord(saved) && (value.type === undefined || saved.type === value.type) ? saved : {};
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restoreSecrets(v, from[k])]));
  }
  return value;
}

/** Top-level keys of `o` still holding a mask somewhere (nothing saved to restore it from). */
export const unresolvedSecrets = (o: Record<string, unknown>): string[] => Object.keys(o).filter((k) => JSON.stringify(o[k])?.includes(MASK));
