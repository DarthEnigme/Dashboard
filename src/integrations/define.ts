import type { z } from "zod";
import type { Integration } from "./types";
import { schemaFields } from "./schemaFields";

/**
 * An integration as its module exports it: its form completed from its schema (schemaFields.ts).
 * Every definition goes through here, so whatever imports one (the registry, a test, a script)
 * gets the same complete form, never a half-filled one.
 */
export function defineIntegration<C extends z.ZodTypeAny>(definition: Integration<C>): Integration<C> {
  return { ...definition, fields: schemaFields(definition.schema, definition.fields) };
}
