import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config/load";
import { cached, errorReason } from "@/lib/cache";
import { getInfoWidget } from "@/info";
import { checkSettings, fieldIssues } from "@/lib/config/checkSettings";
import { issuesText } from "@/lib/config/issues";
import { translator } from "@/i18n";
import { seeFilter } from "@/lib/auth";
import type { Visibility } from "@/lib/config/schema";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ index: string }> }) {
  const { index } = await params;
  const { widgets } = loadConfig();
  const widget = widgets[Number(index)];
  const see = await seeFilter();
  if (!widget || !see((widget.visible as Visibility | undefined) ?? "public")) {
    return NextResponse.json({ error: "Unknown widget" }, { status: 404 });
  }

  // Widgets without a server fetch (greeting, clock…) render in the browser and never ask here.
  const definition = getInfoWidget(widget.type);
  const server = definition?.server;
  if (!definition || !server) return NextResponse.json({ error: `Unknown widget type "${widget.type}"` }, { status: 400 });
  // Checked as a save checks it; the error names the widget and its fields, as a save's does.
  const checked = checkSettings(widget, definition.schema);
  if (!checked.ok) {
    const issues = fieldIssues(checked.errors, "widgets", widgets, [Number(index)]);
    return NextResponse.json({ error: issuesText(issues, translator("en"), "; "), issues }, { status: 400 });
  }

  try {
    const config = checked.value;
    const key = `info|${widget.type}|${JSON.stringify(config)}`;
    return NextResponse.json(await cached(key, server.ttlMs, () => server.fetch(config)));
  } catch (e) {
    return NextResponse.json({ error: errorReason(e) }, { status: 502 });
  }
}
