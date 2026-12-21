import { NextResponse } from "next/server";
import { deletePlace, savePlace } from "@/lib/travel/store";
import { bad, body, guard } from "../_shared";

export const dynamic = "force-dynamic";

/** { country, city?, lat?, lon?, status: visited|lived|want, first_date? }: adds or updates that place. */
export const POST = guard(async ({ req, user }) => {
  try {
    return NextResponse.json(savePlace(user.id, await body(req)));
  } catch (e) {
    return bad((e as Error).message);
  }
});

export const DELETE = guard(async ({ req, user }) => {
  return NextResponse.json(deletePlace(user.id, Number(new URL(req.url).searchParams.get("id"))));
});
