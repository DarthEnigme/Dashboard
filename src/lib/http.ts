import { TransformStream } from "node:stream/web";
import { Agent, fetch as undiciFetch, Response, type BodyInit, type RequestInit } from "undici";

const insecureAgent = new Agent({ connect: { rejectUnauthorized: false } });

/** No integration needs more; a service that sends more is broken, or is the wrong URL (a video stream, a download). */
const MAX_BYTES = 10 * 1024 * 1024;

export interface HttpOptions extends Omit<RequestInit, "dispatcher" | "signal"> {
  insecure?: boolean;
  timeoutMs?: number;
  /** Cancels the request early (the timeout still applies). */
  signal?: AbortSignal;
  /** Largest body to read (default 10 MB). Reading more fails, unless `truncate` is set. */
  maxBytes?: number;
  /** Past `maxBytes`, end the body there (for checks that only look for text in it). */
  truncate?: boolean;
}

/** Passes a body through until `max` bytes, then fails (or just ends, with `truncate`). */
function limit(max: number, truncate: boolean, host: string) {
  let seen = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const room = max - seen;
      seen += chunk.byteLength;
      if (seen <= max) return controller.enqueue(chunk);
      if (!truncate) return controller.error(new Error(`The response from ${host} is larger than ${Math.round(max / 1024 / 1024)} MB`));
      if (room > 0) controller.enqueue(chunk.subarray(0, room));
      controller.terminate();
    },
  });
}

export async function http(url: string, { insecure, timeoutMs = 8000, signal, maxBytes = MAX_BYTES, truncate = false, ...init }: HttpOptions = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const res = await undiciFetch(url, {
    ...init,
    dispatcher: insecure ? insecureAgent : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.body) return res;
  // undici types its body stream more loosely than node:stream/web does; the chunks are bytes.
  const body = (res.body as unknown as import("node:stream/web").ReadableStream<Uint8Array>).pipeThrough(limit(maxBytes, truncate, new URL(url).host));
  return new Response(body as unknown as BodyInit, { status: res.status, statusText: res.statusText, headers: res.headers });
}

/** Why a request failed, worded for the person who has to fix it. */
export type HttpErrorKind = "auth" | "tls" | "unreachable" | "status" | "format";

export class HttpError extends Error {
  constructor(
    message: string,
    readonly kind: HttpErrorKind,
    readonly status?: number,
  ) {
    super(message);
  }
}

const TLS_CODES = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);
const NETWORK_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);

/** A request that got no answer (refused, unknown host, timeout, untrusted certificate) as an HttpError; anything else as it was. */
export function requestError(e: unknown, host: string): unknown {
  const err = e as { name?: string; code?: string; cause?: { code?: string } };
  const code = err.cause?.code ?? err.code;
  if (code && TLS_CODES.has(code)) return new HttpError(`The certificate of ${host} isn't trusted (${code}): turn on "Allow self-signed TLS" if that's expected`, "tls");
  if (err.name === "TimeoutError") return new HttpError(`${host} did not answer in time`, "unreachable");
  if (code && NETWORK_CODES.has(code)) return new HttpError(`Cannot reach ${host} (${code})`, "unreachable");
  return e;
}

/** An answer outside 2xx. Keeps "HTTP <status>" in the message (callers match on it). */
export function statusError(status: number, host: string): HttpError {
  if (status === 401) return new HttpError(`${host} rejected the credentials (HTTP 401): check the key or password`, "auth", status);
  if (status === 403) return new HttpError(`${host} refused access (HTTP 403): check the key and its permissions`, "auth", status);
  return new HttpError(`HTTP ${status} from ${host}`, "status", status);
}

/** The body as JSON; a body that isn't JSON is an HttpError. */
export async function readJson<T>(res: Response, host: string): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof SyntaxError) throw new HttpError(`${host} sent a response that isn't JSON (wrong URL?)`, "format");
    throw e;
  }
}

/** GET (or `opts.method`) a JSON API; failures are HttpErrors a person can act on. */
export async function httpJson<T>(url: string, opts: HttpOptions = {}): Promise<T> {
  const host = new URL(url).host;
  const res = await http(url, { ...opts, headers: { Accept: "application/json", ...(opts.headers as Record<string, string>) } }).catch((e) => {
    throw requestError(e, host);
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw statusError(res.status, host);
  }
  return readJson<T>(res, host);
}

export const trimSlash = (u: string) => u.replace(/\/+$/, "");
