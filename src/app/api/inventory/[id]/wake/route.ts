import { NextResponse } from "next/server";
import { route } from "@/lib/auth/route";
import { audit } from "@/lib/auth/users";
import { getDevice } from "@/lib/inventory/store";
import { wake } from "@/lib/wol";

export const dynamic = "force-dynamic";

/** Send Wake-on-LAN to a device: needs the inventory and the actions permission; audited. */
export const POST = route.permission("inventory", "the inventory")<{ id: string }>(async ({ params, user, viewer }) => {
  if (!viewer.permissions.includes("actions")) return NextResponse.json({ error: "You can't run actions. Ask an admin." }, { status: 403 });
  const d = getDevice(Number(params.id));
  if (!d) return NextResponse.json({ error: "No such device" }, { status: 404 });
  if (!d.mac) return NextResponse.json({ error: `${d.name} has no MAC address` }, { status: 400 });
  try {
    const message = await wake(d.mac, d.wol_broadcast);
    audit(user.username, "device-wake", { device: d.name, mac: d.mac });
    return NextResponse.json({ ok: true, message });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
});
