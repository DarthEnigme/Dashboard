"use client";

import { useId, useMemo, useState } from "react";
import useSWR from "swr";
import { BookOpen, Check, Plus, Search, X } from "lucide-react";
import { fetcher } from "@/lib/fetcher";
import type { ClientConfig } from "@/lib/config/sanitize";
import type { IntegrationInfo } from "@/integrations/types";
import { categoryLabels } from "@/integrations/catalog";
import { catalogView, FILTERS, filterCounts, noFilters, usageByType, type CatalogFilters, type Filter, type Usage } from "@/integrations/catalogView";
import { msg } from "@/i18n";
import { useT } from "@/i18n/client";
import { Icon } from "../Icon";
import { useIntegrations } from "../edit/useIntegrations";

// Settings → Integrations: what Dashboard can show, by category. The search, filters and grouping
// live in integrations/catalogView.ts; this only draws them.

const filterLabels: Record<Filter, string> = {
  inUse: msg("In use"),
  hasActions: msg("Has actions"),
  stable: msg("Stable"),
};

export function IntegrationsCatalog() {
  const t = useT();
  const id = useId();
  const catalog = useIntegrations();
  // The services as the dashboard has them (Docker-discovered ones included), for "in use".
  const { data: config } = useSWR<ClientConfig>("/api/config", fetcher);
  const [filters, setFilters] = useState<CatalogFilters>(noFilters);

  const list = useMemo(() => catalog?.list ?? [], [catalog]);
  const usage = useMemo<Usage>(() => (config ? usageByType(config.services) : {}), [config]);
  const view = useMemo(() => catalogView(list, filters, usage, t), [list, filters, usage, t]);
  const counts = useMemo(() => filterCounts(list, usage), [list, usage]);
  const filtered = filters.query.trim() !== "" || FILTERS.some((f) => filters[f]);

  return (
    <div className="flex flex-col gap-5" data-integrations-catalog>
      <div className="flex flex-col gap-3">
        <label className="glass flex h-11 w-full max-w-md items-center gap-2 rounded-full px-4 focus-within:ring-2 focus-within:ring-accent/60">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !filters.query) return;
              e.preventDefault();
              setFilters((f) => ({ ...f, query: "" }));
            }}
            placeholder={t("Search integrations: Sonarr, Pi-hole, downloads…")}
            aria-label={t("Search integrations")}
            aria-controls={`${id}-results`}
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.query && (
            <button type="button" onClick={() => setFilters((f) => ({ ...f, query: "" }))} aria-label={t("Clear search")} className="text-muted hover:text-fg">
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
        <div role="group" aria-label={t("Filters")} className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => {
            const on = filters[f];
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                aria-controls={`${id}-results`}
                onClick={() => setFilters((cur) => ({ ...cur, [f]: !cur[f] }))}
                className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition ${on ? "bg-accent text-on-accent" : "bg-chip text-muted hover:text-fg"}`}
              >
                {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                {t(filterLabels[f])}
                <span className={`tabular-nums ${on ? "" : "text-muted"}`}>{catalog ? counts[f] : ""}</span>
              </button>
            );
          })}
          {filtered && (
            <button type="button" onClick={() => setFilters(noFilters)} className="rounded-full px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg">
              {t("Show all")}
            </button>
          )}
        </div>
        <p role="status" className="text-xs text-muted">
          {catalog ? t("{shown} of {total} integrations", { shown: view.shown, total: view.total }) : t("Loading…")}
        </p>
      </div>

      <div id={`${id}-results`} className="flex flex-col gap-6">
        {catalog && !view.shown && (
          <p className="py-10 text-center text-sm text-muted">
            {filters.query.trim()
              ? t("No integration matches “{query}”. Try a product name or a category.", { query: filters.query.trim() })
              : t("No integration matches these filters.")}
          </p>
        )}
        {view.groups.map((g) => (
          <section key={g.category} aria-labelledby={`${id}-${g.category}`} className="flex flex-col gap-3">
            <h3 id={`${id}-${g.category}`} className="flex items-baseline gap-2 text-sm font-semibold tracking-wider text-muted uppercase">
              {t(categoryLabels[g.category])}
              <span className="text-xs font-normal tracking-normal normal-case">{g.items.length}</span>
            </h3>
            <ul className="grid gap-3 xl:grid-cols-2">
              {g.items.map((i) => (
                <IntegrationCard key={i.type} info={i} used={config ? (usage[i.type] ?? 0) : undefined} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const badge = "shrink-0 rounded-full px-2 py-px text-[11px] font-medium";

/** One integration: what it shows, how stable it is, how many services use it, where its docs are. */
function IntegrationCard({ info, used }: { info: IntegrationInfo; used?: number }) {
  const t = useT();
  const label = t(info.label);
  const images = info.detect?.images ?? [];
  return (
    <li data-integration={info.type} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-chip p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center" aria-hidden>
          <Icon icon={info.icon} name={info.label} size={36} />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold break-words">{label}</h4>
          <p className="text-xs text-muted">
            {t(categoryLabels[info.category])} · <code className="font-mono">{info.type}</code>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {info.stability === "stable" ? (
          <span className={`${badge} bg-[color-mix(in_srgb,var(--ok)_18%,transparent)] text-fg`}>{t("Stable")}</span>
        ) : (
          <span className={`${badge} bg-[color-mix(in_srgb,var(--warn)_20%,transparent)] text-fg`}>{t("experimental")}</span>
        )}
        {info.hasActions && <span className={`${badge} bg-track text-fg`}>{t("Has actions")}</span>}
        {used !== undefined && (
          <span className={`${badge} ${used ? "bg-accent/15 text-fg" : "bg-track text-muted"}`} data-in-use={used}>
            {used ? t.plural(used, "Used by {n} service", "Used by {n} services") : t("Not in use")}
          </span>
        )}
      </div>
      <p className="text-sm text-fg/90">{t(info.description)}</p>
      {images.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{t("Detects Docker images:")}</span>
          {images.map((image) => (
            <code key={image} className="rounded-md bg-track px-1.5 py-px font-mono break-all text-fg/90">
              {image}
            </code>
          ))}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <a
          href={`/#add=${encodeURIComponent(info.type)}`}
          aria-label={t("Add a {name} service", { name: label })}
          className="flex items-center gap-1.5 rounded-full bg-track px-3 py-1.5 text-xs hover:bg-hover"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden /> {t("Add service")}
        </a>
        {info.docs && (
          <a
            href={info.docs}
            target="_blank"
            rel="noreferrer"
            aria-label={t("{name} docs (opens in a new tab)", { name: label })}
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-accent hover:bg-hover"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden /> {t("API docs")}
          </a>
        )}
      </div>
    </li>
  );
}
