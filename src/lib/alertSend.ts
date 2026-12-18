import { http } from "./http";
import type { Settings } from "./config/schema";
import { ownEnv } from "@/lib/env";
import type { AlertChannel } from "./alertChannels";

// How each alert channel sends (server only: node APIs, nodemailer). One send per channel of
// alertChannels.ts, by id; deliver() in alerts.ts calls the ones whose settings are all filled in.

export type AlertLevel = "info" | "warn" | "error";

/** One alert or notice, ready to go out. */
export interface AlertMessage {
  text: string;
  level: AlertLevel;
  /** Sender name (alerts.title, or "Dashboard"). */
  title: string;
  /** Discord embed color. */
  color: number;
  url?: string;
  /** Dashboard's own JSON for the generic webhook (without the title). */
  json: object;
  /** Variables for the generic webhook's own body (alerts.webhookBody), message, time and title included. */
  vars: Record<string, unknown>;
}

/** Sends `message` with the channel's settings (all it requires is set); throws why it failed. */
export type AlertSend = (message: AlertMessage, cfg: Settings["alerts"]) => Promise<void>;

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

/** HTTP headers are Latin-1: anything else goes as an RFC 2047 encoded word (ntfy decodes it). */
const headerText = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);

const PRIORITY = { gotify: { info: 3, warn: 5, error: 8 }, ntfy: { info: "3", warn: "4", error: "5" }, pushover: { info: 0, warn: 0, error: 1 } } as const;
const TAGS = { info: "information_source", warn: "warning", error: "rotating_light" } as const;
/** Pushover's API; DASHBOARD_PUSHOVER_URL points tests at a mock. */
const PUSHOVER = ownEnv("PUSHOVER_URL") ?? "https://api.pushover.net";
/** Wait before the second try; DASHBOARD_ALERT_RETRY_MS shortens it in tests. */
const RETRY_MS = Number(ownEnv("ALERT_RETRY_MS") ?? 2000);

const JSON_HEADERS = { "Content-Type": "application/json" };

/** The text with the link on its own line, for channels without a link field. */
const withLink = (m: AlertMessage) => (m.url ? `${m.text}\n${m.url}` : m.text);

/**
 * Send one request, and once more after a short wait when the channel is unreachable, busy (429)
 * or failing (5xx). Throws the last failure.
 */
async function post(target: string, body: unknown, headers: Record<string, string> = JSON_HEADERS, method = "POST"): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    let error: string;
    let retry = true;
    try {
      const res = await http(target, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body), timeoutMs: 8000 });
      await res.body?.cancel();
      if (res.ok) return;
      error = `HTTP ${res.status}`;
      retry = res.status === 429 || res.status >= 500;
    } catch (e) {
      error = (e as Error).message;
    }
    if (!retry || attempt >= 1) throw new Error(error);
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}

/** Email through SMTP; the subject is the alert's first line. */
async function sendEmail(cfg: NonNullable<Settings["alerts"]["email"]>, { title, text, url, level }: AlertMessage) {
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

export const ALERT_SENDERS: Record<AlertChannel, AlertSend> = {
  discord: (m, cfg) => {
    const { title, text, url, color } = m;
    const timestamp = new Date().toISOString();
    return post(cfg.discord!, {
      username: title,
      // Embed titles are capped at 256 characters; longer templates go in the description.
      embeds: [text.length > 256 ? { title, description: text.slice(0, 4000), url, color, timestamp } : { title: text, url, color, timestamp }],
    });
  },
  slack: (m, cfg) => post(cfg.slack!, { text: m.url ? `${m.text}\n<${m.url}>` : m.text }),
  telegram: async (m, cfg) => {
    // Tokens look like 123456:ABC-def; anything else must not end up in the URL path.
    if (!/^\d+:[\w-]+$/.test(cfg.telegramToken!)) throw new Error("the bot token looks wrong (expected 123456:ABC…)");
    await post(`https://api.telegram.org/bot${cfg.telegramToken}/sendMessage`, { chat_id: cfg.telegramChat, text: withLink(m), disable_web_page_preview: true });
  },
  gotify: (m, cfg) =>
    post(`${cfg.gotify!.replace(/\/+$/, "")}/message?token=${encodeURIComponent(cfg.gotifyToken!)}`, { title: m.title, message: withLink(m), priority: PRIORITY.gotify[m.level] }),
  ntfy: (m, cfg) => {
    const headers: Record<string, string> = { "Content-Type": "text/plain; charset=utf-8", Title: headerText(m.title), Priority: PRIORITY.ntfy[m.level], Tags: TAGS[m.level] };
    if (m.url) headers.Click = m.url;
    if (cfg.ntfyToken) headers.Authorization = `Bearer ${cfg.ntfyToken}`;
    return post(cfg.ntfy!, m.text, headers);
  },
  email: (m, cfg) => sendEmail(cfg.email!, m),
  pushover: (m, cfg) => {
    const form = new URLSearchParams({ token: cfg.pushoverToken!, user: cfg.pushoverUser!, title: m.title, message: m.text, priority: String(PRIORITY.pushover[m.level]) });
    if (m.url) form.set("url", m.url);
    return post(`${PUSHOVER}/1/messages.json`, form.toString(), { "Content-Type": "application/x-www-form-urlencoded" });
  },
  matrix: (m, cfg) => {
    // Each message needs its own transaction id, or Matrix treats it as a retry of the last one;
    // the retry below reuses it, so a message that got through the first time isn't posted twice.
    const txn = `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const target = `${cfg.matrix!.replace(/\/+$/, "")}/_matrix/client/v3/rooms/${encodeURIComponent(cfg.matrixRoom!)}/send/m.room.message/${txn}`;
    return post(target, { msgtype: "m.text", body: withLink(m) }, { Authorization: `Bearer ${cfg.matrixToken}`, "Content-Type": "application/json" }, "PUT");
  },
  webhook: (m, cfg) => {
    const custom = cfg.webhookBody?.trim();
    return post(cfg.webhook!, custom ? renderTemplate(custom, m.vars, jsonEscape) : { title: m.title, ...m.json });
  },
};
