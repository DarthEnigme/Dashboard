import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const tcpudp = defineCheck({
  type: "tcpudp",
  label: msg("TCP + UDP port"),
  schema: z.object({
    type: z.literal("tcpudp"),
    ...timing,
    host: z.string().min(1),
    /** Checked over TCP and over UDP: up only when both answer. */
    port: z.coerce.number().int().min(1).max(65535),
    /** The UDP port, when it differs from `port`. */
    udpPort: z.coerce.number().int().min(1).max(65535).optional(),
    /** As for a udp check: what to send, and text the reply must contain. */
    payload: z.string().optional(),
    expect: z.string().optional(),
  }),
  fields: [
    { key: "host", label: msg("Host"), placeholder: "10.0.0.53" },
    { key: "port", label: msg("Port"), kind: "number", placeholder: "53", help: msg("Up only when both TCP and UDP answer.") },
    { key: "udpPort", label: msg("UDP port, if different"), kind: "number", placeholder: msg("Empty: the same port") },
    { key: "payload", label: msg("Send"), placeholder: "0x00", help: msg("Text, or bytes as 0x… hex. Up when anything answers; many services only answer their own protocol.") },
    { key: "expect", label: msg("Reply must contain"), placeholder: "optional" },
  ],
  describe: (c) => `tcp+udp ${c.host}:${c.port}${c.udpPort && c.udpPort !== c.port ? `/${c.udpPort}` : ""}`,
});
