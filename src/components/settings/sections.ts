import { Activity, Archive, ArrowUpCircle, Container, FileText, LayoutGrid, Palette, Plane, PiggyBank, Puzzle, RefreshCw, Settings2, Users, type LucideIcon } from "lucide-react";
import { cardStyleSettings, modes, themeIds } from "@/lib/config/schema";
import { GLOW_ALIASES } from "@/lib/theme";
import { fontIds } from "@/lib/fonts";
import type { FieldSpec } from "@/integrations/fields";
import { msg } from "@/i18n";

const ALERT_VARS = "{{service}}, {{status}}, {{reason}}, {{duration}}, {{since}}, {{url}}, {{message}}, {{level}}, {{time}}";

/** Panels with their own UI next to (or instead of) the fields. */
export type SectionExtra = "testAlert" | "users" | "backup" | "themes" | "updates" | "integrations";

export interface Section {
  id: string;
  label: string;
  icon: LucideIcon;
  description: string;
  fields: FieldSpec[];
  /** Sub-headings shown before a field (by key); `id` is also a deep link (/settings#background). */
  headings?: Record<string, { id: string; label: string }>;
  /** Settings edited by the section's own panel (not a field), counted for unsaved changes and problems. */
  extraKeys?: string[];
  extra?: SectionExtra;
}

/** Alert channels, one chip each in Settings → Monitoring & alerts; "messages" holds the templates. */
export interface AlertChannel {
  id: string;
  label: string;
  fields: FieldSpec[];
}

export const alertChannels: AlertChannel[] = [
  {
    id: "discord",
    label: "Discord",
    fields: [
      { key: "alerts.discord", label: msg("Discord webhook URL"), secret: true, placeholder: "https://discord.com/api/webhooks/…" },
    ],
  },
  {
    id: "slack",
    label: "Slack",
    fields: [
      { key: "alerts.slack", label: msg("Slack webhook URL"), secret: true, placeholder: "https://hooks.slack.com/services/…", help: msg("Slack app → Incoming Webhooks.") },
    ],
  },
  {
    id: "telegram",
    label: "Telegram",
    fields: [
      { key: "alerts.telegramToken", label: msg("Telegram bot token"), secret: true, help: msg("From @BotFather. Send your bot a message first so it may write to you.") },
      { key: "alerts.telegramChat", label: msg("Telegram chat"), placeholder: msg("123456789 or @mychannel"), help: msg("Your user or group id (ask @userinfobot), or a channel the bot is admin of.") },
    ],
  },
  {
    id: "gotify",
    label: "Gotify",
    fields: [
      { key: "alerts.gotify", label: msg("Gotify server URL"), placeholder: "https://gotify.example.com" },
      { key: "alerts.gotifyToken", label: msg("Gotify app token"), secret: true, help: msg("Apps → Create application.") },
    ],
  },
  {
    id: "ntfy",
    label: "ntfy",
    fields: [
      { key: "alerts.ntfy", label: msg("ntfy topic URL"), secret: true, placeholder: "https://ntfy.sh/my-homelab-alerts" },
      { key: "alerts.ntfyToken", label: msg("ntfy access token"), secret: true, help: msg("Only for protected topics.") },
    ],
  },
  {
    id: "email",
    label: msg("Email"),
    fields: [
      { key: "alerts.email.host", label: msg("SMTP server"), placeholder: "smtp.example.com", help: msg("Email alerts. Fill in the server, from and to; the rest as your provider needs.") },
      { key: "alerts.email.port", label: msg("SMTP port"), kind: "number", placeholder: "587", help: msg("587 (STARTTLS) or 465 (TLS).") },
      { key: "alerts.email.user", label: msg("SMTP user") },
      { key: "alerts.email.password", label: msg("SMTP password"), secret: true },
      { key: "alerts.email.from", label: msg("Email from"), placeholder: "page@example.com" },
      { key: "alerts.email.to", label: msg("Email to"), placeholder: "me@example.com, you@example.com" },
    ],
  },
  {
    id: "pushover",
    label: "Pushover",
    fields: [
      { key: "alerts.pushoverToken", label: msg("Pushover app token"), secret: true, help: msg("pushover.net → Create an Application.") },
      { key: "alerts.pushoverUser", label: msg("Pushover user key"), secret: true },
    ],
  },
  {
    id: "matrix",
    label: "Matrix",
    fields: [
      { key: "alerts.matrix", label: msg("Matrix homeserver"), placeholder: "https://matrix.org" },
      { key: "alerts.matrixToken", label: msg("Matrix access token"), secret: true, help: msg("Of the account that posts (a bot account is best); it must have joined the room.") },
      { key: "alerts.matrixRoom", label: msg("Matrix room id"), placeholder: "!abcdefg:matrix.org" },
    ],
  },
  {
    id: "webhook",
    label: msg("Webhook"),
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
  },
  {
    id: "messages",
    label: msg("Messages"),
    fields: [
      {
        key: "alerts.messages.down",
        label: msg("Message when a service goes down"),
        kind: "textarea",
        placeholder: msg("🔴 {{service}} is DOWN ({{reason}})\n{{url}}"),
        help: `Empty keeps the built-in text. Variables: ${ALERT_VARS}.`,
      },
      { key: "alerts.messages.up", label: msg("Message when a service is back up"), kind: "textarea", placeholder: msg("🟢 {{service}} is back UP after {{duration}}") },
      {
        key: "alerts.messages.notice",
        label: msg("Message for other notices"),
        kind: "textarea",
        placeholder: msg("[{{level}}] {{message}}"),
        help: msg("Budgets, updates, certificates and thresholds. {{message}} is Dashboard's own text, {{kind}} is budget, update, cert or threshold."),
      },
    ],
  },
];

/** Every field of a section, including those inside its own panel (alert channels), for search. */
export const allFields = (s: Section): FieldSpec[] => (s.id === "monitoring" ? [...s.fields, ...alertChannels.flatMap((c) => c.fields)] : s.fields);

export const sections: Section[] = [
  {
    id: "general",
    label: msg("General"),
    icon: Settings2,
    description: msg("Name of the dashboard and how links open."),
    fields: [
      { key: "title", label: msg("Title"), required: true },
      { key: "language", label: msg("Language"), kind: "select", options: ["auto", "en", "fr"], placeholder: "auto", help: msg("auto follows each visitor's browser. en: English, fr: Français.") },
      { key: "description", label: msg("Subtitle") },
      {
        key: "logo",
        label: msg("Logo"),
        kind: "image",
        upload: "/api/uploads/logos",
        placeholder: "https://… or upload a file",
        help: msg("Next to the title, on the sign-in page, and as the browser and app icon (PNG or JPEG for the icon; square works best). Up to 2 MB."),
      },
      { key: "target", label: msg("Open links in"), kind: "select", options: ["_blank", "_self"], help: msg("_blank opens a new tab.") },
      { key: "tabs", label: msg("Tab order"), kind: "list", placeholder: msg("Home, Media, Infra"), help: msg("Groups pick their tab in the group settings.") },
      {
        key: "apps",
        label: msg("Apps"),
        kind: "list",
        help: msg("A turned-off app keeps its data for a while, with a copy in the backup folder, then it is deleted."),
      },
    ],
  },
  {
    id: "appearance",
    label: msg("Appearance"),
    icon: Palette,
    description: msg("Theme (with its card style, gradient and accent), dark or light mode, and wallpaper. Changes preview immediately; save to keep them."),
    fields: [
      { key: "mode", label: msg("Mode"), kind: "select", options: [...modes], placeholder: "dark", help: msg("Every theme has dark and light panes; system follows your device.") },
      { key: "theme", label: msg("Theme"), kind: "select", options: [...themeIds], required: true, help: msg("Each theme comes with its card style, background gradient and accent.") },
      {
        key: "cardStyle",
        label: msg("Card style"),
        kind: "select",
        options: [...cardStyleSettings],
        placeholder: "theme",
        help: msg("“Theme's” follows the card style the theme brings. A style picked here stays when you pick another theme."),
      },
      {
        key: "font",
        label: msg("Font"),
        kind: "select",
        options: [...fontIds],
        placeholder: "system",
        help: msg("Bundled with Dashboard, so it works offline. system keeps your device's font; atkinson is designed to be easy to read."),
      },
      { key: "accent", label: msg("Accent colour"), kind: "color", placeholder: "theme", help: msg("“theme” uses the theme's own accent; “auto” takes it from the wallpaper. Picking a theme puts it back to “theme”.") },
      {
        key: "glow",
        label: msg("Hover glow"),
        kind: "range",
        min: 0,
        max: 100,
        step: 5,
        placeholder: "50",
        aliases: GLOW_ALIASES,
        help: msg("Edge light that follows the pointer, and an accent glow on hovered cards. 0 turns it off."),
      },
      {
        key: "background.image",
        label: msg("Image"),
        kind: "image",
        upload: "/api/uploads/backgrounds",
        placeholder: "https://… or upload a file",
        help: msg("Shown instead of the theme's gradient. PNG, JPEG, WebP, GIF or AVIF up to 15 MB."),
      },
      { key: "background.brightness", label: msg("Image brightness"), kind: "range", min: 0, max: 1, step: 0.05, placeholder: "0.7" },
      { key: "background.blur", label: msg("Image blur (px)"), kind: "range", min: 0, max: 40, step: 1, placeholder: "0" },
    ],
    headings: { "background.image": { id: "background", label: msg("Background") } },
    extraKeys: ["customThemes"],
    extra: "themes",
  },
  {
    id: "layout",
    label: msg("Layout"),
    icon: LayoutGrid,
    description: msg("Grid and editing."),
    fields: [
      { key: "columns", label: msg("Max columns per group"), kind: "number", help: msg("Empty means fluid. Groups can override it.") },
      { key: "editing", label: msg("Allow editing in the browser"), kind: "boolean", default: true, help: msg("Turning this off also closes this page; turn it back on in settings.yaml.") },
    ],
  },
  {
    id: "refresh",
    label: msg("Refresh"),
    icon: RefreshCw,
    description: msg("How often data is fetched, and live reloading of the config files."),
    fields: [
      { key: "refreshInterval", label: msg("Widget refresh (seconds)"), kind: "number", placeholder: "20", help: msg("At least 5.") },
      { key: "pingInterval", label: msg("Status check interval (seconds)"), kind: "number", placeholder: "30", help: msg("At least 5. Also how often the background monitor checks.") },
      {
        key: "metricsInterval",
        label: msg("History recording interval (seconds)"),
        kind: "number",
        placeholder: "60",
        help: msg("For widgets with “Record history” or thresholds. At least 10, and never more often than the status checks."),
      },
      { key: "liveReload", label: msg("Refresh open dashboards when a config file changes"), kind: "boolean", default: true },
    ],
  },
  {
    id: "monitoring",
    label: msg("Monitoring & alerts"),
    icon: Activity,
    description: msg("Status history and where to send alerts when a service goes down."),
    fields: [
      { key: "history.retentionDays", label: msg("Keep status history (days)"), kind: "number", placeholder: "90" },
      { key: "alerts.threshold", label: msg("Alert after N failed checks"), kind: "number", placeholder: "2" },
      { key: "alerts.certDays", label: msg("Warn about expiring TLS certificates (days before)"), kind: "number", placeholder: "14", help: msg("For services with an HTTPS status check. 0 turns it off.") },
      { key: "inventory.warrantyDays", label: msg("Warn about ending device warranties (days before)"), kind: "number", placeholder: "30", help: msg("For devices in the inventory. 0 turns it off.") },
      { key: "stocks.alertMinutes", label: msg("Check stock alerts every (minutes)"), kind: "number", placeholder: "15", help: msg("Prices from Yahoo Finance are a little delayed: checking more often than every few minutes gains nothing.") },
      { key: "stocks.logoSource", label: msg("Company logos from"), placeholder: "https://example.com/logos/{symbol}.png", help: msg("A URL with {symbol} or {domain} in it. Empty: the icon of the company's website. A logo uploaded for a symbol always comes first.") },
      { key: "stocks.secContact", label: msg("Contact e-mail for the SEC"), placeholder: "you@example.com", help: msg("Investors' holdings come from the SEC, which asks automated tools for a contact e-mail. It is sent to the SEC only.") },
      { key: "tasks.dueSoonDays", label: msg("Tasks count as due soon (days before)"), kind: "number", placeholder: "1", help: msg("For task reminders and the tasks widget. Boards send them to the alert channels only when asked to.") },
      {
        key: "maintenance",
        label: msg("Maintenance windows"),
        kind: "yaml",
        placeholder: msg("- name: Backups\n  days: [sun]          # none = every day\n  from: \"03:00\"\n  to: \"05:00\"\n  services: [infra.nas]   # none = all services\n  note: Weekly snapshots   # for admins\n  publicNote: Weekly maintenance   # shown on the status page"),
        help: msg("Recurring times (server time) for planned work: alerts are held back, outages are recorded as planned and left out of uptime, and the status page shows it. For a one-off, use the wrench on a service's page or in the monitoring panel. To only silence notifications, use the bell."),
      },
      { key: "alerts.title", label: msg("Sender name"), placeholder: "Dashboard", help: msg("Discord username, Gotify and ntfy title, and `title` in the webhook's JSON.") },
    ],
    extraKeys: alertChannels.flatMap((c) => c.fields.map((f) => f.key)),
    extra: "testAlert",
  },
  {
    id: "accounts",
    label: msg("Accounts & sign-in"),
    icon: Users,
    description: msg("Who can see the dashboard and how people sign in."),
    fields: [
      { key: "auth.publicView", label: msg("Anyone can view the dashboard without signing in"), kind: "boolean", default: true },
      { key: "auth.local.enabled", label: msg("Allow username/password sign-in"), kind: "boolean", default: true },
      { key: "auth.defaultRole", label: msg("Role for new accounts"), kind: "select", options: ["user", "admin"] },
      {
        key: "auth.userPermissions",
        label: msg("Every signed-in user may"),
        kind: "list",
        placeholder: msg("finance, travel, watchlist"),
        help: msg("Comma-separated: an app's name in lowercase (finance, travel, watchlist, inventory, notes, tasks, stocks), or actions (start/stop buttons and switches). Empty field = finance, travel, watchlist. Groups below can add more."),
      },
      { key: "auth.baseUrl", label: msg("Public URL (for SSO redirects)"), placeholder: "https://home.example.com" },
      {
        key: "auth.providers",
        label: msg("Single sign-on providers"),
        kind: "yaml",
        placeholder:
          msg("- id: authentik\n  type: oidc          # oidc | google | github\n  name: Authentik\n  issuer: https://auth.example.com/application/o/page/\n  clientId: page\n  clientSecret: \"{{HOMEPAGE_VAR_OIDC_SECRET}}\"\n  signup: false       # only existing accounts may sign in\n  adminGroup: admins"),
        help: msg("Callback URL: <public URL>/api/auth/oauth/<id>/callback"),
      },
      {
        key: "auth.ldap",
        label: "LDAP",
        kind: "yaml",
        placeholder:
          msg("enabled: true\nurl: ldap://lldap:3890\nbindDN: uid=admin,ou=people,dc=example,dc=com\nbindPassword: \"{{HOMEPAGE_VAR_LDAP_PASSWORD}}\"\nbaseDN: ou=people,dc=example,dc=com\nuserFilter: (uid={{username}})\nadminGroup: cn=admins,ou=groups,dc=example,dc=com"),
      },
      {
        key: "auth.proxy",
        label: msg("Reverse-proxy sign-in (forward auth)"),
        kind: "yaml",
        placeholder: msg("enabled: true\nsecret: \"{{HOMEPAGE_VAR_PROXY_SECRET}}\"   # sent by the proxy as X-Page-Proxy-Secret\nadminGroup: admins"),
      },
    ],
    extra: "users",
  },
  {
    id: "docker",
    label: msg("Docker"),
    icon: Container,
    description: msg("Build services from container labels."),
    fields: [
      { key: "docker.discovery", label: msg("Discover services from Docker labels"), kind: "boolean" },
      { key: "docker.hosts", label: msg("Docker hosts"), kind: "yaml", placeholder: msg("- name: local\n- name: nas\n  host: tcp://192.168.1.10:2375") },
    ],
  },
  {
    id: "integrations",
    label: msg("Integrations"),
    icon: Puzzle,
    description: msg("Every integration by category: what its tile shows, how many of your services use it, the Docker images it recognises and its docs."),
    fields: [],
    extra: "integrations",
  },
  {
    id: "travel",
    label: msg("Travel"),
    icon: Plane,
    description: msg("Colours of the travel map."),
    fields: [
      { key: "travel.visitedColor", label: msg("Visited"), kind: "color", placeholder: "accent", help: msg("Type “accent” to follow the accent colour.") },
      { key: "travel.livedColor", label: msg("Lived"), kind: "color", placeholder: "accent" },
      { key: "travel.wantColor", label: msg("Want to go"), kind: "color", placeholder: "#f59e0b" },
    ],
  },
  {
    id: "finance",
    label: msg("Finance"),
    icon: PiggyBank,
    description: msg("The built-in finance tracker."),
    fields: [
      { key: "finance.currency", label: msg("Currency"), placeholder: "EUR", help: msg("Three-letter code used for totals and charts.") },
      { key: "finance.fireflyService", label: msg("Sync from Firefly III service"), placeholder: "money.firefly", help: msg("Id of a service with a firefly widget; synced daily.") },
      {
        key: "finance.exportMetrics",
        label: msg("Include finance in the Prometheus export"),
        kind: "boolean",
        help: msg("Account balances, this month's income and spending, budgets and savings goals. Anyone with an API token, or access to your Prometheus, can then read them."),
      },
      {
        key: "finance.budgetAlerts",
        label: msg("Budget alerts"),
        kind: "select",
        options: ["over", "warn", "off"],
        placeholder: "over",
        help: msg("Sent to the alert channels once a month per category: when a budget is used up (over), or also at 80% (warn)."),
      },
    ],
  },
  {
    id: "updates",
    label: msg("Updates"),
    icon: ArrowUpCircle,
    description: msg("New versions of Dashboard: check, read what changed, and install with one click (Docker)."),
    fields: [
      { key: "updates.check", label: msg("Check for new versions every 6 hours"), kind: "boolean", default: true },
      { key: "updates.channel", label: msg("Channel"), kind: "select", options: ["stable", "edge"], placeholder: "stable", help: msg("stable: releases only. edge: every change on main (the :latest image).") },
      { key: "updates.notify", label: msg("Send an alert when a new version is out"), kind: "boolean", default: true, help: msg("Uses the channels from Monitoring & alerts.") },
      { key: "updates.auto", label: msg("Install new versions automatically"), kind: "boolean", default: false },
      { key: "updates.window", label: msg("Automatic install time"), placeholder: "04:00", help: msg("Server time, HH:MM. Checked hourly.") },
      { key: "updates.repo", label: msg("GitHub repository"), placeholder: "owner/page", help: msg("Defaults to the repository the image was built from.") },
      { key: "updates.image", label: msg("Image"), placeholder: "ghcr.io/owner/page", help: msg("Defaults to the image this container runs.") },
    ],
    extra: "updates",
  },
  {
    id: "pages",
    label: msg("Pages"),
    icon: FileText,
    description: msg("What the sign-in page, the public status page and the error pages say and show."),
    headings: {
      "login.heading": { id: "login-page", label: msg("Sign-in page") },
      "statusPage.enabled": { id: "status-page", label: msg("Public status page") },
      "errorPages.logo": { id: "error-pages", label: msg("Error pages") },
    },
    fields: [
      { key: "login.heading", label: msg("Heading"), placeholder: msg("Sign in") },
      { key: "login.message", label: msg("Message under the heading"), kind: "textarea", placeholder: msg("Family and friends only."), help: msg("Basic Markdown: **bold**, `code`, [links](https://…) and lists.") },
      { key: "login.footer", label: msg("Note at the bottom"), kind: "textarea", placeholder: msg("Lost access? Ask the admin.") },
      { key: "login.background", label: msg("Its own background image"), kind: "image", upload: "/api/uploads/backgrounds", placeholder: "https://… or upload a file", help: msg("Empty: the dashboard's background.") },
      { key: "login.backLink", label: msg("Show “Back to dashboard”"), kind: "boolean", default: true, help: msg("Only appears when the dashboard can be seen without signing in.") },
      { key: "login.passwordForm", label: msg("Show the username and password form"), kind: "boolean", default: true, help: msg("Turn off to offer only single sign-on. Ignored while no provider is set up.") },
      { key: "login.autoRedirect", label: msg("Go straight to this sign-in provider"), placeholder: "authentik", help: msg("A provider id from Accounts & sign-in. Open /login?local=1 to see the sign-in page anyway.") },

      { key: "statusPage.enabled", label: msg("Show a status page at /status"), kind: "boolean", help: msg("Anyone can open it without signing in, also when the dashboard is private. It shows names, state, uptime and outage times: no links, addresses or details.") },
      { key: "statusPage.title", label: msg("Status page title"), placeholder: msg("Homelab status") },
      { key: "statusPage.logo", label: msg("Show the logo"), kind: "boolean", default: true },
      { key: "statusPage.intro", label: msg("Introduction"), kind: "textarea", placeholder: msg("Services of the home lab.") },
      { key: "statusPage.announcement", label: msg("Announcement"), kind: "textarea", placeholder: msg("Network work tonight, 22:00–23:00."), help: msg("A notice at the top of the page. Empty: none.") },
      { key: "statusPage.announcementLevel", label: msg("Announcement style"), kind: "select", options: ["info", "warn"], placeholder: "info" },
      { key: "statusPage.services", label: msg("Services on the status page"), kind: "list", placeholder: "infra.nas, media.jellyfin", help: msg("Service ids (the end of a service page's address). Empty: every checked service that is visible to everyone.") },
      { key: "statusPage.names", label: msg("Other names for services"), kind: "yaml", placeholder: msg("infra.nas: File storage\nmedia.jellyfin: Films"), help: msg("What a service is called on the status page, by service id.") },
      { key: "statusPage.showGroups", label: msg("Group headings"), kind: "boolean", default: true },
      { key: "statusPage.showUptime", label: msg("Uptime percentages"), kind: "boolean", default: true },
      { key: "statusPage.showBars", label: msg("One bar per day"), kind: "boolean", default: true },
      { key: "statusPage.days", label: msg("Days of history on the status page"), kind: "number", placeholder: "90" },
      { key: "statusPage.showIncidents", label: msg("List of outages"), kind: "boolean", default: true },
      { key: "statusPage.incidentDays", label: msg("Outages of the last (days)"), kind: "number", placeholder: "14" },
      { key: "statusPage.showPosted", label: msg("Incidents you post"), kind: "boolean", default: true, help: msg("Post them, with updates, from the monitoring panel (press m).") },
      { key: "statusPage.showUpcoming", label: msg("Upcoming maintenance"), kind: "boolean", default: true, help: msg("Planned maintenance of the next 7 days, with its public message.") },
      { key: "statusPage.footer", label: msg("Footer"), kind: "textarea", placeholder: msg("Questions: me@example.com") },
      { key: "statusPage.dashboardLink", label: msg("Link to the dashboard"), kind: "boolean" },

      { key: "errorPages.logo", label: msg("Show the logo"), kind: "boolean", default: true },
      { key: "errorPages.notFoundHeading", label: msg("Not found: heading"), placeholder: msg("Nothing here") },
      { key: "errorPages.notFoundMessage", label: msg("Not found: message"), kind: "textarea", placeholder: msg("This address doesn't lead anywhere. It may have been renamed or removed.") },
      { key: "errorPages.errorHeading", label: msg("Error: heading"), placeholder: msg("Something went wrong") },
      { key: "errorPages.errorMessage", label: msg("Error: message"), kind: "textarea", placeholder: msg("This page couldn't be shown. The server log has the details.") },
    ],
  },
  {
    id: "backup",
    label: msg("Backup & history"),
    icon: Archive,
    description: msg("Nightly backups of everything, every config change kept with undo, and import from Homepage."),
    fields: [
      { key: "backup.enabled", label: msg("Nightly backups"), kind: "boolean", default: true, help: msg("Config files, the database, uploads and the secret key, in one zip.") },
      { key: "backup.time", label: msg("Backup time"), placeholder: "03:00", help: msg("HH:MM, server time.") },
      { key: "backup.keep", label: msg("Backups to keep"), kind: "number", placeholder: "7" },
      { key: "backup.maxAgeDays", label: msg("Delete backups older than (days)"), kind: "number", placeholder: msg("never"), help: msg("On top of the number to keep. The newest backup always stays.") },
      {
        key: "backup.moduleRetentionDays",
        label: msg("Keep a turned-off app's data (days)"),
        kind: "number",
        placeholder: "30",
        help: msg("Turn the app back on before then and nothing is lost. Meanwhile a copy waits in the backup folder; both are deleted at the end."),
      },
      { key: "backup.dir", label: msg("Backup folder"), placeholder: "data/backups", help: msg("Another disk or a mounted share protects against losing the data disk.") },
    ],
    extra: "backup",
  },
];

