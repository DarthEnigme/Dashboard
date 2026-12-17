"use client";

import Link from "next/link";
import type { ClientService, ClientSettings } from "@/lib/config/sanitize";
import { Icon } from "./Icon";
import { StatusDot } from "./StatusDot";
import { WidgetFields } from "./WidgetFields";
import { History } from "./History";
import { ActionMenu } from "./ActionMenu";
import { useT } from "@/i18n/client";
import { tileShape, type TileLayout } from "@/lib/config/tileSize";

interface Props {
  service: ClientService;
  settings: ClientSettings;
  /** Size shown in the grid, and the group's default width: together they decide how much content shows. */
  tile: TileLayout;
  base: number;
  /** Admins get the actions menu (start/stop/restart). */
  canAct?: boolean;
  /** Layout editing: the card is shown but can't be used. */
  inert?: boolean;
}

/**
 * The title link is stretched over the whole card (so the card opens the service), while the
 * status and history link to the detail page and sit above it. No nested links.
 */
export function ServiceCard({ service: s, settings, tile, base, canAct, inert }: Props) {
  const t = useT();
  const size = tileShape(tile, base);
  const big = size === "tall" || size === "large";
  const detail = `/service/${encodeURIComponent(s.id)}`;
  const external = settings.target === "_blank";

  return (
    <div
      data-tile-card=""
      inert={inert}
      className="glass glass-interactive relative flex h-full min-w-0 flex-col gap-3 rounded-2xl p-4 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-accent"
    >
      <div className="flex items-center gap-3">
        <Icon icon={s.icon} name={s.name} size={big ? 48 : 40} />
        <div className="min-w-0 flex-1">
          {s.href ? (
            <a
              href={s.href}
              target={settings.target}
              rel={external ? "noreferrer" : undefined}
              className="block truncate font-semibold leading-tight outline-none after:absolute after:inset-0 after:rounded-2xl"
            >
              {s.name}
            </a>
          ) : (
            <Link href={detail} className="block truncate font-semibold leading-tight outline-none after:absolute after:inset-0 after:rounded-2xl">
              {s.name}
            </Link>
          )}
          {s.description && <div className="truncate text-sm text-muted">{s.description}</div>}
        </div>
        {s.ping && (
          <Link href={detail} className="relative z-10 rounded-full" title={t("Status details")}>
            <StatusDot id={s.id} interval={settings.pingInterval} shared />
          </Link>
        )}
        {canAct && s.actions && <ActionMenu service={s} />}
      </div>
      {s.widget && (
        <WidgetFields id={s.id} interval={settings.refreshInterval} size={size} canAct={!!(canAct && s.actions)} />
      )}
      {s.ping && (
        <Link href={detail} data-grow="" className="relative z-10 mt-auto block rounded-lg" aria-label={t("{name}: uptime details", { name: s.name })}>
          <History id={s.id} detailed={big} interval={settings.pingInterval} />
        </Link>
      )}
    </div>
  );
}
