import { z } from "zod";
import type { WidgetField, WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect } from "./client";
import { httpSettings, keyField, selfSigned, urlField } from "./common";
import { duration } from "./format";

const schema = httpSettings.extend({
  /** Personal access token (NetBird dashboard → Team → Service users, or your own user's tokens). */
  key: z.string().min(1),
  url: z.string().url().default("https://api.netbird.io"),
  /** A disconnected peer not seen for this many hours is flagged. */
  staleHours: z.number().min(1).default(24),
});

/** A peer as GET /api/peers returns it (only what the tile reads). */
export interface NbPeer {
  name?: string;
  hostname?: string;
  connected?: boolean;
  last_seen?: string;
  login_expired?: boolean;
  /** Cloud only: the peer waits for an admin's approval. */
  approval_required?: boolean;
}

/** A network route as GET /api/routes returns it. */
export interface NbRoute {
  network_id?: string;
  description?: string;
  network?: string;
  domains?: string[];
  enabled?: boolean;
}

/** A network as GET /api/networks returns it. */
export interface NbNetwork {
  name?: string;
  routing_peers_count?: number;
  resources?: string[];
}

const HOUR = 3_600_000;

/**
 * Peers connected, logins expired, peers waiting for approval; enabled routes and networks when
 * the token could read them (undefined: left off the tile). Large tiles list the peers.
 */
export function parseNetbird(peers: NbPeer[], routes: NbRoute[] | undefined, networks: NbNetwork[] | undefined, now: number, staleHours: number): WidgetResult {
  const name = (p: NbPeer) => p.name || p.hostname || "?";
  const ago = (p: NbPeer) => (p.last_seen ? now - Date.parse(p.last_seen) : Infinity);
  const expired = peers.filter((p) => p.login_expired).length;
  const pending = peers.filter((p) => p.approval_required).length;

  const row = (p: NbPeer): WidgetField => {
    if (p.approval_required) return { label: name(p), value: "needs approval", status: "warn" };
    if (p.login_expired) return { label: name(p), value: "login expired", status: "error" };
    if (p.connected) return { label: name(p), value: "connected" };
    const ms = ago(p);
    if (!Number.isFinite(ms)) return { label: name(p), value: "never connected", status: "warn" };
    return { label: name(p), value: `last seen ${duration(Math.max(60, Math.round(ms / 1000)))} ago`, ...(ms > staleHours * HOUR ? { status: "warn" as const } : {}) };
  };

  const fields: WidgetField[] = [
    { label: "Connected", value: `${peers.filter((p) => p.connected).length} / ${peers.length}` },
    { label: "Login expired", value: expired, status: expired ? "error" : "ok" },
  ];
  if (pending) fields.push({ label: "Pending approval", value: pending, status: "warn" });
  if (routes) fields.push({ label: "Routes", value: `${routes.filter((r) => r.enabled).length} / ${routes.length}` });
  if (networks) fields.push({ label: "Networks", value: networks.length });

  const sections: NonNullable<WidgetResult["sections"]> = [];
  if (routes?.length)
    sections.push({
      title: "Routes",
      rows: routes.map((r) => ({
        label: r.description || r.network_id || "?",
        value: r.enabled ? r.network || r.domains?.join(", ") || "–" : "disabled",
        ...(r.enabled ? {} : { status: "warn" as const }),
      })),
    });
  if (networks?.length)
    sections.push({
      title: "Networks",
      rows: networks.map((n) => {
        const routers = n.routing_peers_count ?? 0;
        return { label: n.name || "?", value: `${routers} routing peer${routers === 1 ? "" : "s"}`, ...(routers ? {} : { status: "warn" as const }) };
      }),
    });

  return {
    fields,
    list: [...peers]
      .sort((a, b) => Number(!!b.connected) - Number(!!a.connected) || ago(a) - ago(b) || name(a).localeCompare(name(b)))
      .map(row),
    ...(sections.length ? { sections } : {}),
  };
}

export const netbird = defineIntegration<typeof schema>({
  type: "netbird",
  label: msg("NetBird"),
  category: "network",
  description: msg("Peers connected, expired logins, peers awaiting approval, routes and networks; peer list on large tiles"),
  icon: "netbird",
  aliases: ["WireGuard", "VPN", "Mesh"],
  docs: "https://docs.netbird.io/api",
  detect: { ports: [33073], images: ["netbirdio/management", "netbirdio/netbird"] },
  stability: "experimental",
  fields: [
    keyField("Personal access token", "NetBird dashboard → Team → Service users → Create token (or your user's own tokens)."),
    urlField("https://api.netbird.io", { help: "NetBird Cloud, or your self-hosted management URL." }),
    { key: "staleHours", label: "Flag peers offline for more than (hours)", kind: "number", placeholder: "24" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "bearer", token: cfg.key, scheme: "Token" } });
    // Routes and networks are extras: a token that can't read them, or an older server without
    // /api/networks, still gets its peers.
    const [peers, routes, networks] = await Promise.all([
      c.json<NbPeer[]>("/api/peers"),
      c.json<NbRoute[]>("/api/routes").catch(() => undefined),
      c.json<NbNetwork[]>("/api/networks").catch(() => undefined),
    ]);
    return parseNetbird(peers, routes, networks, Date.now(), cfg.staleHours);
  },
});
