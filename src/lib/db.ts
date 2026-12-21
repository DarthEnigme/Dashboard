import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { DATA_DIR } from "./data-dir";
import { MIGRATIONS } from "./migrations";
import { finishRestore, restoreSnapshot, snapshotDb, SNAPSHOT_DIR } from "./snapshots";
import { LEGACY_PENDING, readJournal, writeJournal, type Journal } from "./update/journal";

export { DATA_DIR };

// One handle per process: route handlers and the monitor may load this module separately.
const g = globalThis as typeof globalThis & { __dashboardDb?: DatabaseSync; __dashboardDbSchema?: number };

export function db(): DatabaseSync {
  // Code with newer schema steps than the open handle (a dev server reloading changed code keeps its
  // handle): open again, so the new steps run, after their snapshot, like at a start.
  if (g.__dashboardDb && g.__dashboardDbSchema !== SCHEMA_VERSION) {
    g.__dashboardDb.close();
    g.__dashboardDb = undefined;
  }
  if (!g.__dashboardDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const file = path.join(DATA_DIR, "page.db");
    finishRestore(file);
    let d = open(file);
    if (schemaVersion(d) > SCHEMA_VERSION) d = restoreAfterRollback(d, file);
    migrate(d);
    d.exec("PRAGMA foreign_keys = ON;");
    // Compile each SQL text once: most statements run on every check or every request.
    // (After the schema is in place: a statement compiled earlier would not see new columns.)
    const compile = d.prepare.bind(d);
    const statements = new Map<string, StatementSync>();
    d.prepare = (sql: string) => {
      let s = statements.get(sql);
      if (!s) {
        // Texts built from variable parts (column lists) are few; a runaway would still be bounded.
        if (statements.size >= 500) statements.clear();
        s = compile(sql);
        statements.set(sql, s);
      }
      return s;
    };
    g.__dashboardDb = d;
    g.__dashboardDbSchema = SCHEMA_VERSION;
  }
  return g.__dashboardDb;
}

function open(file: string): DatabaseSync {
  const d = new DatabaseSync(file);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  return d;
}

const schemaVersion = (d: DatabaseSync) => (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;

// --- schema migrations ---

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Run the pending schema steps, after a snapshot when the database already holds data. */
function migrate(d: DatabaseSync) {
  const from = schemaVersion(d);
  if (from >= SCHEMA_VERSION) return;
  const used = d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' LIMIT 1").get();
  if (used) snapshotDb(`pre-migrate-v${from}-v${SCHEMA_VERSION}`, d);
  for (let v = from; v < SCHEMA_VERSION; v++) {
    d.exec("BEGIN IMMEDIATE");
    try {
      // Another process may have migrated while this one waited for the lock.
      if (schemaVersion(d) <= v) {
        MIGRATIONS[v](d);
        d.exec(`PRAGMA user_version = ${v + 1}`);
      }
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw new Error(`Database migration to schema ${v + 1} failed (the database is unchanged by this step): ${(e as Error).message}`);
    }
  }
}

/**
 * The database is newer than this code: a newer Dashboard migrated it. When that happened during an
 * update that was then rolled back, put back the snapshot taken before the handover (the newer file is
 * kept next to it). Otherwise refuse to start rather than run against a schema this code doesn't know.
 */
function restoreAfterRollback(d: DatabaseSync, file: string): DatabaseSync {
  const v = schemaVersion(d);
  const journal = readJournal();
  let snapshot = journal?.snapshot;
  if (!snapshot) {
    try {
      // An update 0.6.0 started kept its record in app_meta.
      const row = d.prepare("SELECT value FROM app_meta WHERE key = ?").get(LEGACY_PENDING) as { value: string } | undefined;
      snapshot = row ? (JSON.parse(row.value) as Journal).snapshot : undefined;
    } catch {
      // no app_meta table or no readable record: nothing to restore
    }
  }
  // Fold the WAL into the file, so the copy kept aside is whole on its own.
  d.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  d.close();
  if (!snapshot || !fs.existsSync(snapshot)) {
    throw new Error(
      `${file} has schema version ${v}, but this Dashboard only knows up to ${SCHEMA_VERSION}: a newer Dashboard upgraded it. ` +
        `Run that version again, or restore a copy from ${SNAPSHOT_DIR} (stop Dashboard, copy it over page.db, delete page.db-wal and page.db-shm).`,
    );
  }
  const kept = `${file}.schema-v${v}-${Date.now()}`;
  restoreSnapshot(snapshot, file, kept);
  console.warn(`[dashboard] update rolled back: restored the database from ${snapshot} (the upgraded one is kept as ${kept})`);
  const restored = open(file);
  if (schemaVersion(restored) > SCHEMA_VERSION) {
    restored.close();
    throw new Error(`The snapshot ${snapshot} is also newer than this Dashboard (schema ${SCHEMA_VERSION}).`);
  }
  // For reconcilePendingUpdate: whatever was saved in the newer version is only in the kept file now.
  if (journal) writeJournal({ ...journal, restored: { snapshot, kept, at: new Date().toISOString() } });
  return restored;
}

/** Small app-wide key/value store (update status, one-off flags). Values are JSON. */
export function getAppMeta<T>(key: string): T | undefined {
  const row = db().prepare("SELECT value FROM app_meta WHERE key = ?").get(key) as { value: string } | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return undefined;
  }
}

let txDepth = 0;

/** Run `fn` in one write transaction: all of its changes land, or none do. Called inside one, it joins it. */
export function transaction<T>(fn: () => T): T {
  if (txDepth > 0) return fn();
  db().exec("BEGIN IMMEDIATE");
  txDepth++;
  try {
    const out = fn();
    db().exec("COMMIT");
    return out;
  } catch (e) {
    db().exec("ROLLBACK");
    throw e;
  } finally {
    txDepth--;
  }
}

export function setAppMeta(key: string, value: unknown) {
  if (value === undefined) db().prepare("DELETE FROM app_meta WHERE key = ?").run(key);
  else db().prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)").run(key, JSON.stringify(value));
}
