import { describe, expect, it } from "vitest";
import { configSaver, type Choice } from "@/lib/config/saver";
import { RequestError } from "@/lib/fetcher";

/** A file on a server, at version v<n>, and a page that opened it at v1. */
function setup(choice: Choice) {
  const file = { version: 1, data: "opened" as unknown };
  const saver = configSaver(
    {
      put: async (_f, data, base) => {
        if (base !== `v${file.version}`) throw new RequestError("changed", undefined, 409, `v${file.version}`);
        file.data = data;
        return { hash: `v${++file.version}` };
      },
      ask: async () => choice,
      reload: async () => saver.opened({ services: `v${file.version}` }),
      t: (s) => s,
    },
    { services: "v1" },
  );
  const byHand = () => Object.assign(file, { version: file.version + 1, data: "by hand" });
  return { file, saver, byHand };
}

describe("saving config files", () => {
  it("lets quick saves build on each other", async () => {
    const { file, saver } = setup("cancel");
    await Promise.all([saver.save("services", "a"), saver.save("services", "b")]);
    expect(file.data).toBe("b");
  });

  it("after loading the newer version, drops saves still in line: they were made without it", async () => {
    const { file, saver, byHand } = setup("reload");
    byHand();
    const results = await Promise.allSettled([saver.save("services", "a"), saver.save("services", "b")]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(file.data).toBe("by hand");
    await saver.save("services", "c");
    expect(file.data).toBe("c");
  });

  it("overwrites or keeps the file as asked", async () => {
    const over = setup("overwrite");
    over.byHand();
    await over.saver.save("services", "mine");
    expect(over.file.data).toBe("mine");
    const keep = setup("cancel");
    keep.byHand();
    await expect(keep.saver.save("services", "mine")).rejects.toThrow("newer changes");
    expect(keep.file.data).toBe("by hand");
  });
});
