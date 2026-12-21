import { RequestError } from "@/lib/fetcher";
import type { ConfigFile } from "./schema";

export type ConfigHashes = Partial<Record<ConfigFile, string>>;
export type Choice = "overwrite" | "reload" | "cancel";

interface Deps {
  /** Write the file, if it is still at version `base`; answers its new version. */
  put(file: ConfigFile, data: unknown, base: string | undefined): Promise<{ hash: string }>;
  /** The file has newer changes: what now? */
  ask(file: ConfigFile): Promise<Choice>;
  /** Load the files again; calls `opened`. */
  reload(): Promise<void>;
  t(text: string): string;
}

/**
 * Saves config files without undoing someone else's work: each save names the version it was made
 * from. Saves go out one at a time, so quick ones build on each other; `save` throws unless the
 * change was written.
 */
export function configSaver(deps: Deps, hashes: ConfigHashes = {}) {
  let queue: Promise<unknown> = Promise.resolve();
  let loads = 0;

  const write = async (file: ConfigFile, data: unknown, madeAt: number) => {
    for (;;) {
      // Made before the files were loaded again, so without what that brought in.
      if (madeAt !== loads) throw new Error(deps.t("Loaded the newer version. Your change wasn't saved."));
      try {
        const { hash } = await deps.put(file, data, hashes[file]);
        hashes = { ...hashes, [file]: hash };
        return;
      } catch (e) {
        if (!(e instanceof RequestError) || e.status !== 409) throw e;
        const choice = await deps.ask(file);
        if (choice === "cancel") throw new Error(deps.t("Not saved: the file has newer changes."));
        if (choice === "reload") {
          loads++;
          await deps.reload();
        } else {
          // Overwrite the version just refused, not one that is newer still.
          hashes = { ...hashes, [file]: e.hash };
        }
      }
    }
  };

  return {
    save(file: ConfigFile, data: unknown): Promise<void> {
      const madeAt = loads;
      const run = queue.then(() => write(file, data, madeAt));
      queue = run.catch(() => {});
      return run;
    },
    /** The versions of the files the page now shows. */
    opened: (h: ConfigHashes) => void (hashes = h),
    hashOf: (file: ConfigFile) => hashes[file],
  };
}
