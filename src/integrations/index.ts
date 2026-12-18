import { CATEGORIES, type Integration, type IntegrationInfo } from "./types";
import { docker } from "./docker";
import { portainer } from "./portainer";
import { proxmox } from "./proxmox";
import { uptimekuma } from "./uptimekuma";
import { customapi } from "./customapi";
import { pihole } from "./pihole";
import { adguard } from "./adguard";
import { unifi } from "./unifi";
import { firefly } from "./firefly";
import { ghostfolio } from "./ghostfolio";
import { homeassistant } from "./homeassistant";
import { truenas } from "./truenas";
import { synology } from "./synology";
import { calendar } from "./calendar";
import { rss } from "./rss";
import { finance } from "./finance";
import { stocks } from "./stocks";
import { prometheus } from "./prometheus";
import { grafana } from "./grafana";
import { glances } from "./glances";
import { netdata } from "./netdata";
import { metric } from "./metric";
import { dockhand } from "./dockhand";
import { arcane } from "./arcane";
import { snmpIntegration } from "./snmp";
import { pbs } from "./pbs";
import { opnsense } from "./opnsense";
import { pfsense } from "./pfsense";
import { npm } from "./npm";
import { traefik } from "./traefik";
import { tailscale } from "./tailscale";
import { netbird } from "./netbird";
import { cloudflare } from "./cloudflare";
import { authentik, gitea, immich, nextcloud, paperless, speedtest, vaultwarden } from "./apps";
import { homeassistantEnergy } from "./energy";
import { arr, jellyfin, overseerr, plex, qbittorrent, sabnzbd, tautulli, transmission } from "./media";
import { frigate, gotify, ntfy, scrutiny } from "./homelab";
import { minecraft } from "./minecraft";
import { pelican } from "./pelican";
import { wireguard } from "./wireguard";
import { wgdashboard } from "./wgdashboard";

// The integration registry. Each integration is one definition (metadata, form, schema and code)
// in its own module; to add one, write it and list it here. Everything else (the editor's
// picker and form, which configs are masked, which services offer actions, the README table) is
// read from these definitions.

/** The definitions, each listed after the ones it reads best next to; the catalog groups them by category. */
const definitions: readonly Integration[] = [
  docker, portainer, dockhand, arcane, proxmox,
  pbs, truenas, synology, scrutiny,
  pihole, adguard, unifi, opnsense, pfsense, traefik, npm, tailscale, netbird, cloudflare, wireguard, wgdashboard, speedtest, snmpIntegration,
  uptimekuma, prometheus, grafana, glances, netdata, metric, customapi,
  jellyfin, plex, tautulli, overseerr, immich,
  arr, qbittorrent, transmission, sabnzbd,
  homeassistant, homeassistantEnergy, frigate,
  authentik, vaultwarden,
  nextcloud, paperless, calendar, rss, gotify, ntfy,
  finance, stocks, firefly, ghostfolio,
  gitea,
  pelican, minecraft,
];

/** Every integration, in catalog order: by category (CATEGORIES order), in list order inside one. */
export const integrationList: readonly Integration[] = [...definitions]
  .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));

const byType = new Map(integrationList.map((i) => [i.type, i]));

/** The integration behind `widget.type`, if there is one. */
export const getIntegration = (type: string): Integration | undefined => byType.get(type);

/** The browser's view of an integration: its metadata, no code or schema (those stay on the server). */
export function integrationInfo(i: Integration): IntegrationInfo {
  const { type, label, category, description, icon, aliases, docs, detect, stability, fields } = i;
  return { type, label, category, description, icon, aliases, docs, detect, stability, fields, hasActions: !!i.actions, keyHint: fields.find((f) => f.secret)?.help };
}

/** Every integration's info, in catalog order (served at /api/integrations). */
export const integrationCatalog = (): IntegrationInfo[] => integrationList.map(integrationInfo);
