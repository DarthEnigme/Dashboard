"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mutate } from "swr";
import { AlertTriangle, ArrowLeft, Check, Download, FileUp, Search, X } from "lucide-react";
import { fetcher, sendJson } from "@/lib/fetcher";
import type { Settings } from "@/lib/config/schema";
import type { ClientSettings } from "@/lib/config/sanitize";
import { fontFamily } from "@/lib/fonts";
import { CUSTOM_PREFIX, DEFAULT_THEME, lookPresets, themeLook, type CustomTheme, type LookPreset, type Mode } from "@/lib/theme";
import type { FieldSpec } from "@/integrations/fields";
import { Background } from "../Background";
import { LiveReload } from "../LiveReload";
import { FieldInput, type FormValue } from "../edit/FieldInput";
import { getPath, setPath } from "../edit/FieldsDialog";
import { UsersPanel } from "../edit/UsersPanel";
import { GroupsPanel } from "../edit/GroupsPanel";
import { AuditPanel } from "../edit/AuditPanel";
import { HistoryPanel } from "../edit/HistoryPanel";
import { ImportDialog } from "../edit/ImportDialog";
import { allFields, sections, type Section } from "./sections";
import { AlertChannels } from "./AlertChannels";
import { TestAlertButton } from "./TestAlertButton";
import { UpdatesPanel } from "./UpdatesPanel";
import { ThemeEditor } from "./ThemeEditor";
import { BackupsPanel } from "./BackupsPanel";
import { ModulePicker, MODULES_URL } from "./ModulePicker";
import { TokensPanel } from "./TokensPanel";
import { applyTheme, gradientSwatch, ModePicker, setFont, setGlow, ThemePicker } from "./LookPickers";
import { changedFields, validateSettings } from "./validate";
import { useT } from "@/i18n/client";

type Obj = Record<string, unknown>;

function clientSettings(s: Settings): ClientSettings {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { alerts, docker, auth, ...rest } = s;
  return rest;
}

const matches = (f: FieldSpec, q: string) => [f.label, f.key, f.help ?? ""].some((t) => t.toLowerCase().includes(q));

export function SettingsApp({ initial, fallback, version }: { initial: Obj; fallback: ClientSettings; version?: string }) {
  const t = useT();
  const router = useRouter();
  const [saved, setSaved] = useState<Obj>(initial);
  const [draft, setDraft] = useState<Obj>(initial);
  // Remount the inputs after loading from disk: list and YAML inputs keep their own text.
  const [generation, setGeneration] = useState(0);
  const [active, setActive] = useState(sections[0].id);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; error?: boolean }>();
  const [importing, setImporting] = useState(false);

  const { errors, parsed } = useMemo(() => validateSettings(draft), [draft]);
  const changed = useMemo(() => changedFields(draft, saved), [draft, saved]);
  const dirty = changed.length > 0;
  const errorCount = Object.keys(errors).length;

  // Keep the last valid draft for the preview while a field is half-typed.
  const lastGood = useRef<ClientSettings>(fallback);
  if (parsed) lastGood.current = clientSettings(parsed);
  const preview = lastGood.current;

  // Deep links: /settings#appearance
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (sections.some((s) => s.id === id)) return setActive(id);
      // A sub-heading (#background lives in Appearance): open its section, then scroll to it.
      const owner = sections.find((s) => Object.values(s.headings ?? {}).some((h) => h.id === id));
      if (!owner) return;
      setActive(owner.id);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  // Live preview of the theme (colours in the mode, card style, gradient, accent) on the page itself; the saved
  // look is restored when leaving. data-theme/data-style/data-palette and the palette stylesheet come from it.
  type Saved = { theme: string; mode: Mode; custom: CustomTheme[]; accent: string; accentInline: string; glow?: string | number; font: string };
  const restore = useRef<Saved>(undefined);
  useEffect(() => {
    const root = document.documentElement;
    restore.current = {
      theme: fallback.theme,
      mode: fallback.mode,
      custom: fallback.customThemes,
      accent: fallback.accent,
      // "auto" is computed from the wallpaper in the browser: keep what it found.
      accentInline: root.style.getPropertyValue("--accent"),
      glow: Math.round(Number(root.style.getPropertyValue("--glow") || 0.5) * 100),
      font: root.style.getPropertyValue("--font-choice"),
    };
    return () => {
      const r = restore.current!;
      applyTheme(root, r.theme, r.mode, r.custom, r.accent);
      if (r.accent === "auto" && r.accentInline) root.style.setProperty("--accent", r.accentInline);
      setGlow(root, r.glow);
      setFont(root, r.font);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const customKey = JSON.stringify(preview.customThemes);
  useEffect(() => {
    const root = document.documentElement;
    applyTheme(root, preview.theme, preview.mode, preview.customThemes, preview.accent);
    setGlow(root, preview.glow);
    setFont(root, fontFamily(preview.font));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview.theme, preview.mode, customKey, preview.glow, preview.accent, preview.font]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const reload = useCallback(async () => {
    try {
      const raw = await fetcher<{ settings: Obj }>("/api/config?raw=1");
      setSaved(raw.settings);
      setDraft(raw.settings);
      setGeneration((g) => g + 1);
    } catch (e) {
      setToast({ message: (e as Error).message, error: true });
    }
  }, []);

  const save = async () => {
    if (errorCount) return;
    setBusy(true);
    try {
      // Card style and gradient come with the theme since 0.10: drop the old keys from the file, and
      // write an older look (theme: dark, the old default accent…) as what it reads as now.
      let data = setPath(setPath(draft, "style", undefined), "background.gradient", undefined);
      if (parsed) {
        const oldTheme = getPath(draft, "theme") !== undefined && getPath(draft, "theme") !== parsed.theme;
        if (oldTheme) data = setPath(setPath(data, "theme", parsed.theme), "mode", parsed.mode);
        if (getPath(draft, "accent") !== undefined && getPath(draft, "accent") !== parsed.accent) data = setPath(data, "accent", parsed.accent);
      }
      await sendJson("/api/config", "PUT", { file: "settings", data });
      setSaved(data);
      setDraft(data);
      // Turning an app off or on changes what is waiting to be deleted.
      void mutate(MODULES_URL);
      if (restore.current) {
        restore.current = {
          theme: preview.theme,
          mode: preview.mode,
          custom: preview.customThemes,
          accent: preview.accent,
          accentInline: restore.current.accentInline,
          glow: preview.glow,
          font: fontFamily(preview.font) ?? "",
        };
      }
      setToast({ message: t("Settings saved") });
      router.refresh();
    } catch (e) {
      setToast({ message: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const discard = () => {
    setDraft(saved);
    setGeneration((g) => g + 1);
  };

  const select = (id: string) => {
    setActive(id);
    setQuery("");
    window.history.replaceState(null, "", `#${id}`);
  };

  const q = query.trim().toLowerCase();
  const visible: { section: Section; fields: FieldSpec[] }[] = q
    ? sections.map((s) => ({ section: s, fields: allFields(s).filter((f) => matches(f, q)) })).filter((x) => x.fields.length)
    : sections.filter((s) => s.id === active).map((s) => ({ section: s, fields: s.fields }));
  const keysOf = (s: Section) => [...s.fields.map((f) => f.key), ...(s.extraKeys ?? [])];
  const changedIn = (s: Section) => keysOf(s).filter((k) => changed.includes(k)).length;
  const errorsIn = (s: Section) => keysOf(s).filter((k) => errors[k]).length;

  const field = (f: FieldSpec) => {
    const value = getPath(draft, f.key) as FormValue;
    const onChange = (v: FormValue) => setDraft((cur) => setPath(cur, f.key, v));
    return (
      <div key={`${generation}-${f.key}`} className="flex flex-col gap-1.5" data-field={f.key}>
        {f.key === "theme" ? (
          // The parsed value: an older file's theme (dark, nord…) shows as what it reads as now.
          // A theme brings its accent: picking one puts the accent back to "theme".
          <ThemePicker
            value={preview.theme ?? DEFAULT_THEME}
            mode={preview.mode}
            custom={preview.customThemes}
            onChange={(v) =>
              setDraft((cur) => {
                const next = setPath(cur, "theme", v);
                return preview.accent === "theme" ? next : setPath(next, "accent", "theme");
              })
            }
          />
        ) : f.key === "mode" ? (
          <ModePicker value={preview.mode} onChange={onChange} />
        ) : f.key === "apps" ? (
          <ModulePicker value={value} saved={getPath(saved, "apps")} onChange={onChange} />
        ) : (
          <FieldInput spec={f} value={value} onChange={onChange} />
        )}
        {errors[f.key] && (
          <p className="flex items-center gap-1 text-xs text-[var(--err)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {errors[f.key]}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <Background settings={preview} />
      <LiveReload paused={dirty} onReload={() => void reload()} version={version} />
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 pb-28 sm:px-6 lg:py-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="mb-2 flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
              <ArrowLeft className="h-4 w-4" /> {t("Dashboard")}
            </Link>
            <h1 className="text-3xl font-bold tracking-tight">{t("Settings")}</h1>
          </div>
          <label className="glass flex h-11 w-full items-center gap-2 rounded-full px-4 focus-within:ring-2 focus-within:ring-accent/60 sm:w-72">
            <Search className="h-4 w-4 shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery("")}
              placeholder={t("Search settings…")}
              aria-label={t("Search settings")}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label={t("Clear search")} className="text-muted hover:text-fg">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
        </div>

        <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
          {/* Phones: a select; wider: a sidebar. */}
          <select
            aria-label={t("Section")}
            value={active}
            onChange={(e) => select(e.target.value)}
            className="glass h-11 rounded-full px-4 text-sm lg:hidden"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <nav aria-label={t("Settings sections")} className="hidden lg:block">
            <ul className="glass sticky top-6 flex flex-col gap-0.5 rounded-2xl p-2">
              {sections.map((s) => {
                const n = changedIn(s);
                const e = errorsIn(s);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => select(s.id)}
                      aria-current={!q && active === s.id ? "page" : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${!q && active === s.id ? "bg-accent text-white" : "text-fg/90 hover:bg-hover"}`}
                    >
                      <s.icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{t(s.label)}</span>
                      {e > 0 ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-[var(--err)]" aria-label={t.plural(e, "{n} problem", "{n} problems")} />
                      ) : n > 0 ? (
                        <span className="h-2 w-2 rounded-full bg-[var(--warn)]" aria-label={t("{n} unsaved", { n })} />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex min-w-0 flex-col gap-6">
            {visible.map(({ section, fields }) => (
              <section key={section.id} className="glass flex flex-col gap-5 rounded-3xl p-5 sm:p-6" aria-labelledby={`s-${section.id}`}>
                <header>
                  <h2 id={`s-${section.id}`} className="flex items-center gap-2 text-lg font-semibold">
                    <section.icon className="h-5 w-5 text-accent" /> {t(section.label)}
                  </h2>
                  <p className="text-sm text-muted">{t(section.description)}</p>
                </header>
                {!q && section.extra === "looks" && (
                  <LookPicker
                    draft={draft}
                    custom={preview.customThemes}
                    onApply={(look) =>
                      setDraft((cur) => {
                        let next = setPath(cur, "theme", look.theme);
                        next = setPath(next, "accent", look.accent);
                        return setPath(next, "glow", look.glow);
                      })
                    }
                  />
                )}
                {fields.length > 0 && (
                  <div className="grid max-w-2xl gap-5">
                    {fields.map((f) => {
                      const h = !q && section.headings?.[f.key];
                      return h ? (
                        <Fragment key={f.key}>
                          <h3 id={h.id} className="mt-2 scroll-mt-6 border-t border-line pt-5 text-sm font-semibold tracking-wider text-muted uppercase">
                            {t(h.label)}
                          </h3>
                          {field(f)}
                        </Fragment>
                      ) : (
                        field(f)
                      );
                    })}
                  </div>
                )}
                {!q && section.extra === "looks" && (
                  <ThemeEditor
                    themes={(getPath(draft, "customThemes") as CustomTheme[] | undefined) ?? []}
                    current={preview.theme}
                    error={errors.customThemes}
                    onChange={(list) => setDraft((cur) => setPath(cur, "customThemes", list.length ? list : undefined))}
                    onUse={(t) =>
                      setDraft((cur) => {
                        // Its accent comes with it ("theme" follows the custom theme's own).
                        return setPath(setPath(cur, "theme", `${CUSTOM_PREFIX}${t.id}`), "accent", "theme");
                      })
                    }
                  />
                )}
                {!q && section.extra === "testAlert" && (
                  <>
                    <AlertChannels draft={draft} errors={errors} field={field} />
                    <TestAlertButton />
                    <TokensPanel />
                  </>
                )}
                {!q && section.extra === "updates" && <UpdatesPanel />}
                {!q && section.extra === "users" && (
                  <div className="flex flex-col gap-3 border-t border-line pt-5">
                    <h3 className="text-sm font-semibold tracking-wider text-muted uppercase">{t("Accounts")}</h3>
                    <UsersPanel />
                    <div className="mt-4">
                      <GroupsPanel />
                    </div>
                    <div className="mt-4">
                      <AuditPanel />
                    </div>
                  </div>
                )}
                {!q && section.extra === "backup" && (
                  <>
                    <BackupsPanel />
                    <h3 className="border-t border-line pt-5 text-sm font-semibold tracking-wider text-muted uppercase">{t("Config files")}</h3>
                    <div className="flex flex-wrap gap-2">
                      <a href="/api/config/export" download className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-white hover:brightness-110">
                        <Download className="h-4 w-4" /> {t("Download config (.zip)")}
                      </a>
                      <button type="button" onClick={() => setImporting(true)} className="flex items-center gap-1.5 rounded-full bg-track px-4 py-2 text-sm hover:bg-hover">
                        <FileUp className="h-4 w-4" /> {t("Import from Homepage")}
                      </button>
                    </div>
                    <p className="text-xs text-muted">{t("The download contains the files as they are on disk, including secrets that are not in env vars.")}</p>
                    <HistoryPanel
                      onRestored={() => {
                        void reload();
                        router.refresh();
                      }}
                    />
                  </>
                )}
              </section>
            ))}
            {q && !visible.length && <p className="py-16 text-center text-muted">{t("No setting matches “")}{query}”.</p>}
          </div>
        </div>
      </main>

      {(dirty || errorCount > 0) && (
        <div role="region" aria-label={t("Unsaved changes")} className="glass fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
          <span className="mr-auto">
            {errorCount > 0 ? (
              <span className="text-[var(--err)]">
                {errorCount} {errorCount === 1 ? "problem" : "problems"} {t("to fix")}
              </span>
            ) : (
              <>
                {changed.length} {t("unsaved")}{" "}{changed.length === 1 ? "change" : "changes"}
              </>
            )}
          </span>
          <button type="button" onClick={discard} className="rounded-full px-3 py-1.5 hover:bg-hover">
            {t("Discard")}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || errorCount > 0 || !dirty}
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 font-medium text-white hover:brightness-110 disabled:opacity-50"
          >
            <Check className="h-4 w-4" /> {t("Save")}
          </button>
        </div>
      )}

      {toast && (
        <div role="status" className={`glass fixed top-4 right-4 z-50 rounded-2xl px-4 py-3 text-sm ${toast.error ? "text-[var(--err)]" : ""}`}>
          {toast.message}
        </div>
      )}

      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={() => {
            setImporting(false);
            void reload();
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** One-click looks: a theme with its accent and glow (still only a draft until saved). */
function LookPicker({ draft, custom, onApply }: { draft: Obj; custom: CustomTheme[]; onApply: (look: LookPreset) => void }) {
  const t = useT();
  const glow = (getPath(draft, "glow") as string | number | undefined) ?? "subtle";
  const looks: LookPreset[] = [
    ...lookPresets,
    // Custom themes keep the current glow.
    ...custom.map((t) => ({
      id: `${CUSTOM_PREFIX}${t.id}`,
      label: t.label,
      glow,
      theme: `${CUSTOM_PREFIX}${t.id}`,
      accent: "theme",
    })),
  ];
  const current = (l: LookPreset) => getPath(draft, "accent") === l.accent && getPath(draft, "theme") === l.theme;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{t("Looks")}</span>
      <div className="flex flex-wrap gap-2">
        {looks.map((l) => (
          <button
            key={l.id}
            type="button"
            data-look={l.id}
            aria-pressed={current(l)}
            onClick={() => onApply(l)}
            className="flex items-center gap-2 rounded-full bg-track py-1 pr-4 pl-1 text-sm transition hover:bg-hover aria-pressed:ring-2 aria-pressed:ring-accent"
          >
            <span aria-hidden className="h-7 w-7 rounded-full ring-1 ring-line" style={gradientSwatch(themeLook(l.theme, custom).gradient)} />
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}
