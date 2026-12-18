import { expect, test, type Page } from "@playwright/test";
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
    const checked = await page.getByRole("option", { name: "Violet Daybreak", exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
    // Not the OS grey: the checked option is tinted with the accent.
    expect(checked).not.toMatch(/^rgb\((\d+), \1, \1\)$/);
    await page.keyboard.press("Escape");
  });

  test("custom theme: create, edit, use, save", async ({ page }) => {
    await page.goto("/settings#appearance");
    // The editor opens on the palette of the mode being previewed.
    await page.locator('[data-mode-option="light"]').click();
    await page.getByLabel("Start from").selectOption("violet-daybreak");
    await page.getByRole("button", { name: "New theme" }).click();
    const row = page.locator('[data-custom-theme="my-violet-daybreak"]');
    await expect(row).toContainText("In use");
    await expect(row).toContainText("Dark and light");
    await expect(page.locator('html[data-theme="light"]')).toBeAttached();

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
    // The dark palette was copied too, and is edited on its own.
    await row.locator('[data-palette-option="dark"]').click();
    await expect(row.getByLabel("Background", { exact: true })).toHaveValue("#1b0d5a");
    await page.locator('[data-mode-option="dark"]').click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
    await page.locator('[data-mode-option="light"]').click();

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    const yaml = readConfig("settings");
    expect(yaml).toContain("theme: custom:my-violet-daybreak");
    // Its accent comes with it, and the copy kept Violet Daybreak's exact gradient stops.
    expect(yaml).toMatch(/^accent: theme$/m);
    expect(yaml).toContain("#C469CC");
    expect(yaml).toContain("Mint paper");
    expect(yaml).toMatch(/^\s+dark:$/m);
    expect(yaml).toMatch(/^\s+light:$/m);

    await page.goto("/");
    await expect(page.locator('html[data-theme="light"]')).toBeAttached();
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
    await page.locator('[data-theme-option="matcha"]').click();
    await expect(page.locator('html[data-theme="dark"][data-style="glass"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#07100b");
    await shot(page, "71-look-matcha", { fullPage: false });
    await page.getByRole("button", { name: "Discard" }).click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
  });

  test("the theme picker shows every theme, one card style picker and no gradient picker", async ({ page }) => {
    await page.goto("/settings#appearance");
    const ids = ["violet-daybreak", "peach-sunrise", "star-river", "stratosphere", "cloud-line", "cruising", "bamboo-light", "lagoon-morning", "matcha"];
    for (const id of ids) await expect(page.locator(`[data-theme-option="${id}"]`)).toHaveCount(1);
    for (const id of ["dark", "light", "system", "matcha-light", "nord", "oled"]) await expect(page.locator(`[data-theme-option="${id}"]`)).toHaveCount(0);
    // The old config (theme: dark) reads as Violet Daybreak, dark.
    await expect(page.locator('[data-theme-option="violet-daybreak"] input')).toBeChecked();
    await expect(page.locator('[data-mode-option="dark"] input')).toBeChecked();
    // The card style override, set to the theme's own (Violet Daybreak brings Liquid).
    await expect(page.getByRole("group", { name: "Card style" })).toHaveCount(1);
    await expect(page.locator('[data-card-style-option="theme"] span')).toHaveText(["Theme's", "Liquid"]);
    await expect(page.locator('[data-card-style-option="theme"] input')).toBeChecked();
    await expect(page.getByRole("group", { name: "Gradient" })).toHaveCount(0);
    await shot(page, "70-theme-picker", { fullPage: false });
  });

  test("a theme can use another card style, kept when the theme changes", async ({ page }) => {
    await page.goto("/settings#appearance");
    await page.locator('[data-theme-option="cruising"]').click();
    await expect(page.locator('html[data-style="aero"]')).toBeAttached();
    await expect(page.locator('[data-card-style-option="theme"] span')).toHaveText(["Theme's", "Aero"]);
    // Override it: previewed at once.
    await page.locator('[data-card-style-option="neon"]').click();
    await expect(page.locator('html[data-theme="dark"][data-style="neon"]')).toBeAttached();
    // Picking another theme keeps the override (unlike the accent).
    await page.locator('[data-theme-option="matcha"]').click();
    await expect(page.locator('html[data-style="neon"]')).toBeAttached();
    await expect(page.locator('[data-card-style-option="neon"] input')).toBeChecked();
    // Back to the theme's own, then the override again.
    await page.locator('[data-card-style-option="theme"]').click();
    await expect(page.locator('html[data-style="glass"]')).toBeAttached();
    await page.locator('[data-card-style-option="neon"]').click();
    await shot(page, "76-card-style-override", { fullPage: false });

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    const yaml = readConfig("settings");
    expect(yaml).toMatch(/^theme: matcha$/m);
    expect(yaml).toMatch(/^cardStyle: neon$/m);
    expect(yaml).not.toMatch(/^style:/m);

    await page.reload();
    await expect(page.locator('html[data-style="neon"]')).toBeAttached();
    await page.goto("/");
    await expect(page.locator('html[data-style="neon"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#07100b");
    writeConfig("settings", original);
  });

  test("mode switches every theme between dark and light panes, previewed at once", async ({ page }) => {
    await page.goto("/settings#appearance");
    await page.locator('[data-mode-option="light"]').click();
    await expect(page.locator('html[data-theme="light"][data-style="liquid"]')).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#f6f1ff");
    // The theme's accent follows the mode too.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#7b3fd0");
    await shot(page, "72-mode-light", { fullPage: false });
    await page.locator('[data-mode-option="system"]').click();
    await expect(page.locator('html[data-theme="system"]')).toBeAttached();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(page.locator('html[data-theme="dark"]')).toBeAttached();
  });

  test("system mode follows the device, accent included", async ({ page }) => {
    setSetting("theme", "cruising");
    setSetting("mode", "system");
    // With a mode in the file, #8b5cf6 would be a picked colour: follow the theme's.
    setSetting("accent", "theme");
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#eef6ff");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#1c63c4");
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#0a1f3d");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#2f93f2");
    setSetting("theme", "dark");
    setSetting("mode", "dark");
  });

  test("system mode gives the browser a theme colour for each device mode", async ({ page }) => {
    setSetting("theme", "cruising");
    setSetting("mode", "system");
    await page.goto("/");
    const metas = page.locator('meta[name="theme-color"]');
    await expect(metas).toHaveCount(2);
    await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute("content", "#0a1f3d");
    await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveAttribute("content", "#eef6ff");
    await expect(page.locator('link[rel="icon"][media="(prefers-color-scheme: light)"]')).toHaveAttribute("href", /scheme=light/);
    setSetting("mode", "light");
    await page.goto("/");
    await expect(metas).toHaveCount(1);
    await expect(metas).toHaveAttribute("content", "#eef6ff");
    setSetting("theme", "dark");
    setSetting("mode", "dark");
  });

  test("text on accent fills follows the accent: black on the light dark-mode accents", async ({ page }) => {
    setSetting("theme", "matcha");
    setSetting("accent", "theme");
    await page.goto("/settings#appearance");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--on-accent").trim())).toBe("#000000");
    await expect(page.locator('[data-mode-option="dark"] span')).toHaveCSS("color", "rgb(0, 0, 0)");
    // Previewed at once: a dark accent gets white text.
    await page.locator('[data-mode-option="light"]').click();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--on-accent").trim())).toBe("#ffffff");
    await page.getByRole("button", { name: "Discard" }).click();
    setSetting("theme", "violet-daybreak");
  });

  test("a theme brings its gradient; an old gradient setting is ignored", async ({ page }) => {
    setSetting("theme", "matcha");
    setSetting("background", "{ gradient: cyberpunk }");
    await page.goto("/");
    await expect(page.locator(".blob").first()).toHaveCSS("background-color", "rgb(61, 122, 75)");
    await shot(page, "73-gradient-matcha", { fullPage: false });
    setSetting("theme", "violet-daybreak");
    setSetting("background", "{}");
  });

  // The dialog stays narrow on a wide screen: its columns must follow its own width, not the viewport's.
  test("card style options fit their boxes in the narrow appearance dialog, English and French", async ({ page }) => {
    for (const [language, account, menu, width] of [
      ["en", "Account: ", "Appearance", 360],
      ["fr", "Compte : ", "Apparence", 360],
      ["en", "Account: ", "Appearance", 1280],
      ["fr", "Compte : ", "Apparence", 1280],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      setSetting("language", language);
      await page.goto("/");
      await page.getByRole("button", { name: new RegExp(`^${account}`) }).click();
      await page.getByRole("menuitem", { name: menu }).click();
      const group = page.getByRole("dialog").locator("fieldset").filter({ has: page.locator("[data-card-style-option]") });
      await group.scrollIntoViewIfNeeded();
      const options = group.locator("[data-card-style-option]");
      await expect(options).toHaveCount(5);
      const legend = await group.locator("legend").boundingBox();
      for (const option of await options.all()) {
        const card = option.locator("div.glass");
        // Nothing spills out of the card, up over the legend or out to the side.
        const spill = await card.evaluate((el) => ({ y: el.scrollHeight - el.clientHeight, x: el.scrollWidth - el.clientWidth }));
        expect(spill).toEqual({ y: 0, x: 0 });
        const box = (await card.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(legend!.y + legend!.height);
        for (const text of await card.locator("span").all()) {
          const t = (await text.boundingBox())!;
          expect(t.y).toBeGreaterThanOrEqual(box.y);
          expect(t.y + t.height).toBeLessThanOrEqual(box.y + box.height);
          expect(t.x).toBeGreaterThanOrEqual(box.x);
          expect(t.x + t.width).toBeLessThanOrEqual(box.x + box.width);
        }
      }
      await shot(page, `77-card-style-dialog-${width}-${language}`, { fullPage: false });
    }
    writeConfig("settings", original);
  });
});

test("closing your appearance without saving puts the page's look back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Appearance" }).click();
  await page.locator('[data-theme-option="cruising"]').click();
  await expect(page.locator('html[data-style="aero"]')).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Your appearance" })).toHaveCount(0);
  await expect(page.locator('html[data-style="liquid"]')).toBeAttached();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
});

test("each user picks their own look, without touching the global one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Appearance" }).click();
  await expect(page.getByRole("heading", { name: "Your appearance" })).toBeVisible();
  // Previews at once.
  await page.locator('[data-theme-option="matcha"]').click();
  await page.locator('[data-mode-option="light"]').click();
  await expect(page.locator('html[data-theme="light"]')).toBeAttached();
  await page.getByRole("button", { name: "Save" }).click();
  // Saving reloads the page, drawn with the new look.
  await expect(page.getByRole("heading", { name: "Your appearance" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator('html[data-theme="light"]')).toBeAttached();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#eef2ea");
  const mine = (await (await page.request.get("/api/profile/prefs")).json()) as { prefs: { theme?: string; mode?: string; accent?: string }; defaults: { theme: string } };
  expect(mine.prefs).toMatchObject({ theme: "matcha", mode: "light", accent: "theme" });
  expect(mine.defaults.theme).not.toBe("matcha");
  // Back to the dashboard's look.
  const reset = await page.request.patch("/api/profile/prefs", { data: { reset: true }, headers: { origin: new URL(page.url()).origin } });
  expect(reset.ok()).toBe(true);
  await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--page").trim())).toBe("#1b0d5a");
});

test("your own look can use another card style", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Account: / }).click();
  await page.getByRole("menuitem", { name: "Appearance" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[data-theme-option="star-river"]').click();
  await expect(page.locator('html[data-style="neon"]')).toBeAttached();
  await dialog.locator('[data-card-style-option="aero"]').click();
  await expect(page.locator('html[data-style="aero"]')).toBeAttached();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Your appearance" })).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator('html[data-style="aero"]')).toBeAttached();
  const mine = (await (await page.request.get("/api/profile/prefs")).json()) as { prefs: { theme?: string; cardStyle?: string }; defaults: { cardStyle: string } };
  expect(mine.prefs).toMatchObject({ theme: "star-river", cardStyle: "aero" });
  expect(mine.defaults.cardStyle).toBe("theme");
  const reset = await page.request.patch("/api/profile/prefs", { data: { reset: true }, headers: { origin: new URL(page.url()).origin } });
  expect(reset.ok()).toBe(true);
  await page.goto("/");
  await expect(page.locator('html[data-style="liquid"]')).toBeAttached();
});

/**
 * A colour token as the page draws it (light-dark() and color-mix() resolved): read through a probe
 * element in <body>, optionally with its own card style.
 */
function token(page: Page, value: string, style?: string) {
  return page.evaluate(
    ([value, style]) => {
      const probe = document.createElement("div");
      if (style) probe.dataset.style = style;
      probe.style.color = value;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    },
    [value, style] as const,
  );
}

// The card styles change the theme's palette, and reduced transparency wins over both.
test.describe.serial("card styles over the palette", () => {
  let original = "";
  test.beforeAll(() => {
    original = readConfig("settings");
  });
  test.afterAll(() => writeConfig("settings", original));

  test("neon cards get an accent-coloured edge", async ({ page }) => {
    setSetting("theme", "violet-daybreak");
    setSetting("cardStyle", "neon");
    await page.goto("/");
    await expect(page.locator('html[data-style="neon"]')).toBeAttached();
    expect(await token(page, "var(--glass-border)")).toBe(await token(page, "color-mix(in oklab, var(--accent) 60%, transparent)"));
  });

  for (const style of ["aero", "liquid"]) {
    test(`${style} cards are tinted, unlike glass`, async ({ page }) => {
      setSetting("theme", "violet-daybreak");
      setSetting("cardStyle", style);
      for (const mode of ["dark", "light"]) {
        setSetting("mode", mode);
        await page.goto("/");
        await expect(page.locator(`html[data-style="${style}"][data-theme="${mode}"]`)).toBeAttached();
        expect(await token(page, "var(--glass)"), mode).not.toBe(await token(page, "var(--glass)", "glass"));
      }
    });
  }

  test("reduced transparency gives every style solid panes", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
    setSetting("theme", "violet-daybreak");
    setSetting("mode", "dark");
    for (const style of ["glass", "liquid", "aero", "neon"]) {
      setSetting("cardStyle", style);
      await page.goto("/");
      await expect(page.locator(`html[data-style="${style}"]`)).toBeAttached();
      expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
      expect(await token(page, "var(--glass)"), style).toBe(await token(page, "var(--dialog)"));
      expect(await token(page, "var(--glass-hover)"), style).toBe(await token(page, "var(--dialog)"));
    }
  });
});
