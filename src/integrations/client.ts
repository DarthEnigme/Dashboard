import type { Response } from "undici";
import { http, readJson, requestError, statusError, trimSlash, type HttpOptions } from "@/lib/http";

// The one way integrations talk HTTP: a client built from the integration's settings (URL and
// self-signed switch) and its credentials. It joins paths to the URL, sends the credentials,
// keeps login sessions and renews them once when they expire, and turns failures into messages a
// person can act on (wrong key, untrusted certificate, unreachable, not JSON).

/** Credentials sent with every request (none: leave `auth` out). A kind whose secret is empty sends nothing (optional logins). */
export type Auth =
  /** An API key in a header of the service's choosing (X-Api-Key, X-Emby-Token…). */
  | { kind: "header"; name: string; value: string | undefined }
  /** Authorization: `<scheme> <token>`; scheme "Bearer" unless the service wants "Token" or "token". */
  | { kind: "bearer"; token: string | undefined; scheme?: string }
  | { kind: "basic"; username: string | undefined; password?: string };

/** What a login hands out: added to every request until it expires or the service says it ended. */
export interface SessionGrant {
  headers?: Record<string, string>;
  /** Query parameters (a session id in the URL). */
  query?: Record<string, string>;
  /** Put before every path (UniFi OS serves the Network app under /proxy/network). */
  basePath?: string;
  /** When to log in again without waiting for a refusal (ms since epoch). */
  expiresAt?: number;
}

export interface Session {
  /**
   * What the login depends on besides the URL (usually the credentials): a change logs in again.
   * Sessions are shared by every service using the same URL and key.
   */
  key: string;
  /** Log in. `c` is this client without the session (static `auth` and `headers` still apply). */
  login(c: HttpClient): Promise<SessionGrant>;
  /** Whether an answer means the session ended (default: HTTP 401). It is then renewed once. */
  expired?(res: Response): boolean | Promise<boolean>;
}

export interface ClientOptions {
  auth?: Auth;
  session?: Session;
  /** Headers for every request (e.g. OCS-APIRequest for Nextcloud, a user's own headers). */
  headers?: Record<string, string>;
  /** Default per request: 8 s. */
  timeoutMs?: number;
  /** Cancels every request of this client (the fetch's ctx.signal), on top of the timeout. */
  signal?: AbortSignal;
}

export interface RequestOptions extends Omit<HttpOptions, "insecure" | "body" | "headers"> {
  headers?: Record<string, string>;
  body?: string;
  /** A JSON body (sets Content-Type). */
  json?: unknown;
  /** A form body, application/x-www-form-urlencoded. */
  form?: Record<string, string>;
}

export interface HttpClient {
  /** Full URL of `path` (relative to the service's URL, or absolute). */
  url(path: string): string;
  /** The answer with any status; only "no answer" throws (an HttpError for refused, timeout, certificate). */
  fetch(path: string, init?: RequestOptions): Promise<Response>;
  /** A 2xx answer, body unread (for its headers); anything else throws an HttpError. */
  ok(path: string, init?: RequestOptions): Promise<Response>;
  /** The JSON body of a 2xx answer; anything else throws an HttpError. */
  json<T>(path: string, init?: RequestOptions): Promise<T>;
  /** The text body of a 2xx answer. */
  text(path: string, init?: RequestOptions): Promise<string>;
}

/** Logins in progress or done, by URL and session key. */
const sessions = new Map<string, Promise<SessionGrant>>();

const authHeaders = (auth: Auth | undefined): Record<string, string> => {
  switch (auth?.kind) {
    case "header":
      return auth.value ? { [auth.name]: auth.value } : {};
    case "bearer":
      return auth.token ? { Authorization: `${auth.scheme ?? "Bearer"} ${auth.token}` } : {};
    case "basic":
      return auth.username ? { Authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password ?? ""}`).toString("base64")}` } : {};
    default:
      return {};
  }
};

/** Body and Content-Type of a request. */
function encode({ json, form, body }: RequestOptions): { body?: string; type?: string } {
  if (json !== undefined) return { body: JSON.stringify(json), type: "application/json" };
  if (form) return { body: new URLSearchParams(form).toString(), type: "application/x-www-form-urlencoded" };
  return { body };
}

/** json() and text() on top of a way to send: a non-2xx answer becomes an HttpError. */
function withBodies(host: string, url: (path: string) => string, send: (path: string, init: RequestOptions) => Promise<Response>): HttpClient {
  const ok = async (path: string, init: RequestOptions = {}) => {
    const res = await send(path, init);
    if (!res.ok) {
      await res.body?.cancel();
      throw statusError(res.status, host);
    }
    return res;
  };
  return {
    url,
    fetch: (path, init = {}) => send(path, init),
    ok,
    json: async <T,>(path: string, init: RequestOptions = {}) =>
      readJson<T>(await ok(path, { ...init, headers: { Accept: "application/json", ...init.headers } }), host),
    text: async (path, init) => (await ok(path, init)).text(),
  };
}

/** A client for the service at `settings.url`; `insecure` accepts a self-signed certificate. */
export function connect(settings: { url: string; insecure?: boolean }, opts: ClientOptions = {}): HttpClient {
  const base = trimSlash(settings.url);
  const host = new URL(base).host;
  const fixed = { ...opts.headers, ...authHeaders(opts.auth) };
  const url = (path: string, grant?: SessionGrant) => {
    const u = new URL(/^https?:\/\//.test(path) ? path : `${base}${grant?.basePath ?? ""}${path}`);
    for (const [k, v] of Object.entries(grant?.query ?? {})) u.searchParams.set(k, v);
    return u.toString();
  };
  const send = (path: string, init: RequestOptions, grant: SessionGrant | undefined, signal: AbortSignal | undefined) => {
    const { json, form, body, headers, ...rest } = init;
    const encoded = encode({ json, form, body });
    return http(url(path, grant), {
      timeoutMs: opts.timeoutMs,
      signal,
      ...rest,
      body: encoded.body,
      headers: { ...fixed, ...grant?.headers, ...(encoded.type ? { "Content-Type": encoded.type } : {}), ...headers },
      insecure: settings.insecure,
    }).catch((e) => {
      throw requestError(e, host);
    });
  };

  const plain = withBodies(host, (p) => url(p), (path, init) => send(path, init, undefined, opts.signal));
  const session = opts.session;
  if (!session) return plain;
  // A login is shared by every service on this URL and key: one caller giving up (a connection
  // test that timed out) mustn't fail it for the tiles waiting on it, so it only has the timeout.
  const loginClient = withBodies(host, (p) => url(p), (path, init) => send(path, init, undefined, undefined));
  const cacheKey = `${base}|${session.key}`;
  const expired = session.expired ?? ((r: Response) => r.status === 401);

  /** Log in again in place of `stale`, unless another request already did. */
  const renew = (stale: Promise<SessionGrant> | undefined): Promise<SessionGrant> => {
    const current = sessions.get(cacheKey);
    if (current && current !== stale) return current;
    const login = session.login(loginClient);
    sessions.set(cacheKey, login);
    // A failed login isn't kept: the next request tries again.
    login.catch(() => {
      if (sessions.get(cacheKey) === login) sessions.delete(cacheKey);
    });
    return login;
  };
  /** The session to use now, and the promise it came from (to renew exactly that one). */
  const current = async (): Promise<[Promise<SessionGrant>, SessionGrant]> => {
    let p = sessions.get(cacheKey) ?? renew(undefined);
    let g = await p;
    if (g.expiresAt !== undefined && g.expiresAt <= Date.now()) g = await (p = renew(p));
    return [p, g];
  };

  return withBodies(host, (p) => url(p), async (path, init) => {
    const [used, grant] = await current();
    const res = await send(path, init, grant, opts.signal);
    if (!(await expired(res))) return res;
    await res.body?.cancel();
    return send(path, init, await renew(used), opts.signal);
  });
}
