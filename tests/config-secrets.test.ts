import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { MASK } from "@/lib/config/schema";
import { restoreSecrets, unresolvedSecrets } from "@/lib/config/secrets";
import { patchYaml } from "@/lib/config/write";
import { getIntegration } from "@/integrations";

// One rule for putting masked secrets back, whether the editor saves or tests a connection.

describe("restoreSecrets", () => {
  it("takes the saved value at the same place", () => {
    expect(restoreSecrets({ type: "pihole", url: "http://pi", key: MASK }, { type: "pihole", url: "http://old", key: "s3cret" })).toEqual({
      type: "pihole",
      url: "http://pi",
      key: "s3cret",
    });
  });

  it("never moves a secret to another integration", () => {
    const out = restoreSecrets({ type: "adguard", key: MASK }, { type: "pihole", key: "s3cret" }) as Record<string, unknown>;
    expect(out.key).toBe(MASK);
    expect(unresolvedSecrets(out)).toEqual(["key"]);
  });

  it("matches list items by their original name, not their position", () => {
    const saved = [
      { name: "A", widget: { type: "x", key: "a-key" } },
      { name: "B", widget: { type: "x", key: "b-key" } },
    ];
    const edited = [
      { _orig: "B", name: "B renamed", widget: { type: "x", key: MASK } },
      { _orig: "A", name: "A", widget: { type: "x", key: MASK } },
    ];
    expect((restoreSecrets(edited, saved) as { widget: { key: string } }[]).map((s) => s.widget.key)).toEqual(["b-key", "a-key"]);
  });

  it("leaves a mask with nothing saved behind it, and saving then drops that key", () => {
    const text = YAML.stringify([{ name: "G", services: [{ name: "S", widget: { type: "pihole", url: "http://pi" } }] }]);
    const edited = [{ name: "G", services: [{ name: "S", widget: { type: "pihole", url: "http://pi", key: MASK } }] }];
    expect(YAML.parse(patchYaml(text, edited))[0].services[0].widget).toEqual({ type: "pihole", url: "http://pi" });
  });

  it("drops a secret on save when the widget changed integration", () => {
    const text = YAML.stringify([{ name: "G", services: [{ name: "S", widget: { type: "pihole", url: "http://pi", key: "s3cret" } }] }]);
    const edited = [{ name: "G", services: [{ name: "S", widget: { type: "adguard", url: "http://pi", key: MASK } }] }];
    expect(patchYaml(text, edited)).not.toContain("s3cret");
  });
});

describe("forms completed from the schema", () => {
  it("shows a switch on when the schema turns it on by default", () => {
    expect(getIntegration("unifi")!.fields.find((f) => f.key === "insecure")?.default).toBe(true);
    expect(getIntegration("pihole")!.fields.find((f) => f.key === "insecure")?.default).toBeUndefined();
  });

  it("marks required what the schema requires, and only that", () => {
    const required = (type: string) => getIntegration(type)!.fields.filter((f) => f.required).map((f) => f.key);
    expect(required("proxmox")).toEqual(["url", "username", "password"]);
    expect(required("pihole")).toEqual(["url"]);
  });

  it("takes a select's options from the schema's enum", () => {
    expect(getIntegration("arr")!.fields.find((f) => f.key === "app")?.options).toEqual(["sonarr", "radarr", "lidarr", "readarr", "prowlarr"]);
  });
});
