import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const minecraft = defineCheck({
  type: "minecraft",
  label: msg("Minecraft server"),
  schema: z.object({
    type: z.literal("minecraft"),
    ...timing,
    host: z.string().min(1),
    /** Default 25565 (Java) or 19132 (Bedrock). */
    port: z.coerce.number().int().min(1).max(65535).optional(),
    edition: z.enum(["java", "bedrock"]).default("java"),
  }),
  fields: [
    { key: "host", label: msg("Host"), placeholder: "mc.example.com" },
    { key: "edition", label: msg("Edition"), kind: "select", placeholder: "java" },
    { key: "port", label: msg("Port"), kind: "number", placeholder: msg("25565 (Java) / 19132 (Bedrock)") },
  ],
  describe: (c) => `minecraft ${c.edition} ${c.host}${c.port ? `:${c.port}` : ""}`,
});
