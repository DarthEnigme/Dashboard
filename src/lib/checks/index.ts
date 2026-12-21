import { z } from "zod";
import type { Service } from "@/lib/config/schema";
import type { CheckDefinition } from "./define";
import { http } from "./http";
import { tcp } from "./tcp";
import { udp } from "./udp";
import { tcpudp } from "./tcpudp";
import { minecraft } from "./minecraft";
import { icmp } from "./icmp";
import { dns } from "./dns";
import { snmp } from "./snmp";

// The status check registry: one definition per `ping: { type: … }` (label, schema, form,
// describe), each in its own module; to add one, write it and list it here, then give it a
// runner in run.ts (the compiler asks for one). Client-safe: zod and forms only. The services
// file's `ping:` union (config/schema.ts), the editor's picker and form, and which settings are
// masked are all read from this list.

/** In the editor's picker order. */
export const checkList = [http, tcp, udp, tcpudp, minecraft, icmp, dns, snmp] as const;

type Schemas<L> = { -readonly [K in keyof L]: L[K] extends { schema: infer S } ? S : never };

/** `ping:` as an object: a typed status check (true / a URL stay the HTTP shorthand). */
export const checkSchema = z.discriminatedUnion("type", checkList.map((c) => c.schema) as Schemas<typeof checkList>);
export type CheckSpec = z.infer<typeof checkSchema>;
export type CheckType = CheckSpec["type"];

const byType = new Map<string, CheckDefinition>(checkList.map((c) => [c.type, c]));

/** The definition behind a check's `type`, if there is one. */
export const getCheck = (type: string): CheckDefinition | undefined => byType.get(type);

/** Stable text for cache keys and the editor ("tcp 10.0.0.5:22"). */
export const describeCheck = (c: CheckSpec): string => byType.get(c.type)!.describe(c);

/** Milliseconds between two checks of a service: its own `interval`, else the general one. */
export const checkEvery = (c: CheckSpec, settings: { pingInterval: number }): number => (c.interval ?? settings.pingInterval) * 1000;

/** How long a stored result stands for the service's present state: two checks' time, and the wait for an answer. */
export const freshFor = (c: CheckSpec, settings: { pingInterval: number }): number => 2 * checkEvery(c, settings) + (c.timeout ?? 0) * 1000;

export interface CertInfo {
  /** ISO date the certificate stops being valid. */
  expires: string;
  daysLeft: number;
  issuer?: string;
  subject?: string;
}

export interface PingResult {
  up: boolean;
  status?: number;
  latencyMs?: number;
  error?: string;
  /** When the result was measured (ms epoch). */
  at?: number;
  /** HTTPS checks: the server certificate (read at most every 6 hours). */
  cert?: CertInfo;
  /** Short extra detail, e.g. the SNMP value or the DNS answer. */
  detail?: string;
}

/**
 * The check for a service: `ping: true` checks the link, a string checks that URL (both over HTTP),
 * an object is a typed check (checkList above). An http object without url uses the link.
 */
export function checkSpec(s: Service | undefined): CheckSpec | undefined {
  const p = s?.ping;
  if (!p) return undefined;
  if (p === true) return s.href ? { type: "http", url: s.href, insecure: true } : undefined;
  if (typeof p === "string") return { type: "http", url: p, insecure: true };
  if (p.type === "http" && !p.url) return s.href ? { ...p, url: s.href } : undefined;
  return p;
}
