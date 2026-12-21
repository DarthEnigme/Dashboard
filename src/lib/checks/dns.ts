import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const dns = defineCheck({
  type: "dns",
  label: msg("DNS lookup"),
  schema: z.object({
    type: z.literal("dns"),
    ...timing,
    /** Name to resolve. */
    host: z.string().min(1),
    /** DNS server to ask (default: the system resolver), e.g. 10.0.0.53 or 10.0.0.53:5353. */
    server: z.string().optional(),
    record: z.enum(["A", "AAAA", "CNAME", "MX", "TXT"]).default("A"),
    /** One of the answers must equal this. */
    expect: z.string().optional(),
  }),
  fields: [
    { key: "host", label: msg("Name to resolve"), placeholder: "nas.home.arpa" },
    { key: "server", label: msg("DNS server"), placeholder: "10.0.0.53", help: msg("Empty: the system resolver.") },
    { key: "record", label: msg("Record"), kind: "select", placeholder: "A" },
    { key: "expect", label: msg("Expected answer"), placeholder: "10.0.0.20" },
  ],
  describe: (c) => `dns ${c.record} ${c.host}${c.server ? ` @${c.server}` : ""}`,
});
