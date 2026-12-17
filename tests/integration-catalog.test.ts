import { describe, expect, it } from "vitest";
import { integrationCatalog } from "@/integrations";
import { byCategory, dockerLabels, imagesFor, keywordsOf, search, suggest } from "@/integrations/catalog";
import { CATEGORIES } from "@/integrations/types";
import { translator } from "@/i18n";

// The catalog over the real registry: what people type and what their services look like.
const list = integrationCatalog();
const types = (q: string, t?: (s: string) => string) => search(q, list, t).map((i) => i.type);
const top = (...args: Parameters<typeof suggest>) => suggest(...args)[0];

describe("integration search", () => {
  it("finds integrations by alias and product name", () => {
    expect(types("sonarr")[0]).toBe("arr");
    expect(types("emby")[0]).toBe("jellyfin");
    expect(types("forgejo")[0]).toBe("gitea");
    expect(types("Pi-hole")[0]).toBe("pihole");
    expect(types("radar")[0]).toBe("arr");
  });

  it("lists a category's integrations for its name, names first", () => {
    const found = types("downloads");
    expect(found.slice(0, 4).sort()).toEqual(["arr", "qbittorrent", "sabnzbd", "transmission"]);
  });

  it("ranks name and alias matches above description matches", () => {
    // "uptime" is in Uptime Kuma's name and in other tiles' descriptions.
    const found = types("uptime");
    expect(found[0]).toBe("uptimekuma");
    expect(found.length).toBeGreaterThan(1);
  });

  it("matches the translated label and category too", () => {
    const fr = translator("fr");
    expect(types("téléchargements", fr).slice(0, 4).sort()).toEqual(["arr", "qbittorrent", "sabnzbd", "transmission"]);
    expect(types("conteneur docker", fr)[0]).toBe("docker");
  });

  it("returns nothing for a query nothing matches", () => {
    expect(types("zzqx")).toEqual([]);
  });

  it("returns everything grouped by category for an empty query", () => {
    const all = search("  ", list);
    expect(all).toHaveLength(list.length);
    const order = all.map((i) => CATEGORIES.indexOf(i.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(byCategory(list).map((g) => g.category)).toEqual(CATEGORIES.filter((c) => list.some((i) => i.category === c)));
  });

  it("gives the palette words that find a service through its integration", () => {
    const words = keywordsOf(list.find((i) => i.type === "arr")!);
    expect(words).toContain("Sonarr");
    expect(words).toContain("downloads");
  });
});

describe("integration suggestions", () => {
  it("guesses from the link's port", () => {
    expect(top({ href: "http://nas:8096" }, list)).toMatchObject({ type: "jellyfin", reason: { kind: "port", port: 8096 } });
    expect(top({ href: "https://pve.lan:8006" }, list)?.type).toBe("proxmox");
  });

  it("guesses from a word of the link: the host or a reverse-proxy path", () => {
    expect(top({ href: "https://sonarr.home.example" }, list)).toMatchObject({ type: "arr", reason: { kind: "address", word: "sonarr" } });
    expect(top({ href: "https://media.example/jellyseerr/" }, list)?.type).toBe("overseerr");
  });

  it("guesses from a Docker image, registry and tag included", () => {
    expect(top({}, list, { images: ["lscr.io/linuxserver/sonarr:latest"] })).toMatchObject({ type: "arr", reason: { kind: "image" } });
    expect(top({}, list, { images: ["ghcr.io/home-assistant/home-assistant:stable"] })?.type).toBe("homeassistant");
    expect(top({}, list, { images: ["louislam/uptime-kuma@sha256:abc"] })?.type).toBe("uptimekuma");
  });

  it("guesses from the name and the icon", () => {
    expect(top({ name: "Pi-hole" }, list)).toMatchObject({ type: "pihole", reason: { kind: "name" } });
    expect(top({ name: "My Radarr" }, list)?.type).toBe("arr");
    expect(top({ icon: "mdi-docker" }, list)?.type).toBe("docker");
    expect(top({ icon: "home-assistant" }, list)?.type).toBe("homeassistant");
  });

  it("lets agreeing hints win over a lone one", () => {
    // nas is Synology's alias, 8096 Jellyfin's port; the name settles it.
    expect(top({ name: "Jellyfin", href: "http://nas:8096" }, list)?.type).toBe("jellyfin");
    expect(suggest({ name: "Jellyfin", href: "http://nas:8096" }, list)[0].reason.kind).toBe("port");
  });

  it("stays quiet on weak or no hints", () => {
    expect(suggest({}, list)).toEqual([]);
    expect(suggest({ name: "My thing", href: "http://192.168.1.5:8080" }, list)).toEqual([]);
    expect(suggest({ href: "not a url ::" }, list)).toEqual([]);
  });

  it("finds the images of the containers that look like the service", () => {
    const containers = [
      { name: "sonarr", image: "lscr.io/linuxserver/sonarr" },
      { name: "Plex", container: "plex-server", image: "plexinc/pms-docker" },
      { name: "other" },
    ];
    expect(imagesFor({ name: "Sonarr" }, containers)).toEqual(["lscr.io/linuxserver/sonarr"]);
    expect(imagesFor({ name: "Media", container: "plex-server" }, containers)).toEqual(["plexinc/pms-docker"]);
    expect(imagesFor({ name: "Other" }, containers)).toEqual([]);
  });

  it("writes the labels a container needs for an integration", () => {
    expect(dockerLabels(list.find((i) => i.type === "arr")!)).toEqual([
      "dashboard.widget.type: arr",
      "dashboard.widget.app: sonarr",
      expect.stringMatching(/^dashboard\.widget\.url: http/),
      'dashboard.widget.key: "{{HOMEPAGE_VAR_ARR_KEY}}"',
    ]);
  });
});
