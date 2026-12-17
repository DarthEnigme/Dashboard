import { describe, expect, it } from "vitest";
import { settingsSchema, userPrefsSchema } from "@/lib/config/schema";
import { createUser, getPrefs, setPrefs } from "@/lib/auth/users";
import { hasOwnLook, withPrefs } from "@/lib/userLook";

const global = settingsSchema.parse({
  theme: "dark",
  accent: "#8b5cf6",
  background: { image: "/api/uploads/backgrounds/global.jpg" },
  customThemes: [{ id: "mine", label: "Mine", colors: { page: "#000000", surface: "#111111", fg: "#ffffff" } }],
});

describe("per-user look", () => {
  it("follows the global look for anything left unset", () => {
    expect(withPrefs(global, {})).toBe(global);
    const s = withPrefs(global, { theme: "matcha", mode: "light", accent: "auto", font: "inter" });
    expect(s).toMatchObject({ theme: "matcha", mode: "light", accent: "auto", font: "inter", glow: global.glow });
    // Only a mode: the global theme in the user's brightness.
    expect(withPrefs(global, { mode: "system" })).toMatchObject({ theme: "violet-daybreak", mode: "system" });
    expect(s.background).toEqual(global.background);
  });

  it("puts the user's wallpaper over the global one, and keeps the global one otherwise", () => {
    expect(withPrefs(global, { background: { image: "/api/uploads/backgrounds/mine.jpg" } }).background.image).toBe("/api/uploads/backgrounds/mine.jpg");
    const g = withPrefs(global, { background: { blur: 4 } }).background;
    expect(g).toMatchObject({ blur: 4, image: global.background.image, brightness: global.background.brightness });
  });

  it("drops a custom theme that no longer exists", () => {
    expect(withPrefs(global, { theme: "custom:mine" }).theme).toBe("custom:mine");
    expect(withPrefs(global, { theme: "custom:gone" }).theme).toBe("violet-daybreak");
  });

  it("tells whether a user has their own look (language alone isn't one)", () => {
    expect(hasOwnLook(undefined)).toBe(false);
    expect(hasOwnLook({})).toBe(false);
    expect(hasOwnLook({ language: "fr" })).toBe(false);
    expect(hasOwnLook({ background: {} })).toBe(false);
    expect(hasOwnLook({ theme: "cruising" })).toBe(true);
    expect(hasOwnLook({ mode: "light" })).toBe(true);
    expect(hasOwnLook({ glow: 0 })).toBe(true);
    expect(hasOwnLook({ background: { blur: 0 } })).toBe(true);
  });

  it("only accepts known values and own uploads", () => {
    expect(userPrefsSchema.safeParse({ theme: "cloud-line", mode: "light", accent: "theme", glow: 30, language: "fr" }).success).toBe(true);
    expect(userPrefsSchema.safeParse({ mode: "dim" }).success).toBe(false);
    expect(userPrefsSchema.safeParse({ theme: "nope" }).success).toBe(false);
    expect(userPrefsSchema.safeParse({ accent: "red" }).success).toBe(false);
    expect(userPrefsSchema.safeParse({ background: { image: "https://example.com/x.jpg" } }).success).toBe(false);
    // Profiles saved before 0.10: a removed theme becomes Violet Daybreak in its mode; card style and gradient are dropped.
    expect(userPrefsSchema.parse({ theme: "dracula", style: "neon", background: { gradient: "ocean", blur: 2 } })).toEqual({
      theme: "violet-daybreak",
      mode: "dark",
      background: { blur: 2 },
    });
    expect(userPrefsSchema.parse({ theme: "catppuccin-latte" })).toEqual({ theme: "violet-daybreak", mode: "light" });
    expect(userPrefsSchema.parse({ theme: "matcha-light" })).toEqual({ theme: "matcha", mode: "light" });
    // The old Dark/Light/System were a brightness: only the mode, the theme stays the global one.
    expect(userPrefsSchema.parse({ theme: "light" })).toEqual({ mode: "light" });
    expect(userPrefsSchema.parse({ theme: "system", mode: "dark" })).toEqual({ mode: "dark" });
    // Global-only settings are not personal.
    expect(userPrefsSchema.safeParse({ title: "Mine" }).success).toBe(false);
  });

  it("stores prefs per user", () => {
    const a = createUser({ username: "look-a", role: "user" });
    const b = createUser({ username: "look-b", role: "user" });
    setPrefs(a.id, { theme: "matcha", background: { blur: 3 } });
    expect(getPrefs(a.id)).toEqual({ theme: "matcha", background: { blur: 3 } });
    expect(getPrefs(b.id)).toEqual({});
    setPrefs(a.id, {});
    expect(getPrefs(a.id)).toEqual({});
  });
});
