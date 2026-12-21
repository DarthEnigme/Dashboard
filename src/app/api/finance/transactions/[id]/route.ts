import { NextResponse } from "next/server";
import { deleteTransaction, updateTransaction } from "@/lib/finance/store";
import { bad, guard, isDate } from "../../_shared";

export const dynamic = "force-dynamic";

export const PATCH = guard<{ id: string }>(async ({ req, params }) => {
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.date !== undefined && !isDate(b.date)) return bad("Date must be YYYY-MM-DD");
  const amount = b.amount === undefined ? undefined : Number(b.amount);
  if (amount !== undefined && (!Number.isFinite(amount) || amount === 0)) return bad("Amount must be a non-zero number");
  updateTransaction(Number(params.id), {
    date: b.date as string | undefined,
    amountCents: amount === undefined ? undefined : Math.round(amount * 100),
    description: typeof b.description === "string" ? b.description.trim().slice(0, 300) : undefined,
    category: b.category === undefined ? undefined : typeof b.category === "string" ? b.category.slice(0, 60) : null,
    account: b.account === undefined ? undefined : typeof b.account === "string" ? b.account.slice(0, 60) : null,
  });
  return NextResponse.json({ ok: true });
});

export const DELETE = guard<{ id: string }>(async ({ params }) => {
  deleteTransaction(Number(params.id));
  return NextResponse.json({ ok: true });
});
