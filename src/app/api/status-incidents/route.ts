import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/users";
import { createIncident, listIncidents } from "@/lib/statusIncidents";

export const dynamic = "force-dynamic";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Open incidents and those resolved in the last 30 days (?days= for more). Admins only. */
export const GET = route.admin(async ({ req }) => {
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
  return NextResponse.json(listIncidents(Date.now() - days * 86_400_000));
});

/** { title, impact?: minor|major|maintenance, services?: ids, status?, body } */
export const POST = route.admin(async ({ req, user: admin }) => {
  try {
    const inc = createIncident(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, admin.username);
    audit(admin.username, "incident-post", { id: inc.id, title: inc.title, status: inc.status });
    return NextResponse.json(inc, { status: 201 });
  } catch (e) {
    return err((e as Error).message);
  }
});
