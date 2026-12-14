/** Card styles. A theme picks one; custom themes choose theirs in the theme editor. */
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

/** Background gradients of the built-in themes (custom themes carry their own). */
export const gradientColors: Record<string, Gradient> = {
  aurora: { base: "#090a18", blobs: ["#7c3aed", "#06b6d4", "#10b981"] },
  // Matcha Latte Panel's background: matcha greens and a latte cream on a near-black green.
  matcha: { base: "#07100b", blobs: ["#3d7a4b", "#8bbf6a", "#d8c3a0"] },
  "violet-daybreak": linear("#1B0D5A", "#4E27B2", "#C469CC", "#F19D9C", "#B22F68"),
  "peach-sunrise": linear("#C637A0", "#FB81A2", "#FFDAB0", "#F79D67", "#C6382A"),
  "star-river": linear("#091131", "#2C2C84", "#ACA0E5", "#3B4895", "#091741"),
  stratosphere: linear(["#6F96F0", 0], ["#628DEC", 33], ["#626ACE", 67], ["#4854B7", 100]),
  "cloud-line": linear(["#B7E3FB", 0], ["#ABE0FD", 33], ["#B7CAFA", 67], ["#E4C3EA", 100]),
  cruising: linear(["#64C5FC", 0], ["#59BEFD", 33], ["#4B9EF4", 67], ["#3A86EB", 100]),
  "bamboo-light": linear("#015036", "#539859", "#DDE793", "#78BE50", "#04463F"),
  "lagoon-morning": linear("#256BCE", "#6CCCED", "#CBFAF0", "#39CDC2", "#004C8D"),
};

export interface LookPreset {
  id: string;
  label: string;
  theme: string;
  /** "theme" follows the theme's own accent. */
  accent: string;
  glow: string | number;
}

/** One-click looks in the settings: a theme with the accent and glow that belong to it. */
export const lookPresets: LookPreset[] = [{ id: "matcha-latte", label: "Matcha Latte", theme: "matcha", accent: "theme", glow: "subtle" }];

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
  /** A gradientColors key. */
  gradient: string;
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
    gradient: "violet-daybreak",
    dark: { page: "#1b0d5a", surface: "#1a1048", fg: "#f6f1ff", accent: "#c367cb", ...DARK_STATUS, surfaceOpacity: 0.8 },
    light: { page: "#f6f1ff", surface: "#fbf8ff", fg: "#24104f", accent: "#7b3fd0", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { light: 0.53 },
  },
  "peach-sunrise": {
    label: "Peach Sunrise",
    style: "glass",
    gradient: "peach-sunrise",
    dark: { page: "#2a0f24", surface: "#2a0f24", fg: "#fff1ea", accent: "#f1620d", ...DARK_STATUS, surfaceOpacity: 0.84 },
    light: { page: "#fff3ea", surface: "#fff6ef", fg: "#3b1230", accent: "#b4302a", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { dark: 0.59 },
  },
  "star-river": {
    label: "Star River",
    style: "neon",
    gradient: "star-river",
    dark: { page: "#091131", surface: "#0e1540", fg: "#eef0ff", accent: "#8c7bdb", ...DARK_STATUS, surfaceOpacity: 0.8 },
    light: { page: "#eef0ff", surface: "#f6f6ff", fg: "#141a4a", accent: "#4b44b8", ...LIGHT_STATUS, surfaceOpacity: 0.92 },
    wash: { light: 0.55 },
  },
  stratosphere: {
    label: "Stratosphere",
    style: "liquid",
    gradient: "stratosphere",
    dark: { page: "#1e2766", surface: "#1a2160", fg: "#f3f6ff", accent: "#628dec", ...DARK_STATUS, surfaceOpacity: 0.78 },
    light: { page: "#eef2ff", surface: "#f5f8ff", fg: "#141d5a", accent: "#3949b8", ...LIGHT_STATUS, surfaceOpacity: 0.93 },
    wash: { light: 0.35 },
  },
  "cloud-line": {
    label: "Cloud Line",
    style: "aero",
    gradient: "cloud-line",
    dark: { page: "#141c3a", surface: "#141c3a", fg: "#f1f5ff", accent: "#6c87ff", ...DARK_STATUS, surfaceOpacity: 0.85 },
    light: { page: "#eef6fd", surface: "#ffffff", fg: "#17213f", accent: "#4a5fc9", ...LIGHT_STATUS, surfaceOpacity: 0.7 },
    wash: { dark: 0.6 },
  },
  cruising: {
    label: "Cruising",
    style: "aero",
    gradient: "cruising",
    dark: { page: "#0a1f3d", surface: "#0a1f3d", fg: "#eef7ff", accent: "#2f93f2", ...DARK_STATUS, surfaceOpacity: 0.85 },
    light: { page: "#eef6ff", surface: "#f5faff", fg: "#0b2342", accent: "#1c63c4", ...LIGHT_STATUS, surfaceOpacity: 0.88 },
    wash: { dark: 0.51 },
  },
  "bamboo-light": {
    label: "Bamboo Light",
    style: "glass",
    gradient: "bamboo-light",
    dark: { page: "#04332a", surface: "#072a1f", fg: "#f2f8ec", accent: "#5a9a3a", ...DARK_STATUS, surfaceOpacity: 0.86 },
    light: { page: "#f1f7e8", surface: "#f8fbf0", fg: "#10291b", accent: "#2f7d3a", ...LIGHT_STATUS, surfaceOpacity: 0.96 },
    wash: { light: 0.47 },
  },
  "lagoon-morning": {
    label: "Lagoon Morning",
    style: "liquid",
    gradient: "lagoon-morning",
    dark: { page: "#03213d", surface: "#03213d", fg: "#effbff", accent: "#289a91", ...DARK_STATUS, surfaceOpacity: 0.86 },
    light: { page: "#eaf8f7", surface: "#ffffff", fg: "#041f36", accent: "#0b7480", ...LIGHT_STATUS, surfaceOpacity: 0.84 },
    wash: { light: 0.39 },
  },
  // The look of Matcha Latte Panel (its v1.2.0 "London Fog" tokens), in both modes.
  matcha: {
    label: "Matcha Latte",
    style: "glass",
    gradient: "matcha",
    dark: { page: "#07100b", surface: "#101a14", fg: "#eef3ee", accent: "#7cc48a", ...DARK_STATUS, surfaceOpacity: 0.55 },
    light: { page: "#eef2ea", surface: "#fafcf8", fg: "#12201a", accent: "#2f7a43", ok: "#059669", warn: "#b45309", err: "#e11d48", surfaceOpacity: 0.6 },
  },
};

export const DEFAULT_THEME = "violet-daybreak";
export const DEFAULT_ACCENT = "#8b5cf6";

/** A built-in theme's palette in one mode (system reads as dark, the server's guess). */
export function builtInPalette(id: string, mode: Mode = "dark"): PaletteTheme | undefined {
  const t = builtInThemes[id];
  if (!t) return undefined;
  const base = mode === "light" ? "light" : "dark";
  return { label: t.label, base, colors: t[base] };
}

/**
 * Looks removed in 0.10, and what they read as now: the old Dark, Light and System themes became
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

/**
 * Read an older look (settings.yaml or a profile): a removed theme name becomes a theme and a mode;
 * a mode already set wins. With `modesOnly` (profiles), the old Dark/Light/System only set the mode
 * and leave the theme to the global one, as those were a choice of brightness.
 */
export function migrateLook<T extends { theme?: unknown; mode?: unknown }>(look: T, modesOnly = false): T {
  const old = typeof look.theme === "string" ? LEGACY_THEMES[look.theme] : undefined;
  if (!old) return look;
  const out = { ...look, mode: look.mode ?? old.mode };
  if (modesOnly && ["dark", "light", "system"].includes(look.theme as string)) delete out.theme;
  else out.theme = old.theme;
  return out;
}

/** A theme made in Settings → Appearance (stored in settings.yaml under customThemes). */
export interface CustomTheme {
  id: string;
  label: string;
  /** Custom themes have one palette: dark or light, whatever the mode. */
  base: "dark" | "light";
  colors: ThemeColors;
  /** Card style; glass when missing. */
  style?: CardStyle;
  gradient?: Gradient;
}

export const CUSTOM_PREFIX = "custom:";

const customOf = (theme: string, custom: CustomTheme[]) =>
  theme.startsWith(CUSTOM_PREFIX) ? custom.find((t) => t.id === theme.slice(CUSTOM_PREFIX.length)) : undefined;

/**
 * What a theme brings besides its colours: its card style and its background gradient. A custom
 * theme without its own gradient gets the default one; an unknown theme reads as the default.
 */
export function themeLook(theme: string, custom: CustomTheme[] = []): { style: CardStyle; gradient: Gradient; wash: { dark: number; light: number } } {
  if (theme.startsWith(CUSTOM_PREFIX)) {
    const c = customOf(theme, custom);
    return { style: c?.style ?? "glass", gradient: c?.gradient ?? gradientColors.aurora, wash: { dark: 0, light: 0 } };
  }
  const t = builtInThemes[theme] ?? builtInThemes[DEFAULT_THEME];
  return { style: t.style, gradient: gradientColors[t.gradient], wash: { dark: t.wash?.dark ?? 0, light: t.wash?.light ?? 0 } };
}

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
  if (withAccent) vars["--accent"] = c.accent ?? DEFAULT_ACCENT;
  return vars;
}

export interface ResolvedTheme {
  /** data-theme: dark, light, or system (the CSS then follows the device). */
  theme: "dark" | "light" | "system";
  palette: PaletteTheme;
  /** For system: the palette used when the device is in light mode. */
  lightPalette?: PaletteTheme;
}

/** The data-theme attribute and palette(s) for a theme in a mode. */
export function resolveTheme(theme: string, mode: Mode = "dark", custom: CustomTheme[] = []): ResolvedTheme {
  const c = customOf(theme, custom);
  if (c) return { theme: c.base, palette: c };
  const id = builtInThemes[theme] ? theme : DEFAULT_THEME;
  if (mode === "system") return { theme: "system", palette: builtInPalette(id, "dark")!, lightPalette: builtInPalette(id, "light")! };
  return { theme: mode, palette: builtInPalette(id, mode)! };
}

const block = (sel: string, vars: Record<string, string>) => `${sel}{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/**
 * The stylesheet for a resolved theme. `[data-palette]` on <html> outranks the light/dark token sets;
 * in system mode the light palette takes over when the device is light. With `withAccent` (accent:
 * theme) the palette's accent comes along, in each mode.
 */
export function paletteCss(r: ResolvedTheme | undefined, withAccent = false): string {
  if (!r) return "";
  let css = block(":root[data-palette]", themeVars(r.palette, withAccent));
  if (r.lightPalette) css += `@media (prefers-color-scheme: light){${block(":root[data-palette]", themeVars(r.lightPalette, withAccent))}}`;
  return css + ":root[data-palette] .bg-preset{background:var(--page)}";
}

/** The accent a theme brings in a mode (system: the dark one). */
export function themeAccent(theme: string, mode: Mode = "dark", custom: CustomTheme[] = []): string {
  return resolveTheme(theme, mode, custom).palette.colors.accent ?? DEFAULT_ACCENT;
}

/** WCAG contrast ratio between two hex colours (1–21); NaN when either isn't a hex colour. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(hex.trim());
    if (!m) return NaN;
    const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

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
 * The accent colour for the server render and the app icon: the theme's own for "theme", the
 * gradient's for "auto" (refined in the browser when there is a wallpaper), or the colour itself.
 */
export function serverAccent(accent: string, theme: string, custom: CustomTheme[] = [], mode: Mode = "dark"): string {
  if (accent === "theme") return themeAccent(theme, mode, custom);
  if (accent !== "auto") return accent;
  return themeLook(theme, custom).gradient.blobs[0] ?? DEFAULT_ACCENT;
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
