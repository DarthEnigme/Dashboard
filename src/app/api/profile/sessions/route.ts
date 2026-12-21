import { NextResponse } from "next/server";
import { route } from "@/lib/auth/route";
import { listSessions, revokeSession, revokeUserSessions } from "@/lib/auth/sessions";
import { audit } from "@/lib/auth/users";

export const dynamic = "force-dynamic";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Where you are signed in. */
export const GET = route.user(async ({ user, viewer }) => {
  return NextResponse.json(
    listSessions(user.id).map((s) => ({
      id: s.id,
      current: s.id === viewer.sessionId,
      createdAt: s.created_at,
      lastSeen: s.last_seen,
      expiresAt: s.expires_at,
      ip: s.ip,
      userAgent: s.user_agent,
      method: s.method,
    })),
  );
});

/** ?id= signs out one session; ?others=1 every session but this one. */
export const DELETE = route.user(async ({ req, user, viewer }) => {
  const q = new URL(req.url).searchParams;
  if (q.get("others")) {
    const n = revokeUserSessions(user.id, viewer.sessionId);
    audit(user.username, "sessions-revoked", { count: n });
  } else if (!revokeSession(q.get("id") ?? "", user.id)) return err("No such session", 404);
  return NextResponse.json({ ok: true });
});
