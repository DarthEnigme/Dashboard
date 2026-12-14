import { expect, test } from "@playwright/test";
import { setSetting, shot } from "./helpers";

// Screenshots for review rather than pixel assertions: live data (clock, resources) changes every run.

/** Card styles come with a theme: a one-theme customThemes list with that style, and the theme set to it. */
function useStyle(style: string, base: "dark" | "light" = "dark") {
  const colors = base === "dark" ? '{ page: "#0b0b14", surface: "#1b1b2a", fg: "#f4f4f5" }' : '{ page: "#eef1f8", surface: "#ffffff", fg: "#0f172a" }';
  setSetting("customThemes", `[{ id: style-test, label: ${style}, base: ${base}, style: ${style}, colors: ${colors} }]`);
  setSetting("theme", "custom:style-test");
}

test.describe.serial("visual", () => {
  test.afterAll(() => {
    setSetting("theme", "dark");
    setSetting("mode", "dark");
    setSetting("customThemes", "[]");
    setSetting("glow", "subtle");
  });

  test("home tab, glass, dark", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Homelab" })).toBeVisible();
    await expect(page.getByText("VMs").first()).toBeVisible();
    await shot(page, "01-home-glass-dark");
  });

  test("network tab", async ({ page }) => {
    await page.goto("/network");
    await expect(page.getByText("Pi-hole", { exact: true })).toBeVisible();
    await shot(page, "02-network-tab");
  });

  for (const style of ["liquid", "neon"]) {
    test(`style ${style}`, async ({ page }) => {
      useStyle(style);
      await page.goto("/");
      await expect(page.locator(`html[data-style="${style}"]`)).toBeAttached();
      await shot(page, `03-style-${style}`);
    });
  }

  test("frutiger aero, dark and light", async ({ page }) => {
    useStyle("aero");
    await page.goto("/");
    await expect(page.locator('html[data-style="aero"]')).toBeAttached();
    await shot(page, "03-style-aero");
    useStyle("aero", "light");
    await page.goto("/");
    await expect(page.locator('html[data-style="aero"][data-theme="light"]')).toBeAttached();
    await shot(page, "04-light-aero");
    setSetting("theme", "dark");
  });

  // The pointer light is off under reduced motion (the default for these tests).
  for (const style of ["glass", "liquid", "aero", "neon"]) {
    test(`hover glow, ${style}`, async ({ page }) => {
      useStyle(style);
      setSetting("glow", "strong");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/");
      const card = page.locator(".glass-interactive").filter({ hasText: "Proxmox" }).first();
      await card.hover({ position: { x: 30, y: 20 } });
      await expect(card).toHaveAttribute("data-lit", "");
      await expect(card).toHaveCSS("--ang", /deg$/);
      await page.waitForTimeout(400);
      await card.screenshot({ path: `test-results/shots/03-hover-${style}.png` });
      await page.mouse.move(2, 2);
      await expect(card).not.toHaveAttribute("data-lit");
      setSetting("glow", "subtle");
      setSetting("theme", "dark");
    });
  }

  test("neon, light", async ({ page }) => {
    useStyle("neon", "light");
    await page.goto("/");
    await expect(page.locator('html[data-style="neon"][data-theme="light"]')).toBeAttached();
    await shot(page, "05-style-neon-light", { fullPage: false });
    setSetting("theme", "dark");
  });

  test("matcha latte, dark and light", async ({ page }) => {
    setSetting("theme", "matcha");
    await page.goto("/");
    await expect(page.locator('html[data-theme="dark"][data-palette][data-style="glass"]')).toBeAttached();
    await shot(page, "07-theme-matcha", { fullPage: false });
    setSetting("mode", "light");
    await page.goto("/");
    await expect(page.locator('html[data-theme="light"][data-palette]')).toBeAttached();
    await shot(page, "07-theme-matcha-light", { fullPage: false });
    setSetting("theme", "dark");
    setSetting("mode", "dark");
  });

  // Sky and nature themes: a true top-to-bottom gradient with the exact stops, and no scrim over it.
  for (const theme of ["violet-daybreak", "peach-sunrise", "star-river", "stratosphere", "cloud-line", "cruising", "bamboo-light", "lagoon-morning"]) {
    test(`theme ${theme}, dark and light`, async ({ page }) => {
      setSetting("theme", theme);
      for (const mode of ["dark", "light"]) {
        setSetting("mode", mode);
        await page.goto("/");
        await expect(page.locator(`html[data-palette][data-theme="${mode}"]`)).toBeAttached();
        await expect(page.locator(".bg-linear")).toHaveCSS("background-image", /^linear-gradient\(/);
        await expect(page.locator(".blob")).toHaveCount(0);
        await shot(page, `08-theme-${theme}-${mode}`, { fullPage: false });
      }
      setSetting("theme", "dark");
      setSetting("mode", "dark");
    });
  }

  test("a removed theme in settings.yaml still loads, as dark", async ({ page }) => {
    setSetting("theme", "oled");
    await page.goto("/");
    await expect(page.locator('html[data-theme="dark"][data-palette]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
    await expect(page.getByRole("heading", { name: "Homelab" })).toBeVisible();
    setSetting("theme", "dark");
  });

  test("light theme", async ({ page }) => {
    setSetting("theme", "light");
    await page.goto("/");
    await shot(page, "04-light");
    useStyle("liquid", "light");
    await page.goto("/");
    await expect(page.locator('html[data-style="liquid"][data-refract]')).toBeAttached();
    await shot(page, "04-light-liquid");
    setSetting("theme", "dark");
  });

  test("phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await shot(page, "05-phone");
  });

  test("filter across tabs", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("textbox", { name: "Filter services and bookmarks" }).fill("ad");
    await shot(page, "06-filter");
  });

  test("editor and dialogs", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Edit dashboard" }).click();
    await expect(page.getByText("Editing", { exact: true })).toBeVisible();
    await shot(page, "07-editor");
    await page.getByRole("button", { name: "Edit service" }).first().click();
    await shot(page, "08-service-dialog", { fullPage: false });
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await shot(page, "09-settings-page", { fullPage: false });
  });
});

test("home & storage, calendar and news tiles", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Living room")).toBeVisible();
  await expect(page.getByText("Dentist")).toBeVisible();
  await expect(page.getByRole("link", { name: "Jellyfin 10.11 released" })).toHaveAttribute("href", /example\.com/);
  await expect(page.getByText("1 degraded")).toBeVisible();
  await page.getByRole("button", { name: /^Home/ }).scrollIntoViewIfNeeded();
  await shot(page, "40-home-storage-calendar-news");
});
