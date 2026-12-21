import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fileHash, filePath, invalidate, readRaw } from "@/lib/config/load";
import { listVersions } from "@/lib/config/history";

vi.mock("@/lib/auth", async (original) => {
  const user = { id: 1, username: "root", role: "admin" };
  return { ...(await original<typeof import("@/lib/auth")>()), canEdit: async () => true, requireAdmin: async () => user, viewer: async () => ({ user, role: "admin", groups: [], permissions: [] }) };
});
const { PUT } = await import("@/app/api/config/route");
const restore = await import("@/app/api/config/history/[id]/route");

const FILE = "bookmarks" as const;
const put = async (data: unknown, base?: string) => {
  const res = await PUT(new Request("http://localhost/api/config", { method: "PUT", body: JSON.stringify({ file: FILE, data, base }) }));
  return { status: res.status, body: (await res.json()) as { hash?: string; error?: string } };
};
const text = () => fs.readFileSync(filePath(FILE), "utf8");
const group = (name: string) => [{ name, links: [] }];

beforeEach(() => {
  readRaw(FILE);
  fs.writeFileSync(filePath(FILE), "- name: Start\n  links: []\n");
  invalidate();
});

describe("saving a config file someone else changed", () => {
  it("is refused with the version the file is at now, and writes nothing", async () => {
    const opened = fileHash(FILE);
    fs.writeFileSync(filePath(FILE), "- name: By hand\n  links: []\n");
    const r = await put(group("Mine"), opened);
    expect(r.status).toBe(409);
    expect(r.body.hash).toBe(fileHash(FILE));
    expect(text()).toContain("By hand");

    // Overwriting on purpose: the same save, made from the version just named.
    expect((await put(group("Mine"), r.body.hash)).status).toBe(200);
    expect(text()).toContain("Mine");
  });

  it("answers each save with the new version, so saves in a row go through", async () => {
    const first = await put(group("One"), fileHash(FILE));
    expect(first).toMatchObject({ status: 200, body: { hash: fileHash(FILE) } });
    expect((await put(group("Two"), first.body.hash)).status).toBe(200);
  });

  it("isn't checked for clients that send no version", async () => {
    expect((await put(group("Script"))).status).toBe(200);
  });

  it("holds for restoring from history too", async () => {
    await put(group("Mine"));
    const compared = fileHash(FILE);
    const { id } = listVersions(FILE)[0];
    fs.writeFileSync(filePath(FILE), "- name: By hand\n  links: []\n");
    const post = (base: string) =>
      restore.POST(new Request(`http://localhost/api/config/history/${id}`, { method: "POST", body: JSON.stringify({ base }) }), { params: Promise.resolve({ id: String(id) }) });
    expect((await post(compared)).status).toBe(409);
    expect(text()).toContain("By hand");
    expect((await post(fileHash(FILE))).status).toBe(200);
    expect(text()).toContain("Start");
  });
});
