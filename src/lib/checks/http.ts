import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const http = defineCheck({
  type: "http",
  label: msg("HTTP (advanced)"),
  schema: z.object({
    type: z.literal("http"),
    ...timing,
    /** Defaults to the service link. */
    url: z.string().optional(),
    method: z.enum(["HEAD", "GET"]).optional(),
    /** Status codes that count as up (default: anything below 500). */
    expect: z.array(z.coerce.number().int()).optional(),
    /** The body must contain this text. */
    keyword: z.string().optional(),
    /** A JSON value that must match `equals`, e.g. "$.status" or "checks[0].ok". */
    jsonPath: z.string().optional(),
    equals: z.union([z.string(), z.number(), z.boolean()]).optional(),
    /** Accept self-signed certificates (default true: checks are about reachability). */
    insecure: z.boolean().default(true),
  }),
  fields: [
    { key: "url", label: "URL", placeholder: msg("Empty: the service link") },
    { key: "expect", label: msg("Expected status codes"), kind: "list", placeholder: "200, 204", help: msg("Empty: anything below 500 is up.") },
    { key: "keyword", label: msg("Body must contain"), placeholder: "OK" },
    { key: "jsonPath", label: msg("JSON value"), placeholder: "$.status", help: msg("Up when this value equals the next field (or is truthy when that is empty).") },
    { key: "equals", label: "…equals", placeholder: "ok" },
  ],
  describe: (c) => c.url ?? "",
});
