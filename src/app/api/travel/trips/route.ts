import { NextResponse } from "next/server";
import { createTrip, deleteTrip, updateTrip } from "@/lib/travel/store";
import { bad, body, guard } from "../_shared";

export const dynamic = "force-dynamic";

/** { title, start_date, end_date, stops: [{country, city?, lat?, lon?, arrive?, depart?}], companions: [userId], notes?, rating? } */
export const POST = guard(async ({ req, user }) => {
  try {
    return NextResponse.json(createTrip(user.id, await body(req)), { status: 201 });
  } catch (e) {
    return bad((e as Error).message);
  }
});

/** Same body plus { id }; only the owner may change a trip. */
export const PATCH = guard(async ({ req, user }) => {
  const b = await body(req);
  try {
    return NextResponse.json(updateTrip(user.id, Number(b.id), b));
  } catch (e) {
    return bad((e as Error).message, /Only the person/.test((e as Error).message) ? 403 : 400);
  }
});

/** ?id=: the owner deletes the trip, a companion leaves it. */
export const DELETE = guard(async ({ req, user }) => {
  return NextResponse.json(deleteTrip(user.id, Number(new URL(req.url).searchParams.get("id"))));
});
