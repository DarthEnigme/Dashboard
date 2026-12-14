import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { loadConfig } from "@/lib/config/load";
import { glowAmount, glowAttr, paletteCss, resolveTheme, serverAccent, themeLook } from "@/lib/theme";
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
  return {
    title: settings.title,
    description: settings.description,
    // A private dashboard: nothing here belongs in a search engine.
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: settings.title, statusBarStyle: "black-translucent" },
    icons: { icon: `/pwa-icon/192?v=${iconVersion(settings)}`, apple: `/pwa-icon/180?v=${iconVersion(settings)}` },
  };
}

export const viewport: Viewport = { themeColor: "#0b0b14", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The viewer's own look over the global one (signed out: the global one).
  const settings = await personal(loadConfig().settings);
  const locale = await getLocale();
  const look = resolveTheme(settings.theme, settings.mode, settings.customThemes);
  const { style } = themeLook(settings.theme, settings.customThemes);
  // accent: theme comes from the palette stylesheet (so it can change with the device in system mode).
  const themeAccent = settings.accent === "theme";
  return (
    <html
      lang={locale}
      data-theme={look.theme}
      data-palette=""
      data-style={style}
      data-glow={glowAttr(settings.glow)}
      data-build={buildInfo().buildId}
      data-version={buildInfo().version}
      style={{ "--accent": themeAccent ? undefined : serverAccent(settings.accent, settings.theme, settings.customThemes), "--glow": glowAmount(settings.glow) / 100, "--font-choice": fontFamily(settings.font) } as CSSProperties}
    >
      <body>
        {/* The theme's colours in its mode (and its accent); the settings preview rewrites it in place. */}
        <style id="page-palette">{paletteCss(look, themeAccent)}</style>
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
