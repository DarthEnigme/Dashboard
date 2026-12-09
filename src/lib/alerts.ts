import { http } from "./http";
import type { Settings } from "./config/schema";
import { loadConfig } from "./config/load";
import { getAppMeta, setAppMeta } from "./db";
import { duration } from "@/integrations/format";
import { count } from "./stats";
import { ownEnv } from "@/lib/env";

export interface AlertState {
  failures: number;
  down: boolean;
  /** First failed check of the current outage. */
  since?: number;
  /** The outage began while alerts were held back: no DOWN alert has gone out for it (yet). */
  suppressed?: boolean;
}

export type AlertEvent = { kind: "down"; since: number } | { kind: "recovered"; since: number; durationMs: number };

/**
 * One check result in, maybe one event out. DOWN fires after `threshold` consecutive failures;
 * RECOVERED fires on the first success after a DOWN.
 */
export function evaluate(
  state: AlertState,
  up: boolean,
  threshold: number,
  now: number,
): { state: AlertState; event?: AlertEvent } {
  if (up) {
    const fresh: AlertState = { failures: 0, down: false };
    if (state.down && state.since !== undefined) {
      return { state: fresh, event: { kind: "recovered", since: state.since, durationMs: now - state.since } };
    }
    return { state: fresh };
  }
  const failures = state.failures + 1;
  const since = state.since ?? now;
  if (!state.down && failures >= threshold) {
    return { state: { failures, down: true, since }, event: { kind: "down", since } };
  }
  return { state: { ...state, failures, since } };
}

/**
 * Which alert a check result calls for, given whether the service's alerts are held back right now
 * (muted, or in maintenance). An outage that starts while held back stays quiet; if the service is
 * still down when that ends, DOWN goes out then. UP is only sent for an outage that was announced.
 */
export function alertDecision(prev: AlertState, next: AlertState, event: AlertEvent | undefined, muted: boolean): { state: AlertState; send?: "down" | "up" } {
  if (event?.kind === "down") return muted ? { state: { ...next, suppressed: true } } : { state: next, send: "down" };
  if (event?.kind === "recovered") return prev.suppressed ? { state: next } : { state: next, send: "up" };
  if (next.down && next.suppressed && !muted) return { state: { ...next, suppressed: false }, send: "down" };
  return { state: next };
}

export interface AlertPayload {
  service: string;
  status: "down" | "up" | "test";
  url?: string;
  since?: string;
  durationSeconds?: number;
  error?: string;
  httpStatus?: number;
}

export function describeAlert(p: AlertPayload): string {
  if (p.status === "test") return "Test alert from Dashboard: notifications are working.";
  if (p.status === "down") {
    const why = p.httpStatus ? `HTTP ${p.httpStatus}` : p.error ?? "no response";
    return `${p.service} is DOWN (${why}).`;
  }
  const secs = Math.round(p.durationSeconds ?? 0);
  return `${p.service} is back UP after ${secs < 60 ? `${secs}s` : duration(secs)}.`;
}

type Level = "info" | "warn" | "error";

/** Each alert channel and the settings it needs, all of them set, to be on. */
const CHANNELS = {
  discord: ["discord"],
  webhook: ["webhook"],
  gotify: ["gotify", "gotifyToken"],
  ntfy: ["ntfy"],
  slack: ["slack"],
  telegram: ["telegramToken", "telegramChat"],
  email: ["email"],
  pushover: ["pushoverToken", "pushoverUser"],
  matrix: ["matrix", "matrixToken", "matrixRoom"],
} as const satisfies Record<string, readonly (keyof Settings["alerts"])[]>;
export type AlertChannel = keyof typeof CHANNELS;
export const ALERT_CHANNELS = Object.keys(CHANNELS) as AlertChannel[];

const isSet = (cfg: Settings["alerts"], key: keyof Settings["alerts"]) => (key === "email" ? !!cfg.email?.host : !!cfg[key]);

/** The channels these settings turn on. */
export const configuredChannels = (cfg: Settings["alerts"]) => ALERT_CHANNELS.filter((c) => CHANNELS[c].every((k) => isSet(cfg, k)));

export const hasAlertChannel = (cfg: Settings["alerts"]) => configuredChannels(cfg).length > 0;

/** The settings with only `keep` of the channels left on (all of them when `keep` is empty), for a notice meant for some channels. */
export function onlyChannels(cfg: Settings["alerts"], keep: readonly string[]): Settings["alerts"] {
  if (!keep.length) return cfg;
  const out = { ...cfg };
  for (const c of ALERT_CHANNELS) if (!keep.includes(c)) for (const k of CHANNELS[c]) delete out[k];
  return out;
}

/**
 * Fill {{name}} placeholders; unknown names become empty. `escape` adapts values to the target (JSON strings).
 * Alerts have service, status, reason, duration, durationSeconds, since, url, error, httpStatus; notices have
 * their own fields (service, version, category…); all have message, level, kind, time and title.
 */
export function renderTemplate(tpl: string, vars: Record<string, unknown>, escape: (s: string) => string = (s) => s): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const v = vars[k];
    return escape(v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  });
}

const jsonEscape = (s: string) => JSON.stringify(s).slice(1, -1);

/** Send to every configured channel; resolves to the per-channel errors (empty on success). */
export async function sendAlert(cfg: Settings["alerts"], p: AlertPayload): Promise<string[]> {
  const level: Level = p.status === "down" ? "error" : "info";
  const color = p.status === "down" ? 0xf43f5e : p.status === "up" ? 0x10b981 : 0x8b5cf6;
  p = { ...p, url: absoluteLink(p.url) };
  const builtIn = describeAlert(p);
  const secs = Math.round(p.durationSeconds ?? 0);
  const vars = {
    ...p,
    kind: p.status,
    level,
    message: builtIn,
    duration: p.durationSeconds === undefined ? "" : secs < 60 ? `${secs}s` : duration(secs),
    reason: p.httpStatus ? `HTTP ${p.httpStatus}` : p.error ?? (p.status === "down" ? "no response" : ""),
  };
  const tpl = p.status === "down" ? cfg.messages?.down : p.status === "up" ? cfg.messages?.up : undefined;
  const text = tpl?.trim() ? renderTemplate(tpl, withCommon(cfg, vars)) : builtIn;
  return deliver(cfg, text, level, color, p.url, { ...p, message: text }, vars);
}

export interface Notice {
  /** Short machine-readable kind, e.g. "budget", "update", "cert". */
  kind: string;
  level: Level;
  message: string;
  url?: string;
  [extra: string]: unknown;
}

/** Anything that is not a service going up or down (budgets, updates, certificates…). */
export function sendNotice(cfg: Settings["alerts"], n: Notice): Promise<string[]> {
  n = { ...n, url: absoluteLink(n.url) };
  const color = n.level === "error" ? 0xf43f5e : n.level === "warn" ? 0xf59e0b : 0x8b5cf6;
  const tpl = cfg.messages?.notice;
  const text = tpl?.trim() ? renderTemplate(tpl, withCommon(cfg, n)) : n.message;
  return deliver(cfg, text, n.level, color, n.url, { ...n, message: text }, n);
}

/**
 * Channels need absolute links (Discord refuses an embed whose link is a bare path). A path into
 * Dashboard, like /tasks?task=3, is joined to its public URL (auth.baseUrl), or left out without one.
 */
export function absoluteLink(url: string | undefined, base = loadConfig().settings.auth.baseUrl): string | undefined {
  if (!url || /^[a-z][a-z\d+.-]*:\/\//i.test(url)) return url || undefined;
  return base && url.startsWith("/") ? `${base.replace(/\/+$/, "")}${url}` : undefined;
}

/**
 * Send a notice and say whether it got out: true once any channel took it, so a channel that keeps
 * failing doesn't make the others hear it again on every retry. Failures are logged here.
 */
export async function notify(cfg: Settings["alerts"], n: Notice): Promise<boolean> {
  const errors = await sendNotice(cfg, n);
  if (errors.length) console.warn(`[dashboard] ${n.kind} notice failed: ${errors.join("; ")}`);
  return errors.length < configuredChannels(cfg).length;
}

/** A notice sent at most once per `key` (kept in app_meta); one that got out nowhere is tried again next time. */
export async function notifyOnce(cfg: Settings["alerts"], key: string, n: Notice): Promise<void> {
  if (getAppMeta(key)) return;
  if (await notify(cfg, n)) setAppMeta(key, true);
}

const senderName = (cfg: Settings["alerts"]) => cfg.title?.trim() || "Dashboard";

const withCommon = (cfg: Settings["alerts"], vars: Record<string, unknown>) => ({ time: new Date().toISOString(), title: senderName(cfg), ...vars });

/** HTTP headers are Latin-1: anything else goes as an RFC 2047 encoded word (ntfy decodes it). */
const headerText = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);

const PRIORITY = { gotify: { info: 3, warn: 5, error: 8 }, ntfy: { info: "3", warn: "4", error: "5" }, pushover: { info: 0, warn: 0, error: 1 } } as const;
/** Pushover's API; DASHBOARD_PUSHOVER_URL points tests at a mock. */
const PUSHOVER = ownEnv("PUSHOVER_URL") ?? "https://api.pushover.net";

/** Email through SMTP; the subject is the alert's first line. */
async function sendEmail(cfg: NonNullable<Settings["alerts"]["email"]>, title: string, text: string, url: string | undefined, level: Level) {
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure ?? cfg.port === 465,
    auth: cfg.user ? { user: cfg.user, pass: cfg.password ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const first = text.split("\n")[0].slice(0, 150);
  await transport.sendMail({
    from: cfg.from.includes("<") ? cfg.from : `"${title.replace(/"/g, "")}" <${cfg.from}>`,
    to: cfg.to,
    subject: level === "error" ? `[${title}] ${first}` : `${title}: ${first}`,
    text: url ? `${text}\n\n${url}` : text,
  });
  transport.close();
}
/** Wait before the second try; DASHBOARD_ALERT_RETRY_MS shortens it in tests. */
const RETRY_MS = Number(ownEnv("ALERT_RETRY_MS") ?? 2000);
const TAGS = { info: "information_source", warn: "warning", error: "rotating_light" } as const;

async function deliver(
  cfg: Settings["alerts"],
  text: string,
  level: Level,
  color: number,
  url: string | undefined,
  webhookBody: object,
  vars: Record<string, unknown>,
): Promise<string[]> {
  const errors: string[] = [];
  const title = senderName(cfg);
  // Counted per channel for the Prometheus export.
  const sent = (channel: string) => count("dashboard_alerts_sent_total", { channel });
  const failed = (channel: string, why: string) => {
    count("dashboard_alerts_failed_total", { channel });
    errors.push(`${channel}: ${why}`);
  };
  const post = async (name: string, target: string, body: unknown, headers: Record<string, string> = { "Content-Type": "application/json" }) => {
    // One more try after a short wait when the channel is unreachable, busy (429) or failing (5xx).
    for (let attempt = 0; ; attempt++) {
      let error: string;
      let retry = true;
      try {
        const res = await http(target, {
          method: "POST",
          headers,
          body: typeof body === "string" ? body : JSON.stringify(body),
          timeoutMs: 8000,
        });
        await res.body?.cancel();
        if (res.ok) return sent(name);
        error = `HTTP ${res.status}`;
        retry = res.status === 429 || res.status >= 500;
      } catch (e) {
        error = (e as Error).message;
      }
      if (!retry || attempt >= 1) {
        failed(name, error);
        return;
      }
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
  };

  const jobs: Promise<void>[] = [];
  if (cfg.discord) {
    jobs.push(
      post("Discord", cfg.discord, {
        username: title,
        // Embed titles are capped at 256 characters; longer templates go in the description.
        embeds: [text.length > 256 ? { title, description: text.slice(0, 4000), url, color, timestamp: new Date().toISOString() } : { title: text, url, color, timestamp: new Date().toISOString() }],
      }),
    );
  }
  if (cfg.webhook) {
    const custom = cfg.webhookBody?.trim();
    jobs.push(post("Webhook", cfg.webhook, custom ? renderTemplate(custom, withCommon(cfg, { ...vars, message: text }), jsonEscape) : { title, ...webhookBody }));
  }
  if (cfg.gotify && cfg.gotifyToken) {
    jobs.push(
      post("Gotify", `${cfg.gotify.replace(/\/+$/, "")}/message?token=${encodeURIComponent(cfg.gotifyToken)}`, {
        title,
        message: url ? `${text}\n${url}` : text,
        priority: PRIORITY.gotify[level],
      }),
    );
  }
  if (cfg.ntfy) {
    const headers: Record<string, string> = { "Content-Type": "text/plain; charset=utf-8", Title: headerText(title), Priority: PRIORITY.ntfy[level], Tags: TAGS[level] };
    if (url) headers.Click = url;
    if (cfg.ntfyToken) headers.Authorization = `Bearer ${cfg.ntfyToken}`;
    jobs.push(post("ntfy", cfg.ntfy, text, headers));
  }
  if (cfg.slack) jobs.push(post("Slack", cfg.slack, { text: url ? `${text}\n<${url}>` : text }));
  if (cfg.telegramToken && cfg.telegramChat) {
    // Tokens look like 123456:ABC-def; anything else must not end up in the URL path.
    if (!/^\d+:[\w-]+$/.test(cfg.telegramToken)) errors.push("Telegram: the bot token looks wrong (expected 123456:ABC…)");
    else {
      jobs.push(
        post("Telegram", `https://api.telegram.org/bot${cfg.telegramToken}/sendMessage`, {
          chat_id: cfg.telegramChat,
          text: url ? `${text}\n${url}` : text,
          disable_web_page_preview: true,
        }),
      );
    }
  }
  if (cfg.email?.host) {
    jobs.push(sendEmail(cfg.email, title, text, url, level).then(() => sent("Email"), (e) => failed("Email", (e as Error).message)));
  }
  if (cfg.pushoverToken && cfg.pushoverUser) {
    const form = new URLSearchParams({ token: cfg.pushoverToken, user: cfg.pushoverUser, title, message: text, priority: String(PRIORITY.pushover[level]) });
    if (url) form.set("url", url);
    jobs.push(post("Pushover", `${PUSHOVER}/1/messages.json`, form.toString(), { "Content-Type": "application/x-www-form-urlencoded" }));
  }
  if (cfg.matrix && cfg.matrixToken && cfg.matrixRoom) {
    // Each message needs its own transaction id, or Matrix treats it as a retry of the last one.
    const txn = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const target = `${cfg.matrix.replace(/\/+$/, "")}/_matrix/client/v3/rooms/${encodeURIComponent(cfg.matrixRoom)}/send/m.room.message/${txn}`;
    jobs.push(
      (async () => {
        try {
          const res = await http(target, {
            method: "PUT",
            headers: { Authorization: `Bearer ${cfg.matrixToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ msgtype: "m.text", body: url ? `${text}\n${url}` : text }),
            timeoutMs: 8000,
          });
          await res.body?.cancel();
          if (res.ok) sent("Matrix");
          else failed("Matrix", `HTTP ${res.status}`);
        } catch (e) {
          failed("Matrix", (e as Error).message);
        }
      })(),
    );
  }
  await Promise.all(jobs);
  if (!jobs.length && !errors.length) errors.push("No alert channel configured");
  return errors;
}
