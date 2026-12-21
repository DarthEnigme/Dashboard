"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mutate } from "swr";
import { AlertTriangle, ArrowLeft, Check, Download, FileUp, Info, Search, X } from "lucide-react";
import { fetcher } from "@/lib/fetcher";
import { migrateSettings, type Settings } from "@/lib/config/schema";
import type { ClientSettings } from "@/lib/config/sanitize";
import { markSecretLists, stripMeta } from "@/lib/config/secrets";
import { CUSTOM_PREFIX, DEFAULT_THEME, resolveTheme, type CustomTheme } from "@/lib/theme";
import { lookOf, pickTheme } from "@/lib/look";
import { getPath, type FieldSpec } from "@/integrations/fields";
import { Background } from "../Background";
import { LiveReload } from "../LiveReload";
import { FieldInput, type FormValue } from "../edit/FieldInput";
import { setPath } from "../edit/FieldsDialog";
import { UsersPanel } from "../edit/UsersPanel";
import { GroupsPanel } from "../edit/GroupsPanel";
import { AuditPanel } from "../edit/AuditPanel";
import { HistoryPanel } from "../edit/HistoryPanel";
import { useConfigSave, type ConfigHashes } from "../edit/useConfigSave";
import { ImportDialog } from "../edit/ImportDialog";
import { allFields, sections, type Section } from "./sections";
import { AlertChannels } from "./AlertChannels";
import { TestAlertButton } from "./TestAlertButton";
import { UpdatesPanel } from "./UpdatesPanel";
import { ThemeEditor } from "./ThemeEditor";
import { BackupsPanel } from "./BackupsPanel";
import { ModulePicker, MODULES_URL } from "./ModulePicker";
import { TokensPanel } from "./TokensPanel";
import { IntegrationsCatalog } from "./IntegrationsCatalog";
import { ModePicker, StylePicker, ThemePicker, useLookPreview } from "./LookPickers";
import { changedFields, validateSettings } from "./validate";
import { useT } from "@/i18n/client";

type Obj = Record<string, unknown>;

function clientSettings(s: Settings): ClientSettings {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { alerts, docker, auth, ...rest } = s;
  return rest;
}

/**
 * The file as it reads now: an older look (theme: dark, the old default accent…) shows, and is saved, in the new form.
 * Lists whose items hold secrets are marked with their origins (secrets.ts), so none takes another's secret.
 */
const current = (s: Obj) => markSecretLists(migrateSettings(s) as Obj);

const matches = (f: FieldSpec, q: string) => [f.label, f.key, f.help ?? ""].some((t) => t.toLowerCase().includes(q));

const keysOf = (s: Section) => [...s.fields.map((f) => f.key), ...(s.extraKeys ?? [])];
/** The fields of Settings → Appearance: the global look. */
const lookKeys = keysOf(sections.find((s) => s.id === "appearance")!);

/**
 * `own` is the admin's own look (Account → Appearance) when they have one: the page keeps it until they
 * change an Appearance field, and goes back to it after saving or discarding.
 */
export function SettingsApp({ initial, hash, fallback, own, version }: { initial: Obj; hash: string; fallback: ClientSettings; own?: ClientSettings; version?: string }) {
  const t = useT();
  const router = useRouter();
  const [saved, setSaved] = useState<Obj>(() => current(initial));
  const [draft, setDraft] = useState<Obj>(saved);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // Remount the inputs after loading from disk: list and YAML inputs keep their own text.
  const [generation, setGeneration] = useState(0);
  const [active, setActive] = useState(sections[0].id);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; error?: boolean }>();
  const [importing, setImporting] = useState(false);
  // A sub-heading to scroll to (deep link).
  const [scrollTarget, setScrollTarget] = useState<string>();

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
      setScrollTarget(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  // Scroll once the section holding the heading is drawn (a frame later can still be too early).
  useEffect(() => {
    if (!scrollTarget) return;
    document.getElementById(scrollTarget)?.scrollIntoView({ block: "start" });
    setScrollTarget(undefined);
  }, [scrollTarget, active]);

  // Live preview of the look on the page itself; the saved look comes back when leaving. An admin with
  // their own look keeps it on the page until they change the global one here.
  const previewing = !own || lookKeys.some((k) => changed.includes(k));
  const keepLook = useLookPreview(lookOf(preview), previewing);
  // A refresh after saving drew the admin's own look again, over the new global one: come back to that.
  useEffect(() => {
    if (own && !previewing) keepLook();
  }, [own]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const reload = async () => {
    try {
      const raw = await fetcher<{ settings: Obj; hashes: ConfigHashes }>("/api/config?raw=1");
      opened(raw.hashes);
      const s = current(raw.settings);
      setSaved(s);
      setDraft(s);
      setGeneration((g) => g + 1);
    } catch (e) {
      setToast({ message: (e as Error).message, error: true });
    }
  };
  const { save: write, opened, dialog: conflict } = useConfigSave(reload, { settings: hash });

  const save = async () => {
    if (errorCount) return;
    setBusy(true);
    try {
      const sent = draft;
      await write("settings", sent);
      // The file now holds the lists in this order: their origins are marked again, and the inputs
      // that keep their own copy of them (YAML text) start again from the new ones.
      const next = markSecretLists(stripMeta(sent) as Obj);
      setSaved(next);
      // Edited while saving: that draft keeps its marks, as the layout editor does.
      if (draftRef.current === sent && JSON.stringify(next) !== JSON.stringify(sent)) {
        setDraft(next);
        setGeneration((g) => g + 1);
      }
      // The saved look is now the page's own, unless the admin has theirs: the page goes back to it,
      // and the refresh below draws it over the new global look.
      if (!own) keepLook();
      // Turning an app off or on changes what is waiting to be deleted.
      void mutate(MODULES_URL);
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

  // A theme brings its accent (pickTheme); an accent already following the theme is left as it is.
  const chooseTheme = (theme: string) =>
    setDraft((cur) => {
      const pick = pickTheme(theme);
      const next = setPath(cur, "theme", pick.theme);
      return preview.accent === pick.accent ? next : setPath(next, "accent", pick.accent);
    });

  const select = (id: string) => {
    setActive(id);
    setQuery("");
    window.history.replaceState(null, "", `#${id}`);
  };

  const q = query.trim().toLowerCase();
  const visible: { section: Section; fields: FieldSpec[] }[] = q
    ? sections.map((s) => ({ section: s, fields: allFields(s).filter((f) => matches(f, q)) })).filter((x) => x.fields.length)
    : sections.filter((s) => s.id === active).map((s) => ({ section: s, fields: s.fields }));
  const changedIn = (s: Section) => keysOf(s).filter((k) => changed.includes(k)).length;
  const errorsIn = (s: Section) => keysOf(s).filter((k) => errors[k]).length;

  const field = (f: FieldSpec) => {
    const value = getPath(draft, f.key) as FormValue;
    const onChange = (v: FormValue) => setDraft((cur) => setPath(cur, f.key, v));
    return (
      <div key={`${generation}-${f.key}`} className="flex flex-col gap-1.5" data-field={f.key}>
        {f.key === "theme" ? (
          <ThemePicker value={preview.theme ?? DEFAULT_THEME} mode={preview.mode} custom={preview.customThemes} onChange={chooseTheme} />
        ) : f.key === "cardStyle" ? (
          // Not reset by picking a theme: a style picked here stays across themes.
          <>
            <StylePicker
              name="card-style"
              value={preview.cardStyle}
              themeStyle={resolveTheme(preview.theme, preview.mode, preview.customThemes).style}
              onChange={onChange}
            />
            {f.help && <p className="text-xs text-muted/80">{t(f.help)}</p>}
          </>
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
      <Background settings={own && !previewing ? own : preview} />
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
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${!q && active === s.id ? "bg-accent text-on-accent" : "text-fg/90 hover:bg-hover"}`}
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
                {!q && section.id === "appearance" && own && (
                  <p data-own-look className="flex max-w-2xl items-start gap-2 rounded-2xl bg-track px-4 py-3 text-sm">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <span>
                      {t("You have your own look (Theme: {theme}). These settings change everyone else's; yours is under Account → Appearance.", {
                        theme: resolveTheme(own.theme, own.mode, own.customThemes).palette.label,
                      })}
                    </span>
                  </p>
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
                {!q && section.extra === "themes" && (
                  <ThemeEditor
                    themes={(getPath(draft, "customThemes") as CustomTheme[] | undefined) ?? []}
                    current={preview.theme}
                    mode={preview.mode}
                    error={errors.customThemes}
                    onChange={(list) => setDraft((cur) => setPath(cur, "customThemes", list.length ? list : undefined))}
                    onUse={(t) => chooseTheme(`${CUSTOM_PREFIX}${t.id}`)}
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
                {!q && section.extra === "integrations" && <IntegrationsCatalog />}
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
                      <a href="/api/config/export" download className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:brightness-110">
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
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 font-medium text-on-accent hover:brightness-110 disabled:opacity-50"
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

      {conflict}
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

