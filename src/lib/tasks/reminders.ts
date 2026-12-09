import { transaction } from "../db";
import { configuredChannels, sendNotice, type Notice } from "../alerts";
import { loadConfig } from "../config/load";
import { localDay } from "../day";
import { daysLeft, dueLimit } from "./due";
import { taskHref } from "./links";
import { dueToRemind } from "./read";
import { run } from "./sql";
import type { DueTask } from "./types";

const when = (left: number) => (left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`);

/** How one task reads in a reminder. */
const line = (t: DueTask, today: string) =>
  t.overdue ? `“${t.title}” (${t.board}) is overdue: it was due ${t.due}.` : `“${t.title}” (${t.board}) is due ${when(daysLeft(t.due, today))} (${t.due}).`;

/** One notice for every task to remind about; `due` comes soonest first, so overdue ones lead. */
export function reminder(due: readonly DueTask[], today: string): Notice {
  const overdue = due.filter((t) => t.overdue).length;
  const common = { kind: "task", level: overdue ? "warn" : "info", tasks: due.length, overdue } as const;
  if (due.length === 1) {
    const [t] = due;
    return { ...common, message: `The task ${line(t, today)}`, url: taskHref(t), task: t.title, board: t.board, due: t.due };
  }
  return { ...common, message: [`${due.length} tasks need attention:`, ...due.map((t) => `• ${line(t, today)}`)].join("\n"), url: "/tasks" };
}

/**
 * Hourly: tell the alert channels about due and overdue tasks, for the boards that asked for it. Each
 * task is reminded about at most once a day, every day until it is finished, in one message per run.
 * Once any channel has taken it, it counts as sent; when none did, the next run tries again.
 */
export async function taskReminderJob(now = new Date()) {
  const { settings } = loadConfig();
  const channels = configuredChannels(settings.alerts).length;
  if (!channels) return;
  const today = localDay(now);
  const due = dueToRemind(dueLimit(now, settings.tasks.dueSoonDays), today);
  if (!due.length) return;
  const errors = await sendNotice(settings.alerts, reminder(due, today));
  if (errors.length) console.warn(`[nanodash] task reminder failed: ${errors.join("; ")}`);
  if (errors.length >= channels) return;
  transaction(() => {
    for (const t of due) run("UPDATE tasks SET reminded_on = ? WHERE id = ?", today, t.id);
  });
}
