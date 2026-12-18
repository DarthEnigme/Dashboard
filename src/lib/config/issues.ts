import type { T } from "@/i18n";

// What a save, a restore or the info bar found wrong with settings, said where the user would look
// ("Infra › Sonarr › API key: Required"). The server finds them (checkSettings.ts) and sends them
// as they are, next to an English `error`; the browser words them in its language. Client-safe.

/** One thing wrong with settings. Keys are English text, translated where shown; names are the user's own. */
export interface SettingsIssue {
  /** The user's own names, outermost first (group, service; bookmark group, link): shown as written. */
  where: string[];
  /** The kind of record when the user didn't name it ("Status check", an info widget's label): a key. */
  record?: string;
  /** The field's form label (a key), or its path in the YAML when no form shows it. */
  field?: string;
  /** The field's key in its record, for forms that mark it. */
  key?: string;
  /** What is wrong: a msg() key, or the schema's own words. */
  message: string;
}

/** One issue as a line: "Infra › NAS › Status check › Port: Required". */
export function issueLine(issue: SettingsIssue, t: T): string {
  const place = [...issue.where, ...[issue.record, issue.field].filter((k): k is string => !!k).map((k) => t(k))].join(" › ");
  return place ? `${place}: ${t(issue.message)}` : t(issue.message);
}

/** Issues as one text, a line each. */
export const issuesText = (issues: readonly SettingsIssue[], t: T, separator = "\n") => issues.map((i) => issueLine(i, t)).join(separator);

/** A caught error as words to show: its issues in the page's language when the server sent them, else its message. */
export function errorText(e: unknown, t: T): string {
  const issues = (e as { issues?: unknown } | null)?.issues;
  if (Array.isArray(issues) && issues.length) return issuesText(issues as SettingsIssue[], t);
  return e instanceof Error ? e.message : String(e);
}
