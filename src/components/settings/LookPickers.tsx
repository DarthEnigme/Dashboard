"use client";

import type { CSSProperties } from "react";
import { builtInThemes, CUSTOM_PREFIX, glowAmount, glowAttr, linearGradientCss, modes, paletteCss, resolveTheme, stylePresets, themeLook, type CustomTheme, type Gradient, type Mode, type ThemeColors } from "@/lib/theme";
import { msg } from "@/i18n";
import { useT } from "@/i18n/client";

/*
 * Pickers and live preview for the look, shared by Settings → Appearance (the global look) and
 * each user's own Appearance dialog.
 */

export function setFont(root: HTMLElement, family: string | undefined) {
  if (family) root.style.setProperty("--font-choice", family);
  else root.style.removeProperty("--font-choice");
}

export function setGlow(root: HTMLElement, glow: string | number | undefined) {
  root.dataset.glow = glowAttr(glow);
  root.style.setProperty("--glow", String(glowAmount(glow) / 100));
}

/**
 * A theme on the page: its colours in the mode, light or dark base, the card style it comes with, and
 * the accent (accent "theme" takes the palette's own, in each mode; "auto" is left to AutoAccent).
 */
export function applyTheme(root: HTMLElement, theme: string, mode: Mode, custom: CustomTheme[] = [], accent?: string) {
  const r = resolveTheme(theme, mode, custom);
  root.dataset.theme = r.theme;
  root.dataset.style = themeLook(theme, custom).style;
  root.dataset.palette = "";
  const style = document.getElementById("page-palette");
  if (style) style.textContent = paletteCss(r, accent === "theme");
  if (accent === "theme") root.style.removeProperty("--accent");
  else if (accent && /^#[0-9a-f]{3,8}$/i.test(accent)) root.style.setProperty("--accent", accent);
}

const modeLabels: Record<Mode, string> = { dark: msg("Dark"), light: msg("Light"), system: msg("System") };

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
            <span className="block rounded-full px-4 py-1.5 text-sm text-muted transition peer-checked:bg-accent peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
              {t(modeLabels[m])}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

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
  const side = mode === "light" ? "light" : "dark";
  const options: { id: string; label: string; base: "dark" | "light"; colors: ThemeColors; isCustom?: boolean }[] = [
    ...Object.entries(builtInThemes).map(([id, th]) => ({ id, label: th.label, base: side, colors: th[side] }) as const),
    ...custom.map((c) => ({ id: `${CUSTOM_PREFIX}${c.id}`, label: c.label, base: c.base, colors: c.colors, isCustom: true })),
  ];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Theme")}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {options.map((o) => {
          const look = themeLook(o.id, custom);
          const note = [t(styleNotes[look.style])];
          if (o.isCustom) note.unshift(t("Custom"), o.base === "light" ? t("Light") : t("Dark"));
          return (
            <label key={o.id} className="cursor-pointer" data-theme-option={o.id}>
              <input type="radio" name="theme" value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="peer sr-only" />
              <div className="overflow-hidden rounded-2xl ring-1 ring-line transition peer-checked:ring-2 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                <div aria-hidden className="relative flex h-20 items-end p-2.5" style={gradientSwatch(look.gradient)}>
                  {/* Light themes draw their glows over the bright page; a true gradient is shown as is. */}
                  {o.base === "light" && !look.gradient.stops && <span className="absolute inset-0" style={{ background: o.colors.page, opacity: 0.55 }} />}
                  <span
                    className="relative flex h-9 w-full items-center gap-1.5 rounded-lg px-2"
                    style={{ background: o.colors.surface, color: o.colors.fg, opacity: 0.95 }}
                  >
                    {[o.colors.accent, o.colors.ok, o.colors.err].map((c, i) => (
                      <span key={i} className="h-2 w-5 rounded-sm" style={{ background: c ?? "transparent" }} />
                    ))}
                  </span>
                </div>
                <div className="px-2.5 py-2" style={{ background: o.colors.page, color: o.colors.fg }}>
                  <span className="block truncate text-sm font-semibold">{o.label}</span>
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

/** The card style of a custom theme. Each option is drawn with its own style (data-style scopes the CSS variables). */
export function StylePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Card style")}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stylePresets.map((s) => (
          <label key={s} data-style={s} className="cursor-pointer">
            <input type="radio" name="style" value={s} checked={value === s} onChange={() => onChange(s)} className="peer sr-only" />
            <div className="glass flex h-20 flex-col justify-end rounded-2xl p-3 transition peer-checked:ring-2 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
              <span className="text-sm font-semibold capitalize">{s}</span>
              <span className="text-xs text-muted">{t(styleNotes[s])}</span>
            </div>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
