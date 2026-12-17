"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import useSWR from "swr";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, BellOff, CheckCircle2, CircleDashed, Megaphone, Search, Wrench, X, XCircle } from "lucide-react";
import { IncidentsDialog } from "./IncidentsDialog";
import { fetcher } from "@/lib/fetcher";
import type { StatusRow } from "@/app/api/status/route";
import { duration } from "@/integrations/format";
import { Icon } from "./Icon";
import { MaintenanceButton, MuteButton } from "./MuteButton";
import { useT } from "@/i18n/client";

type Filter = "all" | "down" | "up";

const since = (t: number) => duration(Math.max(1, Math.round((Date.now() - t) / 1000)));

/**
 * Header button with the number of services down, opening a panel from the right edge with every
 * monitored service: status, latency, 24-hour uptime and open outages. Also opens with "m" or the
 * page:monitor event (command palette). Admins (`canMute`) can hold back alerts from here.
 */
export function MonitorPanel({ refreshSeconds, canMute }: { refreshSeconds: number; canMute?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [incidents, setIncidents] = useState(false);
  const { data } = useSWR<StatusRow[]>("/api/status", fetcher, { refreshInterval: Math.max(10, refreshSeconds) * 1000 });
  const closeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if (e.key === "Escape") setOpen(false);
      else if (e.key === "m" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) toggle();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("page:monitor", toggle);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("page:monitor", toggle);
    };
  }, []);

  // Focus moves into the panel when it opens and back to the button when it closes.
  useEffect(() => {
    if (open) closeRef.current?.focus();
    else if (document.activeElement === document.body) opener.current?.focus({ preventScroll: true });
  }, [open]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? [])
      .filter((r) => filter === "all" || (filter === "down" ? r.up === false : r.up === true))
      .filter((r) => !term || `${r.name} ${r.group} ${r.check}`.toLowerCase().includes(term))
      // Down first, then unknown, then up; by name within each.
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [data, filter, q]);

  if (!data?.length) return null;
  const down = data.filter((r) => r.up === false).length;
  const up = data.filter((r) => r.up === true).length;

  return (
    <>
      <button
        ref={opener}
        onClick={() => setOpen(true)}
        className="glass glass-interactive relative grid h-11 w-11 shrink-0 place-items-center rounded-full"
        aria-label={down ? t("Monitoring: {n} down", { n: down }) : t("Monitoring: all up")}
        title={down ? t("{n} down (m)", { n: down }) : t("Monitoring (m)")}
      >
        <Activity className="h-4 w-4" />
        {down > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[var(--err)] px-1 text-[11px] font-semibold text-white ring-2 ring-[var(--page)]">
            {down}
          </span>
        )}
      </button>
      {/* On <body>: inside the header, its stacking context would put later header buttons on top. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <>
                <motion.div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
                <motion.aside
                  role="dialog"
                  aria-modal="true"
                  aria-label={t("Monitoring")}
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ type: "spring", bounce: 0, duration: 0.35 }}
                  className="glass glass-lens fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-3 rounded-l-3xl p-5 sm:p-6"
                  style={{ background: "var(--dialog)" }}
                >
                  <header className="flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-semibold">
                      <Activity className="h-5 w-5 text-accent" /> {t("Monitoring")}
                    </h2>
                    <span className="flex items-center gap-1">
                      {canMute && (
                        <button type="button" onClick={() => setIncidents(true)} aria-label={t("Status page incidents")} title={t("Status page incidents")} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-hover hover:text-fg">
                          <Megaphone className="h-4 w-4" />
                        </button>
                      )}
                      {canMute && <MaintenanceButton target="*" name={t("all services")} compact />}
                      {canMute && <MuteButton target="*" name={t("all services")} compact />}
                      <button ref={closeRef} onClick={() => setOpen(false)} aria-label={t("Close")} className="rounded-full p-1.5 text-muted hover:bg-hover hover:text-fg">
                        <X className="h-5 w-5" />
                      </button>
                    </span>
                  </header>
                  <p className="text-sm text-muted">
                    {up} {t("up ·")}{" "}<span className={down ? "font-medium text-[var(--err)]" : ""}>{down} {t("down")}</span>
                    {data.length - up - down > 0 && <> · {data.length - up - down} {t("not checked yet")}</>}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-full bg-chip p-0.5 text-sm" role="group" aria-label={t("Show")}>
                      {(["all", "down", "up"] as const).map((f) => (
                        <button
                          key={f}
                          aria-pressed={filter === f}
                          onClick={() => setFilter(f)}
                          className={`rounded-full px-3 py-1 capitalize ${filter === f ? "bg-accent text-on-accent" : "text-muted hover:text-fg"}`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <label className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-chip px-3">
                      <Search className="h-3.5 w-3.5 shrink-0 text-muted" />
                      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Filter…")} aria-label={t("Filter services")} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
                    </label>
                  </div>
                  <ul className="-mx-2 flex min-h-0 flex-1 flex-col overflow-y-auto">
                    {rows.map((r) => (
                      <li key={r.id} className="flex items-center">
                        <Link href={`/service/${r.id}`} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-hover">
                          <Status up={r.up} />
                          <Icon icon={r.icon} name={r.name} size={24} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-medium">
                              <span className="truncate">{r.name}</span>
                              {r.maintenance && <Wrench className="h-3.5 w-3.5 shrink-0 text-accent" aria-label={t("in maintenance")} />}
                              {r.muted && <BellOff className="h-3.5 w-3.5 shrink-0 text-[var(--warn)]" aria-label={t("alerts muted")} />}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {r.maintenance?.note ? <span className="text-accent">{r.maintenance.note} · </span> : null}
                              {r.mutedNote ? <span className="text-[var(--warn)]">{r.mutedNote} · </span> : null}
                              {r.incident ? <span className="text-[var(--err)]">{t("down for")}{" "}{since(r.incident.since)}{r.incident.cause ? ` · ${r.incident.cause}` : ""}</span> : `${r.group} · ${r.check}`}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-xs tabular-nums">
                            <span className="block">{r.up && r.latencyMs !== null ? `${r.latencyMs} ms` : r.up === false ? "down" : "–"}</span>
                            <span className="block text-muted">{r.uptime === null ? "" : `${(r.uptime * 100).toFixed(r.uptime === 1 ? 0 : 1)}% 24h`}</span>
                            {r.certDaysLeft !== null && r.certDaysLeft < 15 && <span className="block text-[var(--warn)]">{t("cert")}{" "}{r.certDaysLeft} d</span>}
                          </span>
                        </Link>
                        {canMute && <MaintenanceButton target={r.id} name={r.name} compact />}
                        {canMute && <MuteButton target={r.id} name={r.name} compact />}
                      </li>
                    ))}
                    {!rows.length && <li className="py-10 text-center text-sm text-muted">{filter === "down" ? t("Nothing is down. 🎉") : t("No service matches.")}</li>}
                  </ul>
                  <p className="text-xs text-muted">{t("Press m to open or close this panel.")}</p>
                </motion.aside>
              </>
            )}
          </AnimatePresence>,
          document.body,
        )}
      {incidents &&
        typeof document !== "undefined" &&
        createPortal(
          <IncidentsDialog services={data.map((r) => ({ id: r.id, name: r.name }))} onClose={() => setIncidents(false)} />,
          document.body,
        )}
    </>
  );
}

const rank = (r: StatusRow) => (r.up === false ? 0 : r.up === null ? 1 : 2);

/** Icon plus colour, so state never relies on colour alone. */
function Status({ up }: { up: boolean | null }) {
  const t = useT();
  if (up === null) return <CircleDashed className="h-4 w-4 shrink-0 text-muted" aria-label={t("Not checked yet")} />;
  return up ? <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ok)]" aria-label={t("Up")} /> : <XCircle className="h-4 w-4 shrink-0 text-[var(--err)]" aria-label={t("Down")} />;
}
