import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import type { FieldSpec } from "@/integrations/fields";
import type { InfoWidgetDefinition } from "@/info/types";

// What every info widget definition promises, checked for all of them at once (as
// integration-contract.test.ts does for integrations): adding a widget that breaks one fails here.

// The config modules read these at import time: a scratch config for the save tests.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-info-contract-"));
process.env.HOMEPAGE_CONFIG_DIR = path.join(root, "config");
process.env.HOMEPAGE_DATA_DIR = path.join(root, "data");

const { getInfoWidget, infoWidgetCatalog, infoWidgetList } = await import("@/info");
const { recordErrors } = await import("@/lib/config/checkSettings");
/** What a save of widgets.yaml says about these items, none of them saved yet. */
const infoWidgetIssues = (widgets: unknown[]) => recordErrors("widgets", widgets, []);
const { schemaFields } = await import("@/integrations/schemaFields");
const { maskRaw, sanitize } = await import("@/lib/config/sanitize");
const { isSecretKey, settingsSchema } = await import("@/lib/config/schema");
const { patchYaml, writeConfig } = await import("@/lib/config/write");
const { filePath } = await import("@/lib/config/load");
const { fr } = await import("@/i18n/fr");

const secretValue = (w: InfoWidgetDefinition, f: FieldSpec) => (f.kind === "yaml" ? { "X-Token": `S3CRET-${w.type}-${f.key}` } : `S3CRET-${w.type}-${f.key}`);
const withSecrets = (w: InfoWidgetDefinition) => ({ type: w.type, ...Object.fromEntries(w.fields.filter((f) => f.secret).map((f) => [f.key, secretValue(w, f)])) });

it("has one definition per type", () => {
  const types = infoWidgetList.map((w) => w.type);
  expect(types.filter((t, i) => types.indexOf(t) !== i)).toEqual([]);
  expect(types.length).toBeGreaterThanOrEqual(13);
});

describe.each(infoWidgetList.map((w) => [w.type, w] as const))("%s", (type, w) => {
  it("is registered and says what it is, in French too", () => {
    expect(getInfoWidget(type)).toBe(w);
    expect(w.label.trim()).not.toBe("");
    expect(fr[w.label], `a French entry for "${w.label}" (msg() it and add it to src/i18n/fr/)`).toBeTypeOf("string");
  });

  it("has a form read from its schema: one field per setting, once each", () => {
    expect(w.fields).toEqual(schemaFields(w.schema, w.fields));
    const shape = (w.schema as { shape?: Record<string, unknown> }).shape;
    expect(shape, "an object schema").toBeDefined();
    const offered = w.fields.map((f) => f.key);
    expect(Object.keys(shape!).filter((k) => !offered.includes(k))).toEqual([]);
    expect(offered.filter((k) => !(k in shape!))).toEqual([]);
    expect(new Set(offered).size).toBe(offered.length);
    // `type` and `visible` belong to widgets.yaml (infoWidgetSchema), not to one widget.
    expect(offered.filter((k) => k === "type" || k === "visible")).toEqual([]);
    for (const f of w.fields) expect(f.label.trim(), f.key).not.toBe("");
  });

  it("marks its secrets, hides them from the editor and the info bar, and keeps them on save", () => {
    // A declared field decides on its own: one named like a secret but not marked would reach the browser.
    expect(w.fields.filter((f) => isSecretKey(f.key) && !f.secret).map((f) => f.key)).toEqual([]);
    const raw = [withSecrets(w)];
    const masked = maskRaw("widgets", raw);
    expect(JSON.stringify(masked)).not.toContain("S3CRET");
    const client = sanitize({ settings: settingsSchema.parse({}), services: [], bookmarks: [], widgets: raw, errors: [] });
    expect(JSON.stringify(client.widgets)).not.toContain("S3CRET");
    expect(client.widgets.map((x) => x.type)).toEqual([type]);
    expect(YAML.parse(patchYaml(YAML.stringify(raw), masked))).toEqual(raw);
  });

  it("caches what the server fetches for it", () => {
    if (!w.server) return;
    expect(w.server.ttlMs).toBeGreaterThan(0);
    expect(w.server.fetch).toBeTypeOf("function");
  });

  it("is served to the editor as its label and form, no code", () => {
    const info = infoWidgetCatalog().find((x) => x.type === type);
    expect(info).toEqual({ type, label: w.label, fields: w.fields });
    expect(JSON.parse(JSON.stringify(info))).toEqual(info);
  });
});

describe("the check before a save", () => {
  const weather = { type: "weather", label: "Paris", latitude: 48.85, longitude: 2.35 };

  it("names what a widget's schema refuses, and leaves valid and unknown widgets alone", () => {
    expect(infoWidgetIssues([{ type: "greeting" }, weather, { type: "not-a-widget", anything: 1 }])).toEqual([]);
    const issues = infoWidgetIssues([{ type: "greeting" }, { type: "weather", label: "Paris" }, { type: "currency", symbols: [] }]);
    // Named by the widget's label and each field's: the words of its form.
    const where = issues.map((i) => [i.record, i.key]);
    expect(where).toContainEqual(["Weather", "latitude"]);
    expect(where).toContainEqual(["Weather", "longitude"]);
    expect(where).toContainEqual(["Exchange rates", "symbols"]);
    expect(where.some(([record]) => record === "Greeting")).toBe(false);
  });

  it("reads env placeholders as the info bar will", () => {
    process.env.HOMEPAGE_VAR_INFO_LAT = "10";
    expect(infoWidgetIssues([{ ...weather, latitude: "{{HOMEPAGE_VAR_INFO_LAT}}" }])).toEqual([]);
    expect(infoWidgetIssues([{ ...weather, latitude: "north" }])).not.toEqual([]);
  });

  it("runs on the server's write path: a refused save leaves the file as it was", () => {
    expect(writeConfig("widgets", [weather])).toEqual({ ok: true });
    const before = fs.readFileSync(filePath("widgets"), "utf8");
    const result = writeConfig("widgets", [{ type: "weather", label: "Paris" }]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toBe("Weather › Latitude: Required; Weather › Longitude: Required");
    expect(fs.readFileSync(filePath("widgets"), "utf8")).toBe(before);
  });

  it("doesn't let a widget already in the file block saving the others", () => {
    // Hand-written and read by the info bar today, though its schema wants a boolean.
    fs.writeFileSync(filePath("widgets"), "- type: greeting\n  hour12: yes\n- type: clock\n", "utf8");
    expect(writeConfig("widgets", [{ type: "clock" }, { type: "greeting", hour12: "yes" }])).toEqual({ ok: true });
    expect(writeConfig("widgets", [{ type: "greeting", hour12: "yes" }])).toEqual({ ok: true });
    // Editing it, or adding a bad one, is still checked.
    expect(writeConfig("widgets", [{ type: "greeting", hour12: "no" }]).ok).toBe(false);
    expect(writeConfig("widgets", [{ type: "greeting", hour12: "yes" }, { type: "weather", label: "x" }]).ok).toBe(false);
  });

  it("restores a masked secret before checking it", () => {
    const glances = { type: "glances", url: "http://nas:61208", password: "hunter2" };
    expect(writeConfig("widgets", [glances])).toEqual({ ok: true });
    const masked = maskRaw("widgets", YAML.parse(fs.readFileSync(filePath("widgets"), "utf8")));
    expect(JSON.stringify(masked)).not.toContain("hunter2");
    expect(writeConfig("widgets", masked)).toEqual({ ok: true });
    expect(YAML.parse(fs.readFileSync(filePath("widgets"), "utf8"))).toEqual([glances]);
  });
});
