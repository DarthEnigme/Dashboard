import { getConfig } from "./config";
import { serviceIds } from "./config/slug";
import { getAppMeta, setAppMeta } from "./db";
import { closeIncident, insertPing, openIncident, openIncidents } from "./history/store";
import { checkEvery, checkSpec, type CertInfo, type CheckSpec, type PingResult } from "./checks";
import { runCheck } from "./checks/run";
import { alertDecision, configuredChannels, evaluate, hasAlertChannel, notify, sendAlert, undelivered, type AlertState } from "./alerts";
import { listMaintenance, listMutes, mutedNow, quietNow, type Maintenance, type Mutes } from "./maintenance";
import type { Service, Settings } from "./config/schema";
import { fetchWidget } from "./widgets";
import { describeRule, evaluateThreshold, numericValue, widgetExtras, type BreachState } from "./thresholds";
import { insertMetrics } from "./metrics";
import { count, dropLabel, gauge } from "./stats";
import { localDay } from "@/lib/day";

const CONCURRENCY = 8;

interface Target {
  id: string;
  service: Service;
  check: CheckSpec;
}

interface MonitorState {
  timer?: NodeJS.Timeout;
  /** When each service's latest check started (ms), and the services whose check hasn't finished. */
  started: Map<string, number>;
  running: Set<string>;
  /** Runs a check when fewer than CONCURRENCY are under way. */
  slot: ReturnType<typeof limiter>;
  /** Widgets being read: a slow reading isn't started twice. */
  recording?: Promise<void>;
  /** Outage state per service id (also drives incidents). */
  outages: Map<string, AlertState>;
  /** Latest certificate seen per service id (HTTPS checks). */
  certs: Map<string, CertInfo>;
  lastMetrics: number;
  /** Threshold state per "service id|field label". */
  breaches: Map<string, BreachState>;
}

/**
 * Read widgets that record history or have thresholds: store their numbers and alert when a
 * value stays past its limit (and again when it is back).
 */
async function recordMetrics(state: MonitorState, services: { id: string; service: Service }[], settings: Settings, mutes: Mutes, oneoffs: Maintenance[]) {
  const now = Date.now();
  const alertsOn = hasAlertChannel(settings.alerts);
  await mapLimit(services, CONCURRENCY, async ({ id, service }) => {
    const extras = widgetExtras(service.widget);
    if (!extras.record && !extras.thresholds) return;
    let result;
    try {
      result = await fetchWidget(id, service);
    } catch {
      return; // the tile shows the error; nothing to record
    }
    if (extras.record) {
      const samples = result.fields.flatMap((f) => {
        const v = numericValue(f);
        return v === undefined ? [] : [{ key: f.label, value: v }];
      });
      if (samples.length) insertMetrics(id, now, samples);
    }
    for (const [label, rule] of Object.entries(extras.thresholds ?? {})) {
      const field = [...result.fields, ...(result.list ?? [])].find((f) => f.label.toLowerCase() === label.toLowerCase());
      const v = field ? numericValue(field) : undefined;
      if (v === undefined) continue;
      const key = `${id}|${label}`;
      // Muted or in maintenance: no alert, and no memory of the breach, so one that outlasts it is reported then.
      if (quietNow(settings.maintenance, mutes, oneoffs, id, new Date(now)).held) {
        state.breaches.delete(key);
        continue;
      }
      const { state: next, event } = evaluateThreshold(state.breaches.get(key) ?? { firing: false }, v, rule, now);
      state.breaches.set(key, next);
      if (!event || !alertsOn || service.alert === false) continue;
      await notify(settings.alerts, {
        kind: "threshold",
        level: event === "breach" ? "warn" : "info",
        message:
          event === "breach"
            ? `${service.name}: ${field!.label} is ${field!.value} (${describeRule(rule)}${rule.for ? ` for ${rule.for} min` : ""}).`
            : `${service.name}: ${field!.label} is back to ${field!.value}.`,
        url: service.href,
        service: service.name,
        field: field!.label,
        value: v,
        state: event,
      });
    }
  });
}

/** The certificate of a service's HTTPS check, as last seen by the monitor. */
export const certFor = (id: string): CertInfo | undefined => g.__dashboardMonitor?.certs.get(id);

/** Why a check failed, for incidents and alerts: the check's own reason beats the bare status. */
const failureCause = (r: PingResult) => r.error ?? (r.status ? `HTTP ${r.status}` : "no response");

/** Once a day per service while a certificate is within `certDays` of expiring (or expired). */
async function certNotice(settings: Settings, id: string, service: Service, cert: CertInfo) {
  const days = settings.alerts.certDays;
  if (!days || cert.daysLeft > days || !hasAlertChannel(settings.alerts) || service.alert === false) return;
  const today = localDay();
  const key = `cert.${id}`;
  if (getAppMeta<string>(key) === today) return;
  const when = cert.expires.slice(0, 10);
  const sent = await notify(settings.alerts, {
    kind: "cert",
    level: cert.daysLeft < 0 ? "error" : "warn",
    message:
      cert.daysLeft < 0
        ? `${service.name}: the TLS certificate expired on ${when}.`
        : `${service.name}: the TLS certificate expires in ${cert.daysLeft} ${cert.daysLeft === 1 ? "day" : "days"} (${when}).`,
    url: service.href,
    service: service.name,
    expires: cert.expires,
    daysLeft: cert.daysLeft,
  });
  if (sent) setAppMeta(key, today);
}

const g = globalThis as typeof globalThis & { __dashboardMonitor?: MonitorState };

/** At most `n` at once; the rest wait in line. */
function limiter(n: number) {
  const waiting: (() => void)[] = [];
  let free = n;
  return async (fn: () => Promise<void>) => {
    if (free > 0) free--;
    else await new Promise<void>((go) => waiting.push(go));
    try {
      await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}

/**
 * Forget services that are gone from the config (deleted, renamed, or no longer checked): their
 * open outage is closed, since nothing would ever see them come back.
 */
export function dropStale(state: Pick<MonitorState, "outages" | "certs" | "breaches"> & Partial<Pick<MonitorState, "started">>, checked: Set<string>, all: Set<string>, now = Date.now()) {
  for (const [id, outage] of state.outages) {
    if (checked.has(id)) continue;
    if (outage.down) closeIncident(id, now);
    state.outages.delete(id);
  }
  for (const id of state.started?.keys() ?? []) if (!checked.has(id)) state.started!.delete(id);
  for (const id of state.certs.keys()) if (!checked.has(id)) state.certs.delete(id);
  for (const key of state.breaches.keys()) if (!all.has(key.slice(0, key.indexOf("|")))) state.breaches.delete(key);
}

export const newState = (): MonitorState => ({ outages: new Map(), certs: new Map(), lastMetrics: 0, breaches: new Map(), started: new Map(), running: new Set(), slot: limiter(CONCURRENCY) });

/** Timers may fire a moment early; without this, a check would then wait for the pass after. */
const EARLY = 500;

/**
 * Start every check that is due. `next`: ms until another is. `done`: when the ones started have
 * finished; the monitor doesn't wait for it, so a service slow to answer holds up no other.
 */
export async function pass(state: MonitorState): Promise<{ next: number; done: Promise<void> }> {
  const started = Date.now();
  const cfg = await getConfig();
  const { settings } = cfg;
  const ids = serviceIds(cfg.services);
  const targets: Target[] = cfg.services.flatMap((grp, gi) =>
    grp.services.flatMap((service, si) => {
      const check = checkSpec(service);
      return check ? [{ id: ids[gi][si], service, check }] : [];
    }),
  );
  const alertsOn = hasAlertChannel(settings.alerts);
  // With a broken file or an unreachable Docker host, services are missing, not gone: their outages stay open.
  if (!cfg.errors.length) dropStale(state, new Set(targets.map((t) => t.id)), new Set(ids.flat()));
  const mutes = listMutes();
  const oneoffs = listMaintenance();

  // Alongside the checks, so a slow widget doesn't hold them up.
  if (!state.recording && Date.now() - state.lastMetrics >= settings.metricsInterval * 1000 - 1000) {
    state.lastMetrics = Date.now();
    const widgets = cfg.services.flatMap((grp, gi) => grp.services.map((s, si) => ({ id: ids[gi][si], service: s }))).filter((t) => t.service.widget);
    state.recording = recordMetrics(state, widgets, settings, mutes, oneoffs)
      .catch((e) => console.error("[dashboard] recording metrics failed:", e))
      .finally(() => (state.recording = undefined));
  }

  const run = async ({ id, service, check }: Target) => {
    const r = await runCheck(check);
    const now = r.at ?? Date.now();
    const { maintenance, held } = quietNow(settings.maintenance, mutes, oneoffs, id, new Date(now));
    insertPing({ service_id: id, ts: now, up: r.up ? 1 : 0, status: r.status ?? null, latency_ms: r.latencyMs ?? null, maint: maintenance ? 1 : 0 });
    count("dashboard_checks_total", { result: r.up ? "up" : "down" });
    if (r.cert) {
      state.certs.set(id, r.cert);
      if (!held) await certNotice(settings, id, service, r.cert).catch((e) => console.warn(`[dashboard] certificate notice for ${service.name} failed:`, e));
    }

    // Outages are always recorded as incidents; alerts are only sent when a channel is configured.
    const prev = state.outages.get(id) ?? { failures: 0, down: false };
    const { state: evaluated, event } = evaluate(prev, r.up, check.threshold ?? settings.alerts.threshold, now);
    // Muted or in maintenance: the alert is held back. Only maintenance makes the outage planned.
    const { state: next, send } = alertDecision(prev, evaluated, event, held);
    state.outages.set(id, next);
    if (event?.kind === "down") openIncident(id, event.since, failureCause(r), !!maintenance, maintenance);
    else if (event?.kind === "recovered") closeIncident(id, now);

    if (!send || !alertsOn || service.alert === false) return;
    const since = (send === "up" ? prev.since : next.since) ?? now;
    const errors = await sendAlert(settings.alerts, {
      service: service.name,
      status: send,
      url: service.href,
      since: new Date(since).toISOString(),
      durationSeconds: send === "up" ? Math.round((now - since) / 1000) : undefined,
      error: r.error,
      httpStatus: r.error ? undefined : r.status,
    });
    if (errors.length) console.warn(`[dashboard] alert for ${service.name} failed: ${errors.join("; ")}`);
    // Often the outage itself (the internet is down) is why nothing got out.
    if (send === "down" && errors.length >= configuredChannels(settings.alerts).length) state.outages.set(id, undelivered(next));
  };

  const dueIn = (t: Target) => (state.started.get(t.id) ?? 0) + checkEvery(t.check, settings) - started;
  const due = targets.filter((t) => !state.running.has(t.id) && dueIn(t) <= EARLY);
  for (const t of due) {
    state.started.set(t.id, started);
    state.running.add(t.id);
  }
  const done = Promise.all(
    due.map((t) =>
      state
        .slot(() => run(t))
        .catch((e) => console.error(`[dashboard] checking ${t.service.name} failed:`, e))
        .finally(() => state.running.delete(t.id)),
    ),
  ).then(() => {
    if (due.length) gauge("dashboard_monitor_pass_duration_ms", {}, Date.now() - started);
  });

  gauge("dashboard_monitor_last_pass_timestamp_seconds", {}, Math.round(Date.now() / 1000));
  dropLabel("service", new Set(ids.flat()));
  // No later than the general interval, so a changed config is picked up.
  const next = Math.min(settings.pingInterval * 1000, ...targets.map(dueIn)) - (Date.now() - started);
  return { next: Math.max(1000, next), done };
}

/** Ping every service on the configured interval, store results, track incidents and fire alerts. Idempotent. */
export function startMonitor() {
  if (g.__dashboardMonitor) return;
  const state = newState();
  g.__dashboardMonitor = state;
  // Outages that were open when the server stopped stay open until the service is seen up again.
  try {
    // Held back if planned, or if the service is still muted (a muted outage is not planned).
    const mutes = listMutes();
    for (const i of openIncidents()) state.outages.set(i.service_id, { failures: 1, down: true, since: i.start, suppressed: !!i.planned || !!mutedNow(mutes, i.service_id) });
  } catch (e) {
    console.warn("[dashboard] could not load open incidents:", e);
  }
  const loop = async () => {
    let delay = 30_000;
    try {
      delay = (await pass(state)).next;
    } catch (e) {
      console.error("[dashboard] monitor tick failed:", e);
    }
    state.timer = setTimeout(loop, delay);
    state.timer.unref?.();
  };
  // Let the server finish booting first.
  state.timer = setTimeout(loop, 3000);
  state.timer.unref?.();
}
