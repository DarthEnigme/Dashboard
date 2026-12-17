import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { servicesFileSchema } from "@/lib/config/schema";
import {
  baseCols,
  ceilHeight,
  colsForWidth,
  resizeTile,
  resolveTile,
  rowSpan,
  rubberBand,
  settleTile,
  snapHeight,
  tileShape,
  tileSpans,
  toSizeConfig,
} from "@/lib/config/tileSize";

describe("tile size config", () => {
  const parse = (size: string) =>
    servicesFileSchema.safeParse(YAML.parse(`- name: G\n  services:\n    - name: S\n      size: ${size}\n`));

  it("accepts the presets and { cols, height }", () => {
    for (const s of ["small", "wide", "tall", "large", "{ cols: 4, height: fit }", "{ cols: 6, height: 240 }", "{ cols: 12 }", "{ height: 160 }"]) {
      expect(parse(s).success, s).toBe(true);
    }
  });

  it("rejects bad sizes", () => {
    for (const s of ["huge", "{ cols: 0 }", "{ cols: 13 }", "{ cols: 4.5 }", "{ height: 20 }", "{ height: 5000 }", "{ height: auto }", "{ cols: 4, width: 2 }"]) {
      expect(parse(s).success, s).toBe(false);
    }
  });
});

describe("baseCols", () => {
  it("turns tiles per row into a default width of 12", () => {
    expect(baseCols()).toBe(3);
    expect([1, 2, 3, 4, 6, 8].map(baseCols)).toEqual([12, 6, 4, 3, 2, 2]);
    expect(baseCols(5)).toBe(2);
  });
});

describe("resolveTile", () => {
  it("maps the presets relative to the default width", () => {
    expect(resolveTile(undefined, 3)).toEqual({ cols: 3, height: "fit", full: false });
    expect(resolveTile("small", 4)).toEqual({ cols: 4, height: "fit", full: false });
    expect(resolveTile("wide", 3)).toEqual({ cols: 6, height: "fit", full: false });
    expect(resolveTile("tall", 3)).toEqual({ cols: 3, height: "fit", full: true });
    expect(resolveTile("large", 4)).toEqual({ cols: 8, height: "fit", full: true });
    expect(resolveTile("wide", 12)).toEqual({ cols: 12, height: "fit", full: false });
  });

  it("reads { cols, height }, snapping heights to 8px rows", () => {
    expect(resolveTile({ cols: 4, height: "fit" }, 3)).toEqual({ cols: 4, height: "fit", full: false });
    expect(resolveTile({ cols: 6, height: 243 }, 3)).toEqual({ cols: 6, height: 240, full: true });
    expect(resolveTile({ height: 160 }, 4)).toEqual({ cols: 4, height: 160, full: true });
  });

  it("falls back to the default for anything invalid", () => {
    expect(resolveTile("huge", 3)).toEqual({ cols: 3, height: "fit", full: false });
    expect(resolveTile({ cols: 40 }, 3)).toEqual({ cols: 3, height: "fit", full: false });
  });
});

describe("tileShape", () => {
  it("gives the content level of the old presets", () => {
    expect(["small", "wide", "tall", "large"].map((s) => tileShape(resolveTile(s, 3), 3))).toEqual(["small", "wide", "tall", "large"]);
    expect(tileShape({ cols: 5, height: "fit", full: false }, 3)).toBe("small");
    expect(tileShape({ cols: 4, height: 200, full: true }, 3)).toBe("tall");
    expect(tileShape({ cols: 12, height: 200, full: true }, 3)).toBe("large");
    // One tile per row: every tile is the default width.
    expect(tileShape(resolveTile("wide", 12), 12)).toBe("small");
  });
});

describe("resizeTile", () => {
  it("shows the full content at a fixed height and the normal content when fitted", () => {
    const small = resolveTile("small", 3);
    expect(resizeTile(small, { cols: 5 })).toEqual({ cols: 5, height: "fit", full: false });
    expect(resizeTile(small, { height: 203 })).toEqual({ cols: 3, height: 200, full: true });
    expect(resizeTile({ cols: 3, height: 200, full: true }, { height: "fit" })).toEqual({ cols: 3, height: "fit", full: false });
  });

  it("keeps a tall tile tall while only its width changes", () => {
    expect(resizeTile(resolveTile("tall", 3), { cols: 5 })).toEqual({ cols: 5, height: "fit", full: true });
  });

  it("clamps widths and heights", () => {
    const t = resolveTile(undefined, 3);
    expect(resizeTile(t, { cols: 20 }).cols).toBe(12);
    expect(resizeTile(t, { height: 10 }).height).toBe(80);
    expect(resizeTile(t, { height: 4000 }).height).toBe(960);
  });
});

describe("toSizeConfig and settleTile", () => {
  it("writes presets where they fit and nothing for the default", () => {
    expect(toSizeConfig(resolveTile(undefined, 3), 3)).toBeUndefined();
    for (const s of ["wide", "tall", "large"]) expect(toSizeConfig(resolveTile(s, 4), 4)).toBe(s);
  });

  it("writes { cols, height } otherwise", () => {
    expect(toSizeConfig({ cols: 5, height: "fit", full: false }, 3)).toEqual({ cols: 5, height: "fit" });
    expect(toSizeConfig({ cols: 3, height: 240, full: true }, 3)).toEqual({ cols: 3, height: 240 });
  });

  it("round-trips through resolveTile", () => {
    for (const t of [
      { cols: 5, height: "fit" as const, full: false },
      { cols: 6, height: 320, full: true },
      resolveTile("large", 3),
    ]) {
      expect(resolveTile(toSizeConfig(t, 3), 3)).toEqual(t);
    }
  });

  it("fixes the height of a tall tile moved to a width no preset has", () => {
    const tall = resizeTile(resolveTile("tall", 3), { cols: 5 });
    expect(settleTile(tall, 3, 301)).toEqual({ cols: 5, height: 304, full: true });
    expect(settleTile(resolveTile("tall", 3), 3, 301)).toEqual(resolveTile("tall", 3));
    expect(settleTile(resolveTile("small", 3), 3, 301)).toEqual(resolveTile("small", 3));
  });
});

describe("grid maths", () => {
  it("snaps heights to rows", () => {
    expect(snapHeight(243)).toBe(240);
    expect(snapHeight(244)).toBe(248);
    expect(ceilHeight(241)).toBe(248);
    expect(ceilHeight(10)).toBe(80);
    expect(rowSpan(240)).toBe(32);
    expect(rowSpan(241)).toBe(33);
  });

  it("spans fewer columns on tablets and phones", () => {
    expect(tileSpans(3)).toEqual({ lg: 3, md: 2, sm: 1 });
    expect(tileSpans(6)).toEqual({ lg: 6, md: 3, sm: 2 });
    expect(tileSpans(12)).toEqual({ lg: 12, md: 6, sm: 2 });
    expect(tileSpans(1)).toEqual({ lg: 1, md: 1, sm: 1 });
  });

  it("finds the nearest width in columns", () => {
    // 12 columns of 80px with 16px gaps.
    expect(colsForWidth(80 * 4 + 16 * 3, 80, 12)).toBe(4);
    expect(colsForWidth(80 * 4 + 16 * 3 + 30, 80, 12)).toBe(4);
    expect(colsForWidth(80 * 4 + 16 * 3 + 60, 80, 12)).toBe(5);
    expect(colsForWidth(10, 80, 12)).toBe(2);
    expect(colsForWidth(5000, 80, 12)).toBe(12);
    // 6 columns: each counts twice.
    expect(colsForWidth(176 * 2 + 16, 176, 6)).toBe(4);
  });

  it("stretches past a limit with growing resistance", () => {
    expect(rubberBand(150, 100, 200)).toBe(150);
    const a = rubberBand(220, 100, 200);
    const b = rubberBand(400, 100, 200);
    expect(a).toBeGreaterThan(200);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(236);
    // Each px past the limit moves the edge less than a px, and less the further it goes.
    expect(a - 200).toBeLessThan(20);
    expect(b - a).toBeLessThan(400 - 220);
    expect(rubberBand(0, 100, 200)).toBeLessThan(100);
    expect(rubberBand(-1000, 100, 200)).toBeGreaterThan(64);
  });
});
