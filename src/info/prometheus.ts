import { z } from "zod";
import { msg } from "@/i18n";
import { selfSigned, urlField } from "@/integrations/common";
import { promClient, promConnection, promQuerySchema } from "@/integrations/prometheus";
import { metricField } from "@/integrations/metrics";
import { defineInfoWidget } from "./define";
import type { StatsData } from "./types";

const schema = z.object({
  ...promConnection,
  label: z.string().optional(),
  queries: z.array(promQuerySchema.omit({ chart: true })).min(1),
});

/** A few PromQL numbers in the info bar (cluster CPU, alerts firing, power draw…). */
export const prometheusInfo = defineInfoWidget({
  type: "prometheus",
  label: msg("Prometheus stats"),
  fields: [
    urlField("http://prometheus:9090"),
    { key: "label", label: msg("Label"), placeholder: "Cluster" },
    {
      key: "queries",
      label: msg("Queries"),
      kind: "yaml",
      placeholder: '- label: Pods\n  query: sum(kube_pod_status_phase{phase="Running"})\n- label: Alerts\n  query: count(ALERTS{alertstate="firing"}) or vector(0)\n  warn: 1',
      help: msg("format, decimals, suffix, warn and error work as in the Prometheus service widget."),
    },
    { key: "username", label: msg("Username (basic auth)") },
    { key: "password", label: msg("Password"), secret: true },
    { key: "token", label: msg("Bearer token"), secret: true },
    { key: "headers", label: msg("Headers"), kind: "yaml", secret: true, placeholder: "X-Scope-OrgID: tenant-1" },
    selfSigned(),
  ],
  schema,
  server: {
    ttlMs: 15_000,
    async fetch(cfg): Promise<StatsData> {
      const client = promClient(cfg);
      const values = await Promise.all(cfg.queries.map((q) => client.instant(q.query).catch(() => undefined)));
      if (values.every((v) => v === undefined)) await client.instant(cfg.queries[0].query); // surface the error
      return { label: cfg.label, stats: cfg.queries.map((q, i) => metricField(q.label, values[i], q)) };
    },
  },
});
