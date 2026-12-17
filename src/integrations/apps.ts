import { z } from "zod";
import { http, httpJson, trimSlash } from "@/lib/http";
import type { Integration, WidgetField, WidgetResult } from "./types";
import { bytes, duration } from "./format";
import { msg } from "@/i18n";
import { count, httpSettings, urlField, selfSigned, keyField } from "./common";

// Self-hosted apps with a small stats API: Immich, Nextcloud, Gitea/Forgejo, Speedtest Tracker,
// Paperless-ngx and Authentik. Each has a pure parser (unit tested) and a thin fetch.


// ---------- Immich ----------

export interface ImmichStats {
  photos: number;
  videos: number;
  usage: number;
  usageByUser?: unknown[];
}

export const parseImmich = (s: ImmichStats): WidgetField[] => [
  { label: "Photos", value: count(s.photos), raw: s.photos },
  { label: "Videos", value: count(s.videos), raw: s.videos },
  { label: "Storage", value: bytes(s.usage), raw: s.usage },
  ...(s.usageByUser ? [{ label: "Users", value: s.usageByUser.length }] : []),
];

const immichSchema = httpSettings.extend({ key: z.string().min(1) });
export const immich: Integration<typeof immichSchema> = {
  type: "immich",
  label: msg("Immich"),
  category: "media",
  description: msg("Photos, videos, storage, users"),
  icon: "immich",
  aliases: ["Photos"],
  docs: "https://immich.app/docs/api",
  detect: { ports: [2283], images: ["immich-app/immich-server"] },
  stability: "experimental",
  fields: [
    urlField("http://immich:2283"),
    keyField("API key (admin)"),
    selfSigned(),
  ],
  schema: immichSchema,
  async fetch(cfg) {
    return parseImmich(await httpJson<ImmichStats>(`${trimSlash(cfg.url)}/api/server/statistics`, { insecure: cfg.insecure, headers: { "x-api-key": cfg.key } }));
  },
};

// ---------- Nextcloud ----------

export interface NextcloudInfo {
  ocs: {
    data: {
      nextcloud?: { system?: { freespace?: number; version?: string }; storage?: { num_users?: number; num_files?: number }; shares?: { num_shares?: number } };
      activeUsers?: { last5minutes?: number; last1hour?: number; last24hours?: number };
    };
  };
}

export function parseNextcloud(info: NextcloudInfo): WidgetField[] {
  const d = info.ocs.data;
  return [
    { label: "Active 24h", value: count(d.activeUsers?.last24hours), raw: d.activeUsers?.last24hours },
    { label: "Users", value: count(d.nextcloud?.storage?.num_users) },
    { label: "Files", value: count(d.nextcloud?.storage?.num_files), raw: d.nextcloud?.storage?.num_files },
    { label: "Free", value: d.nextcloud?.system?.freespace === undefined ? "–" : bytes(d.nextcloud.system.freespace), raw: d.nextcloud?.system?.freespace },
  ];
}

const nextcloudSchema = httpSettings.extend({
  /** Server info token (occ config:app:set serverinfo token --value …), or an admin login. */
  token: z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
});
export const nextcloud: Integration<typeof nextcloudSchema> = {
  type: "nextcloud",
  label: msg("Nextcloud"),
  category: "productivity",
  description: msg("Active users (24h), users, files, free space"),
  icon: "nextcloud",
  docs: "https://github.com/nextcloud/serverinfo",
  detect: { ports: [443, 80], images: ["nextcloud"] },
  stability: "experimental",
  fields: [
    urlField("https://cloud.example.com"),
    { key: "token", label: "Server info token", secret: true, help: "occ config:app:set serverinfo token --value <token>. Or use an admin login below." },
    { key: "username", label: "Admin username" },
    { key: "password", label: "App password", secret: true },
    selfSigned(),
  ],
  schema: nextcloudSchema,
  async fetch(cfg) {
    const headers: Record<string, string> = { "OCS-APIRequest": "true" };
    if (cfg.token) headers["NC-Token"] = cfg.token;
    else if (cfg.username) headers.Authorization = `Basic ${Buffer.from(`${cfg.username}:${cfg.password ?? ""}`).toString("base64")}`;
    return parseNextcloud(await httpJson<NextcloudInfo>(`${trimSlash(cfg.url)}/ocs/v2.php/apps/serverinfo/api/v1/info?format=json&skipApps=true&skipUpdate=true`, { insecure: cfg.insecure, headers }));
  },
};

// ---------- Gitea / Forgejo ----------

export function parseGitea(repos: number, notifications: number, openIssues: number, openPulls: number, version?: string): WidgetField[] {
  return [
    { label: "Repos", value: repos },
    { label: "Issues", value: openIssues },
    { label: "PRs", value: openPulls },
    { label: "Notifications", value: notifications, status: notifications ? "warn" : "ok" },
    ...(version ? [{ label: "Version", value: version.split("+")[0] }] : []),
  ];
}

const giteaSchema = httpSettings.extend({ key: z.string().min(1) });
export const gitea: Integration<typeof giteaSchema> = {
  type: "gitea",
  label: msg("Gitea / Forgejo"),
  category: "dev",
  description: msg("Repositories, open issues and PRs, unread notifications, version (Gitea and Forgejo)"),
  icon: "gitea",
  aliases: ["Forgejo", "Git"],
  docs: "https://docs.gitea.com/development/api-usage",
  detect: { ports: [3000], images: ["gitea/gitea", "forgejo/forgejo"] },
  stability: "experimental",
  fields: [
    urlField("https://git.example.com"),
    keyField("Access token", "Settings → Applications (read scopes are enough)."),
    selfSigned(),
  ],
  schema: giteaSchema,
  async fetch(cfg) {
    const b = trimSlash(cfg.url);
    const headers = { Authorization: `token ${cfg.key}`, Accept: "application/json" };
    // List endpoints report their size in X-Total-Count.
    const total = async (path: string) => {
      const res = await http(`${b}/api/v1${path}`, { insecure: cfg.insecure, headers });
      await res.body?.cancel();
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(b).host}`);
      return Number(res.headers.get("x-total-count") ?? 0);
    };
    const [repos, issues, pulls, notif, version] = await Promise.all([
      total("/repos/search?limit=1"),
      total("/repos/issues/search?state=open&type=issues&limit=1"),
      total("/repos/issues/search?state=open&type=pulls&limit=1"),
      httpJson<{ new: number }>(`${b}/api/v1/notifications/new`, { insecure: cfg.insecure, headers }).catch(() => ({ new: 0 })),
      httpJson<{ version: string }>(`${b}/api/v1/version`, { insecure: cfg.insecure, headers }).catch(() => undefined),
    ]);
    return parseGitea(repos, notif.new, issues, pulls, version?.version);
  },
};

// ---------- Speedtest Tracker ----------

export interface SpeedtestResult {
  /** v0.20+: bits per second. */
  download_bits?: number;
  upload_bits?: number;
  /** Older versions: Mbit/s. */
  download?: number;
  upload?: number;
  ping?: number;
  created_at?: string;
  failed?: boolean;
}

export function parseSpeedtest(r: SpeedtestResult, now: number): WidgetField[] {
  const mbps = (bits?: number, legacy?: number) => (bits !== undefined ? bits / 1e6 : legacy);
  const down = mbps(r.download_bits, r.download);
  const up = mbps(r.upload_bits, r.upload);
  const f = (v?: number) => (v === undefined ? "–" : `${v.toFixed(v < 100 ? 1 : 0)} Mb/s`);
  return [
    { label: "Download", value: f(down), raw: down },
    { label: "Upload", value: f(up), raw: up },
    { label: "Ping", value: r.ping === undefined ? "–" : `${Math.round(r.ping)} ms`, raw: r.ping },
    ...(r.created_at ? [{ label: "Tested", value: `${duration((now - Date.parse(r.created_at)) / 1000)} ago`, status: r.failed ? ("error" as const) : undefined }] : []),
  ];
}

const speedtestSchema = httpSettings.extend({ key: z.string().optional(), version: z.coerce.number().int().min(0).max(1).default(1) });
export const speedtest: Integration<typeof speedtestSchema> = {
  type: "speedtest",
  label: msg("Speedtest Tracker"),
  category: "network",
  description: msg("Latest download, upload, ping and when"),
  icon: "speedtest-tracker",
  aliases: ["Speedtest Tracker"],
  docs: "https://docs.speedtest-tracker.dev/",
  detect: { ports: [8080, 80], images: ["speedtest-tracker"] },
  stability: "experimental",
  fields: [
    urlField("http://speedtest:8080"),
    { key: "key", label: "API token", secret: true, help: "Needed for v0.20+ (version 1)." },
    { key: "version", label: "API version", kind: "select", options: ["1", "0"], placeholder: "1" },
    selfSigned(),
  ],
  schema: speedtestSchema,
  async fetch(cfg) {
    const b = trimSlash(cfg.url);
    const r =
      cfg.version === 1
        ? await httpJson<{ data: SpeedtestResult }>(`${b}/api/v1/results/latest`, { insecure: cfg.insecure, headers: cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {} })
        : await httpJson<{ data: SpeedtestResult }>(`${b}/api/speedtest/latest`, { insecure: cfg.insecure });
    return parseSpeedtest(r.data, Date.now());
  },
};

// ---------- Paperless-ngx ----------

export interface PaperlessStats {
  documents_total: number;
  documents_inbox?: number | null;
  character_count?: number;
  document_file_type_counts?: unknown[];
}

export const parsePaperless = (s: PaperlessStats): WidgetField[] => [
  { label: "Documents", value: count(s.documents_total), raw: s.documents_total },
  { label: "Inbox", value: count(s.documents_inbox ?? 0), raw: s.documents_inbox ?? 0, status: s.documents_inbox ? "warn" : "ok" },
];

const paperlessSchema = httpSettings.extend({ key: z.string().min(1) });
export const paperless: Integration<typeof paperlessSchema> = {
  type: "paperless",
  label: msg("Paperless-ngx"),
  category: "productivity",
  description: msg("Documents, inbox"),
  icon: "paperless-ngx",
  aliases: ["Paperless-ngx", "Documents"],
  docs: "https://docs.paperless-ngx.com/api/",
  detect: { ports: [8000], images: ["paperless-ngx/paperless-ngx"] },
  stability: "experimental",
  fields: [
    urlField("http://paperless:8000"),
    keyField("API token"),
    selfSigned(),
  ],
  schema: paperlessSchema,
  async fetch(cfg) {
    return parsePaperless(await httpJson<PaperlessStats>(`${trimSlash(cfg.url)}/api/statistics/`, { insecure: cfg.insecure, headers: { Authorization: `Token ${cfg.key}` } }));
  },
};

// ---------- Authentik ----------

/** An outpost (proxy, LDAP…) and whether one of its instances checked in lately. */
export interface AuthentikOutpost {
  name: string;
  /** Last time an instance of it checked in (ms), if ever. */
  lastSeen: number | null;
}

/** An outpost not heard from in this long is down. */
const OUTPOST_STALE = 5 * 60_000;

export function parseAuthentik(users: number, logins: number, failed: number, extra: { version?: string; outposts?: AuthentikOutpost[]; now?: number } = {}): WidgetResult {
  const now = extra.now ?? Date.now();
  const outposts = extra.outposts ?? [];
  const healthy = outposts.filter((o) => o.lastSeen !== null && now - o.lastSeen < OUTPOST_STALE);
  return {
    fields: [
      { label: "Users", value: users },
      { label: "Logins 24h", value: logins, raw: logins },
      { label: "Failed 24h", value: failed, raw: failed, status: failed >= 10 ? "error" : failed ? "warn" : "ok" },
      ...(outposts.length ? [{ label: "Outposts", value: `${healthy.length}/${outposts.length}`, raw: healthy.length, status: healthy.length < outposts.length ? ("error" as const) : ("ok" as const) }] : []),
      ...(extra.version ? [{ label: "Version", value: extra.version }] : []),
    ],
    list: outposts.map((o) => ({
      label: o.name,
      value: o.lastSeen === null ? "never seen" : now - o.lastSeen < OUTPOST_STALE ? "up" : "down",
      status: o.lastSeen !== null && now - o.lastSeen < OUTPOST_STALE ? ("ok" as const) : ("error" as const),
    })),
  };
}

const authentikSchema = httpSettings.extend({ key: z.string().min(1) });
export const authentik: Integration<typeof authentikSchema> = {
  type: "authentik",
  label: msg("Authentik"),
  category: "security",
  description: msg("Active users, logins and failed logins in the last 24 hours; with an admin token also the version and outposts (one not seen for 5 minutes turns the tile red), each listed on large tiles"),
  icon: "authentik",
  aliases: ["SSO", "Identity provider"],
  docs: "https://docs.goauthentik.io/developer-docs/api/",
  detect: { ports: [9000, 9443], images: ["goauthentik/server"] },
  stability: "experimental",
  fields: [
    urlField("https://auth.example.com"),
    keyField("API token", "Outposts and version need a token of a user who may see them (admin)."),
    selfSigned(),
  ],
  schema: authentikSchema,
  async fetch(cfg) {
    const b = trimSlash(cfg.url);
    const opts = { insecure: cfg.insecure, headers: { Authorization: `Bearer ${cfg.key}` } };
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const count = (path: string) => httpJson<{ pagination: { count: number } }>(`${b}/api/v3${path}`, opts).then((r) => r.pagination.count);
    // Version and outposts need more rights than the counts: without them the tile shows the rest.
    const optional = <T,>(p: Promise<T>) => p.catch(() => undefined);
    const outposts = async (): Promise<AuthentikOutpost[]> => {
      const list = await httpJson<{ results: { pk: string; name: string }[] }>(`${b}/api/v3/outposts/instances/?page_size=50`, opts);
      return Promise.all(
        list.results.map(async (o) => {
          const health = await optional(httpJson<{ last_seen?: string }[]>(`${b}/api/v3/outposts/instances/${encodeURIComponent(o.pk)}/health/`, opts));
          const seen = (health ?? []).map((h) => Date.parse(h.last_seen ?? "")).filter((t) => !Number.isNaN(t));
          return { name: o.name, lastSeen: seen.length ? Math.max(...seen) : null };
        }),
      );
    };
    const [users, logins, failed, version, posts] = await Promise.all([
      count("/core/users/?page_size=1&is_active=true"),
      count(`/events/events/?action=login&page_size=1&created__gte=${encodeURIComponent(since)}`),
      count(`/events/events/?action=login_failed&page_size=1&created__gte=${encodeURIComponent(since)}`),
      optional(httpJson<{ version_current?: string }>(`${b}/api/v3/admin/version/`, opts)),
      optional(outposts()),
    ]);
    return parseAuthentik(users, logins, failed, { version: version?.version_current, outposts: posts });
  },
};

// ---------- Vaultwarden ----------

export interface VaultwardenUser {
  userEnabled?: boolean;
  twoFactorEnabled?: boolean;
  lastActive?: string | null;
}

export function parseVaultwarden(r: { up: boolean; latencyMs: number; version?: string; users?: VaultwardenUser[]; now?: number }): WidgetResult {
  const now = r.now ?? Date.now();
  const users = r.users;
  const enabled = users?.filter((u) => u.userEnabled !== false) ?? [];
  const with2fa = enabled.filter((u) => u.twoFactorEnabled).length;
  const active = enabled.filter((u) => u.lastActive && now - Date.parse(u.lastActive) < 30 * 86_400_000).length;
  return {
    fields: [
      { label: "Status", value: r.up ? "up" : "down", status: r.up ? "ok" : "error" },
      { label: "Response", value: `${r.latencyMs} ms`, raw: r.latencyMs },
      ...(r.version ? [{ label: "Version", value: r.version }] : []),
      ...(users
        ? [
            { label: "Users", value: enabled.length, raw: enabled.length },
            { label: "2FA", value: enabled.length ? `${Math.round((with2fa / enabled.length) * 100)}%` : "–", raw: with2fa, status: with2fa < enabled.length ? ("warn" as const) : ("ok" as const) },
            { label: "Active 30d", value: active, raw: active },
          ]
        : []),
    ],
  };
}

const vaultwardenSchema = httpSettings.extend({ adminToken: z.string().min(1).optional() });
export const vaultwarden: Integration<typeof vaultwardenSchema> = {
  type: "vaultwarden",
  label: msg("Vaultwarden"),
  category: "security",
  description: msg("Up/down, response time and version; with the admin token also users, the share with 2FA and how many were active in 30 days"),
  icon: "vaultwarden",
  aliases: ["Bitwarden", "Passwords"],
  docs: "https://github.com/dani-garcia/vaultwarden/wiki",
  detect: { ports: [80], images: ["vaultwarden/server"], paths: ["/alive"] },
  stability: "experimental",
  fields: [
    urlField("https://vault.example.com"),
    {
      key: "adminToken",
      label: "Admin token (optional)",
      secret: true,
      help: "The ADMIN_TOKEN (the plain one, not its hash). Adds users, 2FA and activity. Only use it on a private network.",
    },
    selfSigned(),
  ],
  schema: vaultwardenSchema,
  async fetch(cfg) {
    const b = trimSlash(cfg.url);
    const started = Date.now();
    const alive = await http(`${b}/alive`, { insecure: cfg.insecure }).catch(() => undefined);
    const latencyMs = Date.now() - started;
    if (!alive?.ok) return parseVaultwarden({ up: false, latencyMs });
    const version = await httpJson<string>(`${b}/api/version`, { insecure: cfg.insecure }).catch(() => undefined);
    let users: VaultwardenUser[] | undefined;
    if (cfg.adminToken) {
      // The admin page signs in with a form post and a cookie; without it the tile shows the rest.
      const login = await http(`${b}/admin`, {
        method: "POST",
        insecure: cfg.insecure,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: cfg.adminToken }).toString(),
        redirect: "manual",
      }).catch(() => undefined);
      const cookie = login?.headers.get("set-cookie")?.split(";")[0];
      if (cookie) users = await httpJson<VaultwardenUser[]>(`${b}/admin/users`, { insecure: cfg.insecure, headers: { Cookie: cookie } }).catch(() => undefined);
    }
    return parseVaultwarden({ up: true, latencyMs, version: typeof version === "string" ? version : undefined, users });
  },
};
