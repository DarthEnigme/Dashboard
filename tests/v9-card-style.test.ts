import { describe, expect, it } from "vitest";
import { settingsSchema, userPrefsSchema } from "@/lib/config/schema";
import { withPrefs } from "@/lib/userLook";
import { builtInThemes, cardStyleOf, resolveTheme, type CustomTheme } from "@/lib/theme";

const custom: CustomTheme[] = [{ id: "mine", label: "Mine", base: "dark", colors: { page: "#000000", surface: "#111111", fg: "#ffffff" }, style: "aero" }];

describe("card style setting", () => {
  it("defaults to the theme's own and accepts the four styles", () => {
    expect(settingsSchema.parse({}).cardStyle).toBe("theme");
    for (const s of ["theme", "glass", "liquid", "aero", "neon"]) expect(settingsSchema.parse({ cardStyle: s }).cardStyle).toBe(s);
    expect(settingsSchema.safeParse({ cardStyle: "brutal" }).success).toBe(false);
    expect(settingsSchema.safeParse({ cardStyle: 3 }).success).toBe(false);
  });

  it("is optional in a user's own look, and checked", () => {
    expect(userPrefsSchema.parse({}).cardStyle).toBeUndefined();
    expect(userPrefsSchema.parse({ cardStyle: "neon" }).cardStyle).toBe("neon");
    expect(userPrefsSchema.parse({ cardStyle: "theme" }).cardStyle).toBe("theme");
    expect(userPrefsSchema.safeParse({ cardStyle: "solid" }).success).toBe(false);
  });

  it("theme follows the theme's style; a style overrides it for every theme", () => {
    for (const [id, t] of Object.entries(builtInThemes)) {
      const r = resolveTheme(id, "dark");
      expect(cardStyleOf("theme", r)).toBe(t.style);
      expect(cardStyleOf(undefined, r)).toBe(t.style);
      expect(cardStyleOf("neon", r)).toBe("neon");
      expect(cardStyleOf("glass", resolveTheme(id, "system"))).toBe("glass");
    }
    // Custom themes too: their own style, or the override.
    expect(cardStyleOf("theme", resolveTheme("custom:mine", "dark", custom))).toBe("aero");
    expect(cardStyleOf("liquid", resolveTheme("custom:mine", "dark", custom))).toBe("liquid");
    // Anything unknown reads as the theme's.
    expect(cardStyleOf("brutal", resolveTheme("star-river"))).toBe("neon");
  });

  it("a user's own card style lies over the global one", () => {
    const global = settingsSchema.parse({ theme: "cruising", cardStyle: "neon" });
    expect(withPrefs(global, {}).cardStyle).toBe("neon");
    expect(withPrefs(global, { theme: "matcha" }).cardStyle).toBe("neon");
    expect(withPrefs(global, { cardStyle: "theme" }).cardStyle).toBe("theme");
    expect(withPrefs(global, { cardStyle: "liquid" }).cardStyle).toBe("liquid");
    const mine = withPrefs(settingsSchema.parse({ theme: "cruising" }), { cardStyle: "glass" });
    expect(cardStyleOf(mine.cardStyle, resolveTheme(mine.theme, mine.mode))).toBe("glass");
  });

  it("an old file's style key is still dropped: the theme's style wins", () => {
    // Before 0.9.1, no mode, and style: neon (or the old default glass).
    const old = settingsSchema.parse({ theme: "dark", style: "neon", accent: "#8b5cf6" });
    expect(old).not.toHaveProperty("style");
    expect(old.cardStyle).toBe("theme");
    expect(cardStyleOf(old.cardStyle, resolveTheme(old.theme, old.mode))).toBe("liquid");
    const glass = settingsSchema.parse({ theme: "cruising", style: "glass" });
    expect(cardStyleOf(glass.cardStyle, resolveTheme(glass.theme, glass.mode))).toBe("aero");
    // Same in an old profile.
    const prefs = userPrefsSchema.parse({ theme: "light", style: "neon" });
    expect(prefs).toEqual({ mode: "light" });
  });
});
