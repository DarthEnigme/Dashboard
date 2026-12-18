import { z } from "zod";
import type { WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { bytes, duration } from "./format";
import { msg } from "@/i18n";
import { connect, type Session } from "./client";
import { httpSettings, selfSigned } from "./common";

/** `url`: wg-easy's web UI. */
const schema = httpSettings.extend({
  password: z.string().min(1),
  /** wg-easy 15+: the admin username (Basic auth). Leave empty for wg-easy 14 (password only). */
  username: z.string().optional(),
  /** A peer counts as connected when its last handshake is this recent (WireGuard re-handshakes every 2 minutes). */
  onlineMinutes: z.coerce.number().min(1).default(3),
});
type Cfg = z.infer<typeof schema>;

/** A client as wg-easy 14 (/api/wireguard/client) or 15 (/api/client) lists it. */
export interface WgClient {
  name: string;
  enabled: boolean;
  address?: string;
  ipv4Address?: string;
  latestHandshakeAt?: string | null;
  transferRx?: number | null;
  transferTx?: number | null;
  endpoint?: string | null;
}

export function parseWireguard(clients: WgClient[], onlineMinutes = 3, now = Date.now()): WidgetResult {
  const seen = (c: WgClient) => (c.latestHandshakeAt ? Date.parse(c.latestHandshakeAt) : NaN);
  const online = (c: WgClient) => c.enabled && now - seen(c) < onlineMinutes * 60_000;
  const rx = clients.reduce((t, c) => t + (c.transferRx ?? 0), 0);
  const tx = clients.reduce((t, c) => t + (c.transferTx ?? 0), 0);
  const connected = clients.filter(online).length;
  const enabled = clients.filter((c) => c.enabled).length;
  return {
    fields: [
      { label: "Connected", value: connected, raw: connected, status: "ok" },
      { label: "Peers", value: `${enabled} / ${clients.length}`, raw: enabled },
      // Server's view: what it received from peers is their upload.
      { label: "Received", value: bytes(rx), raw: rx },
      { label: "Sent", value: bytes(tx), raw: tx },
    ],
    list: [...clients]
      .sort((a, b) => Number(online(b)) - Number(online(a)) || (seen(b) || 0) - (seen(a) || 0) || a.name.localeCompare(b.name))
      .map((c) => ({
        label: c.name,
        value: !c.enabled
          ? "disabled"
          : online(c)
            ? `online · ${bytes((c.transferRx ?? 0) + (c.transferTx ?? 0))}`
            : Number.isNaN(seen(c))
              ? "never connected"
              : `last seen ${duration(Math.max(60, Math.round((now - seen(c)) / 1000)))} ago`,
        status: !c.enabled ? undefined : online(c) ? "ok" : "warn",
      })),
  };
}

/** wg-easy 15: Basic auth on /api/client. wg-easy 14: a session cookie from /api/session, then /api/wireguard/client. */
async function clients(cfg: Cfg, signal?: AbortSignal): Promise<WgClient[]> {
  if (cfg.username) return connect(cfg, { signal, auth: { kind: "basic", username: cfg.username, password: cfg.password } }).json<WgClient[]>("/api/client");
  const session: Session = {
    key: cfg.password,
    async login(c) {
      const res = await c.fetch("/api/session", { method: "POST", json: { password: cfg.password } });
      await res.body?.cancel();
      if (!res.ok) throw new Error(res.status === 401 ? "Wrong wg-easy password" : `HTTP ${res.status} from wg-easy`);
      return { headers: { Cookie: res.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ") } };
    },
  };
  return connect(cfg, { signal, session }).json<WgClient[]>("/api/wireguard/client");
}

/** WireGuard through wg-easy: connected peers, traffic, and when each peer was last seen. */
export const wireguard = defineIntegration<typeof schema>({
  type: "wireguard",
  label: msg("WireGuard (wg-easy)"),
  category: "network",
  description: msg("Connected peers (handshake within the last few minutes), enabled/total, traffic; each peer with when it was last seen"),
  icon: "wireguard",
  aliases: ["wg-easy", "VPN"],
  docs: "https://github.com/wg-easy/wg-easy",
  detect: { ports: [51821], images: ["wg-easy"] },
  stability: "stable",
  fields: [
    { key: "url", label: "wg-easy URL", placeholder: "http://wg-easy:51821" },
    { key: "username", label: "Username", help: "wg-easy 15 and later. Leave empty for wg-easy 14 (password only)." },
    { key: "password", label: "Password", secret: true },
    { key: "onlineMinutes", label: "Connected = handshake within (minutes)", kind: "number", placeholder: "3" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    return parseWireguard(await clients(cfg, signal), cfg.onlineMinutes);
  },
});
