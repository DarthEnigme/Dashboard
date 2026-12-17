import type { CSSProperties } from "react";
import type { ClientSettings } from "@/lib/config/sanitize";
import { linearGradientCss, resolveTheme } from "@/lib/theme";
import { AutoAccent } from "./AutoAccent";

const blobLayout: CSSProperties[] = [
  { top: "-15%", left: "-10%", width: "55vw", height: "55vw" },
  { bottom: "-20%", right: "-10%", width: "50vw", height: "50vw", animationDelay: "-9s" },
  { top: "30%", left: "35%", width: "35vw", height: "35vw", animationDelay: "-17s" },
];

export function Background({ settings }: { settings: ClientSettings }) {
  const { image, blur, brightness } = settings.background;
  // The theme brings the gradient (a custom theme may have its own).
  const { gradient: preset, wash } = resolveTheme(settings.theme, settings.mode, settings.customThemes);

  return (
    <div aria-hidden className="fixed inset-0 -z-10 overflow-hidden">
      {image && settings.accent === "auto" && <AutoAccent image={image} />}
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          style={{ filter: `blur(${blur}px) brightness(${brightness})`, transform: blur ? "scale(1.06)" : undefined }}
        />
      ) : preset.stops ? (
        // A true gradient with the theme's exact stops (no glows, no scrim), softened by the page colour
        // in the mode it wasn't designed for (the CSS picks the amount by data-theme and the device).
        <>
          <div className="bg-linear absolute inset-0" style={{ background: linearGradientCss(preset) }} />
          {(wash.dark > 0 || wash.light > 0) && <div className="bg-wash absolute inset-0" style={{ "--wash-dark": wash.dark, "--wash-light": wash.light } as CSSProperties} />}
        </>
      ) : (
        <div className="bg-preset absolute inset-0" style={{ "--preset-base": preset.base } as CSSProperties}>
          {preset.blobs.map((color, i) => (
            <div key={i} className="blob" style={{ ...blobLayout[i], background: color }} />
          ))}
        </div>
      )}
      {(image || !preset.stops) && <div className="absolute inset-0" style={{ background: "var(--scrim)" }} />}
      {/* subtle grain keeps large gradients from banding */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
