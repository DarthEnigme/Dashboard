import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const udp = defineCheck({
  type: "udp",
  label: msg("UDP port"),
  schema: z.object({
    type: z.literal("udp"),
    ...timing,
    host: z.string().min(1),
    port: z.coerce.number().int().min(1).max(65535),
    /** What to send: text, or bytes as hex ("0x…"). Default: one zero byte. Up = any reply. */
    payload: z.string().optional(),
    /** The reply must contain this text. */
    expect: z.string().optional(),
  }),
  fields: [
    { key: "host", label: msg("Host"), placeholder: "10.0.0.5" },
    { key: "port", label: msg("Port"), kind: "number", placeholder: "51820" },
    { key: "payload", label: msg("Send"), placeholder: "0x00", help: msg("Text, or bytes as 0x… hex. Up when anything answers; many services only answer their own protocol.") },
    { key: "expect", label: msg("Reply must contain"), placeholder: "optional" },
  ],
  describe: (c) => `udp ${c.host}:${c.port}`,
});
