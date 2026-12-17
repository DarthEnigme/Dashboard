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
