import fs from "node:fs";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { MASK, migrateSettings, settingsSchema } from "@/lib/config/schema";
import { filePath, invalidate, readRaw } from "@/lib/config/load";
import { maskRaw } from "@/lib/config/sanitize";
import { keepOrigins, markSecretLists, ORIG, stripMeta } from "@/lib/config/secrets";
import { writeConfig } from "@/lib/config/write";
import { lookOf, type LookSettings } from "@/lib/look";
import { changedFields } from "@/components/settings/validate";

// The settings page gives settings lists the editor's guarantee (config-origins.test.ts): a list
// whose items can hold a secret is marked with origins on load and after each save, so two
// providers nothing else tells apart never swap client secrets. Other lists (custom themes) stay
// plain data: nothing exported or compared sees an "_" key.

type Obj = Record<string, unknown>;
type Provider = { id: string; clientSecret: string };

const provider = (id: string, secret: string) => ({
  id,
  type: "oidc",
  clientId: "page",
  clientSecret: secret,
  issuer: "https://auth.example.com/application/o/page/",
});
const text = YAML.stringify({ auth: { providers: [provider("first", "secretA"), provider("second", "secretB")] } });

const setSettings = (t: string) => {
  readRaw("settings");
  fs.writeFileSync(filePath("settings"), t, "utf8");
  invalidate();
};
const savedProviders = () => (YAML.parse(fs.readFileSync(filePath("settings"), "utf8")) as { auth: { providers: Provider[] } }).auth.providers;
const secrets = (list: Provider[]) => list.map((p) => `${p.id}:${p.clientSecret}`);

/** What the settings page holds after loading: secrets masked, as SettingsApp marks it. */
const load = (t: string) => markSecretLists(migrateSettings(maskRaw("settings", YAML.parse(t))) as Obj) as { auth: { providers: Obj[] } } & Obj;

/** The providers field edited as YAML text (YamlInput): `next` typed over the text of `before`. */
const editYaml = (before: Obj[], next: unknown[]) => keepOrigins(before, YAML.parse(YAML.stringify(next)));

const withProviders = (s: Obj & { auth: Obj }, providers: unknown) => ({ ...s, auth: { ...s.auth, providers } });

describe("auth.providers keep their own client secrets", () => {
  it("are marked with their origins on load, secrets masked", () => {
    const s = load(text);
    expect(s.auth.providers.map((p) => [p[ORIG], p.clientSecret])).toEqual([
      [0, MASK],
      [1, MASK],
    ]);
  });

  it("swapped in the YAML text, each keeps its own", () => {
    const s = load(text);
    const [a, b] = stripMeta(s.auth.providers) as Obj[];
    setSettings(text);
    expect(writeConfig("settings", withProviders(s, editYaml(s.auth.providers, [b, a])))).toEqual({ ok: true });
    expect(secrets(savedProviders())).toEqual(["second:secretB", "first:secretA"]);
  });

  it("deleting the first leaves the second its own", () => {
    const s = load(text);
    const [, b] = stripMeta(s.auth.providers) as Obj[];
    setSettings(text);
    expect(writeConfig("settings", withProviders(s, editYaml(s.auth.providers, [b])))).toEqual({ ok: true });
    expect(secrets(savedProviders())).toEqual(["second:secretB"]);
  });

  it("a new masked provider after a delete must be typed again", () => {
    const s = load(text);
    const [, b] = stripMeta(s.auth.providers) as Obj[];
    setSettings(text);
    const r = writeConfig("settings", withProviders(s, editYaml(s.auth.providers, [b, provider("third", MASK)])));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/re-enter/i);
    expect(JSON.stringify(r)).not.toContain("secretA");
    expect(secrets(savedProviders())).toEqual(["first:secretA", "second:secretB"]);
  });

  it("are marked again after a save, from the file's new order", () => {
    const s = load(text);
    const [a, b] = stripMeta(s.auth.providers) as Obj[];
    const sent = withProviders(s, editYaml(s.auth.providers, [b, a])) as Obj & { auth: { providers: Obj[] } };
    expect(sent.auth.providers.map((p) => p[ORIG])).toEqual([1, 0]);
    const after = markSecretLists(sent);
    expect(after.auth.providers.map((p) => p[ORIG])).toEqual([0, 1]);
  });
});

describe("lists without secrets stay plain", () => {
  const theme = { id: "mint", label: "Mint", base: "dark", dark: { page: "#000000", surface: "#111111", fg: "#ffffff" } };
  const settings = YAML.stringify({
    theme: "custom:mint",
    customThemes: [theme, { ...theme, id: "mint-2", label: "Mint 2" }],
    docker: { hosts: [{ name: "local" }] },
    auth: { providers: [provider("first", "secretA")] },
  });

  it("custom themes export and compare without origins", () => {
    const s = load(settings);
    const raw = migrateSettings(maskRaw("settings", YAML.parse(settings))) as Obj;
    // ThemeEditor exports the draft's themes as they are.
    expect(JSON.stringify(s.customThemes)).not.toMatch(/"_/);
    expect(s.customThemes).toEqual(raw.customThemes);
    // The page's look comes from the draft as the schema reads it (validateSettings), compared as JSON.
    const look = (o: Obj) => JSON.stringify(lookOf(settingsSchema.parse(o) as LookSettings));
    expect(look(s)).toBe(look(raw));
    expect((s.docker as { hosts: Obj[] }).hosts[0]).toEqual({ name: "local" });
  });

  it("origins alone never count as unsaved changes", () => {
    const s = load(text);
    expect(changedFields(s, stripMeta(s) as Obj)).toEqual([]);
    // An item edited and then typed back as it was: origins kept, nothing changed.
    const edited = editYaml(s.auth.providers, [{ ...(stripMeta(s.auth.providers) as Obj[])[0], clientId: "x" }, (stripMeta(s.auth.providers) as Obj[])[1]]);
    expect(changedFields(withProviders(s, edited), s)).toEqual(["auth.providers"]);
  });
});
