import { isDeepStrictEqual } from "node:util";
import type { z } from "zod";
import { msg } from "@/i18n";
import { getIntegration } from "@/integrations";
import { getCheck } from "@/lib/checks";
import { getInfoWidget } from "@/info";
import { substituteEnv } from "./env";
import { restoreSecrets, unresolvedSecrets } from "./secrets";
import type { ConfigFile } from "./schema";
import type { SettingsIssue } from "./issues";
import type { FieldSpec } from "@/integrations/fields";

// The one check of edited settings, for every kind of typed record: an integration's settings (a
// service's `widget:`), a status check (`ping:`), an info widget, the settings' alert channels.
// Masks are restored from the saved record, env placeholders filled in as when the config loads,
// then the definition's schema decides; what is wrong comes back per field, in one format. The
// write path (write.ts), the editor's check and test of an integration (integrationTest.ts) and
// the info bar's route all go through here; placeOf says where a problem is, in the user's words.
// Server-only (env placeholders may read files).

/** What is wrong, per field key ("" for the record as a whole). English, translated where shown. */
export type FieldErrors = Record<string, string>;

export type CheckedSettings<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

/** A secret still masked: the editor has only the mask, and there is no saved value it may take. */
export const REENTER = msg("Re-enter it: there is no saved value to use");

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

const valueAt = (v: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>((cur, k) => (cur && typeof cur === "object" ? (cur as Record<PropertyKey, unknown>)[k] : undefined), v);

/**
 * A zod issue in words for a form (English keys, translated in the browser). `input` is what was
 * parsed: zod leaves the value out of its issues, and a missing one (which a coerced number reads
 * as NaN) is "Required", not a type.
 */
export function issueText(issue: z.core.$ZodIssue, input: unknown): string {
  const value = valueAt(input, issue.path);
  if (issue.code === "invalid_type" && (value === undefined || value === "")) return msg("Required");
  if (issue.code === "too_small" && issue.origin === "string") return msg("Required");
  if (issue.code === "invalid_format" && issue.format === "url") return msg("Not a full URL (e.g. http://host:8080)");
  return issue.message;
}

/**
 * Check one record of settings against its definition's schema, as it will run. `saved` is the
 * record as saved, where masked secrets come from (by restoreSecrets' rule: never across a change
 * of type or host); a mask left asks for the value again. Errors are filed under the record's
 * top-level keys, the fields of its form; the first one per field.
 */
export function checkSettings<S extends z.ZodType>(record: unknown, schema: S, saved?: unknown): CheckedSettings<z.output<S>> {
  const resolved = restoreSecrets(record, saved);
  const masked = isRecord(resolved) ? unresolvedSecrets(resolved) : [];
  if (masked.length) return { ok: false, errors: Object.fromEntries(masked.map((k) => [k, REENTER])) };

  const input = substituteEnv(resolved);
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "")] ??= issueText(issue, input);
  return { ok: false, errors };
}

type Path = readonly PropertyKey[];

const nameAt = (v: unknown, i: PropertyKey): string => {
  const name = isRecord(v) ? v.name : undefined;
  return typeof name === "string" && name ? name : `#${Number(i) + 1}`;
};
const at = (list: unknown, i: PropertyKey): unknown => (Array.isArray(list) ? list[Number(i)] : undefined);

/** A field of a record by its form's label, else by its path in the YAML. */
function fieldOf(rest: Path, fields: readonly FieldSpec[] = []): Pick<SettingsIssue, "field" | "key"> {
  if (!rest.length) return {};
  const key = String(rest[0]);
  const path = rest.map(String).join(".");
  return { key, field: (fields.find((f) => f.key === path) ?? fields.find((f) => f.key === key))?.label ?? path };
}

/**
 * Where a path in a config file's data is, in the user's words: the names of the groups, services
 * and links on the way, the kind of record (a status check, an info widget) and the field's label
 * from its definition's form. What it can't name stays a path.
 */
export function placeOf(file: ConfigFile, data: unknown, path: Path): Omit<SettingsIssue, "message"> {
  if (file === "widgets" && path.length) {
    const w = at(data, path[0]);
    const type = typed(w) ? w.type : undefined;
    const definition = type ? getInfoWidget(type) : undefined;
    return { where: [], record: definition?.label ?? type ?? msg("Info widget"), ...fieldOf(path.slice(1), definition?.fields) };
  }
  if ((file === "services" || file === "bookmarks") && path.length) {
    const group = at(data, path[0]);
    const where = [nameAt(group, path[0])];
    const inner = file === "services" ? "services" : "links";
    if (path[1] !== inner || path.length < 3) return { where, ...fieldOf(path.slice(1)) };
    const item = at(isRecord(group) ? group[inner] : undefined, path[2]);
    where.push(nameAt(item, path[2]));
    const [part, ...rest] = path.slice(3);
    const sub = isRecord(item) && part !== undefined ? item[String(part)] : undefined;
    if (file === "services" && part === "widget") return { where, ...fieldOf(rest, typed(sub) ? getIntegration(sub.type)?.fields : undefined) };
    if (file === "services" && part === "ping" && isRecord(sub)) return { where, record: msg("Status check"), ...fieldOf(rest, typed(sub) ? getCheck(sub.type)?.fields : undefined) };
    return { where, ...fieldOf(path.slice(3)) };
  }
  return { where: [], ...fieldOf(path) };
}

/** A record's field errors as issues, the record being at `path` in `file`'s `data`. */
export const fieldIssues = (errors: FieldErrors, file: ConfigFile, data: unknown, path: Path): SettingsIssue[] =>
  Object.entries(errors).map(([field, message]) => ({ ...placeOf(file, data, field ? [...path, field] : path), message }));

interface TypedRecord {
  /** Which registry its `type` is read from: records compare only with their own kind. */
  kind: "integration" | "check" | "info";
  /** Its path in the file's data. */
  path: PropertyKey[];
  record: Record<string, unknown>;
  /** Its definition's schema; none for a type no definition has (the tile or info bar says so). */
  schema?: z.ZodType;
}

/** Whether a value holds an env placeholder anywhere: what it becomes is up to where the config runs. */
const hasPlaceholder = (v: unknown): boolean =>
  typeof v === "string" ? /\{\{\s*HOMEPAGE_(?:VAR|FILE)_/.test(v) : Array.isArray(v) ? v.some(hasPlaceholder) : isRecord(v) && Object.values(v).some(hasPlaceholder);

const typed = (v: unknown): v is Record<string, unknown> & { type: string } => isRecord(v) && typeof v.type === "string";
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The typed records of a config file's data: services' widgets and checks, info widgets. */
function typedRecords(file: ConfigFile, data: unknown): TypedRecord[] {
  if (file === "widgets") {
    return list(data).flatMap((w, i) => (typed(w) ? [{ kind: "info" as const, path: [i], record: w, schema: getInfoWidget(w.type)?.schema }] : []));
  }
  if (file !== "services") return [];
  return list(data).flatMap((g, gi) =>
    list(isRecord(g) ? g.services : undefined).flatMap((s, si): TypedRecord[] => {
      if (!isRecord(s)) return [];
      const { widget, ping } = s;
      return [
        ...(typed(widget) ? [{ kind: "integration" as const, path: [gi, "services", si, "widget"], record: widget, schema: getIntegration(widget.type)?.schema }] : []),
        ...(typed(ping) ? [{ kind: "check" as const, path: [gi, "services", si, "ping"], record: ping, schema: getCheck(ping.type)?.schema }] : []),
      ];
    }),
  );
}

/**
 * What is wrong with the new or edited typed records of a config file about to be saved. Both are
 * as written (YAML read back), masks already restored from the saved file. A record exactly like
 * one of its kind in the saved file is left alone, wherever it moved: one that loads today must
 * not block a reorder, a delete or an import of others. Unknown types too. A field holding an env
 * placeholder isn't judged either: its variable may be set only where the config runs (an
 * imported Homepage config often arrives before them); Test connection fills it in.
 */
export function recordErrors(file: ConfigFile, next: unknown, saved: unknown): SettingsIssue[] {
  const before = typedRecords(file, saved);
  return typedRecords(file, next).flatMap(({ kind, path, record, schema }) => {
    if (!schema || before.some((b) => b.kind === kind && isDeepStrictEqual(b.record, record))) return [];
    const checked = checkSettings(record, schema);
    if (checked.ok) return [];
    const judged = Object.entries(checked.errors).filter(([field]) => !(field in record && hasPlaceholder(record[field])));
    return fieldIssues(Object.fromEntries(judged), file, next, path);
  });
}
