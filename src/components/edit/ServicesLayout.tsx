"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, type SortingStrategy } from "@dnd-kit/sortable";
import { CSS, getEventCoordinates } from "@dnd-kit/utilities";
import { Container, EyeOff, GripVertical, Pencil, Plus, RotateCcw } from "lucide-react";
import type { ClientConfig, ClientService } from "@/lib/config/sanitize";
import { baseCols, resolveTile, toSizeConfig, type TileLayout } from "@/lib/config/tileSize";
import { Icon } from "../Icon";
import { ServiceCard } from "../ServiceCard";
import { TileGrid, type TileItem } from "../tiles/TileGrid";
import { playTiles, reducedMotion, snapshotTiles } from "../tiles/engine";
import { dropPosition, findTile, keyStep, moveTile, sameArrangement, sideOf, withSize, withoutSizes, type Box, type Direction, type Over } from "../tiles/arrange";
import { DeleteButton, EmptyAdd, IconButton, ToolButton } from "./controls";
import { useT } from "@/i18n/client";

type RawService = { _key: string; name: string; icon?: string; size?: unknown; visible?: unknown; [k: string]: unknown };
type RawGroup = { _key: string; name: string; tab?: unknown; columns?: unknown; visible?: unknown; services: RawService[]; [k: string]: unknown };
export type Discovered = { group: string; name: string; icon?: string };

interface Props<G extends RawGroup> {
  /** services.yaml as the editor holds it. */
  groups: G[];
  /** What the dashboard shows: the tiles get their live content from it. */
  config?: ClientConfig;
  /** Global tiles per row (settings.yaml). */
  columns?: number;
  discovered: Discovered[];
  onSave: (next: G[]) => void;
  onAddGroup: () => void;
  onEditGroup: (gi: number) => void;
  onAddService: (gi: number) => void;
  onEditService: (gi: number, si: number) => void;
}

type Item = TileItem & { service: RawService };
type Drag = { key: string; type: "tile" | "group" };

/** Tiles don't shift while dragged: the grid itself is re-ordered live and packs again. */
const noShift: SortingStrategy = () => null;
const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const isPick = (e: KeyboardEvent) => e.key === " " || e.key === "Enter";
const restricted = (v: unknown) => (v && v !== "public" ? String(v) : undefined);

/**
 * The editor's services: the real tile grid of each group, as the dashboard shows it, where tiles are
 * arranged and sized in place. Drag a tile to move it (within and across groups), its corner to resize
 * it. With the keyboard: Space or Enter on a tile picks it up, the arrow keys move it, Space or Enter
 * drops it and Escape puts it back; the corner resizes with the arrow keys. Every change is saved
 * through the editor (toast Undo and History).
 */
export function ServicesLayout<G extends RawGroup>(props: Props<G>) {
  const { groups, config, onSave } = props;
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  /** Order shown while a tile is being moved; saved on drop. */
  const [preview, setPreview] = useState<G[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Tile being moved with the keyboard. */
  const [keyed, setKeyed] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const flipFrom = useRef<Map<string, DOMRect> | null>(null);
  const lastOver = useRef("");
  const shown = preview ?? groups;
  const latest = useRef({ shown, groups, preview, keyed });
  latest.current = { shown, groups, preview, keyed };

  const settings = config?.settings;
  const baseOf = (g: RawGroup) => baseCols(typeof g.columns === "number" ? g.columns : (props.columns ?? settings?.columns));

  // Live content for each tile, by the editor's key. A tile moved to another group keeps its content until the dashboard reloads.
  const live = useMemo(() => {
    const m = new Map<string, ClientService>();
    if (!config) return m;
    const all = config.services.flatMap((c) => c.services.filter((s) => s.source !== "docker"));
    for (const g of groups) {
      const tab = typeof g.tab === "string" ? g.tab : "";
      const shownGroup = config.services.find((c) => c.name === g.name && (c.tab ?? "") === tab);
      for (const s of g.services) {
        const found = shownGroup?.services.find((c) => c.name === s.name && c.source !== "docker") ?? all.find((c) => c.name === s.name);
        if (found) m.set(s._key, found);
      }
    }
    return m;
  }, [groups, config]);

  /** Show an order (null: the saved one), gliding every tile from where it is. */
  const show = (next: G[] | null) => {
    if (rootRef.current) flipFrom.current = snapshotTiles(rootRef.current);
    latest.current.shown = next ?? latest.current.groups;
    latest.current.preview = next;
    setPreview(next);
  };

  /** Save the order shown, if it changed. */
  const commit = () => {
    const { preview: p, groups: saved } = latest.current;
    if (p && !sameArrangement(p, saved)) onSave(p);
    setPreview(null);
  };

  // Once the grids are packed (their layout effects ran first), glide the tiles; keep focus on a tile moved with keys.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root && flipFrom.current) playTiles(root, flipFrom.current);
    flipFrom.current = null;
    if (keyed && root) {
      const el = root.querySelector<HTMLElement>(`[data-move="${keyed}"]`);
      if (el && document.activeElement !== el) el.focus({ preventScroll: true });
    }
  });

  const nameOf = (id: UniqueIdentifier) => {
    const key = String(id);
    const p = findTile(latest.current.shown, key);
    return p ? latest.current.shown[p.g].services[p.i].name : (latest.current.shown.find((g) => g._key === key)?.name ?? "");
  };
  const placeOf = (key: string) => {
    const cur = latest.current.shown;
    const p = findTile(cur, key)!;
    return t("{name}: {group}, position {n} of {total}.", { name: nameOf(key), group: cur[p.g].name, n: p.i + 1, total: cur[p.g].services.length });
  };

  // ---------- Pointer (and group keyboard) moves, through dnd-kit ----------

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // A short press on touch screens, so a swipe over the tiles still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Groups only: tiles have their own keys (onTileKey).
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const collide: CollisionDetection = (args) => {
    const of = (type: string) => args.droppableContainers.filter((c) => c.data.current?.type === type);
    if (args.active.data.current?.type === "group") return closestCenter({ ...args, droppableContainers: of("group") });
    const tiles = pointerWithin({ ...args, droppableContainers: of("tile") });
    return tiles.length ? tiles : pointerWithin({ ...args, droppableContainers: of("area") });
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    const type = active.data.current?.type === "group" ? "group" : "tile";
    setDrag({ key: String(active.id), type });
    lastOver.current = "";
    if (type === "tile") document.body.setAttribute("data-tile-moving", "");
  };

  const onDragMove = ({ active, over, activatorEvent, delta }: DragMoveEvent) => {
    if (active.data.current?.type !== "tile" || !over) return;
    const start = getEventCoordinates(activatorEvent);
    if (!start) return;
    const data = over.data.current;
    let target: Over;
    if (data?.type === "tile") target = { tile: String(over.id), side: sideOf(start.x + delta.x, over.rect) };
    else if (data?.type === "area") target = { group: latest.current.shown.findIndex((g) => g._key === data.group) };
    else return;
    // Act once per place the pointer reaches, so tiles that just moved can't make it swing back and forth.
    const sig = JSON.stringify(target);
    if (sig === lastOver.current) return;
    lastOver.current = sig;
    const cur = latest.current.shown;
    const to = dropPosition(cur, String(active.id), target);
    if (to) show(moveTile(cur, String(active.id), to));
  };

  const endDrag = () => {
    setDrag(null);
    lastOver.current = "";
    document.body.removeAttribute("data-tile-moving");
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    endDrag();
    if (active.data.current?.type === "group") {
      if (!over || over.id === active.id) return;
      const from = groups.findIndex((g) => g._key === active.id);
      const to = groups.findIndex((g) => g._key === over.id);
      if (from !== -1 && to !== -1) onSave(arrayMove(groups, from, to));
      return;
    }
    commit();
  };

  const onDragCancel = () => {
    endDrag();
    if (latest.current.preview) show(null);
  };

  // ---------- Keyboard moves of tiles ----------

  /** The group's tiles in grid coordinates (offsets ignore running glides). */
  const boxesOf = (cur: G[], key: string) => {
    const boxes = new Map<string, Box>();
    const p = findTile(cur, key);
    const root = rootRef.current;
    if (!p || !root) return boxes;
    for (const s of cur[p.g].services) {
      const el = root.querySelector<HTMLElement>(`[data-tile="${s._key}"]`);
      if (el) boxes.set(s._key, { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight });
    }
    return boxes;
  };

  const dropKeyed = () => {
    const key = latest.current.keyed;
    if (!key) return;
    latest.current.keyed = null;
    setKeyed(null);
    commit();
    setSaid(t("Dropped {name}.", { name: nameOf(key) }));
  };

  const onTileKey = (key: string, e: KeyboardEvent<HTMLElement>) => {
    if (drag) return;
    if (keyed !== key) {
      if (!isPick(e)) return;
      e.preventDefault();
      if (keyed) dropKeyed();
      latest.current.keyed = key;
      setKeyed(key);
      setSaid(`${t("Picked up {name}.", { name: nameOf(key) })} ${placeOf(key)}`);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      latest.current.keyed = null;
      setKeyed(null);
      if (latest.current.preview) show(null);
      setSaid(t("Moving {name} was cancelled.", { name: nameOf(key) }));
      return;
    }
    if (isPick(e)) {
      e.preventDefault();
      dropKeyed();
      return;
    }
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    const cur = latest.current.shown;
    const to = keyStep(cur, key, dir, boxesOf(cur, key));
    if (!to) return;
    show(moveTile(cur, key, to));
    setSaid(placeOf(key));
  };

  // Focus leaving a tile being moved drops it there (not when it only moved to another group and got focus back).
  const onTileBlur = (key: string) => {
    if (latest.current.keyed !== key) return;
    window.setTimeout(() => {
      if (latest.current.keyed === key && document.activeElement?.getAttribute("data-move") !== key) dropKeyed();
    }, 0);
  };

  // ---------- Saving ----------

  const saveTile = (key: string, change: (s: RawService) => RawService | null) => {
    const p = findTile(groups, key);
    if (!p) return;
    const g = groups[p.g];
    const services = g.services.flatMap((s, i) => (i === p.i ? (change(s) ?? []) : [s]));
    onSave(groups.map((x, j) => (j === p.g ? { ...g, services } : x)));
  };
  const anySize = groups.some((g) => g.services.some((s) => s.size !== undefined));

  const card = (s: RawService, layout: TileLayout, base: number) => {
    const service = live.get(s._key);
    return service && settings ? (
      <ServiceCard service={service} settings={settings} tile={layout} base={base} inert />
    ) : (
      <div data-tile-card="" inert className="glass relative flex h-full min-w-0 flex-col gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <Icon icon={s.icon} name={s.name} size={40} />
          <div className="min-w-0 flex-1 truncate font-semibold leading-tight">{s.name}</div>
        </div>
      </div>
    );
  };

  const floating = (() => {
    if (drag?.type !== "tile") return null;
    const p = findTile(shown, drag.key);
    if (!p) return null;
    const g = shown[p.g];
    const s = g.services[p.i];
    const base = baseOf(g);
    const layout = resolveTile(s.size, base);
    return (
      <div className="tile-slot tile-floating" data-fixed={typeof layout.height === "number" ? "" : undefined}>
        {card(s, layout, base)}
      </div>
    );
  })();

  return (
    <section ref={rootRef}>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
        <h2 className="text-sm font-semibold tracking-wider text-muted uppercase">{t("Services")}</h2>
        <p className="min-w-0 flex-1 basis-80 text-xs text-muted">
          {t("Drag a tile to move it, or its corner to resize it. Double-click the corner to fit the height to the content. With the keyboard: on a tile, press Space, then the arrow keys to move it; on its corner, the arrow keys resize it.")}
        </p>
        {anySize && (
          <ToolButton onClick={() => onSave(withoutSizes(groups))} icon={<RotateCcw className="h-4 w-4" />}>
            {t("Reset sizes")}
          </ToolButton>
        )}
        <p className="w-full text-xs text-muted sm:hidden">{t("Tiles fill the width on phones. Widen the window to resize them.")}</p>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{
          screenReaderInstructions: {
            draggable: t("To pick up an item, press Space or Enter. Use the arrow keys to move it, then Space or Enter to drop it, or Escape to cancel."),
          },
          announcements: {
            onDragStart: ({ active }) => t("Picked up {name}.", { name: nameOf(active.id) }),
            onDragOver: ({ active, over }) => {
              if (active.data.current?.type !== "group" || !over) return undefined;
              const n = groups.findIndex((g) => g._key === over.id) + 1;
              return t("{name}: position {n} of {total}.", { name: nameOf(active.id), n, total: groups.length });
            },
            onDragEnd: ({ active }) => t("Dropped {name}.", { name: nameOf(active.id) }),
            onDragCancel: ({ active }) => t("Moving {name} was cancelled.", { name: nameOf(active.id) }),
          },
        }}
      >
        <SortableContext items={shown.map((g) => g._key)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col gap-8">
            {shown.map((g) => {
              const base = baseOf(g);
              const items: Item[] = g.services.map((s) => ({ id: s._key, name: s.name, layout: resolveTile(s.size, base), service: s }));
              const gIndex = () => groups.findIndex((x) => x._key === g._key);
              return (
                <GroupBlock
                  key={g._key}
                  id={g._key}
                  groupDrag={drag?.type === "group"}
                  header={(handle) => (
                    <GroupHeader
                      handle={handle}
                      group={g}
                      onAdd={() => props.onAddService(gIndex())}
                      onEdit={() => props.onEditGroup(gIndex())}
                      onDelete={() => onSave(groups.filter((x) => x._key !== g._key))}
                    />
                  )}
                >
                  <SortableContext items={items.map((i) => i.id)} strategy={noShift}>
                    <TileGrid
                      items={items}
                      base={base}
                      editing
                      onResize={(id, layout) => saveTile(id, (s) => withSize(s, toSizeConfig(layout, base)))}
                      render={(item, layout) => card(item.service, layout, base)}
                      editLayer={(item) => (
                        <TileTools
                          id={item.id}
                          name={item.name}
                          keyed={keyed === item.id}
                          disabled={drag?.type === "group" || (!!keyed && keyed !== item.id)}
                          visible={restricted(item.service.visible)}
                          onKey={(e) => onTileKey(item.id, e)}
                          onBlur={() => onTileBlur(item.id)}
                          onEdit={() => {
                            const p = findTile(groups, item.id);
                            if (p) props.onEditService(p.g, p.i);
                          }}
                          onDelete={() => saveTile(item.id, () => null)}
                        />
                      )}
                    />
                  </SortableContext>
                  {!g.services.length && <EmptyAdd onClick={() => props.onAddService(gIndex())}>{t("Add a service")}</EmptyAdd>}
                </GroupBlock>
              );
            })}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={reducedMotion() ? null : undefined}>{floating}</DragOverlay>
      </DndContext>

      {!groups.length && <EmptyAdd onClick={props.onAddGroup}>{t("Add a service group")}</EmptyAdd>}
      {props.discovered.length > 0 && <DiscoveredPanel discovered={props.discovered} />}
      <div role="status" className="sr-only">
        {said}
      </div>
    </section>
  );
}

/** A group: sortable by its grip, and a drop area for tiles (joining at the end). */
function GroupBlock({ id, groupDrag, header, children }: { id: string; groupDrag: boolean; header: (handle: ReactNode) => ReactNode; children: ReactNode }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, data: { type: "group" } });
  const area = useDroppable({ id: `area:${id}`, data: { type: "area", group: id }, disabled: groupDrag });
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={t("Drag to reorder")}
      className="cursor-grab touch-none rounded-lg p-1 text-muted hover:bg-hover hover:text-fg active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 10 : undefined }}
      className={isDragging ? "opacity-80" : undefined}
    >
      <div ref={area.setNodeRef}>
        {header(handle)}
        {children}
      </div>
    </div>
  );
}

function GroupHeader(props: { handle: ReactNode; group: RawGroup; onAdd: () => void; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const { group: g } = props;
  const who = restricted(g.visible);
  return (
    <div className="mb-3 flex items-center gap-1.5 px-1">
      {props.handle}
      <h3 className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold tracking-wider text-muted uppercase">
        <span className="truncate">{g.name}</span>
        {typeof g.tab === "string" && <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[10px] tracking-normal normal-case">{g.tab}</span>}
        {who && <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[10px] font-normal tracking-normal normal-case">{t("{who} only", { who })}</span>}
      </h3>
      <IconButton label={t("Add service")} onClick={props.onAdd}>
        <Plus className="h-4 w-4" />
      </IconButton>
      <IconButton label={t("Edit group")} onClick={props.onEdit}>
        <Pencil className="h-3.5 w-3.5" />
      </IconButton>
      <DeleteButton label={t("Delete group")} onConfirm={props.onDelete} />
    </div>
  );
}

/** The editing layer over one tile: the whole card moves it, the tools sit in its top corner. */
function TileTools(props: {
  id: string;
  name: string;
  keyed: boolean;
  disabled: boolean;
  visible?: string;
  onKey: (e: KeyboardEvent<HTMLElement>) => void;
  onBlur: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({ id: props.id, data: { type: "tile" }, disabled: props.disabled });
  return (
    <>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        onKeyDown={props.onKey}
        onBlur={props.onBlur}
        aria-label={t("Move {name}", { name: props.name })}
        aria-pressed={props.keyed || isDragging}
        data-move={props.id}
        data-moving={isDragging ? "pointer" : props.keyed ? "keys" : undefined}
        className="tile-move"
      />
      <div className="tile-tools">
        {props.visible && (
          <span className="flex items-center gap-1 px-1.5 text-[11px] text-muted" title={t("Visible to {who}", { who: props.visible })}>
            <EyeOff className="h-3 w-3" />
            {props.visible}
          </span>
        )}
        <IconButton label={t("Edit service")} onClick={props.onEdit}>
          <Pencil className="h-3.5 w-3.5" />
        </IconButton>
        <DeleteButton label={t("Delete service")} onConfirm={props.onDelete} />
      </div>
    </>
  );
}

function DiscoveredPanel({ discovered }: { discovered: Discovered[] }) {
  const t = useT();
  return (
    <div className="glass mt-6 rounded-2xl p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Container className="h-4 w-4" /> {t("From Docker labels")}
      </h3>
      <p className="mb-3 text-xs text-muted">{t("Read-only here: change these with page.* labels on the containers.")}</p>
      <div className="flex flex-wrap gap-2">
        {discovered.map((d) => (
          <span key={`${d.group}|${d.name}`} className="flex items-center gap-2 rounded-xl bg-chip px-2.5 py-1.5 text-sm">
            <Icon icon={d.icon} name={d.name} size={18} />
            {d.name}
            <span className="text-xs text-muted">{d.group}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
