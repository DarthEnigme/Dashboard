import { NextResponse } from "next/server";
import { route } from "@/lib/auth/route";
import { audit } from "@/lib/auth/users";
import { formFile, saveUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/** Upload a wallpaper or a logo (admins). Profile pictures go through /api/profile/avatar. */
export const POST = route.editor<{ kind: string }>(async ({ req, params: { kind }, user }) => {
  if (kind !== "backgrounds" && kind !== "logos") return NextResponse.json({ error: "Unknown upload kind" }, { status: 404 });
  try {
    const url = await saveUpload(kind, await formFile(req, kind));
    audit(user.username, `upload-${kind.slice(0, -1)}`, { url });
    return NextResponse.json({ url }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
});
