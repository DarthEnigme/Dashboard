"use client";

import { useCallback, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { RequestError, sendJson } from "@/lib/fetcher";
import type { ConfigFile } from "@/lib/config/schema";
import { useT } from "@/i18n/client";
import { Dialog } from "./Dialog";

export type ConfigHashes = Partial<Record<ConfigFile, string>>;
type Choice = "overwrite" | "reload" | "cancel";

/**
 * Saves config files without undoing someone else's work: each save names the version it was made
 * from (`opened`, from what the page loaded). When the file has changed since (another tab, a hand
 * edit), `dialog` asks whether to load the newer version (`reload`) or overwrite it; `save` throws
 * unless the change was written. Saves go out one at a time, so quick ones build on each other.
 */
export function useConfigSave(reload: () => Promise<void>, initial: ConfigHashes = {}) {
  const t = useT();
  const hashes = useRef<ConfigHashes>(initial);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [asking, setAsking] = useState<{ file: ConfigFile; answer: (c: Choice) => void }>();

  const opened = useCallback((h: ConfigHashes) => void (hashes.current = h), []);
  const hashOf = (file: ConfigFile) => hashes.current[file];

  const write = async (file: ConfigFile, data: unknown) => {
    for (;;) {
      try {
        const { hash } = await sendJson<{ hash: string }>("/api/config", "PUT", { file, data, base: hashOf(file) });
        hashes.current = { ...hashes.current, [file]: hash };
        return;
      } catch (e) {
        if (!(e instanceof RequestError) || e.status !== 409) throw e;
        const choice = await new Promise<Choice>((answer) => setAsking({ file, answer }));
        setAsking(undefined);
        if (choice === "cancel") throw new Error(t("Not saved: the file has newer changes."));
        if (choice === "reload") {
          await reload();
          throw new Error(t("Loaded the newer version. Your change wasn't saved."));
        }
        // Overwrite the version just refused, not one that is newer still.
        hashes.current = { ...hashes.current, [file]: e.hash };
      }
    }
  };
  const save = (file: ConfigFile, data: unknown): Promise<void> => {
    const run = queue.current.then(() => write(file, data));
    queue.current = run.catch(() => {});
    return run;
  };

  const dialog = asking && (
    <Dialog title={t("This file has newer changes")} submitLabel={t("Overwrite")} onSubmit={() => asking.answer("overwrite")} onClose={() => asking.answer("cancel")}>
      <p className="text-sm">{t("{file}.yaml changed after you opened it, in another tab or by hand. Overwriting replaces those changes; the replaced version stays in History.", { file: asking.file })}</p>
      <button type="button" onClick={() => asking.answer("reload")} className="flex w-fit items-center gap-1.5 rounded-full bg-chip px-4 py-2 text-sm hover:bg-hover">
        <RefreshCw className="h-4 w-4" /> {t("Load the newer version")}
      </button>
    </Dialog>
  );
  return { save, opened, hashOf, dialog };
}
