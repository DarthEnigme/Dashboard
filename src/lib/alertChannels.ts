import type { FieldSpec } from "@/integrations/fields";
import { msg } from "@/i18n";

// The alert channels, one definition each: what the client may know of a channel (its name, its
// Settings form and the settings it needs). Client-safe. How each one sends is in alertSend.ts
// (server only), keyed by the same ids; that registry is typed against this one, so a channel
// can't be listed here without a way to send, or the other way round.

export interface AlertChannelDef<Id extends string = string> {
  id: Id;
  /** Its name on the Settings chip and in stock alerts (translated there), and in errors and metrics (as is). */
  label: string;
  /** Its Settings form; keys are full settings paths ("alerts.discord"). `secret` ones never leave the server. */
  fields: FieldSpec[];
  /** The settings (paths under `alerts`) it needs, all of them set, to be on. */
  requires: readonly string[];
}

const defineAlertChannel = <const Id extends string>(def: AlertChannelDef<Id>) => def;

/** In the order of the Settings chips. */
export const ALERT_CHANNEL_DEFS = [
  defineAlertChannel({
    id: "discord",
    label: "Discord",
    requires: ["discord"],
    fields: [{ key: "alerts.discord", label: msg("Discord webhook URL"), secret: true, placeholder: "https://discord.com/api/webhooks/…" }],
  }),
  defineAlertChannel({
    id: "slack",
    label: "Slack",
    requires: ["slack"],
    fields: [{ key: "alerts.slack", label: msg("Slack webhook URL"), secret: true, placeholder: "https://hooks.slack.com/services/…", help: msg("Slack app → Incoming Webhooks.") }],
  }),
  defineAlertChannel({
    id: "telegram",
    label: "Telegram",
    requires: ["telegramToken", "telegramChat"],
    fields: [
      { key: "alerts.telegramToken", label: msg("Telegram bot token"), secret: true, help: msg("From @BotFather. Send your bot a message first so it may write to you.") },
      { key: "alerts.telegramChat", label: msg("Telegram chat"), placeholder: msg("123456789 or @mychannel"), help: msg("Your user or group id (ask @userinfobot), or a channel the bot is admin of.") },
    ],
  }),
  defineAlertChannel({
    id: "gotify",
    label: "Gotify",
    requires: ["gotify", "gotifyToken"],
    fields: [
      { key: "alerts.gotify", label: msg("Gotify server URL"), placeholder: "https://gotify.example.com" },
      { key: "alerts.gotifyToken", label: msg("Gotify app token"), secret: true, help: msg("Apps → Create application.") },
    ],
  }),
  defineAlertChannel({
    id: "ntfy",
    label: "ntfy",
    requires: ["ntfy"],
    fields: [
      { key: "alerts.ntfy", label: msg("ntfy topic URL"), secret: true, placeholder: "https://ntfy.sh/my-homelab-alerts" },
      { key: "alerts.ntfyToken", label: msg("ntfy access token"), secret: true, help: msg("Only for protected topics.") },
    ],
  }),
  defineAlertChannel({
    id: "email",
    label: msg("Email"),
    // The whole `email` block: the schema itself asks for from and to once there is one.
    requires: ["email.host"],
    fields: [
      { key: "alerts.email.host", label: msg("SMTP server"), placeholder: "smtp.example.com", help: msg("Email alerts. Fill in the server, from and to; the rest as your provider needs.") },
      { key: "alerts.email.port", label: msg("SMTP port"), kind: "number", placeholder: "587", help: msg("587 (STARTTLS) or 465 (TLS).") },
      { key: "alerts.email.user", label: msg("SMTP user") },
      { key: "alerts.email.password", label: msg("SMTP password"), secret: true },
      { key: "alerts.email.from", label: msg("Email from"), placeholder: "page@example.com" },
      { key: "alerts.email.to", label: msg("Email to"), placeholder: "me@example.com, you@example.com" },
    ],
  }),
  defineAlertChannel({
    id: "pushover",
    label: "Pushover",
    requires: ["pushoverToken", "pushoverUser"],
    fields: [
      { key: "alerts.pushoverToken", label: msg("Pushover app token"), secret: true, help: msg("pushover.net → Create an Application.") },
      { key: "alerts.pushoverUser", label: msg("Pushover user key"), secret: true },
    ],
  }),
  defineAlertChannel({
    id: "matrix",
    label: "Matrix",
    requires: ["matrix", "matrixToken", "matrixRoom"],
    fields: [
      { key: "alerts.matrix", label: msg("Matrix homeserver"), placeholder: "https://matrix.org" },
      { key: "alerts.matrixToken", label: msg("Matrix access token"), secret: true, help: msg("Of the account that posts (a bot account is best); it must have joined the room.") },
      { key: "alerts.matrixRoom", label: msg("Matrix room id"), placeholder: "!abcdefg:matrix.org" },
    ],
  }),
  defineAlertChannel({
    id: "webhook",
    label: msg("Webhook"),
    requires: ["webhook"],
    fields: [
      { key: "alerts.webhook", label: msg("Generic webhook URL"), secret: true, placeholder: msg("Home Assistant, n8n…") },
      {
        key: "alerts.webhookBody",
        label: msg("Generic webhook body (JSON)"),
        kind: "textarea",
        placeholder: msg("{\n  \"text\": \"{{message}}\",\n  \"service\": \"{{service}}\",\n  \"level\": \"{{level}}\"\n}"),
        help: msg("Empty sends Dashboard's own JSON. Values are escaped for JSON strings, so keep the quotes around them."),
      },
    ],
  }),
];

export type AlertChannel = (typeof ALERT_CHANNEL_DEFS)[number]["id"];
export const ALERT_CHANNELS: AlertChannel[] = ALERT_CHANNEL_DEFS.map((c) => c.id);

export const alertChannel = (id: string) => ALERT_CHANNEL_DEFS.find((c) => c.id === id);
export const isAlertChannel = (id: string): id is AlertChannel => alertChannel(id) !== undefined;

/** Whether `channel` has every setting it needs; `has(path)` says if `alerts.<path>` is filled in. */
export const channelReady = (channel: AlertChannelDef, has: (path: string) => boolean) => channel.requires.every(has);

/** The settings paths of every secret channel field ("alerts.discord"…), for masking (lib/config/schema.ts). */
export const ALERT_SECRET_KEYS = ALERT_CHANNEL_DEFS.flatMap((c) => c.fields.filter((f) => f.secret).map((f) => f.key));
