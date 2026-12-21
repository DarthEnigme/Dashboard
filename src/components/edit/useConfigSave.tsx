"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { sendJson } from "@/lib/fetcher";
import { configSaver, type Choice, type ConfigHashes } from "@/lib/config/saver";
import type { ConfigFile } from "@/lib/config/schema";
import { useT } from "@/i18n/client";
import { Dialog } from "./Dialog";

export type { ConfigHashes };

/** configSaver for a page: `dialog` asks what to do when a file has newer changes (another tab, a hand edit). */
export function useConfigSave(reload: () => Promise<void>, initial?: ConfigHashes) {
  const t = useT();
  const [asking, setAsking] = useState<{ file: ConfigFile; answer: (c: Choice) => void }>();
  const latest = useRef({ reload, t });
  latest.current = { reload, t };
  const [saver] = useState(() =>
    configSaver(
      {
        put: (file, data, base) => sendJson("/api/config", "PUT", { file, data, base }),
        ask: (file) => new Promise<Choice>((answer) => setAsking({ file, answer })).finally(() => setAsking(undefined)),
        reload: () => latest.current.reload(),
        t: (text) => latest.current.t(text),
      },
      initial,
    ),
  );

  const dialog = asking && (
    <Dialog title={t("This file has newer changes")} submitLabel={t("Overwrite")} onSubmit={() => asking.answer("overwrite")} onClose={() => asking.answer("cancel")}>
      <p className="text-sm">{t("{file}.yaml changed after you opened it, in another tab or by hand. Overwriting replaces those changes; the replaced version stays in History.", { file: asking.file })}</p>
      <button type="button" onClick={() => asking.answer("reload")} className="flex w-fit items-center gap-1.5 rounded-full bg-chip px-4 py-2 text-sm hover:bg-hover">
        <RefreshCw className="h-4 w-4" /> {t("Load the newer version")}
      </button>
    </Dialog>
  );
  return { ...saver, dialog };
}
