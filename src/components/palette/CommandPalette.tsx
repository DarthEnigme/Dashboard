"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import useSWR from "swr";
import {
  ArrowLeft,
  Bookmark,
  Command,
  CornerDownLeft,
  ExternalLink,
  Info,
  LayoutGrid,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Power,
  Search,
  Settings2,
  Activity,
  type LucideIcon,
} from "lucide-react";
import { fetcher, sendJson } from "@/lib/fetcher";
import { scoreItem } from "@/lib/fuzzy";
import { keywordsOf, search } from "@/integrations/catalog";
import { useIntegrations } from "../edit/useIntegrations";
import { listTabs } from "@/lib/tabs";
import { cardStyleSettings, modes } from "@/lib/config/schema";
import { builtInThemes, CUSTOM_PREFIX, GLOW_ALIASES } from "@/lib/theme";
import { pickTheme } from "@/lib/look";
import { modeLabels } from "../settings/LookPickers";
import type { ClientConfig, ClientService } from "@/lib/config/sanitize";
import type { ClientAuth } from "@/lib/auth";
import type { ServiceAction } from "@/integrations/types";
import { allFields, sections } from "../settings/sections";
import { sectionsFor } from "@/lib/sections";
import { msg } from "@/i18n";
import { useT } from "@/i18n/client";

export interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  group: string;
  icon: LucideIcon;
  /** Extra words to match on. */
  keywords?: string;
  /** Enter. */
  run: () => void | Promise<void>;
  /** Shift+Enter, e.g. a service's details page instead of its link. */
  alt?: { label: string; run: () => void };
  /** Keep the palette open after running (opens a sub-list). */
  stay?: boolean;
}

type Mode = { kind: "root" } | { kind: "actions"; service: ClientService } | { kind: "confirm"; service: ClientService; action: ServiceAction };

/** "add sonarr" (or French "ajouter sonarr"): add a service with that integration. */
const ADD_PREFIX = /^(add|ajouter)\b\s*/i;

const RECENT_KEY = "dashboard.palette.recent";
const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const pushRecent = (id: string) => {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((r) => r !== id)].slice(0, 6)));
  } catch {
    // private mode: no recents
  }
};

/**
 * Ctrl/⌘+K: jump to any service, bookmark, tab, page or setting, run container/VM actions and a
 * few commands. Everything the viewer may not see is already filtered out by /api/config.
 */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { data: config } = useSWR<ClientConfig>("/api/config", fetcher);
  const { data: auth } = useSWR<ClientAuth>("/api/auth", fetcher);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>({ kind: "root" });
  const [status, setStatus] = useState<{ text: string; error?: boolean; busy?: boolean }>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const recent = useMemo(readRecent, []);
  const integrations = useIntegrations();

  const isAdmin = auth?.user?.role === "admin";
  const target = config?.settings.target ?? "_blank";
  const onDashboard = !!config && !/^\/(finance|settings|service|login|setup)\b/.test(pathname);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  /** The dashboard's editor, optionally adding a service with this integration (see Dashboard). */
  const openEditor = (add?: string) => {
    if (onDashboard) window.dispatchEvent(new CustomEvent("page:edit", { detail: { add } }));
    else window.location.href = add ? `/#add=${encodeURIComponent(add)}` : "/#edit";
  };
  /** A service also answers to its integration's name, aliases and category. */
  const integrationWords = (type?: string) => {
    const info = type ? integrations?.get(type) : undefined;
    return info ? keywordsOf(info, t) : "";
  };

  const rootItems = useMemo<PaletteItem[]>(() => {
    if (!config) return [];
    const items: PaletteItem[] = [];
    const tabs = listTabs(config.settings.tabs, config.services);
    for (const g of config.services) {
      for (const s of g.services) {
        const details = { label: t("Details"), run: () => go(`/service/${encodeURIComponent(s.id)}`) };
        items.push({
          id: `svc:${s.id}`,
          title: s.name,
          subtitle: [g.name, s.description].filter(Boolean).join(" · "),
          group: msg("Services"),
          icon: s.href ? ExternalLink : Info,
          keywords: `${g.name} ${s.widget ?? ""} ${integrationWords(s.widget)}`,
          run: s.href
            ? () => {
                onClose();
                window.open(s.href, target);
              }
            : details.run,
          alt: details,
        });
        if (auth?.user?.permissions.includes("actions") && s.actions) {
          items.push({
            id: `act:${s.id}`,
            title: t("Actions for {name}…", { name: s.name }),
            subtitle: t("Start, stop, restart"),
            group: msg("Actions"),
            icon: Power,
            keywords: `${s.widget ?? ""} restart start stop reboot`,
            stay: true,
            run: () => {
              setMode({ kind: "actions", service: s });
              setQuery("");
            },
          });
        }
      }
    }
    for (const g of config.bookmarks) {
      for (const l of g.links) {
        items.push({
          id: `bm:${g.name}:${l.name}`,
          title: l.name,
          subtitle: g.name,
          group: msg("Bookmarks"),
          icon: Bookmark,
          keywords: l.description,
          run: () => {
            onClose();
            window.open(l.href, target);
          },
        });
      }
    }
    if (tabs.length > 1) {
      for (const tab of tabs) items.push({ id: `tab:${tab.slug}`, title: tab.name, subtitle: t("Tab"), group: t("Go to"), icon: LayoutGrid, run: () => go(`/${tab.slug}`) });
    }
    if (pathname !== "/" || tabs.length < 2) items.push({ id: "page:/", title: t("Dashboard"), group: t("Go to"), icon: LayoutGrid, run: () => go("/") });
    if (onDashboard) {
      items.push({ id: "panel:monitor", title: t("Monitoring"), subtitle: t("Status of every checked service (m)"), group: t("Go to"), icon: Activity, keywords: "status uptime down", run: () => {
          onClose();
          window.dispatchEvent(new Event("page:monitor"));
        },
      });
    }
    for (const s of sectionsFor(auth?.user?.permissions)) items.push({ id: `page:${s.href}`, title: t(s.label), group: t("Go to"), icon: s.icon, keywords: s.keywords, run: () => go(s.href) });
    if (auth?.canEdit) {
      for (const sec of sections) {
        items.push({
          id: `set:${sec.id}`,
          title: t("Settings: {name}", { name: t(sec.label) }),
          subtitle: sec.description,
          group: msg("Settings"),
          icon: sec.icon ?? Settings2,
          keywords: allFields(sec).map((f) => f.label).join(" "),
          run: () => go(`/settings#${sec.id}`),
        });
        for (const h of Object.values(sec.headings ?? {}))
          items.push({
            id: `set:${h.id}`,
            title: t("Settings: {name}", { name: t(h.label) }),
            subtitle: t("In {name}", { name: t(sec.label) }),
            group: msg("Settings"),
            icon: sec.icon ?? Settings2,
            keywords: "wallpaper image gradient",
            run: () => go(`/settings#${h.id}`),
          });
      }
      if (isAdmin) {
        items.push({
          id: "cmd:updates",
          title: t("Check for updates"),
          group: msg("Commands"),
          icon: Settings2,
          keywords: "update upgrade version release",
          run: () => go("/settings#updates"),
        });
      }
      items.push({
        id: "cmd:edit",
        title: t("Edit dashboard"),
        group: msg("Commands"),
        icon: Pencil,
        keywords: "editor add service",
        run: () => {
          onClose();
          openEditor();
        },
      });
    }
    // Your own look (Settings → Appearance sets everyone's).
    if (auth?.user) {
      // `patch` is what it saves; its first key names the setting.
      const command = (id: string, title: string, patch: Record<string, unknown>, icon: LucideIcon): PaletteItem => ({
        id,
        title,
        group: msg("Commands"),
        icon,
        keywords: `${Object.keys(patch)[0]} appearance`,
        stay: true,
        run: async () => {
          setStatus({ text: `${title}…`, busy: true });
          try {
            await sendJson("/api/profile/prefs", "PATCH", patch);
            setStatus({ text: t("{name}: saved", { name: title }) });
            router.refresh();
            setTimeout(onClose, 700);
          } catch (e) {
            setStatus({ text: (e as Error).message, error: true });
          }
        },
      });
      const themeNames: [string, string][] = [
        ...Object.entries(builtInThemes).map(([id, t]): [string, string] => [id, t.label]),
        ...(config.settings.customThemes ?? []).map((t): [string, string] => [`${CUSTOM_PREFIX}${t.id}`, t.label]),
      ];
      // Every option: the viewer's own look may differ from the global one in config.settings.
      // A theme brings its accent too.
      for (const [name, label] of themeNames) items.push(command(`cmd:theme:${name}`, t("Theme: {name}", { name: label }), pickTheme(name), Palette));
      for (const m of modes) items.push(command(`cmd:mode:${m}`, t("Mode: {name}", { name: t(modeLabels[m]) }), { mode: m }, Palette));
      // A card style stays when the theme changes; "theme" follows the theme's own.
      for (const s of cardStyleSettings)
        items.push(command(`cmd:card-style:${s}`, s === "theme" ? t("Card style: the theme's") : t("Card style: {name}", { name: s[0].toUpperCase() + s.slice(1) }), { cardStyle: s }, Palette));
      // The glow levels' amounts; the level "none" reads "off".
      for (const [label, g] of [["off", GLOW_ALIASES.none], ["subtle", GLOW_ALIASES.subtle], ["strong", GLOW_ALIASES.strong]] as const)
        items.push(command(`cmd:glow:${label}`, t("Hover glow: {name}", { name: t(label) }), { glow: g }, Palette));
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, auth, pathname, isAdmin, target, onDashboard, integrations]);

  // "Add <integration>…" for editors, from the catalog's search: "add sonarr" asks for them (more
  // of them, listed first), a bare "sonarr" offers a few after the other matches.
  const wanted = query.trim().replace(ADD_PREFIX, "");
  const asked = wanted !== query.trim();
  const addItems = useMemo<PaletteItem[]>(() => {
    if (!auth?.canEdit || !integrations || !query.trim()) return [];
    return search(wanted, integrations.list, t).slice(0, asked ? 8 : 3).map((i) => ({
      id: `add:${i.type}`,
      title: t("Add {name}…", { name: t(i.label) }),
      subtitle: t(i.description),
      group: msg("Commands"),
      icon: Plus,
      run: () => {
        onClose();
        openEditor(i.type);
      },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, auth?.canEdit, integrations, onDashboard]);

  // Live action list for one service.
  const service = mode.kind === "root" ? undefined : mode.service;
  const { data: actions, error: actionsError } = useSWR<ServiceAction[]>(
    mode.kind === "actions" ? `/api/actions/${encodeURIComponent(mode.service.id)}` : null,
    fetcher,
  );
  const actionItems = useMemo<PaletteItem[]>(
    () =>
      (actions ?? []).map((a) => ({
        id: `${a.target ?? ""}|${a.id}`,
        title: a.targetLabel ? `${a.label} ${a.targetLabel}` : a.label,
        group: a.targetLabel ? msg("Guests") : msg("Service"),
        icon: Power,
        stay: true,
        run: () => service && setMode({ kind: "confirm", service, action: a }),
      })),
    [actions, service],
  );

  const shown = useMemo(() => {
    const source = mode.kind === "actions" ? actionItems : mode.kind === "root" ? rootItems : [];
    if (!query.trim()) {
      if (mode.kind !== "root") return source;
      const recents = recent.flatMap((id) => source.filter((i) => i.id === id)).map((i) => ({ ...i, group: msg("Recent") }));
      // Browsing shows places; actions, settings and commands appear once you type.
      const rest = source.filter((i) => !recent.includes(i.id) && !["Actions", "Commands", "Settings"].includes(i.group));
      return [...recents, ...rest].slice(0, 60);
    }
    const matched = source
      .map((i) => ({ i, s: scoreItem(query, i.title, i.subtitle, i.keywords, i.group) }))
      .filter((x): x is { i: PaletteItem; s: number } => x.s !== null)
      .sort((a, b) => b.s - a.s)
      .slice(0, 50)
      .map((x) => x.i);
    if (mode.kind !== "root") return matched;
    return asked ? [...addItems, ...matched] : [...matched, ...addItems];
  }, [mode.kind, actionItems, rootItems, query, recent, addItems, asked]);

  useEffect(() => setActive(0), [query, mode]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // Focus the input, restore focus on close, and lock page scroll while open.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    input.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const runAction = async () => {
    if (mode.kind !== "confirm") return;
    const { service: s, action: a } = mode;
    setStatus({ text: `${a.label}…`, busy: true });
    try {
      const r = await sendJson<{ message: string }>(`/api/actions/${encodeURIComponent(s.id)}`, "POST", { action: a.id, target: a.target });
      setStatus({ text: r.message });
      setTimeout(onClose, 1200);
    } catch (e) {
      setStatus({ text: (e as Error).message, error: true });
    }
  };

  const choose = (item: PaletteItem | undefined, alt = false) => {
    if (!item) return;
    if (mode.kind === "root") pushRecent(item.id);
    if (alt && item.alt) item.alt.run();
    else void item.run();
  };

  const back = () => {
    setStatus(undefined);
    if (mode.kind === "confirm") setMode({ kind: "actions", service: mode.service });
    else if (mode.kind === "actions") setMode({ kind: "root" });
    else onClose();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      back();
    } else if (e.key === "Tab") {
      e.preventDefault(); // the input is the only stop: keep focus inside
    } else if (mode.kind === "confirm") {
      if (e.key === "Enter") {
        e.preventDefault();
        void runAction();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(shown[active], e.shiftKey);
    } else if (e.key === "Backspace" && !query && mode.kind !== "root") {
      back();
    }
  };

  const optionId = (i: number) => `palette-opt-${i}`;
  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-[var(--scrim)] px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Command palette")} className="glass glass-lens flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl" style={{ background: "var(--dialog)" }}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          {mode.kind === "root" ? (
            <Search className="h-4 w-4 shrink-0 text-muted" />
          ) : (
            <button type="button" tabIndex={-1} onClick={back} aria-label={t("Back")} className="-ml-1 rounded-full p-1 text-muted hover:bg-hover hover:text-fg">
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          {mode.kind !== "root" && <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-xs">{mode.service.name}</span>}
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder={mode.kind === "root" ? t("Search services, pages, settings, commands…") : mode.kind === "actions" ? t("Filter actions…") : t("Press Enter to confirm, Esc to go back")}
            readOnly={mode.kind === "confirm"}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={shown.length && mode.kind !== "confirm" ? optionId(active) : undefined}
            aria-autocomplete="list"
            aria-label={t("Command")}
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 text-[11px] text-muted sm:block">{t("Esc")}</kbd>
        </div>

        {mode.kind === "confirm" ? (
          <div className="flex flex-col gap-3 p-5">
            <p className="text-sm">
              <span className={mode.action.danger ? "font-semibold text-[var(--err)]" : "font-semibold"}>
                {mode.action.label} {mode.action.targetLabel ?? mode.service.name}?
              </span>{" "}
              <span className="text-muted">
                {mode.action.danger ? t("This cuts power without a clean shutdown and can lose unsaved data.") : t("This happens right away.")}
              </span>
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={() => void runAction()}
                disabled={status?.busy}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium ${mode.action.danger ? "bg-[var(--err)] text-white" : "bg-accent text-on-accent"}`}
              >
                <CornerDownLeft className="h-3.5 w-3.5" /> {mode.action.label}
              </button>
              <button type="button" tabIndex={-1} onClick={back} className="rounded-full px-3 py-1.5 text-sm hover:bg-hover">
                {t("Cancel")}
              </button>
            </div>
          </div>
        ) : (
          <ul ref={list} id="palette-list" role="listbox" aria-label={t("Results")} className="min-h-0 flex-1 overflow-y-auto p-2">
            {!config && <Note><Loader2 className="h-4 w-4 animate-spin" /> {t("Loading…")}</Note>}
            {mode.kind === "actions" && !actions && !actionsError && <Note><Loader2 className="h-4 w-4 animate-spin" /> {t("Loading actions…")}</Note>}
            {actionsError && <Note error>{(actionsError as Error).message}</Note>}
            {config && shown.length === 0 && (mode.kind === "root" || actions) && <Note>{t("Nothing matches “")}{query}”.</Note>}
            {shown.map((item, i) => {
              const heading = !query.trim() && item.group !== lastGroup ? t(item.group) : undefined;
              lastGroup = item.group;
              const Icon = item.icon;
              return (
                <li key={`${item.group}:${item.id}`} role="presentation">
                  {heading && <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{heading}</div>}
                  <div
                    id={optionId(i)}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={(e) => choose(item, e.shiftKey)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm ${i === active ? "bg-hover" : ""}`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.title}</span>
                      {item.subtitle && <span className="block truncate text-xs text-muted">{item.subtitle}</span>}
                    </span>
                    {query.trim() && <span className="shrink-0 text-[11px] text-muted">{t(item.group)}</span>}
                    {i === active && item.alt && <kbd className="hidden shrink-0 rounded-md border border-line px-1.5 text-[10px] text-muted sm:block">⇧↵ {item.alt.label}</kbd>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11px] text-muted" role={status ? "status" : undefined}>
          {status ? (
            <span className={`flex items-center gap-1.5 ${status.error ? "text-[var(--err)]" : ""}`}>
              {status.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {status.text}
            </span>
          ) : (
            <>
              <span>{t("↑↓ move")}</span>
              <span>{t("↵ open")}</span>
              <span className="hidden sm:inline">{t("⇧↵ details")}</span>
              <span>{t("Esc")}{" "}{mode.kind === "root" ? "close" : "back"}</span>
              <span className="ml-auto flex items-center gap-1">
                <Command className="h-3 w-3" /> K
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Note({ children, error }: { children: ReactNode; error?: boolean }) {
  return <li className={`flex items-center justify-center gap-2 px-3 py-6 text-sm ${error ? "text-[var(--err)]" : "text-muted"}`}>{children}</li>;
}
