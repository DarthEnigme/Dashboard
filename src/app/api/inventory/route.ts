import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { bad, body } from "@/lib/api";
import { audit } from "@/lib/auth/users";
import { addDevice, deleteDevice, listDevices, updateDevice } from "@/lib/inventory/store";

export const dynamic = "force-dynamic";

const guard = route.permission("inventory", "the inventory");

/** Every device (the inventory is shared by everyone with the inventory permission). */
export const GET = guard(async () => {
  return NextResponse.json(listDevices());
});

export const POST = guard(async ({ req, user }) => {
  try {
    const b = await body(req);
    const list = addDevice(b);
    audit(user.username, "device-add", { name: b.name });
    return NextResponse.json(list, { status: 201 });
  } catch (e) {
    return bad((e as Error).message);
  }
});

/** { id, …fields to change } */
export const PATCH = guard(async ({ req }) => {
  const b = await body(req);
  try {
    return NextResponse.json(updateDevice(Number(b.id), b));
  } catch (e) {
    return bad((e as Error).message);
  }
});

export const DELETE = guard(async ({ req, user }) => {
  const id = Number(new URL(req.url).searchParams.get("id"));
  audit(user.username, "device-delete", { id });
  return NextResponse.json(deleteDevice(id));
});
