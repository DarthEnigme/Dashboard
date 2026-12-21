import { NextResponse } from "next/server";
import { sameOrigin, viewer, type Viewer } from "@/lib/auth";
import { loadConfig } from "@/lib/config/load";
import type { Permission } from "@/lib/config/schema";
import type { User } from "./users";

/**
 * Who may call an API route. Every route that changes something, and every one that isn't for all
 * viewers, is made with one of these:
 *
 *   export const POST = route.admin(async ({ req, user }) => …);
 *   export const GET = route.permission("notes")<{ id: string }>(async ({ params, user }) => …);
 *
 * Refusals are the same everywhere: 401 signed out, 403 not allowed, 403 for a change sent by another site.
 */

interface Call<P> {
  req: Request;
  params: P;
  /** The signed-in person: the guard let them through. */
  user: User;
  viewer: Viewer;
}
type Handler<P> = (call: Call<P>) => Response | Promise<Response>;
type Context<P> = { params: Promise<P> };
/** What Next calls. A route without [params] can be called with the request alone. */
type Route<P> = (req: Request, ...ctx: object extends P ? [ctx?: Context<P>] : [ctx: Context<P>]) => Promise<Response>;
export type Guard = <P extends object = object>(handler: Handler<P>) => Route<P>;

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** `refusal` says why a signed-in viewer isn't allowed, or nothing when they are. */
const guard =
  (refusal: (v: Viewer) => string | undefined, signedOut = "Sign in first"): Guard =>
  <P extends object>(handler: Handler<P>): Route<P> =>
  async (req, ctx?: Context<P>) => {
    const v = await viewer();
    if (!v.user) return refuse(signedOut, 401);
    const refused = refusal(v);
    if (refused) return refuse(refused, 403);
    if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) return refuse("Cross-site request refused", 403);
    return handler({ req, params: (await ctx?.params) as P, user: v.user, viewer: v });
  };

const notAdmin = (v: Viewer) => (v.role === "admin" ? undefined : "Admins only");

export const route = {
  /** Anyone signed in. */
  user: guard(() => undefined),
  admin: guard(notAdmin),
  /** Admins, while editing in the browser is on (`editing` in settings.yaml). */
  editor: guard((v) => notAdmin(v) ?? (loadConfig().settings.editing ? undefined : "Editing is turned off")),
  /** People with `permission`; `what` names it in refusals. */
  permission: (permission: Permission, what: string = permission): Guard =>
    guard((v) => (v.permissions.includes(permission) ? undefined : `You don't have access to ${what}. Ask an admin.`), `Sign in to use ${what}`),
};
