import type { Settings, UserPrefs } from "./config/schema";
import { fontFamily } from "./fonts";
import { accentOf, accentVars, cardStyleOf, glowAmount, glowAttr, paletteCss, resolveTheme, themeExists, type CustomTheme, type Mode } from "./theme";

/*
 * The look rules shared by the server render, Settings → Appearance (the global look) and each user's
 * Appearance dialog. Pure, so client components can use them (lib/userLook.ts reads the viewer's prefs
 * on the server). renderLook() is the one place a look becomes what <html> carries: the server spreads
 * it into the page, the live preview writes the same result to the DOM (applyLook).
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

/** What the page draws: the server render, or a live preview of settings not saved yet. */
export interface PageLook {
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

/** The page look of a look's settings. */
export const lookOf = (s: LookSettings): PageLook => ({
  theme: s.theme,
  mode: s.mode,
  custom: s.customThemes,
  accent: s.accent,
  cardStyle: s.cardStyle,
  glow: s.glow,
  font: fontFamily(s.font),
  wallpaper: s.background.image,
});

/** The attributes renderLook() sets on <html>: always all of them. */
export const LOOK_ATTRS = ["data-theme", "data-style", "data-glow"] as const;
/** The inline variables renderLook() may set on <html>; one it leaves out is not set. */
export const LOOK_VARS = ["--accent", "--on-accent", "--glow", "--font-choice"] as const;
/** The <style> element that holds the palette stylesheet (renderLook().css). */
export const PALETTE_SHEET_ID = "page-palette";

export type LookAttr = (typeof LOOK_ATTRS)[number];
export type LookVar = (typeof LOOK_VARS)[number];

/** A look as <html> carries it: its attributes, its inline variables and the palette stylesheet. */
export interface RenderedLook {
  attrs: Record<LookAttr, string>;
  style: Partial<Record<LookVar, string>>;
  css: string;
}

/**
 * Everything a look puts on the page: the theme in its mode (data-theme, and the palette stylesheet with
 * the theme's colours and accent), the card style, the glow and the font. The palette stylesheet brings
 * the theme's accent (system mode switches it with the device); any other accent setting is set inline
 * over it, "auto" as the gradient's (in the browser, AutoAccent refines it from a wallpaper).
 */
export function renderLook(look: PageLook): RenderedLook {
  const r = resolveTheme(look.theme, look.mode, look.custom);
  const style: RenderedLook["style"] = look.accent === "theme" ? {} : accentVars(accentOf(look.accent, r));
  style["--glow"] = String(glowAmount(look.glow) / 100);
  if (look.font) style["--font-choice"] = look.font;
  return {
    attrs: { "data-theme": r.theme, "data-style": cardStyleOf(look.cardStyle, r), "data-glow": glowAttr(look.glow) },
    style,
    css: paletteCss(r),
  };
}

/** The parts of the DOM a look is written to (an HTMLElement, a <style>). */
export interface LookRoot {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  style: { getPropertyValue(name: string): string; setProperty(name: string, value: string): void; removeProperty(name: string): string };
}
export type LookSheet = { textContent: string | null } | null | undefined;

/** A look as found on the page: any attribute may be missing; css is left alone when undefined. */
export interface PageState {
  attrs: Partial<Record<LookAttr, string>>;
  style: Partial<Record<LookVar, string>>;
  css?: string;
}

/**
 * Write a look to the page as the server renders it: every look attribute and variable it has is set,
 * the others are removed, and the palette stylesheet gets its css.
 */
export function applyLook(root: LookRoot, sheet: LookSheet, look: RenderedLook | PageState): void {
  for (const name of LOOK_ATTRS) {
    const value = look.attrs[name];
    if (value === undefined) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }
  for (const name of LOOK_VARS) {
    const value = look.style[name];
    if (value === undefined) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  }
  if (sheet && look.css !== undefined) sheet.textContent = look.css;
}

/** The look the page has now, to put back later with applyLook(). */
export function snapshotLook(root: LookRoot, sheet: LookSheet): PageState {
  const attrs: PageState["attrs"] = {};
  for (const name of LOOK_ATTRS) {
    const value = root.getAttribute(name);
    if (value !== null) attrs[name] = value;
  }
  const style: PageState["style"] = {};
  for (const name of LOOK_VARS) {
    const value = root.style.getPropertyValue(name);
    if (value) style[name] = value;
  }
  return { attrs, style, css: sheet ? (sheet.textContent ?? "") : undefined };
}

/** The wallpaper whose accent the page shows: one under accent "auto", none otherwise. */
export const accentImage = (look: PageLook): string | undefined => (look.accent === "auto" ? look.wallpaper : undefined);

/** A look with a wallpaper's accent over its own; a missing one (none, or not worked out yet) leaves it as it is. */
export function withAccent<L extends RenderedLook | PageState>(look: L, color: string | null | undefined): L {
  return color ? { ...look, style: { ...look.style, ...accentVars(color) } } : look;
}

/** The accents of wallpapers, each worked out once and kept (AutoAccent holds the page's). */
export interface WallpaperAccents {
  /** The accent worked out for an image: a colour, null for none, undefined while not worked out yet. */
  known(image: string): string | null | undefined;
  /** Work out the accent of an image, once: later calls get the same answer. */
  get(image: string): Promise<string | null>;
}

/** Wallpaper accents worked out by `decode` (in the browser, from the image's pixels). */
export function wallpaperAccents(decode: (image: string) => Promise<string | null>): WallpaperAccents {
  const pending = new Map<string, Promise<string | null>>();
  const known = new Map<string, string | null>();
  return {
    known: (image) => known.get(image),
    get(image) {
      let p = pending.get(image);
      if (!p) {
        p = decode(image).then((color) => {
          known.set(image, color);
          return color;
        });
        pending.set(image, p);
      }
      return p;
    },
  };
}

const ACCENT_VARS = ["--accent", "--on-accent"] as const;

/**
 * Write a look to the page with the accent of `image` (its wallpaper under accent "auto") already in
 * place when it is known, so --accent doesn't change while neither changes. Not known yet, the page
 * keeps the accent it shows (no flash of the gradient's) until the wallpaper's is worked out, then gets
 * that one, or the look's own if the wallpaper gives none; unless the returned function was called
 * first or something else changed --accent meanwhile.
 */
export function showLook(root: LookRoot, sheet: LookSheet, look: RenderedLook | PageState, image: string | undefined, accents: WallpaperAccents): () => void {
  const color = image ? accents.known(image) : undefined;
  const shown = root.style.getPropertyValue("--accent");
  if (!image || color !== undefined || !shown) {
    applyLook(root, sheet, withAccent(look, color));
    if (!image || color !== undefined) return () => {};
  } else {
    const kept = Object.fromEntries(ACCENT_VARS.map((name) => [name, root.style.getPropertyValue(name)]).filter(([, v]) => v));
    applyLook(root, sheet, { ...look, style: { ...look.style, ...kept } });
  }
  const waiting = root.style.getPropertyValue("--accent");
  let live = true;
  void accents.get(image).then((c) => {
    if (!live || root.style.getPropertyValue("--accent") !== waiting) return;
    const style: Partial<Record<string, string>> = c ? accentVars(c) : look.style;
    for (const name of ACCENT_VARS) {
      const value = style[name];
      if (value === (root.style.getPropertyValue(name) || undefined)) continue;
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    }
  });
  return () => {
    live = false;
  };
}
