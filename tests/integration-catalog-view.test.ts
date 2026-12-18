import { describe, expect, it } from "vitest";
import { integrationCatalog } from "@/integrations";
import { catalogView, filterCounts, noFilters, usageByType } from "@/integrations/catalogView";
import { CATEGORIES } from "@/integrations/types";
import { translator } from "@/i18n";

// Settings → Integrations over the real registry: search, the three filters, grouping and counts.
const list = integrationCatalog();
const usage = { arr: 2, pihole: 1, docker: 1 };
const types = (v: ReturnType<typeof catalogView>) => v.groups.flatMap((g) => g.items.map((i) => i.type));

describe("usageByType", () => {
  it("counts services per integration over every group, from the browser's or the file's config", () => {
    const groups = [
      { services: [{ widget: "arr" }, { widget: "arr" }, {}] },
      { services: [{ widget: { type: "pihole", url: "http://pi" } }, { widget: { type: "arr" } }, { widget: undefined }] },
    ];
    expect(usageByType(groups)).toEqual({ arr: 3, pihole: 1 });
    expect(usageByType([])).toEqual({});
  });
});

describe("catalogView", () => {
  it("shows every integration by category, in CATEGORIES order, with nothing on", () => {
    const v = catalogView(list, noFilters, usage);
    expect(v.shown).toBe(list.length);
    expect(v.total).toBe(list.length);
    const order = v.groups.map((g) => CATEGORIES.indexOf(g.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const g of v.groups) expect(g.items.every((i) => i.category === g.category)).toBe(true);
  });

  it("searches with the catalog's search, keeping the best match first in its category", () => {
    const v = catalogView(list, { ...noFilters, query: "emby" }, usage);
    expect(types(v)[0]).toBe("jellyfin");
    expect(v.shown).toBe(types(v).length);
    expect(v.total).toBe(list.length);
    // Translated labels match too.
    const fr = translator("fr");
    expect(types(catalogView(list, { ...noFilters, query: "téléchargements" }, usage, fr))).toContain("qbittorrent");
  });

  it("keeps the integrations in use", () => {
    expect(types(catalogView(list, { ...noFilters, inUse: true }, usage)).sort()).toEqual(["arr", "docker", "pihole"]);
    expect(catalogView(list, { ...noFilters, inUse: true }, {}).shown).toBe(0);
  });

  it("keeps the integrations with actions, and the stable ones", () => {
    const acting = catalogView(list, { ...noFilters, hasActions: true }, usage);
    expect(acting.shown).toBeGreaterThan(0);
    expect(types(acting)).toContain("docker");
    expect(acting.groups.flatMap((g) => g.items).every((i) => i.hasActions)).toBe(true);
    const stable = catalogView(list, { ...noFilters, stable: true }, usage);
    expect(stable.groups.flatMap((g) => g.items).every((i) => i.stability === "stable")).toBe(true);
    expect(stable.shown).toBeLessThan(list.length);
  });

  it("combines the search and the filters", () => {
    const v = catalogView(list, { query: "docker", inUse: true, hasActions: true, stable: false }, usage);
    expect(types(v)).toEqual(["docker"]);
    expect(catalogView(list, { query: "zzzz", inUse: false, hasActions: false, stable: false }, usage)).toMatchObject({ shown: 0, groups: [] });
  });
});

describe("filterCounts", () => {
  it("counts what each filter keeps on its own", () => {
    const c = filterCounts(list, usage);
    expect(c.inUse).toBe(3);
    expect(c.hasActions).toBe(list.filter((i) => i.hasActions).length);
    expect(c.stable).toBe(list.filter((i) => i.stability === "stable").length);
  });
});
