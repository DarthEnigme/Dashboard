import type { LoadedConfig } from "./load";
import { serviceIds } from "./slug";
import {
  isSecretField,
  isSecretKey,
  MASK,
  SETTINGS_SECRETS,
  type BookmarkGroup,
  type ConfigFile,
  type Settings,
  type TileSizeConfig,
  type Visibility,
} from "./schema";
import { isPlaceholder } from "./env";
import { getIntegration } from "@/integrations";
import { getInfoWidget } from "@/info";
import type { FieldSpec } from "@/integrations/fields";
import { getCheck } from "@/lib/checks";

export interface ClientService {
  id: string;
  name: string;
  href?: string;
  icon?: string;
  description?: string;
  ping: boolean;
  size?: TileSizeConfig;
  widget?: string; // integration type only
  /** The integration offers admin actions (shown to admins only). */
  actions?: boolean;
  /** The widget's numbers are recorded (charts on the service page). */
  metrics?: boolean;
  source?: "docker";
}

export interface ClientGroup {
  name: string;
  icon?: string;
  tab?: string;
  columns?: number;
  collapsed?: boolean;
  services: ClientService[];
}

/** Settings only admins get: maintenance notes and schedules, where backups go, how updates run. */
const ADMIN_SETTINGS = ["maintenance", "backup", "updates"] as const;
type AdminSetting = (typeof ADMIN_SETTINGS)[number];

export type ClientSettings = Omit<Settings, "alerts" | "docker" | "auth" | AdminSetting> & Partial<Pick<Settings, AdminSetting>>;

export interface ClientInfoWidget {
  type: string;
  /** Position in widgets.yaml, for /api/info/[index]; stays stable when some widgets are hidden. */
  index: number;
  [k: string]: unknown;
}

export interface ClientConfig {
  settings: ClientSettings;
  services: ClientGroup[];
  bookmarks: BookmarkGroup[];
  widgets: ClientInfoWidget[];
  errors: string[];
}

/** An info widget without what its form declares secret, nor keys named like secrets (SECRET_KEYS, headers). */
function withoutSecrets(o: Record<string, unknown>) {
  const declared = new Set(getInfoWidget(String(o.type))?.fields.filter((f) => f.secret).map((f) => f.key));
  return Object.fromEntries(Object.entries(o).filter(([k]) => !declared.has(k) && !isSecretField(k)));
}

/**
 * Who must be able to see a service: its group's audience and its own (both apply); personal finance
 * data defaults to signed-in users.
 */
export const serviceVisibility = (group: { visible?: Visibility }, s: { visible?: Visibility; widget?: { type: string } }): Visibility[] => [
  group.visible ?? "public",
  s.visible ?? (s.widget?.type === "finance" ? "users" : "public"),
];

/**
 * What the browser is allowed to see: no widget config, ping targets, alert hooks, docker hosts
 * or auth settings, and only the items `canSee` allows for this viewer.
 */
export function sanitize(cfg: LoadedConfig, canSee: (v: Visibility) => boolean = () => true): ClientConfig {
  // Ids come from the full config so they don't shift with what this viewer can see.
  const ids = serviceIds(cfg.services);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { alerts, docker, auth, ...rest } = cfg.settings;
  // The SEC contact is someone's e-mail: it stays on the server.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { secContact, ...stocks } = rest.stocks;
  const admin = canSee("admins");
  const settings: ClientSettings = { ...rest, stocks };
  if (!admin) {
    for (const k of ADMIN_SETTINGS) delete settings[k];
    settings.finance = { ...settings.finance, fireflyService: undefined };
  }
  return {
    settings,
    bookmarks: cfg.bookmarks.filter((g) => canSee(g.visible ?? "public")),
    widgets: cfg.widgets
      .map((w, index) => ({ ...withoutSecrets(w), index }) as ClientInfoWidget)
      .filter((w) => canSee((w.visible as Visibility | undefined) ?? "public")),
    // Config errors can mention file contents: admins only.
    errors: admin ? cfg.errors : [],
    services: cfg.services
      .map((g, gi) => ({
        g,
        visible: g.services
          .map((s, si) => ({ s, id: ids[gi][si] }))
          .filter(({ s }) => serviceVisibility(g, s).every(canSee)),
      }))
      .filter(({ g, visible }) => canSee(g.visible ?? "public") && visible.length > 0)
      .map(({ g, visible }) => ({
        name: g.name,
        icon: g.icon,
        tab: g.tab,
        columns: g.columns,
        collapsed: g.collapsed,
        services: visible.map(({ s, id }) => ({
          id,
          name: s.name,
          href: s.href,
          icon: s.icon,
          description: s.description,
          ping: !!s.ping,
          size: s.size,
          widget: s.widget?.type,
          actions: (s.widget && getIntegration(s.widget.type)?.actions) || s.wol ? true : undefined,
          metrics: s.widget && (s.widget as { record?: unknown }).record === true ? true : undefined,
          source: s.source,
        })),
      })),
  };
}

const mask = (v: unknown) => (v !== "" && v != null && !isPlaceholder(v) ? MASK : v);
/** A secret value: masked whole, or value by value for a map (headers). */
const maskSecret = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mask(x)])) : mask(v);

/** Mask secret keys at any depth, by name (SECRET_KEYS); every value under "headers" counts as secret. */
function maskDeep(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(maskDeep);
  if (!o || typeof o !== "object") return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, isSecretField(k) ? maskSecret(v) : maskDeep(v)]));
}

/**
 * Mask what a form declares secret (`secret: true` fields). Keys the form doesn't know, and
 * values nested inside fields (a calendar source's key), fall back to the names in SECRET_KEYS;
 * without a form (unknown type) only the names decide.
 */
function maskDeclared(o: unknown, fields: FieldSpec[] | undefined): unknown {
  if (!fields || !o || typeof o !== "object" || Array.isArray(o)) return maskDeep(o);
  const declared = new Map(fields.map((f) => [f.key, !!f.secret]));
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (declared.get(k) ?? isSecretKey(k)) ? maskSecret(v) : maskDeep(v)]));
}

type Typed = { type?: unknown };
const typeOf = (o: unknown) => String((o as Typed | null)?.type ?? "");

/** A service as the editor may see it: its widget and its typed check masked by their forms. */
function maskService(s: Record<string, unknown>) {
  const { widget, ping } = s;
  return {
    ...s,
    ...(widget ? { widget: maskDeclared(widget, getIntegration(typeOf(widget))?.fields) } : {}),
    ...(ping && typeof ping === "object" ? { ping: maskDeclared(ping, getCheck(typeOf(ping))?.fields) } : {}),
  };
}

/** Raw YAML for the editor with secrets masked (env placeholders are shown as-is). */
export function maskRaw(file: ConfigFile, raw: unknown): unknown {
  switch (file) {
    case "services":
      if (!Array.isArray(raw)) return [];
      return raw.map((g) => ({
        ...g,
        services: Array.isArray(g?.services)
          ? g.services.map((s: Record<string, unknown>) => (s && typeof s === "object" ? maskService(s) : s))
          : [],
      }));
    case "widgets":
      return Array.isArray(raw) ? raw.map((w) => maskDeclared(w, getInfoWidget(typeOf(w))?.fields)) : [];
    case "settings": {
      let out = maskDeep(raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      for (const path of SETTINGS_SECRETS) {
        const [a, b] = path.split(".");
        const parent = out[a] as Record<string, unknown> | undefined;
        if (parent && typeof parent === "object" && b in parent) out = { ...out, [a]: { ...parent, [b]: mask(parent[b]) } };
      }
      return out;
    }
    default:
      return raw ?? [];
  }
}
