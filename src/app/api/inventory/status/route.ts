import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { deviceStatuses } from "@/lib/inventory/store";

export const dynamic = "force-dynamic";

/** { [deviceId]: { up, latencyMs?, error? } } for devices with an IP or host name (checked at most every 30 s). */
export const GET = route.permission("inventory", "the inventory")(async () => {
  return NextResponse.json(await deviceStatuses());
});
