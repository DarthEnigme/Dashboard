import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { listPlaces, listTrips, travelStats } from "@/lib/travel/store";
import { guard } from "./_shared";

export const dynamic = "force-dynamic";

/** Everything the travel page shows: places, trips (own and shared), stats, and who can be a companion. */
export const GET = guard(async ({ user }) => {
  const places = listPlaces(user.id);
  const trips = listTrips(user.id);
  const people = db()
    .prepare("SELECT id, COALESCE(name, username) AS name FROM users WHERE disabled = 0 AND id != ? ORDER BY name COLLATE NOCASE")
    .all(user.id) as { id: number; name: string }[];
  return NextResponse.json({ places, trips, stats: travelStats(places, trips), people });
});
