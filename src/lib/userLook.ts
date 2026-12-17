import { cache } from "react";
import { viewer } from "./auth";
import { getPrefs } from "./auth/users";
import type { Settings, UserPrefs } from "./config/schema";
import { themeExists } from "./theme";

type Look = Pick<Settings, "language" | "theme" | "mode" | "accent" | "cardStyle" | "glow" | "font" | "background" | "customThemes">;

/** Lay a user's own look over the global settings; anything they left unset follows the global one. */
export function withPrefs<S extends Look>(settings: S, prefs: UserPrefs | undefined): S {
  if (!prefs || !Object.keys(prefs).length) return settings;
  const { background, ...rest } = prefs;
  // A theme naming a custom theme that is gone falls back to the global one.
  const theme = rest.theme && themeExists(rest.theme, settings.customThemes) ? rest.theme : settings.theme;
  const out = { ...settings, ...rest, theme };
  if (background) out.background = { ...settings.background, ...background, image: background.image ?? settings.background.image };
  return out;
}

/** Keys of the prefs that change how the page looks (language doesn't). */
const lookKeys = ["theme", "mode", "accent", "glow", "font", "background"] as const;

/** Whether a user set any part of their own look, so their page can differ from the global one. */
export function hasOwnLook(prefs: UserPrefs | undefined): boolean {
  return lookKeys.some((k) => {
    const v = prefs?.[k];
    return v !== undefined && (typeof v !== "object" || Object.values(v).some((x) => x !== undefined));
  });
}

/** The signed-in viewer's own look, once per request (empty when signed out). */
export const viewerPrefs = cache(async (): Promise<UserPrefs> => {
  const v = await viewer();
  return v.user ? getPrefs(v.user.id) : {};
});

/** The settings as this viewer sees them: the global look with theirs on top. */
export async function personal<S extends Look>(settings: S): Promise<S> {
  return withPrefs(settings, await viewerPrefs());
}
