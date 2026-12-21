import { z } from "zod";
import type { FieldSpec } from "@/integrations/fields";
import { defineForm } from "@/integrations/define";
import { msg } from "@/i18n";

/** Settings every check type takes; left out, each follows the general ones. Every schema spreads them in. */
export const timing = {
  /** Seconds between checks (default: `pingInterval`). */
  interval: z.coerce.number().int().min(5).max(3600).optional(),
  /** Seconds to wait for an answer. */
  timeout: z.coerce.number().int().min(1).max(60).optional(),
  /** Failed checks in a row before it counts as down (default: `alerts.threshold`). */
  threshold: z.coerce.number().int().min(1).max(100).optional(),
};

const timingFields: FieldSpec[] = [
  { key: "interval", label: msg("Check every (seconds)"), kind: "number", placeholder: msg("Empty: the general interval"), help: msg("5 to 3600.") },
  { key: "timeout", label: msg("Timeout (seconds)"), kind: "number", placeholder: "5", help: msg("How long to wait for an answer, 1 to 60.") },
  { key: "threshold", label: msg("Down after N failed checks"), kind: "number", placeholder: msg("Empty: as for all alerts") },
];

/** A check type's settings: an object whose `type` is its literal (a member of checkSchema's union). */
export type CheckSchema = z.ZodObject<{ type: z.ZodLiteral<string> } & typeof timing & z.core.$ZodShape>;

/**
 * A status check type (`ping: { type: … }` on a service): what the browser may know of it. How it
 * runs is server-only, in run.ts, keyed by the same type; the registry is index.ts.
 */
export interface CheckDefinition<S extends CheckSchema = CheckSchema> {
  /** `type` in services.yaml, the same as the schema's literal. */
  type: z.infer<S>["type"];
  /** Name in the editor's picker (English, wrapped in msg() so it gets translated where shown). */
  label: string;
  /** Its settings, `type` included: one member of checkSchema's union. */
  schema: S;
  /**
   * The editor's form: how to show each setting. `secret: true` fields are masked before the
   * config reaches the browser; `required` and an enum's options come from the schema.
   */
  fields: FieldSpec[];
  /** Stable text for cache keys and the editor ("tcp 10.0.0.5:22"). */
  describe(check: z.infer<S>): string;
}

/** A check type as its module exports it: its form completed from its schema, as for integrations, and with the settings all checks share. */
export function defineCheck<S extends CheckSchema>(definition: CheckDefinition<S>): CheckDefinition<S> {
  return defineForm({ ...definition, fields: [...definition.fields, ...timingFields] });
}
