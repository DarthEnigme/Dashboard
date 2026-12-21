import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/users";
import { backupDir, backupStatus, listBackups, runBackup } from "@/lib/backup";
import { loadConfig } from "@/lib/config/load";
import { KEEP_SNAPSHOTS, listSnapshots } from "@/lib/snapshots";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const state = () => {
  const cfg = loadConfig().settings.backup;
  return {
    backups: listBackups(),
    last: backupStatus() ?? null,
    dir: backupDir(cfg),
    enabled: cfg.enabled,
    time: cfg.time,
    keep: cfg.keep,
    snapshots: listSnapshots(),
    keepSnapshots: KEEP_SNAPSHOTS,
  };
};

/** The backups on disk, the last run, and where they go. */
export const GET = route.admin(async () => {
  return NextResponse.json(state());
});

/** Back up now. */
export const POST = route.admin(async ({ user: admin }) => {
  const r = await runBackup(admin.username);
  audit(admin.username, "backup-create", r.ok ? { name: r.name, size: r.size } : { error: r.error });
  if (!r.ok) return NextResponse.json({ error: r.error, ...state() }, { status: 500 });
  return NextResponse.json(state(), { status: 201 });
});
