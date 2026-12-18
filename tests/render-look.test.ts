import { describe, expect, it } from "vitest";
import { accentImage, applyLook, LOOK_ATTRS, LOOK_VARS, lookOf, renderLook, showLook, snapshotLook, wallpaperAccents, type LookRoot, type PageLook } from "@/lib/look";
import { settingsSchema } from "@/lib/config/schema";
import { fontFamily } from "@/lib/fonts";
import { accentOf, accentVars, builtInThemes, cardStyleOf, glowAmount, glowAttr, gradientGlows, paletteCss, resolveTheme, type CustomTheme } from "@/lib/theme";

/** A stand-in for <html> (no DOM in the unit tests): attributes and inline custom properties. */
function fakeRoot(attrs: Record<string, string> = {}, vars: Record<string, string> = {}) {
  const a = new Map(Object.entries(attrs));
  const v = new Map(Object.entries(vars));
  const root: LookRoot = {
    getAttribute: (n) => a.get(n) ?? null,
    setAttribute: (n, x) => void a.set(n, x),
    removeAttribute: (n) => void a.delete(n),
    style: {
      getPropertyValue: (n) => v.get(n) ?? "",
      setProperty: (n, x) => void v.set(n, x),
      removeProperty: (n) => {
        const old = v.get(n) ?? "";
        v.delete(n);
        return old;
      },
    },
  };
  return { root, attrs: () => Object.fromEntries(a), vars: () => Object.fromEntries(v) };
}

const custom: CustomTheme[] = [
  { id: "mint", label: "Mint", base: "light", style: "aero", light: { page: "#f0fff4", surface: "#ffffff", fg: "#0b3d2e", accent: "#0f9d58" } } as CustomTheme,
];
const look = (over: Partial<PageLook> = {}): PageLook => ({ theme: "cruising", mode: "dark", custom, accent: "theme", cardStyle: "theme", glow: 50, font: undefined, ...over });

/** What app/layout.tsx rendered before renderLook (0.9.4), for comparison. */
function layoutBefore(l: PageLook) {
  const r = resolveTheme(l.theme, l.mode, l.custom);
  return {
    attrs: { "data-theme": r.theme, "data-style": cardStyleOf(l.cardStyle, r), "data-glow": glowAttr(l.glow) },
    style: Object.fromEntries(
      Object.entries({ ...(l.accent === "theme" ? {} : accentVars(accentOf(l.accent, r))), "--glow": glowAmount(l.glow) / 100, "--font-choice": l.font })
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => [k, String(x)]),
    ),
    css: paletteCss(r),
  };
}

describe("renderLook", () => {
  it("draws the theme in its mode, the card style, the glow and the font", () => {
    const r = renderLook(look({ theme: "star-river", mode: "light", cardStyle: "glass", glow: 80, font: '"Inter"' }));
    expect(r.attrs).toEqual({ "data-theme": "light", "data-style": "glass", "data-glow": "strong" });
    expect(r.style).toEqual({ "--glow": "0.8", "--font-choice": '"Inter"' });
    expect(r.css).toBe(paletteCss(resolveTheme("star-river", "light")));
  });

  it("leaves the theme's accent to the palette stylesheet, and sets any other inline", () => {
    expect(renderLook(look({ mode: "system" })).style).toEqual({ "--glow": "0.5" });
    expect(renderLook(look({ accent: "#ffcc00" })).style).toMatchObject({ "--accent": "#ffcc00", "--on-accent": "#000000" });
    expect(renderLook(look({ accent: "auto" })).style["--accent"]).toBe(gradientGlows(builtInThemes.cruising.gradient)[0]);
  });

  it("reads a custom theme with its own style, and an unknown one as the default", () => {
    expect(renderLook(look({ theme: "custom:mint", mode: "dark" })).attrs).toEqual({ "data-theme": "light", "data-style": "aero", "data-glow": "subtle" });
    expect(renderLook(look({ theme: "nope", glow: "none" })).attrs).toEqual({ "data-theme": "dark", "data-style": "liquid", "data-glow": "none" });
  });

  it("renders what layout.tsx rendered before, for every theme, mode and accent", () => {
    for (const theme of [...Object.keys(builtInThemes), "custom:mint"])
      for (const mode of ["dark", "light", "system"] as const)
        for (const accent of ["theme", "auto", "#336699"])
          for (const [cardStyle, glow, font] of [["theme", "subtle", undefined], ["neon", 0, '"Inter"'], ["aero", 100, undefined]] as const) {
            const l = look({ theme, mode, accent, cardStyle, glow, font, wallpaper: "/bg.jpg" });
            expect(renderLook(l), `${theme} ${mode} ${accent} ${cardStyle}`).toEqual(layoutBefore(l));
          }
  });

  it("takes a settings look as the server reads it (lookOf)", () => {
    const s = settingsSchema.parse({ theme: "matcha", mode: "light", accent: "#ff0000", font: "inter", glow: 20 });
    const r = renderLook(lookOf(s));
    expect(r.attrs).toEqual({ "data-theme": "light", "data-style": "glass", "data-glow": "subtle" });
    expect(r.style).toEqual({ "--accent": "#ff0000", "--on-accent": "#000000", "--glow": "0.2", ...(fontFamily("inter") ? { "--font-choice": fontFamily("inter") } : {}) });
  });

  it("only writes the attributes and variables it names", () => {
    for (const l of [look(), look({ accent: "auto", font: '"Inter"' })]) {
      const r = renderLook(l);
      expect(Object.keys(r.attrs).sort()).toEqual([...LOOK_ATTRS].sort());
      for (const k of Object.keys(r.style)) expect(LOOK_VARS).toContain(k);
    }
  });
});

describe("applyLook: the live preview", () => {
  it("gives the page exactly what renderLook returned", () => {
    const dom = fakeRoot({ lang: "en", "data-build": "b1" }, { "--pointer-x": "4px" });
    const sheet = { textContent: "old" as string | null };
    const r = renderLook(look({ theme: "matcha", mode: "system", accent: "#123456", cardStyle: "neon", glow: 100, font: '"Inter"' }));
    applyLook(dom.root, sheet, r);
    expect(dom.attrs()).toEqual({ lang: "en", "data-build": "b1", ...r.attrs });
    expect(dom.vars()).toEqual({ "--pointer-x": "4px", ...r.style });
    expect(sheet.textContent).toBe(r.css);
  });

  it("removes what a previous look set and this one doesn't", () => {
    const dom = fakeRoot();
    applyLook(dom.root, null, renderLook(look({ accent: "#123456", font: '"Inter"' })));
    const r = renderLook(look({ accent: "theme", font: undefined }));
    applyLook(dom.root, null, r);
    expect(dom.vars()).toEqual(r.style);
    expect(dom.vars()["--accent"]).toBeUndefined();
  });

  // The drift this fixed: the preview left accent "auto" over a wallpaper alone, so the accent of the
  // look shown before stayed; the server renders the gradient's (AutoAccent then refines it).
  it("sets the server's accent for auto over a wallpaper", () => {
    const dom = fakeRoot({}, { "--accent": "#123456", "--on-accent": "#ffffff" });
    const l = look({ accent: "auto", wallpaper: "/bg.jpg" });
    applyLook(dom.root, null, renderLook(l));
    expect(dom.vars()).toMatchObject(layoutBefore(l).style);
  });

  it("puts the page's own look back from a snapshot", () => {
    const dom = fakeRoot({ "data-theme": "dark", "data-style": "liquid" }, { "--glow": "0.5", "--accent": "hsl(200 75% 62%)" });
    const sheet = { textContent: "page" as string | null };
    const saved = snapshotLook(dom.root, sheet);
    const [attrs, vars] = [dom.attrs(), dom.vars()];
    applyLook(dom.root, sheet, renderLook(look({ theme: "matcha", mode: "light", accent: "theme", font: '"Inter"' })));
    applyLook(dom.root, sheet, saved);
    expect(dom.attrs()).toEqual(attrs);
    expect(dom.vars()).toEqual(vars);
    expect(sheet.textContent).toBe("page");
  });
});

describe("showLook: the preview with a wallpaper's accent", () => {
  const WALL = "#c0392b";
  const gradientAccent = renderLook(look({ accent: "auto" })).style["--accent"];
  /** <html> that also logs every value written to --accent. */
  function loggedRoot() {
    const dom = fakeRoot();
    const accents: string[] = [];
    const setProperty = dom.root.style.setProperty;
    dom.root.style.setProperty = (n, x) => {
      if (n === "--accent") accents.push(x);
      setProperty(n, x);
    };
    return { ...dom, accents };
  }
  /** A decode that answers when told to, and counts the images it decoded. */
  function deferredDecode() {
    const waiting = new Map<string, (c: string | null) => void>();
    const decoded: string[] = [];
    const decode = (image: string) =>
      new Promise<string | null>((resolve) => {
        decoded.push(image);
        waiting.set(image, resolve);
      });
    return { decode, decoded, answer: (image: string, c: string | null) => waiting.get(image)?.(c) };
  }
  const flush = () => new Promise((r) => setTimeout(r));
  const preview = (dom: ReturnType<typeof loggedRoot>, l: PageLook, accents: ReturnType<typeof wallpaperAccents>) =>
    showLook(dom.root, null, renderLook(l), accentImage(l), accents);

  it("with the accent known, writes the wallpaper's accent once per change, never the gradient's", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const known = accents.get("/bg.jpg");
    d.answer("/bg.jpg", WALL);
    await known;
    const dom = loggedRoot();
    for (const glow of [10, 40, 90]) preview(dom, look({ accent: "auto", wallpaper: "/bg.jpg", glow }), accents);
    await flush();
    expect(dom.accents).toEqual([WALL, WALL, WALL]);
    expect(dom.vars()["--glow"]).toBe("0.9");
    expect(d.decoded).toEqual(["/bg.jpg"]);
  });

  it("works a new wallpaper out once, showing the gradient's accent until then", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const dom = loggedRoot();
    // A change while it is being worked out cancels the first preview; the second one gets the answer.
    preview(dom, look({ accent: "auto", wallpaper: "/new.jpg", glow: 10 }), accents)();
    preview(dom, look({ accent: "auto", wallpaper: "/new.jpg", glow: 20 }), accents);
    d.answer("/new.jpg", WALL);
    await flush();
    expect(dom.accents).toEqual([gradientAccent, gradientAccent, WALL]);
    expect(d.decoded).toEqual(["/new.jpg"]);
    expect(accents.known("/new.jpg")).toBe(WALL);
  });

  it("ignores an answer that came too late", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const dom = loggedRoot();
    // Picked another wallpaper while the first was being worked out.
    const cancel = preview(dom, look({ accent: "auto", wallpaper: "/a.jpg" }), accents);
    cancel();
    preview(dom, look({ accent: "auto", wallpaper: "/b.jpg" }), accents);
    d.answer("/b.jpg", "#2980b9");
    d.answer("/a.jpg", WALL);
    await flush();
    expect(dom.vars()["--accent"]).toBe("#2980b9");
    // Closed (unmounted) before the answer came.
    const dom2 = loggedRoot();
    preview(dom2, look({ accent: "auto", wallpaper: "/c.jpg" }), accents)();
    d.answer("/c.jpg", WALL);
    await flush();
    expect(dom2.accents).toEqual([gradientAccent]);
  });

  it("keeps the gradient's accent for a wallpaper that gives none, and leaves other accents alone", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const dom = loggedRoot();
    preview(dom, look({ accent: "auto", wallpaper: "/grey.jpg" }), accents);
    d.answer("/grey.jpg", null);
    await flush();
    preview(dom, look({ accent: "auto", wallpaper: "/grey.jpg", glow: 0 }), accents);
    preview(dom, look({ accent: "#123456", wallpaper: "/grey.jpg" }), accents);
    expect(dom.accents).toEqual([gradientAccent, gradientAccent, "#123456"]);
    expect(d.decoded).toEqual(["/grey.jpg"]);
  });

  it("keeps the accent the page shows while a new wallpaper's is worked out: no flash of the gradient's", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const dom = loggedRoot();
    preview(dom, look({ accent: "#123456" }), accents);
    preview(dom, look({ accent: "auto", wallpaper: "/new.jpg" }), accents);
    expect(dom.vars()["--accent"]).toBe("#123456");
    d.answer("/new.jpg", WALL);
    await flush();
    preview(dom, look({ accent: "auto", wallpaper: "/grey.jpg" }), accents);
    d.answer("/grey.jpg", null);
    await flush();
    // Each write in order (a look change rewrites the accent it keeps): the wallpaper's once known,
    // the look's own for one that gives none, and never the gradient's while waiting.
    expect(dom.accents).toEqual(["#123456", "#123456", WALL, WALL, gradientAccent]);
  });

  it("puts a kept look back with the wallpaper's accent, even if it was still being worked out when kept", async () => {
    const d = deferredDecode();
    const accents = wallpaperAccents(d.decode);
    const l = look({ accent: "auto", wallpaper: "/saved.jpg" });
    const dom = loggedRoot();
    preview(dom, l, accents);
    // keep(): the snapshot is taken before the answer, then closing cancels the preview.
    const kept = snapshotLook(dom.root, null);
    expect(kept.style["--accent"]).toBe(gradientAccent);
    d.answer("/saved.jpg", WALL);
    await flush();
    showLook(dom.root, null, kept, accentImage(l), accents);
    expect(dom.vars()["--accent"]).toBe(WALL);

    // Put back while still being worked out: the accent lands when it is known.
    const d2 = deferredDecode();
    const accents2 = wallpaperAccents(d2.decode);
    const dom2 = loggedRoot();
    const cancel = preview(dom2, l, accents2);
    const kept2 = snapshotLook(dom2.root, null);
    cancel();
    showLook(dom2.root, null, kept2, accentImage(l), accents2);
    d2.answer("/saved.jpg", WALL);
    await flush();
    expect(dom2.vars()["--accent"]).toBe(WALL);
    expect(d2.decoded).toEqual(["/saved.jpg"]);
  });
});
