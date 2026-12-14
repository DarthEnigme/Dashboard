import { describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/config/schema";
import { changedFields, validateSettings } from "@/components/settings/validate";
import { parseThemeImport } from "@/components/settings/ThemeEditor";
import {
  contrastRatio,
  glowAmount,
  glowAttr,
  builtInThemes,
  gradientColors,
  lookPresets,
  paletteCss,
  resolveTheme,
  serverAccent,
  themeLook,
  themeVars,
  type CustomTheme,
} from "@/lib/theme";

const mint: CustomTheme = {
  id: "mint-paper",
  label: "Mint paper",
  base: "light",
  colors: { page: "#e8f5ee", surface: "#ffffff", fg: "#1f3b2d", accent: "#10b981" },
  style: "liquid",
  gradient: { base: "#e8f5ee", blobs: ["#10b981", "#a7f3d0", "#0ea5e9"] },
};

describe("hover glow", () => {
  it("reads numbers and the old levels", () => {
    expect(glowAmount("none")).toBe(0);
    expect(glowAmount("subtle")).toBe(50);
    expect(glowAmount("strong")).toBe(100);
    expect(glowAmount(35)).toBe(35);
    expect(glowAmount(140)).toBe(100);
    expect(glowAmount(undefined)).toBe(50);
  });

  it("maps to the data-glow levels the card styles switch on", () => {
    expect(glowAttr(0)).toBe("none");
    expect(glowAttr(40)).toBe("subtle");
    expect(glowAttr(75)).toBe("strong");
    expect(glowAttr("none")).toBe("none");
  });

  it("accepts both forms in settings.yaml", () => {
    expect(settingsSchema.parse({ glow: "strong" }).glow).toBe("strong");
    expect(settingsSchema.parse({ glow: 65 }).glow).toBe(65);
    expect(settingsSchema.safeParse({ glow: 150 }).success).toBe(false);
    expect(settingsSchema.safeParse({ glow: "blinding" }).success).toBe(false);
  });
});

describe("themes", () => {
  it("every look points at a real theme", () => {
    for (const l of lookPresets) expect(settingsSchema.safeParse({ theme: l.theme }).success, l.id).toBe(true);
  });

  it("validates theme names", () => {
    expect(settingsSchema.parse({ theme: "matcha" }).theme).toBe("matcha");
    expect(settingsSchema.parse({ theme: "stratosphere", mode: "light" })).toMatchObject({ theme: "stratosphere", mode: "light" });
    expect(settingsSchema.parse({ theme: "custom:mine" }).theme).toBe("custom:mine");
    expect(settingsSchema.safeParse({ theme: "neon-pink" }).success).toBe(false);
    expect(settingsSchema.safeParse({ mode: "dim" }).success).toBe(false);
  });

  it("reads older settings: removed themes become Violet Daybreak (or Matcha) in their mode", () => {
    const read = (v: object) => {
      const s = settingsSchema.parse(v);
      return [s.theme, s.mode];
    };
    expect(read({})).toEqual(["violet-daybreak", "dark"]);
    expect(read({ theme: "dark" })).toEqual(["violet-daybreak", "dark"]);
    expect(read({ theme: "light" })).toEqual(["violet-daybreak", "light"]);
    expect(read({ theme: "system" })).toEqual(["violet-daybreak", "system"]);
    for (const old of ["nord", "oled", "discord-onyx", "gruvbox"]) expect(read({ theme: old }), old).toEqual(["violet-daybreak", "dark"]);
    for (const old of ["sepia", "catppuccin-latte", "discord-light"]) expect(read({ theme: old }), old).toEqual(["violet-daybreak", "light"]);
    expect(read({ theme: "matcha-light" })).toEqual(["matcha", "light"]);
    // A mode already in the file wins.
    expect(read({ theme: "light", mode: "system" })).toEqual(["violet-daybreak", "system"]);
  });

  it("follows the theme's accent by default, and reads the old default accent as that", () => {
    expect(settingsSchema.parse({}).accent).toBe("theme");
    expect(settingsSchema.parse({ accent: "#8b5cf6" }).accent).toBe("theme");
    expect(settingsSchema.parse({ accent: "#8B5CF6" }).accent).toBe("theme");
    expect(settingsSchema.parse({ accent: "#123456" }).accent).toBe("#123456");
    expect(settingsSchema.parse({ accent: "auto" }).accent).toBe("auto");
    expect(settingsSchema.safeParse({ accent: "purple" }).success).toBe(false);
  });

  it("a theme brings its card style and gradient", () => {
    expect(themeLook("violet-daybreak")).toMatchObject({ style: "liquid", gradient: gradientColors["violet-daybreak"] });
    expect(themeLook("matcha")).toMatchObject({ style: "glass", gradient: gradientColors.matcha });
    expect(themeLook("custom:mint-paper", [mint])).toMatchObject({ style: "liquid", gradient: mint.gradient });
    // Older custom themes, without a style or gradient; ones that are gone and unknown names.
    const plain: CustomTheme = { id: "plain", label: "Plain", base: "dark", colors: mint.colors };
    expect(themeLook("custom:plain", [plain])).toMatchObject({ style: "glass", gradient: gradientColors.aurora });
    expect(themeLook("custom:gone", [mint])).toMatchObject({ style: "glass", gradient: gradientColors.aurora });
    expect(themeLook("nord")).toEqual(themeLook("violet-daybreak"));
    // Custom themes are drawn as they are, in any mode.
    expect(themeLook("custom:mint-paper", [mint]).wash).toEqual({ dark: 0, light: 0 });
  });

  it("validates custom themes", () => {
    expect(settingsSchema.parse({ customThemes: [mint] }).customThemes[0].label).toBe("Mint paper");
    expect(settingsSchema.safeParse({ customThemes: [mint, mint] }).success).toBe(false);
    expect(settingsSchema.safeParse({ customThemes: [{ ...mint, colors: { ...mint.colors, fg: "green" } }] }).success).toBe(false);
    expect(settingsSchema.safeParse({ customThemes: [{ ...mint, id: "Mint Paper" }] }).success).toBe(false);
    expect(settingsSchema.safeParse({ customThemes: [{ ...mint, style: "brutal" }] }).success).toBe(false);
  });

  it("resolves a theme in a mode; custom themes keep their own base", () => {
    const vd = builtInThemes["violet-daybreak"];
    expect(resolveTheme("violet-daybreak", "dark")).toEqual({ theme: "dark", palette: { label: "Violet Daybreak", base: "dark", colors: vd.dark } });
    expect(resolveTheme("violet-daybreak", "light")).toEqual({ theme: "light", palette: { label: "Violet Daybreak", base: "light", colors: vd.light } });
    // System: both palettes, the CSS picks one with the device.
    const sys = resolveTheme("violet-daybreak", "system");
    expect(sys.theme).toBe("system");
    expect([sys.palette.colors, sys.lightPalette?.colors]).toEqual([vd.dark, vd.light]);
    expect(resolveTheme("custom:mint-paper", "dark", [mint])).toEqual({ theme: "light", palette: mint });
    expect(resolveTheme("custom:gone", "light", [mint]).palette.label).toBe("Violet Daybreak");
    expect(resolveTheme("nope", "dark").palette.colors).toBe(vd.dark);
  });

  it("derives the full token set from a few colours, with the accent when it follows the theme", () => {
    const v = themeVars(mint);
    expect(v["--page"]).toBe("#e8f5ee");
    expect(v["--fg"]).toBe("#1f3b2d");
    expect(v["--glass"]).toBe("color-mix(in srgb, #ffffff 60%, transparent)");
    expect(v["--ok"]).toBeUndefined();
    expect(v["--accent"]).toBeUndefined();
    expect(themeVars(mint, true)["--accent"]).toBe("#10b981");
    const css = paletteCss({ theme: "light", palette: mint });
    expect(css).toContain(":root[data-palette]{--page:#e8f5ee;");
    expect(css).not.toContain("--accent");
    // System mode: the light palette (and its accent) when the device is light.
    const sys = paletteCss(resolveTheme("cruising", "system"), true);
    expect(sys).toContain(`:root[data-palette]{--page:${builtInThemes.cruising.dark.page};`);
    expect(sys).toContain(`@media (prefers-color-scheme: light){:root[data-palette]{--page:${builtInThemes.cruising.light.page};`);
    expect(sys).toContain(`--accent:${builtInThemes.cruising.dark.accent}`);
    expect(sys).toContain(`--accent:${builtInThemes.cruising.light.accent}`);
    expect(paletteCss(undefined)).toBe("");
  });

  it("the theme's gradient feeds the auto accent", () => {
    expect(serverAccent("auto", "custom:mint-paper", [mint])).toBe("#10b981");
    expect(serverAccent("auto", "matcha")).toBe(gradientColors.matcha.blobs[0]);
    expect(serverAccent("#123456", "matcha")).toBe("#123456");
    // accent: theme takes the theme's own, in the mode.
    expect(serverAccent("theme", "cruising", [], "light")).toBe(builtInThemes.cruising.light.accent);
    expect(serverAccent("theme", "cruising", [], "dark")).toBe(builtInThemes.cruising.dark.accent);
    expect(serverAccent("theme", "custom:mint-paper", [mint])).toBe("#10b981");
  });

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#fff", "#fff")).toBe(1);
    expect(contrastRatio("#1f3b2d", "#e8f5ee")).toBeGreaterThan(4.5);
    expect(contrastRatio("#eeeeee", "#e8f5ee")).toBeLessThan(1.2);
    expect(contrastRatio("green", "#fff")).toBeNaN();
  });

  it("imports shared themes with fresh ids", () => {
    const one = parseThemeImport(JSON.stringify(mint), ["mint-paper"]);
    expect(one[0].id).toBe("mint-paper-2");
    const two = parseThemeImport(JSON.stringify([mint, { ...mint, id: undefined, label: "Dé jà" }]), []);
    expect(two.map((t) => t.id)).toEqual(["mint-paper", "de-ja"]);
    expect(() => parseThemeImport('{"label":"x"}', [])).toThrow(/Not a Dashboard theme/);
    // The card style travels with the theme; an unknown one is left out (glass).
    expect(parseThemeImport(JSON.stringify(mint), [])[0].style).toBe("liquid");
    expect(parseThemeImport(JSON.stringify({ ...mint, style: "retro" }), [])[0].style).toBeUndefined();
  });

  it("counts custom theme edits as unsaved changes", () => {
    expect(changedFields({ customThemes: [mint] }, {})).toContain("customThemes");
    expect(validateSettings({ customThemes: [mint, mint] }).errors.customThemes).toMatch(/same id/);
  });
});
