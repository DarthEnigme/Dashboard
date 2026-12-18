import { describe, expect, it } from "vitest";
import { maskRaw } from "@/lib/config/sanitize";

// What no form describes is masked by its name (SECRET_KEYS). Declared secrets are checked per
// definition: integration-contract, info-widget-contract and check-contract tests.

describe("secrets by name", () => {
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
