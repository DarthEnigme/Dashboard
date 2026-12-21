import { NextResponse } from "next/server";
import { bad } from "@/lib/api";
import { logoFor, setOwnLogo } from "@/lib/stocks/logos";
import { SYMBOL } from "@/lib/stocks/types";
import { guard } from "../../_shared";

export const dynamic = "force-dynamic";

type Params = { symbol: string };
const symbolOf = (params: Params) => {
  const symbol = decodeURIComponent(params.symbol).toUpperCase();
  return SYMBOL.test(symbol) ? symbol : undefined;
};

/** The symbol's logo (yours, else the company's), or 404: the page then draws a monogram. */
export const GET = guard<Params>(async ({ params, user }) => {
  const symbol = symbolOf(params);
  const logo = symbol && (await logoFor(symbol, user.id));
  if (!logo) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, max-age=3600" } });
  return new NextResponse(Buffer.from(logo.data), { headers: { "Content-Type": logo.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
});

/** multipart `file`: a logo of your own for this symbol. */
export const POST = guard<Params>(async ({ req, params, user }) => {
  const symbol = symbolOf(params);
  if (!symbol) return bad("No such symbol", 404);
  try {
    const file = (await req.formData()).get("file");
    if (!file || typeof file === "string") return bad("Choose an image file");
    setOwnLogo(symbol, user.id, new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    return bad((e as Error).message);
  }
  return NextResponse.json({ ok: true }, { status: 201 });
});

/** Back to the company's logo. */
export const DELETE = guard<Params>(async ({ params, user }) => {
  const symbol = symbolOf(params);
  if (symbol) setOwnLogo(symbol, user.id, null);
  return NextResponse.json({ ok: true });
});
