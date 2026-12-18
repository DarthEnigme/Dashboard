import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { MASK } from "@/lib/config/schema";
import { restoreSecrets, unresolvedSecrets } from "@/lib/config/secrets";
import { patchYaml } from "@/lib/config/write";
import { getIntegration } from "@/integrations";

// One rule for putting masked secrets back, whether the editor saves or tests a connection.

describe("restoreSecrets", () => {
  it("takes the saved value at the same place", () => {
    expect(restoreSecrets({ type: "pihole", url: "https://pi/admin", key: MASK }, { type: "pihole", url: "http://pi", key: "s3cret" })).toEqual({
      type: "pihole",
      url: "https://pi/admin",
      key: "s3cret",
    });
  });

  it("never sends a saved secret to another host (Test connection or Save)", () => {
    const saved = { type: "pihole", url: "http://pi:8080", key: "s3cret" };
    for (const url of ["http://evil:8080", "http://pi:9090", "not a url"]) {
      const out = restoreSecrets({ type: "pihole", url, key: MASK }, saved) as Record<string, unknown>;
      expect(unresolvedSecrets(out)).toEqual(["key"]);
    }
    // The scheme and path may change: the key stays with the same host and port.
    expect(restoreSecrets({ type: "pihole", url: "https://PI:8080/x", key: MASK }, saved)).toMatchObject({ key: "s3cret" });
    // Hosts given without a URL (SNMP, Minecraft) count too.
    expect(unresolvedSecrets(restoreSecrets({ type: "snmp", host: "10.0.0.9", community: MASK }, { type: "snmp", host: "10.0.0.2", community: "c" }) as Record<string, unknown>)).toEqual(["community"]);
    const text = YAML.stringify([{ name: "G", services: [{ name: "S", widget: saved }] }]);
    expect(patchYaml(text, [{ name: "G", services: [{ name: "S", widget: { ...saved, url: "http://evil:8080", key: MASK } }] }])).not.toContain("s3cret");
  });

  it("keeps settings secrets when a settings URL changes (no integration type there)", () => {
    expect(restoreSecrets({ oidc: { url: "https://new-idp", clientSecret: MASK } }, { oidc: { url: "https://old-idp", clientSecret: "cs" } })).toEqual({
      oidc: { url: "https://new-idp", clientSecret: "cs" },
    });
  });

  it("keeps a moved tile's secrets when it lands in another group", () => {
    const saved = [
      { name: "G1", services: [{ name: "S", widget: { type: "pihole", url: "http://pi", password: "pw" } }] },
      { name: "G2", services: [] },
    ];
    const edited = [
      { _orig: "G1", name: "G1", services: [] },
      { _orig: "G2", name: "G2", services: [{ _orig: "S", name: "S", widget: { type: "pihole", url: "http://pi", password: MASK } }] },
    ];
    expect((restoreSecrets(edited, saved) as typeof saved)[1].services[0].widget.password).toBe("pw");
    expect(YAML.parse(patchYaml(YAML.stringify(saved), edited))[1].services[0].widget.password).toBe("pw");
  });

  it("doesn't guess when the moved tile's name is in several groups", () => {
    const saved = [
      { name: "G1", services: [{ name: "Plex", widget: { type: "plex", url: "http://p1", key: "k1" } }] },
      { name: "G2", services: [{ name: "Plex", widget: { type: "plex", url: "http://p1", key: "k2" } }] },
      { name: "G3", services: [] },
    ];
    const edited = [
      { _orig: "G1", name: "G1", services: [] },
      { _orig: "G2", name: "G2", services: [{ _orig: "Plex", name: "Plex", widget: { type: "plex", url: "http://p1", key: MASK } }] },
      { _orig: "G3", name: "G3", services: [{ _orig: "Plex", name: "Plex", widget: { type: "plex", url: "http://p1", key: MASK } }] },
    ];
    const out = restoreSecrets(edited, saved) as typeof saved;
    expect(out[1].services[0].widget.key).toBe("k2"); // its own group still has it
    expect(out[2].services[0].widget.key).toBe(MASK);
  });

  it("doesn't hand a deleted nameless item's secret to the next one", () => {
    const saved = { sources: [{ type: "sonarr", url: "http://a", key: "a-key" }, { type: "sonarr", url: "http://b", key: "b-key" }] };
    // A deleted: B is now first.
    const out = restoreSecrets({ sources: [{ type: "sonarr", url: "http://b", key: MASK }] }, saved) as typeof saved;
    expect(out.sources[0].key).toBe("b-key");
    // Same position, other integration: nothing to take.
    const swapped = restoreSecrets({ sources: [{ type: "radarr", url: "http://a", key: MASK }] }, saved) as typeof saved;
    expect(swapped.sources[0].key).toBe(MASK);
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

  it("leaves a mask with nothing saved behind it, for the save to refuse (write.ts)", () => {
    const text = YAML.stringify([{ name: "G", services: [{ name: "S", widget: { type: "pihole", url: "http://pi" } }] }]);
    const edited = [{ name: "G", services: [{ name: "S", widget: { type: "pihole", url: "http://pi", key: MASK } }] }];
    expect(YAML.parse(patchYaml(text, edited))[0].services[0].widget).toEqual({ type: "pihole", url: "http://pi", key: MASK });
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
