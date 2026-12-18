import type { z } from "zod";
import type { FieldSpec } from "@/integrations/fields";
import { defineForm } from "@/integrations/define";

/** A check type's settings: an object whose `type` is its literal (a member of checkSchema's union). */
export type CheckSchema = z.ZodObject<{ type: z.ZodLiteral<string> } & z.core.$ZodShape>;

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

/** A check type as its module exports it: its form completed from its schema, as for integrations. */
export function defineCheck<S extends CheckSchema>(definition: CheckDefinition<S>): CheckDefinition<S> {
  return defineForm(definition);
}
