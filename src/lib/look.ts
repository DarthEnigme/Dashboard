import type { Settings, UserPrefs } from "./config/schema";
import { fontFamily } from "./fonts";
import { themeExists, type CustomTheme, type Mode } from "./theme";

/*
 * The look rules shared by the server render, Settings → Appearance (the global look) and each user's
 * Appearance dialog. Pure, so client components can use them (lib/userLook.ts reads the viewer's prefs
 * on the server).
 */

/** The settings that make up a look. */
export type LookSettings = Pick<Settings, "language" | "theme" | "mode" | "accent" | "cardStyle" | "glow" | "font" | "background" | "customThemes">;

/** Lay a user's own look over the global settings; anything they left unset follows the global one. */
export function withPrefs<S extends LookSettings>(settings: S, prefs: UserPrefs | undefined): S {
  if (!prefs || !Object.keys(prefs).length) return settings;
  const { background, ...rest } = prefs;
  // A theme naming a custom theme that is gone falls back to the global one.
  const theme = rest.theme && themeExists(rest.theme, settings.customThemes) ? rest.theme : settings.theme;
  const out = { ...settings, ...rest, theme };
  if (background) out.background = { ...settings.background, ...background, image: background.image ?? settings.background.image };
  return out;
}

/** Keys of the prefs that change how the page looks (language doesn't). */
const lookKeys = ["theme", "mode", "accent", "cardStyle", "glow", "font", "background"] as const;

/** Whether a user set any part of their own look, so their page can differ from the global one. */
export function hasOwnLook(prefs: UserPrefs | undefined): boolean {
  return lookKeys.some((k) => {
    const v = prefs?.[k];
    return v !== undefined && (typeof v !== "object" || Object.values(v).some((x) => x !== undefined));
  });
}

/** A theme brings its accent: picking one puts the accent back to the theme's own. */
export const pickTheme = (theme: string) => ({ theme, accent: "theme" }) as const;

/** What a live preview draws on the page. */
export interface PreviewLook {
  theme: string;
  mode: Mode;
  custom: CustomTheme[];
  /** theme, auto or a colour. */
  accent: string;
  /** theme (the theme's own) or a card style. */
  cardStyle: string;
  glow: string | number | undefined;
  /** A CSS font family (fontFamily()); none keeps the device's font. */
  font: string | undefined;
  /** The wallpaper shown, if any: with accent "auto", AutoAccent takes the accent from it. */
  wallpaper?: string;
}

/** The preview of a look's settings. */
export const lookOf = (s: LookSettings): PreviewLook => ({
  theme: s.theme,
  mode: s.mode,
  custom: s.customThemes,
  accent: s.accent,
  cardStyle: s.cardStyle,
  glow: s.glow,
  font: fontFamily(s.font),
  wallpaper: s.background.image,
});
