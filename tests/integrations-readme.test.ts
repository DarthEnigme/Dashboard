import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { integrationList } from "@/integrations";
import type { Integration } from "@/integrations/types";

// The README's integrations table is generated from the registry. `npm run readme:integrations`
// rewrites it (npm names the script in npm_lifecycle_event); a plain test run fails when it is stale.

const README = path.join(__dirname, "..", "README.md");
const START = "<!-- integrations:start (generated from src/integrations: npm run readme:integrations) -->";
const END = "<!-- integrations:end -->";

const cell = (s: string) => s.replace(/\|/g, "\\|");
const row = (i: Integration) =>
  `| \`${i.type}\` | ${i.fields.map((f) => `\`${f.key}\``).join(", ")} | ${cell(i.description)}${i.aliases?.length ? ` (also: ${cell(i.aliases.join(", "))})` : ""} | ${i.stability} |`;

const integrationsTable = () =>
  [START, "| type | Fields | Shows | Status |", "| --- | --- | --- | --- |", ...integrationList.map(row), END].join("\n");

describe("README", () => {
  it("lists every integration as the registry describes it", () => {
    const readme = fs.readFileSync(README, "utf8").replace(/\r\n/g, "\n");
    const a = readme.indexOf(START);
    const b = readme.indexOf(END);
    expect(a, "README is missing the integrations table markers").toBeGreaterThan(-1);
    const next = readme.slice(0, a) + integrationsTable() + readme.slice(b + END.length);
    if (process.env.npm_lifecycle_event === "readme:integrations") fs.writeFileSync(README, next);
    else expect(readme, "README's integrations table is stale: run npm run readme:integrations").toBe(next);
  });
});
