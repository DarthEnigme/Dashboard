import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config/load";
import { refreshStatus } from "@/lib/update/check";
import { fullStatus } from "../_shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Check now instead of waiting for the 6-hourly check. */
export const POST = route.admin(async () => {
  return NextResponse.json(await fullStatus(await refreshStatus(loadConfig().settings.updates)));
});
