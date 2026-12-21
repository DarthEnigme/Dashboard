import { NextResponse } from "next/server";
import { discovered, getConfig } from "@/lib/config";
import { fileHash, readRaw, staleBase } from "@/lib/config/load";
import { maskRaw, sanitize } from "@/lib/config/sanitize";
import { writeConfig } from "@/lib/config/write";
import { configFiles, type ConfigFile } from "@/lib/config/schema";
import { canEdit, sameOrigin, seeFilter, viewer } from "@/lib/auth";
import { saveVersionBefore } from "@/lib/config/history";
import { reconcileModules } from "@/lib/module-retention";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const config = sanitize(await getConfig(), await seeFilter());
  if (new URL(req.url).searchParams.get("raw") !== "1") return NextResponse.json(config);
  if (!(await canEdit())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const files = Object.keys(configFiles) as ConfigFile[];
  // Read before the contents: a change in between then shows as a conflict, never goes unseen.
  const hashes = Object.fromEntries(files.map((f) => [f, fileHash(f)]));
  return NextResponse.json({
    hashes,
    ...Object.fromEntries(files.map((f) => [f, maskRaw(f, readRaw(f))])),
    // Docker-discovered services are shown read-only in the editor; their images help it suggest integrations.
    discovered: (await discovered()).services.map((d) => ({
      group: d.group,
      name: d.service.name,
      icon: d.service.icon,
      container: d.container,
      image: d.image,
      defaultWidget: d.defaultWidget,
    })),
  });
}

/** { file, data, base? }: write a file. With `base` (the hash it was opened at), 409 when it has changed since. */
export async function PUT(req: Request) {
  if (!(await canEdit()) || !sameOrigin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { file?: string; data?: unknown; base?: string } | null;
  if (!body?.file || !(body.file in configFiles)) {
    return NextResponse.json({ error: "Unknown config file" }, { status: 400 });
  }
  const { user } = await viewer();
  const stale = staleBase(body.file as ConfigFile, body.base);
  if (stale) return NextResponse.json(stale, { status: 409 });
  saveVersionBefore(body.file as ConfigFile, user?.username ?? null);
  const result = writeConfig(body.file as ConfigFile, body.data);
  if (!result.ok) return NextResponse.json({ error: result.error, issues: result.issues }, { status: 422 });
  if (body.file === "settings") {
    // Archive an app just turned off now rather than at the next hourly run; the save stands either way.
    try {
      reconcileModules();
    } catch (e) {
      console.error("[dashboard] could not archive turned-off apps:", e);
    }
  }
  return NextResponse.json({ ok: true, hash: fileHash(body.file as ConfigFile) });
}
