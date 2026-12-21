import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkList, checkSchema, freshFor, type CheckSpec, type PingResult } from "@/lib/checks";
import { CONFIG_DIR, invalidate } from "@/lib/config/load";
import { openIncidents } from "@/lib/history/store";
import { newState, pass } from "@/lib/monitor";

let answer: (c: CheckSpec) => Promise<PingResult> = async () => ({ up: true });
const real = await vi.importActual<typeof import("@/lib/checks/run")>("@/lib/checks/run");
vi.mock("@/lib/checks/run", () => ({ runCheck: (c: CheckSpec) => answer(c) }));

const services = (yaml: string) => {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(path.join(CONFIG_DIR, "settings.yaml"), "title: x\npingInterval: 30\nalerts: { threshold: 2 }\n");
  fs.writeFileSync(path.join(CONFIG_DIR, "services.yaml"), `- name: S\n  services:\n${yaml}`);
  invalidate();
};

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 9, 1) }));
afterAll(() => void vi.useRealTimers());

describe("a check's own interval, timeout and threshold", () => {
  it("are taken by every type, within limits, and offered in its form", () => {
    for (const c of checkList) {
      const base = { type: c.type, host: "nas", port: 22 };
      expect(checkSchema.parse({ ...base, interval: 10, timeout: 10, threshold: 4 })).toMatchObject({ interval: 10, timeout: 10, threshold: 4 });
      for (const bad of [{ interval: 1 }, { timeout: 0 }, { timeout: 61 }, { threshold: 0 }]) expect(checkSchema.safeParse({ ...base, ...bad }).success, `${c.type} ${JSON.stringify(bad)}`).toBe(false);
      expect(c.fields.map((f) => f.key)).toEqual(expect.arrayContaining(["interval", "timeout", "threshold"]));
    }
  });

  it("keep a rarely checked service's last result standing until the next", () => {
    const tcp = { type: "tcp" as const, host: "nas", port: 22 };
    expect(freshFor(tcp, { pingInterval: 30 })).toBe(60_000);
    expect(freshFor({ ...tcp, interval: 600, timeout: 10 }, { pingInterval: 30 })).toBe(1_210_000);
  });

  it("decide when each service is checked", async () => {
    services(`    - { name: Fast, ping: { type: tcp, host: fast, port: 1, interval: 10 } }
    - { name: Usual, ping: { type: tcp, host: usual, port: 1 } }
    - { name: Slow, ping: { type: tcp, host: slow, port: 1, interval: 60 } }
`);
    const seen: string[] = [];
    answer = async (c) => (seen.push((c as { host: string }).host), { up: true });
    const state = newState();
    const end = Date.now() + 120_000;
    while (Date.now() < end) {
      const { next, done } = await pass(state);
      await done;
      vi.setSystemTime(Date.now() + next);
    }
    const times = (h: string) => seen.filter((s) => s === h).length;
    expect([times("fast"), times("usual"), times("slow")]).toEqual([12, 4, 2]);
  });

  it("don't let a service that hangs hold up the others, nor be checked twice at once", async () => {
    services(`    - { name: Hangs, ping: { type: tcp, host: hangs, port: 1, interval: 5, timeout: 60 } }
    - { name: Fine, ping: { type: tcp, host: fine, port: 1, interval: 5 } }
`);
    const seen: string[] = [];
    let finish = () => {};
    answer = (c) => {
      seen.push((c as { host: string }).host);
      return (c as { host: string }).host === "hangs" ? new Promise((r) => (finish = () => r({ up: false }))) : Promise.resolve({ up: true });
    };
    const state = newState();
    for (let i = 0; i < 3; i++) {
      await pass(state);
      await vi.waitFor(() => expect([...state.running]).toEqual(["s.hangs"]));
      vi.setSystemTime(Date.now() + 5000);
    }
    expect(seen.filter((s) => s === "fine")).toHaveLength(3);
    expect(seen.filter((s) => s === "hangs")).toHaveLength(1);
    finish();
    await vi.waitFor(() => expect(state.running.size).toBe(0));
    await pass(state);
    expect(seen.filter((s) => s === "hangs")).toHaveLength(2);
    finish();
  });

  it("set how many failures make an outage", async () => {
    services(`    - { name: Patient, ping: { type: tcp, host: a, port: 1, threshold: 4 } }
    - { name: Usual, ping: { type: tcp, host: b, port: 1 } }
`);
    answer = async () => ({ up: false, error: "no" });
    const state = newState();
    const open: string[][] = [];
    for (let i = 0; i < 4; i++) {
      await (await pass(state)).done;
      open.push(openIncidents().map((x) => x.service_id).filter((id) => /patient|usual/.test(id)).sort());
      vi.setSystemTime(Date.now() + 30_000);
    }
    expect(open).toEqual([[], ["s.usual"], ["s.usual"], ["s.patient", "s.usual"]]);
  });

  it("end the wait for an answer", async () => {
    vi.useRealTimers();
    const silent = http.createServer(() => {}).listen(0, "127.0.0.1");
    await new Promise((r) => silent.once("listening", r));
    const { port } = silent.address() as net.AddressInfo;
    const start = Date.now();
    const r = await real.runCheck({ type: "http", url: `http://127.0.0.1:${port}/`, insecure: true, timeout: 1 });
    expect(r.up).toBe(false);
    expect(Date.now() - start).toBeLessThan(3000);
    silent.closeAllConnections();
    silent.close();
  });
});
