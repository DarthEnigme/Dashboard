import type { z } from "zod";
import { defineForm } from "@/integrations/define";
import type { InfoWidgetDefinition } from "./types";

/** An info widget as its module exports it: its form completed from its schema, as for integrations. */
export function defineInfoWidget<C extends z.ZodTypeAny, D = unknown>(definition: InfoWidgetDefinition<C, D>): InfoWidgetDefinition<C, D> {
  return defineForm(definition);
}
