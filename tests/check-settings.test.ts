import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import YAML from "yaml";
import { MASK, settingsSchema } from "@/lib/config/schema";
import { filePath, invalidate, readRaw } from "@/lib/config/load";
import { maskRaw } from "@/lib/config/sanitize";
import { checkSettings, fieldIssues, placeOf, REENTER } from "@/lib/config/checkSettings";
import { errorText, issueLine, issuesText } from "@/lib/config/issues";
import { RequestError } from "@/lib/fetcher";
import { translator } from "@/i18n";
import { writeConfig } from "@/lib/config/write";
import { getIntegration } from "@/integrations";
import { getCheck } from "@/lib/checks";
import { getInfoWidget } from "@/info";
import { missingField } from "@/integrations/fields";
import { ALERT_CHANNEL_DEFS } from "@/lib/alertChannels";

// One check of edited settings for every kind of typed record (integrations, status checks, info
// widgets, alert channels): masks restored, env placeholders filled in, the definition's schema,
// and the same errors per field. The write path runs it on new or edited records only.

vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  viewer: async () => ({ user: { id: 1, username: "root", role: "admin" }, role: "admin", groups: [], permissions: [] }),
}));
const { POST: importPOST } = await import("@/app/api/config/import/route");

const fileText = (f: "services" | "widgets") => (fs.existsSync(filePath(f)) ? fs.readFileSync(filePath(f), "utf8") : "");
const setFile = (f: "services" | "widgets", text: string) => {
  readRaw(f);
  fs.writeFileSync(filePath(f), text, "utf8");
  invalidate();
};

describe("checkSettings, the same for every kind of definition", () => {
  // Each kind: its schema, valid settings, settings missing a required value (and the field the
  // error is filed under), and a value masked as secrets are. Alert channels' settings are paths under
  // `alerts`, so their schema is the settings schema.
  const kinds = [
    { kind: "integration", schema: getIntegration("portainer")!.schema, good: { type: "portainer", url: "http://pt:9000", key: "k" }, bad: { type: "portainer", url: "http://pt:9000" }, field: "key", secret: { key: MASK } },
    { kind: "status check", schema: getCheck("tcp")!.schema, good: { type: "tcp", host: "10.0.0.5", port: 22 }, bad: { type: "tcp", port: 22 }, field: "host", secret: { port: MASK } },
    { kind: "info widget", schema: getInfoWidget("weather")!.schema, good: { type: "weather", latitude: 48.85, longitude: 2.35 }, bad: { type: "weather", longitude: 2.35 }, field: "latitude", secret: { latitude: MASK } },
    { kind: "alert channel", schema: settingsSchema, good: { alerts: { discord: "https://discord/hook" } }, bad: { alerts: { email: { host: "smtp", to: "me@x.y" } } }, field: "alerts", secret: { alerts: { discord: MASK } } },
  ];

  it("covers every alert channel: their fields are settings paths under alerts", () => {
    expect(ALERT_CHANNEL_DEFS.every((c) => c.fields.every((f) => f.key.startsWith("alerts.")))).toBe(true);
  });

  it.each(kinds)("$kind: valid settings parse, a missing one is named per field, a mask with nothing saved asks again", ({ schema, good, bad, field, secret }) => {
    expect(checkSettings(good, schema)).toMatchObject({ ok: true });
    expect(checkSettings(bad, schema)).toEqual({ ok: false, errors: { [field]: "Required" } });
    expect(checkSettings({ ...good, ...secret }, schema)).toEqual({ ok: false, errors: { [Object.keys(secret)[0]]: REENTER } });
    // The saved counterpart gives the mask back.
    expect(checkSettings({ ...good, ...secret }, schema, good)).toMatchObject({ ok: true });
  });

  it("fills env placeholders before the schema reads them", () => {
    process.env.HOMEPAGE_VAR_CS_PORT = "2222";
    expect(checkSettings({ type: "tcp", host: "h", port: "{{HOMEPAGE_VAR_CS_PORT}}" }, getCheck("tcp")!.schema)).toEqual({
      ok: true,
      value: { type: "tcp", host: "h", port: 2222 },
    });
  });

});

describe("where a problem is, in the user's words", () => {
  const en = translator("en");
  const services = [{ name: "Infra", services: [{ name: "NAS", ping: { type: "tcp", host: "nas" } }, { name: "Sonarr", widget: { type: "portainer", url: "x" } }] }];

  it("names groups and services, a status check and the form's field labels", () => {
    expect(placeOf("services", services, [0, "services", 1, "widget", "key"])).toEqual({ where: ["Infra", "Sonarr"], key: "key", field: "API key" });
    expect(placeOf("services", services, [0, "services", 0, "ping", "port"])).toEqual({ where: ["Infra", "NAS"], record: "Status check", key: "port", field: "Port" });
    expect(placeOf("widgets", [{ type: "weather" }], [0, "latitude"])).toEqual({ where: [], record: "Weather", key: "latitude", field: "Latitude" });
    // What no form shows stays a path; an unnamed item is numbered.
    expect(placeOf("services", [{ services: [{}] }], [0, "services", 0, "href"])).toEqual({ where: ["#1", "#1"], key: "href", field: "href" });
    expect(placeOf("settings", {}, ["alerts", "email", "port"])).toEqual({ where: [], key: "alerts", field: "alerts.email.port" });
  });

  it("puts errors about the whole record on the record, as a line without a field", () => {
    const [issue] = fieldIssues({ "": "Unknown integration" }, "services", services, [0, "services", 1, "widget"]);
    expect(issueLine(issue, en)).toBe("Infra › Sonarr: Unknown integration");
    expect(issueLine({ where: [], message: "Required" }, en)).toBe("Required");
  });

  it("words them in the page's language: labels and messages translated, the user's names as written", () => {
    const issues = fieldIssues({ port: "Required", host: REENTER }, "services", services, [0, "services", 0, "ping"]);
    expect(issuesText(issues, en, "; ")).toBe(`Infra › NAS › Status check › Port: Required; Infra › NAS › Status check › Host: ${REENTER}`);
    const fr = translator("fr");
    expect(issueLine(issues[0], fr)).toBe(`Infra › NAS › ${fr("Status check")} › ${fr("Port")}: ${fr("Required")}`);
    expect(issueLine(issues[0], fr)).not.toContain("Required");
    // A refused request carries them; without them its message is shown.
    expect(errorText(new RequestError("Infra › NAS…", issues), fr)).toBe(issuesText(issues, fr));
    expect(errorText(new Error("HTTP 500"), fr)).toBe("HTTP 500");
  });
});

describe("the write path checks every new or edited typed record", () => {
  const group = (services: unknown[]) => [{ name: "Infra", services }];
  const badPortainer = { type: "portainer", url: "not a url" };

  it("refuses a raw services.yaml save with a bad new integration config", () => {
    setFile("services", "- name: Infra\n  services:\n    - name: NAS\n");
    const before = fileText("services");
    const r = writeConfig("services", group([{ name: "NAS" }, { name: "PT", widget: badPortainer }]));
    expect(r).toMatchObject({ ok: false, error: "Infra › PT › URL: Not a full URL (e.g. http://host:8080); Infra › PT › API key: Required" });
    expect(!r.ok && r.issues.map((i) => i.key)).toEqual(["url", "key"]);
    expect(fileText("services")).toBe(before);
  });

  it("doesn't let the same bad config, already in the file, block a reorder", () => {
    setFile("services", "- name: Infra\n  services:\n    - name: PT\n      widget: { type: portainer, url: not a url }\n    - name: NAS\n");
    expect(writeConfig("services", group([{ name: "NAS" }, { name: "PT", widget: badPortainer }]))).toEqual({ ok: true });
    expect(YAML.parse(fileText("services"))[0].services.map((s: { name: string }) => s.name)).toEqual(["NAS", "PT"]);
    // Editing it is checked again.
    expect(writeConfig("services", group([{ name: "NAS" }, { name: "PT", widget: { ...badPortainer, key: "k" } }])).ok).toBe(false);
  });

  it("refuses a bad new status check, in the same format", () => {
    setFile("services", "- name: Infra\n  services:\n    - name: NAS\n");
    const before = fileText("services");
    expect(writeConfig("services", group([{ name: "NAS", ping: { type: "tcp", host: "nas" } }]))).toMatchObject({ ok: false, error: "Infra › NAS › Status check › Port: Required" });
    expect(fileText("services")).toBe(before);
    expect(writeConfig("services", group([{ name: "NAS", ping: { type: "tcp", host: "nas", port: 22 } }]))).toEqual({ ok: true });
  });

  it("leaves a field holding an env placeholder to where the config runs (an imported Homepage config)", () => {
    setFile("services", "[]\n");
    delete process.env.HOMEPAGE_VAR_CS_UNSET;
    const pt = { type: "portainer", url: "http://pt:9000", key: "{{HOMEPAGE_VAR_CS_UNSET}}" };
    expect(writeConfig("services", group([{ name: "PT", widget: pt }]))).toEqual({ ok: true });
    // Other fields are still judged.
    expect(writeConfig("services", group([{ name: "PT", widget: { ...pt, url: "nope" } }]))).toMatchObject({ ok: false, error: "Infra › PT › URL: Not a full URL (e.g. http://host:8080)" });
  });

  it("skips unknown types (the tile says so)", () => {
    setFile("services", "[]\n");
    expect(writeConfig("services", group([{ name: "X", widget: { type: "not-an-integration", anything: 1 } }]))).toEqual({ ok: true });
  });

  it("asks to re-enter an optional secret that can't follow a changed host, and leaves the file alone", () => {
    setFile("widgets", "[]\n");
    const glances = { type: "glances", url: "http://nas:61208", password: "hunter2" };
    expect(writeConfig("widgets", [glances])).toEqual({ ok: true });
    const before = fileText("widgets");
    const [masked] = maskRaw("widgets", YAML.parse(before)) as Record<string, unknown>[];
    expect(masked.password).toBe(MASK);
    const r = writeConfig("widgets", [{ ...masked, url: "http://nas.lan:61208" }]);
    expect(r).toMatchObject({ ok: false, error: `Remote host (Glances) › Password: ${REENTER}` });
    expect(fileText("widgets")).toBe(before);
    // Typed again, it saves.
    expect(writeConfig("widgets", [{ ...masked, url: "http://nas.lan:61208", password: "hunter3" }])).toEqual({ ok: true });
  });

  it("asks to re-enter a masked value with nothing saved anywhere in a file, instead of dropping it", () => {
    setFile("services", "[]\n");
    const before = fileText("services");
    const r = writeConfig("services", group([{ name: "X", widget: { type: "not-an-integration", token: MASK } }]));
    expect(r).toMatchObject({ ok: false, error: `Infra › X › token: ${REENTER}` });
    expect(fileText("services")).toBe(before);
  });
});

describe("import", () => {
  const post = (body: unknown) =>
    importPOST(new Request("http://localhost/api/config/import", { method: "POST", headers: { host: "localhost" }, body: JSON.stringify(body) }));

  it("checks every file before writing any: a half-valid import writes nothing", async () => {
    setFile("services", "- name: Old\n  services: []\n");
    // Merged with what's there: an existing widget the file schema refuses fails the last file.
    setFile("widgets", "- label: no type\n");
    const services = fileText("services");
    const widgets = fileText("widgets");
    const res = await post({
      commit: true,
      mode: "merge",
      files: {
        services: "- Media:\n    - Plex:\n        href: http://plex:32400\n",
        widgets: "- openmeteo:\n    latitude: 48.85\n    longitude: 2.35\n",
      },
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe("widgets.yaml: Info widget › type: Required");
    expect(body.issues).toEqual([{ where: ["widgets.yaml"], record: "Info widget", key: "type", field: "type", message: "Required" }]);
    expect(fileText("services")).toBe(services);
    expect(fileText("widgets")).toBe(widgets);
  });

  it("doesn't hold converted records to their definitions: the warnings say what to fill in", async () => {
    setFile("services", "[]\n");
    const res = await post({
      commit: true,
      mode: "replace",
      files: { services: "- Net:\n    - UniFi:\n        widget:\n          type: unifi\n          url: https://unifi.lan\n          key: abc\n" },
    });
    expect(res.status).toBe(200);
    expect((await res.json()).warnings.join(" ")).toMatch(/username\/password/);
    expect(YAML.parse(fileText("services"))[0].services[0].widget.type).toBe("unifi");
  });
});

describe("the dialogs' required-fields check", () => {
  it("names the first required field left empty, by dot path", () => {
    const fields = [
      { key: "name", label: "Name", required: true },
      { key: "alerts.email.host", label: "SMTP server", required: true },
      { key: "note", label: "Note" },
    ];
    expect(missingField(fields, { name: "x", alerts: { email: { host: "smtp" } } })).toBeUndefined();
    expect(missingField(fields, { name: "", alerts: { email: { host: "smtp" } } })?.key).toBe("name");
    expect(missingField(fields, { name: "x", alerts: {} })?.key).toBe("alerts.email.host");
  });
});
