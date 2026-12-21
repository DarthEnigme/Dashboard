import { route } from "@/lib/auth/route";
import fs from "node:fs";
import { filePath } from "@/lib/config/load";
import { configFiles, type ConfigFile } from "@/lib/config/schema";
import { zip } from "@/lib/zip";
import { localDay } from "@/lib/day";

export const dynamic = "force-dynamic";

/** The YAML files exactly as on disk (comments, env placeholders and secrets included), as a zip. */
export const GET = route.editor(async () => {
  const files = (Object.keys(configFiles) as ConfigFile[])
    .filter((f) => fs.existsSync(filePath(f)))
    .map((f) => ({ name: `${f}.yaml`, data: fs.readFileSync(filePath(f)) }));
  const stamp = localDay();
  return new Response(new Uint8Array(zip(files)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="dashboard-config-${stamp}.zip"`,
      "Cache-Control": "no-store",
    },
  });
});
