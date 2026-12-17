import { describe, expect, it } from "vitest";
import YAML from "yaml";
import type { FieldSpec } from "@/integrations/fields";
import { checkFields } from "@/lib/checkFields";
import { maskRaw } from "@/lib/config/sanitize";
import { isSecretKey, MASK } from "@/lib/config/schema";
import { patchYaml } from "@/lib/config/write";

// Typed checks' secret fields (integrations' are checked per definition in integration-contract.test.ts),
// filled with a value the editor must never see.
const secretValue = (owner: string, f: FieldSpec) => (f.kind === "yaml" ? { "X-Token": `S3CRET-${owner}-${f.key}` } : `S3CRET-${owner}-${f.key}`);
const secrets = (owner: string, fields: FieldSpec[]) => Object.fromEntries(fields.filter((f) => f.secret).map((f) => [f.key, secretValue(owner, f)]));

const raw = [
  {
    name: "All",
    services: [
      ...Object.entries(checkFields).map(([type, c]) => ({ name: `c-${type}`, ping: { type, ...secrets(type, c.fields) } })),
    ],
  },
];

describe("check secrets by declaration", () => {
  it("masks every secret field of every check for the editor", () => {
    const masked = maskRaw("services", raw);
    expect(JSON.stringify(masked)).not.toContain("S3CRET");
    expect(JSON.stringify(masked)).toContain(MASK);
  });

  it("keeps the real secrets when the editor saves its masked copy back", () => {
    const saved = YAML.parse(patchYaml(YAML.stringify(raw), maskRaw("services", raw)));
    expect(saved).toEqual(raw);
  });

  it("declares secret every check field whose name says it is one", () => {
    // A declared field decides on its own: one named like a secret but not marked would reach the editor.
    const unmarked = Object.entries(checkFields).flatMap(([t, c]) => c.fields.filter((f) => isSecretKey(f.key) && !f.secret).map((f) => `${t}.${f.key}`));
    expect(unmarked).toEqual([]);
  });

  it("falls back to secret-looking names for unknown types and nested values", () => {
    const [g] = maskRaw("services", [
      {
        name: "G",
        services: [
          { name: "X", widget: { type: "not-a-type", apikey: "S3CRET", url: "http://x" } },
          { name: "C", widget: { type: "calendar", sources: [{ type: "sonarr", url: "http://s", key: "S3CRET" }] } },
        ],
      },
    ]) as { services: { widget: Record<string, unknown> }[] }[];
    expect(JSON.stringify(g)).not.toContain("S3CRET");
    expect(g.services[0].widget.url).toBe("http://x");
  });
});
