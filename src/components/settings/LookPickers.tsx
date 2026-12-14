"use client";

import type { CSSProperties } from "react";
import { baseThemeColors, CUSTOM_PREFIX, glowAmount, glowAttr, paletteCss, paletteThemes, linearGradientCss, resolveTheme, stylePresets, themeLook, type CustomTheme, type Gradient } from "@/lib/theme";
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

/** A theme on the page: its colours, light or dark base, and the card style it comes with. */
export function applyTheme(root: HTMLElement, theme: string, custom: CustomTheme[] = []) {
  const a = resolveTheme(theme, custom);
  root.dataset.theme = a.theme;
  root.dataset.style = themeLook(theme, custom).style;
  if (a.palette) root.dataset.palette = "";
  else delete root.dataset.palette;
  const style = document.getElementById("page-palette");
  if (style) style.textContent = paletteCss(a.palette);
}

const plainThemes: { id: string; label: string }[] = [
  { id: "dark", label: msg("Dark") },
  { id: "light", label: msg("Light") },
  { id: "system", label: msg("System") },
];

const styleNotes: Record<(typeof stylePresets)[number], string> = {
  glass: msg("Frosted glass"),
  liquid: msg("Liquid glass"),
  aero: msg("Frutiger Aero"),
  neon: msg("Glowing edges"),
};

/** A small picture of a gradient, as the background draws it. */
export const gradientSwatch = (g: Gradient): CSSProperties => ({
  background: g.stops
    ? linearGradientCss(g)
    : `radial-gradient(circle at 20% 25%, ${g.blobs[0]} 0, transparent 55%), radial-gradient(circle at 85% 80%, ${g.blobs[1]} 0, transparent 55%), radial-gradient(circle at 50% 50%, ${g.blobs[2]} 0, transparent 60%), ${g.base}`,
});

/**
 * Themes: each one brings its colours, card style and background gradient, so the option is drawn
 * with all three (the card in the middle uses the theme's own card style).
 */
export function ThemePicker({ value, custom, onChange }: { value: string; custom: CustomTheme[]; onChange: (v: string) => void }) {
  const t = useT();
  const options = [
    ...plainThemes.map((p) => ({ id: p.id, label: t(p.label), base: p.id === "light" ? "light" : "dark", colors: baseThemeColors[p.id === "system" ? "dark" : p.id].colors })),
    ...Object.entries(paletteThemes).map(([id, p]) => ({ id, label: p.label, base: p.base, colors: p.colors })),
    ...custom.map((c) => ({ id: `${CUSTOM_PREFIX}${c.id}`, label: c.label, base: c.base, colors: c.colors, isCustom: true })),
  ];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-xs font-medium text-muted">{t("Theme")}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {options.map((o) => {
          const look = themeLook(o.id, custom);
          const note = [o.id === "system" ? t("Follows the OS") : o.base === "light" ? t("Light") : t("Dark"), t(styleNotes[look.style])];
          if ("isCustom" in o) note.unshift(t("Custom"));
          return (
            <label key={o.id} className="cursor-pointer" data-theme-option={o.id}>
              <input type="radio" name="theme" value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="peer sr-only" />
              <div className="overflow-hidden rounded-2xl ring-1 ring-line transition peer-checked:ring-2 peer-checked:ring-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                <div aria-hidden className="relative flex h-20 items-end p-2.5" style={gradientSwatch(look.gradient)}>
                  {/* Light themes draw their glows over the bright page; a true gradient is shown as is. */}
                  {o.base === "light" && !look.gradient.stops && <span className="absolute inset-0" style={{ background: o.colors.page, opacity: 0.55 }} />}
                  <span data-style={look.style} data-theme={o.base} className="glass relative flex h-9 w-full items-center gap-1.5 rounded-lg px-2">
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
