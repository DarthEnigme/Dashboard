import type { IntegrationInfo } from "@/integrations/types";

// What the service form fills in by itself. Pure; client-safe.

export type RawService = {
  name: string;
  href?: string;
  icon?: string;
  description?: string;
  ping?: boolean | string | { type: string; [k: string]: unknown };
  widget?: { type: string; [k: string]: unknown };
  [k: string]: unknown;
};

/** A name for a service from an integration's label: its first product, without notes ("Sonarr / Radarr" → "Sonarr"). */
export const nameFrom = (label: string) => label.split(" / ")[0].replace(/\s*\(.*\)\s*$/, "").trim();

/**
 * The service with integration `type` chosen ("" for none). Re-picking the saved type brings its
 * settings back. What is known fills what is empty: the link becomes the integration's URL, and
 * the integration gives the icon and a name. `t` translates the label for that name.
 */
export function withIntegration(s: RawService, type: string, info: IntegrationInfo | undefined, saved: RawService["widget"], t: (s: string) => string): RawService {
  if (!type) return { ...s, widget: undefined };
  const widget = saved?.type === type ? saved : { type };
  const takesUrl = info?.fields.some((f) => f.key === "url");
  return {
    ...s,
    name: s.name?.trim() || (info ? nameFrom(t(info.label)) : s.name),
    icon: s.icon || info?.icon,
    widget: takesUrl && !widget.url && s.href ? { ...widget, url: s.href } : widget,
  };
}
