/**
 * Background jobs (syncs, reminders, backups, history upkeep), on their own timer: beside the
 * monitor's checks, so a slow job never holds up outage detection. Jobs don't affect each other
 * either: each runs on its own, never twice at once, and a failure is logged and tried at its next turn.
 */

const TICK = 15_000;
const HOUR = 3_600_000;

interface Job {
  due: (now: number, last: number) => boolean;
  run: () => Promise<unknown>;
  last: number;
  running?: Promise<void>;
}

// The instrumentation and the routes may each load this module: one list and one timer per process.
const g = globalThis as typeof globalThis & { __dashboardJobs?: { jobs: Job[]; timer?: NodeJS.Timeout } };
const state = (g.__dashboardJobs ??= { jobs: [] });

/** Start every job that is due and not still running; resolves when those have finished (the timer doesn't wait for it). */
export async function runDueJobs(now = Date.now(), jobs: Job[] = state.jobs): Promise<void> {
  const started = jobs
    .filter((j) => !j.running && j.due(now, j.last))
    .map((j) => {
      j.last = now;
      return (j.running = Promise.resolve()
        .then(j.run)
        .then(
          () => {},
          (e) => console.error("[dashboard] background job failed:", e),
        )
        .finally(() => (j.running = undefined)));
    });
  await Promise.all(started);
}

export const hourly = (run: Job["run"]): Job => ({
  // Once per hour of the clock, not an hour after the last run: that drifts, and in time skips an
  // hour, along with whatever was set for it (a nightly backup, the update window).
  due: (now, last) => Math.floor(now / HOUR) !== Math.floor(last / HOUR),
  run,
  last: 0,
});

/** `every` is in ms and read each time, so a settings change applies at once. */
export const periodic = (every: () => number, run: Job["run"]): Job => ({ due: (now, last) => now - last >= every(), run, last: 0 });

function add(job: Job) {
  state.jobs.push(job);
  if (state.timer) return;
  const loop = () => {
    void runDueJobs();
    state.timer = setTimeout(loop, TICK);
    state.timer.unref?.();
  };
  // Let the server finish booting, and the other jobs register, first.
  state.timer = setTimeout(loop, 3000);
  state.timer.unref?.();
}

/** Run a job at start, then once in every hour of the clock. */
export const onHourly = (run: Job["run"]) => add(hourly(run));

/** Run a job at start, then every `every()` ms (no finer than 15 s). */
export const onEvery = (every: () => number, run: Job["run"]) => add(periodic(every, run));
