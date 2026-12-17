"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Copy, Download, FileUp, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import { builtInThemes, contrastRatio, CUSTOM_PREFIX, customPalettes, DEFAULT_THEME, resolveTheme, stylePresets, type CardStyle, type CustomTheme, type Mode, type ThemeColors } from "@/lib/theme";
import { modeLabels, StylePicker } from "./LookPickers";
import { inputBase, inputClass } from "../edit/FieldInput";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n";

const colorFields: { key: keyof ThemeColors; label: string; help?: string }[] = [
  { key: "page", label: msg("Background") },
  { key: "surface", label: msg("Cards") },
  { key: "fg", label: msg("Text") },
  { key: "accent", label: msg("Accent"), help: msg("Applied with the theme") },
  { key: "ok", label: "OK" },
  { key: "warn", label: msg("Warning") },
  { key: "err", label: msg("Error") },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "theme";

function uniqueId(base: string, taken: string[]) {
  let id = slug(base);
  for (let n = 2; taken.includes(id); n++) id = `${slug(base)}-${n}`;
  return id;
}

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** A palette with at least its page, card and text colours. */
const palette = (c: unknown): ThemeColors | undefined => {
  const p = c as Partial<ThemeColors> | undefined;
  return p && typeof p === "object" && p.page && p.surface && p.fg ? (p as ThemeColors) : undefined;
};

/**
 * Accepts one theme or a list, as exported here: with a dark and a light palette, or one palette in
 * `colors` (older exports). Ids are made unique against the existing ones.
 */
export function parseThemeImport(text: string, taken: string[]): CustomTheme[] {
  const data = JSON.parse(text) as unknown;
  const list = (Array.isArray(data) ? data : [data]) as Partial<CustomTheme>[];
  const out: CustomTheme[] = [];
  for (const t of list) {
    if (!t || typeof t !== "object") throw new Error("Not a Dashboard theme");
    const base = t.base === "light" ? "light" : "dark";
    const sets = { colors: palette(t.colors), dark: palette(t.dark), light: palette(t.light) };
    if (!(sets[base] ?? sets.colors)) throw new Error("Not a Dashboard theme: needs colors (or dark and light) with page, surface and fg");
    const id = uniqueId(t.id ?? t.label ?? "theme", [...taken, ...out.map((o) => o.id)]);
    const style = (stylePresets as readonly string[]).includes(t.style ?? "") ? (t.style as CardStyle) : undefined;
    const theme: CustomTheme = { id, label: String(t.label ?? id).slice(0, 40), base };
    for (const [key, value] of Object.entries(sets)) if (value) theme[key as "colors"] = value;
    out.push({ ...theme, ...(style ? { style } : {}), ...(t.gradient ? { gradient: t.gradient } : {}), ...(t.wash && typeof t.wash === "object" ? { wash: t.wash } : {}) });
  }
  return out;
}

/** The mode a built-in theme's gradient is designed for: the one where it isn't covered. */
const designedFor = (id: string): "dark" | "light" => (builtInThemes[id].wash?.dark ? "light" : "dark");

/**
 * Settings → Appearance → Custom themes: make colour themes from a few colours, preview them live
 * (the theme being edited is applied while it's selected), and share them as JSON.
 */
export function ThemeEditor({
  themes,
  current,
  mode,
  error,
  onChange,
  onUse,
}: {
  themes: CustomTheme[];
  current: string;
  /** The mode being previewed: the editor opens on that palette. */
  mode: Mode;
  error?: string;
  onChange: (list: CustomTheme[]) => void;
  onUse: (t: CustomTheme) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState<string>();
  const [from, setFrom] = useState(DEFAULT_THEME);
  const [importError, setImportError] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const ids = themes.map((t) => t.id);

  const update = (id: string, patch: Partial<CustomTheme>) => onChange(themes.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const create = () => {
    const { palette: dark, lightPalette: light, style, gradient: g, wash } = resolveTheme(from, "system");
    const id = uniqueId(`my-${slug(dark.label)}`, ids);
    // Both palettes, the card style, the gradient (exact stops included) and how it is softened come along,
    // so the copy starts out the same in every mode.
    const t: CustomTheme = {
      id,
      label: `My ${dark.label}`,
      base: designedFor(from),
      dark: { ...dark.colors },
      light: { ...light!.colors },
      style,
      gradient: { base: g.base, blobs: [...g.blobs], ...(g.stops ? { stops: g.stops.map(([c, p]): [string, number] => [c, p]) } : {}) },
      ...(wash.dark || wash.light ? { wash: { ...wash } } : {}),
    };
    onChange([...themes, t]);
    setEditing(id);
    onUse(t);
  };

  const importFile = async (f: File) => {
    try {
      const added = parseThemeImport(await f.text(), ids);
      onChange([...themes, ...added]);
      setImportError(undefined);
    } catch (e) {
      setImportError((e as Error).message);
    }
  };

  return (
    <div id="themes" className="flex scroll-mt-6 flex-col gap-3 border-t border-line pt-5">
      <h3 className="text-sm font-semibold tracking-wider text-muted uppercase">{t("Custom themes")}</h3>
      <p className="-mt-1 text-xs text-muted">{t("Pick a card style and a few colours; everything else (borders, hovers, charts grid) is derived from them. The theme you edit is previewed while it's selected.")}</p>

      {themes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {themes.map((th) => {
            const active = current === `${CUSTOM_PREFIX}${th.id}`;
            const sets = customPalettes(th);
            const both = !!(sets.dark && sets.light);
            const shown = (both && mode !== "system" ? sets[mode] : sets[th.base]) ?? ({} as ThemeColors);
            return (
              <li key={th.id} className="rounded-2xl ring-1 ring-line" data-custom-theme={th.id}>
                <div className="flex flex-wrap items-center gap-2 p-2">
                  <span aria-hidden className="flex h-9 w-14 items-end gap-0.5 rounded-lg p-1 ring-1 ring-line" style={{ background: shown.page }}>
                    {[shown.surface, shown.accent, shown.fg].map((c, i) => (
                      <span key={i} className="h-3 flex-1 rounded-sm" style={{ background: c ?? "transparent" }} />
                    ))}
                  </span>
                  <span className="mr-auto min-w-0">
                    <span className="block truncate text-sm font-medium">{th.label}</span>
                    <span className="block text-xs text-muted">
                      {both ? t("Dark and light") : t(modeLabels[th.base])} · {th.id}
                    </span>
                  </span>
                  {active ? (
                    <span className="rounded-full bg-accent/20 px-3 py-1 text-xs font-medium text-accent">{t("In use")}</span>
                  ) : (
                    <button type="button" onClick={() => onUse(th)} className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-on-accent hover:brightness-110">
                      {t("Use")}
                    </button>
                  )}
                  <IconButton label={t("Edit {name}", { name: th.label })} onClick={() => setEditing(editing === th.id ? undefined : th.id)} pressed={editing === th.id}>
                    <Pencil className="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label={t("Duplicate {name}", { name: th.label })}
                    onClick={() => onChange([...themes, { ...structuredClone(th), id: uniqueId(`${th.id}-copy`, ids), label: t("{name} copy", { name: th.label }).slice(0, 40) }])}
                  >
                    <Copy className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={t("Export {name}", { name: th.label })} onClick={() => download(`${th.id}.dashboard-theme.json`, th)}>
                    <Download className="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label={active ? t("Pick another theme before deleting this one") : t("Delete {name}", { name: th.label })}
                    disabled={active}
                    onClick={() => onChange(themes.filter((x) => x.id !== th.id))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
                {editing === th.id && <ThemeForm theme={th} mode={mode} onChange={(patch) => update(th.id, patch)} />}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="flex items-center gap-1 text-xs text-[var(--err)]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">{t("Start from")}</span>
          <select aria-label={t("Start from")} value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputBase} w-44`}>
            {Object.entries(builtInThemes).map(([id, th]) => (
              <option key={id} value={id}>
                {th.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={create} className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:brightness-110">
          <Plus className="h-4 w-4" /> {t("New theme")}
        </button>
        <button type="button" onClick={() => file.current?.click()} className="flex items-center gap-1.5 rounded-full bg-track px-4 py-2 text-sm hover:bg-hover">
          <FileUp className="h-4 w-4" /> {t("Import JSON")}
        </button>
        {themes.length > 1 && (
          <button type="button" onClick={() => download("dashboard-themes.json", themes)} className="flex items-center gap-1.5 rounded-full bg-track px-4 py-2 text-sm hover:bg-hover">
            <Download className="h-4 w-4" /> {t("Export all")}
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = "";
          }}
        />
      </div>
      {importError && <p className="text-xs text-[var(--err)]">{importError}</p>}
    </div>
  );
}

function IconButton({ label, onClick, pressed, disabled, children }: { label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-hover hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-hover aria-pressed:text-fg"
    >
      {children}
    </button>
  );
}

function ThemeForm({ theme, mode, onChange }: { theme: CustomTheme; mode: Mode; onChange: (patch: Partial<CustomTheme>) => void }) {
  const t = useT();
  const sets = customPalettes(theme);
  const both = !!(sets.dark && sets.light);
  // The palette being edited: the previewed mode's, when the theme has both.
  const [edit, setEdit] = useState<"dark" | "light">(both && mode !== "system" ? mode : theme.base);
  const c = sets[edit];
  // Write the palette where the theme keeps it: its own key, or colors for an older one-palette theme.
  const setColors = (colors: ThemeColors) => onChange({ [theme[edit] ? edit : "colors"]: colors });
  const setColor = (key: keyof ThemeColors, v: string | number | undefined) => c && setColors({ ...c, [key]: v });
  // An older theme gets the other palette: it starts from the default theme's, and the theme keeps both.
  const addPalette = () =>
    onChange({ colors: undefined, [theme.base]: sets[theme.base], [edit]: { ...builtInThemes[DEFAULT_THEME][edit] } });
  // A one-palette theme moved to the other mode: its palette goes along.
  const moveBase = (base: "dark" | "light") => {
    onChange({ base, colors: sets[theme.base], dark: undefined, light: undefined });
    setEdit(base);
  };
  const g = theme.gradient;

  return (
    <div className="grid gap-4 border-t border-line p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
          {t("Name")}
          <input value={theme.label} maxLength={40} onChange={(e) => onChange({ label: e.target.value })} className={inputClass} />
        </label>
        {both ? (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            {t("Gradient made for")}
            <select value={theme.base} onChange={(e) => onChange({ base: e.target.value as "dark" | "light" })} className={inputClass}>
              <option value="dark">{t("Dark mode (softened in light mode)")}</option>
              <option value="light">{t("Light mode (softened in dark mode)")}</option>
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            {t("Based on")}
            <select value={theme.base} onChange={(e) => moveBase(e.target.value as "dark" | "light")} className={inputClass}>
              <option value="dark">{t("dark (light text, dark panes)")}</option>
              <option value="light">{t("light (dark text, bright panes)")}</option>
            </select>
          </label>
        )}
      </div>

      <StylePicker value={theme.style ?? "glass"} onChange={(v) => onChange({ style: v as CardStyle })} />

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-medium text-muted">{t("Palette")}</legend>
        <div className="inline-flex w-fit gap-1 rounded-full bg-track p-1">
          {(["dark", "light"] as const).map((m) => (
            <label key={m} className="cursor-pointer" data-palette-option={m}>
              <input type="radio" name={`palette-${theme.id}`} value={m} checked={edit === m} onChange={() => setEdit(m)} className="peer sr-only" />
              <span className="block rounded-full px-4 py-1.5 text-sm text-muted transition peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                {t(modeLabels[m])}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {!c ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-row p-3 text-sm">
          <span className="mr-auto text-muted">
            {t(theme.base === "dark" ? "This theme has only a dark palette, used in every mode." : "This theme has only a light palette, used in every mode.")}
          </span>
          <button type="button" onClick={addPalette} className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-on-accent hover:brightness-110">
            <Plus className="h-4 w-4" /> {t(edit === "light" ? "Add a light palette" : "Add a dark palette")}
          </button>
        </div>
      ) : (
        <PaletteFields key={edit} colors={c} base={edit} setColor={setColor} />
      )}

      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!g}
            onChange={(e) => {
              const p = c ?? sets[theme.base]!;
              onChange({ gradient: e.target.checked ? { base: p.page, blobs: [p.accent ?? "#8b5cf6", p.surface, p.ok ?? p.fg] } : undefined });
            }}
            className="accent-[var(--accent)]"
          />
          {t("Own background gradient")}
          <Wand2 className="h-3.5 w-3.5 text-muted" aria-hidden />
        </label>
        {g?.stops ? (
          // A true top-to-bottom gradient: its stops, top first (positions are kept).
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {g.stops.map(([color, at], i) => (
              <ColorInput
                key={i}
                label={t("Stop {n} ({at}%)", { n: i + 1, at })}
                value={color}
                onChange={(v) => {
                  const stops = g.stops!.map((s): [string, number] => [s[0], s[1]]);
                  stops[i] = [v ?? color, at];
                  const c = stops.map((s) => s[0]);
                  onChange({ gradient: { base: c[0], blobs: [c[1], c[Math.floor(c.length / 2)], c[c.length - 2]], stops } });
                }}
              />
            ))}
          </div>
        ) : g && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <ColorInput label={t("Gradient base")} value={g.base} onChange={(v) => onChange({ gradient: { ...g, base: v ?? g.base } })} />
            {g.blobs.map((b, i) => (
              <ColorInput
                key={i}
                label={t("Glow {n}", { n: i + 1 })}
                value={b}
                onChange={(v) => {
                  const blobs = [...g.blobs] as [string, string, string];
                  blobs[i] = v ?? b;
                  onChange({ gradient: { ...g, blobs } });
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** The colours of one palette, its card opacity and how readable its text is. */
function PaletteFields({ colors: c, base, setColor }: { colors: ThemeColors; base: "dark" | "light"; setColor: (key: keyof ThemeColors, v: string | number | undefined) => void }) {
  const t = useT();
  const text = contrastRatio(c.fg, c.page);
  const onCards = contrastRatio(c.fg, c.surface);
  const low = Math.min(text, onCards);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {colorFields.map((f) => (
          <ColorInput key={f.key} label={f.label} value={c[f.key] as string | undefined} optional={!["page", "surface", "fg"].includes(f.key)} onChange={(v) => setColor(f.key, v)} />
        ))}
      </div>

      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
        {t("Card opacity")}
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={c.surfaceOpacity ?? (base === "light" ? 0.6 : 0.55)}
            onChange={(e) => setColor("surfaceOpacity", Number(e.target.value))}
            className="h-8 flex-1 accent-[var(--accent)]"
          />
          <span className="w-12 text-right text-sm text-fg tabular-nums">{Math.round((c.surfaceOpacity ?? (base === "light" ? 0.6 : 0.55)) * 100)}%</span>
        </div>
      </label>

      <p className={`flex items-center gap-1.5 text-xs ${low < 4.5 ? "text-[var(--warn)]" : "text-muted"}`} role={low < 4.5 ? "alert" : undefined}>
        {low < 4.5 && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
        {t("Text contrast")}{" "}{Number.isFinite(text) ? text.toFixed(1) : "?"}{t(":1 on the background,")}{" "}{Number.isFinite(onCards) ? onCards.toFixed(1) : "?"}{t(":1 on cards")}
        {low < 4.5 ? t(" — below 4.5:1, text will be hard to read.") : "."}
      </p>
    </>
  );
}

function ColorInput({ label, value, optional, onChange }: { label: string; value?: string; optional?: boolean; onChange: (v: string | undefined) => void }) {
  const t = useT();
  label = t(label);
  const [text, setText] = useState(value ?? "");
  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
      {label}
      <span className="flex gap-1.5">
        <input
          type="color"
          aria-label={t("{name} colour picker", { name: label })}
          value={/^#[0-9a-f]{6}$/i.test(value ?? "") ? value : "#000000"}
          onChange={(e) => {
            setText(e.target.value);
            onChange(e.target.value);
          }}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-line bg-transparent"
        />
        <input
          value={text}
          aria-label={label}
          placeholder={optional ? "default" : "#000000"}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            const v = e.target.value.trim();
            if (!v && optional) onChange(undefined);
            else if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) onChange(v);
          }}
          className={`${inputBase} h-9 w-full min-w-0 px-2 font-mono text-xs text-fg`}
        />
      </span>
    </label>
  );
}
