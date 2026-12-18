import type { z } from "zod";
import type { FieldSpec } from "./fields";
import type { Integration } from "./types";
import { schemaFields } from "./schemaFields";

/**
 * A definition (an integration, an info widget) with its form completed from its schema
 * (schemaFields.ts). Every definition goes through here, so whatever imports one (a registry, a
 * test, a script) gets the same complete form, never a half-filled one.
 */
export function defineForm<D extends { schema: z.ZodTypeAny; fields: FieldSpec[] }>(definition: D): D {
  return { ...definition, fields: schemaFields(definition.schema, definition.fields) };
}

/** An integration as its module exports it: its form completed from its schema. */
export function defineIntegration<C extends z.ZodTypeAny>(definition: Integration<C>): Integration<C> {
  return defineForm(definition);
}
