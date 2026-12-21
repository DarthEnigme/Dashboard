import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { attempt, bad, body } from "@/lib/api";
import { audit } from "@/lib/auth/users";
import { deleteNote, getNote, updateNote } from "@/lib/notes/store";

export const dynamic = "force-dynamic";

const guard = route.permission("notes", "notes");
export const GET = guard<{ id: string }>(async ({ params }) => {
  const note = getNote(Number(params.id));
  return note ? NextResponse.json(note) : bad("No such note", 404);
});

/** { title, body, services? } */
export const PUT = guard<{ id: string }>(async ({ req, params, user }) => {
  const id = Number(params.id);
  const b = await body(req);
  return attempt(() => {
    const note = updateNote(id, b, user.username);
    audit(user.username, "note-update", { id, title: note.title });
    return note;
  });
});

export const DELETE = guard<{ id: string }>(async ({ params, user }) => {
  const id = Number(params.id);
  const note = getNote(id);
  if (!note) return bad("No such note", 404);
  deleteNote(id);
  audit(user.username, "note-delete", { id, title: note.title });
  return NextResponse.json({ ok: true });
});
