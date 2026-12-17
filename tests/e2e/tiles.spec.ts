import { expect, test, type Page } from "@playwright/test";
import YAML from "yaml";
import { readConfig, shot, writeConfig } from "./helpers";

// Free tile sizes: resize a tile from its corner in the editor's "Tile sizes" view.

type Group = { name: string; services: { name: string; size?: unknown }[] };
const sizeOf = (name: string) =>
  (YAML.parse(readConfig("services")) as Group[]).flatMap((g) => g.services).find((s) => s.name === name)?.size;

async function openTileSizes(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Edit dashboard" }).click();
  await page.getByRole("tab", { name: "Tile sizes" }).click();
  await expect(page.getByRole("button", { name: "Resize Portainer" })).toBeVisible();
}

/** Width of one of the 12 columns, and the grid's gap. */
async function column(page: Page, tile: string) {
  return page.locator(`[data-tile="${tile}"]`).evaluate((slot) => {
    const grid = slot.parentElement!;
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    return { width: (grid.clientWidth - gap * 11) / 12, gap };
  });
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

test.describe.serial("tile sizes", () => {
  let original = "";
  test.beforeAll(() => {
    original = readConfig("services");
  });
  test.afterAll(() => writeConfig("services", original));

  test("presets still load: wide is twice the default width", async ({ page }) => {
    await page.goto("/");
    const portainer = (await page.locator('[data-tile="infra.portainer"]').boundingBox())!;
    const kuma = (await page.locator('[data-tile="infra.kuma"]').boundingBox())!;
    const { gap } = await column(page, "infra.portainer");
    expect(Math.abs(kuma.width - (portainer.width * 2 + gap))).toBeLessThan(2);
    await expect(page.locator(".tile-grid[data-packed]").first()).toBeAttached();
  });

  test("dragging the corner resizes the tile and saves the size", async ({ page }) => {
    await openTileSizes(page);
    const slot = page.locator('[data-tile="infra.portainer"]');
    const before = (await slot.boundingBox())!;
    const col = await column(page, "infra.portainer");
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
    await openTileSizes(page);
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
    await expect(page.locator('[data-tile="infra.portainer"]')).toHaveAttribute("data-fixed", "");
    await page.keyboard.press("Backspace");
    await expect.poll(() => sizeOf("Portainer")).toBe("wide");
  });

  test("Escape cancels a drag", async ({ page }) => {
    await openTileSizes(page);
    const saved = sizeOf("Portainer");
    const slot = page.locator('[data-tile="infra.portainer"]');
    const before = (await slot.boundingBox())!;
    const col = await column(page, "infra.portainer");
    const release = await dragHandle(page, "Portainer", -(col.width + col.gap) * 2, 120);
    await expect(slot).toHaveAttribute("data-resizing", "");
    await page.keyboard.press("Escape");
    await release();
    await expect(slot).not.toHaveAttribute("data-resizing");
    await page.waitForTimeout(500);
    expect(sizeOf("Portainer")).toEqual(saved);
    const after = (await slot.boundingBox())!;
    expect(Math.abs(after.width - before.width)).toBeLessThan(1);
    expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  });

  test("Reset sizes clears every size", async ({ page }) => {
    await openTileSizes(page);
    await page.getByRole("button", { name: "Reset sizes" }).click();
    await expect.poll(() => sizeOf("Proxmox")).toBeUndefined();
    expect(sizeOf("Portainer")).toBeUndefined();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Change undone")).toBeVisible({ timeout: 15_000 });
    expect(sizeOf("Proxmox")).toBe("large");
  });
});
