import { describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/config/schema";
import { accentOf, builtInThemes, contrastRatio, DEFAULT_THEME, gradientGlows, linearGradientCss, onAccent, resolveTheme, stylePresets } from "@/lib/theme";
import { fontFamily, fontIds, fonts } from "@/lib/fonts";
import { mapColor, resolveMapColors } from "@/lib/travel/colors";
import { nextTrip } from "@/lib/travel/nextTrip";
import type { Trip } from "@/lib/travel/store";
import { parseZones } from "@/info/zones";
import { infoFields } from "@/info/fields";
import { alertChannels, allFields, sections } from "@/components/settings/sections";
import { readFileSync, existsSync } from "node:fs";

const trip = (title: string, start_date: string, end_date: string) => ({ id: 1, title, start_date, end_date, stops: [] }) as unknown as Trip;

describe("travel map colours", () => {
  it("follows the accent unless a colour is set", () => {
    expect(mapColor("accent", "#123456")).toBe("#123456");
    expect(mapColor("", "#123456")).toBe("#123456");
    expect(mapColor(" #ff0000 ", "#123456")).toBe("#ff0000");
    expect(resolveMapColors(undefined, "#abc")).toEqual({ visited: "#abc", lived: "#abc", want: "#f59e0b" });
    expect(resolveMapColors({ lived: "#00ff00" }, "#abc").lived).toBe("#00ff00");
  });

  it("defaults in the settings schema", () => {
    const s = settingsSchema.parse({});
    expect(s.travel).toEqual({ visitedColor: "accent", livedColor: "accent", wantColor: "#f59e0b" });
  });
});

describe("fonts", () => {
  it("defaults to the system font and rejects unknown ones", () => {
    expect(settingsSchema.parse({}).font).toBe("system");
    expect(settingsSchema.safeParse({ font: "comic-sans" }).success).toBe(false);
    expect(fontFamily("system")).toBeUndefined();
    expect(fontFamily("geist")).toBe('"Page Geist"');
  });

  it("has a bundled file and a @font-face for every font", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const id of fontIds) {
      const family = fonts[id].family;
      if (!family) continue;
      expect(css).toContain(`font-family: "${family}"`);
    }
    for (const m of css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)) expect(existsSync(`public/fonts/${m[1]}`)).toBe(true);
  });
});

describe("built-in themes", () => {
  it("each has a readable dark and light palette, a known card style and gradient", () => {
    for (const [id, th] of Object.entries(builtInThemes)) {
      for (const mode of ["dark", "light"] as const) {
        const c = th[mode];
        expect(contrastRatio(c.fg, c.page), `${id} ${mode}`).toBeGreaterThan(7);
        expect(contrastRatio(c.fg, c.surface), `${id} ${mode}`).toBeGreaterThan(7);
        expect(c.accent, `${id} ${mode}`).toMatch(/^#[0-9a-f]{6}$/i);
        // Dark panes are dark and light ones light.
        expect(contrastRatio(c.surface, mode === "dark" ? "#000000" : "#ffffff"), `${id} ${mode} surface`).toBeLessThan(3);
      }
      expect(stylePresets, id).toContain(th.style);
      expect(gradientGlows(th.gradient), id).toHaveLength(3);
      expect(settingsSchema.safeParse({ theme: id }).success, id).toBe(true);
    }
    expect(DEFAULT_THEME).toBe("violet-daybreak");
  });

  it("draws the sky and nature themes with their exact stops, top to bottom", () => {
    const expected: Record<string, string[]> = {
      "violet-daybreak": ["#1B0D5A 0%", "#4E27B2 25%", "#C469CC 50%", "#F19D9C 75%", "#B22F68 100%"],
      "peach-sunrise": ["#C637A0 0%", "#FB81A2 25%", "#FFDAB0 50%", "#F79D67 75%", "#C6382A 100%"],
      "star-river": ["#091131 0%", "#2C2C84 25%", "#ACA0E5 50%", "#3B4895 75%", "#091741 100%"],
      stratosphere: ["#6F96F0 0%", "#628DEC 33%", "#626ACE 67%", "#4854B7 100%"],
      "cloud-line": ["#B7E3FB 0%", "#ABE0FD 33%", "#B7CAFA 67%", "#E4C3EA 100%"],
      cruising: ["#64C5FC 0%", "#59BEFD 33%", "#4B9EF4 67%", "#3A86EB 100%"],
      "bamboo-light": ["#015036 0%", "#539859 25%", "#DDE793 50%", "#78BE50 75%", "#04463F 100%"],
      "lagoon-morning": ["#256BCE 0%", "#6CCCED 25%", "#CBFAF0 50%", "#39CDC2 75%", "#004C8D 100%"],
    };
    for (const [id, stops] of Object.entries(expected)) {
      const look = resolveTheme(id);
      expect(look.gradient.stops, id).toBeDefined();
      expect(linearGradientCss(look.gradient.stops!), id).toBe(`linear-gradient(180deg, ${stops.join(", ")})`);
      // The auto accent comes from the gradient: the colour after its first stop.
      expect(accentOf("auto", look)).toBe(stops[1].split(" ")[0]);
    }
  });

  it("keeps text readable on cards over every stop of a true gradient, in both modes", () => {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const hex = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
    const mix = (a: string, b: string, t: number) => hex(rgb(a).map((x, i) => x * t + rgb(b)[i] * (1 - t)));
    for (const [id, th] of Object.entries(builtInThemes)) {
      const stops = th.gradient.stops;
      if (!stops) continue;
      for (const mode of ["dark", "light"] as const) {
        const c = th[mode];
        for (const [stop] of stops) {
          // What a card looks like over this part of the gradient.
          const card = mix(c.surface, stop.toLowerCase(), c.surfaceOpacity ?? 0.55);
          const at = `${id} ${mode} over ${stop}`;
          expect(contrastRatio(c.fg, card), `${at}: text`).toBeGreaterThan(7);
          expect(contrastRatio(mix(c.fg, card, 0.64), card), `${at}: muted text`).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(c.accent!, card), `${at}: accent`).toBeGreaterThanOrEqual(3);
        }
        // Buttons and pills fill with the accent under --on-accent: small text stays readable.
        expect(contrastRatio(onAccent(c.accent!), c.accent!), `${id} ${mode}: text on accent`).toBeGreaterThanOrEqual(4.5);
        // Liquid pills are 92% accent over the card.
        if (th.style === "liquid") expect(contrastRatio(onAccent(c.accent!), mix(c.accent!, c.surface, 0.92)), `${id} ${mode}: text on liquid pill`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("picks white or black text for any accent, whichever reads better", () => {
    expect(onAccent("#1c63c4")).toBe("#ffffff");
    expect(onAccent("#7cc48a")).toBe("#000000");
    // The wallpaper accent is an hsl() colour.
    expect(onAccent("hsl(60 75% 62%)")).toBe("#000000");
    expect(onAccent("hsl(240 75% 62%)")).toBe("#ffffff");
    // Every hue and lightness passes 4.5:1 with one of the two.
    for (let h = 0; h < 360; h += 15) for (let l = 0; l <= 100; l += 5) {
      const color = `hsl(${h} 80% ${l}%)`;
      expect(contrastRatio(onAccent(color), color), color).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps text straight on the background readable: exact gradient in its own mode, softened in the other", () => {
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const hex = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
    const mix = (a: string, b: string, t: number) => hex(rgb(a).map((x, i) => x * t + rgb(b)[i] * (1 - t)));
    for (const [id, th] of Object.entries(builtInThemes)) {
      const stops = th.gradient.stops;
      if (!stops) continue;
      const { wash } = resolveTheme(id);
      // Exactly one mode shows the gradient as designed.
      expect([wash.dark, wash.light].filter((w) => w === 0), id).toHaveLength(1);
      for (const mode of ["dark", "light"] as const) {
        if (!wash[mode]) continue;
        const c = th[mode];
        for (const [stop] of stops)
          expect(contrastRatio(c.fg, mix(c.page, stop.toLowerCase(), wash[mode])), `${id} ${mode} text over ${stop}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("alert channels in settings", () => {
  it("shows every alert key once, and search still finds them", () => {
    const monitoring = sections.find((s) => s.id === "monitoring")!;
    const channelKeys = alertChannels.flatMap((c) => c.fields.map((f) => f.key));
    expect(new Set(channelKeys).size).toBe(channelKeys.length);
    expect(monitoring.fields.some((f) => channelKeys.includes(f.key))).toBe(false);
    expect(monitoring.extraKeys).toEqual(channelKeys);
    const all = allFields(monitoring).map((f) => f.key);
    for (const k of ["alerts.discord", "alerts.gotifyToken", "alerts.email.host", "alerts.messages.down", "alerts.threshold"]) expect(all).toContain(k);
  });
});

describe("info widgets", () => {
  it("has editor entries for the new widgets", () => {
    for (const type of ["clock", "trip", "status", "finance"]) expect(infoFields[type]).toBeDefined();
  });

  it("reads time zones with or without a label, dropping unknown ones", () => {
    expect(parseZones("Tokyo=Asia/Tokyo, America/New_York, Nowhere/Land")).toEqual([
      { label: "Tokyo", zone: "Asia/Tokyo" },
      { label: "New York", zone: "America/New_York" },
    ]);
    expect(parseZones(["UTC"])).toEqual([{ label: "UTC", zone: "UTC" }]);
    expect(parseZones(undefined)).toEqual([]);
  });

  it("picks the trip under way, else the next one", () => {
    const trips = [trip("Past", "2026-01-01", "2026-01-05"), trip("Tokyo", "2026-11-03", "2026-11-12"), trip("Rome", "2026-12-20", "2026-12-24")];
    expect(nextTrip(trips, "2026-10-11")).toMatchObject({ ongoing: false, inDays: 23, trip: { title: "Tokyo" } });
    expect(nextTrip(trips, "2026-11-06")).toMatchObject({ ongoing: true, day: 4, length: 10, trip: { title: "Tokyo" } });
    expect(nextTrip(trips, "2027-01-01")).toBeNull();
  });
});
