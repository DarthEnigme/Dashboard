import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { bad, body } from "@/lib/api";
import { addItem, deleteItem, listItems, tagsAndLists, updateItem, watchStats } from "@/lib/watchlist/store";

export const dynamic = "force-dynamic";

const guard = route.permission("watchlist", "the watchlist");
const reply = (items: ReturnType<typeof listItems>, status = 200) => NextResponse.json({ items, stats: watchStats(items), ...tagsAndLists(items) }, { status });

/** Your watchlist and reading list (private to you), with this year's stats. */
export const GET = guard(async ({ user }) => {
  return reply(listItems(user.id));
});

/** { kind, title, creator?, year?, cover?, external_id?, total?, status?, tags?: string[], list? } */
export const POST = guard(async ({ req, user }) => {
  try {
    return reply(addItem(user.id, await body(req)), 201);
  } catch (e) {
    return bad((e as Error).message);
  }
});

/** { id, …fields to change } */
export const PATCH = guard(async ({ req, user }) => {
  const b = await body(req);
  try {
    return reply(updateItem(user.id, Number(b.id), b));
  } catch (e) {
    return bad((e as Error).message);
  }
});

export const DELETE = guard(async ({ req, user }) => {
  return reply(deleteItem(user.id, Number(new URL(req.url).searchParams.get("id"))));
});
