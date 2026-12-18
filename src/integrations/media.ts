import { z } from "zod";
import type { WidgetField, WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { bytes } from "./format";
import { msg } from "@/i18n";
import { connect } from "./client";
import { count, httpSettings, urlField, selfSigned, keyField, optionalLogin } from "./common";

// The media stack: Jellyfin/Emby, Plex, Tautulli, the *arr apps, Overseerr/Jellyseerr and the
// download clients (qBittorrent, Transmission, SABnzbd).

const rate = (bytesPerSec: number) => `${bytes(bytesPerSec)}/s`;

// ---------- Jellyfin / Emby ----------

export interface JellyfinSession {
  UserName?: string;
  NowPlayingItem?: { Name?: string; SeriesName?: string; Type?: string };
  PlayState?: { IsPaused?: boolean };
  TranscodingInfo?: unknown;
}
export interface JellyfinCounts {
  MovieCount?: number;
  SeriesCount?: number;
  EpisodeCount?: number;
  SongCount?: number;
}

export function parseJellyfin(sessions: JellyfinSession[], counts: JellyfinCounts): WidgetResult {
  const playing = sessions.filter((s) => s.NowPlayingItem);
  return {
    fields: [
      { label: "Streams", value: playing.length, raw: playing.length },
      { label: "Movies", value: count(counts.MovieCount) },
      { label: "Shows", value: count(counts.SeriesCount) },
      { label: "Episodes", value: count(counts.EpisodeCount) },
    ],
    compactList: 2,
    list: playing.map((s) => ({
      label: `${s.UserName ?? "?"}: ${s.NowPlayingItem!.SeriesName ? `${s.NowPlayingItem!.SeriesName} – ` : ""}${s.NowPlayingItem!.Name ?? "?"}`,
      value: s.PlayState?.IsPaused ? "paused" : s.TranscodingInfo ? "transcode" : "direct",
    })),
  };
}

const jellyfinSchema = httpSettings.extend({ key: z.string().min(1) });
export const jellyfin = defineIntegration<typeof jellyfinSchema>({
  type: "jellyfin",
  label: msg("Jellyfin / Emby"),
  category: "media",
  description: msg("Streams, movies, shows, episodes; who is watching what"),
  icon: "jellyfin",
  aliases: ["Emby"],
  docs: "https://api.jellyfin.org/",
  detect: { ports: [8096], images: ["jellyfin/jellyfin", "emby/embyserver"], paths: ["/System/Info/Public"] },
  stability: "experimental",
  fields: [
    urlField("http://jellyfin:8096"),
    keyField("API key", "Dashboard → API Keys."),
    selfSigned(),
  ],
  schema: jellyfinSchema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "header", name: "X-Emby-Token", value: cfg.key } });
    const [sessions, counts] = await Promise.all([c.json<JellyfinSession[]>("/Sessions?activeWithinSeconds=600"), c.json<JellyfinCounts>("/Items/Counts")]);
    return parseJellyfin(sessions, counts);
  },
});

// ---------- Plex ----------

export interface PlexSessions {
  MediaContainer: { size: number; Metadata?: { title?: string; grandparentTitle?: string; User?: { title?: string }; Player?: { state?: string }; TranscodeSession?: unknown }[] };
}
export interface PlexLibraries {
  MediaContainer: { Directory?: { key: string; type: string; title: string }[] };
}

export function parsePlex(s: PlexSessions, libs: PlexLibraries): WidgetResult {
  const dirs = libs.MediaContainer.Directory ?? [];
  const ofType = (t: string) => dirs.filter((d) => d.type === t).length;
  const items = s.MediaContainer.Metadata ?? [];
  return {
    fields: [
      { label: "Streams", value: s.MediaContainer.size, raw: s.MediaContainer.size },
      { label: "Transcodes", value: items.filter((m) => m.TranscodeSession).length },
      { label: "Libraries", value: dirs.length },
      { label: "Movie libs", value: ofType("movie") },
    ],
    compactList: 2,
    list: items.map((m) => ({
      label: `${m.User?.title ?? "?"}: ${m.grandparentTitle ? `${m.grandparentTitle} – ` : ""}${m.title ?? "?"}`,
      value: m.Player?.state ?? "playing",
    })),
  };
}

const plexSchema = httpSettings.extend({ key: z.string().min(1) });
export const plex = defineIntegration<typeof plexSchema>({
  type: "plex",
  label: msg("Plex"),
  category: "media",
  description: msg("Streams, transcodes, libraries; now playing"),
  icon: "plex",
  docs: "https://support.plex.tv/articles/204059436-finding-an-authentication-token-x-plex-token/",
  detect: { ports: [32400], images: ["plexinc/pms-docker", "linuxserver/plex"], paths: ["/identity"] },
  stability: "experimental",
  fields: [
    urlField("http://plex:32400"),
    keyField("X-Plex-Token"),
    selfSigned(),
  ],
  schema: plexSchema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "header", name: "X-Plex-Token", value: cfg.key } });
    const [s, libs] = await Promise.all([c.json<PlexSessions>("/status/sessions"), c.json<PlexLibraries>("/library/sections")]);
    return parsePlex(s, libs);
  },
});

// ---------- Tautulli ----------

export interface TautulliActivity {
  stream_count: string | number;
  stream_count_transcode?: string | number;
  total_bandwidth?: number;
  wan_bandwidth?: number;
  sessions?: { friendly_name?: string; full_title?: string; progress_percent?: string | number; transcode_decision?: string }[];
}

export function parseTautulli(a: TautulliActivity): WidgetResult {
  const kbps = a.total_bandwidth ?? 0;
  return {
    fields: [
      { label: "Streams", value: Number(a.stream_count), raw: Number(a.stream_count) },
      { label: "Transcodes", value: Number(a.stream_count_transcode ?? 0) },
      { label: "Bandwidth", value: kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mb/s` : `${kbps} kb/s`, raw: kbps * 1000 },
    ],
    compactList: 2,
    list: (a.sessions ?? []).map((s) => ({ label: `${s.friendly_name ?? "?"}: ${s.full_title ?? "?"}`, value: `${s.progress_percent ?? 0}% · ${s.transcode_decision ?? ""}`.trim() })),
  };
}

const tautulliSchema = httpSettings.extend({ key: z.string().min(1) });
export const tautulli = defineIntegration<typeof tautulliSchema>({
  type: "tautulli",
  label: msg("Tautulli"),
  category: "media",
  description: msg("Streams, transcodes, bandwidth; now playing"),
  icon: "tautulli",
  aliases: ["Plex stats"],
  docs: "https://github.com/Tautulli/Tautulli/wiki/Tautulli-API-Reference",
  detect: { ports: [8181], images: ["tautulli"] },
  stability: "experimental",
  fields: [
    urlField("http://tautulli:8181"),
    keyField("API key"),
    selfSigned(),
  ],
  schema: tautulliSchema,
  async fetch(cfg, { signal }) {
    const r = await connect(cfg, { signal }).json<{ response: { result: string; data: TautulliActivity; message?: string } }>(
      `/api/v2?apikey=${encodeURIComponent(cfg.key)}&cmd=get_activity`,
    );
    if (r.response.result !== "success") throw new Error(r.response.message ?? "Tautulli error");
    return parseTautulli(r.response.data);
  },
});

// ---------- Sonarr / Radarr / Lidarr / Readarr / Prowlarr ----------

export const arrApps = ["sonarr", "radarr", "lidarr", "readarr", "prowlarr"] as const;
type ArrApp = (typeof arrApps)[number];
const arrApi = (app: ArrApp) => (app === "sonarr" || app === "radarr" ? "v3" : "v1");

export interface ArrHealth {
  type: "ok" | "notice" | "warning" | "error";
  message: string;
  source?: string;
}

export function parseArr(app: ArrApp, health: ArrHealth[], queue?: number, missing?: number, indexers?: { total: number; failing: number }): WidgetResult {
  const issues = health.filter((h) => h.type === "warning" || h.type === "error");
  const fields: WidgetField[] =
    app === "prowlarr"
      ? [
          { label: "Indexers", value: indexers ? `${indexers.total - indexers.failing} / ${indexers.total}` : "–", status: indexers?.failing ? "warn" : "ok" },
        ]
      : [
          { label: "Queue", value: count(queue), raw: queue },
          { label: "Missing", value: count(missing), raw: missing },
        ];
  fields.push({ label: "Health", value: issues.length ? `${issues.length} issue${issues.length > 1 ? "s" : ""}` : "ok", status: issues.some((h) => h.type === "error") ? "error" : issues.length ? "warn" : "ok" });
  return { fields, list: issues.map((h) => ({ label: h.source ?? h.type, value: h.message.slice(0, 70), status: h.type === "error" ? ("error" as const) : ("warn" as const) })) };
}

const arrSchema = httpSettings.extend({ app: z.enum(arrApps), key: z.string().min(1) });
export const arr = defineIntegration<typeof arrSchema>({
  type: "arr",
  label: msg("Sonarr / Radarr / Lidarr / Readarr / Prowlarr"),
  category: "downloads",
  description: msg("Queue, missing, health issues (Prowlarr: indexers up); issues listed on large tiles"),
  icon: "sonarr",
  aliases: ["Sonarr", "Radarr", "Lidarr", "Readarr", "Prowlarr", "Servarr"],
  docs: "https://wiki.servarr.com/",
  detect: { ports: [8989, 7878, 8686, 8787, 9696], images: ["sonarr", "radarr", "lidarr", "readarr", "prowlarr"] },
  stability: "experimental",
  fields: [
    { key: "app", label: "App", kind: "select" },
    urlField("http://sonarr:8989"),
    keyField("API key", "Settings → General."),
    selfSigned(),
  ],
  schema: arrSchema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "header", name: "X-Api-Key", value: cfg.key } });
    const api = `/api/${arrApi(cfg.app)}`;
    const health = await c.json<ArrHealth[]>(`${api}/health`);
    if (cfg.app === "prowlarr") {
      const [indexers, status] = await Promise.all([c.json<unknown[]>(`${api}/indexer`), c.json<unknown[]>(`${api}/indexerstatus`).catch(() => [])]);
      return parseArr(cfg.app, health, undefined, undefined, { total: indexers.length, failing: status.length });
    }
    const [queue, missing] = await Promise.all([
      c.json<{ totalRecords: number }>(`${api}/queue?pageSize=1`).then((r) => r.totalRecords),
      c.json<{ totalRecords: number }>(`${api}/wanted/missing?pageSize=1`)
        .then((r) => r.totalRecords)
        .catch(() => undefined),
    ]);
    return parseArr(cfg.app, health, queue, missing);
  },
});

// ---------- Overseerr / Jellyseerr ----------

export interface SeerrCounts {
  total: number;
  pending: number;
  approved?: number;
  processing: number;
  available: number;
}

export const parseSeerr = (c: SeerrCounts): WidgetField[] => [
  { label: "Pending", value: c.pending, status: c.pending ? "warn" : "ok", raw: c.pending },
  { label: "Processing", value: c.processing },
  { label: "Available", value: c.available },
  { label: "Total", value: c.total },
];

const seerrSchema = httpSettings.extend({ key: z.string().min(1) });
export const overseerr = defineIntegration<typeof seerrSchema>({
  type: "overseerr",
  label: msg("Overseerr / Jellyseerr"),
  category: "media",
  description: msg("Pending, processing, available and total requests"),
  icon: "overseerr",
  aliases: ["Jellyseerr", "Seerr", "Requests"],
  docs: "https://api-docs.overseerr.dev/",
  detect: { ports: [5055], images: ["overseerr", "jellyseerr"] },
  stability: "experimental",
  fields: [
    urlField("http://overseerr:5055"),
    keyField("API key"),
    selfSigned(),
  ],
  schema: seerrSchema,
  async fetch(cfg, { signal }) {
    return parseSeerr(await connect(cfg, { signal, auth: { kind: "header", name: "X-Api-Key", value: cfg.key } }).json<SeerrCounts>("/api/v1/request/count"));
  },
});

// ---------- qBittorrent ----------

export interface QbtTransfer {
  dl_info_speed: number;
  up_info_speed: number;
}

const QBT_DOWN = new Set(["downloading", "stalledDL", "metaDL", "forcedDL", "queuedDL", "checkingDL", "forcedMetaDL"]);
const QBT_UP = new Set(["uploading", "stalledUP", "forcedUP", "queuedUP", "checkingUP"]);

export function parseQbittorrent(t: QbtTransfer, torrents: { state: string }[]): WidgetField[] {
  const errors = torrents.filter((x) => x.state === "error" || x.state === "missingFiles").length;
  return [
    { label: "↓", value: rate(t.dl_info_speed), raw: t.dl_info_speed },
    { label: "↑", value: rate(t.up_info_speed), raw: t.up_info_speed },
    { label: "Downloading", value: torrents.filter((x) => QBT_DOWN.has(x.state)).length },
    { label: "Seeding", value: torrents.filter((x) => QBT_UP.has(x.state)).length },
    ...(errors ? [{ label: "Errors", value: errors, status: "error" as const }] : []),
  ];
}

const qbtSchema = httpSettings.extend({ username: z.string().optional(), password: z.string().optional() });
export const qbittorrent = defineIntegration<typeof qbtSchema>({
  type: "qbittorrent",
  label: msg("qBittorrent"),
  category: "downloads",
  description: msg("Download/upload speed, downloading, seeding, errors"),
  icon: "qbittorrent",
  aliases: ["Torrent"],
  docs: "https://github.com/qbittorrent/qBittorrent/wiki/WebUI-API-(qBittorrent-4.1)",
  detect: { ports: [8080], images: ["qbittorrent"] },
  stability: "experimental",
  fields: [
    urlField("http://qbittorrent:8080"),
    ...optionalLogin,
    selfSigned(),
  ],
  schema: qbtSchema,
  async fetch(cfg, { signal }) {
    // Without a username the Web UI is open (bypassed for the local network): no login.
    const c = connect(cfg, {
      signal,
      session: cfg.username
        ? {
            key: `${cfg.username}|${cfg.password ?? ""}`,
            async login(plain) {
              const res = await plain.fetch("/api/v2/auth/login", {
                method: "POST",
                headers: { Referer: plain.url("") },
                form: { username: cfg.username ?? "", password: cfg.password ?? "" },
              });
              const text = await res.text();
              if (!res.ok || text.trim() === "Fails.") throw new Error("qBittorrent rejected the login");
              return { headers: { Cookie: res.headers.get("set-cookie")?.match(/SID=[^;]+/)?.[0] ?? "" } };
            },
            expired: (res) => res.status === 403,
          }
        : undefined,
    });
    const [t, torrents] = await Promise.all([c.json<QbtTransfer>("/api/v2/transfer/info"), c.json<{ state: string }[]>("/api/v2/torrents/info")]);
    return parseQbittorrent(t, torrents);
  },
});

// ---------- Transmission ----------

export interface TransmissionStats {
  downloadSpeed: number;
  uploadSpeed: number;
  activeTorrentCount: number;
  pausedTorrentCount: number;
  torrentCount: number;
}

export const parseTransmission = (s: TransmissionStats): WidgetField[] => [
  { label: "↓", value: rate(s.downloadSpeed), raw: s.downloadSpeed },
  { label: "↑", value: rate(s.uploadSpeed), raw: s.uploadSpeed },
  { label: "Active", value: s.activeTorrentCount },
  { label: "Torrents", value: s.torrentCount },
];

const transmissionSchema = httpSettings.extend({ username: z.string().optional(), password: z.string().optional(), rpcPath: z.string().default("/transmission/rpc") });
export const transmission = defineIntegration<typeof transmissionSchema>({
  type: "transmission",
  label: msg("Transmission"),
  category: "downloads",
  description: msg("Download/upload speed, active and total torrents"),
  icon: "transmission",
  aliases: ["Torrent"],
  docs: "https://github.com/transmission/transmission/blob/main/docs/rpc-spec.md",
  detect: { ports: [9091], images: ["transmission"] },
  stability: "experimental",
  fields: [
    urlField("http://transmission:9091"),
    ...optionalLogin,
    { key: "rpcPath", label: "RPC path", placeholder: "/transmission/rpc" },
    selfSigned(),
  ],
  schema: transmissionSchema,
  async fetch(cfg, { signal }) {
    const stats = { method: "POST", json: { method: "session-stats" } };
    const c = connect(cfg, {
      signal,
      auth: { kind: "basic", username: cfg.username, password: cfg.password },
      // CSRF handshake: a call without the session id answers 409 with the id to use.
      session: {
        key: cfg.rpcPath,
        async login(plain) {
          const res = await plain.fetch(cfg.rpcPath, stats);
          await res.body?.cancel();
          return { headers: { "X-Transmission-Session-Id": res.headers.get("x-transmission-session-id") ?? "" } };
        },
        expired: (res) => res.status === 409,
      },
    });
    const body = await c.json<{ result: string; arguments: TransmissionStats }>(cfg.rpcPath, stats);
    if (body.result !== "success") throw new Error(body.result);
    return parseTransmission(body.arguments);
  },
});

// ---------- SABnzbd ----------

export interface SabQueue {
  kbpersec: string;
  mbleft: string;
  noofslots: number;
  timeleft: string;
  status: string;
  paused?: boolean;
}

export const parseSabnzbd = (q: SabQueue): WidgetField[] => [
  { label: "Speed", value: rate(Number(q.kbpersec) * 1024), raw: Number(q.kbpersec) * 1024 },
  { label: "Queue", value: q.noofslots },
  { label: "Left", value: bytes(Number(q.mbleft) * 1024 * 1024) },
  { label: q.paused ? "Status" : "Time left", value: q.paused ? "paused" : q.noofslots ? q.timeleft : "–", status: q.paused ? "warn" : undefined },
];

const sabSchema = httpSettings.extend({ key: z.string().min(1) });
export const sabnzbd = defineIntegration<typeof sabSchema>({
  type: "sabnzbd",
  label: msg("SABnzbd"),
  category: "downloads",
  description: msg("Speed, queue, size left, time left (or paused)"),
  icon: "sabnzbd",
  aliases: ["Usenet", "NZB"],
  docs: "https://sabnzbd.org/wiki/configuration/4.3/api",
  detect: { ports: [8080], images: ["sabnzbd"] },
  stability: "experimental",
  fields: [
    urlField("http://sabnzbd:8080"),
    keyField("API key"),
    selfSigned(),
  ],
  schema: sabSchema,
  async fetch(cfg, { signal }) {
    const r = await connect(cfg, { signal }).json<{ queue: SabQueue }>(`/api?mode=queue&output=json&limit=1&apikey=${encodeURIComponent(cfg.key)}`);
    return parseSabnzbd(r.queue);
  },
});
