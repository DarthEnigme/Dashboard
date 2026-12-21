import { NextResponse } from "next/server";
import { loadStocks } from "@/lib/stocks/service";
import { guard, portfoliosOf } from "./_shared";

export const dynamic = "force-dynamic";

/** Your portfolio (?portfolio=<id>, else all of them together): positions, value over time against ?benchmark=, dividends and transactions. */
export const GET = guard(async ({ req, user }) => {
  const q = new URL(req.url).searchParams;
  return NextResponse.json(await loadStocks(user.id, await portfoliosOf(user.id), Number(q.get("portfolio")) || undefined, q.get("benchmark") ?? undefined));
});
