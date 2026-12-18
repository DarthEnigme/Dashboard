import { z } from "zod";
import { msg } from "@/i18n";
import { defineInfoWidget } from "./define";

// The info widgets the browser renders on its own (InfoBar.tsx): a form and a schema, no server fetch.

const label = z.string().optional();
const hour12 = z.boolean().optional();
const timezone = z.string().optional();
const timezoneField = { key: "timezone", label: msg("Time zone"), placeholder: msg("Europe/Paris (default: browser)") };
const hour12Field = { key: "hour12", label: msg("12-hour clock"), kind: "boolean" } as const;

export const greeting = defineInfoWidget({
  type: "greeting",
  label: msg("Greeting & clock"),
  schema: z.object({ name: z.string().optional(), hour12, timezone }),
  fields: [{ key: "name", label: msg("Your name"), placeholder: msg("Shown as “Good morning, …”") }, hour12Field, timezoneField],
});

export const clock = defineInfoWidget({
  type: "clock",
  label: msg("Clock & world clocks"),
  schema: z.object({
    timezone,
    /** "Tokyo=Asia/Tokyo" or "Asia/Tokyo", as a list or comma separated (zones.ts). */
    zones: z.union([z.array(z.string()), z.string()]).optional(),
    hour12,
    seconds: z.boolean().optional(),
  }),
  fields: [
    timezoneField,
    { key: "zones", label: msg("Other time zones"), kind: "list", placeholder: "Tokyo=Asia/Tokyo, America/New_York", help: msg("Label=Zone, or just the zone. Comma separated.") },
    hour12Field,
    { key: "seconds", label: msg("Show seconds"), kind: "boolean" },
  ],
});

export const trip = defineInfoWidget({
  type: "trip",
  label: msg("Next trip"),
  schema: z.object({ label }),
  fields: [{ key: "label", label: msg("Label"), placeholder: msg("Next trip") }],
});

export const stocks = defineInfoWidget({
  type: "stocks",
  label: msg("Stock portfolio"),
  schema: z.object({ label }),
  fields: [{ key: "label", label: msg("Label"), placeholder: msg("Portfolio") }],
});

export const tasks = defineInfoWidget({
  type: "tasks",
  label: msg("Tasks due"),
  schema: z.object({ label }),
  fields: [{ key: "label", label: msg("Label"), placeholder: msg("Tasks") }],
});

export const status = defineInfoWidget({
  type: "status",
  label: msg("Services up / down"),
  schema: z.object({}),
  fields: [],
});

export const finance = defineInfoWidget({
  type: "finance",
  label: msg("Finance this month"),
  schema: z.object({
    /** Any of spent, income, net, balance, budgets (default: spent, income, budgets). */
    show: z.array(z.string()).optional(),
    currency: z.string().optional(),
  }),
  fields: [
    { key: "show", label: msg("Show"), kind: "list", placeholder: "spent, income, budgets", help: msg("Any of: spent, income, net, balance, budgets.") },
    { key: "currency", label: msg("Currency"), placeholder: msg("EUR (default: the finance currency)") },
  ],
});
