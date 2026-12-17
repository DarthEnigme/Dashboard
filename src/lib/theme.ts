/** Card styles. A theme picks one (custom themes in the theme editor); the cardStyle setting can override it. */
export const stylePresets = ["glass", "liquid", "aero", "neon"] as const;
export type CardStyle = (typeof stylePresets)[number];

export interface Gradient {
  base: string;
  blobs: [string, string, string];
  /**
   * Top-to-bottom colour stops ([colour, position in %]): drawn as a true linear gradient with
   * exactly these stops, instead of glows over the base. base and blobs are then taken from them.
   */
  stops?: [string, number][];
}

/** A top-to-bottom gradient; colours without a position are spread evenly. */
function linear(...colors: (string | [string, number])[]): Gradient {
  const stops = colors.map((c, i): [string, number] => (Array.isArray(c) ? c : [c, Math.round((i * 100) / (colors.length - 1))]));
  const c = stops.map((s) => s[0]);
  // blobs: the colourful middle of the gradient (the "auto" accent takes the first).
  return { base: c[0], blobs: [c[1], c[Math.floor(c.length / 2)], c[c.length - 2]], stops };
}

/** The CSS for a gradient with stops. */
export const linearGradientCss = (g: Gradient, angle = 180) =>
  `linear-gradient(${angle}deg, ${(g.stops ?? []).map(([c, p]) => `${c} ${p}%`).join(", ")})`;

/** The background of a custom theme without a gradient of its own (glows on a deep blue). */
export const CUSTOM_FALLBACK_GRADIENT: Gradient = { base: "#090a18", blobs: ["#7c3aed", "#06b6d4", "#10b981"] };

/**
 * A colour palette from a few colours: the page, the card surface, text, accent and status colours.
 * The built-in themes (one palette per mode) and the themes made in Settings go through themeVars().
 */
export interface ThemeColors {
  page: string;
  /** Card colour; drawn at `surfaceOpacity` so the background still shows through glass styles. */
  surface: string;
  fg: string;
  accent?: string;
  ok?: string;
  warn?: string;
  err?: string;
  surfaceOpacity?: number;
}

export interface PaletteTheme {
  label: string;
  base: "dark" | "light";
  colors: ThemeColors;
}

/** Dark or light panes, or the device's choice. Every built-in theme has both. */
export const modes = ["dark", "light", "system"] as const;
export type Mode = (typeof modes)[number];

/** A built-in theme: its gradient and card style, and a palette for each mode. */
export interface BuiltInTheme {
  label: string;
  style: CardStyle;
  gradient: Gradient;
  dark: ThemeColors;
  light: ThemeColors;
  /**
   * How much of the page colour covers the gradient in a mode (0–1). A gradient is drawn exactly in
   * the mode it was designed for; in the other one it is softened, so that mode really looks dark or
   * light and text straight on the background stays readable (tests/v10-looks-widgets.test.ts).
   */
  wash?: { dark?: number; light?: number };
}

const DARK_STATUS = { ok: "#34d399", warn: "#fbbf24", err: "#fb7185" };
const LIGHT_STATUS = { ok: "#047857", warn: "#a16207", err: "#be123c" };

/*
 * The sky and nature themes draw a true top-to-bottom gradient with exactly the stops they were
 * designed with. Those run from near-black to near-white, so the cards are fairly opaque: in both
 * modes, text stays readable over every stop (checked in tests/v10-looks-widgets.test.ts).
 */
export const builtInThemes: Record<string, BuiltInTheme> = {
  "violet-daybreak": {
    label: "Violet Daybreak",
    style: "liquid",
    gradient: linear("#1B0D5A", "#4E27B2", "#C469CC", "#F19D9C", "#B22F68"),
    dark: { page: "#1b0d5a", surface: "#1a1048", fg: "#f6f1ff", accent: "#c367cb", ...DARK_STATUS, surfaceOpacity: 0.8 },
    light: { page: "#f6f1ff", surface: "#fbf8ff", fg: "#24104f", accent: "#7b3fd0", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { light: 0.53 },
  },
  "peach-sunrise": {
    label: "Peach Sunrise",
    style: "glass",
    gradient: linear("#C637A0", "#FB81A2", "#FFDAB0", "#F79D67", "#C6382A"),
    dark: { page: "#2a0f24", surface: "#2a0f24", fg: "#fff1ea", accent: "#f1620d", ...DARK_STATUS, surfaceOpacity: 0.84 },
    light: { page: "#fff3ea", surface: "#fff6ef", fg: "#3b1230", accent: "#b4302a", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { dark: 0.59 },
  },
  "star-river": {
    label: "Star River",
    style: "neon",
    gradient: linear("#091131", "#2C2C84", "#ACA0E5", "#3B4895", "#091741"),
    dark: { page: "#091131", surface: "#0e1540", fg: "#eef0ff", accent: "#8c7bdb", ...DARK_STATUS, surfaceOpacity: 0.8 },
    light: { page: "#eef0ff", surface: "#f6f6ff", fg: "#141a4a", accent: "#4b44b8", ...LIGHT_STATUS, surfaceOpacity: 0.92 },
    wash: { light: 0.55 },
  },
  stratosphere: {
    label: "Stratosphere",
    style: "liquid",
    gradient: linear(["#6F96F0", 0], ["#628DEC", 33], ["#626ACE", 67], ["#4854B7", 100]),
    dark: { page: "#1e2766", surface: "#1a2160", fg: "#f3f6ff", accent: "#628dec", ...DARK_STATUS, surfaceOpacity: 0.78 },
    light: { page: "#eef2ff", surface: "#f5f8ff", fg: "#141d5a", accent: "#3949b8", ...LIGHT_STATUS, surfaceOpacity: 0.93 },
    wash: { light: 0.35 },
  },
  "cloud-line": {
    label: "Cloud Line",
    style: "aero",
    gradient: linear(["#B7E3FB", 0], ["#ABE0FD", 33], ["#B7CAFA", 67], ["#E4C3EA", 100]),
    dark: { page: "#141c3a", surface: "#141c3a", fg: "#f1f5ff", accent: "#6c87ff", ...DARK_STATUS, surfaceOpacity: 0.85 },
    light: { page: "#eef6fd", surface: "#ffffff", fg: "#17213f", accent: "#4a5fc9", ...LIGHT_STATUS, surfaceOpacity: 0.7 },
    wash: { dark: 0.6 },
  },
  cruising: {
    label: "Cruising",
    style: "aero",
    gradient: linear(["#64C5FC", 0], ["#59BEFD", 33], ["#4B9EF4", 67], ["#3A86EB", 100]),
    dark: { page: "#0a1f3d", surface: "#0a1f3d", fg: "#eef7ff", accent: "#2f93f2", ...DARK_STATUS, surfaceOpacity: 0.85 },
    light: { page: "#eef6ff", surface: "#f5faff", fg: "#0b2342", accent: "#1c63c4", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { dark: 0.51 },
  },
  "bamboo-light": {
    label: "Bamboo Light",
    style: "glass",
    gradient: linear("#015036", "#539859", "#DDE793", "#78BE50", "#04463F"),
    dark: { page: "#04332a", surface: "#072a1f", fg: "#f2f8ec", accent: "#5a9a3a", ...DARK_STATUS, surfaceOpacity: 0.86 },
    light: { page: "#f1f7e8", surface: "#f8fbf0", fg: "#10291b", accent: "#2f7d3a", ...LIGHT_STATUS, surfaceOpacity: 0.96 },
    wash: { light: 0.47 },
  },
  "lagoon-morning": {
    label: "Lagoon Morning",
    style: "liquid",
    gradient: linear("#256BCE", "#6CCCED", "#CBFAF0", "#39CDC2", "#004C8D"),
    dark: { page: "#03213d", surface: "#03213d", fg: "#effbff", accent: "#289a91", ...DARK_STATUS, surfaceOpacity: 0.86 },
    light: { page: "#eaf8f7", surface: "#ffffff", fg: "#041f36", accent: "#0b7480", ...LIGHT_STATUS, surfaceOpacity: 0.84 },
    wash: { light: 0.39 },
  },
  // The look of Matcha Latte Panel (its v1.2.0 "London Fog" tokens), in both modes.
  matcha: {
    label: "Matcha Latte",
    style: "glass",
    gradient: { base: "#07100b", blobs: ["#3d7a4b", "#8bbf6a", "#d8c3a0"] },
    dark: { page: "#07100b", surface: "#101a14", fg: "#eef3ee", accent: "#7cc48a", ...DARK_STATUS, surfaceOpacity: 0.55 },
    light: { page: "#eef2ea", surface: "#fafcf8", fg: "#12201a", accent: "#2f7a43", ok: "#059669", warn: "#b45309", err: "#e11d48", surfaceOpacity: 0.6 },
  },
};

export const DEFAULT_THEME = "violet-daybreak";
export const DEFAULT_ACCENT = "#8b5cf6";

/**
 * Themes removed in 0.9.1, and what they read as now: the old Dark, Light and System themes became
 * modes of the default theme, and every other removed theme becomes it in its own mode.
 */
const LEGACY_THEMES: Record<string, { theme: string; mode: Mode }> = {
  dark: { theme: DEFAULT_THEME, mode: "dark" },
  light: { theme: DEFAULT_THEME, mode: "light" },
  system: { theme: DEFAULT_THEME, mode: "system" },
  oled: { theme: DEFAULT_THEME, mode: "dark" },
  sepia: { theme: DEFAULT_THEME, mode: "light" },
  nord: { theme: DEFAULT_THEME, mode: "dark" },
  dracula: { theme: DEFAULT_THEME, mode: "dark" },
  "catppuccin-mocha": { theme: DEFAULT_THEME, mode: "dark" },
  "catppuccin-latte": { theme: DEFAULT_THEME, mode: "light" },
  solarized: { theme: DEFAULT_THEME, mode: "dark" },
  gruvbox: { theme: DEFAULT_THEME, mode: "dark" },
  "tokyo-night": { theme: DEFAULT_THEME, mode: "dark" },
  "discord-dark": { theme: DEFAULT_THEME, mode: "dark" },
  "discord-ash": { theme: DEFAULT_THEME, mode: "dark" },
  "discord-onyx": { theme: DEFAULT_THEME, mode: "dark" },
  "discord-light": { theme: DEFAULT_THEME, mode: "light" },
  "matcha-light": { theme: "matcha", mode: "light" },
};

/** Read an older settings.yaml look: a removed theme becomes a theme and a mode (a mode already set wins). */
export function migrateLook<T extends { theme?: unknown; mode?: unknown }>(look: T): T {
  const old = typeof look.theme === "string" ? LEGACY_THEMES[look.theme] : undefined;
  return old ? { ...look, theme: old.theme, mode: look.mode ?? old.mode } : look;
}

/**
 * Read an older profile look. The old Dark, Light and System were a choice of brightness, so there they
 * only set the mode and leave the theme to the global one; other removed themes read as in settings.yaml.
 */
export function migratePrefsLook<T extends { theme?: unknown; mode?: unknown }>(look: T): T {
  if (!(modes as readonly unknown[]).includes(look.theme)) return migrateLook(look);
  const { theme, ...rest } = look;
  return { ...rest, mode: look.mode ?? theme } as T;
}

/**
 * A theme made in Settings → Appearance (stored in settings.yaml under customThemes). With `dark` and
 * `light` it follows the mode like a built-in theme; a theme with one palette (`colors`, as older themes have)
 * is drawn with it whatever the mode.
 */
export interface CustomTheme {
  id: string;
  label: string;
  /** The mode its gradient is designed for (drawn as is); for a one-palette theme, that palette's mode. */
  base: "dark" | "light";
  /** The one palette of an older theme: used in every mode unless both dark and light are set. */
  colors?: ThemeColors;
  dark?: ThemeColors;
  light?: ThemeColors;
  /** Card style; glass when missing. */
  style?: CardStyle;
  gradient?: Gradient;
  /** How much of the page colour covers the gradient in the mode it wasn't designed for (0–1). */
  wash?: { dark?: number; light?: number };
}

/** The palettes a custom theme has: `colors` stands for its base mode when that one isn't set. */
export function customPalettes(t: CustomTheme): { dark?: ThemeColors; light?: ThemeColors } {
  return {
    dark: t.dark ?? (t.base === "dark" ? t.colors : undefined),
    light: t.light ?? (t.base === "light" ? t.colors : undefined),
  };
}

/** A two-palette custom theme with no wash of its own: its gradient is half covered in the other mode. */
const CUSTOM_WASH = 0.5;

export const CUSTOM_PREFIX = "custom:";

const customOf = (theme: string, custom: CustomTheme[]) =>
  theme.startsWith(CUSTOM_PREFIX) ? custom.find((t) => t.id === theme.slice(CUSTOM_PREFIX.length)) : undefined;

/** Whether a theme setting names a built-in theme or a custom theme that still exists. */
export const themeExists = (theme: string, custom: CustomTheme[] = []) => Object.hasOwn(builtInThemes, theme) || !!customOf(theme, custom);

const mix = (color: string, pct: number, other = "transparent") => `color-mix(in srgb, ${color} ${Math.round(pct * 10) / 10}%, ${other})`;

/** The CSS variables for a palette; with `withAccent`, the palette's accent too (accent: theme). */
export function themeVars(p: PaletteTheme, withAccent = false): Record<string, string> {
  const c = p.colors;
  const op = Math.min(1, Math.max(0, c.surfaceOpacity ?? (p.base === "light" ? 0.6 : 0.55))) * 100;
  const vars: Record<string, string> = {
    "--page": c.page,
    "--surface": c.surface,
    "--fg": c.fg,
    "--fg-muted": mix(c.fg, 64),
    "--glass": mix(c.surface, op),
    "--glass-hover": mix(c.surface, Math.min(100, op + 18)),
    "--glass-border": mix(c.fg, 14),
    "--glass-highlight": mix(c.fg, 9),
    "--scrim": mix(c.page, 25),
    "--chip": mix(c.page, 35),
    "--chip-ring": mix(c.fg, 6),
    "--track": mix(c.fg, 11),
    "--hover": mix(c.fg, 8),
    "--row": mix(c.fg, 3.5),
    "--dialog": mix(c.page, 92),
    "--grid": mix(c.fg, 8),
    "--axis": mix(c.fg, 18),
  };
  if (c.ok) vars["--ok"] = c.ok;
  if (c.warn) vars["--warn"] = c.warn;
  if (c.err) vars["--err"] = c.err;
  if (withAccent) Object.assign(vars, accentVars(c.accent ?? DEFAULT_ACCENT));
  return vars;
}

/** Everything a theme setting brings in a mode: what the page, the background and the icons draw. */
export interface ResolvedTheme {
  /** data-theme: dark, light, or system (the CSS then follows the device). */
  theme: "dark" | "light" | "system";
  palette: PaletteTheme;
  /** For system: the palette used when the device is in light mode. */
  lightPalette?: PaletteTheme;
  style: CardStyle;
  gradient: Gradient;
  /** How much of the page colour covers the gradient in each mode (0–1). */
  wash: { dark: number; light: number };
}

/**
 * The one place a theme setting is read. A custom theme with a dark and a light palette follows the mode
 * like a built-in one; one with a single palette uses it whatever the mode. Custom themes have glass
 * cards unless they pick a style, and a fallback gradient; a missing custom theme or an unknown name
 * reads as the default theme, all of it.
 */
export function resolveTheme(theme: string, mode: Mode = "dark", custom: CustomTheme[] = []): ResolvedTheme {
  const c = customOf(theme, custom);
  if (c) {
    const p = customPalettes(c);
    const look = { style: c.style ?? "glass", gradient: c.gradient ?? CUSTOM_FALLBACK_GRADIENT };
    const one = (base: "dark" | "light"): PaletteTheme => ({ label: c.label, base, colors: p[base]! });
    if (!p.dark || !p.light) return { theme: c.base, palette: one(c.base), ...look, wash: { dark: 0, light: 0 } };
    const other = c.base === "dark" ? "light" : "dark";
    const wash = { dark: 0, light: 0, [other]: c.wash?.[other] ?? CUSTOM_WASH };
    return withMode(mode, one, { ...look, wash });
  }
  const id = Object.hasOwn(builtInThemes, theme) ? theme : DEFAULT_THEME;
  const t = builtInThemes[id];
  const palette = (base: "dark" | "light"): PaletteTheme => ({ label: t.label, base, colors: t[base] });
  return withMode(mode, palette, { style: t.style, gradient: t.gradient, wash: { dark: t.wash?.dark ?? 0, light: t.wash?.light ?? 0 } });
}

/** A theme with both palettes in a mode: system carries both, the CSS picks one with the device. */
function withMode(mode: Mode, palette: (base: "dark" | "light") => PaletteTheme, look: Omit<ResolvedTheme, "theme" | "palette" | "lightPalette">): ResolvedTheme {
  if (mode === "system") return { theme: "system", palette: palette("dark"), lightPalette: palette("light"), ...look };
  return { theme: mode, palette: palette(mode), ...look };
}

/**
 * The accent colour an accent setting gives (for the server render, the app icon and previews): the
 * theme's own for "theme" (system: the dark one), the gradient's for "auto" (the browser refines it
 * from a wallpaper), or the colour itself.
 */
export function accentOf(accent: string, r: ResolvedTheme): string {
  if (accent === "theme") return r.palette.colors.accent ?? DEFAULT_ACCENT;
  if (accent === "auto") return r.gradient.blobs[0] ?? DEFAULT_ACCENT;
  return accent;
}

/** A card style setting: "theme" follows the theme's own style, or one of the styles. */
export const cardStyleSettings = ["theme", ...stylePresets] as const;
export type CardStyleSetting = (typeof cardStyleSettings)[number];

/** The card style a cardStyle setting gives: the theme's own for "theme" (or anything unknown), else the style itself. */
export function cardStyleOf(setting: string | undefined, r: ResolvedTheme): CardStyle {
  return (stylePresets as readonly string[]).includes(setting ?? "") ? (setting as CardStyle) : r.style;
}

const block = (sel: string, vars: Record<string, string>) => `${sel}{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/**
 * The stylesheet for a resolved theme. `[data-palette]` on <html> outranks the light/dark token sets;
 * in system mode the light palette takes over when the device is light. With `withAccent` (accent:
 * theme) the palette's accent comes along, in each mode.
 */
export function paletteCss(r: ResolvedTheme, withAccent = false): string {
  let css = block(":root[data-palette]", themeVars(r.palette, withAccent));
  if (r.lightPalette) css += `@media (prefers-color-scheme: light){${block(":root[data-palette]", themeVars(r.lightPalette, withAccent))}}`;
  return css + ":root[data-palette] .bg-preset{background:var(--page)}";
}

/** Relative luminance (WCAG) of a hex colour or an hsl() one; NaN for anything else. */
function luminance(color: string): number {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color.trim());
  const hsl = /^hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/i.exec(color.trim());
  let rgb: number[];
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join("") : hex[1];
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  } else if (hsl) {
    const [h, s, l] = [Number(hsl[1]) % 360, Number(hsl[2]) / 100, Number(hsl[3]) / 100];
    const f = (n: number) => {
      const k = (n + h / 30) % 12;
      return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    rgb = [f(0), f(8), f(4)];
  } else return NaN;
  const [r, g, b] = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (hex or hsl(); 1–21); NaN when either is something else. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Dark text for light accent fills. Black, so the better of it and white always passes 4.5:1. */
export const ON_ACCENT_DARK = "#000000";

/** The text colour on an accent fill: white, or black when that reads better. */
export function onAccent(accent: string): string {
  return contrastRatio(ON_ACCENT_DARK, accent) > contrastRatio("#ffffff", accent) ? ON_ACCENT_DARK : "#ffffff";
}

/** --accent and the text colour that goes on it. */
export const accentVars = (accent: string): Record<string, string> => ({ "--accent": accent, "--on-accent": onAccent(accent) });

/** The glow setting as 0–100: a number, or one of the old levels. */
export const GLOW_ALIASES: Record<string, number> = { none: 0, subtle: 50, strong: 100 };

export function glowAmount(glow: string | number | undefined): number {
  if (typeof glow === "number" && Number.isFinite(glow)) return Math.min(100, Math.max(0, glow));
  return GLOW_ALIASES[String(glow)] ?? GLOW_ALIASES.subtle;
}

/** data-glow for the styles that switch on it: none at 0, strong from 75. */
export function glowAttr(glow: string | number | undefined): "none" | "subtle" | "strong" {
  const n = glowAmount(glow);
  return n === 0 ? "none" : n >= 75 ? "strong" : "subtle";
}

/**
 * Pick a vivid representative colour from RGBA pixel data: hue-average of saturated,
 * mid-lightness pixels, weighted by saturation. Returns null for greyscale images.
 */
export function accentFromPixels(data: Uint8ClampedArray | number[]): string | null {
  let x = 0;
  let y = 0;
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (!d || l < 0.15 || l > 0.85) continue;
    const s = d / (1 - Math.abs(2 * l - 1));
    if (s < 0.3) continue;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    const rad = (h * Math.PI) / 180;
    x += Math.cos(rad) * s;
    y += Math.sin(rad) * s;
    weight += s;
  }
  if (weight < 1) return null;
  const hue = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
  return `hsl(${hue} 75% 62%)`;
}
