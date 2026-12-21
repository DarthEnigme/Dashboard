import { loadConfig } from "./config/load";
import { pingsBetween, pruneHistory, unrolledHours, upsertHour } from "./history/store";
import { RAW_RETENTION, rollupHour } from "./history";
import { pruneMetrics, rollupMetrics } from "./metrics";

const HOUR = 3_600_000;

/** Roll every finished hour of raw pings into pings_hourly. */
export function rollup(now = Date.now()) {
  const currentHour = Math.floor(now / HOUR) * HOUR;
  for (const { service_id, hour } of unrolledHours(currentHour)) {
    upsertHour({ service_id, hour, ...rollupHour(pingsBetween(service_id, hour, hour + HOUR)) });
  }
}

const keepFrom = (now: number) => now - loadConfig().settings.history.retentionDays * 24 * HOUR;

/** Hourly: roll up finished hours of checks, then drop what is past its retention. */
export async function historyJob(now = Date.now()) {
  rollup(now);
  pruneHistory(now - RAW_RETENTION, keepFrom(now));
}

/** Hourly: the same for recorded widget numbers. */
export async function metricsJob(now = Date.now()) {
  rollupMetrics(now);
  pruneMetrics(now - RAW_RETENTION, keepFrom(now));
}
