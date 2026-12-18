import { z } from "zod";
import type { FieldSpec } from "./fields";

// An integration's schema is the one place that says which settings are required, which switches
// are on by default and which values a setting takes. Its form fields only say how to show them
// (label, kind, placeholder, help, secret); the rest is read from the schema here, so the editor,
// the catalog and the Docker labels can't drift from what the integration accepts.

/** The schema under `optional`, `default` and the like: what a value is checked against. */
function core(s: z.ZodType): z.ZodType {
  let cur = s;
  while (cur instanceof z.ZodOptional || cur instanceof z.ZodDefault || cur instanceof z.ZodPrefault || cur instanceof z.ZodNullable) cur = cur.unwrap() as z.ZodType;
  return cur;
}

/** A field completed from its setting's schema: `required`, a switch's `default`, an enum's `options`. */
function fromSchema(f: FieldSpec, s: z.ZodType | undefined): FieldSpec {
  if (!s) return f;
  const absent = s.safeParse(undefined);
  const inner = core(s);
  const rest = { ...f };
  delete rest.required;
  delete rest.default;
  return {
    ...rest,
    ...(absent.success ? {} : { required: true }),
    ...(f.kind === "boolean" && absent.success && absent.data === true ? { default: true } : {}),
    ...(f.kind === "select" && !f.options && inner instanceof z.ZodEnum ? { options: inner.options.map(String) } : {}),
  };
}

/** `fields` with what the schema decides filled in from it (fields the schema doesn't know are kept as they are). */
export function schemaFields(schema: z.ZodType, fields: readonly FieldSpec[]): FieldSpec[] {
  const shape = schema instanceof z.ZodObject ? (schema.shape as Record<string, z.ZodType>) : {};
  return fields.map((f) => fromSchema(f, shape[f.key]));
}
