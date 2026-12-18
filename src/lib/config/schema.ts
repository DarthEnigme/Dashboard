import { z } from "zod";
import { tileSizeSchema } from "./tileSize";
export { tileSizes, type TileSize, type TileSizeConfig } from "./tileSize";

// These messages are shown next to settings fields: say what to do, not "Too small: expected number to be >=5".
z.config({
  customError: (issue) => {
    if (issue.origin !== "number" && issue.origin !== "int") return undefined;
    if (issue.code === "too_small") return `Must be at least ${issue.minimum}`;
    if (issue.code === "too_big") return `Must be at most ${issue.maximum}`;
    return undefined;
  },
});
import { builtInThemes, cardStyleSettings, DEFAULT_ACCENT, DEFAULT_THEME, migrateLook, migratePrefsLook, modes, stylePresets } from "@/lib/theme";
import { fontIds } from "@/lib/fonts";

export { cardStyleSettings, modes, stylePresets };
export const glowLevels = ["none", "subtle", "strong"] as const;
/** The built-in themes (lib/theme.ts); custom themes are "custom:<id>". */
export const themeIds = Object.keys(builtInThemes);
const customRef = /^custom:[a-z0-9-]+$/;
const themeSetting = z.string().refine((t) => themeIds.includes(t) || customRef.test(t), "not a known theme");
/** An accent: a colour, "theme" for the theme's own, or "auto" to take it from the wallpaper. */
const accentSetting = z.string().regex(/^(theme|auto|#[0-9a-f]{3}([0-9a-f]{3})?)$/i, "a colour like #1e1e2e, theme or auto");

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const hex = z.string().regex(/^#[0-9a-f]{3}([0-9a-f]{3})?$/i, "a colour like #1e1e2e");
/** A palette from a few colours (lib/theme.ts themeVars derives the rest). */
export const themeColorsSchema = z.object({
  page: hex,
  /** Card colour; drawn at `surfaceOpacity` so the background still shows through. */
  surface: hex,
  fg: hex,
  accent: hex.optional(),
  ok: hex.optional(),
  warn: hex.optional(),
  err: hex.optional(),
  surfaceOpacity: z.number().min(0).max(1).optional(),
});
export type ThemeColors = z.infer<typeof themeColorsSchema>;

/**
 * A theme's background: a true top-to-bottom gradient with exactly these stops ([colour, %]), or three
 * glows over the page colour. Older files also stored a base colour, and glows next to the stops; those
 * are dropped when read.
 */
export const gradientSchema = z.union([
  z.object({ stops: z.array(z.tuple([hex, z.number().min(0).max(100)])).min(2).max(8) }),
  z.object({ blobs: z.tuple([hex, hex, hex]), stops: z.undefined().optional() }),
]);
export type Gradient = z.infer<typeof gradientSchema>;

const wash = z.number().min(0).max(1).optional();

/**
 * Read an older custom theme as it is now: its one palette in `colors` is the palette of its base mode
 * (unless that one is set too), and its gradient loses what was derived (a base colour; glows next to
 * stops). Settings → Appearance reads the file through this too, so saving there writes the new form.
 */
export function migrateCustomTheme(v: unknown): unknown {
  if (!isObj(v)) return v;
  const { colors, ...t } = v;
  const base = t.base === "light" ? "light" : "dark";
  if (colors !== undefined && t[base] === undefined) t[base] = colors;
  if (isObj(t.gradient)) {
    const { stops, blobs } = t.gradient;
    t.gradient = stops !== undefined ? { stops } : { blobs };
  }
  return t;
}

/**
 * A custom theme: a palette for its base mode, and one for the other mode if it follows the mode (with
 * only one, that one is used in every mode).
 */
export const customThemeSchema = z.preprocess(
  migrateCustomTheme,
  z
    .object({
      id: z.string().regex(/^[a-z0-9-]+$/, "lowercase letters, digits and dashes"),
      label: z.string().min(1).max(40),
      /** The mode its gradient is designed for; for a one-palette theme, that palette's mode. */
      base: z.enum(["dark", "light"]).default("dark"),
      dark: themeColorsSchema.optional(),
      light: themeColorsSchema.optional(),
      /** Card style of the theme; older custom themes, without one, use glass. */
      style: z.enum(stylePresets).optional(),
      gradient: gradientSchema.optional(),
      /** How much of the page colour covers the gradient in the other mode (0–1). */
      wash: z.object({ dark: wash, light: wash }).optional(),
    })
    .superRefine((t, ctx) => {
      if (!t[t.base]) ctx.addIssue({ code: "custom", message: `needs a palette for its base mode (${t.base})`, path: [t.base] });
    }),
);
export type CustomTheme = z.infer<typeof customThemeSchema>;
/** In Date#getDay() order. */
export const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const visibilities = ["public", "users", "admins"] as const;
/** public, users or admins; or a list of group names: their members (and admins). */
export type Visibility = (typeof visibilities)[number] | string[];
const visible = z.union([z.enum(visibilities), z.array(z.string().min(1)).min(1)]).optional();

/** What a signed-in user may do beyond seeing things; admins may do everything. */
export const PERMISSIONS = ["finance", "actions", "travel", "watchlist", "inventory", "notes", "tasks", "stocks"] as const;
export type Permission = (typeof PERMISSIONS)[number];
/** Sections beyond the dashboard that can be turned off for everyone (their permission then counts for no one). */
export const APPS = ["finance", "travel", "watchlist", "inventory", "notes", "tasks", "stocks"] as const satisfies readonly Permission[];
export type App = (typeof APPS)[number];

const providerSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "lowercase letters, digits and dashes"),
  type: z.enum(["oidc", "google", "github"]),
  name: z.string().optional(),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  issuer: z.string().url().optional(), // required for type oidc
  scopes: z.string().optional(),
  /** Allow people without an existing account to sign in (creates one). */
  signup: z.boolean().default(false),
  /** Members of this group (from the "groups" claim) become admins. */
  adminGroup: z.string().optional(),
  groupsClaim: z.string().default("groups"),
  /** Treat the email as verified even without an email_verified claim (only for an IdP you control). */
  trustEmail: z.boolean().default(false),
});
export type ProviderConfig = z.infer<typeof providerSchema>;

export const authSchema = z
  .object({
    /** Anyone can view the dashboard (items marked users/admins still need a login). */
    publicView: z.boolean().default(true),
    /** Public URL of Dashboard, used for OAuth redirects when behind a proxy. */
    baseUrl: z.string().url().optional(),
    defaultRole: z.enum(["user", "admin"]).default("user"),
    /** What every signed-in user may do; groups add more (Settings → Accounts → Groups). */
    userPermissions: z.array(z.enum(PERMISSIONS)).default(["finance", "travel", "watchlist"]),
    local: z.object({ enabled: z.boolean().default(true) }).prefault({}),
    proxy: z
      .object({
        enabled: z.boolean().default(false),
        userHeader: z.string().default("Remote-User"),
        emailHeader: z.string().default("Remote-Email"),
        nameHeader: z.string().default("Remote-Name"),
        groupsHeader: z.string().default("Remote-Groups"),
        /** The proxy must send this header with this value; proves the request came through it. */
        secretHeader: z.string().default("X-Page-Proxy-Secret"),
        secret: z.string().optional(),
        adminGroup: z.string().optional(),
        signup: z.boolean().default(true),
      })
      .prefault({}),
    ldap: z
      .object({
        enabled: z.boolean().default(false),
        url: z.string().optional(),
        bindDN: z.string().optional(),
        bindPassword: z.string().optional(),
        baseDN: z.string().optional(),
        userFilter: z.string().default("(uid={{username}})"),
        emailAttribute: z.string().default("mail"),
        nameAttribute: z.string().default("cn"),
        /** DN of a group; members (memberOf) become admins. */
        adminGroup: z.string().optional(),
        insecure: z.boolean().optional(),
        signup: z.boolean().default(true),
      })
      .prefault({}),
    providers: z.array(providerSchema).default([]),
  })
  .prefault({});
export type AuthConfig = z.infer<typeof authSchema>;

/** Card style and gradient keys from before 0.9.1 (the theme brings them now): dropped, not refused. */
function dropOldLookKeys(o: Obj): Obj {
  const { style: _style, ...rest } = o; // eslint-disable-line @typescript-eslint/no-unused-vars
  if (isObj(rest.background) && "gradient" in rest.background) {
    const { gradient: _g, ...bg } = rest.background; // eslint-disable-line @typescript-eslint/no-unused-vars
    rest.background = bg;
  }
  return rest;
}

/**
 * Read a settings.yaml from before 0.9.1 as what it means now. A removed theme (dark, nord, matcha-light…)
 * becomes a theme and a mode, and old style and gradient keys are dropped. A file without a `mode` predates
 * 0.9.1: it gets one, and its accent #8b5cf6 (the old default, written into nearly every file) follows the
 * theme. In a file with a mode, #8b5cf6 is a colour someone picked and stays. Settings → Appearance reads
 * the file through this too, so saving there writes the new form.
 */
export function migrateSettings(v: unknown): unknown {
  if (!isObj(v)) return v;
  const out = dropOldLookKeys(migrateLook(v));
  if (Array.isArray(out.customThemes)) out.customThemes = out.customThemes.map(migrateCustomTheme);
  if ("mode" in v) return out;
  const accent = typeof out.accent === "string" && out.accent.toLowerCase() === DEFAULT_ACCENT ? "theme" : out.accent;
  return { ...out, mode: out.mode ?? "dark", ...(accent === undefined ? {} : { accent }) };
}

export const settingsSchema = z
  .preprocess(
  migrateSettings,
  z.object({
    title: z.string().default("Dashboard"),
    /** UI language; auto follows the browser (English when it asks for neither). */
    language: z.enum(["auto", "en", "fr"]).default("auto"),
    description: z.string().optional(),
    /** Image shown next to the title, on the sign-in page and as the app icon (URL or an upload). */
    logo: z.string().optional(),
    /** The theme brings the colours, card style and background gradient (lib/theme.ts resolveTheme). */
    theme: themeSetting.default(DEFAULT_THEME),
    /** Every theme has dark and light panes; system follows the device. */
    mode: z.enum(modes).default("dark"),
    accent: accentSetting.default("theme"),
    /** Card style: theme follows the theme's own; a style overrides it, whatever the theme. */
    cardStyle: z.enum(cardStyleSettings).default("theme"),
    /** Edge light and accent glow on hovered cards: 0–100, or none (0) / subtle (50) / strong (100). */
    glow: z.union([z.enum(glowLevels), z.number().min(0).max(100)]).default("subtle"),
    background: z
      .object({
        /** Wallpaper over the theme's gradient. */
        image: z.string().optional(),
        blur: z.number().min(0).max(40).default(0),
        brightness: z.number().min(0).max(1).default(0.7),
      })
      .prefault({}),
    /** Font of the whole page (lib/fonts.ts); system keeps the platform font. */
    font: z.enum(fontIds).default("system"),
    /** Travel map colours: a colour, or "accent" to follow the accent colour. */
    travel: z
      .object({
        visitedColor: z.string().default("accent"),
        livedColor: z.string().default("accent"),
        wantColor: z.string().default("#f59e0b"),
      })
      .prefault({}),
    target: z.enum(["_blank", "_self"]).default("_blank"),
    columns: z.number().int().min(1).max(8).optional(),
    editing: z.boolean().default(true),
    refreshInterval: z.number().min(5).default(20),
    pingInterval: z.number().min(5).default(30),
    /** Seconds between readings of widgets with `record: true` or thresholds. */
    metricsInterval: z.number().min(10).default(60),
    /** Refresh open dashboards when a config file changes on disk. */
    liveReload: z.boolean().default(true),
    /** Apps turned on (all of them when the key is missing, as before 0.6). */
    apps: z.array(z.enum(APPS)).default([...APPS]),
    tabs: z.array(z.string()).optional(),
    history: z.object({ retentionDays: z.number().min(1).max(400).default(90) }).prefault({}),
    /** Device inventory: remind the alert channels this many days before a warranty ends (0 = off). */
    inventory: z.object({ warrantyDays: z.number().int().min(0).max(365).default(30) }).prefault({}),
    /** Tasks: a task counts as "due soon" this many days before its due date (reminders and the widget). */
    tasks: z.object({ dueSoonDays: z.number().int().min(0).max(30).default(1) }).prefault({}),
    /** Stocks: how often price alerts are checked, and where company logos come from. */
    stocks: z
      .object({
        alertMinutes: z.number().int().min(5).max(1440).default(15),
        /** A logo URL with {symbol} or {domain} in it; by default the website's icon. */
        logoSource: z.string().optional(),
        /** A contact e-mail the SEC asks for, to read investors' 13F reports (sent to the SEC only). */
        secContact: z.string().optional(),
      })
      .prefault({}),
    /** Nightly zip of the config, the database, uploads and the secret key. */
    backup: z
      .object({
        enabled: z.boolean().default(true),
        /** Hour it runs (server time). */
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM")
          .default("03:00"),
        /** How many backups to keep. */
        keep: z.number().int().min(1).max(365).default(7),
        /** Also delete backups older than this many days (the newest one always stays). */
        maxAgeDays: z.number().int().min(1).max(3650).optional(),
        /** Folder for the zips (another disk or a network share); default data/backups. */
        dir: z.string().optional(),
        /** An app turned off keeps its data this many days (archived in the backup folder), then it is deleted. */
        moduleRetentionDays: z.number().int().min(1).max(3650).default(30),
      })
      .prefault({}),
    alerts: z
      .object({
        discord: z.string().optional(),
        webhook: z.string().optional(),
        /** Gotify server URL and an app token. */
        gotify: z.string().optional(),
        gotifyToken: z.string().optional(),
        /** ntfy topic URL (e.g. https://ntfy.sh/my-homelab) and an optional access token. */
        ntfy: z.string().optional(),
        ntfyToken: z.string().optional(),
        /** Slack incoming-webhook URL. */
        slack: z.string().optional(),
        /** Telegram bot token (from @BotFather) and the chat to post in (an id like 123456789 or -100…, or @channel). */
        telegramToken: z.string().optional(),
        telegramChat: z.string().optional(),
        /** Email through an SMTP server. */
        email: z
          .object({
            host: z.string().min(1),
            /** 587 (STARTTLS) by default; 465 with secure: true. */
            port: z.number().int().min(1).max(65535).default(587),
            secure: z.boolean().optional(),
            user: z.string().optional(),
            password: z.string().optional(),
            from: z.string().min(3),
            /** One or more addresses, comma-separated. */
            to: z.string().min(3),
          })
          .optional(),
        /** Pushover application token and user (or group) key. */
        pushoverToken: z.string().optional(),
        pushoverUser: z.string().optional(),
        /** Matrix homeserver URL, an access token of the sending account, and the room id (!abc:example.org). */
        matrix: z.string().optional(),
        matrixToken: z.string().optional(),
        matrixRoom: z.string().optional(),
        threshold: z.number().int().min(1).default(2),
        /** Warn this many days before an HTTPS certificate of a checked service expires (0 = never). */
        certDays: z.number().int().min(0).default(14),
        /** Sender name: Discord username, Gotify and ntfy title, `title` in the webhook's JSON (default "Dashboard"). */
        title: z.string().optional(),
        /** Message templates with {{variables}} (see renderTemplate in lib/alerts.ts); empty keeps the built-in text. */
        messages: z.object({ down: z.string().optional(), up: z.string().optional(), notice: z.string().optional() }).optional(),
        /** JSON body for the generic webhook, with {{variables}}; empty sends Dashboard's own JSON. */
        webhookBody: z.string().optional(),
      })
      .prefault({}),
    auth: authSchema,
    finance: z
      .object({
        /** Currency for summaries and charts (transactions in other currencies are listed, not summed). */
        currency: z.string().length(3).default("EUR"),
        /** Sync transactions daily from the Firefly III widget of this service id (e.g. money.firefly). */
        fireflyService: z.string().optional(),
        /** Alert when a category's monthly budget is used up ("over"), also at 80% ("warn"), or never. */
        budgetAlerts: z.enum(["off", "over", "warn"]).default("over"),
        /** Put balances, budgets and goals in the Prometheus export (personal data: off unless asked for). */
        exportMetrics: z.boolean().default(false),
      })
      .prefault({}),
    /**
     * Recurring times (server local time) when alerts are held back: checks still run. `days` name the
     * day a window starts on (none = every day); `services` are ids (none = all of them).
     */
    maintenance: z
      .array(
        z.object({
          name: z.string().optional(),
          days: z.array(z.enum(weekdays)).optional(),
          from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM"),
          to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM"),
          services: z.array(z.string()).optional(),
          /** Why, for admins; and what visitors of the status page may read. */
          note: z.string().max(200).optional(),
          publicNote: z.string().max(200).optional(),
        }),
      )
      .default([]),
    /** A read-only /status page anyone can open, also when the dashboard itself needs a sign-in. */
    statusPage: z
      .object({
        enabled: z.boolean().default(false),
        title: z.string().optional(),
        /** Service ids to show; default: every checked service that is visible to everyone. */
        services: z.array(z.string()).optional(),
        /** Days of uptime bars (hourly history is kept history.retentionDays). */
        days: z.number().int().min(7).max(90).default(90),
        /** Show settings.logo above the title. */
        logo: z.boolean().default(true),
        /** A few words under the title (basic Markdown). */
        intro: z.string().optional(),
        /** A notice at the top, e.g. planned work tonight; `announcementLevel` picks its colour. */
        announcement: z.string().optional(),
        announcementLevel: z.enum(["info", "warn"]).default("info"),
        /** What each service shows. */
        showUptime: z.boolean().default(true),
        showBars: z.boolean().default(true),
        showIncidents: z.boolean().default(true),
        showGroups: z.boolean().default(true),
        /** Incidents admins post, with their updates. */
        showPosted: z.boolean().default(true),
        /** Planned maintenance of the next 7 days (one-off and recurring). */
        showUpcoming: z.boolean().default(true),
        /** How far back the outage list goes. */
        incidentDays: z.number().int().min(1).max(90).default(14),
        /** Another name for a service on this page, by service id. */
        names: z.record(z.string(), z.string()).optional(),
        /** A line at the bottom (basic Markdown). */
        footer: z.string().optional(),
        /** A link to the dashboard in the corner. */
        dashboardLink: z.boolean().default(false),
      })
      .prefault({}),
    /** The sign-in page. */
    login: z
      .object({
        /** Instead of "Sign in". */
        heading: z.string().optional(),
        /** Under the heading, and at the bottom of the card (basic Markdown). */
        message: z.string().optional(),
        footer: z.string().optional(),
        /** Its own wallpaper (a URL or an uploaded image); default: the dashboard's background. */
        background: z.string().optional(),
        /** The "Back to dashboard" link (only shown when the dashboard is public anyway). */
        backLink: z.boolean().default(true),
        /** false: only the single sign-on buttons (ignored while no provider is set up). */
        passwordForm: z.boolean().default(true),
        /** Go straight to this provider (its id). /login?local=1 still shows the page. */
        autoRedirect: z.string().optional(),
      })
      .prefault({}),
    /** Texts of the not-found and error pages; empty keeps the built-in ones. */
    errorPages: z
      .object({
        logo: z.boolean().default(true),
        notFoundHeading: z.string().optional(),
        notFoundMessage: z.string().optional(),
        errorHeading: z.string().optional(),
        errorMessage: z.string().optional(),
      })
      .prefault({}),
    updates: z
      .object({
        /** Look for a new version every 6 hours. */
        check: z.boolean().default(true),
        /** stable: GitHub releases; edge: every commit on main (the :latest image). */
        channel: z.enum(["stable", "edge"]).default("stable"),
        /** Tell the alert channels once per new version. */
        notify: z.boolean().default(true),
        /** Install new versions automatically during `window`. */
        auto: z.boolean().default(false),
        /** Hour (HH:MM, server time) to auto-install; checked hourly. */
        window: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM")
          .default("04:00"),
        /** GitHub owner/repo to check; defaults to the repo the image was built from. */
        repo: z
          .string()
          .regex(/^[\w.-]+\/[\w.-]+$/, "owner/repo")
          .optional(),
        /** Image repository to pull (without tag); defaults to the one this container runs. */
        image: z.string().optional(),
      })
      .prefault({}),
    docker: z
      .object({
        discovery: z.boolean().default(false),
        hosts: z.array(z.object({ name: z.string(), host: z.string().optional() })).default([{ name: "local" }]),
      })
      .prefault({}),
    /** Colour themes made in Settings → Appearance; picked with theme: custom:<id>. */
    customThemes: z
      .array(customThemeSchema)
      .default([])
      .refine((list) => new Set(list.map((t) => t.id)).size === list.length, "two themes have the same id"),
  }),
  )
  .prefault({});

/** A profile from before 0.9.1: Dark/Light/System only set the mode now, and old style and gradient keys are dropped. */
const migratePrefs = (v: unknown): unknown => (isObj(v) ? dropOldLookKeys(migratePrefsLook(v)) : v);

/**
 * A user's own look, over the global one in settings.yaml: every field is optional, and a missing
 * one follows the global setting. The wallpaper is only ever one of their own uploads.
 */
export const userPrefsSchema = z.preprocess(
  migratePrefs,
  z
  .object({
    language: z.enum(["auto", "en", "fr"]).optional(),
    theme: themeSetting.optional(),
    mode: z.enum(modes).optional(),
    accent: accentSetting.optional(),
    cardStyle: z.enum(cardStyleSettings).optional(),
    glow: z.union([z.enum(glowLevels), z.number().min(0).max(100)]).optional(),
    font: z.enum(fontIds).optional(),
    background: z
      .object({
        image: z.string().regex(/^\/api\/uploads\/backgrounds\/[\w.-]+$/, "an uploaded image").optional(),
        blur: z.number().min(0).max(40).optional(),
        brightness: z.number().min(0).max(1).optional(),
      })
      .optional(),
  })
  .strict(),
);
export type UserPrefs = z.infer<typeof userPrefsSchema>;

export const widgetSchema = z.object({ type: z.string().min(1) }).passthrough();

export const checkTypes = ["http", "tcp", "udp", "tcpudp", "icmp", "dns", "snmp", "minecraft"] as const;

/** `ping:` as an object: a typed status check (true / a URL stay the HTTP shorthand). */
export const checkSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("http"),
    /** Defaults to the service link. */
    url: z.string().optional(),
    method: z.enum(["HEAD", "GET"]).optional(),
    /** Status codes that count as up (default: anything below 500). */
    expect: z.array(z.coerce.number().int()).optional(),
    /** The body must contain this text. */
    keyword: z.string().optional(),
    /** A JSON value that must match `equals`, e.g. "$.status" or "checks[0].ok". */
    jsonPath: z.string().optional(),
    equals: z.union([z.string(), z.number(), z.boolean()]).optional(),
    /** Accept self-signed certificates (default true: checks are about reachability). */
    insecure: z.boolean().default(true),
  }),
  z.object({ type: z.literal("tcp"), host: z.string().min(1), port: z.coerce.number().int().min(1).max(65535) }),
  z.object({
    type: z.literal("udp"),
    host: z.string().min(1),
    port: z.coerce.number().int().min(1).max(65535),
    /** What to send: text, or bytes as hex ("0x…"). Default: one zero byte. Up = any reply. */
    payload: z.string().optional(),
    /** The reply must contain this text. */
    expect: z.string().optional(),
  }),
  z.object({
    type: z.literal("tcpudp"),
    host: z.string().min(1),
    /** Checked over TCP and over UDP: up only when both answer. */
    port: z.coerce.number().int().min(1).max(65535),
    /** The UDP port, when it differs from `port`. */
    udpPort: z.coerce.number().int().min(1).max(65535).optional(),
    /** As for a udp check: what to send, and text the reply must contain. */
    payload: z.string().optional(),
    expect: z.string().optional(),
  }),
  z.object({ type: z.literal("icmp"), host: z.string().min(1) }),
  z.object({
    type: z.literal("minecraft"),
    host: z.string().min(1),
    /** Default 25565 (Java) or 19132 (Bedrock). */
    port: z.coerce.number().int().min(1).max(65535).optional(),
    edition: z.enum(["java", "bedrock"]).default("java"),
  }),
  z.object({
    type: z.literal("dns"),
    /** Name to resolve. */
    host: z.string().min(1),
    /** DNS server to ask (default: the system resolver), e.g. 10.0.0.53 or 10.0.0.53:5353. */
    server: z.string().optional(),
    record: z.enum(["A", "AAAA", "CNAME", "MX", "TXT"]).default("A"),
    /** One of the answers must equal this. */
    expect: z.string().optional(),
  }),
  z.object({
    type: z.literal("snmp"),
    host: z.string().min(1),
    port: z.coerce.number().int().default(161),
    community: z.string().default("public"),
    version: z.enum(["1", "2c"]).default("2c"),
    /** Default: sysUpTime. */
    oid: z.string().default("1.3.6.1.2.1.1.3.0"),
  }),
]);
export type CheckSpec = z.infer<typeof checkSchema>;

export const serviceSchema = z.object({
  name: z.string().min(1),
  href: z.string().optional(),
  icon: z.string().optional(),
  description: z.string().optional(),
  ping: z.union([z.boolean(), z.string(), checkSchema]).optional(),
  /** A preset (small | wide | tall | large) or { cols, height } (see tileSize.ts). */
  size: tileSizeSchema.optional(),
  alert: z.boolean().optional(),
  /** Wake-on-LAN: a Wake action in the service's menu (for people allowed to run actions). */
  wol: z
    .union([z.string(), z.object({ mac: z.string(), broadcast: z.string().optional() })])
    .transform((w) => (typeof w === "string" ? { mac: w } : w))
    .optional(),
  visible,
  widget: widgetSchema.optional(),
  source: z.literal("docker").optional(), // set on services found through Docker labels
});

export const serviceGroupSchema = z.object({
  name: z.string().min(1),
  icon: z.string().optional(),
  tab: z.string().optional(),
  visible,
  columns: z.number().int().min(1).max(8).optional(),
  collapsed: z.boolean().optional(),
  services: z.array(serviceSchema).default([]),
});

export const bookmarkSchema = z.object({
  name: z.string().min(1),
  href: z.string().min(1),
  icon: z.string().optional(),
  description: z.string().optional(),
});

export const bookmarkGroupSchema = z.object({
  name: z.string().min(1),
  tab: z.string().optional(),
  visible,
  links: z.array(bookmarkSchema).default([]),
});

export const servicesFileSchema = z.array(serviceGroupSchema).default([]);
export const bookmarksFileSchema = z.array(bookmarkGroupSchema).default([]);
export const infoWidgetSchema = z.object({ type: z.string().min(1), visible }).passthrough();
export const widgetsFileSchema = z.array(infoWidgetSchema).default([]);

export type Settings = z.infer<typeof settingsSchema>;
export type Service = z.infer<typeof serviceSchema>;
export type ServiceGroup = z.infer<typeof serviceGroupSchema>;
export type Bookmark = z.infer<typeof bookmarkSchema>;
export type BookmarkGroup = z.infer<typeof bookmarkGroupSchema>;
export type InfoWidget = z.infer<typeof infoWidgetSchema>;

export const configFiles = {
  settings: settingsSchema,
  services: servicesFileSchema,
  bookmarks: bookmarksFileSchema,
  widgets: widgetsFileSchema,
} as const;
export type ConfigFile = keyof typeof configFiles;

/**
 * Key names whose values never leave the server. Integration and check forms declare their own
 * secrets (`secret: true`); these names are the safety net for what no form describes: unknown
 * widget types, values nested inside a field, info widgets and settings.
 */
export const SECRET_KEYS = ["key", "apikey", "password", "token", "secret", "clientsecret", "bindpassword", "community", "admintoken"];
export const isSecretKey = (k: string) => SECRET_KEYS.includes(k.toLowerCase());
/** Settings values that never leave the server (webhook URLs embed tokens). */
export const SETTINGS_SECRETS = ["alerts.discord", "alerts.webhook", "alerts.gotifyToken", "alerts.ntfy", "alerts.ntfyToken", "alerts.slack", "alerts.telegramToken", "alerts.pushoverToken", "alerts.pushoverUser", "alerts.matrixToken"];
/** Placeholder shown to the editor in place of a secret value. */
export const MASK = "••••••••";
