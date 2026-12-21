# Dashboard

A self-hosted homelab dashboard with a frosted-glass look, in the spirit of [Homepage](https://gethomepage.dev).

**Homepage, plus what it leaves out:** uptime history and incidents for every tile, alerts, a public status page, start/stop buttons, and an in-browser editor that keeps your YAML comments. Already on Homepage? Import your config and you're running in a minute (see [Run with Docker](#run-with-docker)).

![Dashboard with Proxmox, Portainer, Uptime Kuma and PBS tiles, a resource bar and tabs (mock data)](docs/screenshot.png)

- **Service tiles:**
  - status pings with a 24-hour uptime history
  - bento tile sizes
  - collapsible groups and tabs
- **Service pages:** 24h–90d availability, response-time charts, incidents
- **Status checks:** HTTP (status codes, keywords, JSON values), TCP, UDP, TCP + UDP together, ICMP, DNS, SNMP and Minecraft, with TLS certificate expiry warnings
- **Alerts:** Discord, Slack, Telegram, Gotify, ntfy, Pushover, Matrix, email or a webhook when a service goes down or comes back
- **Public status page** with uptime bars, incidents you post with updates, and upcoming maintenance
- **Actions:** start, stop and restart Docker containers and Proxmox VMs (admins only)
- **Info bar:** greeting and clock, weather, host resources, stock/crypto prices, exchange rates
- **Integrations:**
  - Proxmox VE (nodes, storage, backups, per-guest charts), Proxmox Backup Server, Portainer, Docker, Uptime Kuma
  - Pi-hole, AdGuard Home, UniFi, OPNsense, pfSense, Traefik, Nginx Proxy Manager, Tailscale, Cloudflare Tunnels, WireGuard (wg-easy, WGDashboard), SNMP
  - Home Assistant, TrueNAS, Synology, Scrutiny, Frigate
  - Jellyfin/Emby, Plex, Tautulli, Sonarr/Radarr/Lidarr/Readarr/Prowlarr, Overseerr/Jellyseerr, qBittorrent, Transmission, SABnzbd
  - Immich, Nextcloud, Gitea/Forgejo, Paperless-ngx, Authentik, Speedtest Tracker, Gotify, ntfy
  - Firefly III, Ghostfolio
  - Prometheus, Grafana, Glances, Netdata, Dockhand, Arcane
  - calendars (iCal, Sonarr, Radarr), RSS, and any JSON API
- **Widget history:** record any widget's numbers, chart them, and alert when they cross a threshold
- **Accounts:**
  - local users, LDAP, OpenID Connect (Authentik, Authelia, Keycloak…), Google, GitHub, or your reverse proxy
  - signups off by default
  - admin/user roles and per-item visibility
- **Docker auto-discovery** from container labels
- **Installable** as an app (PWA) that shows the last loaded dashboard when offline
- **Config:**
  - YAML files, plus an in-browser editor that writes back to the same files (comments are kept)
  - full change history with one-click undo
  - import from gethomepage.dev
- **Security:** API keys and webhook URLs stay on the server; the browser only ever sees service ids
- **Optional apps**, picked on the first-run setup screen and changed any time under **Settings → General → Apps** (or [`apps:`](#settingsyaml)). An app turned off keeps its data for 30 days (see [Backups](#backups)):
  - notes with runbooks shown on service pages, and a device inventory with live status, Wake-on-LAN and warranty reminders
  - a finance tracker: spending, income and balance charts, a money-flow (Sankey) chart, budgets, subscriptions with renewal reminders, CSV bank import, Firefly III sync
  - a travel log, and a watchlist and reading list (with lists, tags and sync from Jellyfin or Plex)
  - task boards (kanban and list views) with repeating tasks, checklists, and tasks linked to a service (they show on its page)
  - a stock portfolio with dividends and a 12-month dividend forecast, performance against an index, target weights with rebalancing suggestions, a research page per company, and what well-known investors hold (their 13F reports to the SEC; set the contact e-mail the SEC asks for under **Settings → Monitoring & alerts**, or `DASHBOARD_SEC_CONTACT`)

## Run with Docker

```sh
docker compose up -d
```

Open http://localhost:3000 and choose **Set up** to create the admin account (or set `HOMEPAGE_ADMIN_PASSWORD` to create user `admin` automatically). On first start, example config files are written to `./config`. History, users and finance data are stored in `./data`.

**Coming from Homepage:** open the editor, choose **Import**, and pick your `services.yaml`, `bookmarks.yaml`, `settings.yaml`, `widgets.yaml` and `docker.yaml`. Your tiles show up with status checks right away (see [Editing in the browser](#editing-in-the-browser)).

**The Docker socket** (mounted in `docker-compose.yml`) gives Dashboard full control of Docker: that's what start/stop actions, auto-discovery, image-update badges and one-click updates use, and it's as powerful as root on that machine. Leave the mount out and Dashboard still does everything else (tiles, checks, alerts, integrations over HTTP, the status page); you then update with `docker compose pull && docker compose up -d`. Env vars keep Homepage's `HOMEPAGE_*` names on purpose, so `{{HOMEPAGE_VAR_…}}` secrets in imported configs keep working.

`docker-compose.yml` runs the image CI publishes to `ghcr.io/darthenigme/dashboard` (amd64 and arm64): `:latest` follows `main`, and every release also gets its version tag (`:0.6.0`). To build from source instead, swap `image:` for `build: .` and run `docker compose up -d --build`.

### Reaching services through WireGuard

When Dashboard runs somewhere else than the services it watches (a VPS, a second site), it can reach them through a WireGuard tunnel. A small WireGuard client runs next to Dashboard and Dashboard shares its network, so every check, widget, integration and inventory status reaches the remote subnets with nothing to change in Dashboard. Dashboard stays unprivileged; only the WireGuard container gets `NET_ADMIN`.

1. On your WireGuard server, create a client for Dashboard (in wg-easy: **New client**, then download its config).
2. Save it as `wireguard/wg_confs/wg0.conf` (`wireguard/wg0.conf.example` explains each line). Set `AllowedIPs` to the remote subnets only, e.g. `10.8.0.0/24, 192.168.50.0/24`. With `0.0.0.0/0`, all of Dashboard's traffic (local services, updates, alerts) would go through the tunnel.
3. Start both files together (Docker Compose 2.24 or newer):

   ```sh
   docker compose -f docker-compose.yml -f docker-compose.wireguard.yml up -d
   ```

4. Use the remote addresses in your services as usual, e.g. `href: http://192.168.50.10:8080`.

Good to know:
- Dashboard's port is published by the `wg` container (a container sharing another one's network can't publish its own), so it is still at http://localhost:3000.
- The Docker socket, Docker discovery and one-click updates work as before.
- If the tunnel drops, remote services show as down and alert like any outage. To watch the tunnel itself, add the `wireguard` widget for your wg-easy server, or a `tcp` check on a host on the far side.
- Names that only the remote side knows need their IP address, or `DNS =` in the config, which sends *every* lookup through the tunnel.
- `docker compose exec wg wg show` shows the tunnel and its last handshake. `docker compose exec dashboard wget -qO- http://192.168.50.10:8080` tests a remote address from Dashboard's side.
- Wake-on-LAN doesn't cross the tunnel: the magic packet is a broadcast, and WireGuard only carries routed traffic.
- Without Docker, run `wg-quick up wg0` with the same split `AllowedIPs` on the machine that runs Dashboard.

## Updating

**Settings → Updates** shows the running version, the latest one, and what changed. Admins also see a dot on the settings button when a new version is out, and the alert channels get one message per new version.

- **One click:** with the image from GHCR and the Docker socket mounted (as in `docker-compose.yml`), **Update to x.y.z** does the rest:
  1. downloads the new image (progress is shown)
  2. starts a short-lived helper container from it
  3. the helper replaces the Dashboard container with the same name, volumes, ports, networks, env and labels, and waits until it is healthy
  4. if the new version doesn't come up within four minutes, the old container is put back and started again

  Open pages notice the new version and offer a reload. Each attempt is listed under **History**.
- **By hand:** `docker compose pull && docker compose up -d`, or for a source install `git pull && npm ci && npm run build`.
- **Your data:** before an update hands over, and again before the new version changes the database, Dashboard copies the database to `data/snapshots/` (the newest 5 are kept). If the new version doesn't come up and the old container is put back, the old version puts that copy back too, and keeps the upgraded database next to it (`page.db.schema-v…`). An older Dashboard never runs on a database a newer one has changed: it stops with a message saying which copy to restore.
- **From NanoDash (0.8 and earlier):** the app is now called Dashboard. What changed for a running install:
  - Prometheus metrics start with `dashboard_` instead of `page_`: update Grafana panels and alert rules (the dashboards in `grafana/` are updated).
  - New API tokens start with `dashboard_`; tokens made before keep working.
  - Docker discovery labels are `dashboard.*`; `page.*` labels keep working.
  - Dashboard's own environment variables are `DASHBOARD_*`; `PAGE_*` is still read. `HOMEPAGE_*` variables are unchanged.
  - Everyone signs in again once, and per-browser choices (last board, portfolio, currency…) are reset once.
  - In `docker-compose.yml` the service and container are named `dashboard`. If you update by hand with this file, remove the old one first, so two containers don't compete for the port: `docker compose down --remove-orphans && docker compose up -d`. One-click updates keep your container's name.
- **Automatically:** set `updates.auto: true` to install new versions at `updates.window`. There is one attempt per version. If the release's image isn't in the registry yet, the attempt doesn't count, and Dashboard tries again at the next window.

```yaml
updates:
  check: true            # look for new versions every 6 hours
  channel: stable        # stable: GitHub releases; edge: every commit on main (the :latest image)
  notify: true           # tell the alert channels once per new version
  auto: false            # install automatically…
  window: "04:00"        # …at this hour (server time)
  repo: owner/page       # optional: defaults to the repo the image was built from
  image: ghcr.io/owner/page  # optional: defaults to the image the container runs
```

The `:ro` flag on the socket mount doesn't limit what the Docker API allows, so the default mount is enough. Without the socket, Dashboard shows the manual steps instead. To publish a release, bump `version` in `package.json`, then push a matching tag (`v0.6.1`). The Docker workflow builds amd64 and arm64 on native runners, pushes the multi-arch image, and only then creates the GitHub release with generated notes. Running Dashboard instances never see a version whose image can't be pulled.

## Run locally

Requires Node.js 22.13 or newer (it uses the built-in `node:sqlite`).

```sh
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests
npm run build && npm run e2e   # end-to-end tests in Chromium against mock services (screenshots in test-results/shots)
npm run mock     # fake homelab APIs on http://localhost:4010 for trying integrations
npm run drill:rollback   # the real one-click update on Docker, with a release that fails on purpose: checks the rollback and the database restore (add -- --db <copy of a page.db> to use real data)
```

The end-to-end tests need the browser once: `npx playwright install chromium`.

## Configuration

Config lives in `./config` (override with `HOMEPAGE_CONFIG_DIR`); history lives in `./data` (`HOMEPAGE_DATA_DIR`). Changes to the files show up in every open dashboard within a second, without a reload (set `liveReload: false` to turn this off). Dashboard watches the folder and also re-checks it every 5 seconds, for bind mounts and network shares that don't report changes. If you have the editor open when a file changes, you're asked before your view is reloaded. A broken file is reported on the page instead of crashing it.

### settings.yaml

```yaml
title: Homelab
description: Optional subtitle
language: auto         # auto (each visitor's browser) | en | fr
theme: violet-daybreak # violet-daybreak | peach-sunrise | star-river | stratosphere | cloud-line | cruising
                       # | bamboo-light | lagoon-morning | matcha, or one of your own: custom:<id> (see "Custom themes")
                       # A theme brings its colours, card style (glass, liquid, aero or neon), gradient and accent.
mode: dark             # dark | light | system (follows the device); every built-in theme has both, and so can yours
logo: /api/uploads/logos/…png   # optional: next to the title, on the sign-in page, and the app icon
accent: theme          # theme (the theme's own) | auto (from the wallpaper) | a colour like "#8b5cf6"
cardStyle: theme       # theme (the theme's own) | glass | liquid | aero | neon; a style stays when you change theme
glow: 50               # 0–100 (or none | subtle | strong): edge light and accent glow on hovered cards
background:
  image: https://...   # optional; shown instead of the theme's gradient. Or upload a file in Settings → Background
  blur: 0              # px, image only
  brightness: 0.7      # 0-1, image only
columns: 4             # optional tiles per row: sets the default tile width to 12 ÷ columns (4 per row if omitted)
target: _blank         # _blank | _self
editing: true          # set false to disable the browser editor
refreshInterval: 20    # seconds between integration refreshes
pingInterval: 30       # seconds between status checks
liveReload: true       # refresh open dashboards when a config file changes
apps: [notes, inventory]   # apps in the Apps menu: finance, travel, watchlist, inventory, notes, tasks, stocks
                       # (all of them when left out; new installs start with notes and inventory)
tabs: [Home, Media]    # optional tab order (see "Tabs")
history:
  retentionDays: 90    # how long hourly summaries and incidents are kept (raw checks: 7 days)
alerts:
  discord: "{{HOMEPAGE_VAR_DISCORD_WEBHOOK}}"
  webhook: https://example.com/hook   # receives JSON: title, service, status, url, since, durationSeconds, message
  gotify: https://gotify.example.com  # with gotifyToken (an app token)
  gotifyToken: "{{HOMEPAGE_VAR_GOTIFY_TOKEN}}"
  ntfy: https://ntfy.sh/my-homelab    # a topic URL; ntfyToken for protected topics
  slack: "{{HOMEPAGE_VAR_SLACK_WEBHOOK}}"     # Slack incoming-webhook URL
  telegramToken: "{{HOMEPAGE_VAR_TELEGRAM_TOKEN}}"   # bot token from @BotFather
  telegramChat: "123456789"           # your user/group id, or @channel (the bot must be allowed to post there)
  email:                              # SMTP
    host: smtp.example.com
    port: 587                         # 587 STARTTLS, or 465 TLS
    user: page@example.com
    password: "{{HOMEPAGE_VAR_SMTP_PASSWORD}}"
    from: page@example.com
    to: me@example.com, you@example.com
  pushoverToken: "{{HOMEPAGE_VAR_PUSHOVER_TOKEN}}"   # an application's API token
  pushoverUser: "{{HOMEPAGE_VAR_PUSHOVER_USER}}"     # your user (or group) key
  matrix: https://matrix.org          # homeserver
  matrixToken: "{{HOMEPAGE_VAR_MATRIX_TOKEN}}"       # access token of the posting account (it must have joined the room)
  matrixRoom: "!abcdefg:matrix.org"   # room id
  threshold: 2         # failed checks in a row before alerting
  certDays: 14         # warn this many days before an HTTPS certificate expires (0 = off)
  title: Homelab       # sender name (Discord username, Gotify/ntfy title, `title` in the webhook's JSON); default "Dashboard"
  messages:            # optional templates (see "Alert messages")
    down: "🔴 {{service}} is DOWN ({{reason}})"
    up: "🟢 {{service}} is back after {{duration}}"
    notice: "[{{kind}}] {{message}}"
  webhookBody: '{"text": "{{message}}", "service": "{{service}}"}'   # optional custom JSON for the webhook
docker:
  discovery: false     # build services from container labels
  hosts:
    - name: local      # local socket / DOCKER_HOST
    - name: nas
      host: tcp://192.168.1.10:2375
```

### services.yaml

```yaml
- name: Infrastructure
  tab: Infra                       # optional (see "Tabs")
  columns: 3                       # optional, per group: default tile width 12 ÷ columns
  collapsed: false                 # default state; each browser remembers its own toggle
  services:
    - name: Proxmox
      href: https://pve.local:8006
      icon: proxmox                # see "Icons"
      description: Hypervisor
      ping: true                   # true = check href, or a URL to check instead
      alert: true                  # set false to never alert for this service
      size: large                  # small | wide | tall | large, or { cols: 6, height: 240 } (see "Tile sizes")
      widget:
        type: proxmox
        url: https://pve.local:8006
        username: api@pam!homepage
        password: "{{HOMEPAGE_VAR_PROXMOX_SECRET}}"
        insecure: true             # accept a self-signed certificate
```

The YAML differs from Homepage's: groups and services use an explicit `name:` key. That makes them easier to edit and reorder.

**Tile sizes:** the service grid has 12 columns. Each tile has a width in columns and a height that is `fit` (as tall as its content, the default) or fixed in px. Short tiles stack next to tall ones.

```yaml
size: { cols: 4, height: fit }     # 4 of 12 columns, as tall as the content
size: { cols: 6, height: 240 }     # half the width, 240 px high (rounded to 8 px; 80–960)
size: wide                         # the presets still work
```

- Without a size, a tile is 12 ÷ `columns` wide (the group's `columns`, else the top-level one; 3 columns, four per row, when neither is set).
- The presets are relative to that width:
  - `small` is that width.
  - `wide` is twice that width and shows every integration field.
  - `tall` adds a latency chart and detail lists.
  - `large` is both.
- A tile with a fixed height shows its full content, fitted to the height instead of cut off:
  - Captions go first, then charts.
  - Lists show whole rows plus "+N more".
  - The header, the fields and the uptime bars always stay. A tile can't be made shorter than they need.
- On tablets tiles take half as many columns. On phones they're full width, or two per row for narrow tiles, and as tall as their content.
- To resize in the browser, open the editor (pencil) → **Layout** and drag a tile's corner (see [Editing in the browser](#editing-in-the-browser)):
  - Arrow keys resize the focused corner (Shift for bigger steps).
  - A double-click or Backspace fits the height to the content again.
  - Escape cancels.
  - Each change is saved to `services.yaml`, with Undo and History as for any other edit.

### bookmarks.yaml

```yaml
- name: Developer
  tab: Home
  links:
    - name: GitHub
      href: https://github.com
      icon: github
      description: optional
```

### widgets.yaml (info bar)

```yaml
- type: greeting
  name: Alex            # "Good morning, Alex"
  hour12: false
  timezone: Europe/Paris
- type: weather          # Open-Meteo, no key needed
  label: Paris
  latitude: 48.85
  longitude: 2.35
  units: metric          # metric | imperial
- type: resources        # the machine running Dashboard
  disks: ["/", "/mnt/data"]
- type: markets
  symbols: [AAPL, ^GSPC]   # Yahoo Finance symbols (unofficial API, may be delayed or rate-limited)
  crypto: [bitcoin]        # CoinGecko ids
  currency: usd
- type: currency         # ECB reference rates via Frankfurter, no key needed
  base: EUR
  symbols: [USD, GBP]
- type: glances          # same meters as resources, for another machine running `glances -w`
  url: http://nas:61208
  label: NAS
- type: prometheus       # a few PromQL numbers
  url: http://prometheus:9090
  label: Cluster
  queries:
    - { label: Pods, query: 'sum(kube_pod_status_phase{phase="Running"})' }
    - { label: Alerts, query: 'count(ALERTS{alertstate="firing"}) or vector(0)', warn: 1 }
```

In Docker, `resources` reports the host's CPU and memory. To show host disks, mount them read-only (see `docker-compose.yml`) and list the mount points.

### Tabs

Give groups a `tab:` and a tab bar appears; each tab has its own URL (`/media`). The first tab is `/`.
- Groups without a tab go to the first tab, which is called "Home" unless you set `tabs:` in settings.
- The filter searches every tab.

### Secrets

Any value can reference an environment variable as `{{HOMEPAGE_VAR_NAME}}`, or the contents of a file as `{{HOMEPAGE_FILE_NAME}}` (where the env var `HOMEPAGE_FILE_NAME` holds the file path).

These are never sent to the browser:
- the widget fields `key`, `password`, `token` and `secret`
- all request `headers`
- alert webhook URLs
- all `auth` settings, including SSO client secrets, the LDAP bind password and the proxy secret

In the editor they show as masked and keep their stored value unless you type a new one.

### Icons

| Value | Source |
| --- | --- |
| `proxmox` | [Dashboard Icons](https://dashboardicons.com) (svg, png, then webp) |
| `mdi-server` | [Material Design Icons](https://pictogrammers.com/library/mdi/) |
| `si-github` | [Simple Icons](https://simpleicons.org) |
| `https://…` or `/icons/x.png` | A URL, or a file in `public/icons` |

When no icon is set or it fails to load, the tile shows the service's initials.

## Integrations

In the editor, the **Integration** field searches this list by name, alias and category, and suggests integrations from the service's link and Docker image (see [Editing in the browser](#editing-in-the-browser)).

**Settings → Integrations** is the same list in the app: every integration by category with what its tile shows, whether it is stable, how many of your services use it, the Docker images it recognises and a link to its docs. Search it like the editor's field, filter it to the ones **in use**, the ones that **have actions** (start, stop…) or the **stable** ones, and **Add service** opens the editor's new-service dialog with that integration chosen.

Integrations marked **experimental** (in the table below and in the editor) were written from the API docs and tested on recorded responses, not yet against a live server. They may show empty or wrong fields after an upstream change; please open an issue with the service's version. The stable ones run against real servers.

<!-- integrations:start (generated from src/integrations: npm run readme:integrations) -->
| type | Fields | Shows | Status |
| --- | --- | --- | --- |
| `docker` | `container`, `host`, `updates` | Status and health, uptime, CPU, RAM; Image: update available when the registry has a newer image for the container's tag (checked every 6 hours through the Docker daemon, so private registries use its logins; images pinned by digest or built locally are skipped) | stable |
| `portainer` | `url`, `key`, `env`, `insecure` | Running / stopped / total containers | stable |
| `dockhand` | `url`, `token`, `env`, `insecure` | Running / stopped / unhealthy containers, stacks; start/stop/restart per container | stable |
| `arcane` | `url`, `key`, `env`, `insecure` | Running / stopped / unhealthy containers, projects, image updates; start/stop/restart per container | stable |
| `proxmox` | `url`, `username`, `password`, `node`, `insecure`, `backups`, `backupMaxAge` | VMs and LXCs running, CPU, RAM, backups OK; guest list on large tiles. The service page adds each node (CPU, RAM, disk, uptime), storage pools, the newest backup per guest (stale, missing and failed ones flagged), and CPU, memory, network and disk charts per guest. Actions: start, shut down, reboot, force stop, take snapshot (also: PVE) | stable |
| `pbs` | `url`, `username`, `password`, `maxAge`, `insecure` | Fullest datastore, backup groups up to date, newest backup, failed tasks in the last day; every group's age on large tiles; datastores and failures on the service page (also: PBS) | stable |
| `truenas` | `url`, `key`, `insecure` | Pool health and usage, alerts, uptime; pool list on large tiles (also: TrueNAS SCALE) | experimental |
| `synology` | `url`, `username`, `password`, `insecure` | CPU, RAM, storage, volume status (also: DSM, NAS) | experimental |
| `scrutiny` | `url`, `insecure` | Disks, failing disks, hottest disk; every disk on large tiles (also: S.M.A.R.T., Disks) | experimental |
| `pihole` | `url`, `key`, `version`, `insecure` | Queries, blocked, % blocked, clients | stable |
| `adguard` | `url`, `username`, `password`, `insecure` | Queries, blocked, % blocked, latency | stable |
| `unifi` | `url`, `username`, `password`, `site`, `insecure` | Clients, devices online, WAN, latency (also: UniFi OS, UDM, Cloud Key) | stable |
| `opnsense` | `url`, `username`, `password`, `wan`, `insecure` | CPU, WAN traffic totals, pending firmware updates (also: Firewall) | stable |
| `pfsense` | `url`, `key`, `insecure` | CPU, RAM, disk, temperature, gateways up; gateway list on large tiles (also: Firewall) | stable |
| `traefik` | `url`, `username`, `password`, `insecure` | Routers, services, middlewares, warnings and errors; routers with problems on large tiles (also: Reverse proxy) | stable |
| `npm` | `url`, `username`, `password`, `certDays`, `insecure` | Proxy hosts enabled, redirects, certificates and how many expire soon; certificates by expiry on large tiles (also: NPM, Reverse proxy) | stable |
| `tailscale` | `key`, `tailnet`, `expiryDays`, `url` | Devices online, node keys about to expire, client updates; device list on large tiles (also: Headscale, VPN) | stable |
| `netbird` | `key`, `url`, `staleHours`, `insecure` | Peers connected, expired logins, peers awaiting approval, routes and networks; peer list on large tiles (also: WireGuard, VPN, Mesh) | experimental |
| `cloudflare` | `key`, `account`, `tunnel`, `zone`, `tunnels`, `url` | Tunnels: healthy tunnels, connections, edge locations. Website (zone ID): requests, cached share, threats, bandwidth and visitors over the last 24 hours, and the zone's status when it isn't active (also: Cloudflare Tunnel, cloudflared) | experimental |
| `wireguard` | `url`, `username`, `password`, `onlineMinutes`, `insecure` | Connected peers (handshake within the last few minutes), enabled/total, traffic; each peer with when it was last seen (also: wg-easy, VPN) | stable |
| `wgdashboard` | `url`, `key`, `config`, `insecure` | Connected peers, peers, interfaces up, traffic; every peer with its interface and when it was last seen on large tiles. Peer keys never leave the server (also: WireGuard, VPN) | stable |
| `speedtest` | `url`, `key`, `version`, `insecure` | Latest download, upload, ping and when (also: Speedtest Tracker) | experimental |
| `snmp` | `host`, `preset`, `interface`, `community`, `version`, `port`, `oids` | Switches, routers, NAS, UPS and printers. system: uptime, CPU, name. interface: link state, in/out rate with sparklines, speed. storage: RAM and the fullest disk, every volume on large tiles. printer: supply levels. Extra OIDs add any value (also: Switch, Router, UPS, Printer) | stable |
| `uptimekuma` | `url`, `slug`, `insecure` | Monitors up/down, 24h uptime; monitor list on large tiles | experimental |
| `prometheus` | `url`, `queries`, `targets`, `range`, `username`, `password`, `token`, `headers`, `insecure` | Your PromQL queries as values with thresholds and sparklines; scrape targets up/down (also: Thanos, Mimir, VictoriaMetrics, PromQL) | experimental |
| `grafana` | `url`, `token`, `username`, `password`, `panels`, `insecure` | Firing and pending alerts, dashboards, health; panels embedded on the service page | experimental |
| `glances` | `url`, `version`, `disks`, `chart`, `username`, `password`, `insecure` | CPU, RAM, fullest disk, temperature, load, uptime; CPU sparkline; disk list | experimental |
| `netdata` | `url`, `chart`, `token`, `insecure` | CPU, RAM, load, active alarms; CPU sparkline; alarm list | experimental |
| `metric` | `source`, `url`, `metrics`, `token`, `org`, `headers`, `insecure` | Any number from a JSON API (Beszel, Zabbix, scripts) or InfluxDB Flux queries (also: InfluxDB, Beszel, Zabbix, Flux) | stable |
| `customapi` | `url`, `method`, `headers`, `body`, `mappings`, `insecure` | Any JSON values you map (also: JSON, REST) | stable |
| `jellyfin` | `url`, `key`, `insecure` | Streams, movies, shows, episodes; who is watching what (also: Emby) | experimental |
| `plex` | `url`, `key`, `insecure` | Streams, transcodes, libraries; now playing | experimental |
| `tautulli` | `url`, `key`, `insecure` | Streams, transcodes, bandwidth; now playing (also: Plex stats) | experimental |
| `overseerr` | `url`, `key`, `insecure` | Pending, processing, available and total requests (also: Jellyseerr, Seerr, Requests) | experimental |
| `immich` | `url`, `key`, `insecure` | Photos, videos, storage, users (also: Photos) | experimental |
| `arr` | `app`, `url`, `key`, `insecure` | Queue, missing, health issues (Prowlarr: indexers up); issues listed on large tiles (also: Sonarr, Radarr, Lidarr, Readarr, Prowlarr, Servarr) | experimental |
| `qbittorrent` | `url`, `username`, `password`, `insecure` | Download/upload speed, downloading, seeding, errors (also: Torrent) | experimental |
| `transmission` | `url`, `username`, `password`, `rpcPath`, `insecure` | Download/upload speed, active and total torrents (also: Torrent) | experimental |
| `sabnzbd` | `url`, `key`, `insecure` | Speed, queue, size left, time left (or paused) (also: Usenet, NZB) | experimental |
| `homeassistant` | `url`, `token`, `entities`, `insecure`, `controls` | Those entities' states; without entities: lights and switches on, unavailable ones. Listed lights, switches, fans, input booleans and covers get a switch on the tile, scenes and scripts a run button (also: HA) | experimental |
| `homeassistant-energy` | `url`, `token`, `entities`, `price`, `currency`, `insecure` | Today's consumption, solar production, grid in and out (kWh), the share of solar used at home and today's cost; power sensors (W) as they are now on large tiles (also: Solar, Energy dashboard) | experimental |
| `frigate` | `url`, `insecure` | Cameras streaming, detector inference time, events today, uptime; per-camera fps (also: NVR, Cameras) | experimental |
| `authentik` | `url`, `key`, `insecure` | Active users, logins and failed logins in the last 24 hours; with an admin token also the version and outposts (one not seen for 5 minutes turns the tile red), each listed on large tiles (also: SSO, Identity provider) | experimental |
| `vaultwarden` | `url`, `adminToken`, `insecure` | Up/down, response time and version; with the admin token also users, the share with 2FA and how many were active in 30 days (also: Bitwarden, Passwords) | experimental |
| `nextcloud` | `url`, `token`, `username`, `password`, `insecure` | Active users (24h), users, files, free space | experimental |
| `paperless` | `url`, `key`, `insecure` | Documents, inbox (also: Paperless-ngx, Documents) | experimental |
| `calendar` | `sources`, `days`, `timezone` | Upcoming events from iCal feeds, Sonarr and Radarr; more rows on bigger tiles (also: iCal, ICS, Sonarr, Radarr) | stable |
| `rss` | `urls`, `limit` | Latest headlines (links) (also: Atom, News) | stable |
| `gotify` | `url`, `key`, `insecure` | Apps, clients, recent messages (also: Notifications) | experimental |
| `ntfy` | `url`, `insecure` | Messages sent and rate (also: Notifications) | experimental |
| `finance` | `period`, `chart` | Dashboard's own finance tracker: totals, category donut or money flow, monthly bars, balance (by tile size) | stable |
| `stocks` | `symbols` | Latest prices and the day's change of Yahoo Finance symbols, with sparklines (also: Yahoo Finance, Shares) | stable |
| `firefly` | `url`, `token`, `currency`, `insecure` | This month's balance, spent, earned, net worth | experimental |
| `ghostfolio` | `url`, `token`, `currency`, `insecure` | Net worth, today, total return | experimental |
| `gitea` | `url`, `key`, `insecure` | Repositories, open issues and PRs, unread notifications, version (Gitea and Forgejo) (also: Forgejo, Git) | experimental |
| `pelican` | `url`, `key`, `insecure` | Game servers running/offline, CPU and memory; each server's state. Start, stop, restart and kill buttons (also: Pterodactyl, Game servers) | experimental |
| `minecraft` | `host`, `edition`, `port` | Players online/max, version, ping, the MOTD and who is online (Java). Talks the game's own status protocol: no plugin or query port needed (also: Java, Bedrock) | experimental |
<!-- integrations:end -->

**Prometheus:** each query should return a single value (wrap it in `sum()`, `avg()` or `max()`). It also works with Thanos, Mimir and VictoriaMetrics.

```yaml
widget:
  type: prometheus
  url: http://prometheus:9090
  targets: true                # scrape targets up/down, failing ones listed on large tiles
  range: 1h                    # sparkline window
  queries:
    - label: CPU
      query: 100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m])))
      format: percent          # number | percent (0–100) | ratio (0–1) | bytes | bytesPerSec | duration | text
      warn: 75                 # amber at or above; add lowerIsWorse: true to flip
      error: 90
      chart: true              # sparkline on tiles bigger than small
    - label: Free disk
      query: min(node_filesystem_avail_bytes{mountpoint="/"})
      format: bytes
```

**Grafana:**
- Create a service account with the Viewer role and give its token as `token`.
- Without a token only the health check is shown.
- Panels listed under `panels` (`dashboard` UID, `panel` id, optional `title` and `from`) are embedded on the service page. For that, Grafana needs `allow_embedding = true`, and viewers must be signed in to Grafana or anonymous access must be on.

**Generic metric:**

```yaml
widget:
  type: metric
  url: http://beszel:8090/api/stats
  metrics:
    - { label: Load, path: "data.load[0]", decimals: 2, warn: 2 }
    - { label: Temp, path: "data.temps[0]", suffix: "°C", chart: data.temps }   # chart: path to an array
---
widget:
  type: metric
  source: influxdb
  url: http://influxdb:8086
  org: home
  token: "{{HOMEPAGE_VAR_INFLUX_TOKEN}}"
  metrics:
    - label: Power
      query: from(bucket: "home") |> range(start: -1h) |> filter(fn: (r) => r._field == "watts")
      suffix: " W"
      chart: true              # every returned value becomes a sparkline point
```

**Dockhand:** create a token under Profile → API tokens. `env` is the environment id from Settings → Environments.

**Arcane:** create an API key under Settings → API Keys. `env` is `0` for the local Docker host.

**Proxmox token:** create an API token under Datacenter → Permissions → API Tokens and give it the `PVEAuditor` role on `/`. For the start/stop actions it also needs `VM.PowerMgmt`.

**TrueNAS:** uses the REST API v2.0, which TrueNAS 25.x still serves but has deprecated.

**Synology:** use an account without 2-step verification (DSM's API can't complete it).

**Uptime Kuma:** the monitors must be on a public status page; `slug` is its URL slug.

**UniFi:** use a local (non-SSO) account. Both UniFi OS consoles and classic controllers work.

**Custom API:**

```yaml
widget:
  type: customapi
  url: http://service.local/api/stats
  headers:
    Authorization: "Bearer {{HOMEPAGE_VAR_TOKEN}}"
  mappings:
    - label: Users
      field: data.users[0].count        # dots and [index]
      format: number                    # text | number | percent | bytes | duration
    - label: Temp
      field: sensors.cpu
      suffix: "°C"
```

Without `mappings`, the widget shows the first few top-level values of the response.

### Adding an integration

1. Create `src/integrations/<name>.ts` exporting one `Integration` definition (see `src/integrations/types.ts`): its metadata (`label`, `category`, `description`, `icon`, `aliases`, `docs`, `detect`, `stability`; the editor's search and suggestions read `aliases` and `detect` through `src/integrations/catalog.ts`), its editor `fields` (mark keys and passwords `secret: true`: that is what masks them for the editor), a zod `schema` (extend `httpSettings` from `common.ts` for `url` and `insecure`), and `fetch(config)` returning `{ fields, list? }`. Talk to the service through `connect(config, { auth })` from `client.ts` (API-key header, bearer, basic or a login session; it renews an expired session once and explains failures). Optionally add `actions` (`list` and `run`) for admin buttons.
2. List it in `src/integrations/index.ts`, and run `npm run readme:integrations` to update the table above.
3. Add its label and description to `src/i18n/fr/integrations.ts`.
4. Add a fixture and a parser test, and a route in `scripts/mock-server.mjs` for the end-to-end tests.

## Status history and alerts

A background job checks every service that has `ping` set, every `pingInterval` seconds, even when nobody has the page open. Results go into a SQLite database in the data folder. Each tile shows the last 24 hours as bars; `tall` and `large` tiles add a latency chart.

**Alerts:**
- After `alerts.threshold` failed checks in a row, Dashboard sends a DOWN alert to every alert channel you set up. A channel that can't be reached is tried once more.
- When the service comes back, it sends a RECOVERED alert with the outage length.
- Use **Send** under Monitoring & alerts in Settings to check your setup. Pick **Sample: service down** or **back up** to see your templates.

### Alert messages

`alerts.messages.down`, `.up` and `.notice` replace Dashboard's built-in text on every channel. Empty ones keep the built-in text. `{{name}}` is replaced by a variable, and unknown names become empty:
- **Service alerts:** `service`, `status` (down, up), `reason` (e.g. HTTP 503), `duration` (outage length, e.g. 12m), `since`, `url`, `error`, `httpStatus`.
- **Notices:** budgets, updates, certificates and thresholds pass their own fields (`service`, `version`, `category`, `value`…). `kind` is budget, update, cert or threshold.
- **Everywhere:** `message` (Dashboard's own text), `level` (info, warn, error), `time` and `title`.

`alerts.webhookBody` sends your own JSON to the generic webhook instead of Dashboard's, e.g. for Slack, Mattermost or Home Assistant. Values are escaped for JSON strings, so keep the quotes around `"{{…}}"`. There, `message` is the text after templating.

Template placeholders don't clash with secrets: only `{{HOMEPAGE_VAR_…}}` and `{{HOMEPAGE_FILE_…}}` are read from the environment.

History is stored per service id (group name + service name), so renaming a service starts a fresh history.

**Service pages:** click a tile's status dot or uptime bars to open `/service/<id>`. It shows:
- uptime, average and 95th-percentile response time for 24h, 7d, 30d or 90d, with charts
- every outage, with its length and cause
- the integration's full data

Raw checks are kept 7 days; hourly summaries are kept `history.retentionDays` (default 90). Outages are recorded whether or not alerts are configured.

### Muting alerts

A mute only stops notifications: nothing else changes. Outages still show on the dashboard and on the status page, and they count against uptime. Use it when a service is flapping and you already know about it.

Admins get a **bell** on each service's page and on each row of the monitoring panel. The bell in the panel's header mutes everything. A mute lasts 30 minutes, 2 hours, 8 hours, or until you turn alerts back on. It can carry a note for admins. A muted tile shows a crossed-out bell.

### Maintenance

Maintenance is for planned work. Checks keep running and history is kept, and:

- alerts are held back, as with a mute;
- an outage that starts during maintenance is recorded as **planned**;
- failed checks during maintenance are **left out of uptime**;
- the public status page shows a "Maintenance" badge, with your message if you wrote one;
- the tile shows a **wrench**.

There are two kinds:

- **One-off:** admins get a wrench next to the bell. Start maintenance now (30 minutes, 2 hours, 8 hours, or until you end it), or plan it for a set time up to 90 days ahead. Planned ones are listed in the same menu, where you can cancel them.
- **Recurring:** windows in `settings.yaml`, in server local time. `days` name the day a window starts on (leave it out for every day), so `sat 23:00`–`02:00` runs into Sunday. Leave `services` out to cover all of them.

```yaml
maintenance:
  - { name: Backups, days: [sun], from: "03:00", to: "05:00", services: [infra.nas] }
```

**Notes:** maintenance can carry a note for admins ("replacing the PSU") and a separate message for the public status page. Recurring windows take `note:` and `publicNote:`. The admin note shows on the wrench, in the monitoring panel, on planned outages and in the audit log. Only the public message ever appears on `/status`.

While a service is muted or in maintenance, it gets no down/up alerts, threshold alerts or certificate notices. If it is still down when that ends, the DOWN alert goes out then. Recovery is only announced for an outage whose DOWN alert went out.

### Public status page

`statusPage.enabled: true` adds a read-only page at `/status` that anyone can open without signing in, also when the dashboard itself is private (`auth.publicView: false`).

```yaml
statusPage:
  enabled: true
  title: Homelab status     # default: "<title> status"
  services: [infra.nas]     # ids; default: every checked service that is visible to everyone
  days: 90                  # uptime bars, 7–90
  logo: true                # settings.logo above the title
  intro: "Services of the home lab."
  announcement: "Network work tonight, 22:00–23:00."   # a notice at the top
  announcementLevel: info   # info | warn
  names: { infra.nas: "File storage" }   # another name for a service on this page
  showGroups: true          # group headings
  showUptime: true          # percentages
  showBars: true            # one bar per day
  showIncidents: true       # the list of outages…
  incidentDays: 14          # …of this many days (1–90), also for posted incidents
  showPosted: true          # incidents you post, with their updates
  showUpcoming: true        # maintenance planned in the next 7 days
  footer: "Questions: me@example.com"
  dashboardLink: false      # a link to the dashboard
```

`intro`, `announcement` and `footer` take basic Markdown (bold, code, links, lists). All of this is also under **Settings → Pages**.

It shows whether everything is up, each service's state with one bar per day of uptime, and recent outages ("planned" for maintenance, with the public message of that maintenance if you wrote one). It never shows links, addresses, check targets, failure reasons or widget data. Services marked `visible: users`, `admins` or a group stay off it unless you list their ids.

**Incidents you post:** the megaphone in the monitoring panel (press `m`), or on a service's page, lets admins write what visitors should know:
- a title, an impact (minor, major or maintenance), the services concerned and a first message (Markdown);
- then updates as things change: investigating, identified, monitoring, resolved. Each update sets the incident's state, and "resolved" closes it.

Open incidents show at the top of the page with their latest update (earlier ones fold away). An open major incident turns the banner red, a minor one amber, even while the checks pass. Resolved ones stay listed for `incidentDays`. Only incidents about services on the page, or about none in particular, are shown, and never who wrote them.

**Upcoming maintenance:** one-off maintenance planned with the wrench, and the next run of each recurring window, for the next 7 days, with their public messages.

**For other tools:** `/status/feed.json` gives the same data as JSON (only while the page is on).

### Check types

`ping: true` (the link) and `ping: <url>` check over HTTP: up when the answer is below 500. For anything else, give `ping` a type. The editor has a form for each.

```yaml
ping: { type: http, url: https://app/health, expect: [200], keyword: "OK" }      # status codes, text in the body
ping: { type: http, jsonPath: "$.status", equals: ok }                            # a JSON value (url defaults to the link)
ping: { type: tcp, host: 10.0.0.5, port: 22 }                                     # a port accepts connections
ping: { type: udp, host: 10.0.0.5, port: 51820, payload: "0x00", expect: "" }      # something answers on a UDP port
ping: { type: tcpudp, host: 10.0.0.53, port: 53 }                                 # the port answers over TCP and over UDP (udpPort if they differ)
ping: { type: minecraft, host: mc.example.com, edition: java }                    # a Minecraft server answers its status ping (bedrock: UDP 19132)
ping: { type: icmp, host: 10.0.0.1 }                                              # ping (needs ping permission in the container)
ping: { type: dns, host: nas.home.arpa, server: 10.0.0.53, record: A, expect: 10.0.0.20 }
ping: { type: snmp, host: 10.0.0.2, community: public, oid: 1.3.6.1.2.1.1.3.0 }   # any value back = up
```

**How often, how long, how many:** every typed check also takes these three. Without them, a service follows the general settings.

```yaml
ping: { type: http, interval: 10, timeout: 10, threshold: 4 }
```

- `interval`: seconds between checks, 5 to 3600 (default: `pingInterval`).
- `timeout`: seconds to wait for an answer, 1 to 60 (default: 5; DNS 4, ICMP 3, SNMP 6).
- `threshold`: failed checks in a row before it counts as down and the DOWN alert goes out (default: `alerts.threshold`).

`ping: true` becomes `ping: { type: http }` to use them. A service that is slow to answer doesn't delay the checks of others.

**TCP + UDP:** for services that need both (DNS, game servers, VPNs with a TCP fallback). It is up only when the TCP port accepts a connection and the UDP port replies; the failure says which one didn't (`udp: no reply`). `payload` and `expect` work as for a UDP check, and `udpPort` sets a different UDP port.

**UDP:** there is no handshake, so a UDP check sends `payload` (text, or bytes as `0x…` hex; default one zero byte) and is up when anything answers (and the answer contains `expect`, if set). A closed port usually reports `ECONNREFUSED`. Many services only answer their own protocol: WireGuard, for one, stays silent to strangers, so watch it through the `wireguard` widget or a TCP check on its web UI instead. To reach services behind a WireGuard VPN, see "Reaching services through WireGuard".

**Certificates:** HTTPS checks also read the server's certificate (at most every 6 hours). When it gets within `alerts.certDays` days of expiry (default 14, `0` turns this off), the tile shows a `cert 9d` badge and the alert channels get one message a day.

### Widget history and thresholds

Any widget can keep its numbers over time and alert on them:

```yaml
- name: NAS
  widget:
    type: glances
    url: http://nas:61208
    record: true                       # store the values every metricsInterval seconds (default 60)
    thresholds:
      CPU: { above: 90, for: 5 }       # minutes past the limit before alerting
      "Disk /": { above: 85 }
      Battery: { below: 20 }
```

- **record:** the service page gets a **History** section with a chart per value (24h, 7d, 30d). Tiles get sparklines from it when the integration has none of its own. Raw values are kept 7 days, hourly averages as long as `history.retentionDays`.
- **thresholds:** keyed by field label (as shown on the tile). A value past its limit turns red right away. The alert channels hear about it once it has stayed there `for` minutes, and again when it's back.

Labels are read from formatted values too (`49%`, `5.0 GB`, `21.5 °C`). Both settings are also in the service editor.

Vaultwarden and other apps without a stats API can still be watched with an HTTP check, e.g. `ping: { type: http, url: https://vault/alive, expect: [200] }`.

### Prometheus export

Dashboard can be scraped by Prometheus (or Grafana Agent, VictoriaMetrics…) at `/api/export/metrics`:
- `dashboard_service_up`, `dashboard_service_latency_ms`, `dashboard_service_uptime_ratio` (last 24 hours) and `dashboard_service_last_check_timestamp_seconds` for every service with a status check, labelled `service`, `name` and `group`
- per service too: `dashboard_service_cert_days_left` (HTTPS checks), `dashboard_service_incident_open`, `dashboard_service_incident_started_timestamp_seconds`, `dashboard_service_incidents_24h`, `dashboard_service_maintenance` (planned maintenance) and `dashboard_service_alerts_muted` (notifications muted). Uptime leaves out failed checks during maintenance
- `dashboard_widget_value{service, field}`: the latest value of every recorded widget field (`record: true` or thresholds)
- `dashboard_device_up` and `dashboard_device_latency_ms` for every inventory device with an address, labelled `device` and `name`
- `dashboard_backup_last_ok`, `dashboard_backup_last_run_timestamp_seconds` and `dashboard_backup_last_size_bytes`
- `dashboard_update_available`, `dashboard_users`, `dashboard_sessions_active`, `dashboard_database_size_bytes`, `dashboard_process_uptime_seconds` and `dashboard_process_resident_memory_bytes`
- Dashboard's own work:
  - widgets: `dashboard_widget_fetch_ok`, `dashboard_widget_fetch_duration_ms` and `dashboard_widget_fetch_errors_total`, per `service`
  - alerts: `dashboard_alerts_sent_total` and `dashboard_alerts_failed_total`, per `channel`
  - checks: `dashboard_checks_total{result}`, `dashboard_monitor_pass_duration_ms`, `dashboard_monitor_last_pass_timestamp_seconds`
  - sign-ins: `dashboard_logins_total`, `dashboard_login_failures_total`
  - `dashboard_config_errors` (config files that failed to load)
  - process: `dashboard_process_cpu_seconds_total`, `dashboard_nodejs_heap_used_bytes`, `dashboard_nodejs_heap_total_bytes`, `dashboard_nodejs_eventloop_lag_seconds`
  - storage: `dashboard_table_rows{table}`, `dashboard_backups`, `dashboard_backups_size_bytes`, `dashboard_update_last_check_timestamp_seconds`
- finance, only with `finance.exportMetrics: true` (personal data, readable by anyone with an API token or access to your Prometheus): `dashboard_finance_account_balance{account, currency}`, `dashboard_finance_month_income`, `dashboard_finance_month_spending`, `dashboard_finance_budget_used_ratio{category}`, `dashboard_finance_goal_saved{goal}` and `dashboard_finance_goal_target{goal}`

The `_total` metrics are counters: they start again from zero when Dashboard restarts, so graph them with `rate()` or `increase()`.
- `dashboard_build_info{version}`

It needs an API token: create one under **Settings → Monitoring & alerts → API tokens** (admins). The token is shown once, with a ready-made `scrape_configs` block; only its hash is stored, it stops working if its admin is disabled or demoted, and it can be revoked any time.

```yaml
scrape_configs:
  - job_name: page
    metrics_path: /api/export/metrics
    authorization:
      credentials: dashboard_…
    static_configs:
      - targets: ["page.example.com"]
```

**Grafana dashboard:** import [`grafana/dashboard.json`](grafana/dashboard.json) (Dashboards → New → Import) and pick your Prometheus data source. It shows service status over time, response times, 24-hour uptime, certificates, outages (also as annotations), inventory devices, recorded widget values, Dashboard's own backups, updates, memory and database size, its internals (widget fetches, alerts sent, checks, sign-ins, CPU) and, in a collapsed row, finance. It needs Grafana 10 or newer.

For a panel on every exported metric, import [`grafana/dashboard-all-metrics.json`](grafana/dashboard-all-metrics.json) the same way. It adds service and device filters and covers what the main dashboard leaves out: maintenance and muted alerts, how long open outages have lasted, widget fetch errors, the backups kept on disk, the last update check and subscription costs.

## Actions

Admins get a ⋯ menu on Docker and Proxmox tiles:
- **Docker:** start, stop, restart.
- **Proxmox:** shut down, reboot, force stop and start, per VM or container.
- **Home Assistant:** for the entities listed in the widget, the tile itself has a switch for each light, switch, fan, input boolean and cover, and a run button for scenes and scripts. They act at once, without the confirm step. Only these services are ever called (turn on/off, open/close, run), and only on listed entities. Set `controls: false` to show states only.

Every action is confirmed first and recorded in the audit log. Only actions that make sense for the current state are offered, and the server checks that again.

## Docker auto-discovery

With `docker.discovery: true`, containers with `dashboard.*` labels appear as services (`page.*`, their older name, still works):

```yaml
labels:
  dashboard.group: Media
  dashboard.name: Jellyfin            # default: the container name
  dashboard.href: https://jellyfin.local
  dashboard.icon: jellyfin
  dashboard.description: Movies & TV
  dashboard.ping: "true"              # or a URL
  dashboard.size: wide                # a preset: small | wide | tall | large
  dashboard.tab: Media
  dashboard.alert: "false"
  # Any widget; without dashboard.widget.type you get a docker widget for this container.
  dashboard.widget.type: customapi
  dashboard.widget.url: http://jellyfin:8096/System/Info/Public
```

Discovered services join a YAML group with the same name, or get a new group. They're shown read-only in the editor. A container without `dashboard.widget.type` whose image matches an integration (`lscr.io/linuxserver/sonarr`, `jellyfin/jellyfin`…) gets a proposal there, with the labels to add ready to copy; nothing changes until you add them.

## Install as an app

Open the page in Chrome, Edge or Safari and choose **Install** / **Add to Home Screen**. Browsers only allow this over **HTTPS** (or on `localhost`), so put Dashboard behind your reverse proxy. Offline, the app shows the last loaded dashboard with an "Offline" badge.

## Language

Dashboard speaks English and French. `language: auto` (the default) follows each visitor's browser and falls back to English; `en` or `fr` sets one language for everyone. It's also under **Settings → General**. Dates, numbers and amounts follow the language too (`1 234,56 €` in French).

Your own words stay as you wrote them (service, group and category names), and so do the values integrations report on tiles ("running", "CPU"…): thresholds and history use those labels as keys. To add a language, translate `src/i18n/fr.ts` into a new file; `npm test` checks that every text the UI shows has a translation (`node scripts/i18n-keys.mjs --missing` lists what's left).

## Sign-in and error pages

Under **Settings → Pages**, or in `settings.yaml`:

```yaml
login:
  heading: "Welcome back"           # instead of "Sign in"
  message: "Family and friends only."
  footer: "Lost access? Ask Lucas."
  background: https://…/wallpaper.jpg   # its own background (or upload one in the settings)
  backLink: true                    # "Back to dashboard" (only when the dashboard is public)
  passwordForm: true                # false: single sign-on buttons only
  autoRedirect: authentik           # go straight to this provider
errorPages:
  logo: true
  notFoundHeading: "Lost?"
  notFoundMessage: "This corner of the lab is empty."
  errorHeading: "Something went wrong"
  errorMessage: "Try again in a minute."
```

- `autoRedirect` is skipped when the provider sends you back with an error, and `/login?local=1` always shows the sign-in page, so a broken provider can't lock you out. Signing out lands there too.
- `passwordForm: false` is ignored while no single sign-on provider is set up.
- Messages take basic Markdown.

## Settings page

Admins open `/settings` from the gear next to the search box, or from the account menu. The page has:
- **Sections:** General, Appearance (with the background), Layout, Refresh, Monitoring & alerts, Accounts & sign-in, Docker, Finance, and Backup & history. Each section has its own URL, e.g. `/settings#appearance`, and a search box finds any setting across all of them.
- **Logo:** under General, upload an image or give a URL. It is shown next to the title and on the sign-in page, and becomes the browser and installed-app icon (PNG or JPEG for the icon; other formats keep the letter icon).
- **Liquid Glass:** in Chrome and Edge, raised panes (search, menus, dialogs, the panel) and the hovered tile bend what is behind them at the rim, like the edge of a thick lens, with a faint colour fringe. Each pane gets a lens made for its own size and corner radius, so a small button and a wide card both bend the same few pixels at the edge and stay clear in the middle. Other browsers get the frosted version.
- **Themes:** each theme brings its colours, card style, background gradient and accent, and **Mode** picks its dark or light version (or follows the device). Picking a theme puts the accent back to the theme's own; a colour of your own, or **auto** from the wallpaper, still overrides it. **Card style** works the same way: "Theme's" follows the theme, and Glass, Liquid, Aero or Neon overrides it for every theme (picking another theme keeps it). Older settings keep loading: the removed themes (Dark, Light, Nord, Dracula, OLED, Sepia…) read as Violet Daybreak in their mode, the old default accent `#8b5cf6` as the theme's, and old `style:` and `background.gradient` keys are ignored and dropped on the next save.
- **Text on the accent:** buttons, pills and tabs filled with the accent write their label in white or black, whichever reads better on that accent (at least 4.5:1 for every built-in theme in both modes, and for any colour you pick). The light accents of the dark themes get black text.
- **Browser bar and app icon:** the browser's `theme-color` is the page colour of your look. In system mode the page gives one for the device's dark mode and one for its light mode, and the tab icon is drawn with the theme's accent in each. The installed app's manifest has room for one colour only, so it keeps the dark one.
- **Custom themes:** under Appearance, **New theme** copies any built-in theme: both its palettes, its card style, its exact gradient and how much that is softened in the other mode. Pick the card style and, for each of the **Dark** and **Light** palettes, the background, card, text, accent and status colours and how see-through the cards are, and optionally a gradient of your own; borders, hovers and chart lines are derived from them. A theme with both palettes follows **Mode** like a built-in one. The editor opens on the palette of the mode being previewed; switch to the other with **Palette**. The text contrast is checked as you go (a warning below 4.5:1). Themes can be duplicated, and exported or imported as JSON to share them. They're stored in `settings.yaml`:

  ```yaml
  theme: custom:mint-paper
  customThemes:
    - id: mint-paper
      label: Mint paper
      base: light                # the mode the gradient is made for; it's softened in the other one
      style: liquid              # glass (default) | liquid | aero | neon
      light: { page: "#e8f5ee", surface: "#ffffff", fg: "#1f3b2d", accent: "#0b7a56", surfaceOpacity: 0.6 }
      dark: { page: "#0c1f17", surface: "#12291f", fg: "#e8f5ee", accent: "#34d399", surfaceOpacity: 0.8 }
      gradient: { base: "#e8f5ee", blobs: ["#10b981", "#a7f3d0", "#0ea5e9"] }   # optional: glows on a base
      # or a true top-to-bottom gradient: add stops: [["#e8f5ee", 0], ["#10b981", 100]]
      wash: { dark: 0.5 }        # optional: how much of the page colour covers a true gradient in the other mode (0–1)
  ```

  Older custom themes have one palette under `colors` (in the mode `base` names) and keep working: they use it whatever the mode. In the editor, **Add a light palette** (or dark) gives such a theme the other one, starting from Violet Daybreak's.
- **Dropdowns** follow the theme: the open list uses the theme's colours and marks the chosen item with the accent (Chrome and Edge 135+ draw the whole list; other browsers colour the options).
- **Live preview:** theme, mode, accent colour, glow and font change on screen as you edit. Nothing is written until you **Save**, and **Discard** puts everything back.
- **Checks before saving:** values are validated as you type and problems are shown next to the field. Sections with unsaved changes or problems are marked in the sidebar.
- **Backup:** **Download config** saves all YAML files as a zip. They're exactly as on disk, so secrets that aren't in env vars are included. The page also has the version history and **Import from Homepage**.

Saving keeps the comments in `settings.yaml`, like the editor does.

## Backups

Every night (03:00 by default) Dashboard writes one zip to `data/backups/` and keeps the newest 7. Each zip holds:
- the config files, exactly as on disk
- a consistent copy of the database (history, users, finance), taken safely while Dashboard runs
- uploaded wallpapers, logos and profile pictures
- `secret.key`, which signs sessions and encrypts two-factor secrets

Under **Settings → Backup & history** you can turn them off, change the hour, how many to keep and the folder, run **Back up now**, and download or delete backups. A failed backup is reported on the alert channels. Downloads and deletions are in the audit log.

A backup on the same disk as the data doesn't survive that disk: point `backup.dir` at another disk or share, e.g. mount one in `docker-compose.yml` (`- /mnt/nas/page-backups:/backups`) and set `dir: /backups`.

```yaml
backup:
  enabled: true
  time: "03:00"     # server time
  keep: 7            # the newest 7 stay; older ones are deleted
  maxAgeDays: 30     # optional: also delete backups older than this (the newest always stays)
  dir: /backups     # optional; default data/backups
  moduleRetentionDays: 30  # how long a turned-off app keeps its data
```

**Turned-off apps:** when an app that holds data is turned off (finance, travel, watchlist, inventory, notes, tasks or stocks), Dashboard writes `page-module-<app>-<date>.zip` to the backup folder, with one JSON file per table. The app's data stays in the database for `moduleRetentionDays`: turn the app back on before then and nothing is lost (the archive is removed). After that, the app's data and its archive are both deleted, and the deletion is in the audit log. Nightly pruning never touches these archives. While an app is off, its background jobs (Firefly sync, recurring transactions, reminders, warranty alerts, watchlist sync) don't run.

Separately, `data/snapshots/` holds plain copies of the database taken before updates and database upgrades (see [Updating](#updating)). To use one: stop Dashboard, copy it over `data/page.db`, delete `page.db-wal` and `page.db-shm`, and start Dashboard again.

**Restore:** stop Dashboard, unzip the backup, copy `config/` over your config folder and `data/` over your data folder (delete `page.db-wal` and `page.db-shm` there first), and start Dashboard again. The zip holds secrets: keep it somewhere safe.

## Editing in the browser

Click the pencil next to the search box. You can:
- add, edit, delete and drag-reorder info widgets, groups, services and bookmarks
- set tabs, tile sizes and alerts
- open the settings page

**Layout:** services show as the real tiles, in the same grid as the dashboard, so you arrange and size them in one place:
- Drag a tile to move it, within its group or into another one. The other tiles make room as you go, and the dashed cell shows where it will land.
- Drag a tile's corner to resize it. Double-click the corner (or press Backspace on it) to fit the height to the content again. **Reset sizes** puts every tile back to its default size.
- Hover a tile (always shown on touch screens) for its edit and delete buttons; each group has a grip to reorder it, and buttons to add a service, edit or delete the group.
- With the keyboard: on a tile, press Space or Enter to pick it up, the arrow keys to move it, then Space or Enter to drop it. On its corner, the arrow keys resize it (Shift for bigger steps). Escape cancels a move or a resize.
- On phones tiles fill the width: you can still move them, and resize them on a wider screen.
- On touch screens, press and hold a tile briefly to start moving it, so a swipe still scrolls the page.

**Adding a service and its integration:**
- The **Integration** field is a search box: type a product (`sonarr`, `emby`, `forgejo`), a category (`downloads`, `network`) or words from what the tile shows. Arrow keys move through the results, `Enter` picks, `Esc` closes the list. With nothing typed it lists **Suggested** integrations (from the service's link, name and icon, and the image of a matching Docker container), the ones you **recently used**, then every integration by category.
- Picking one fills in what is already known: the service's link becomes its URL, and an empty name and icon come from the integration. Under the API key field is where to find it; a link opens the service's API docs.
- **Test connection** runs the integration once with the settings in the form, before saving, and shows the fields the tile would show, or what went wrong (wrong key, untrusted certificate, unreachable, not this service's API, no answer). Saved secrets stay on the server: testing an existing service uses its stored key without sending it to the browser.
- **Save** checks the settings against the integration's own rules and marks the fields at fault.

Each change is validated and written straight to the YAML file; comments on untouched entries are preserved. The editor is only downloaded when you open it. Only admins can edit; set `editing: false` to turn the editor off entirely.

**History and undo:**
- Every save keeps a copy of the file as it was just before, including edits you made by hand.
- After a save, the toast offers **Undo**.
- The **History** tab lists every version with who changed it and when, shows a diff, and can restore any of them. A restore can itself be undone.

**Import from Homepage:**
- In the editor, choose **Import**, pick your gethomepage.dev `services.yaml`, `bookmarks.yaml`, `settings.yaml`, `widgets.yaml` and `docker.yaml`, check the preview, then **Merge** (keep your groups, add new ones) or **Replace**.
- From a terminal: `npm run import:homepage -- /path/to/homepage/config` previews; add `--write` to save. Existing files are backed up first.
- Anything that can't be carried over exactly is listed, for example ICMP pings (kept, but they need ping permission in the container), unsupported widgets and custom formats.

## Accounts and sign-in

On first start, create the admin account at **Set up**. Add more people under **Edit → Users**. Roles:
- **admin**: can edit, run actions, manage users and history.
- **user**: can see items marked `users`, and do what `auth.userPermissions` allows (by default: the finance tracker, the travel log and the watchlist).
- **groups** add to that: see items shown to the group, and extra permissions (see "Groups and permissions").

```yaml
auth:
  publicView: true            # false: everything requires signing in
  baseUrl: https://home.example.com   # public URL, needed for SSO behind a proxy
  local: { enabled: true }    # username/password accounts stored in Dashboard
  providers:                  # single sign-on (callback: <baseUrl>/api/auth/oauth/<id>/callback)
    - id: authentik
      type: oidc              # oidc | google | github
      name: Authentik
      issuer: https://auth.example.com/application/o/page/
      clientId: page
      clientSecret: "{{HOMEPAGE_VAR_OIDC_SECRET}}"
      signup: false           # only people who already have a Dashboard account may sign in
      adminGroup: admins      # members become admins
    - { id: google, type: google, clientId: "…", clientSecret: "{{HOMEPAGE_VAR_GOOGLE_SECRET}}" }
    - { id: github, type: github, clientId: "…", clientSecret: "{{HOMEPAGE_VAR_GITHUB_SECRET}}" }
  ldap:
    enabled: true
    url: ldap://lldap:3890
    bindDN: uid=admin,ou=people,dc=example,dc=com
    bindPassword: "{{HOMEPAGE_VAR_LDAP_PASSWORD}}"
    baseDN: ou=people,dc=example,dc=com
    userFilter: (uid={{username}})
    adminGroup: cn=admins,ou=groups,dc=example,dc=com
  proxy:                      # forward auth (Authelia, Authentik, Traefik…)
    enabled: true
    secret: "{{HOMEPAGE_VAR_PROXY_SECRET}}"   # the proxy must send it as X-Page-Proxy-Secret
```

**Who can sign in through SSO:** with `signup: false` (the default for Google, GitHub and OIDC), a person can sign in only if:
- they have signed in before, or
- the provider confirms their email and it matches an existing Dashboard user. Add the user with that email under **Users** first.

Everyone else is refused. Unverified emails are never used to match. LDAP and proxy logins create accounts automatically unless you set `signup: false` on them.

**Proxy sign-in** trusts the `Remote-User`, `Remote-Email`, `Remote-Name` and `Remote-Groups` headers. It only does so when the request also carries the shared secret, so make sure only your proxy can reach Dashboard, and configure the proxy to add the header.

**Profile:** everyone can open **Profile** from the account menu. There you can set a display name, upload a profile picture (PNG, JPEG, WebP, GIF or AVIF, up to 2 MB) and change your password if you have one. Email, role and SSO links stay with admins, because the email is what links SSO sign-ins to accounts.

**Uploads:** profile pictures and uploaded wallpapers are kept in `data/uploads/`. Back up the data folder to keep them. They are served at unguessable URLs without signing in, because the wallpaper also shows to anonymous viewers.

**Visibility:** add `visible: users` or `visible: admins` to a group, service, bookmark group or info widget to hide it from people below that role. Or name groups, `visible: [family, media]`, to show it only to their members (and admins). A service inside a group needs to pass both the group's and its own. The page and every API enforce this. Finance tiles default to `users`.

### Groups and permissions

Create groups under **Settings → Accounts & sign-in → Groups**:
- **Members** are added by hand (the people icon on a user), or automatically. A group's *sign-in groups* are names as your SSO provider (the `groupsClaim`), LDAP (`memberOf`) or proxy (`Remote-Groups`) reports them. Members join at each sign-in and leave when the provider no longer lists them. Hand-made memberships are never touched.
- **Permissions** are on top of `auth.userPermissions`:
  - `finance`: the finance tracker, its tile and its API.
  - `travel`, `watchlist`: those apps.
  - `inventory`: the device inventory.
  - `notes`: reading and writing notes and runbooks.
  - `tasks`: the task boards (each person's boards are their own).
  - `stocks`: the stock portfolio and research pages (each person's portfolios are their own).
  - `actions`: start, stop and restart buttons on services the person can see.
- Admins have every permission and see everything.

```yaml
auth:
  userPermissions: [finance, travel, watchlist]   # what every signed-in user may do (this is the default); [] for nothing
```

### Security

From the account menu, **Security**:
- **Two-factor sign-in (TOTP):** scan the QR code with an authenticator app (Aegis, 2FAS, Google Authenticator, 1Password…) and confirm a code. Signing in with a password (local or LDAP) then asks for a code too, or one of ten one-time recovery codes. SSO sign-ins rely on the provider's own second factor. The secret is stored encrypted with the session key (`HOMEPAGE_SECRET` or `data/secret.key`), so keep that key with your backups.
- **Signed in:** every device with a session, its address and when it was last used. Sign out one, or all the others. Changing your password or turning on 2FA signs out the other devices.
- **Keep me signed in:** on the sign-in page. Unticked, the session ends when the browser closes, or after 12 idle hours.

Admins, on each user:
- **Link to set a password:** a one-time link, valid 48 hours. Use it to invite someone, or when they forgot their password. Using it signs them out everywhere.
- **Turn off two-factor sign-in:** for a lost phone.
- **Sign out everywhere.** Disabling an account or setting its password does this too.
- **Audit log:** the full history below the accounts list (sign-ins, failed attempts, account and config changes, actions). Search it by user, action or detail.

Sessions are rows in the database now, so they can be revoked. Signing in again once after upgrading to this version is expected.

## Finance tracker

Signed-in users get **Finance** in the header (the wallet button) and the account menu:
- **Overview:** totals for the month or year, the money flow, budgets, a category donut, 12 months of income and spending, and the running balance.
- **Flow:** a Sankey chart of where the money came from (income by category) and where it went (spending by category), with what was saved, or taken from savings when spending was higher. Categories under 2% are grouped as "Other". Hover a band for its amount and share.
- **Export:** the **Export** button on the money flow (Overview and Flow) saves just the chart, cropped and on a transparent background, as a PNG image or an SVG you can edit; or a CSV of every band (source, target, amount, share). **Report (PDF)** opens a one-page summary of the period (totals, the flow, spending by category, budgets) and the print dialog: choose **Save as PDF**. The report always prints dark on white, whatever the theme. Open it any time at `/finance/report?period=2026-09` (or a year, `?period=2026`).
- **Quick entry:** at the top of every tab. **Repeat** makes it a recurring transaction from that date. ☆ saves it as a **shortcut**: a one-tap button above the form that adds it again today, in the currency it was saved in. Remove a shortcut with its ×.
- **Transactions:** quick entry at the top, search and filter, edit and delete. **Export CSV** downloads the period with the current filters. **All** downloads every transaction, and **JSON** gives the same data as JSON. The CSV opens in Excel and imports back into Dashboard as is. Text starting with `=`, `+`, `-` or `@` gets a leading `'`, so spreadsheets don't run it as a formula.
- **Accounts:** bank accounts, cash, cards and savings, each with its balance (opening balance plus its transactions) and a 12-month balance line. Accounts named by Firefly III or a CSV import appear by themselves. **Transfer** moves money between two of your accounts (asking for the amount received when their currencies differ): it changes both balances but is never income or spending, and deleting one side deletes both. The **account picker** in the header shows one account's totals, charts and transactions; quick entry adds to the account you're viewing (or the last one used), and a CSV import can go into an account. Renaming an account renames it on its transactions; accounts with transactions can be archived, empty ones deleted.
- **Currency:** the picker in the header shows everything in another currency, remembered per browser. Transactions in other currencies are converted at the latest ECB reference rates (via Frankfurter, no key, cached 6 hours and kept for offline use). Budgets are converted too. New transactions and imports use the currency being shown. A currency without an ECB rate is listed but left out of the totals, and the page says how many transactions that affects.
- **Plan:**
  - Your balance today, what to expect at the end of the month and in 12 months, and a chart of the last 6 months with the next 12 projected (dashed).
  - The projection adds the recurring transactions to the average of everything else over the last three full months. It's a trend, not a promise.
  - **Recurring transactions** (rent, salary, subscriptions, every n weeks, months or years, with an optional end date) are added as real transactions on their date, checked hourly.
  - A start date in the past fills in the occurrences since then. Months keep their day: the 31st becomes the 28th in February and the 31st again in March.
  - Pausing stops new ones; resuming adds what came due meanwhile. Deleting a rule keeps what it already added, and a deleted occurrence never comes back.
- **Subscriptions:** streaming, domains, servers… Each is a recurring payment (it adds its transaction when it renews, and counts in the Plan), with a link, notes, the account it is paid from and a reminder:
  - Cards show the price, the billing cycle and the next renewal; the totals show what they cost per month and per year in the currency shown, and per category.
  - **Remind me N days before** sends a notice through your alert channels before each renewal, once per renewal. A **cancel by** date (a trial ending, a notice period) gets its own reminder.
  - **Track a recurring payment** turns an existing one from the Plan into a subscription (the card icon there does the same). Pausing stops it adding transactions; **End** stops it after today.
  - The webhook receives `{ kind: "subscription", level, message, subscription, date, days, amount, currency, url }`. With `exportMetrics`, `dashboard_finance_subscription_monthly_cost` gives each running one's monthly cost.
- **Savings:**
  - Goals with a target and an optional deadline. Each shows what is put aside, the share reached, and how much a month it takes to make the deadline.
  - **Put aside** and **Take out**, or the **Savings** button in the header, record moves between your own pots. They are not spending, so they stay out of the totals and charts.
- **Categories:** pick each category's chart colour. The eight palette colours are checked to stay apart, also for colour-blind people. Beyond that, **Custom** lets a category take any colour and keep its own band in the charts, at the cost of that guarantee. Categories with no colour are grouped as "Other". Renaming to an existing name merges the two (rules, recurring payments and shortcuts follow). Each category can have a **monthly budget**: the Overview shows how much of it is used (×12 in the year view), and an alert is sent when it runs out.
  - **Subcategories:** put a category under another one (Food › Restaurants), one level deep. A subcategory without its own colour shows as its parent in the charts; its spending counts towards the parent's budget as well as its own. Filtering transactions by a parent includes its subcategories. Deleting a parent moves its subcategories to the top level.
  - **Rules:** "description contains NETFLIX → Subscriptions" (or starts with, is exactly, or a regular expression, optionally for one account only). A transaction added without a category, by hand, from a CSV or Excel import, from Firefly III or by a recurring payment, gets the category of the first rule that matches; a category it already has is kept. Reorder rules to decide which wins, try a description to see which one matches, and **Apply to uncategorised transactions** to fill in older ones. The import preview marks the categories a rule chose with ✦.
- **Import:**
  - Upload a bank CSV or Excel (.xlsx) export and match its columns. For Excel, the first sheet with data is read, and dates and amounts are taken as Excel stores them. Old .xls and .ods files need saving as .xlsx or .csv first. Dashboard guesses them from English and French headers and handles decimal commas, day-first dates and debit/credit columns.
  - The mapping is remembered.
  - Importing the same file again adds nothing.

```yaml
finance:
  currency: EUR                 # default currency for totals, charts and budgets (others are converted)
  fireflyService: money.firefly # optional: sync daily from this Firefly III widget's service
  budgetAlerts: over            # over: alert when a budget is used up; warn: also at 80%; off
  exportMetrics: false          # true: balances, budgets and goals in the Prometheus export
```

Budget alerts go to the same channels as service alerts, at most once per category, threshold and month. The webhook receives `{ kind: "budget", level, message, category, spentCents, budgetCents }`.

Add a `finance` widget to a tile to see it on the dashboard; bigger tiles show more charts.

## Travel log

**Travel** (in the Apps menu) keeps track of where you've been:
- **Map:** a dotted globe that slowly turns (drag it, or pick a country) with the countries you've visited in your accent colour, the ones you want to visit outlined, and the cities you've been to glowing. **Flat map** shows the same as a world map. Pick a country to mark it as visited, lived there or want to go, and see your trips there.
- **Stats:** countries out of 195 (UN members and the two observers) and the share of the world, continents, cities, trips, days away this year, and your longest trip.
- **Trips:** a name, dates, the stops in order (search a city, or add a whole country), a rating, notes, and who came along. Companions (other Dashboard users) see the trip on their own map and in their stats; only you can change it, and they can remove it from their list.
- **Places:** every country and city you've marked, with search to add more.

Each person has their own log. It needs the `travel` permission, which signed-in users have by default (see `auth.userPermissions`). City search uses Open-Meteo's free place search through Dashboard; everything else (the map included) works offline. Country flags use the Twemoji Country Flags font (Twemoji graphics by Twitter, CC-BY 4.0) so they also show on Windows.

## Watchlist and reading list

**Watchlist** (in the Apps menu) keeps the books, movies, shows and games you want to get to:
- **Add:** pick the kind and type a title. For books, Dashboard searches Open Library as you type: pick one to get its cover, author, year and page count. Everything else you type yourself.
- **Statuses:** in progress, planned, finished and dropped, each with its own tab, and a filter by kind. Starting something records the date; finishing it records that too and fills in the progress.
- **Each item:** progress (pages, episodes, minutes or hours, shown on the cover while in progress), a rating out of 5, and notes.
- **Stats:** what you're on, what's planned, what you finished this year by kind, and the pages read.
- **Lists and tags:** put an item on a list of your own ("Summer 2026", "Classics") and give it tags; filter by both above the covers.
- **Sync from Jellyfin or Plex:** pick one of the dashboard's Jellyfin or Plex services and your name there. Once a day (or with **Sync now**), the movies and shows you watched there are marked finished here, and added (tagged `synced`) when missing. On Plex, a show with episodes watched is marked in progress. Items are matched by their TMDB/IMDb id, or by kind, title and year. Nothing ever moves back: a finished or dropped item stays as it is.

Each person's list is private. It needs the `watchlist` permission, which signed-in users have by default. The sync uses the API key of the Jellyfin or Plex widget, so anyone with the watchlist permission who can see that service can read the play history of any account on that server: only offer it to people you trust with that.

## Notes and runbooks

**Notes** (in the Apps menu) holds runbooks, how-tos and anything worth writing down, for everyone with the `notes` permission (admins, or a group that grants it):
- Markdown with headings, **bold**, *italic*, `code`, code blocks (with a copy button), bullet and numbered lists, `- [ ]` checklists, quotes and links. **Preview** shows it before saving. New notes start from a small runbook outline.
- **Linked services:** link a note to any number of services. It then shows as the **Runbook** on those services' pages (the first, oldest note open, longer ones folded), and the maintenance menu (the wrench) links to it. Runbooks are readable by everyone who can see the service, also without the notes permission, so don't keep secrets in a linked note.
- A service renamed or moved to another group gets a new id: its notes then show the old id in orange, to link again.
- Search covers titles and text. Every change is in the audit log, and each note says who edited it last.

## Inventory

**Inventory** (in the Apps menu) lists the devices on your network, for everyone with the `inventory` permission (admins, or a group that grants it):
- name, kind, IP or host name, MAC, location, vendor, model, serial, purchase date and price, warranty end, tags and notes, and the dashboard service it runs (linked to its page)
- **live status:** each device with an address is checked every 30 seconds, with a ping, or a TCP port if you give one (ping needs `NET_RAW` in Docker; a port works everywhere)
- **Wake-on-LAN:** the power button sends the magic packet (to the device's broadcast address, default `255.255.255.255:9`). It needs the `actions` permission too, and is in the audit log.
- **warranty reminders:** the alert channels hear about a warranty ending `inventory.warrantyDays` days before (30 by default, `0` turns it off), once per device
- **CSV:** **Export CSV** downloads every device; **Import CSV** reads a file whose first row names the columns (any order, as in the export). Devices are matched by MAC (or name), so importing an export again updates instead of duplicating.

Services can be woken too: give one `wol: { mac: AA:BB:CC:DD:EE:FF, broadcast: 192.168.1.255 }` (or just `wol: AA:BB:…`) and its ⋯ menu gets **Wake**.

In Docker, a broadcast only reaches your LAN with `network_mode: host`; on a bridge network, give the subnet's broadcast address of a network the container can route to.

## Tasks

**Tasks** (in the Apps menu) is a kanban board for everyone with the `tasks` permission. Boards are private to the person who made them.
- A first board comes with **To do**, **In progress** and **Done**. Add, rename, reorder and delete columns from each column's ⋯ menu (a column must be empty to be deleted). Any column can be marked as holding finished tasks.
- **Tasks** have a title, Markdown notes, a priority, a due date and labels. Type in a column's box and press Enter to add one; click a task to edit it.
- **Drag** a task within its column or to another one (or focus it and use Space and the arrow keys). A task that reaches a "finished" column is struck through and no longer counts as open; overdue tasks show in red.
- **List view** shows every task of the board in one table: sort by a heading, and change a task's column in place.
- Filter by text, label or priority. Dragging is paused while a filter is on, since only some tasks are showing.
- Keep several boards (the **+** next to the board's name); deleting a board deletes its tasks.

### Claude and other MCP clients

Dashboard serves your task boards as an [MCP](https://modelcontextprotocol.io) server at `/api/mcp`, so Claude can add, change, move, complete and delete your tasks. It runs on your Claude plan: Dashboard never calls Claude itself, so no API key is involved. The **Connect Claude** button (the robot, in **Tasks**) has both setups.

The tools are `list_boards`, `get_board`, `get_task`, `search_tasks`, `add_task`, `update_task`, `move_task`, `complete_task`, `delete_task` and `task_summary`. Boards, columns and lanes can be named by id or by name. They go through the same checks as the page, so the same limits and rules apply. A board already open in the browser shows Claude's changes on its next refresh. Claude only ever reaches the boards of the person who connected it, and needs the `tasks` permission.

**Claude Code (or any MCP client that takes a header):** in **Connect Claude**, **Create token** (shown once), then run the command it gives you:

```sh
claude mcp add --transport http dashboard http://<host>:3000/api/mcp --header "Authorization: Bearer dashboard_…"
```

**claude.ai, on the web and the phone apps:** claude.ai connects from Anthropic's servers, so Dashboard must be reachable from the internet over HTTPS (see below). Then:

1. Set `auth.baseUrl` to the public address (e.g. `https://dash.example.com`). The OAuth addresses are built from it.
2. In claude.ai, **Settings → Connectors → Add custom connector**, with the URL `https://dash.example.com/api/mcp`. Leave the OAuth fields empty.
3. claude.ai sends you to Dashboard: sign in if needed, and **Allow**. The connector then works in every Claude app signed in to your account.

Behind the scenes, Dashboard is a small OAuth 2.1 authorization server: `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server` for discovery, `/api/oauth/register` for dynamic client registration, the consent page at `/oauth/authorize`, and `/api/oauth/token`. Codes are used once, last 10 minutes and need PKCE (S256). The token an app receives is a tasks token like the ones above, named after the app. There are no refresh tokens: the token works until you revoke it.

**Revoking:** in **Connect Claude**, or for admins, everyone's under **Settings → Monitoring & alerts → API tokens**. After a revoke, claude.ai has to be connected again. A Claude token can't read the Prometheus export, and a metrics token can't reach the boards. Registrations, approvals and refusals are in the audit log.

#### Reaching Dashboard from the internet

Any HTTPS reverse proxy works. Two that need no open port:

- **Cloudflare Tunnel:** run `cloudflared` with a public hostname pointing at `http://localhost:3000` (or `http://page:3000` from another container).
- **Tailscale Funnel:** `tailscale funnel --bg 3000` publishes it at `https://<machine>.<tailnet>.ts.net`.

Exposing the whole dashboard means anyone can reach its sign-in page. Set `auth.publicView: false`, use strong passwords, and turn on two-factor sign-in. To publish only what claude.ai needs, limit the tunnel to these paths: `/api/mcp`, `/api/oauth/`, `/.well-known/oauth-`, `/oauth/authorize`, and for signing in `/login`, `/api/auth/` and `/_next/`. With `cloudflared`'s config file:

```yaml
ingress:
  - hostname: dash.example.com
    path: ^/(api/mcp|api/oauth/|\.well-known/oauth-|oauth/authorize|login|api/auth/|_next/)
    service: http://localhost:3000
  - service: http_status:404
```

## Stocks

**Stocks** (in the Apps menu) tracks share portfolios and looks companies up, for everyone with the `stocks` permission. Portfolios are private to the person who made them. Prices, dividends and company figures come from Yahoo Finance, without an account or a key.
- **Transactions:** record each buy and sell (symbol, date, shares, price in the share's own currency, fees). Everything else is worked out from them.
- **Portfolio:** value, cost, unrealised and realised gains (average-cost method), today's change, value over time against the money invested, time-weighted performance against an index (S&P 500, Nasdaq 100, CAC 40, Euro Stoxx 50 or MSCI World), holdings, and allocation by holding, sector or currency. Shares quoted in another currency are converted at each day's rate; splits are applied automatically.
- **Dividends:** received per year and per payment, worked out from the shares held on each ex-dividend day (before tax, so your broker's figure may differ a little).
- **Several portfolios** (a PEA and a brokerage account, say), each shown in its own currency, or all of them together.
- **Watched:** symbols to follow without owning them.
- **Research page** (search a company, or click a holding): price over 1 month to all time, market value, P/E, P/S, P/B, free-cash-flow and dividend yields, net debt, and charts of revenue, net income, earnings per share, free cash flow, margins, EBITDA, cash and debt, share count, return on equity and dividend per share, by year or by quarter where Yahoo has quarters. Funds and indexes show their price only.

Yahoo's endpoints are unofficial: Dashboard keeps the last answer to every request in its database and shows it when Yahoo doesn't respond, and a symbol Yahoo no longer knows is valued at the last price you paid, with a notice. Prices are kept for 15 minutes, company figures for 12 hours.

## Keyboard

- `Ctrl/⌘ K`: command palette, on every page. Fuzzy-search services, bookmarks, tabs, Finance and every settings section; `Enter` opens, `⇧ Enter` opens a service's details page.
  - Admins can also run container and VM actions (type the service name, pick "Actions for…", confirm with `Enter`), switch the theme, mode and glow, or open the editor.
  - Editors can add a service from there: `add sonarr` (or just `sonarr`) offers **Add Sonarr / Radarr…**, which opens the editor's new-service dialog with that integration chosen.
  - Services are also found by their integration's name, aliases and category: `sonarr` or `downloads` finds your Sonarr tile whatever you called it.
  - Recently used entries are listed first.
- `m`: open or close the monitoring panel. The pulse button in the header does the same. It shows every checked service, down ones first, with latency, 24-hour uptime, how long an outage has lasted and why, and certificates about to expire. Filter by down/up or by name; click one for its details page.
- `/`: focus the filter
- `Enter` in the filter: open the first match
- `Esc`: clear the filter
