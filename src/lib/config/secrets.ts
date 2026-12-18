import { isSecretField, MASK } from "./schema";

// Secrets reach the editor masked (sanitize.ts). Whatever comes back from it, to save or to test,
// gets its masks replaced by the saved values here, by one rule: the value at the same place in
// the saved data, with list items matched as the YAML writer matches them. A secret never follows
// an integration's settings to another `type` or to another host (a widget's key isn't sent to an
// address an editor just typed); a mask left behind asks for the value again.

/**
 * A list item's origin, the editor's mark of where it was in the file when loaded (markOrigins):
 * its name there, or its index for an item without a name. Like every "_" key, never written.
 */
export const ORIG = "_orig";

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const plainName = (o: unknown) => (isRecord(o) && typeof o.name === "string" ? o.name : undefined);

/**
 * `v` with each record in a list, at any depth, marked with its origin as the file holds it now:
 * after loading it, and again after saving it. With `newKey`, each also keeps or gets a `_key`
 * (React and drag-and-drop keys).
 */
export function markOrigins<T>(v: T, newKey?: () => string, at?: number): T {
  if (Array.isArray(v)) return v.map((x, i) => markOrigins(x, newKey, i)) as T;
  if (!isRecord(v)) return v;
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, markOrigins(x, newKey)]));
  if (at === undefined) return o as T;
  const key = newKey ? { _key: typeof o._key === "string" ? o._key : newKey() } : {};
  return { ...o, ...key, [ORIG]: plainName(o) ?? at } as T;
}

/** Whether `v` holds, at any depth, a key the editor gets masked (maskRaw's rule for settings). */
function holdsSecret(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(holdsSecret);
  return isRecord(v) && Object.entries(v).some(([k, x]) => isSecretField(k) || holdsSecret(x));
}

/**
 * markOrigins for the lists that need it: those with an item that can hold a secret (a key named
 * as maskRaw masks it: auth.providers' clientSecret, any list of the kind added later). Their items
 * then keep their own secrets through a reorder or a delete, as in the layout editor. Every other
 * list stays plain data (custom themes are exported and compared as JSON), as it reads in the file.
 * The settings page marks what it loads, and again what it saved.
 */
export function markSecretLists<T>(v: T): T {
  if (Array.isArray(v)) return (holdsSecret(v) ? markOrigins(v) : v.map(markSecretLists)) as T;
  if (!isRecord(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, markSecretLists(x)])) as T;
}

/** `v` without the editor's "_" keys, at any depth (as YAML text shows it). */
export function stripMeta(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripMeta);
  if (!isRecord(v)) return v;
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (k.startsWith("_") ? [] : [[k, stripMeta(x)]])));
}

/**
 * A list edited as YAML text (`after`, parsed) with the origins its items had in `before` (the
 * value the text was made from). An item left as it was is the same one wherever it moved; with
 * nothing added or removed, an edited item is the one that was at its place. Text can't tell apart
 * items that differ only in a masked secret: such an item counts as moved only when it stayed at
 * its place. Any other item of a marked list is new: its origin is null, so it takes no saved
 * secret, and the list still reads as the editor's (matchItems never pairs it by position).
 */
export function keepOrigins(before: unknown, after: unknown): unknown {
  if (!Array.isArray(before) || !Array.isArray(after)) return after;
  const text = (x: unknown) => JSON.stringify(stripMeta(x));
  const free = new Set(before.keys());
  const same = after.map((a, i) => {
    const alike = [...free].filter((j) => text(before[j]) === text(a));
    const j = alike.length === 1 ? alike[0] : alike.includes(i) && before.length === after.length ? i : undefined;
    if (j !== undefined) free.delete(j);
    return j === undefined ? undefined : before[j];
  });
  const marked = before.some((b) => isRecord(b) && b[ORIG] !== undefined);
  const meta = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith("_")));
  return after.map((a, i) => {
    if (same[i] !== undefined) return same[i];
    const was = before[i];
    if (before.length === after.length && free.has(i) && isRecord(a) && isRecord(was)) return { ...meta(was), ...a };
    return marked && isRecord(a) ? { ...a, [ORIG]: null } : a;
  });
}

/** The name an item had when the editor loaded it (`_orig`), else its name; none for an item marked by its index. */
export function itemKey(v: unknown): string | undefined {
  if (isRecord(v)) {
    const k = v[ORIG] ?? v.name;
    return typeof k === "string" ? k : undefined;
  }
  return undefined;
}

/** The index an item without a name had when the editor loaded it (markOrigins). */
function originIndex(v: unknown): number | undefined {
  const at = isRecord(v) ? v[ORIG] : undefined;
  return typeof at === "number" && Number.isInteger(at) && at >= 0 ? at : undefined;
}

/**
 * The old item each new item continues, or undefined for a new one. Named items find theirs by
 * name; nameless ones (info widgets, calendar sources) by origin: the old item at the index they
 * were loaded from, if it is still nameless and `fits` them. A list with origins came whole from
 * the editor, so an old item no origin claims was deleted, and an item without one is new: neither
 * is paired. Only a list without any (another client) pairs a nameless item with a nameless old
 * item that fits: the one at the same position, else the first one free. Each old item is used once.
 */
export function matchItems<T>(
  values: readonly unknown[],
  olds: readonly T[],
  nameOf: (old: T) => string | undefined,
  fits: (value: unknown, old: T) => boolean = () => true,
): (T | undefined)[] {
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
    const at = originIndex(v);
    const m = at === undefined ? undefined : olds[at];
    if (m === undefined || used.has(m)) return;
    // Claimed even when it no longer fits (another type or host): its secrets go nowhere else.
    used.add(m);
    if (nameOf(m) === undefined && fits(v, m)) matches[i] = m;
  });
  if (values.some((v) => isRecord(v) && v[ORIG] !== undefined)) return matches;
  values.forEach((v, i) => {
    if (matches[i] !== undefined || itemKey(v) !== undefined) return;
    const free = (m: T | undefined): m is T => m !== undefined && !used.has(m) && nameOf(m) === undefined && fits(v, m);
    // The same position first; after a deletion above it, the first free item it fits.
    const m = free(olds[i]) ? olds[i] : olds.find(free);
    if (m !== undefined) {
      matches[i] = m;
      used.add(m);
    }
  });
  return matches;
}

/** Where an integration's settings send requests: the URL's host and port, or a bare `host`. */
function endpoint(o: Record<string, unknown>): string | undefined {
  if (typeof o.url === "string") {
    try {
      return new URL(o.url).host.toLowerCase();
    } catch {
      return o.url;
    }
  }
  return typeof o.host === "string" ? o.host.toLowerCase() : undefined;
}

/**
 * The saved record `value` may take secrets from. Integration settings (records with a `type`:
 * widgets, checks, sources) only from the same type at the same host; anything else as it is.
 */
function sameSettings(value: unknown, saved: unknown): boolean {
  if (!isRecord(value) || !isRecord(saved)) return false;
  if (value.type === undefined) return true;
  return saved.type === value.type && endpoint(value) === endpoint(saved);
}

/** The one item in `pool` (saved items at the same depth anywhere in the file) named `name`. */
function onlyNamed(pool: readonly unknown[], name: string): unknown {
  const found = pool.filter((o) => plainName(o) === name);
  return found.length === 1 ? found[0] : undefined;
}

/**
 * `value` with masks restored from `saved`. `pool` holds every saved value at the same depth, so
 * an item moved to another list (a tile dragged into another group) still finds its saved self.
 */
function restore(value: unknown, saved: unknown, pool: readonly unknown[]): unknown {
  if (value === MASK) return saved !== undefined && saved !== null && typeof saved !== "object" ? saved : MASK;
  if (Array.isArray(value)) {
    const items = pool.flatMap((a) => (Array.isArray(a) ? a : []));
    const olds = Array.isArray(saved) ? saved : [];
    const matches = matchItems(value, olds, plainName, sameSettings);
    // A named item with no saved sibling of its name came from another list, unless it is new.
    const claimed = new Set(matches);
    const found = value.map((v, i) => {
      if (matches[i] !== undefined || !isRecord(v) || typeof v[ORIG] !== "string") return matches[i];
      const moved = onlyNamed(items, v[ORIG]);
      return moved !== undefined && !claimed.has(moved) && !olds.includes(moved) ? moved : undefined;
    });
    return value.map((v, i) => restore(v, found[i], items));
  }
  if (isRecord(value)) {
    const from = sameSettings(value, saved) ? (saved as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restore(v, from[k], pool.flatMap((r) => (isRecord(r) ? [r[k]] : [])))]));
  }
  return value;
}

/** `value` with each mask replaced by the saved value at the same place; a mask with nothing to take stays. */
export const restoreSecrets = (value: unknown, saved: unknown): unknown => restore(value, saved, [saved]);

/** Top-level keys of `o` still holding a mask somewhere (nothing saved to restore it from). */
export const unresolvedSecrets = (o: Record<string, unknown>): string[] => Object.keys(o).filter((k) => JSON.stringify(o[k])?.includes(MASK));

/** Where `value` still holds a mask, as dotted paths ("0.services.2.widget.key"). */
export function maskedPaths(value: unknown, at = ""): string[] {
  if (value === MASK) return [at];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => maskedPaths(v, at ? `${at}.${k}` : k));
}
