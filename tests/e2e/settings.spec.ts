import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { readConfig, setSetting, shot } from "./helpers";

test.describe.serial("settings page", () => {
  test.afterAll(() => {
    setSetting("theme", "dark");
    setSetting("accent", '"#8b5cf6"');
  });

  test("opens from the dashboard and previews the theme before saving", async ({ page }) => {
    await page.goto("/");
    // The fixture is an old file (theme: dark, the old default accent): Violet Daybreak with its own accent.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#c367cb");
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

    await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Appearance" }).click();
    await expect(page).toHaveURL(/#appearance$/);
    await page.locator('[data-theme-option="matcha"]').click();
    // Previewed immediately (colours, card style and gradient), not yet written.
    await expect(page.locator('html[data-palette][data-style="glass"]')).toBeAttached();
    await expect(page.locator(".blob").first()).toHaveCSS("background-color", "rgb(61, 122, 75)");
    expect(readConfig("settings")).toMatch(/^theme: dark$/m);
    await expect(page.getByRole("region", { name: "Unsaved changes" })).toContainText("1 unsaved change");
    await shot(page, "60-settings-appearance", { fullPage: false });

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Settings saved");
    expect(readConfig("settings")).toMatch(/^theme: matcha$/m);
    expect(readConfig("settings")).toMatch(/^accent: theme$/m);
    expect(readConfig("settings")).not.toMatch(/^style:/m);
    // Comments in the file survive the save.
    expect(readConfig("settings")).toContain("# e2e fixture");

    await page.getByRole("link", { name: "Dashboard" }).click();
    await expect(page.locator("html[data-palette]")).toBeAttached();
  });

  test("the Matcha Latte theme brings its card style and accent; discard undoes it", async ({ page }) => {
    setSetting("theme", "dark");
    await page.goto("/settings#appearance");
    await page.locator('[data-theme-option="matcha"]').click();
    await expect(page.locator('html[data-palette][data-style="glass"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#7cc48a");
    await shot(page, "62-settings-look-matcha", { fullPage: false });
    await page.getByRole("button", { name: "Discard" }).click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
  });

  test("leaving without saving puts the page's own look back", async ({ page }) => {
    setSetting("theme", "dark");
    await page.goto("/settings#appearance");
    await page.locator('[data-theme-option="cruising"]').click();
    await expect(page.locator('html[data-style="aero"]')).toBeAttached();
    await page.getByRole("link", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('html[data-style="liquid"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
  });

  test("a custom theme picks its card style, previewed at once; discard undoes it", async ({ page }) => {
    setSetting("theme", "dark");
    await page.goto("/settings#appearance");
    await page.getByRole("button", { name: "New theme" }).click();
    // Started from Violet Daybreak: its card style came along.
    await expect(page.locator('html[data-palette][data-style="liquid"]')).toBeAttached();
    await page.locator("[data-custom-theme]").getByRole("radio", { name: /neon/i }).check({ force: true });
    await expect(page.locator('html[data-style="neon"]')).toBeAttached();
    await shot(page, "64-settings-custom-neon", { fullPage: false });
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator('html[data-style="liquid"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
  });

  test("validates before saving and can discard", async ({ page }) => {
    await page.goto("/settings#refresh");
    const field = page.getByLabel("Widget refresh (seconds)");
    await field.fill("2");
    await expect(page.getByText(/Must be at least 5/)).toBeVisible();
    await expect(page.getByRole("region", { name: "Unsaved changes" })).toContainText("1 problem to fix");
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(field).toHaveValue("10");
    await expect(page.getByRole("region", { name: "Unsaved changes" })).toHaveCount(0);
  });

  test("search finds settings across sections", async ({ page }) => {
    await page.goto("/settings");
    await page.getByRole("textbox", { name: "Search settings" }).fill("webhook");
    await expect(page.getByLabel("Discord webhook URL")).toBeVisible();
    await expect(page.getByLabel("Generic webhook URL")).toBeVisible();
    await expect(page.getByLabel("Title")).toHaveCount(0);
    await shot(page, "61-settings-search", { fullPage: false });
  });

  test("backs up now, lists, downloads and deletes backups", async ({ page }) => {
    await page.goto("/settings#backup");
    await expect(page.getByLabel("Nightly backups")).toBeChecked();
    await page.getByRole("button", { name: "Back up now" }).click();
    const list = page.getByRole("list", { name: "Backups" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByText(/Last backup .*\(admin\)/)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), list.getByRole("link", { name: /^Download page-backup-/ }).click()]);
    expect(download.suggestedFilename()).toMatch(/^page-backup-\d{4}-\d{2}-\d{2}-\d{4}(-\d+)?\.zip$/);
    const bytes = fs.readFileSync((await download.path())!);
    expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes.includes(Buffer.from("data/page.db"))).toBe(true);
    await shot(page, "66-settings-backups", { fullPage: false });
    // Delete asks for a second click.
    await list.getByRole("button", { name: /^Delete page-backup-/ }).click();
    await list.getByRole("button", { name: /^Confirm: Delete page-backup-/ }).click();
    await expect(page.getByText("No backups yet.")).toBeVisible();
    // Not for non-admins, and no path tricks.
    expect((await page.request.get("/api/backups/..%2Fpage.db")).status()).toBe(404);
  });

  test("API token for the Prometheus export", async ({ page, browser }) => {
    await page.goto("/settings#monitoring");
    await page.getByLabel("Token name").fill("Prometheus e2e");
    await page.getByRole("button", { name: "Create token" }).click();
    const token = (await page.locator("[data-token]").innerText()).trim();
    expect(token).toMatch(/^dashboard_/);
    await expect(page.getByRole("list", { name: "API tokens" })).toContainText("Prometheus e2e");

    const anon = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    expect((await anon.request.get("http://localhost:3300/api/export/metrics")).status()).toBe(401);
    const res = await anon.request.get("http://localhost:3300/api/export/metrics", { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("# TYPE dashboard_service_up gauge");
    expect(body).toMatch(/^dashboard_service_up\{service="[^"]+",name="[^"]+",group="[^"]+"\} [01]$/m);
    expect(body).toContain("dashboard_build_info");
    await anon.close();

    await page.getByRole("button", { name: "Revoke Prometheus e2e" }).click();
    await page.getByRole("button", { name: "Confirm: Revoke Prometheus e2e" }).click();
    await expect(page.getByRole("list", { name: "API tokens" })).toHaveCount(0);
  });

  test("exports the config files as a zip", async ({ page }) => {
    const res = await page.request.get("/api/config/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/zip");
    const body = await res.body();
    expect(body.subarray(0, 2).toString()).toBe("PK");
    expect(body.includes(Buffer.from("settings.yaml"))).toBe(true);
  });
});
