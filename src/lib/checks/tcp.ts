import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const tcp = defineCheck({
  type: "tcp",
  label: msg("TCP port"),
  schema: z.object({ type: z.literal("tcp"), ...timing, host: z.string().min(1), port: z.coerce.number().int().min(1).max(65535) }),
  fields: [
    { key: "host", label: msg("Host"), placeholder: "10.0.0.5" },
    { key: "port", label: msg("Port"), kind: "number", placeholder: "22" },
  ],
  describe: (c) => `tcp ${c.host}:${c.port}`,
});
