import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/users";
import { addUpdate, deleteIncident, deleteUpdate, editIncident, getIncident } from "@/lib/statusIncidents";

export const dynamic = "force-dynamic";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
/** { status, body } posts an update. */
export const POST = route.admin<{ id: string }>(async ({ req, params, user }) => {
  const id = Number(params.id);
  try {
    const inc = addUpdate(id, ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, user.username);
    audit(user.username, "incident-update", { id, status: inc.status });
    return NextResponse.json(inc);
  } catch (e) {
    return err((e as Error).message);
  }
});

/** { title?, impact?, services? } edits it. */
export const PATCH = route.admin<{ id: string }>(async ({ req, params, user }) => {
  const id = Number(params.id);
  try {
    const inc = editIncident(id, ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
    audit(user.username, "incident-edit", { id, title: inc.title });
    return NextResponse.json(inc);
  } catch (e) {
    return err((e as Error).message);
  }
});

/** Deletes the incident, or with ?update= one update of it. */
export const DELETE = route.admin<{ id: string }>(async ({ req, params, user }) => {
  const id = Number(params.id);
  const inc = getIncident(id);
  if (!inc) return err("No such incident", 404);
  const update = new URL(req.url).searchParams.get("update");
  try {
    if (update) {
      const left = deleteUpdate(id, Number(update));
      audit(user.username, "incident-update-delete", { id, update: Number(update) });
      return NextResponse.json(left);
    }
  } catch (e) {
    return err((e as Error).message);
  }
  deleteIncident(id);
  audit(user.username, "incident-delete", { id, title: inc.title });
  return NextResponse.json({ ok: true });
});
