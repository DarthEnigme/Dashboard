import type { DatabaseSync } from "node:sqlite";

/** Schema step 9: Tasks: the day each task was last reminded about, so reminders go out at most once a day per task. */
export function taskReminded(d: DatabaseSync) {
  d.exec(`
    -- Local day (YYYY-MM-DD) of the last reminder sent to the alert channels; NULL: never.
    ALTER TABLE tasks ADD COLUMN reminded_on TEXT;
    -- The once-only reminder marks it replaces.
    DELETE FROM app_meta WHERE key LIKE 'task-due:%' OR key LIKE 'task-overdue:%';
  `);
}
