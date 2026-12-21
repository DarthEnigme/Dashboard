import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const icmp = defineCheck({
  type: "icmp",
  label: msg("ICMP ping"),
  schema: z.object({ type: z.literal("icmp"), ...timing, host: z.string().min(1) }),
  fields: [{ key: "host", label: msg("Host"), placeholder: "10.0.0.1", help: msg("Needs ping permission in the container; a TCP check works everywhere.") }],
  describe: (c) => `icmp ${c.host}`,
});
