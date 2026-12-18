import { z } from "zod";
import type { WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect, type Session } from "./client";
import { httpSettings, urlField, selfSigned } from "./common";

const schema = httpSettings.extend({
  /** Login email and password of a Nginx Proxy Manager user. */
  username: z.string().min(1),
  password: z.string().min(1),
  /** Certificates expiring within this many days are flagged. */
  certDays: z.number().min(1).default(14),
});
type Cfg = z.infer<typeof schema>;

export interface NpmHost {
  enabled: boolean | number;
  domain_names: string[];
}
export interface NpmCert {
  id: number;
  nice_name?: string;
  domain_names: string[];
  /** "2026-12-01 10:00:00" (UTC). */
  expires_on: string;
}

const DAY = 86_400_000;

/** Proxy hosts, redirections and certificates, soonest-expiring first. */
export function parseNpm(proxy: NpmHost[], redirects: NpmHost[], certs: NpmCert[], now: number, certDays: number): WidgetResult {
  const enabled = proxy.filter((h) => !!h.enabled).length;
  const days = (c: NpmCert) => Math.floor((Date.parse(`${c.expires_on.replace(" ", "T")}Z`) - now) / DAY);
  const sorted = [...certs].sort((a, b) => days(a) - days(b));
  const expiring = sorted.filter((c) => days(c) <= certDays);
  return {
    fields: [
      { label: "Proxy hosts", value: `${enabled} / ${proxy.length}` },
      { label: "Redirects", value: redirects.length },
      { label: "Certificates", value: certs.length },
      { label: "Expiring", value: expiring.length, status: expiring.some((c) => days(c) < 0) ? "error" : expiring.length ? "warn" : "ok" },
    ],
    list: sorted.map((c) => {
      const d = days(c);
      return {
        label: c.nice_name || c.domain_names[0] || `#${c.id}`,
        value: d < 0 ? "expired" : d <= 90 ? `${d} d` : c.expires_on.slice(0, 10),
        status: d < 0 ? ("error" as const) : d <= certDays ? ("warn" as const) : undefined,
      };
    }),
  };
}

/** A bearer token from a login, kept until it expires (at most 12 hours). */
const session = (cfg: Cfg): Session => ({
  key: `${cfg.username}|${cfg.password}`,
  async login(c) {
    const r = await c.json<{ token: string; expires?: string }>("/api/tokens", { method: "POST", json: { identity: cfg.username, secret: cfg.password } });
    return { headers: { Authorization: `Bearer ${r.token}` }, expiresAt: Math.min(Date.parse(r.expires ?? "") || Infinity, Date.now() + 12 * 3_600_000) };
  },
});

export const npm = defineIntegration<typeof schema>({
  type: "npm",
  label: msg("Nginx Proxy Manager"),
  category: "network",
  description: msg("Proxy hosts enabled, redirects, certificates and how many expire soon; certificates by expiry on large tiles"),
  icon: "nginx-proxy-manager",
  aliases: ["NPM", "Reverse proxy"],
  docs: "https://nginxproxymanager.com",
  detect: { ports: [81], images: ["jc21/nginx-proxy-manager"] },
  stability: "stable",
  fields: [
    urlField("http://npm:81"),
    { key: "username", label: "Email" },
    { key: "password", label: "Password", secret: true },
    { key: "certDays", label: "Flag certificates expiring within (days)", kind: "number", placeholder: "14" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, session: session(cfg) });
    const [proxy, redirects, certs] = await Promise.all([
      c.json<NpmHost[]>("/api/nginx/proxy-hosts"),
      c.json<NpmHost[]>("/api/nginx/redirection-hosts").catch(() => []),
      c.json<NpmCert[]>("/api/nginx/certificates"),
    ]);
    return parseNpm(proxy, redirects, certs, Date.now(), cfg.certDays);
  },
});
