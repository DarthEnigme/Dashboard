import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { getIntegration, integrationList } from "@/integrations";
import type { FieldSpec } from "@/integrations/fields";
import { CATEGORIES, type Integration } from "@/integrations/types";
import { maskRaw } from "@/lib/config/sanitize";
import { isSecretKey } from "@/lib/config/schema";
import { patchYaml } from "@/lib/config/write";

// What every integration definition promises, checked for all of them at once: adding an
// integration that breaks one of these fails here, not in the editor.

/**
 * Integrations without a parser test on recorded responses. Shrink this list; don't grow it.
 * - dockhand: its rows come from containers.ts (parseContainers, tested), but not from a Dockhand response.
 * - finance, stocks: read Dashboard's own data; their stores and charts are tested in the finance and stocks suites.
 */
const WITHOUT_PARSER_TEST = new Set(["dockhand", "finance", "stocks"]);

const src = path.join(__dirname, "..", "src", "integrations");
const tests = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith(".test.ts") && f !== path.basename(__filename))
  .map((f) => fs.readFileSync(path.join(__dirname, f), "utf8"));

const modules = fs
  .readdirSync(src)
  .filter((f) => f.endsWith(".ts"))
  .map((f) => ({ name: f.replace(/\.ts$/, ""), text: fs.readFileSync(path.join(src, f), "utf8") }));
/** The module that defines `type`, e.g. "media" for "jellyfin". */
const moduleOf = (type: string) => modules.find((m) => new RegExp(`type: "${type}",\\s+label:`).test(m.text))?.name;
const allTests = tests.join("\n");

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** A test imports one of the module's functions (not the definition itself) named after the integration. */
function hasParserTest(i: Integration): boolean {
  const mod = moduleOf(i.type);
  const shared = allTests.match(new RegExp(`import \\{([^}]*)\\} from "@/integrations/${mod}"`, "g")) ?? [];
  const names = shared.flatMap((imp) => imp.slice(imp.indexOf("{") + 1, imp.indexOf("}")).split(",")).map((n) => n.trim()).filter((n) => n && !n.startsWith("type "));
  const tokens = [i.type, ...(i.aliases ?? []), i.label.split(/[ /(]/)[0]].map(letters).filter((t) => t.length > 2);
  const definitionsInModule = integrationList.filter((x) => moduleOf(x.type) === mod).length;
  return names.some((n) => !integrationList.some((x) => n === x.type) && (definitionsInModule === 1 || tokens.some((t) => letters(n).includes(t))));
}

const secretValue = (i: Integration, f: FieldSpec) => (f.kind === "yaml" ? { "X-Token": `S3CRET-${i.type}-${f.key}` } : `S3CRET-${i.type}-${f.key}`);

describe.each(integrationList.map((i) => [i.type, i] as const))("%s", (type, i) => {
  it("is registered once and says what it is", () => {
    expect(getIntegration(type)).toBe(i);
    expect(integrationList.filter((x) => x.type === type)).toHaveLength(1);
    expect(i.label.trim()).not.toBe("");
    expect(i.description.trim()).not.toBe("");
    expect(i.icon.trim()).not.toBe("");
    expect(CATEGORIES).toContain(i.category);
    expect(["stable", "experimental"]).toContain(i.stability);
  });

  it("has a form field for every setting its schema takes, once each", () => {
    const shape = (i.schema as { shape?: Record<string, unknown> }).shape ?? {};
    const offered = i.fields.map((f) => f.key);
    expect(Object.keys(shape).filter((k) => !offered.includes(k))).toEqual([]);
    expect(offered.filter((k) => !(k in shape))).toEqual([]);
    expect(new Set(offered).size).toBe(offered.length);
  });

  it("marks its secrets, masks them for the editor, and keeps them on save", () => {
    // A declared field decides on its own: one named like a secret but not marked would reach the editor.
    expect(i.fields.filter((f) => isSecretKey(f.key) && !f.secret).map((f) => f.key)).toEqual([]);
    const widget = { type, ...Object.fromEntries(i.fields.filter((f) => f.secret).map((f) => [f.key, secretValue(i, f)])) };
    const raw = [{ name: "G", services: [{ name: "S", widget }] }];
    const masked = maskRaw("services", raw);
    expect(JSON.stringify(masked)).not.toContain("S3CRET");
    expect(YAML.parse(patchYaml(YAML.stringify(raw), masked))).toEqual(raw);
  });

  it.skipIf(WITHOUT_PARSER_TEST.has(type))("has a parser test on recorded responses", () => {
    expect(hasParserTest(i)).toBe(true);
  });
});

describe("catalog order", () => {
  it("groups integrations by category, in the order of CATEGORIES", () => {
    const order = integrationList.map((i) => CATEGORIES.indexOf(i.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe("parser test allowlist", () => {
  it("only lists integrations that still lack one", () => {
    expect([...WITHOUT_PARSER_TEST].filter((t) => !getIntegration(t) || hasParserTest(getIntegration(t)!))).toEqual([]);
  });
});
