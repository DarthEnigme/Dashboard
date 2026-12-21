import type { Settings } from "./config/schema";
import { loadConfig } from "./config/load";
import { getAppMeta, setAppMeta } from "./db";
import { duration } from "@/integrations/format";
import { count } from "./stats";
import { ALERT_CHANNEL_DEFS, channelReady } from "./alertChannels";
import { ALERT_SENDERS, renderTemplate, type AlertLevel, type AlertMessage } from "./alertSend";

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

/** The state after a DOWN alert no channel took: still to be announced, so the next failed check sends it again (and UP says nothing until then). */
export const undelivered = (state: AlertState): AlertState => ({ ...state, suppressed: true });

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

type Level = AlertLevel;

export { ALERT_CHANNELS, type AlertChannel } from "./alertChannels";
export { renderTemplate } from "./alertSend";

/** A setting under `alerts` by its path ("email.host"), filled in. */
const isSet = (cfg: Settings["alerts"], path: string) => {
  const v = path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), cfg);
  return v !== undefined && v !== null && v !== "";
};

const readyChannels = (cfg: Settings["alerts"]) => ALERT_CHANNEL_DEFS.filter((c) => channelReady(c, (k) => isSet(cfg, k)));

/** The channels these settings turn on. */
export const configuredChannels = (cfg: Settings["alerts"]) => readyChannels(cfg).map((c) => c.id);

export const hasAlertChannel = (cfg: Settings["alerts"]) => configuredChannels(cfg).length > 0;

/** The settings with only `keep` of the channels left on (all of them when `keep` is empty), for a notice meant for some channels. */
export function onlyChannels(cfg: Settings["alerts"], keep: readonly string[]): Settings["alerts"] {
  if (!keep.length) return cfg;
  const out = { ...cfg };
  // Unsetting a required setting turns its channel off ("email.host": the whole email block).
  for (const c of ALERT_CHANNEL_DEFS) if (!keep.includes(c.id)) for (const k of c.requires) delete out[k.split(".")[0] as keyof typeof out];
  return out;
}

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
  return deliver(cfg, { text, level, color, url: p.url, json: { ...p, message: text } }, vars);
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
  return deliver(cfg, { text, level: n.level, color, url: n.url, json: { ...n, message: text } }, n);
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

/** Send to every channel the settings turn on, at once; resolves to the per-channel errors (empty on success). */
async function deliver(cfg: Settings["alerts"], m: Omit<AlertMessage, "title" | "vars">, vars: Record<string, unknown>): Promise<string[]> {
  const channels = readyChannels(cfg);
  if (!channels.length) return ["No alert channel configured"];
  const message: AlertMessage = { ...m, title: senderName(cfg), vars: withCommon(cfg, { ...vars, message: m.text }) };
  const errors: string[] = [];
  await Promise.all(
    channels.map((c) =>
      // A send that throws before its first await fails its own channel only.
      Promise.resolve().then(() => ALERT_SENDERS[c.id](message, cfg)).then(
        // Counted per channel for the Prometheus export.
        () => count("dashboard_alerts_sent_total", { channel: c.label }),
        (e) => {
          count("dashboard_alerts_failed_total", { channel: c.label });
          errors.push(`${c.label}: ${(e as Error).message}`);
        },
      ),
    ),
  );
  return errors;
}
