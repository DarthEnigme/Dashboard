import fs from "node:fs";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { MASK } from "@/lib/config/schema";
import { filePath, invalidate, readRaw } from "@/lib/config/load";
import { maskRaw } from "@/lib/config/sanitize";
import { REENTER } from "@/lib/config/checkSettings";
import { keepOrigins, markOrigins, ORIG, restoreSecrets, stripMeta } from "@/lib/config/secrets";
import { checkWrite, patchYaml, writeConfig } from "@/lib/config/write";

// Items without a name (info widgets, calendar sources) are matched to the saved ones by where the
// editor loaded them from (their origin), so a reorder or a delete never hands one item's secret
// to another of the same type and host.

type Obj = Record<string, unknown>;

const setFile = (f: "services" | "widgets", text: string) => {
  readRaw(f);
  fs.writeFileSync(filePath(f), text, "utf8");
  invalidate();
};
const fileText = (f: "services" | "widgets") => fs.readFileSync(filePath(f), "utf8");

/** What the editor holds after loading a file: secrets masked, each list item marked with its origin. */
const load = <T,>(file: "services" | "widgets", text: string) => markOrigins(maskRaw(file, YAML.parse(text))) as T;

describe("nameless info widgets keep their own secrets", () => {
  const saved = [
    { type: "prometheus", url: "http://prom:9090", label: "A", token: "tokA" },
    { type: "prometheus", url: "http://prom:9090", label: "B", token: "tokB" },
  ];
  const text = YAML.stringify(saved).replace("token: tokA", "token: tokA # tenant A");
  const tokens = (items: unknown) => (items as Obj[]).map((w) => `${w.label}:${w.token}`);

  it("are swapped with their tokens", () => {
    const [a, b] = load<Obj[]>("widgets", text);
    expect([a.token, b.token]).toEqual([MASK, MASK]);
    const swapped = [b, a];
    expect(tokens(restoreSecrets(swapped, saved))).toEqual(["B:tokB", "A:tokA"]);
    const out = patchYaml(text, swapped);
    expect(tokens(YAML.parse(out))).toEqual(["B:tokB", "A:tokA"]);
    // The YAML writer pairs them the same way: A's comment moves with A.
    expect(out).toContain("label: A\n  token: tokA # tenant A");
    expect(out).not.toContain(ORIG);

    setFile("widgets", text);
    expect(writeConfig("widgets", swapped)).toEqual({ ok: true });
    expect(tokens(YAML.parse(fileText("widgets")))).toEqual(["B:tokB", "A:tokA"]);
  });

  it("deleting A leaves B its own token", () => {
    const [, b] = load<Obj[]>("widgets", text);
    expect(tokens(restoreSecrets([b], saved))).toEqual(["B:tokB"]);
    expect(tokens(YAML.parse(patchYaml(text, [b])))).toEqual(["B:tokB"]);
  });

  it("a new masked item doesn't take a deleted item's token: it must be typed again", () => {
    const [, b] = load<Obj[]>("widgets", text);
    const next = [b, { type: "prometheus", url: "http://prom:9090", label: "C", token: MASK }];
    expect(tokens(restoreSecrets(next, saved))).toEqual(["B:tokB", `C:${MASK}`]);
    setFile("widgets", text);
    const r = checkWrite("widgets", next);
    expect(r).toMatchObject({ ok: false, error: `Prometheus stats › Bearer token: ${REENTER}` });
  });

  it("a token never follows its item to another host, nor passes to a neighbour", () => {
    const [a, b] = load<Obj[]>("widgets", text);
    const out = restoreSecrets([b, { ...a, url: "http://evil:9090" }], saved);
    expect(tokens(out)).toEqual(["B:tokB", `A:${MASK}`]);
  });

  it("a client without origins is matched as before (by position, same type and host)", () => {
    const masked = maskRaw("widgets", saved) as Obj[];
    expect(tokens(restoreSecrets(masked, saved))).toEqual(["A:tokA", "B:tokB"]);
  });
});

describe("calendar sources keep their own keys", () => {
  const sources = [
    { type: "sonarr", url: "http://sonarr:8989/a", key: "keyA" },
    { type: "sonarr", url: "http://sonarr:8989/b", key: "keyB" },
  ];
  const text = YAML.stringify([{ name: "Media", services: [{ name: "Cal", widget: { type: "calendar", sources } }] }]);
  type Groups = { name: string; services: { name: string; widget: { type: string; sources: Obj[] } }[] }[];
  const withSources = (groups: Groups, next: Obj[]) => [{ ...groups[0], services: [{ ...groups[0].services[0], widget: { ...groups[0].services[0].widget, sources: next } }] }];
  const keys = (groups: unknown) => (groups as Groups)[0].services[0].widget.sources.map((s) => `${String(s.url).slice(-1)}:${s.key}`);

  it("are swapped with their keys", () => {
    const groups = load<Groups>("services", text);
    const [a, b] = groups[0].services[0].widget.sources;
    expect(a.key).toBe(MASK);
    const next = withSources(groups, [b, a]);
    expect(keys(restoreSecrets(next, YAML.parse(text)))).toEqual(["b:keyB", "a:keyA"]);
    expect(keys(YAML.parse(patchYaml(text, next)))).toEqual(["b:keyB", "a:keyA"]);
  });

  it("deleting A leaves B its own key; a new masked source must be typed again", () => {
    const groups = load<Groups>("services", text);
    const [, b] = groups[0].services[0].widget.sources;
    expect(keys(YAML.parse(patchYaml(text, withSources(groups, [b]))))).toEqual(["b:keyB"]);

    const next = withSources(groups, [b, { type: "sonarr", url: "http://sonarr:8989/c", key: MASK }]);
    expect(keys(restoreSecrets(next, YAML.parse(text)))).toEqual(["b:keyB", `c:${MASK}`]);
    setFile("services", text);
    const r = checkWrite("services", next);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("keyA");
  });

  it("edited as YAML text, two sources that differ only in their key: deleting the first never hands its key on", () => {
    const twins = [
      { type: "sonarr", url: "http://sonarr:8989/x", key: "keyA" },
      { type: "sonarr", url: "http://sonarr:8989/x", key: "keyB" },
    ];
    const twinText = YAML.stringify([{ name: "Media", services: [{ name: "Cal", widget: { type: "calendar", sources: twins } }] }]);
    const groups = load<Groups>("services", twinText);
    const loaded = groups[0].services[0].widget.sources;
    // Both lines read the same in the text (the keys are masked): delete one of them.
    const edited = keepOrigins(loaded, YAML.parse(YAML.stringify(stripMeta(loaded.slice(1))))) as Obj[];
    expect(edited.map((s) => s[ORIG])).toEqual([null]);
    setFile("services", twinText);
    const r = checkWrite("services", withSources(groups, edited));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("keyA");
    // Moved or left in place with nothing deleted, they keep their own keys.
    const same = keepOrigins(loaded, YAML.parse(YAML.stringify(stripMeta(loaded)))) as Obj[];
    expect(same.map((s) => s[ORIG])).toEqual([0, 1]);
  });
});

describe("the editor's origin marks", () => {
  it("mark each list item with its name, else its index, at any depth", () => {
    let n = 0;
    const marked = markOrigins(
      { list: [{ name: "G", services: [{ name: "S", widget: { sources: [{ type: "ical" }, { type: "sonarr", name: "N" }] } }] }, { type: "x" }, "plain"] },
      () => `k${++n}`,
    );
    expect(marked).toEqual({
      list: [
        { name: "G", _orig: "G", _key: expect.any(String), services: [{ name: "S", _orig: "S", _key: expect.any(String), widget: { sources: [{ type: "ical", _orig: 0, _key: expect.any(String) }, { type: "sonarr", name: "N", _orig: "N", _key: expect.any(String) }] } }] },
        { type: "x", _orig: 1, _key: expect.any(String) },
        "plain",
      ],
    });
  });

  it("are renewed after a save, keeping React keys", () => {
    const loaded = markOrigins([{ type: "a" }, { type: "b" }], () => "k");
    const saved = markOrigins([loaded[1], { ...loaded[0], name: "Now named" }], () => "new");
    expect(saved).toEqual([
      { type: "b", _orig: 0, _key: "k" },
      { type: "a", name: "Now named", _orig: "Now named", _key: "k" },
    ]);
  });

  it("are hidden from YAML text and kept through its edits", () => {
    const before = markOrigins([{ type: "sonarr", url: "u1" }, { type: "sonarr", url: "u2" }, { type: "sonarr", url: "u3" }]) as Obj[];
    expect(stripMeta(before)).toEqual([{ type: "sonarr", url: "u1" }, { type: "sonarr", url: "u2" }, { type: "sonarr", url: "u3" }]);
    // Lines moved: each item is still the same one.
    const moved = keepOrigins(before, [{ type: "sonarr", url: "u3" }, { type: "sonarr", url: "u1" }, { type: "sonarr", url: "u2" }]) as Obj[];
    expect(moved.map((s) => s[ORIG])).toEqual([2, 0, 1]);
    // An item edited in place, nothing added or removed: still the one at its place.
    const edited = keepOrigins(before, [{ type: "sonarr", url: "u1" }, { type: "sonarr", url: "u2-edited" }, { type: "sonarr", url: "u3" }]) as Obj[];
    expect(edited.map((s) => s[ORIG])).toEqual([0, 1, 2]);
    // One deleted, one added: the new one has no origin, so it can't take the deleted one's secret.
    const replaced = keepOrigins(before, [{ type: "sonarr", url: "u2" }, { type: "sonarr", url: "new" }]) as Obj[];
    expect(replaced.map((s) => s[ORIG])).toEqual([1, null]);
    expect(keepOrigins(before, undefined)).toBeUndefined();
    expect(keepOrigins({ a: 1 }, { a: 2 })).toEqual({ a: 2 });
  });
});
