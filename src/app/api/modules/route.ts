import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config/load";
import { moduleStatus } from "@/lib/module-retention";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Apps turned off whose data is waiting to be deleted (Settings → General → Apps). */
export const GET = route.editor(async () => {
  return NextResponse.json({ off: moduleStatus(), retentionDays: loadConfig().settings.backup.moduleRetentionDays });
});
