/** Card styles. A theme picks one; custom themes choose theirs in the theme editor. */
export const stylePresets = ["glass", "liquid", "aero", "neon"] as const;
export type CardStyle = (typeof stylePresets)[number];

export interface Gradient {
  base: string;
  blobs: [string, string, string];
}

/** Background gradients of the built-in themes (custom themes carry their own). */
export const gradientColors: Record<string, Gradient> = {
  aurora: { base: "#090a18", blobs: ["#7c3aed", "#06b6d4", "#10b981"] },
  // Matcha Latte Panel's background: matcha greens and a latte cream on a near-black green.
  matcha: { base: "#07100b", blobs: ["#3d7a4b", "#8bbf6a", "#d8c3a0"] },
};

export interface LookPreset {
  id: string;
  label: string;
  theme: string;
  accent: string;
  glow: string | number;
}

/** One-click looks in the settings: a theme with the accent and glow that belong to it. */
export const lookPresets: LookPreset[] = [{ id: "matcha-latte", label: "Matcha Latte", theme: "matcha", accent: "#7cc48a", glow: "subtle" }];

/**
 * A colour theme from a few colours: the page, the card surface, text and status colours. Built-in
 * palettes (Nord, Dracula…) and the themes made in Settings both go through themeVars().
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

/** A built-in colour theme: its palette, plus the card style and gradient it comes with. */
export interface BuiltInTheme extends PaletteTheme {
  /** Card style (glass when missing). */
  style?: CardStyle;
  /** Background gradient: a gradientColors key (aurora when missing). */
  gradient?: string;
}

export const paletteThemes: Record<string, BuiltInTheme> = {
  // The look of Matcha Latte Panel (its v1.2.0 "London Fog" tokens), in both modes.
  matcha: { label: "Matcha Latte", base: "dark", style: "glass", gradient: "matcha", colors: { page: "#07100b", surface: "#101a14", fg: "#eef3ee", accent: "#7cc48a", ok: "#34d399", warn: "#fbbf24", err: "#fb7185", surfaceOpacity: 0.55 } },
  "matcha-light": { label: "Matcha Latte Light", base: "light", style: "glass", gradient: "matcha", colors: { page: "#eef2ea", surface: "#fafcf8", fg: "#12201a", accent: "#2f7a43", ok: "#059669", warn: "#b45309", err: "#e11d48", surfaceOpacity: 0.6 } },
  // Violet Daybreak, Peach Sunrise, Star River, Stratosphere, Cloud Line, Cruising, Bamboo Light and
  // Lagoon Morning go here once their colours are in (each with a gradientColors entry of the same id).
};

/**
 * Themes removed in 0.10, and the plain theme a setting naming one falls back to, so an older
 * settings.yaml or profile keeps loading.
 */
const LEGACY_THEMES: Record<string, "dark" | "light"> = {
  oled: "dark",
  sepia: "light",
  nord: "dark",
  dracula: "dark",
  "catppuccin-mocha": "dark",
  "catppuccin-latte": "light",
  solarized: "dark",
  gruvbox: "dark",
  "tokyo-night": "dark",
  "discord-dark": "dark",
  "discord-ash": "dark",
  "discord-onyx": "dark",
  "discord-light": "light",
};
export const normalizeTheme = (theme: string): string => LEGACY_THEMES[theme] ?? theme;

/** Starting colours for a new custom theme, per built-in theme. */
export const baseThemeColors: Record<string, PaletteTheme> = {
  dark: { label: "Dark", base: "dark", colors: { page: "#0b0b14", surface: "#1b1b2a", fg: "#f4f4f5", accent: "#8b5cf6", ok: "#34d399", warn: "#fbbf24", err: "#fb7185", surfaceOpacity: 0.45 } },
  light: { label: "Light", base: "light", colors: { page: "#eef1f8", surface: "#ffffff", fg: "#0f172a", accent: "#8b5cf6", ok: "#059669", warn: "#d97706", err: "#e11d48", surfaceOpacity: 0.55 } },
  ...paletteThemes,
};

/** A theme made in Settings → Appearance (stored in settings.yaml under customThemes). */
export interface CustomTheme {
  id: string;
  label: string;
  base: "dark" | "light";
  colors: ThemeColors;
  /** Card style; glass when missing. */
  style?: CardStyle;
  gradient?: Gradient;
}

export const CUSTOM_PREFIX = "custom:";

/** The palette (colours) behind a theme setting, or none for dark / light / system. */
function themePalette(theme: string, custom: CustomTheme[] = []): PaletteTheme | undefined {
  theme = normalizeTheme(theme);
  if (theme.startsWith(CUSTOM_PREFIX)) return custom.find((t) => t.id === theme.slice(CUSTOM_PREFIX.length));
  return paletteThemes[theme];
}

/**
 * What a theme brings besides its colours: its card style and its background gradient. A custom
 * theme without its own gradient gets the default one.
 */
export function themeLook(theme: string, custom: CustomTheme[] = []): { style: CardStyle; gradient: Gradient } {
  const t = normalizeTheme(theme);
  if (t.startsWith(CUSTOM_PREFIX)) {
    const c = custom.find((x) => x.id === t.slice(CUSTOM_PREFIX.length));
    return { style: c?.style ?? "glass", gradient: c?.gradient ?? gradientColors.aurora };
  }
  const p = paletteThemes[t];
  return { style: p?.style ?? "glass", gradient: gradientColors[p?.gradient ?? "aurora"] ?? gradientColors.aurora };
}

const mix = (color: string, pct: number, other = "transparent") => `color-mix(in srgb, ${color} ${Math.round(pct * 10) / 10}%, ${other})`;

/** The CSS variables for a palette. Accent stays with the accent setting. */
export function themeVars(p: PaletteTheme): Record<string, string> {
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
  return vars;
}

/**
 * The stylesheet for a palette theme. `[data-palette]` on <html> outranks the light/dark token sets.
 */
export function paletteCss(p: PaletteTheme | undefined): string {
  if (!p) return "";
  const decl = Object.entries(themeVars(p))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  return `:root[data-palette]{${decl}}` + `:root[data-palette] .bg-preset{background:var(--page)}`;
}

const PLAIN_THEMES = new Set(["dark", "light", "system"]);

/** The data-theme attribute and palette for any theme setting. */
export function resolveTheme(theme: string, custom: CustomTheme[] = []): { theme: string; palette?: PaletteTheme } {
  const palette = themePalette(theme, custom);
  if (palette) return { theme: palette.base, palette };
  const t = normalizeTheme(theme);
  return { theme: PLAIN_THEMES.has(t) ? t : "dark" };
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

export const DEFAULT_ACCENT = "#8b5cf6";

/** The accent to render on the server; "auto" with a wallpaper image is refined in the browser. */
export function serverAccent(accent: string, theme: string, custom: CustomTheme[] = []): string {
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
