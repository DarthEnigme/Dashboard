import { NextResponse } from "next/server";
import { requireAdmin, sameOrigin } from "@/lib/auth";
import { diffWithCurrent, getVersion, restoreVersion } from "@/lib/config/history";
import { fileHash, staleBase } from "@/lib/config/load";
import type { ConfigFile } from "@/lib/config/schema";
import { audit } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** A snapshot and the diff restoring it would apply to the current file. */
export async function GET(_req: Request, { params }: Ctx) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const v = getVersion(Number((await params).id));
  if (!v) return NextResponse.json({ error: "No such version" }, { status: 404 });
  return NextResponse.json({ ...v, hash: fileHash(v.file as ConfigFile), diff: diffWithCurrent(v) });
}

/** Restore this snapshot, if the file's schema still takes it (422 with `error` and `issues` if not). { base? }: the version of the file it was compared with; 409 when that has changed since. */
export async function POST(req: Request, { params }: Ctx) {
  const admin = await requireAdmin();
  if (!admin || !sameOrigin(req)) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const id = Number((await params).id);
  const { base } = ((await req.json().catch(() => ({}))) ?? {}) as { base?: string };
  const file = getVersion(id)?.file as ConfigFile | undefined;
  const stale = file && staleBase(file, base);
  if (stale) return NextResponse.json(stale, { status: 409 });
  const r = restoreVersion(id, admin.username);
  if (!r) return NextResponse.json({ error: "No such version" }, { status: 404 });
  // A snapshot the file's schema no longer takes: nothing written, nothing added to the history.
  if (!r.ok) return NextResponse.json({ error: r.error, issues: r.issues }, { status: 422 });
  audit(admin.username, "config-restore", { file: r.version.file, version: id });
  return NextResponse.json({ ok: true, file: r.version.file });
}
