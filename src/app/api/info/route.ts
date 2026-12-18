import { NextResponse } from "next/server";
import { infoWidgetCatalog } from "@/info";

/** Every info widget's label and form (no code, nothing about anyone's config): the editor's picker. */
export function GET() {
  return NextResponse.json(infoWidgetCatalog());
}
