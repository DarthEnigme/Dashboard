"use client";

import { ChevronRight, Container, Lightbulb } from "lucide-react";
import { dockerLabels, suggest } from "@/integrations/catalog";
import { useT } from "@/i18n/client";
import { Icon } from "../Icon";
import { CopyButton } from "../settings/CopyButton";
import { useIntegrations } from "./useIntegrations";

/** A service found through Docker labels, as the editor gets it (read-only). */
export type Discovered = {
  group: string;
  name: string;
  icon?: string;
  /** The container a default docker widget watches. */
  container?: string;
  image?: string;
  /** No dashboard.widget.type label: the tile is the default docker widget. */
  defaultWidget?: boolean;
};

/**
 * The services Docker discovery found. For containers left on the default docker widget, an
 * integration that fits their image is proposed with the labels to add; nothing is applied.
 */
export function DiscoveredPanel({ discovered }: { discovered: Discovered[] }) {
  const t = useT();
  const integrations = useIntegrations();
  const proposals = integrations
    ? discovered.flatMap((d) => {
        if (!d.defaultWidget || !d.image) return [];
        // Only an image match: the container's name alone is too weak a hint to propose labels.
        const best = suggest(d, integrations.list, { images: [d.image] }).find((s) => s.reason.kind === "image");
        const info = best && best.type !== "docker" ? integrations.get(best.type) : undefined;
        return info ? [{ d, info }] : [];
      })
    : [];

  return (
    <div className="glass mt-6 rounded-2xl p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <Container className="h-4 w-4" /> {t("From Docker labels")}
      </h3>
      <p className="mb-3 text-xs text-muted">{t("Read-only here: change these with page.* labels on the containers.")}</p>
      <div className="flex flex-wrap gap-2">
        {discovered.map((d) => (
          <span key={`${d.group}|${d.name}`} className="flex items-center gap-2 rounded-xl bg-chip px-2.5 py-1.5 text-sm">
            <Icon icon={d.icon} name={d.name} size={18} />
            {d.name}
            <span className="text-xs text-muted">{d.group}</span>
          </span>
        ))}
      </div>
      {proposals.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {proposals.map(({ d, info }) => {
            const labels = dockerLabels(info).join("\n");
            return (
              <li key={`${d.group}|${d.name}`}>
                <details className="group/d rounded-xl border border-line px-3 py-2">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted transition-transform group-open/d:rotate-90" aria-hidden />
                    <Lightbulb className="h-4 w-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0">
                      {t("{name} looks like {integration}: add labels to show its tile", { name: d.name, integration: t(info.label) })}
                    </span>
                  </summary>
                  <p className="mt-2 text-xs text-muted">{t("From its image {image}. Add these to the container, fill in the values, and recreate it:", { image: d.image! })}</p>
                  <div className="group relative mt-2">
                    <pre className="overflow-x-auto rounded-lg bg-chip p-3 pr-10 text-xs">{labels}</pre>
                    <CopyButton text={labels} />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
