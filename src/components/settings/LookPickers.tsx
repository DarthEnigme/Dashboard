"use client";

import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { accentOf, accentVars, builtInThemes, cardStyleOf, CUSTOM_PREFIX, customPalettes, glowAmount, glowAttr, linearGradientCss, modes, paletteCss, resolveTheme, stylePresets, type CardStyle, type CustomTheme, type Gradient, type Mode } from "@/lib/theme";
import { msg } from "@/i18n";
import { useT } from "@/i18n/client";

/*
 * Pickers and live preview for the look, shared by Settings → Appearance (the global look) and
 * each user's own Appearance dialog.
 */

function setFont(root: HTMLElement, family: string | undefined) {
  if (family) root.style.setProperty("--font-choice", family);
  else root.style.removeProperty("--font-choice");
}

function setGlow(root: HTMLElement, glow: string | number | undefined) {
  root.dataset.glow = glowAttr(glow);
  root.style.setProperty("--glow", String(glowAmount(glow) / 100));
}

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

/**
 * Draw a look on the page as the server would: the theme's colours in the mode, its card style, the
 * accent, glow and font. Accent "theme" comes from the palette stylesheet (so system mode can switch it
 * with the device); "auto" over a wallpaper is left to AutoAccent.
 */
function applyLook(root: HTMLElement, look: PreviewLook) {
  const r = resolveTheme(look.theme, look.mode, look.custom);
  const themeAccent = look.accent === "theme";
  root.dataset.theme = r.theme;
  root.dataset.style = cardStyleOf(look.cardStyle, r);
  root.dataset.palette = "";
  const sheet = document.getElementById("page-palette");
  if (sheet) sheet.textContent = paletteCss(r, themeAccent);
  if (themeAccent) for (const v of ["--accent", "--on-accent"]) root.style.removeProperty(v);
  else if (look.accent !== "auto" || !look.wallpaper) for (const [v, value] of Object.entries(accentVars(accentOf(look.accent, r)))) root.style.setProperty(v, value);
  setGlow(root, look.glow);
  setFont(root, look.font);
}

const PREVIEW_VARS = ["--accent", "--on-accent", "--glow", "--font-choice"];

/** Remember the page's look as it is now; the returned function puts it back. */
function snapshotLook(root: HTMLElement): () => void {
  const { theme, palette, style, glow } = root.dataset;
  const vars = PREVIEW_VARS.map((v) => [v, root.style.getPropertyValue(v)] as const);
  const css = document.getElementById("page-palette")?.textContent ?? "";
  return () => {
    for (const [key, value] of Object.entries({ theme, palette, style, glow })) {
      if (value === undefined) delete root.dataset[key];
      else root.dataset[key] = value;
    }
    for (const [v, value] of vars) {
      if (value) root.style.setProperty(v, value);
      else root.style.removeProperty(v);
    }
    const sheet = document.getElementById("page-palette");
    if (sheet) sheet.textContent = css;
  };
}

/**
 * Preview a look on the page while a settings screen is open, and put the page's own look back when it
 * closes. While `active` is false the page keeps its own look (put back if a preview was showing).
 * Call the returned `keep` once the look is saved: closing then leaves it as it is.
 */
export function useLookPreview(look: PreviewLook | undefined, active = true): () => void {
  const restore = useRef<() => void>(undefined);
  const shown = useRef(false);
  useEffect(() => {
    restore.current = snapshotLook(document.documentElement);
    return () => restore.current?.();
  }, []);
  const key = active && look ? JSON.stringify(look) : undefined;
  useEffect(() => {
    if (key && look) {
      applyLook(document.documentElement, look);
      shown.current = true;
    } else if (!active && shown.current) {
      restore.current?.();
      shown.current = false;
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback(() => {
    restore.current = snapshotLook(document.documentElement);
  }, []);
}

export const modeLabels: Record<Mode, string> = { dark: msg("Dark"), light: msg("Light"), system: msg("System") };

const styleNotes: Record<(typeof stylePresets)[number], string> = {
  glass: msg("Frosted glass"),
  liquid: msg("Liquid glass"),
  aero: msg("Frutiger Aero"),
  neon: msg("Glowing edges"),
};

/** Dark or light panes for every theme, or the device's choice. */
export function ModePicker({ value, onChange }: { value: string; onChange: (v: Mode) => void }) {
  const t = useT();
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Mode")}</legend>
      <div className="inline-flex w-fit gap-1 rounded-full bg-track p-1">
        {modes.map((m) => (
          <label key={m} className="cursor-pointer" data-mode-option={m}>
            <input type="radio" name="mode" value={m} checked={value === m} onChange={() => onChange(m)} className="peer sr-only" />
            <span className="block rounded-full px-4 py-1.5 text-sm text-muted transition peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
              {t(modeLabels[m])}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Grid columns that follow the width the picker has (a dialog is narrower than the viewport), not the
 * viewport: as many as fit at least `minRem` wide, at most `max`, sharing the row (gap-3 between them).
 */
const fitColumns = (minRem: number, max: number): CSSProperties => ({
  gridTemplateColumns: `repeat(auto-fill, minmax(max(${minRem}rem, calc((100% - ${max - 1} * 0.75rem) / ${max})), 1fr))`,
});

/** A small picture of a gradient, as the background draws it. */
export const gradientSwatch = (g: Gradient): CSSProperties => ({
  background: g.stops
    ? linearGradientCss(g)
    : `radial-gradient(circle at 20% 25%, ${g.blobs[0]} 0, transparent 55%), radial-gradient(circle at 85% 80%, ${g.blobs[1]} 0, transparent 55%), radial-gradient(circle at 50% 50%, ${g.blobs[2]} 0, transparent 60%), ${g.base}`,
});

/**
 * Themes: each one brings its colours, card style, gradient and accent, so the option is drawn with
 * all of them, in the chosen mode (system shows dark). The card in the middle uses the theme's style.
 */
export function ThemePicker({ value, mode, custom, onChange }: { value: string; mode: string; custom: CustomTheme[]; onChange: (v: string) => void }) {
  const t = useT();
  const ids = [...Object.keys(builtInThemes), ...custom.map((c) => `${CUSTOM_PREFIX}${c.id}`)];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Theme")}</legend>
      <div className="grid gap-3" style={fitColumns(7.5, 4)}>
        {ids.map((id) => {
          const { palette, style, gradient } = resolveTheme(id, mode === "light" ? "light" : "dark", custom);
          const c = palette.colors;
          const note = [t(styleNotes[style])];
          // A custom theme with one palette uses it whatever the mode: say which.
          const own = custom.find((c) => `${CUSTOM_PREFIX}${c.id}` === id);
          const sets = own && customPalettes(own);
          if (sets) note.unshift(t("Custom"), ...(sets.dark && sets.light ? [] : [palette.base === "light" ? t("Light") : t("Dark")]));
          return (
            <label key={id} className="min-w-0 cursor-pointer" data-theme-option={id}>
              <input type="radio" name="theme" value={id} checked={value === id} onChange={() => onChange(id)} className="peer sr-only" />
              <div className="overflow-hidden rounded-2xl ring-1 ring-line transition peer-checked:ring-2 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                <div aria-hidden className="relative flex h-20 items-end p-2.5" style={gradientSwatch(gradient)}>
                  {/* Light themes draw their glows over the bright page; a true gradient is shown as is. */}
                  {palette.base === "light" && !gradient.stops && <span className="absolute inset-0" style={{ background: c.page, opacity: 0.55 }} />}
                  <span className="relative flex h-9 w-full items-center gap-1.5 rounded-lg px-2" style={{ background: c.surface, color: c.fg, opacity: 0.95 }}>
                    {[c.accent, c.ok, c.err].map((color, i) => (
                      <span key={i} className="h-2 w-5 rounded-sm" style={{ background: color ?? "transparent" }} />
                    ))}
                  </span>
                </div>
                <div className="px-2.5 py-2" style={{ background: c.page, color: c.fg }}>
                  <span className="block truncate text-sm font-semibold" title={palette.label}>{palette.label}</span>
                  <span className="block truncate text-[11px] opacity-70">{note.join(" · ")}</span>
                </div>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const styleName = (s: CardStyle) => s[0].toUpperCase() + s.slice(1);

/**
 * A card style. Each option is drawn with its own style (data-style scopes the CSS variables). With
 * `themeStyle` (the cardStyle setting) it starts with "Theme's", drawn in the style the theme brings
 * and naming it.
 */
export function StylePicker({ value, onChange, themeStyle, name = "style" }: { value: string; onChange: (v: string) => void; themeStyle?: CardStyle; name?: string }) {
  const t = useT();
  const options = themeStyle ? (["theme", ...stylePresets] as const) : stylePresets;
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Card style")}</legend>
      <div className="grid gap-3" style={fitColumns(7, options.length)}>
        {options.map((o) => {
          const s: CardStyle = o === "theme" ? (themeStyle ?? "glass") : o;
          return (
            <label key={o} data-style={s} data-card-style-option={o} className="min-w-0 cursor-pointer">
              <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} className="peer sr-only" />
              {/* Grows with its text (a long word wraps anywhere) rather than spilling out of a fixed height. */}
              <div className="glass flex h-full min-h-20 flex-col gap-0.5 rounded-2xl p-3 transition [overflow-wrap:anywhere] peer-checked:ring-2 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                <span className="text-sm leading-snug font-semibold">{o === "theme" ? t("Theme's") : styleName(s)}</span>
                <span className="mt-auto text-xs text-muted">{o === "theme" ? styleName(s) : t(styleNotes[s])}</span>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
