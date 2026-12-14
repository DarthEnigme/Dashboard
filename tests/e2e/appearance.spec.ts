import { expect, test } from "@playwright/test";
import { readConfig, setSetting, shot, writeConfig } from "./helpers";

test.describe.serial("appearance", () => {
  let original = "";
  test.beforeAll(() => {
    original = readConfig("settings");
  });
  test.afterAll(() => writeConfig("settings", original));

  test("dropdown lists use the theme colours", async ({ page }) => {
    await page.goto("/settings#appearance");
    await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
    const picker = page.getByLabel("Start from");
    await picker.click();
    await expect(page.getByRole("option", { name: "Matcha Latte", exact: true })).toBeVisible();
    await page.getByRole("option", { name: "Matcha Latte", exact: true }).hover();
    await shot(page, "70-dropdown-open", { fullPage: false });
    const checked = await page.getByRole("option", { name: "Dark", exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
    // Not the OS grey: the checked option is tinted with the accent.
    expect(checked).not.toMatch(/^rgb\((\d+), \1, \1\)$/);
    await page.keyboard.press("Escape");
  });

  test("custom theme: create, edit, use, save", async ({ page }) => {
    await page.goto("/settings#appearance");
    await page.getByLabel("Start from").selectOption("light");
    await page.getByRole("button", { name: "New theme" }).click();
    const row = page.locator('[data-custom-theme="my-light"]');
    await expect(row).toContainText("In use");
    await expect(page.locator('html[data-palette][data-theme="light"]')).toBeAttached();

    await row.getByLabel("Name").fill("Mint paper");
    // Low contrast text is flagged.
    const text = row.getByLabel("Text", { exact: true });
    await text.fill("#eeeeee");
    await expect(row.getByRole("alert")).toContainText("hard to read");
    await text.fill("#1f3b2d");
    await expect(row.getByRole("alert")).toHaveCount(0);
    await row.getByLabel("Background", { exact: true }).fill("#e8f5ee");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#e8f5ee");
    await shot(page, "74-custom-theme-editor", { fullPage: false });

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    const yaml = readConfig("settings");
    expect(yaml).toContain("theme: custom:my-light");
    expect(yaml).toContain("Mint paper");

    await page.goto("/");
    await expect(page.locator('html[data-palette][data-theme="light"]')).toBeAttached();
    await shot(page, "75-custom-theme-dashboard", { fullPage: false });
    writeConfig("settings", original);
  });

  test("hover glow is a slider; 0 turns it off", async ({ page }) => {
    await page.goto("/settings#appearance");
    const slider = page.getByLabel("Hover glow");
    await expect(slider).toHaveValue("50");
    await slider.fill("0");
    await expect(page.locator('html[data-glow="none"]')).toBeAttached();
    await slider.fill("90");
    await expect(page.locator('html[data-glow="strong"]')).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--glow"))).toBe("0.9");
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator('html[data-glow="subtle"]')).toBeAttached();
  });

  test("glow saved as a number renders", async ({ page }) => {
    setSetting("glow", "80");
    await page.goto("/");
    await expect(page.locator('html[data-glow="strong"]')).toBeAttached();
    setSetting("glow", "subtle");
  });

  test("background lives in Appearance; #background still works", async ({ page }) => {
    await page.goto("/settings#background");
    await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Background", level: 3 })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Background", exact: true })).toHaveCount(0);
  });

  test("built-in colour themes: Matcha Latte", async ({ page }) => {
    await page.goto("/settings#appearance");
    await page.getByRole("button", { name: "Matcha Latte" }).click();
    await expect(page.locator('html[data-palette][data-theme="dark"][data-style="glass"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#07100b");
    await shot(page, "71-look-matcha", { fullPage: false });
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator("html[data-palette]")).toHaveCount(0);
  });

  test("the theme picker shows every theme, and no card style or gradient pickers", async ({ page }) => {
    await page.goto("/settings#appearance");
    for (const id of ["dark", "light", "system", "matcha", "matcha-light"]) await expect(page.locator(`[data-theme-option="${id}"]`)).toHaveCount(1);
    for (const id of ["nord", "oled", "sepia", "discord-dark"]) await expect(page.locator(`[data-theme-option="${id}"]`)).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Card style" })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Gradient" })).toHaveCount(0);
    await shot(page, "70-theme-picker", { fullPage: false });
  });

  for (const theme of ["matcha", "matcha-light"]) {
    test(`dashboard in ${theme}`, async ({ page }) => {
      setSetting("theme", theme);
      await page.goto("/");
      await expect(page.locator("html[data-palette]")).toBeAttached();
      await shot(page, `72-theme-${theme}`, { fullPage: false });
    });
  }

  test("a theme brings its gradient; an old gradient setting is ignored", async ({ page }) => {
    setSetting("theme", "matcha");
    setSetting("background", "{ gradient: cyberpunk }");
    await page.goto("/");
    await expect(page.locator(".blob").first()).toHaveCSS("background-color", "rgb(61, 122, 75)");
    await shot(page, "73-gradient-matcha", { fullPage: false });
    setSetting("theme", "dark");
    setSetting("background", "{}");
  });

});

test("each user picks their own look, without touching the global one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Appearance" }).click();
  await expect(page.getByRole("heading", { name: "Your appearance" })).toBeVisible();
  // Previews at once.
  await page.locator('[data-theme-option="matcha"]').click();
  await expect(page.locator("html[data-palette]")).toBeAttached();
  await page.getByRole("button", { name: "Save" }).click();
  // Saving reloads the page, drawn with the new look.
  await expect(page.getByRole("heading", { name: "Your appearance" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator("html[data-palette]")).toBeAttached();
  const mine = (await (await page.request.get("/api/profile/prefs")).json()) as { prefs: { theme?: string }; defaults: { theme: string } };
  expect(mine.prefs.theme).toBe("matcha");
  expect(mine.defaults.theme).not.toBe("matcha");
  // Back to the dashboard's look.
  const reset = await page.request.patch("/api/profile/prefs", { data: { reset: true }, headers: { origin: new URL(page.url()).origin } });
  expect(reset.ok()).toBe(true);
  await page.goto("/");
  await expect(page.locator("html[data-palette]")).toHaveCount(0);
});
