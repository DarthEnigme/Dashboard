import { expect, test, type Page } from "@playwright/test";
import { readConfig, shot, writeConfig } from "./helpers";

// Finding, picking and testing an integration in the editor, and adding one from the palette.

async function newService(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Edit dashboard" }).click();
  await page.getByRole("button", { name: "Add service" }).first().click();
  const dialog = page.getByRole("dialog", { name: /New service in/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe.serial("integration picker", () => {
  let services = "";
  test.beforeAll(() => {
    services = readConfig("services");
  });
  test.afterAll(() => writeConfig("services", services));

  test("searches by alias and picks with the keyboard, then fills what it knows", async ({ page }) => {
    const dialog = await newService(page);
    const picker = dialog.getByRole("combobox", { name: "Integration" });
    await picker.fill("emby");
    await expect(picker).toHaveAttribute("aria-expanded", "true");
    const list = dialog.getByRole("listbox", { name: "Integrations" });
    await expect(list.getByRole("option").first()).toContainText("Jellyfin / Emby");
    await expect(dialog.getByRole("status").filter({ hasText: /integrations?$/ })).toHaveText(/^\d+ integrations?$/);
    await shot(page, "80-integration-search", { fullPage: false });
    await picker.press("Enter");
    await expect(list).toBeHidden();
    await expect(picker).toHaveValue("Jellyfin / Emby");
    // The name and icon come from the integration; Escape on a closed list still closes the dialog.
    await expect(dialog.getByLabel("Name")).toHaveValue("Jellyfin");
    await expect(dialog.getByLabel("Icon")).toHaveValue("jellyfin");
    await expect(dialog.getByRole("link", { name: /API docs/ })).toHaveAttribute("href", "https://api.jellyfin.org/");

    // Arrows move through the list, Escape closes only the list.
    await picker.fill("downloads");
    await picker.press("ArrowDown");
    await expect(list.getByRole("option", { selected: true })).toBeVisible();
    await picker.press("Escape");
    await expect(list).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(picker).toHaveValue("Jellyfin / Emby");
  });

  test("suggests integrations from the link, recently used ones and every category", async ({ page }) => {
    const dialog = await newService(page);
    await dialog.getByLabel("Name").fill("Media server");
    await dialog.getByLabel("Link").fill("http://nas:8096");
    const picker = dialog.getByRole("combobox", { name: "Integration" });
    // Picked once, so it is recently used.
    await picker.fill("pi-hole");
    await picker.press("Enter");
    await picker.click();
    const suggested = dialog.getByRole("group", { name: "Suggested" });
    await expect(suggested.getByRole("option").first()).toContainText("Jellyfin / Emby");
    await expect(suggested.getByRole("option").first()).toContainText("Port 8096 in the link");
    await expect(dialog.getByRole("group", { name: "Recently used" })).toContainText("Pi-hole");
    await expect(dialog.getByRole("group", { name: "Downloads" })).toContainText("qBittorrent");
    await shot(page, "81-integration-suggested", { fullPage: false });
    // The first option is the best suggestion; picking it copies the link into its URL.
    await picker.press("Enter");
    await expect(dialog.getByLabel("URL")).toHaveValue("http://nas:8096");
  });

  test("fits a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    const dialog = await newService(page);
    const picker = dialog.getByRole("combobox", { name: "Integration" });
    await picker.fill("media");
    const list = dialog.getByRole("listbox", { name: "Integrations" });
    await expect(list).toBeInViewport();
    const box = (await list.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    await shot(page, "84-integration-picker-phone", { fullPage: false });
  });

  test("tests the connection with the unsaved settings: success, then a wrong key", async ({ page }) => {
    const dialog = await newService(page);
    await dialog.getByLabel("Link").fill("http://localhost:4010/sonarr");
    const picker = dialog.getByRole("combobox", { name: "Integration" });
    await picker.fill("sonarr");
    await picker.press("Enter");
    await expect(dialog.getByLabel("URL")).toHaveValue("http://localhost:4010/sonarr");
    await dialog.getByLabel("API key").fill("sonarr-key");
    await dialog.getByRole("button", { name: "Test connection" }).click();
    await expect(dialog.getByText("Connected. The tile will show:")).toBeVisible();
    await expect(dialog.getByText("Queue", { exact: true })).toBeVisible();
    await shot(page, "82-integration-test-ok", { fullPage: false });

    await dialog.getByLabel("API key").fill("wrong");
    await dialog.getByRole("button", { name: "Test connection" }).click();
    await expect(dialog.getByText("Wrong key or password")).toBeVisible();
    await shot(page, "83-integration-test-wrong-key", { fullPage: false });

    // Saving checks the schema too: a bad URL is marked on its field.
    await dialog.getByLabel("API key").fill("sonarr-key");
    await dialog.getByLabel("URL").fill("not a url");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("Not a full URL (e.g. http://host:8080)")).toBeVisible();
    await expect(dialog.getByLabel("URL")).toHaveAttribute("aria-invalid", "true");
  });

  test("tests a saved service with its masked secret, resolved on the server", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Edit dashboard" }).click();
    await page.getByRole("button", { name: "Edit service" }).nth(1).click(); // Portainer
    const dialog = page.getByRole("dialog", { name: "Edit service" });
    await expect(dialog.getByRole("combobox", { name: "Integration" })).toHaveValue("Portainer");
    await dialog.getByRole("button", { name: "Test connection" }).click();
    await expect(dialog.getByText("Connected. The tile will show:")).toBeVisible();
    await expect(dialog.getByText("Running", { exact: true })).toBeVisible();
  });

  test("the palette's \"add sonarr\" opens the new-service dialog with it chosen", async ({ page }) => {
    await page.goto("/");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      if (!(await palette.isVisible())) await page.keyboard.press("Control+k");
      await expect(palette).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await palette.getByRole("combobox", { name: "Command" }).fill("add sonarr");
    await expect(palette.getByRole("option").first()).toContainText("Add Sonarr / Radarr");
    await palette.getByRole("combobox", { name: "Command" }).press("Enter");
    const dialog = page.getByRole("dialog", { name: /New service in/ });
    await expect(dialog.getByRole("combobox", { name: "Integration" })).toHaveValue("Sonarr / Radarr / Lidarr / Readarr / Prowlarr");
    await expect(dialog.getByLabel("Name")).toHaveValue("Sonarr");
  });

  test("services are found by their integration's name in the palette", async ({ page }) => {
    await page.goto("/");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(async () => {
      if (!(await palette.isVisible())) await page.keyboard.press("Control+k");
      await expect(palette).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    // PVE is Proxmox VE's alias: it appears nowhere in the service itself.
    await palette.getByRole("combobox", { name: "Command" }).fill("pve");
    await expect(palette.getByRole("option").filter({ hasText: "Proxmox" }).first()).toBeVisible();
  });
});

test.describe("integrations catalog in settings", () => {
  test("lists every integration by category, searches and filters", async ({ page }) => {
    await page.goto("/settings#integrations");
    const section = page.getByRole("region", { name: "Integrations" });
    await expect(section.getByRole("heading", { name: "Integrations", level: 2 })).toBeVisible();
    const status = section.getByRole("status");
    await expect(status).toHaveText(/^(\d+) of \1 integrations$/);
    await expect(section.getByRole("heading", { name: "Infrastructure", level: 3 })).toBeVisible();

    // A card: what the tile shows, stability, how many services use it, its images, docs and the add link.
    const portainer = section.locator('[data-integration="portainer"]');
    await expect(portainer).toContainText("Used by 1 service");
    await expect(portainer).toContainText("portainer/portainer");
    await expect(portainer.getByRole("link", { name: "Add a Portainer service" })).toHaveAttribute("href", "/#add=portainer");
    await expect(portainer.getByRole("link", { name: /Portainer docs/ })).toHaveAttribute("target", "_blank");
    await shot(page, "85-settings-integrations", { fullPage: false });

    // Search goes through the catalog's search (aliases too).
    const search = section.getByRole("searchbox", { name: "Search integrations" });
    await search.fill("emby");
    await expect(section.locator("[data-integration]").first()).toHaveAttribute("data-integration", "jellyfin");
    await expect(status).toHaveText(/^\d+ of \d+ integrations$/);
    await search.press("Escape");
    await expect(search).toHaveValue("");

    // Filters are toggle buttons; they combine.
    const filters = section.getByRole("group", { name: "Filters" });
    const inUse = filters.getByRole("button", { name: /^In use/ });
    await inUse.click();
    await expect(inUse).toHaveAttribute("aria-pressed", "true");
    await expect(section.locator('[data-integration="portainer"]')).toBeVisible();
    await expect(section.locator('[data-integration="gitea"]')).toHaveCount(0);
    await expect(section.locator('[data-in-use="0"]')).toHaveCount(0);
    const actions = filters.getByRole("button", { name: /^Has actions/ });
    await actions.press("Enter");
    await expect(actions).toHaveAttribute("aria-pressed", "true");
    await expect(section.locator('[data-integration="proxmox"]')).toBeVisible();
    await expect(section.locator('[data-integration="uptimekuma"]')).toHaveCount(0);
    await filters.getByRole("button", { name: /^Stable/ }).click();
    await search.fill("zzz-nothing");
    await expect(section.getByText("No integration matches “zzz-nothing”")).toBeVisible();
    await expect(status).toHaveText(/^0 of \d+ integrations$/);
    await filters.getByRole("button", { name: "Show all" }).click();
    await expect(search).toHaveValue("");
    await expect(inUse).toHaveAttribute("aria-pressed", "false");
    await expect(status).toHaveText(/^(\d+) of \1 integrations$/);
  });

  test("reads well in light mode and on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/settings#appearance");
    await page.locator('[data-mode-option="light"]').click();
    await page.getByRole("combobox", { name: "Section" }).selectOption("integrations");
    const section = page.getByRole("region", { name: "Integrations" });
    await expect(section.locator('[data-integration="docker"]')).toBeVisible();
    const box = (await section.locator('[data-integration="docker"]').boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    await shot(page, "86-settings-integrations-light-phone", { fullPage: false });
    await page.getByRole("button", { name: "Discard" }).click();
  });

  test("Add service opens the editor's new-service dialog with the integration chosen", async ({ page }) => {
    await page.goto("/settings#integrations");
    await page.locator('[data-integration="arr"]').getByRole("link", { name: /^Add a Sonarr/ }).click();
    const dialog = page.getByRole("dialog", { name: /New service in/ });
    await expect(dialog.getByRole("combobox", { name: "Integration" })).toHaveValue("Sonarr / Radarr / Lidarr / Readarr / Prowlarr");
  });
});
