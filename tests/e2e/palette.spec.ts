import { expect, test, type Page } from "@playwright/test";
import { readConfig, setSetting, shot } from "./helpers";

/** Ctrl+K, retried until the page has hydrated and the palette shows. */
async function openPalette(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  // Some commands keep the palette open a moment to show their result, then close it.
  // Wait for that, or the closing palette passes for the one just opened.
  await expect(dialog).toBeHidden();
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  return dialog;
}

test.describe.serial("command palette", () => {
  test.afterAll(() => setSetting("theme", "dark"));

  test("opens with Ctrl+K and jumps to a tab, a service page and a settings section", async ({ page }) => {
    await page.goto("/");
    const dialog = await openPalette(page);
    const box = dialog.getByRole("combobox", { name: "Command" });
    await expect(box).toBeFocused();
    await shot(page, "70-palette", { fullPage: false });

    await box.fill("netwrk");
    await expect(dialog.getByRole("option").first()).toContainText("Network");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/network$/);
    await expect(dialog).toBeHidden();

    await openPalette(page);
    await box.fill("proxmox");
    await expect(dialog.getByRole("option", { selected: true })).toContainText("Proxmox");
    await box.press("Shift+Enter");
    await expect(page).toHaveURL(/\/service\/infra\.proxmox$/);

    // Works on other pages too, and remembers recent picks.
    await openPalette(page);
    await expect(dialog.getByText("Recent", { exact: true })).toBeVisible();
    await box.fill("settings refresh");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/settings#refresh$/);
  });

  test("Esc closes and the header button opens it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open command palette" }).click();
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("admins run a container action with a confirm step", async ({ page }) => {
    await page.goto("/");
    const dialog = await openPalette(page);
    const box = dialog.getByRole("combobox", { name: "Command" });
    await box.fill("actions dockhand");
    await box.press("Enter");
    await expect(dialog.getByRole("option", { name: /Restart jellyfin/ })).toBeVisible();
    await box.fill("restart jelly");
    await box.press("Enter");
    await expect(dialog.getByText("Restart jellyfin?")).toBeVisible();
    await box.press("Enter");
    await expect(dialog.getByRole("status")).toContainText("jellyfin: restarted");
  });

  test("switches the theme and opens the editor", async ({ page }) => {
    await page.goto("/finance");
    await openPalette(page);
    const box = page.getByRole("combobox", { name: "Command" });
    const origin = { origin: new URL(page.url()).origin };
    const prefs = async () => ((await (await page.request.get("/api/profile/prefs")).json()) as { prefs: Record<string, string> }).prefs;
    try {
      await box.fill("mode: light");
      await box.press("Enter");
      await expect(page.locator('html[data-theme="light"]')).toBeAttached();
      // Your own look: the global one stays as it was.
      expect(await prefs()).toMatchObject({ mode: "light" });
      expect(readConfig("settings")).not.toMatch(/^mode: light$/m);

      await openPalette(page);
      await box.fill("theme: cruising");
      await box.press("Enter");
      await expect(page.locator('html[data-style="aero"]')).toBeAttached();
      // A theme brings its accent.
      expect(await prefs()).toMatchObject({ theme: "cruising", mode: "light", accent: "theme" });

      // A card style of your own over the theme's.
      await openPalette(page);
      await box.fill("card style: neon");
      await box.press("Enter");
      await expect(page.locator('html[data-style="neon"]')).toBeAttached();
      expect(await prefs()).toMatchObject({ theme: "cruising", cardStyle: "neon" });
    } finally {
      await page.request.patch("/api/profile/prefs", { data: { reset: true }, headers: origin });
    }

    await openPalette(page);
    await box.fill("edit dashboard");
    await box.press("Enter");
    await expect(page.getByText("Editing", { exact: true })).toBeVisible();
  });
});
