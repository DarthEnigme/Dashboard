import type { DatabaseSync } from "node:sqlite";

/**
 * Schema step 10: the recorded widget numbers' tables, until now made on first use (so they may
 * exist already), and checks by time, for the queries over every service at once.
 */
export function metricsAndPingsByTime(d: DatabaseSync) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS metrics (service_id TEXT NOT NULL, key TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL);
    CREATE INDEX IF NOT EXISTS metrics_by_key ON metrics (service_id, key, ts);
    CREATE TABLE IF NOT EXISTS metrics_hourly (
      service_id TEXT NOT NULL, key TEXT NOT NULL, hour INTEGER NOT NULL,
      avg REAL NOT NULL, min REAL NOT NULL, max REAL NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (service_id, key, hour)
    );
    CREATE INDEX IF NOT EXISTS pings_ts ON pings (ts);
  `);
}
