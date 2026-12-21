import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { backupJob, listBackups } from "@/lib/backup";
import { CONFIG_DIR, invalidate } from "@/lib/config/load";
import { DATA_DIR, getAppMeta, setAppMeta } from "@/lib/db";
import { hourly, periodic, runDueJobs } from "@/lib/jobs";

const HOUR = 3_600_000;

describe("background jobs", () => {
  it("run once in every hour of the clock, for a year of drifting ticks", async () => {
    const hours: number[] = [];
    let now = Date.UTC(2026, 0, 1);
    const jobs = [hourly(async () => void hours.push(Math.floor(now / HOUR)))];
    const end = now + 365 * 24 * HOUR;
    for (; now < end; now += 5 * 60_000 + 1234) await runDueJobs(now, jobs);
    expect(hours).toHaveLength(365 * 24);
    expect(new Set(hours).size).toBe(hours.length);
  });

  it("never overlap themselves, wait for each other, or stop when one fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let finish = () => {};
    const slow = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const quick = vi.fn(async () => {});
    const broken = vi.fn(() => {
      throw new Error("no");
    });
    const jobs = [periodic(() => 1000, slow), periodic(() => 1000, broken), periodic(() => 1000, quick)];
    const first = runDueJobs(1000, jobs);
    await vi.waitFor(() => expect(quick).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(jobs[2].running).toBeUndefined());
    const second = runDueJobs(2000, jobs);
    await second;
    expect(quick).toHaveBeenCalledTimes(2);
    expect(broken).toHaveBeenCalledTimes(2);
    expect(slow).toHaveBeenCalledTimes(1);
    finish();
    await first;
    void runDueJobs(3000, jobs);
    await vi.waitFor(() => expect(slow).toHaveBeenCalledTimes(2));
    finish();
    error.mockRestore();
  });
});

describe("nightly backup", () => {
  const settings = (text: string) => {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(path.join(CONFIG_DIR, "settings.yaml"), text);
    invalidate();
  };
  const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0);
  const dir = path.join(DATA_DIR, "backups");

  it("is made up for when Dashboard was off at the hour", async () => {
    settings("title: x\n");
    setAppMeta("backup.day", "2026-10-08");
    await backupJob(at(9, 2));
    expect(listBackups(dir)).toHaveLength(0);
    await backupJob(at(9, 14));
    await backupJob(at(9, 15));
    expect(listBackups(dir)).toHaveLength(1);
  });

  it("waits for the first night on a new install", async () => {
    fs.rmSync(dir, { recursive: true, force: true });
    setAppMeta("backup.day", undefined);
    await backupJob(at(9, 14));
    expect(listBackups(dir)).toHaveLength(0);
    await backupJob(at(10, 9));
    expect(listBackups(dir)).toHaveLength(1);
  });

  it("is tried again the next hour after a failure", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const blocked = path.join(DATA_DIR, "not-a-folder");
    fs.writeFileSync(blocked, "");
    setAppMeta("backup.day", "2026-10-08");
    settings(`title: x\nbackup:\n  dir: ${JSON.stringify(blocked)}\n`);
    await backupJob(at(9, 3));
    expect(getAppMeta("backup.last")).toMatchObject({ ok: false });
    settings("title: x\n");
    await backupJob(at(9, 4));
    expect(getAppMeta("backup.last")).toMatchObject({ ok: true });
    error.mockRestore();
  });
});
