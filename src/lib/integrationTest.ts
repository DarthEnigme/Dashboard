import type { z } from "zod";
import { getIntegration } from "@/integrations";
import { toResult, type Integration, type WidgetResult } from "@/integrations/types";
import { msg } from "@/i18n";
import { HttpError, type HttpErrorKind } from "./http";
import { errorReason } from "./cache";
import { readRaw } from "./config/load";
import { substituteEnv } from "./config/env";
import { restoreSecrets, unresolvedSecrets } from "./config/secrets";

// Trying an integration from the editor before it is saved: check the settings against its
// schema, fill in the secrets the editor only has masked from the saved service, and run it once.

/** A service in services.yaml, by the names it has in the file (the editor's original names). */
export interface SavedService {
  group: string;
  name: string;
}

/** Why a test failed: an HttpError kind, no answer in time, or anything else. */
export type FailureKind = HttpErrorKind | "timeout" | "error";

export type TestOutcome = { ok: true; result: WidgetResult } | { ok: false; kind: FailureKind; message: string };

/** Settings ready to run, or what is wrong with them per field key ("" for the whole form). */
export type Checked =
  | { ok: true; integration: Integration; config: unknown }
  | { ok: false; errors: Record<string, string> };

const TIMEOUT_MS = 10_000;

/** The saved widget of a service, if the service is still there. */
function savedWidget(saved: SavedService): unknown {
  const groups = readRaw("services");
  if (!Array.isArray(groups)) return undefined;
  const group = groups.find((g) => g?.name === saved.group);
  const service = Array.isArray(group?.services) ? group.services.find((s: { name?: unknown }) => s?.name === saved.name) : undefined;
  return service?.widget;
}

/** A zod issue in words for the form (English keys, translated in the browser). */
function issueText(issue: z.core.$ZodIssue): string {
  if (issue.code === "invalid_type" && issue.input === undefined) return msg("Required");
  if (issue.code === "too_small" && issue.origin === "string") return msg("Required");
  if (issue.code === "invalid_format" && issue.format === "url") return msg("Not a full URL (e.g. http://host:8080)");
  return issue.message;
}

/**
 * Check widget settings from the editor. Masked secrets come from the saved service, by the same
 * rule as saving (restoreSecrets: never across a change of type), then env placeholders are filled
 * in as when the config loads, then the integration's schema decides.
 */
export function checkWidget(widget: unknown, saved?: SavedService): Checked {
  if (!widget || typeof widget !== "object" || Array.isArray(widget)) return { ok: false, errors: { "": msg("No integration chosen") } };
  const { type } = widget as { type?: unknown };
  const integration = typeof type === "string" ? getIntegration(type) : undefined;
  if (!integration) return { ok: false, errors: { "": msg("Unknown integration") } };

  const resolved = restoreSecrets(widget, saved ? savedWidget(saved) : undefined) as Record<string, unknown>;
  const masked = unresolvedSecrets(resolved);
  if (masked.length) return { ok: false, errors: Object.fromEntries(masked.map((k) => [k, msg("Enter it again: there is no saved value to use")])) };

  const parsed = integration.schema.safeParse(substituteEnv(resolved));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "")] ??= issueText(issue);
    return { ok: false, errors };
  }
  return { ok: true, integration, config: parsed.data };
}

/** Run a checked integration once, as its tile would, giving up after 10 s (and cancelling its requests then). */
export async function runOnce(integration: Integration, config: unknown, serviceName: string, timeoutMs = TIMEOUT_MS): Promise<TestOutcome> {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TimeoutError());
      abort.abort();
    }, timeoutMs);
  });
  try {
    const result = toResult(await Promise.race([integration.fetch(config, { serviceName, signal: abort.signal }), timeout]));
    return { ok: true, result };
  } catch (e) {
    if (e instanceof TimeoutError) return { ok: false, kind: "timeout", message: `No answer within ${Math.round(timeoutMs / 1000)} s` };
    if (e instanceof HttpError) return { ok: false, kind: e.kind, message: e.message };
    return { ok: false, kind: "error", message: errorReason(e) };
  } finally {
    clearTimeout(timer);
  }
}

class TimeoutError extends Error {}
