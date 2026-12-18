import type { FieldSpec } from "@/integrations/fields";
import { schemaFields } from "@/integrations/schemaFields";
import { checkSchema, type CheckSpec } from "@/lib/config/schema";
import { msg } from "@/i18n";

// The status checks' forms say how to show each setting; what is required and a select's options
// come from the check's schema (as for integrations: schemaFields.ts), so the form can't ask for
// less or offer other values than the config accepts. Client-safe: the schema module is zod only.

interface CheckForm {
  label: string;
  fields: FieldSpec[];
}

/** One form per check type (the compiler wants one for every type checkSchema knows). */
const forms: Record<CheckSpec["type"], CheckForm> = {
  http: {
    label: msg("HTTP (advanced)"),
    fields: [
      { key: "url", label: "URL", placeholder: msg("Empty: the service link") },
      { key: "expect", label: msg("Expected status codes"), kind: "list", placeholder: "200, 204", help: msg("Empty: anything below 500 is up.") },
      { key: "keyword", label: msg("Body must contain"), placeholder: "OK" },
      { key: "jsonPath", label: msg("JSON value"), placeholder: "$.status", help: msg("Up when this value equals the next field (or is truthy when that is empty).") },
      { key: "equals", label: "…equals", placeholder: "ok" },
    ],
  },
  tcp: {
    label: msg("TCP port"),
    fields: [
      { key: "host", label: msg("Host"), placeholder: "10.0.0.5" },
      { key: "port", label: msg("Port"), kind: "number", placeholder: "22" },
    ],
  },
  udp: {
    label: msg("UDP port"),
    fields: [
      { key: "host", label: msg("Host"), placeholder: "10.0.0.5" },
      { key: "port", label: msg("Port"), kind: "number", placeholder: "51820" },
      { key: "payload", label: msg("Send"), placeholder: "0x00", help: msg("Text, or bytes as 0x… hex. Up when anything answers; many services only answer their own protocol.") },
      { key: "expect", label: msg("Reply must contain"), placeholder: "optional" },
    ],
  },
  tcpudp: {
    label: msg("TCP + UDP port"),
    fields: [
      { key: "host", label: msg("Host"), placeholder: "10.0.0.53" },
      { key: "port", label: msg("Port"), kind: "number", placeholder: "53", help: msg("Up only when both TCP and UDP answer.") },
      { key: "udpPort", label: msg("UDP port, if different"), kind: "number", placeholder: msg("Empty: the same port") },
      { key: "payload", label: msg("Send"), placeholder: "0x00", help: msg("Text, or bytes as 0x… hex. Up when anything answers; many services only answer their own protocol.") },
      { key: "expect", label: msg("Reply must contain"), placeholder: "optional" },
    ],
  },
  minecraft: {
    label: msg("Minecraft server"),
    fields: [
      { key: "host", label: msg("Host"), placeholder: "mc.example.com" },
      { key: "edition", label: msg("Edition"), kind: "select", placeholder: "java" },
      { key: "port", label: msg("Port"), kind: "number", placeholder: msg("25565 (Java) / 19132 (Bedrock)") },
    ],
  },
  icmp: {
    label: msg("ICMP ping"),
    fields: [{ key: "host", label: msg("Host"), placeholder: "10.0.0.1", help: msg("Needs ping permission in the container; a TCP check works everywhere.") }],
  },
  dns: {
    label: msg("DNS lookup"),
    fields: [
      { key: "host", label: msg("Name to resolve"), placeholder: "nas.home.arpa" },
      { key: "server", label: msg("DNS server"), placeholder: "10.0.0.53", help: msg("Empty: the system resolver.") },
      { key: "record", label: msg("Record"), kind: "select", placeholder: "A" },
      { key: "expect", label: msg("Expected answer"), placeholder: "10.0.0.20" },
    ],
  },
  snmp: {
    label: "SNMP",
    fields: [
      { key: "host", label: msg("Host"), placeholder: "10.0.0.2" },
      { key: "community", label: msg("Community"), placeholder: "public", secret: true },
      // Written out to keep the usual one first: zod lists an enum's number-like values ("1") before the others.
      { key: "version", label: msg("Version"), kind: "select", options: ["2c", "1"], placeholder: "2c" },
      { key: "oid", label: "OID", placeholder: msg("1.3.6.1.2.1.1.3.0 (sysUpTime)") },
      { key: "port", label: msg("Port"), kind: "number", placeholder: "161" },
    ],
  },
};

/** The schema of one check type, from checkSchema's union. */
const schemaOf = (type: string) => checkSchema.options.find((o) => o.shape.type.value === type);

/** The editor's form per typed check (`ping: { type: … }`), completed from its schema; `secret` fields are masked for the editor. */
export const checkFields: Record<string, CheckForm> = Object.fromEntries(
  Object.entries(forms).map(([type, form]) => {
    const schema = schemaOf(type);
    return [type, { ...form, fields: schema ? schemaFields(schema, form.fields) : form.fields }];
  }),
);
