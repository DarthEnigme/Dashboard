/** When a task counts as late or close. Pure, so the store, the reminders and the page share one rule. */
import { localDay } from "../day";

export const DAY = 86_400_000;

/** Past its due date and still open. Days are YYYY-MM-DD, so they compare as text. */
export const isOverdue = (due: string | null, completedAt: number | null, today: string) => due !== null && completedAt === null && due < today;

/** The last day that still counts as "due soon", `days` after today. */
export const dueLimit = (now: Date, days: number) => localDay(new Date(now.getTime() + days * DAY));

/** Whole days from `today` to `due` (negative when late). */
export const daysLeft = (due: string, today: string) => Math.round((Date.parse(due) - Date.parse(today)) / DAY);
