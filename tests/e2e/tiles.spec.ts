import { expect, test, type Page } from "@playwright/test";
import YAML from "yaml";
import { readConfig, shot, writeConfig } from "./helpers";

// The editor's Layout: the real tile grid, where tiles are moved (drag the tile) and resized (drag the corner).

type Group = { name: string; services: { name: string; size?: unknown }[] };
const groups = () => YAML.parse(readConfig("services")) as Group[];
const sizeOf = (name: string) => groups().flatMap((g) => g.services).find((s) => s.name === name)?.size;
const namesIn = (group: string) => groups().find((g) => g.name === group)?.services.map((s) => s.name) ?? [];

async function openLayout(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Edit dashboard" }).click();
  await expect(page.getByRole("tab", { name: "Layout" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Resize Portainer" })).toBeVisible();
}

/** A tile in the editor, by its service name. */
const slotOf = (page: Page, name: string) => page.locator(`.tile-slot:has(> .tile-move[aria-label="Move ${name}"])`);

/** Width of one of the 12 columns, and the grid's gap. */
async function column(page: Page, name: string) {
  return slotOf(page, name).evaluate((slot) => {
    const grid = slot.parentElement!;
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    return { width: (grid.clientWidth - gap * 11) / 12, gap };
  });
}

/** Every glide and drop animation of the tiles has finished. */
async function settled(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => {
      const el = (a.effect as KeyframeEffect | null)?.target;
      // The tiles' glides and drops (not CSS animations: loading pulses never end).
      const glide = !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && !!el?.closest("[data-tile], .tile-floating");
      return a.playState !== "running" || !glide;
    }),
  );
  await expect(page.locator("[data-resizing]")).toHaveCount(0);
}

async function dragHandle(page: Page, name: string, dx: number, dy: number) {
  const box = (await page.getByRole("button", { name: `Resize ${name}` }).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  return async () => page.mouse.up();
}

/** Press on a tile's body and move the pointer to (x, y). */
async function dragTile(page: Page, name: string, to: { x: number; y: number }) {
  const box = (await slotOf(page, name).boundingBox())!;
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  return async () => page.mouse.up();
}

test.describe.serial("tile layout", () => {
  let original = "";
  test.beforeAll(() => {
    original = readConfig("services");
  });
  test.afterAll(() => writeConfig("services", original));

  test("presets still load: wide is twice the default width", async ({ page }) => {
    await page.goto("/");
    const portainer = (await page.locator('[data-tile="infra.portainer"]').boundingBox())!;
    const kuma = (await page.locator('[data-tile="infra.kuma"]').boundingBox())!;
    const gap = await page.locator('[data-tile="infra.portainer"]').evaluate((s) => parseFloat(getComputedStyle(s.parentElement!).columnGap));
    expect(Math.abs(kuma.width - (portainer.width * 2 + gap))).toBeLessThan(2);
    await expect(page.locator(".tile-grid[data-packed]").first()).toBeAttached();
  });

  test("the layout shows the real tiles, with no separate sizes view", async ({ page }) => {
    await openLayout(page);
    await expect(page.getByRole("tab", { name: "Tile sizes" })).toHaveCount(0);
    // Same grid as the dashboard, with the editing layer on top.
    await expect(page.locator(".tile-grid[data-editing][data-packed]").first()).toBeAttached();
    await expect(slotOf(page, "Portainer").getByRole("button", { name: "Edit service" })).toBeAttached();
    await shot(page, "42-layout-editor", { fullPage: false });
  });

  test("dragging the corner resizes the tile and saves the size", async ({ page }) => {
    await openLayout(page);
    const slot = slotOf(page, "Portainer");
    const before = (await slot.boundingBox())!;
    const col = await column(page, "Portainer");
    const release = await dragHandle(page, "Portainer", (col.width + col.gap) * 2, 0);
    // The dashed outline already holds the new width while the pointer is down.
    await expect(slot).toHaveAttribute("data-resizing", "");
    await shot(page, "41-tile-resizing", { fullPage: false });
    await release();
    await expect.poll(() => sizeOf("Portainer")).toEqual({ cols: 5, height: "fit" });
    await expect(slot).not.toHaveAttribute("data-resizing");
    const after = (await slot.boundingBox())!;
    expect(after.width - before.width).toBeGreaterThan(col.width * 2);
    await expect(page.getByText("Saved")).toBeVisible();
  });

  test("arrow keys resize, Backspace fits the height again", async ({ page }) => {
    await openLayout(page);
    const handle = page.getByRole("button", { name: "Resize Portainer" });
    await handle.focus();
    await page.keyboard.press("ArrowRight");

    // Six columns is the "wide" preset at four tiles per row.
    await expect.poll(() => sizeOf("Portainer")).toBe("wide");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => (sizeOf("Portainer") as { height?: unknown } | undefined)?.height).toEqual(expect.any(Number));
    const fixed = sizeOf("Portainer") as { cols: number; height: number };
    expect(fixed.cols).toBe(6);
    expect(fixed.height % 8).toBe(0);
    await expect(slotOf(page, "Portainer")).toHaveAttribute("data-fixed", "");
    await page.keyboard.press("Backspace");
    await expect.poll(() => sizeOf("Portainer")).toBe("wide");
  });

  test("Escape cancels a resize", async ({ page }) => {
    await openLayout(page);
    const saved = sizeOf("Portainer");
    const slot = slotOf(page, "Portainer");
    const before = (await slot.boundingBox())!;
    const col = await column(page, "Portainer");
    const release = await dragHandle(page, "Portainer", -(col.width + col.gap) * 2, 120);
    await expect(slot).toHaveAttribute("data-resizing", "");
    await page.keyboard.press("Escape");
    await release();
    await expect(slot).not.toHaveAttribute("data-resizing");
    await settled(page);
    expect(sizeOf("Portainer")).toEqual(saved);
    const after = (await slot.boundingBox())!;
    expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  });

  test("dragging a tile moves it within its group, and the size it has stays", async ({ page }) => {
    await openLayout(page);
    const infra = namesIn("Infra");
    const [first, second] = infra;
    const target = (await slotOf(page, second).boundingBox())!;
    // Into the right half of the second tile: the first tile goes after it.
    const release = await dragTile(page, first, { x: target.x + target.width * 0.8, y: target.y + target.height / 2 });
    await expect(slotOf(page, first).getByRole("button", { name: `Move ${first}` })).toHaveAttribute("data-moving", "pointer");
    await shot(page, "43-tile-moving", { fullPage: false });
    await release();
    await expect.poll(() => namesIn("Infra").slice(0, 2)).toEqual([second, first]);
    expect(sizeOf("Portainer")).toBe("wide");
    await expect(page.getByText("Saved")).toBeVisible();
  });

  test("dragging a tile to another group moves it there", async ({ page }) => {
    // Tall enough to see both groups: the drag doesn't need to scroll.
    await page.setViewportSize({ width: 1440, height: 2400 });
    await openLayout(page);
    const [moved] = namesIn("Infra");
    const other = groups().find((g) => g.name !== "Infra" && g.services.length > 0)!;
    const target = (await slotOf(page, other.services[0].name).boundingBox())!;
    const release = await dragTile(page, moved, { x: target.x + 8, y: target.y + target.height / 2 });
    await release();
    await expect.poll(() => namesIn(other.name)[0]).toBe(moved);
    expect(namesIn("Infra")).not.toContain(moved);
    // Undo puts it back.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Change undone")).toBeVisible({ timeout: 15_000 });
    expect(namesIn("Infra")).toContain(moved);
  });

  test("Escape cancels a move", async ({ page }) => {
    await openLayout(page);
    const before = readConfig("services");
    const [first, , third] = namesIn("Infra");
    const target = (await slotOf(page, third).boundingBox())!;
    const release = await dragTile(page, first, { x: target.x + target.width * 0.8, y: target.y + target.height / 2 });
    await page.keyboard.press("Escape");
    await release();
    await settled(page);
    expect(readConfig("services")).toBe(before);
    await expect(slotOf(page, first).getByRole("button", { name: `Move ${first}` })).not.toHaveAttribute("data-moving");
  });

  test("keyboard: Space picks a tile up, arrows move it, Space drops it, Escape puts it back", async ({ page }) => {
    await openLayout(page);
    const [first, second] = namesIn("Infra");
    const move = page.getByRole("button", { name: `Move ${first}`, exact: true });
    await move.focus();
    await page.keyboard.press("Space");
    await expect(move).toHaveAttribute("data-moving", "keys");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("status").filter({ hasText: `${first}: Infra, position 2 of` })).toBeAttached();
    // Nothing is saved until the tile is dropped.
    expect(namesIn("Infra")[0]).toBe(first);
    await page.keyboard.press("Space");
    await expect.poll(() => namesIn("Infra").slice(0, 2)).toEqual([second, first]);

    const saved = readConfig("services");
    await page.getByRole("button", { name: `Move ${first}`, exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: `Move ${first}`, exact: true })).not.toHaveAttribute("data-moving");
    await settled(page);
    expect(readConfig("services")).toBe(saved);
  });

  test("keyboard: a tile moved into another group stays picked up until it is dropped", async ({ page }) => {
    await openLayout(page);
    const [first] = namesIn("DNS");
    const move = () => page.getByRole("button", { name: `Move ${first}`, exact: true });
    await move().focus();
    await page.keyboard.press("Space");
    // Left from a group's first tile: the end of the group above. The tile is drawn again there.
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("status").filter({ hasText: `${first}: Infra` })).toBeAttached();
    await settled(page);
    await expect(move()).toHaveAttribute("data-moving", "keys");
    await expect(move()).toBeFocused();
    expect(namesIn("DNS")[0]).toBe(first); // not dropped (nor saved) yet
    await page.keyboard.press("Space");
    await expect.poll(() => namesIn("Infra").at(-1)).toBe(first);
  });

  test("Reset sizes clears every size, and Undo brings them back", async ({ page }) => {
    await openLayout(page);
    await page.getByRole("button", { name: "Reset sizes" }).click();
    await expect.poll(() => sizeOf("Proxmox")).toBeUndefined();
    expect(sizeOf("Portainer")).toBeUndefined();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Change undone")).toBeVisible({ timeout: 15_000 });
    expect(sizeOf("Proxmox")).toBe("large");
  });

  test("phones: tiles still move, the resize corner is gone", async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: "Edit dashboard" }).click();
    const [first] = namesIn("Infra");
    await expect(page.getByRole("button", { name: `Move ${first}`, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Resize ${first}` })).toBeHidden();
  });
});
