import { route } from "@/lib/auth/route";
import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/users";
import { backupPath, backupStatus, listBackups } from "@/lib/backup";
import { snapshotPath } from "@/lib/snapshots";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Download a backup or a database snapshot (they hold secrets: admins only, and every download is audited). */
export const GET = route.admin<{ name: string }>(async ({ params, user: admin }) => {
  const { name } = params;
  const zip = backupPath(name);
  const p = zip ?? snapshotPath(name);
  if (!p) return NextResponse.json({ error: "No such backup" }, { status: 404 });
  audit(admin.username, zip ? "backup-download" : "snapshot-download", { name });
  // Streamed from disk: a backup can be as large as the database.
  return new Response(Readable.toWeb(fs.createReadStream(p)) as ReadableStream, {
    headers: { "Content-Type": zip ? "application/zip" : "application/vnd.sqlite3", "Content-Length": String(fs.statSync(p).size), "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
});

export const DELETE = route.admin<{ name: string }>(async ({ params, user: admin }) => {
  const { name } = params;
  const p = backupPath(name);
  if (!p) return NextResponse.json({ error: "No such backup" }, { status: 404 });
  fs.rmSync(p, { force: true });
  audit(admin.username, "backup-delete", { name });
  return NextResponse.json({ backups: listBackups(), last: backupStatus() ?? null });
});
