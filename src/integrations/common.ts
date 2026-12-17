import { z } from "zod";
import type { FieldSpec } from "./fields";

// What most integrations share: a URL to a host of yours, the self-signed switch and a key.
// Their schemas extend `httpSettings`; their forms use the fields below.

/** The URL of the service and whether to accept a self-signed certificate. */
export const httpSettings = z.object({ url: z.string().url(), insecure: z.boolean().optional() });

/** Same, for appliances that nearly always run on a self-signed certificate (firewalls, UniFi). */
export const applianceSettings = httpSettings.extend({ insecure: z.boolean().default(true) });

/** The service's URL (required). */
export const urlField = (placeholder: string, more: Partial<FieldSpec> = {}): FieldSpec => ({ key: "url", label: "URL", placeholder, required: true, ...more });

/** Every integration that talks HTTPS to a host of yours can accept a self-signed certificate. */
export const selfSigned = (byDefault = false): FieldSpec => ({ key: "insecure", label: "Allow self-signed TLS", kind: "boolean", ...(byDefault ? { default: true } : {}) });

/** A required secret under `key`; `help` says where to get it. */
export const keyField = (label: string, help?: string): FieldSpec => ({ key: "key", label, secret: true, required: true, ...(help ? { help } : {}) });

/** Username and password, for services that can also run without a login. */
export const optionalLogin: FieldSpec[] = [
  { key: "username", label: "Username" },
  { key: "password", label: "Password", secret: true },
];

/** A count for a tile, "–" when the service didn't say. */
export const count = (v: number | undefined) => (v === undefined ? "–" : v.toLocaleString("en-US"));
