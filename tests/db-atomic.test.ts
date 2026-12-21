import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deleteCategory } from "@/lib/finance/store";
import { MIGRATIONS } from "@/lib/migrations";

describe("deleting a category", () => {
  it("lands whole or not at all", () => {
    db().exec(`
      INSERT INTO fin_categories (name) VALUES ('Atomic');
      INSERT INTO fin_transactions (date, amount_cents, currency, category, created_at) VALUES ('2026-10-01', -100, 'EUR', 'Atomic', 1);
      CREATE TRIGGER no_delete BEFORE DELETE ON fin_categories BEGIN SELECT RAISE(ABORT, 'disk full'); END;
    `);
    const category = () => (db().prepare("SELECT category FROM fin_transactions WHERE date = '2026-10-01'").get() as { category: string | null }).category;
    expect(() => deleteCategory("Atomic")).toThrow("disk full");
    expect(category()).toBe("Atomic");
    db().exec("DROP TRIGGER no_delete");
    deleteCategory("Atomic");
    expect(category()).toBeNull();
  });
});

describe("schema step 10, on a database from 0.9.5", () => {
  const upgraded = (before: string) => {
    const d = new DatabaseSync(":memory:");
    for (const step of MIGRATIONS.slice(0, 9)) step(d);
    d.exec(`INSERT INTO pings (service_id, ts, up) VALUES ('a', 1, 1); ${before}`);
    MIGRATIONS[9](d);
    return d;
  };

  it("keeps the recorded numbers of an install that has them", () => {
    const d = upgraded(`
      CREATE TABLE metrics (service_id TEXT NOT NULL, key TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL);
      CREATE INDEX metrics_by_key ON metrics (service_id, key, ts);
      INSERT INTO metrics VALUES ('a', 'CPU', 1, 42);`);
    expect(d.prepare("SELECT value FROM metrics").all()).toEqual([{ value: 42 }]);
    expect(d.prepare("SELECT COUNT(*) AS n FROM pings").get()).toEqual({ n: 1 });
  });

  it("makes their tables otherwise, and finds old checks by time", () => {
    const d = upgraded("");
    expect(d.prepare("SELECT COUNT(*) AS n FROM metrics_hourly").get()).toEqual({ n: 0 });
    expect(JSON.stringify(d.prepare("EXPLAIN QUERY PLAN DELETE FROM pings WHERE ts < 5").all())).toContain("pings_ts");
  });
});
