import type { DatabaseSync } from "node:sqlite";
import { baseline } from "./001-baseline";
import { tasksAndStocks } from "./002-tasks-and-stocks";
import { taskProjects } from "./003-task-projects";
import { stockAlertsAndBrokers } from "./004-stock-alerts-and-brokers";
import { brokerSyncState } from "./005-broker-sync-state";
import { recurringChecklistsTargets } from "./006-recurring-checklists-targets";
import { tokenScopes } from "./007-token-scopes";
import { oauth } from "./008-oauth";
import { taskReminded } from "./009-task-reminded";
import { metricsAndPingsByTime } from "./010-metrics-and-pings-by-time";

/**
 * Schema steps, in order: step i brings the database from user_version i to i + 1, in one transaction.
 * Never change a released step (installs that ran it won't run it again): add a new one at the end,
 * in its own numbered file, so two branches taking the same number meet as a merge conflict here.
 */
export const MIGRATIONS: ((d: DatabaseSync) => void)[] = [
  // 1: everything up to 0.5.11. Idempotent, so databases made before versioning pass through it.
  baseline,
  // 2: the Tasks and Stocks apps.
  tasksAndStocks,
  // 3: Tasks: lanes, dependencies, project mode and reminders.
  taskProjects,
  // 4: Stocks: alerts, broker connections, logos, and ids that keep imports from doubling.
  stockAlertsAndBrokers,
  // 5: Stocks: a broker sync's progress kept in the database.
  brokerSyncState,
  // 6: Tasks: repeating, checklists, links to services. Stocks: target weights.
  recurringChecklistsTargets,
  // 7: API tokens get a scope (metrics, or a person's task boards over MCP).
  tokenScopes,
  // 8: OAuth for MCP clients: registered clients and one-time codes.
  oauth,
  // 9: Tasks: the day each task was last reminded about (daily reminders).
  taskReminded,
  // 10: recorded widget numbers (their tables used to be made on first use); checks by time.
  metricsAndPingsByTime,
];
