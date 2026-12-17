import { NextResponse } from "next/server";
import { integrationCatalog } from "@/integrations";

/** Every integration's metadata and form (no code, nothing about anyone's config): the editor's catalog. */
export function GET() {
  return NextResponse.json(integrationCatalog());
}
