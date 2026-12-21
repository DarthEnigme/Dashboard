import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { audit } from "@/lib/auth/users";
import { devicesCsv, importDevices } from "@/lib/inventory/store";
import { localDay } from "@/lib/day";

export const dynamic = "force-dynamic";

const guard = route.permission("inventory", "the inventory");

/** Every device as CSV (imports back as is). */
export const GET = guard(async () => {
  const stamp = localDay();
  return new Response(devicesCsv(), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="dashboard-inventory-${stamp}.csv"`, "Cache-Control": "no-store" },
  });
});

/** { text }: a CSV whose first row names the columns. Matching MACs (or names) are updated. */
export const POST = guard(async ({ req, user }) => {
  const { text } = ((await req.json().catch(() => ({}))) ?? {}) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: "Paste or upload a CSV file" }, { status: 400 });
  if (text.length > 2_000_000) return NextResponse.json({ error: "File too large (2 MB max)" }, { status: 400 });
  try {
    const r = importDevices(text);
    audit(user.username, "device-import", { added: r.added, updated: r.updated, errors: r.errors.length });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
});
