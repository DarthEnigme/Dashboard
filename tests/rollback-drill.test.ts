import fs from "node:fs";
import { transformWithEsbuild } from "vite";
import { expect, it } from "vitest";
import { MIGRATIONS } from "@/lib/migrations";
import { addDrillStep, MIGRATIONS_FILE } from "../scripts/drill-migration.mjs";

// The rollback drill needs Docker, so it runs by hand: this keeps it in step with the code it patches.
it("the rollback drill can add a schema step to the current list", async () => {
  const patched = addDrillStep(fs.readFileSync(MIGRATIONS_FILE, "utf8"));
  const { code } = await transformWithEsbuild(patched, "index.ts");
  const list = code.slice(code.indexOf("const MIGRATIONS = [")).match(/\[([\s\S]*?)\n\];/)![1];
  const steps = list.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
  expect(steps).toHaveLength(MIGRATIONS.length + 1);
  expect(steps.at(-1)).toContain("drill_marker");
});
