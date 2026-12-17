import { describe, expect, it } from "vitest";
import { integrationCatalog } from "@/integrations";
import { nameFrom, withIntegration } from "@/components/edit/serviceForm";
import { translator } from "@/i18n";

const info = (type: string) => integrationCatalog().find((i) => i.type === type)!;
const en = translator("en");

describe("picking an integration in the service form", () => {
  it("fills what is empty: URL from the link, icon and name from the integration", () => {
    expect(withIntegration({ name: "", href: "http://nas:8989" }, "arr", info("arr"), undefined, en)).toEqual({
      name: "Sonarr",
      href: "http://nas:8989",
      icon: "sonarr",
      widget: { type: "arr", app: "sonarr", url: "http://nas:8989" },
    });
  });

  it("keeps what is already there", () => {
    const s = { name: "Shows", href: "http://nas:8989", icon: "mdi-tv" };
    const saved = { type: "arr", app: "radarr", url: "http://other:7878", key: "k" };
    expect(withIntegration(s, "arr", info("arr"), saved, en)).toEqual({ ...s, widget: saved });
  });

  it("brings back the saved settings only for the saved type, and clears for none", () => {
    const saved = { type: "pihole", url: "http://pi", key: "x" };
    expect(withIntegration({ name: "DNS" }, "adguard", info("adguard"), saved, en).widget).toEqual({ type: "adguard" });
    expect(withIntegration({ name: "DNS" }, "pihole", info("pihole"), saved, en).widget).toBe(saved);
    expect(withIntegration({ name: "DNS", widget: saved }, "", undefined, saved, en).widget).toBeUndefined();
  });

  it("doesn't put the link into integrations without a URL", () => {
    expect(withIntegration({ name: "", href: "http://host" }, "docker", info("docker"), undefined, en).widget).toEqual({ type: "docker" });
  });

  it("names a service after the integration's first product, in the page's language", () => {
    expect(nameFrom("Jellyfin / Emby")).toBe("Jellyfin");
    expect(nameFrom("SNMP (switches, NAS, printers, UPS…)")).toBe("SNMP");
    expect(withIntegration({ name: " " }, "docker", info("docker"), undefined, translator("fr")).name).toBe("Conteneur Docker");
  });
});
