import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, type HttpClient } from "@/integrations/client";
import { HttpError } from "@/lib/http";

// A service that echoes what it got, and a login that hands out numbered sessions.
let server: http.Server;
let base = "";
let logins = 0;
let valid = new Set<string>();

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const send = (status: number, body: unknown) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (url.pathname === "/echo") return send(200, { headers: req.headers, query: Object.fromEntries(url.searchParams) });
    if (url.pathname === "/login") {
      const sid = `s${++logins}`;
      valid.add(sid);
      return send(200, { sid });
    }
    if (url.pathname === "/prefix/data") return send(valid.has(String(req.headers["x-sid"])) ? 200 : 401, { ok: true });
    if (url.pathname === "/html") return res.writeHead(200, { "Content-Type": "text/html" }).end("<html>");
    send(404, {});
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(() => server.close());

const echo = async (auth: Parameters<typeof connect>[1]) => (await connect({ url: base }, auth).json<{ headers: Record<string, string> }>("/echo")).headers;

describe("integration HTTP client", () => {
  it("sends each kind of credentials, and none when the secret is empty", async () => {
    expect((await echo({ auth: { kind: "header", name: "X-Api-Key", value: "k1" } }))["x-api-key"]).toBe("k1");
    expect((await echo({ auth: { kind: "bearer", token: "t1" } })).authorization).toBe("Bearer t1");
    expect((await echo({ auth: { kind: "bearer", token: "t1", scheme: "Token" } })).authorization).toBe("Token t1");
    expect((await echo({ auth: { kind: "basic", username: "u", password: "p" } })).authorization).toBe(`Basic ${Buffer.from("u:p").toString("base64")}`);
    const none = await echo({ auth: { kind: "basic", username: undefined }, headers: { "X-Extra": "1" } });
    expect(none.authorization).toBeUndefined();
    expect(none["x-extra"]).toBe("1");
    expect((await echo({ auth: { kind: "header", name: "X-Api-Key", value: "" } }))["x-api-key"]).toBeUndefined();
  });

  it("joins paths to the URL without double slashes and sends JSON and form bodies", async () => {
    const c = connect({ url: base });
    expect(c.url("/echo")).toBe(`${base}echo`);
    expect(c.url("https://elsewhere.example/x")).toBe("https://elsewhere.example/x");
    const json = await c.json<{ headers: Record<string, string> }>("/echo", { method: "POST", json: { a: 1 } });
    expect(json.headers["content-type"]).toBe("application/json");
    const form = await c.json<{ headers: Record<string, string> }>("/echo", { method: "POST", form: { a: "1" } });
    expect(form.headers["content-type"]).toBe("application/x-www-form-urlencoded");
  });

  it("logs in once, reuses the session, and logs in again once when it ends", async () => {
    const session = {
      key: `k-${Math.random()}`,
      login: async (c: ReturnType<typeof connect>) => ({ headers: { "X-Sid": (await c.json<{ sid: string }>("/login")).sid }, basePath: "/prefix" }),
    };
    const c = connect({ url: base }, { session });
    const before = logins;
    await Promise.all([c.json("/data"), c.json("/data")]);
    expect(logins - before).toBe(1); // concurrent requests share one login
    valid = new Set(); // the service forgot its sessions
    expect(await Promise.all([c.json("/data"), c.json("/data")])).toEqual([{ ok: true }, { ok: true }]);
    expect(logins - before).toBe(2); // both refused requests share one new login
    // A new client for the same URL and key shares the session.
    expect(await connect({ url: base }, { session }).json("/data")).toEqual({ ok: true });
    expect(logins - before).toBe(2);
  });

  it("logs in again when the session's time is up, and puts its query on the URL", async () => {
    let n = 0;
    const c = connect({ url: base }, { session: { key: `q-${Math.random()}`, login: async () => ({ query: { _sid: `q${++n}` }, expiresAt: Date.now() + 30 }) } });
    expect((await c.json<{ query: Record<string, string> }>("/echo")).query._sid).toBe("q1");
    expect((await c.json<{ query: Record<string, string> }>("/echo")).query._sid).toBe("q1");
    await new Promise((r) => setTimeout(r, 40));
    expect((await c.json<{ query: Record<string, string> }>("/echo")).query._sid).toBe("q2");
  });

  it("doesn't let one caller's abort fail a login others share", async () => {
    const key = `shared-${Math.random()}`;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const login = async (c: HttpClient) => {
      await gate;
      return { headers: { "X-Sid": (await c.json<{ sid: string }>("/login")).sid }, basePath: "/prefix" };
    };
    const abort = new AbortController();
    const tester = connect({ url: base }, { signal: abort.signal, session: { key, login } });
    const tile = connect({ url: base }, { session: { key, login } });
    const testRun = tester.json("/data").catch(() => "aborted");
    const tileRun = tile.json("/data");
    abort.abort(); // the connection test gives up while the shared login is under way
    release();
    await expect(tileRun).resolves.toEqual({ ok: true });
    expect(await testRun).toBe("aborted");
  });

  it("gives up after one renewal, with an error that names the problem", async () => {
    const c = connect({ url: base }, { session: { key: `bad-${Math.random()}`, login: async () => ({ headers: { "X-Sid": "nope" }, basePath: "/prefix" }) } });
    await expect(c.json("/data")).rejects.toBeInstanceOf(HttpError);
    await expect(c.json("/data")).rejects.toMatchObject({ kind: "auth", status: 401, message: expect.stringMatching(/rejected the credentials \(HTTP 401\)/) });
  });

  it("explains unreachable hosts and answers that aren't JSON", async () => {
    await expect(connect({ url: base }).json("/html")).rejects.toMatchObject({ kind: "format" });
    await expect(connect({ url: base }).json("/missing")).rejects.toThrow(/HTTP 404 from 127\.0\.0\.1/);
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise((r) => closed.close(r));
    await expect(connect({ url: `http://127.0.0.1:${port}` }).json("/")).rejects.toMatchObject({ kind: "unreachable" });
  });
});
