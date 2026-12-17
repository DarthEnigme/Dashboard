"use client";

import { RotateCcw } from "lucide-react";
import type { ClientConfig, ClientService } from "@/lib/config/sanitize";
import { baseCols, resolveTile, toSizeConfig, type TileLayout } from "@/lib/config/tileSize";
import { ServiceCard } from "../ServiceCard";
import { TileGrid, type TileItem } from "../tiles/TileGrid";
import { ToolButton } from "./controls";
import { useT } from "@/i18n/client";

type RawService = { name: string; size?: unknown; [k: string]: unknown };
type RawGroup = { name: string; tab?: unknown; columns?: unknown; services: RawService[]; [k: string]: unknown };

interface Props<G extends RawGroup> {
  /** services.yaml as the editor holds it. */
  groups: G[];
  /** What the dashboard shows (ids, live data, settings). */
  config: ClientConfig;
  onSave: (next: G[]) => void;
}

type Item = TileItem & { service: ClientService; si: number };

const withSize = <S extends RawService>(s: S, size: unknown): S => {
  const { size: _old, ...rest } = s; // eslint-disable-line @typescript-eslint/no-unused-vars
  return (size === undefined ? rest : { ...rest, size }) as S;
};

/**
 * Edit mode for tile sizes: the real tiles, each with a corner handle. A new size is written to
 * services.yaml through the editor's save, so the toast's Undo and the history work as for any change.
 */
export function TileSizesPanel<G extends RawGroup>({ groups, config, onSave }: Props<G>) {
  const t = useT();
  const { settings } = config;
  const anySize = groups.some((g) => g.services.some((s) => s.size !== undefined));

  const save = (gi: number, si: number, layout: TileLayout, base: number) => {
    const g = groups[gi];
    const services = g.services.map((s, j) => (j === si ? withSize(s, toSizeConfig(layout, base)) : s));
    onSave(groups.map((x, j) => (j === gi ? { ...g, services } : x)));
  };
  const reset = () => onSave(groups.map((g) => ({ ...g, services: g.services.map((s) => withSize(s, undefined)) })));

  return (
    <section className="flex flex-col gap-8">
      <div className="glass flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm">
        <p className="min-w-0 flex-1 text-muted">
          {t("Drag a tile's corner to resize it. Double-click the corner to fit the height to the content. With the keyboard: focus the corner, then use the arrow keys.")}
        </p>
        <p className="w-full text-muted sm:hidden">{t("Tiles fill the width on phones. Widen the window to resize them.")}</p>
        {anySize && (
          <ToolButton onClick={reset} icon={<RotateCcw className="h-4 w-4" />}>
            {t("Reset sizes")}
          </ToolButton>
        )}
      </div>
      {groups.map((g, gi) => {
        const shown = config.services.find((c) => c.name === g.name && (c.tab ?? "") === (typeof g.tab === "string" ? g.tab : ""));
        const columns = typeof g.columns === "number" ? g.columns : settings.columns;
        const base = baseCols(columns);
        const items: Item[] = g.services.flatMap((s, si) => {
          const service = shown?.services.find((c) => c.name === s.name && c.source !== "docker");
          return service ? [{ id: service.id, name: s.name, layout: resolveTile(s.size, base), service, si }] : [];
        });
        if (!items.length) return null;
        return (
          <section key={`${String(g.tab ?? "")}|${g.name}`} aria-label={g.name}>
            <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold tracking-wider text-muted uppercase">
              {g.name}
              {typeof g.tab === "string" && <span className="rounded-full bg-track px-2 py-0.5 text-[10px] tracking-normal normal-case">{g.tab}</span>}
            </h2>
            <TileGrid
              items={items}
              base={base}
              editing
              onResize={(id, layout) => {
                const item = items.find((i) => i.id === id);
                if (item) save(gi, item.si, layout, base);
              }}
              render={(item, layout) => <ServiceCard service={item.service} settings={settings} tile={layout} base={base} inert />}
            />
          </section>
        );
      })}
    </section>
  );
}
