import { NextResponse } from "next/server";
import { attempt, body } from "@/lib/api";
import { loadWatchlist } from "@/lib/stocks/service";
import { unwatch, watch } from "@/lib/stocks/store";
import { guard } from "../_shared";

export const dynamic = "force-dynamic";

/** The symbols you watch, each with its price, today's change and its last weeks. */
export const GET = guard(async ({ user }) => {
  return NextResponse.json(await loadWatchlist(user.id));
});

/** { symbol } */
export const POST = guard(async ({ req, user }) => {
  const b = await body(req);
  return attempt(() => {
    watch(user.id, String(b.symbol ?? ""));
    return { ok: true };
  }, 201);
});

/** ?symbol= */
export const DELETE = guard(async ({ req, user }) => {
  unwatch(user.id, new URL(req.url).searchParams.get("symbol") ?? "");
  return NextResponse.json({ ok: true });
});
