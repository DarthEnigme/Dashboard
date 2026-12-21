import { getConfig } from "./config";
import { serviceIds } from "./config/slug";
import { closeIncident, getAppMeta, insertPing, openIncident, openIncidents, pingsBetween, pruneHistory, setAppMeta, unrolledHours, upsertHour } from "./db";
import { checkSpec, type CertInfo, type PingResult } from "./checks";
import { runCheck } from "./checks/run";
import { alertDecision, configuredChannels, evaluate, hasAlertChannel, notify, sendAlert, undelivered, type AlertState } from "./alerts";
import { listMaintenance, listMutes, mutedNow, quietNow, type Maintenance, type Mutes } from "./maintenance";
import type { Service, Settings } from "./config/schema";
import { fetchWidget } from "./widgets";
import { describeRule, evaluateThreshold, numericValue, widgetExtras, type BreachState } from "./thresholds";
import { insertMetrics, pruneMetrics, rollupMetrics } from "./metrics";
import { RAW_RETENTION, rollupHour } from "./history";
import { count, dropLabel, gauge } from "./stats";
import { localDay } from "@/lib/day";

const CONCURRENCY = 8;
const HOUR = 3_600_000;

interface MonitorState {
  timer?: NodeJS.Timeout;
  /** Outage state per service id (also drives incidents). */
  outages: Map<string, AlertState>;
  lastMaintenance: number;
  /** Extra jobs run hourly (e.g. finance sync), registered by other modules. */
  hourly: (() => Promise<void>)[];
  /** Jobs with their own interval (read each pass, so a settings change applies at once). */
  periodic: { every: () => number; last: number; job: () => Promise<void> }[];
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

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}

/** Roll every finished hour of raw pings into pings_hourly. */
export function rollup(now = Date.now()) {
  const currentHour = Math.floor(now / HOUR) * HOUR;
  for (const { service_id, hour } of unrolledHours(currentHour)) {
    upsertHour({ service_id, hour, ...rollupHour(pingsBetween(service_id, hour, hour + HOUR)) });
  }
}

/**
 * Forget services that are gone from the config (deleted, renamed, or no longer checked): their
 * open outage is closed, since nothing would ever see them come back.
 */
export function dropStale(state: Pick<MonitorState, "outages" | "certs" | "breaches">, checked: Set<string>, all: Set<string>, now = Date.now()) {
  for (const [id, outage] of state.outages) {
    if (checked.has(id)) continue;
    if (outage.down) closeIncident(id, now);
    state.outages.delete(id);
  }
  for (const id of state.certs.keys()) if (!checked.has(id)) state.certs.delete(id);
  for (const key of state.breaches.keys()) if (!all.has(key.slice(0, key.indexOf("|")))) state.breaches.delete(key);
}

async function tick(state: MonitorState): Promise<number> {
  const started = Date.now();
  const cfg = await getConfig();
  const { settings } = cfg;
  const ids = serviceIds(cfg.services);
  const targets = cfg.services.flatMap((grp, gi) =>
    grp.services
      .map((s, si) => ({ id: ids[gi][si], service: s, check: checkSpec(s) }))
      .filter((t): t is typeof t & { check: NonNullable<typeof t.check> } => !!t.check),
  );
  const alertsOn = hasAlertChannel(settings.alerts);
  // With a broken file or an unreachable Docker host, services are missing, not gone: their outages stay open.
  if (!cfg.errors.length) dropStale(state, new Set(targets.map((t) => t.id)), new Set(ids.flat()));
  const mutes = listMutes();
  const oneoffs = listMaintenance();

  // Alongside the checks, so a slow widget doesn't hold them up.
  let metrics: Promise<void> | undefined;
  if (Date.now() - state.lastMetrics >= settings.metricsInterval * 1000 - 1000) {
    state.lastMetrics = Date.now();
    const widgets = cfg.services.flatMap((grp, gi) => grp.services.map((s, si) => ({ id: ids[gi][si], service: s }))).filter((t) => t.service.widget);
    metrics = recordMetrics(state, widgets, settings, mutes, oneoffs).catch((e) => console.error("[dashboard] recording metrics failed:", e));
  }

  await mapLimit(targets, CONCURRENCY, async ({ id, service, check }) => {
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
    const { state: evaluated, event } = evaluate(prev, r.up, settings.alerts.threshold, now);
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
  });
  await metrics;

  if (Date.now() - state.lastMaintenance > HOUR) {
    state.lastMaintenance = Date.now();
    const keep = Date.now() - settings.history.retentionDays * 24 * HOUR;
    // Each step on its own: one failing must not skip the others, nor the hourly jobs after them.
    for (const [what, step] of [
      ["history", () => (rollup(), pruneHistory(Date.now() - RAW_RETENTION, keep))],
      ["metrics", () => (rollupMetrics(), pruneMetrics(Date.now() - RAW_RETENTION, keep))],
    ] as const) {
      try {
        step();
      } catch (e) {
        console.error(`[dashboard] ${what} maintenance failed:`, e);
      }
    }
    // The jobs don't depend on each other: a slow sync shouldn't hold back the rest.
    await Promise.all(state.hourly.map((job) => job().catch((e) => console.error("[dashboard] hourly job failed:", e))));
  }
  for (const p of state.periodic ?? []) {
    if (Date.now() - p.last < p.every()) continue;
    p.last = Date.now();
    await p.job().catch((e) => console.error("[dashboard] periodic job failed:", e));
  }
  gauge("dashboard_monitor_pass_duration_ms", {}, Date.now() - started);
  gauge("dashboard_monitor_last_pass_timestamp_seconds", {}, Math.round(Date.now() / 1000));
  dropLabel("service", new Set(ids.flat()));
  // Checks start every pingInterval, however long this pass took.
  return Math.max(1000, settings.pingInterval * 1000 - (Date.now() - started));
}

/** Register a job for the monitor's hourly maintenance pass. */
export function onHourly(job: () => Promise<void>) {
  startMonitor();
  g.__dashboardMonitor!.hourly.push(job);
}

/** Register a job run every `every()` milliseconds (checked on each monitor pass, so no finer than the ping interval). */
export function onEvery(every: () => number, job: () => Promise<void>) {
  startMonitor();
  // A monitor started by older code (dev reloads) has no list yet.
  (g.__dashboardMonitor!.periodic ??= []).push({ every, last: 0, job });
}

/** Ping every service on the configured interval, store results, track incidents and fire alerts. Idempotent. */
export function startMonitor() {
  if (g.__dashboardMonitor) return;
  const state: MonitorState = { outages: new Map(), lastMaintenance: 0, hourly: [], periodic: [], certs: new Map(), lastMetrics: 0, breaches: new Map() };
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
      delay = await tick(state);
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
