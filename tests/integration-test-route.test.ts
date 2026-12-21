import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { filePath, invalidate } from "@/lib/config/load";
import { MASK } from "@/lib/config/schema";
import { runOnce } from "@/lib/integrationTest";
import { getIntegration } from "@/integrations";

// Who may edit is decided by the session; here a switch. Everything else is the real route.
let editor = true;
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), viewer: async () => (editor ? { user: { id: 1, username: "root", role: "admin" }, role: "admin", groups: [], permissions: [] } : { role: "anon", groups: [], permissions: [] }) }));
const { POST } = await import("@/app/api/integrations/test/route");

// A Portainer that wants the key "real-key", and a page that isn't its API.
let server: http.Server;
let base = "";
/** Requests to /slow/ the client gave up on (their connection closed with no answer sent). */
let slowAbandoned = 0;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url?.startsWith("/api/endpoints/1/docker/containers/json")) {
      if (req.headers["x-api-key"] !== "real-key") return res.writeHead(401).end();
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify([{ State: "running" }, { State: "exited" }]));
    }
    if (req.url?.startsWith("/html/")) return res.writeHead(200, { "Content-Type": "text/html" }).end("<html>");
    if (req.url?.startsWith("/slow/")) return void res.on("close", () => slowAbandoned++); // never answers
    res.writeHead(500).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fs.mkdirSync(filePath("services").replace(/[^/\\]+$/, ""), { recursive: true });
  fs.writeFileSync(
    filePath("services"),
    `- name: Infra\n  services:\n    - name: Portainer\n      widget: { type: portainer, url: "${base}", key: real-key }\n    - name: Other\n      widget: { type: pihole, url: "${base}", key: pihole-key }\n`,
  );
  invalidate();
});
afterAll(() => server.close());

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://localhost/api/integrations/test", { method: "POST", headers: { host: "localhost", ...headers }, body: JSON.stringify(body) }));
const portainer = (more: Record<string, unknown> = {}) => ({ type: "portainer", url: base, key: "real-key", ...more });

describe("POST /api/integrations/test", () => {
  it("is for editors only, from the dashboard's own origin", async () => {
    editor = false;
    expect((await post({ widget: portainer() })).status).toBe(401);
    editor = true;
    expect((await post({ widget: portainer() }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post({ widget: portainer() }, { origin: "http://localhost" })).status).toBe(200);
  });

  it("runs the integration and returns what the tile would show", async () => {
    const res = await post({ widget: portainer(), name: "Portainer" });
    expect(await res.json()).toEqual({
      ok: true,
      result: { fields: [expect.objectContaining({ label: "Running", value: 1 }), expect.objectContaining({ label: "Stopped", value: 1 }), expect.objectContaining({ label: "Total", value: 2 })] },
    });
  });

  it("answers field by field when the settings don't fit the schema", async () => {
    const res = await post({ widget: { type: "portainer", url: "not a url" } });
    expect(res.status).toBe(422);
    expect((await res.json()).errors).toEqual({ url: "Not a full URL (e.g. http://host:8080)", key: "Required" });
    expect((await post({ widget: { type: "nope" } })).status).toBe(422);
    expect((await post({})).status).toBe(422);
  });

  it("only validates when asked to", async () => {
    const res = await post({ widget: portainer({ key: "wrong" }), validateOnly: true });
    expect(await res.json()).toEqual({ ok: true });
  });

  it("names the kind of failure: wrong key, not the API, unreachable", async () => {
    expect(await (await post({ widget: portainer({ key: "wrong" }) })).json()).toMatchObject({ ok: false, kind: "auth" });
    expect(await (await post({ widget: portainer({ url: `${base}/html` }) })).json()).toMatchObject({ ok: false, kind: "format" });
    // A port that was just free (port 1 is one fetch refuses outright).
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise((r) => closed.close(r));
    expect(await (await post({ widget: portainer({ url: `http://127.0.0.1:${port}` }) })).json()).toMatchObject({ ok: false, kind: "unreachable" });
  });

  it("gives up after its timeout", async () => {
    const pt = getIntegration("portainer")!;
    const outcome = await runOnce(pt, pt.schema.parse(portainer({ url: `${base}/slow` })), "", 200);
    expect(outcome).toMatchObject({ ok: false, kind: "timeout" });
  });

  it("cancels the request it gave up on, instead of leaving it open until the HTTP timeout", async () => {
    const pt = getIntegration("portainer")!;
    const before = slowAbandoned;
    await runOnce(pt, pt.schema.parse(portainer({ url: `${base}/slow` })), "", 200);
    // The client's own timeout is 8 s: closed within 2 s means the test's abort reached the request.
    await vi.waitFor(() => expect(slowAbandoned).toBeGreaterThan(before), { timeout: 2000 });
  });

  it("takes masked secrets from the saved service, never from another", async () => {
    const masked = portainer({ key: MASK });
    expect(await (await post({ widget: masked, saved: { group: "Infra", name: "Portainer" } })).json()).toMatchObject({ ok: true });
    // No saved service, another service, or another type: the mask can't be resolved.
    for (const saved of [undefined, { group: "Infra", name: "Other" }, { group: "Nope", name: "Portainer" }]) {
      const res = await post({ widget: masked, saved });
      expect(res.status).toBe(422);
      expect((await res.json()).errors).toEqual({ key: "Re-enter it: there is no saved value to use" });
    }
  });

  it("never sends a secret back", async () => {
    const text = await (await post({ widget: portainer({ key: MASK }), saved: { group: "Infra", name: "Portainer" } })).text();
    expect(text).not.toContain("real-key");
  });
});
