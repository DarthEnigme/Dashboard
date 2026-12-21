import { z } from "zod";
import { msg } from "@/i18n";
import { defineCheck, timing } from "./define";

export const snmp = defineCheck({
  type: "snmp",
  label: msg("SNMP"),
  schema: z.object({
    type: z.literal("snmp"),
    ...timing,
    host: z.string().min(1),
    port: z.coerce.number().int().default(161),
    community: z.string().default("public"),
    version: z.enum(["1", "2c"]).default("2c"),
    /** Default: sysUpTime. */
    oid: z.string().default("1.3.6.1.2.1.1.3.0"),
  }),
  fields: [
    { key: "host", label: msg("Host"), placeholder: "10.0.0.2" },
    { key: "community", label: msg("Community"), placeholder: "public", secret: true },
    // Written out to keep the usual one first: zod lists an enum's number-like values ("1") before the others.
    { key: "version", label: msg("Version"), kind: "select", options: ["2c", "1"], placeholder: "2c" },
    { key: "oid", label: "OID", placeholder: msg("1.3.6.1.2.1.1.3.0 (sysUpTime)") },
    { key: "port", label: msg("Port"), kind: "number", placeholder: "161" },
  ],
  describe: (c) => `snmp ${c.host} ${c.oid}`,
});
