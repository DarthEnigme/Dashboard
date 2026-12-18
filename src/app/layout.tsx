import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { loadConfig } from "@/lib/config/load";
import { accentOf, accentVars, cardStyleOf, glowAmount, glowAttr, paletteCss, resolveTheme } from "@/lib/theme";
import { buildInfo } from "@/lib/version";
import { fontFamily } from "@/lib/fonts";
import { getLocale } from "@/i18n/server";
import { personal } from "@/lib/userLook";
import { I18nProvider } from "@/i18n/client";
import { BrandingProvider } from "@/components/Branding";
import { iconVersion } from "@/lib/logo";
import { PwaRegister } from "@/components/PwaRegister";
import { PointerLight } from "@/components/PointerLight";
import { PaletteLauncher } from "@/components/palette/PaletteLauncher";
import "./globals.css";
import "./looks.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = loadConfig();
  const v = iconVersion(settings);
  // System mode: the device's light mode gets the icon drawn with the theme's light accent.
  const icon =
    settings.mode === "system"
      ? [
          { url: `/pwa-icon/192?v=${v}`, media: "(prefers-color-scheme: dark)" },
          { url: `/pwa-icon/192?scheme=light&v=${v}`, media: "(prefers-color-scheme: light)" },
        ]
      : `/pwa-icon/192?v=${v}`;
  return {
    title: settings.title,
    description: settings.description,
    // A private dashboard: nothing here belongs in a search engine.
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: settings.title, statusBarStyle: "black-translucent" },
    icons: { icon, apple: `/pwa-icon/180?v=${v}` },
  };
}

/** The browser bar takes the page colour of the viewer's look; in system mode, one for each device mode. */
export async function generateViewport(): Promise<Viewport> {
  const settings = await personal(loadConfig().settings);
  const { palette, lightPalette } = resolveTheme(settings.theme, settings.mode, settings.customThemes);
  const themeColor = lightPalette
    ? [
        { media: "(prefers-color-scheme: dark)", color: palette.colors.page },
        { media: "(prefers-color-scheme: light)", color: lightPalette.colors.page },
      ]
    : palette.colors.page;
  return { themeColor, viewportFit: "cover" };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The viewer's own look over the global one (signed out: the global one).
  const settings = await personal(loadConfig().settings);
  const locale = await getLocale();
  const look = resolveTheme(settings.theme, settings.mode, settings.customThemes);
  // The palette stylesheet brings the theme's accent (it can change with the device in system mode);
  // any other accent setting is set inline, over it.
  const themeAccent = settings.accent === "theme";
  return (
    <html
      lang={locale}
      data-theme={look.theme}
      data-style={cardStyleOf(settings.cardStyle, look)}
      data-glow={glowAttr(settings.glow)}
      data-build={buildInfo().buildId}
      data-version={buildInfo().version}
      style={{ ...(themeAccent ? {} : accentVars(accentOf(settings.accent, look))), "--glow": glowAmount(settings.glow) / 100, "--font-choice": fontFamily(settings.font) } as CSSProperties}
    >
      <body>
        {/* The theme's colours and accent in its mode; the settings preview rewrites it in place. */}
        <style id="page-palette">{paletteCss(look)}</style>
        <I18nProvider locale={locale}>
          <PointerLight />
          <BrandingProvider value={{ logo: settings.errorPages.logo ? settings.logo : undefined, errorHeading: settings.errorPages.errorHeading, errorMessage: settings.errorPages.errorMessage }}>
            {children}
          </BrandingProvider>
          <PaletteLauncher />
          <PwaRegister />
        </I18nProvider>
      </body>
    </html>
  );
}
