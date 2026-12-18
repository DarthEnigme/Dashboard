import { z } from "zod";
import type { WidgetField } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";
import { connect } from "./client";
import { httpSettings, urlField, selfSigned, keyField } from "./common";

const schema = httpSettings.extend({
  key: z.string().min(1),
  env: z.coerce.number().int().default(1),
});

export function parsePortainer(containers: { State: string }[]): WidgetField[] {
  const running = containers.filter((c) => c.State === "running").length;
  const stopped = containers.filter((c) => c.State === "exited" || c.State === "dead").length;
  return [
    { label: "Running", value: running, status: "ok" },
    { label: "Stopped", value: stopped, status: stopped ? "warn" : "ok" },
    { label: "Total", value: containers.length },
  ];
}

export const portainer = defineIntegration<typeof schema>({
  type: "portainer",
  label: msg("Portainer"),
  category: "infrastructure",
  description: msg("Running / stopped / total containers"),
  icon: "portainer",
  docs: "https://docs.portainer.io/api/access",
  detect: { ports: [9443, 9000], images: ["portainer/portainer"] },
  stability: "stable",
  fields: [
    urlField("https://portainer.local:9443"),
    keyField("API key"),
    { key: "env", label: "Environment ID", kind: "number", placeholder: "1" },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const c = connect(cfg, { signal, auth: { kind: "header", name: "X-API-Key", value: cfg.key } });
    return parsePortainer(await c.json<{ State: string }[]>(`/api/endpoints/${cfg.env}/docker/containers/json?all=1`));
  },
});
