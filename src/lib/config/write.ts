import fs from "node:fs";
import YAML, { Document, isMap, isScalar, isSeq, type Node } from "yaml";
import { configFiles, type ConfigFile } from "./schema";
import { filePath, readRaw, invalidate } from "./load";
import { maskedPaths, matchItems, restoreSecrets } from "./secrets";
import { issueText, placeOf, recordErrors, REENTER } from "./checkSettings";
import { issuesText, type SettingsIssue } from "./issues";
import { translator } from "@/i18n";

function nodeName(n: unknown): string | undefined {
  if (isMap(n)) {
    const v = n.get("name");
    return typeof v === "string" ? v : undefined;
  }
  return undefined;
}

/**
 * Build a node for `value`, reusing `old` where possible so that comments and formatting survive.
 * Masks are restored before this runs (patchYaml); one still here had no saved value and stays,
 * for checkWrite to refuse: the value must be typed again, not dropped without a word.
 */
function merge(doc: Document, old: unknown, value: unknown): Node {
  if (Array.isArray(value)) {
    const matches = matchItems(value, isSeq(old) ? old.items : [], nodeName);
    const seq = isSeq(old) ? old : doc.createNode([]);
    seq.items = value.map((v, i) => merge(doc, matches[i], v));
    return seq;
  }

  if (value && typeof value === "object") {
    const map = isMap(old) ? old : doc.createNode({});
    const entries = Object.entries(value).filter(([k]) => !k.startsWith("_"));
    const keep = new Set(entries.map(([k]) => k));
    for (const pair of [...map.items]) {
      const k = isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
      if (!keep.has(k)) map.delete(k);
    }
    for (const [k, v] of entries) {
      if (v === undefined || v === "") {
        map.delete(k);
        continue;
      }
      const prev = map.get(k, true);
      const node = merge(doc, prev, v);
      if (node !== prev) map.set(k, node);
    }
    return map;
  }

  if (isScalar(old)) {
    if (old.value === value) return old;
    const n = doc.createNode(value);
    n.comment = old.comment;
    n.commentBefore = old.commentBefore;
    return n;
  }
  return doc.createNode(value);
}

/** Patch YAML text with new data, keeping comments on unchanged parts. Pure; used by tests. */
export function patchYaml(text: string, data: unknown): string {
  const doc = YAML.parseDocument(text);
  doc.contents = merge(doc, doc.contents, restoreSecrets(data, doc.toJS())) as typeof doc.contents;
  // An item moved to the top keeps its blank-line separator; drop it so the file doesn't start empty.
  const first = isSeq(doc.contents) ? doc.contents.items[0] : undefined;
  if (first && typeof first === "object" && "spaceBefore" in first) first.spaceBefore = false;
  return doc.toString({ lineWidth: 0 });
}

export type WriteCheck = { ok: true; text: string } | { ok: false; error: string; issues: SettingsIssue[] };

/** A refusal: the issues, and in English as one line for clients that read only `error`. */
const refuse = (issues: SettingsIssue[]): WriteCheck => ({ ok: false, error: issuesText(issues, translator("en"), "; "), issues });

/**
 * The text a save of `data` would write to `file`, or why it can't be saved; writes nothing. In
 * order: each new or edited typed record against its definition (checkSettings.ts: integrations,
 * status checks, info widgets), then checkText. An import skips the first: what it converted is
 * incomplete by design (its warnings say what to fill in), and each tile names what its settings
 * lack, as before.
 */
export function checkWrite(file: ConfigFile, data: unknown, { records = true }: { records?: boolean } = {}): WriteCheck {
  readRaw(file); // ensures defaults exist
  const text = fs.readFileSync(filePath(file), "utf8");
  const out = patchYaml(text, data);
  // Compared as written, before the file schema fills in defaults.
  const recordIssues = records ? recordErrors(file, YAML.parse(out) ?? undefined, YAML.parse(text)) : [];
  return recordIssues.length ? refuse(recordIssues) : checkText(file, out);
}

/**
 * Whether `text` may become `file`: YAML the loader reads, no mask nothing could restore (the value
 * must be typed again, not written as asterisks), and the file's schema. What a save and a restore
 * from history both pass.
 */
export function checkText(file: ConfigFile, text: string): WriteCheck {
  let raw: unknown;
  try {
    raw = YAML.parse(text) ?? undefined;
  } catch (e) {
    return refuse([{ where: [], message: (e as Error).message }]);
  }
  const masked = maskedPaths(raw).map((p) => ({ ...placeOf(file, raw, p.split(".")), message: REENTER }));
  if (masked.length) return refuse(masked);
  const parsed = configFiles[file].safeParse(raw);
  if (!parsed.success) return refuse(parsed.error.issues.map((i) => ({ ...placeOf(file, raw, i.path), message: issueText(i, raw) })));
  return { ok: true, text };
}

/** Replace `file` with text checkWrite or checkText gave (atomically: a reader sees the old file or the new one). */
export function commitWrite(file: ConfigFile, text: string): void {
  const p = filePath(file);
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, p);
  invalidate();
}

export function writeConfig(file: ConfigFile, data: unknown): { ok: true } | { ok: false; error: string; issues: SettingsIssue[] } {
  const checked = checkWrite(file, data);
  if (!checked.ok) return checked;
  commitWrite(file, checked.text);
  return { ok: true };
}
