import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { getIntegration, integrationList } from "@/integrations";
import type { FieldSpec } from "@/integrations/fields";
import { schemaFields } from "@/integrations/schemaFields";
import { CATEGORIES, type Integration } from "@/integrations/types";
import { maskRaw } from "@/lib/config/sanitize";
import { isSecretKey } from "@/lib/config/schema";
import { patchYaml } from "@/lib/config/write";

// What every integration definition promises, checked for all of them at once: adding an
// integration that breaks one of these fails here, not in the editor.

/**
 * The parser each integration's recorded-response test calls, by type: a function its module
 * exports, which some test file uses. Listed by hand so coverage is a decision, not a guess: a new
 * integration fails below until it is listed here (or in WITHOUT_PARSER_TEST).
 */
const PARSER_TESTS: Record<string, string> = {
  adguard: "parseAdGuard",
  arcane: "fromArcane",
  arr: "parseArr",
  authentik: "parseAuthentik",
  calendar: "icsItems",
  cloudflare: "parseCloudflare",
  customapi: "parseCustom",
  docker: "parseDocker",
  firefly: "parseFirefly",
  frigate: "parseFrigate",
  ghostfolio: "parseGhostfolio",
  gitea: "parseGitea",
  glances: "parseGlances",
  gotify: "parseGotify",
  grafana: "parseGrafana",
  homeassistant: "parseHomeAssistant",
  "homeassistant-energy": "parseEnergy",
  immich: "parseImmich",
  jellyfin: "parseJellyfin",
  metric: "parseJsonMetrics",
  minecraft: "minecraftResult",
  netbird: "parseNetbird",
  netdata: "parseNetdata",
  nextcloud: "parseNextcloud",
  npm: "parseNpm",
  ntfy: "parseNtfy",
  opnsense: "parseOpnsense",
  overseerr: "parseSeerr",
  paperless: "parsePaperless",
  pbs: "parsePbs",
  pelican: "parsePelican",
  pfsense: "parsePfsense",
  pihole: "parsePiholeV6",
  plex: "parsePlex",
  portainer: "parsePortainer",
  prometheus: "parsePrometheus",
  proxmox: "parseProxmox",
  qbittorrent: "parseQbittorrent",
  rss: "parseFeed",
  sabnzbd: "parseSabnzbd",
  scrutiny: "parseScrutiny",
  snmp: "parseStorage",
  speedtest: "parseSpeedtest",
  synology: "parseSynology",
  tailscale: "parseTailscale",
  tautulli: "parseTautulli",
  traefik: "parseTraefik",
  transmission: "parseTransmission",
  truenas: "parseTruenas",
  unifi: "parseUnifi",
  uptimekuma: "parseUptimeKuma",
  vaultwarden: "parseVaultwarden",
  wgdashboard: "parseWgDashboard",
  wireguard: "parseWireguard",
};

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

/** Each integration module's exports, by module name. */
const modules = await Promise.all(
  fs
    .readdirSync(src)
    .filter((f) => f.endsWith(".ts"))
    .map(async (f) => ({ name: f.replace(/\.ts$/, ""), exports: (await import(pathToFileURL(path.join(src, f)).href)) as Record<string, unknown> })),
);
const isDefinition = (v: unknown, type: string) => !!v && typeof v === "object" && (v as Integration).type === type && typeof (v as Integration).fetch === "function";
/** Every exported value that is the definition of `type`. */
const exportedDefinitions = (type: string) => modules.flatMap((m) => Object.values(m.exports).filter((v) => isDefinition(v, type)));
/** The exports of the module that defines `type`, e.g. media.ts's for "jellyfin". */
const moduleExports = (type: string) => modules.find((m) => Object.values(m.exports).some((v) => isDefinition(v, type)))?.exports ?? {};
/** A test file uses `name` (as a whole word: an import and a call, whatever the formatting). */
const usedByATest = (name: string) => tests.some((t) => new RegExp(`\\b${name}\\b`).test(t));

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

  it("is exported complete: the registry's object, its form filled in from its schema", () => {
    const exported = exportedDefinitions(type);
    expect(exported).toHaveLength(1);
    expect(exported[0]).toBe(i);
    expect(i.fields).toEqual(schemaFields(i.schema, i.fields));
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
    const parser = PARSER_TESTS[type];
    expect(parser, "list its parser in PARSER_TESTS").toBeTypeOf("string");
    expect(moduleExports(type)[parser], `${parser} is exported next to the definition`).toBeTypeOf("function");
    expect(usedByATest(parser), `a test calls ${parser}`).toBe(true);
  });
});

describe("parser test lists", () => {
  it("name registered integrations, each in one list", () => {
    const listed = [...Object.keys(PARSER_TESTS), ...WITHOUT_PARSER_TEST];
    expect(listed.filter((t) => !getIntegration(t))).toEqual([]);
    expect(listed.filter((t, n) => listed.indexOf(t) !== n)).toEqual([]);
  });

  it("only allowlist integrations that still lack one", () => {
    // An allowlisted integration whose module exports a function a test uses has one: list it in PARSER_TESTS.
    const tested = [...WITHOUT_PARSER_TEST].filter((t) => Object.entries(moduleExports(t)).some(([name, v]) => typeof v === "function" && usedByATest(name)));
    expect(tested).toEqual([]);
  });
});
