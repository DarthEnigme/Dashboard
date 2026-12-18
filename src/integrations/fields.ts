// One field of a form (integration settings, settings pages, finance dialogs…). Client-safe.
export interface FieldSpec {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  /**
   * "list": comma-separated strings. "yaml": nested values (objects, arrays) edited as YAML.
   * "textarea": multi-line text. "image": a URL, or a file uploaded to `upload`.
   */
  kind?: "text" | "number" | "boolean" | "select" | "color" | "list" | "yaml" | "range" | "textarea" | "image" | "audience";
  /** "image" only: endpoint taking a multipart `file` and answering { url }. */
  upload?: string;
  options?: string[];
  /** "range" only. */
  min?: number;
  max?: number;
  step?: number;
  /** "range" only: words that also stand for a value (the glow's old none / subtle / strong). */
  aliases?: Record<string, number>;
  required?: boolean;
  help?: string;
  /** Value when the key is absent; a value equal to it is removed from the YAML. */
  default?: boolean;
}

/** Read "a.b" from an object. */
export function getPath(o: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);
}

/**
 * The first `required` field left empty in `value` (keys may be dot paths): what a form names
 * before it saves. A masked secret counts as filled; the server says when it must be typed again.
 */
export const missingField = (fields: readonly FieldSpec[], value: Record<string, unknown>): FieldSpec | undefined =>
  fields.find((f) => f.required && (getPath(value, f.key) ?? "") === "");
