import fs from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/config/schema";
import type { Viewer } from "@/lib/auth";

// Every API route that changes something refuses signed-out callers and other sites' pages. The
// test finds the routes itself, so a new one made without a guard (lib/auth/route.ts) fails here.

const ANON: Viewer = { role: "anon", groups: [], permissions: [] };
const account = (role: "admin" | "user", permissions: Viewer["permissions"]): Viewer => ({
  user: { id: 1, username: "sam", role, disabled: false } as Viewer["user"],
  role,
  groups: [],
  permissions,
});
let who = ANON;
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), viewer: async () => who }));
const { route } = await import("@/lib/auth/route");

/** Open to signed-out callers by design; each checks its caller in its own way. */
const OWN_CHECKS = ["auth", "auth/2fa", "auth/reset", "auth/setup", "mcp", "oauth/authorize", "oauth/register", "oauth/token"];

const API = path.resolve("src/app/api");
const modules = import.meta.glob<Record<string, unknown>>("../src/app/api/**/route.ts");
const routes = Object.entries(modules).map(([file, load]) => ({ name: file.replace("../src/app/api/", "").replace("/route.ts", ""), load }));
const CHANGES = ["POST", "PUT", "PATCH", "DELETE"];

const request = (method: string, origin?: string) =>
  new Request("http://dash.local/api/x", { method, headers: { host: "dash.local", ...(origin && { origin }) }, body: method === "DELETE" || method === "GET" ? undefined : "{}" });
const ctx = { params: Promise.resolve({ id: "1", name: "x", kind: "logos", symbol: "X" }) };

// Loading them pulls in every integration: slow on a busy machine, so not on a test's clock.
beforeAll(async () => void (await Promise.all(routes.map((r) => r.load()))));

beforeEach(() => {
  who = ANON;
});

describe("every API route that changes something", () => {
  it("is found, and the exceptions still exist", () => {
    expect(routes.length).toBe((fs.readdirSync(API, { recursive: true }) as string[]).filter((f) => path.basename(f) === "route.ts").length);
    expect(OWN_CHECKS.filter((n) => !routes.some((r) => r.name === n))).toEqual([]);
  });

  it.each(routes.filter((r) => !OWN_CHECKS.includes(r.name)))("$name refuses signed-out and cross-site changes", async ({ load }) => {
    const handlers = await load();
    for (const method of CHANGES.filter((m) => m in handlers)) {
      const call = handlers[method] as (req: Request, c: typeof ctx) => Promise<Response>;
      who = ANON;
      expect((await call(request(method), ctx)).status, `${method} signed out`).toBe(401);
      who = account("admin", [...PERMISSIONS]);
      const crossSite = await call(request(method, "https://evil.example"), ctx);
      expect([crossSite.status, await crossSite.json()], `${method} from another site`).toEqual([403, { error: "Cross-site request refused" }]);
    }
  });
});

describe("the guards", () => {
  const ok = async () => Response.json({ ok: true });
  const status = async (r: (req: Request) => Promise<Response>, method = "POST") => (await r(request(method, "http://dash.local"))).status;

  it("let through who they name, and tell the handler who it is", async () => {
    who = account("user", ["notes"]);
    expect(await status(route.user(ok))).toBe(200);
    expect(await status(route.permission("notes")(ok))).toBe(200);
    expect(await status(route.permission("tasks")(ok))).toBe(403);
    expect(await status(route.admin(ok))).toBe(403);
    expect(await status(route.editor(ok))).toBe(403);
    who = account("admin", []);
    expect(await status(route.admin(ok))).toBe(200);
    expect(await status(route.editor(ok))).toBe(200);
    const seen = await route.admin<{ id: string }>(async ({ params, user }) => Response.json([params.id, user.username]))(request("GET"), { params: Promise.resolve({ id: "7" }) });
    expect(await seen.json()).toEqual(["7", "sam"]);
  });

  it("only hold changes to the same site", async () => {
    who = account("user", []);
    expect((await route.user(ok)(request("GET", "https://evil.example"))).status).toBe(200);
  });
});
