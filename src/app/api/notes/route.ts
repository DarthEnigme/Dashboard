import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { attempt, body } from "@/lib/api";
import { audit } from "@/lib/auth/users";
import { allServices } from "@/lib/config/lookup";
import { createNote, listNotes } from "@/lib/notes/store";

export const dynamic = "force-dynamic";

const guard = route.permission("notes", "notes");

/** Every note (?q= searches), and the services they can link to (ids, names and groups only). */
export const GET = guard(async ({ req }) => {
  const q = new URL(req.url).searchParams.get("q") ?? undefined;
  const services = (await allServices()).map((s) => ({ id: s.id, name: s.service.name, group: s.group }));
  return NextResponse.json({ notes: listNotes(q), services });
});

/** { title, body?, services?: service ids } */
export const POST = guard(async ({ req, user }) => {
  const b = await body(req);
  return attempt(() => {
    const note = createNote(b, user.username);
    audit(user.username, "note-create", { id: note.id, title: note.title });
    return note;
  }, 201);
});
