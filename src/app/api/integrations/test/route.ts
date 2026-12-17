import { NextResponse } from "next/server";
import { canEdit, sameOrigin } from "@/lib/auth";
import { checkWidget, runOnce, type SavedService } from "@/lib/integrationTest";

export const dynamic = "force-dynamic";

interface Body {
  /** The widget settings as the editor has them (secrets may be masked). */
  widget?: unknown;
  /** The service being edited, by its names in services.yaml: where masked secrets come from. */
  saved?: SavedService;
  /** The service's name, passed to the integration (some show it). */
  name?: string;
  /** Only check the settings; don't contact the service. */
  validateOnly?: boolean;
}

const isSaved = (v: unknown): v is SavedService =>
  !!v && typeof v === "object" && typeof (v as SavedService).group === "string" && typeof (v as SavedService).name === "string";

/**
 * Check, and unless `validateOnly` run once, an integration with unsaved settings from the
 * editor. 422 with `errors` per field key when the settings are wrong; otherwise 200 with the
 * outcome: the tile's result, or why it failed. Editors only, same-origin only, like saving.
 */
export async function POST(req: Request) {
  if (!(await canEdit()) || !sameOrigin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Expected JSON" }, { status: 400 });

  const checked = checkWidget(body.widget, isSaved(body.saved) ? body.saved : undefined);
  if (!checked.ok) return NextResponse.json({ errors: checked.errors }, { status: 422 });
  if (body.validateOnly) return NextResponse.json({ ok: true });
  return NextResponse.json(await runOnce(checked.integration, checked.config, typeof body.name === "string" ? body.name : ""));
}
