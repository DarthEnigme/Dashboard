import { route } from "@/lib/auth/route";
import { NextResponse } from "next/server";
import { listVersions } from "@/lib/config/history";
import { configFiles, type ConfigFile } from "@/lib/config/schema";

export const dynamic = "force-dynamic";

export const GET = route.admin(async ({ req }) => {
  const file = new URL(req.url).searchParams.get("file");
  if (file && !(file in configFiles)) return NextResponse.json({ error: "Unknown config file" }, { status: 400 });
  return NextResponse.json(listVersions((file as ConfigFile) ?? undefined));
});
