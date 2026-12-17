"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Puzzle } from "lucide-react";
import type { IntegrationInfo } from "@/integrations/types";
import { byCategory, categoryLabels, search, type Reason, type Suggestion } from "@/integrations/catalog";
import { msg, type T } from "@/i18n";
import { useT } from "@/i18n/client";
import { Icon } from "../Icon";
import { inputClass } from "./FieldInput";
import type { IntegrationCatalog } from "./useIntegrations";

// The integration picker: a combobox (ARIA 1.2, list inline so it works in a narrow dialog).
// Typing filters through the catalog's search; with nothing typed it shows suggestions for the
// service, the recently picked ones and every integration by category.

const RECENT_KEY = "dashboard.integrations.recent";
const RECENT_MAX = 4;
const readRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const pushRecent = (type: string) => {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([type, ...readRecent().filter((r) => r !== type)].slice(0, RECENT_MAX)));
  } catch {
    // private mode: no recents
  }
};

/** One row: an integration (type "" is "None"), with why it was suggested. */
type Option = { section: string; type: string; info?: IntegrationInfo; reason?: Reason };
/** A group of options: its name (English key), shown as a heading unless `heading` is false. */
type Section = { id: string; name: string; heading: boolean; options: Option[] };

function reasonText(r: Reason, t: T): string {
  switch (r.kind) {
    case "image":
      return t("Docker image {image}", { image: r.image });
    case "port":
      return t("Port {port} in the link", { port: r.port });
    case "path":
      return t("Answers on {path}", { path: r.path });
    case "address":
      return t("“{word}” in the link", { word: r.word });
    case "name":
      return t("Matches the service’s name");
    case "icon":
      return t("Matches the service’s icon");
  }
}

function sectionsFor(query: string, list: IntegrationInfo[], suggested: Suggestion[], recent: string[], value: string, t: T): Section[] {
  const get = (type: string) => list.find((i) => i.type === type);
  const row = (section: string) => (info: IntegrationInfo): Option => ({ section, type: info.type, info });
  if (query.trim()) return [{ id: "results", name: msg("Results"), heading: false, options: search(query, list, t).map(row("results")) }];
  // Suggestions are for choosing: the current integration isn't one (its own icon and name would put it first).
  const picks = suggested.filter((s) => s.type !== value).slice(0, 3).flatMap((s) => (get(s.type) ? [{ section: "suggested", type: s.type, info: get(s.type), reason: s.reason }] : []));
  const recents = recent.filter((r) => !picks.some((p) => p.type === r)).flatMap((r) => (get(r) ? [row("recent")(get(r)!)] : []));
  return [
    { id: "suggested", name: msg("Suggested"), heading: true, options: picks },
    { id: "recent", name: msg("Recently used"), heading: true, options: recents },
    { id: "none", name: msg("None"), heading: false, options: [{ section: "none", type: "" }] },
    ...byCategory(list).map((g) => ({ id: g.category, name: categoryLabels[g.category], heading: true, options: g.items.map(row(g.category)) })),
  ].filter((s) => s.options.length);
}

interface Props {
  /** The chosen type, "" for none. */
  value: string;
  onChange: (type: string) => void;
  catalog?: IntegrationCatalog;
  /** Best guesses for the service being edited (catalog.suggest), best first. */
  suggested: Suggestion[];
}

export function IntegrationPicker({ value, onChange, catalog, suggested }: Props) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setRecent(readRecent()), []);

  const list = useMemo(() => catalog?.list ?? [], [catalog]);
  const sections = useMemo(() => sectionsFor(query, list, suggested, recent, value, t), [query, list, suggested, recent, value, t]);
  const options = sections.flatMap((s) => s.options);
  const optionId = (o: Option) => `${id}-${o.section}-${o.type || "none"}`;
  const chosen = catalog?.get(value);
  const shown = value ? (chosen ? t(chosen.label) : `${value} ${catalog ? t("(unknown)") : ""}`.trim()) : "";
  const found = options.filter((o) => o.type).length;

  // The picker sits low in a scrolling dialog: bring the whole list into view when it opens.
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const show = (q: string) => {
    setOpen(true);
    setQuery(q);
    setActive(0);
  };
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (o: Option | undefined) => {
    if (!o) return;
    if (o.type) pushRecent(o.type);
    setRecent(readRecent());
    onChange(o.type);
    close();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show("");
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => Math.min(Math.max(a + step, 0), options.length - 1));
    } else if (e.key === "Enter" && open) {
      // Picks instead of submitting the dialog.
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape" && open) {
      // Closes the list, not the dialog.
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      close();
    }
  };

  let index = -1;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-input`} className="text-xs font-medium text-muted">
        {t("Integration")}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center" aria-hidden>
          {chosen ? <Icon icon={chosen.icon} name={chosen.label} size={20} /> : <Puzzle className="h-4 w-4 text-muted" />}
        </span>
        <input
          id={`${id}-input`}
          data-testid="integration-picker"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? optionId(options[active]) : undefined}
          aria-describedby={chosen ? `${id}-about` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={open ? query : shown}
          placeholder={open && shown ? shown : t("Search integrations: Sonarr, Pi-hole, downloads…")}
          onChange={(e) => show(e.target.value)}
          // Typing replaces the shown name; arrows or a click open the full list.
          onFocus={(e) => e.currentTarget.select()}
          onClick={() => !open && show("")}
          onBlur={close}
          onKeyDown={onKey}
          className={`${inputClass} pr-9 pl-10`}
        />
        <ChevronDown className={`pointer-events-none absolute top-3 right-3 h-4 w-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </div>

      {open && (
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={t("Integrations")}
          className="max-h-[min(22rem,50dvh)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-chip p-1"
        >
          {!catalog && <p className="px-3 py-4 text-center text-sm text-muted">{t("Loading…")}</p>}
          {catalog && !found && query && (
            <p className="px-3 py-4 text-center text-sm text-muted">{t("No integration matches “{query}”. Try a product name or a category.", { query })}</p>
          )}
          {sections.map((s) => (
            <div key={s.id} role="group" aria-label={t(s.name)}>
              {s.heading && (
                <div aria-hidden className="px-2.5 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
                  {t(s.name)}
                </div>
              )}
              {s.options.map((o) => {
                const i = ++index;
                return (
                  <OptionRow
                    key={optionId(o)}
                    id={optionId(o)}
                    index={i}
                    option={o}
                    active={i === active}
                    selected={o.type === value}
                    showCategory={!!query.trim()}
                    onHover={() => setActive(i)}
                    onPick={() => pick(o)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
      <div role="status" className="sr-only">
        {open && catalog ? t.plural(found, "{n} integration", "{n} integrations") : ""}
      </div>
      {chosen && !open && (
        <p id={`${id}-about`} className="text-xs text-muted">
          {t(categoryLabels[chosen.category])} · {t(chosen.description)}
        </p>
      )}
    </div>
  );
}

function OptionRow(props: { id: string; index: number; option: Option; active: boolean; selected: boolean; showCategory: boolean; onHover: () => void; onPick: () => void }) {
  const t = useT();
  const { info, reason } = props.option;
  const detail = reason ? reasonText(reason, t) : info ? (props.showCategory ? `${t(categoryLabels[info.category])} · ${t(info.description)}` : t(info.description)) : t("No integration: a link and a status check only");
  return (
    <div
      id={props.id}
      data-index={props.index}
      role="option"
      aria-selected={props.active}
      aria-current={props.selected || undefined}
      // Keep focus in the input so the list stays open while clicking.
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={props.onHover}
      onClick={props.onPick}
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5 ${props.active ? "bg-hover ring-1 ring-accent/40 ring-inset" : ""}`}
    >
      <span className="grid h-7 w-7 shrink-0 place-items-center">
        {info ? <Icon icon={info.icon} name={info.label} size={26} /> : <Puzzle className="h-4 w-4 text-muted" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm">
          <span className="min-w-0 truncate">{info ? t(info.label) : t("None")}</span>
          {info?.stability === "experimental" && <span className="shrink-0 rounded-full bg-track px-1.5 py-px text-[10px] text-muted">{t("experimental")}</span>}
          {props.selected && <span className="shrink-0 text-[10px] font-medium text-accent">{t("current")}</span>}
        </span>
        <span className="block truncate text-xs text-muted" title={detail}>
          {detail}
        </span>
      </span>
    </div>
  );
}
