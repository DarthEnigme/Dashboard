import { fuzzyScore, scoreItem } from "@/lib/fuzzy";
import { msg } from "@/i18n";
import { CATEGORIES, type Category, type IntegrationMeta } from "./types";

// Finding the right integration: search by name, alias, category or description, and guess one
// from what is known about a service (its link, name, icon, Docker image). Pure and client-safe:
// the editor's picker, the command palette and Docker discovery all go through here.

/** Category names as people see them (translated where shown). */
export const categoryLabels: Record<Category, string> = {
  infrastructure: msg("Infrastructure"),
  storage: msg("Storage"),
  network: msg("Network"),
  monitoring: msg("Monitoring"),
  media: msg("Media"),
  downloads: msg("Downloads"),
  home: msg("Smart home"),
  security: msg("Security"),
  productivity: msg("Productivity"),
  finance: msg("Finance"),
  dev: msg("Development"),
  games: msg("Games"),
};

type Translate = (text: string) => string;
const same: Translate = (s) => s;

/** The integrations of each category, in CATEGORIES order (empty ones left out), keeping list order inside. */
export function byCategory<I extends IntegrationMeta>(list: readonly I[]): { category: Category; items: I[] }[] {
  return CATEGORIES.map((category) => ({ category, items: list.filter((i) => i.category === category) })).filter((g) => g.items.length);
}

/** A substring match, not a scattered one (fuzzyScore gives those 1000 minus the position). */
const SUBSTRING = 900;

/**
 * Integrations matching `query`, best first: names and aliases (whole words before scattered
 * letters), then the category, then the description. `t` translates labels so both the English
 * and the shown text match. An empty query returns everything, grouped by category.
 */
export function search<I extends IntegrationMeta>(query: string, list: readonly I[], t: Translate = same): I[] {
  const q = query.trim().toLowerCase();
  if (!q) return byCategory(list).flatMap((g) => g.items);
  const ranked = list.flatMap((i, order) => {
    const name = scoreItem(q, i.label, t(i.label), i.type, ...(i.aliases ?? [])) ?? -1;
    const category = Math.max(fuzzyScore(q, i.category) ?? -1, fuzzyScore(q, t(categoryLabels[i.category])) ?? -1);
    const described = [i.description, t(i.description)].some((d) => d.toLowerCase().includes(q));
    // Tiers: a name containing the query, the category, a name with the letters scattered, the description.
    const tier = name >= SUBSTRING ? 4 : category >= SUBSTRING ? 3 : name >= 0 ? 2 : described ? 1 : 0;
    return tier ? [{ i, tier, score: Math.max(name, category), order }] : [];
  });
  return ranked.sort((a, b) => b.tier - a.tier || b.score - a.score || a.order - b.order).map((r) => r.i);
}

/** Extra words that find a service through its integration (palette): label, aliases, category. */
export function keywordsOf(i: IntegrationMeta, t: Translate = same): string {
  return [i.label, t(i.label), ...(i.aliases ?? []), i.category, t(categoryLabels[i.category])].join(" ");
}

// ---------- Suggestions ----------

/** Why an integration was suggested. */
export type Reason =
  | { kind: "image"; image: string }
  | { kind: "port"; port: number }
  | { kind: "path"; path: string }
  | { kind: "address"; word: string }
  | { kind: "name" }
  | { kind: "icon" };

export interface Suggestion {
  type: string;
  /** The strongest signal behind it. */
  reason: Reason;
  score: number;
}

/** What is known about a service before it has an integration. */
export interface ServiceHints {
  name?: string;
  href?: string;
  icon?: string;
}

/** Below this, a guess is too weak to show (a port many services share, on its own). */
const MIN_SCORE = 20;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2);

/** Names that stand for an integration: its type, label (each "A / B" part, without notes in brackets) and aliases. */
function namesOf(i: IntegrationMeta): Set<string> {
  const label = i.label.replace(/\(.*?\)/g, "");
  return new Set([i.type, label, ...label.split("/"), ...(i.aliases ?? [])].map(norm).filter(Boolean));
}

/** An icon reference without its icon set and file type: "mdi-docker" and "docker.svg" are both "docker". */
const iconName = (icon: string) => norm(icon.replace(/^(mdi|si)-/, "").replace(/\.(svg|png|webp)$/, ""));

/** An image reference without its tag or digest: "lscr.io/linuxserver/sonarr:latest" → "lscr.io/linuxserver/sonarr". */
const imageName = (image: string) => image.toLowerCase().replace(/@.*$/, "").replace(/:[^/]*$/, "");

function parseHref(href: string | undefined): URL | undefined {
  if (!href) return undefined;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(href) ? href : `http://${href}`);
  } catch {
    return undefined;
  }
}

/**
 * Integrations that probably fit a service, best first, each with its strongest reason. Signals:
 * a Docker image (`context.images`) naming the product, the service's name, a word of its link
 * (host or path, e.g. sonarr.lan or /sonarr), its icon, the link's port (worth less the more
 * integrations share it) and a known API path in the link.
 */
export function suggest(service: ServiceHints, list: readonly IntegrationMeta[], context: { images?: string[] } = {}): Suggestion[] {
  const portUsers = new Map<number, number>();
  for (const i of list) for (const p of i.detect?.ports ?? []) portUsers.set(p, (portUsers.get(p) ?? 0) + 1);

  const url = parseHref(service.href);
  const port = url?.port ? Number(url.port) : undefined;
  const path = url && url.pathname !== "/" ? url.pathname.replace(/\/+$/, "").toLowerCase() : undefined;
  const linkWords = url ? [...words(url.hostname), ...words(url.pathname)] : [];
  const name = service.name ? norm(service.name) : "";
  const nameWords = service.name ? words(service.name).map(norm) : [];
  const icon = service.icon ? iconName(service.icon) : "";
  const images = (context.images ?? []).map(imageName);

  const out: (Suggestion & { order: number })[] = [];
  list.forEach((i, order) => {
    const names = namesOf(i);
    const signals: { score: number; reason: Reason }[] = [];
    for (const image of images) {
      // Longer matches are more specific ("home-assistant/home-assistant" over "arcane").
      const hit = (i.detect?.images ?? []).filter((d) => image.includes(d.toLowerCase())).sort((a, b) => b.length - a.length)[0];
      if (hit) signals.push({ score: 100 + hit.length / 10, reason: { kind: "image", image } });
    }
    if (name && names.has(name)) signals.push({ score: 80, reason: { kind: "name" } });
    else if (nameWords.some((w) => names.has(w))) signals.push({ score: 60, reason: { kind: "name" } });
    const word = linkWords.find((w) => names.has(norm(w)));
    if (word) signals.push({ score: 70, reason: { kind: "address", word } });
    if (icon && (icon === iconName(i.icon) || names.has(icon))) signals.push({ score: names.has(icon) ? 50 : 30, reason: { kind: "icon" } });
    if (port && i.detect?.ports?.includes(port)) signals.push({ score: 90 / portUsers.get(port)!, reason: { kind: "port", port } });
    const known = path && i.detect?.paths?.find((p) => path.startsWith(p.replace(/\/+$/, "").toLowerCase()));
    if (known) signals.push({ score: 30, reason: { kind: "path", path: known } });
    if (!signals.length) return;
    signals.sort((a, b) => b.score - a.score);
    // The best signal counts in full, the others add a little: agreeing hints beat a lone one.
    const score = signals[0].score + signals.slice(1).reduce((sum, s) => sum + s.score / 4, 0);
    if (score >= MIN_SCORE) out.push({ type: i.type, reason: signals[0].reason, score, order });
  });
  return out.sort((a, b) => b.score - a.score || a.order - b.order).map(({ type, reason, score }) => ({ type, reason, score }));
}

/** The images of the containers that look like this service (same name, or the container its docker widget watches). */
export function imagesFor(service: ServiceHints & { container?: string }, containers: readonly { name: string; container?: string; image?: string }[]): string[] {
  const names = new Set([service.name, service.container].filter((n): n is string => !!n).map(norm));
  return containers.filter((c) => c.image && (names.has(norm(c.name)) || (c.container && names.has(norm(c.container))))).map((c) => c.image!);
}

/** Docker labels that turn a discovered container into this integration's tile: its required settings, with placeholders. */
export function dockerLabels(i: IntegrationMeta): string[] {
  const env = `HOMEPAGE_VAR_${i.type.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  return [
    `dashboard.widget.type: ${i.type}`,
    ...i.fields
      .filter((f) => f.required)
      .map((f) => `dashboard.widget.${f.key}: ${f.secret ? `"{{${env}_${f.key.toUpperCase()}}}"` : (f.options?.[0] ?? f.placeholder ?? "…")}`),
  ];
}
