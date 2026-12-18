import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import type { FieldSpec } from "@/integrations/fields";
import { schemaFields } from "@/integrations/schemaFields";
import { checkList, checkSchema, describeCheck, getCheck, type CheckSpec } from "@/lib/checks";
import type { CheckDefinition } from "@/lib/checks/define";
import { CHECK_RUNNERS } from "@/lib/checks/run";
import { maskRaw, sanitize } from "@/lib/config/sanitize";
import { isSecretKey, MASK, serviceSchema, settingsSchema, type ServiceGroup } from "@/lib/config/schema";
import { patchYaml } from "@/lib/config/write";
import { fr } from "@/i18n/fr";

// What every status check definition promises, checked for all of them at once (as
// integration-contract.test.ts does for integrations): adding a check type that breaks one fails here.

const secretValue = (c: CheckDefinition, f: FieldSpec) => `S3CRET-${c.type}-${f.key}`;
const withSecrets = (c: CheckDefinition) => ({ type: c.type, ...Object.fromEntries(c.fields.filter((f) => f.secret).map((f) => [f.key, secretValue(c, f)])) });
/** Enough settings for any check type to parse (unknown keys are dropped by its schema). */
const sample = (c: CheckDefinition) => c.schema.parse({ type: c.type, host: "nas", port: 22, url: "http://nas" }) as CheckSpec;

it("has one definition per type, and the services file's union is made of them", () => {
  const types = checkList.map((c) => c.type);
  expect(types.filter((t, i) => types.indexOf(t) !== i)).toEqual([]);
  expect(types.length).toBeGreaterThanOrEqual(8);
  expect(checkSchema.options).toEqual(checkList.map((c) => c.schema));
});

it("runs every type on the server", () => {
  expect(Object.keys(CHECK_RUNNERS).sort()).toEqual(checkList.map((c) => c.type).sort());
  for (const run of Object.values(CHECK_RUNNERS)) expect(run).toBeTypeOf("function");
});

it("keeps run code out of the client half", () => {
  // The registry is imported by the editor (and by config/schema.ts): no node APIs, no runner.
  const dir = path.join(process.cwd(), "src/lib/checks");
  const client = fs.readdirSync(dir).filter((f) => f !== "run.ts");
  for (const f of client) expect(fs.readFileSync(path.join(dir, f), "utf8"), f).not.toMatch(/from "(node:|\.\/run|undici|@\/lib\/(http|snmp|minecraft|cache))/);
});

describe.each(checkList.map((c) => [c.type, c as CheckDefinition] as const))("%s", (type, c) => {
  it("is registered under its schema's type and says what it is, in French too", () => {
    expect(getCheck(type)).toBe(c);
    expect(c.schema.shape.type.value).toBe(type);
    expect(c.label.trim()).not.toBe("");
    expect(fr[c.label], `a French entry for "${c.label}" (msg() it and add it to src/i18n/fr/)`).toBeTypeOf("string");
  });

  it("has a form read from its schema: settings it takes, once each", () => {
    expect(c.fields).toEqual(schemaFields(c.schema, c.fields));
    const offered = c.fields.map((f) => f.key);
    expect(offered.filter((k) => !(k in c.schema.shape))).toEqual([]);
    expect(new Set(offered).size).toBe(offered.length);
    // `type` is picked in the dialog's status check menu, not in the form.
    expect(offered).not.toContain("type");
    for (const f of c.fields) expect(f.label.trim(), f.key).not.toBe("");
  });

  it("describes a check in a line", () => {
    const check = sample(c);
    expect(describeCheck(check)).toBe(c.describe(check));
    expect(typeof c.describe(check)).toBe("string");
    expect(serviceSchema.parse({ name: "x", ping: check }).ping).toEqual(check);
  });

  it("marks its secrets, hides them from the editor and the browser, and keeps them on save", () => {
    // A declared field decides on its own: one named like a secret but not marked would reach the editor.
    expect(c.fields.filter((f) => isSecretKey(f.key) && !f.secret).map((f) => f.key)).toEqual([]);
    const raw = [{ name: "All", services: [{ name: `c-${type}`, href: "http://nas", ping: withSecrets(c) }] }];
    const masked = maskRaw("services", raw);
    expect(JSON.stringify(masked)).not.toContain("S3CRET");
    if (c.fields.some((f) => f.secret)) expect(JSON.stringify(masked)).toContain(MASK);
    const client = sanitize({ settings: settingsSchema.parse({}), services: raw as ServiceGroup[], bookmarks: [], widgets: [], errors: [] });
    expect(JSON.stringify(client.services)).not.toContain("S3CRET");
    expect(client.services[0].services[0].ping).toBe(true);
    expect(YAML.parse(patchYaml(YAML.stringify(raw), masked))).toEqual(raw);
  });
});
