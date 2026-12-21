import { loadConfig } from "@/lib/config/load";
import { savedStatus, type UpdateStatus } from "@/lib/update/check";
import { preflight, updateHistory, updateProgress } from "@/lib/update/apply";

/** Everything the Updates panel shows. */
export async function fullStatus(status?: UpdateStatus) {
  const cfg = loadConfig().settings.updates;
  const pf = await preflight(cfg);
  return {
    ...(status ?? savedStatus(cfg)),
    settings: { check: cfg.check, auto: cfg.auto, window: cfg.window },
    progress: updateProgress(),
    history: updateHistory(),
    preflight: { canApply: pf.canApply, reason: pf.reason, container: pf.container, image: pf.image },
  };
}

export type FullStatus = Awaited<ReturnType<typeof fullStatus>>;
