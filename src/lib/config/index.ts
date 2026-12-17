import { loadConfig, type LoadedConfig } from "./load";
import { noteDiscovered } from "./watch";
import { discover, mergeDiscovered, type DiscoveredService } from "../discovery";

/** Services found through Docker labels (when discovery is on), and why some hosts couldn't be asked. */
export async function discovered(cfg: LoadedConfig = loadConfig()): Promise<{ services: DiscoveredService[]; errors: string[] }> {
  const { discovery, hosts } = cfg.settings.docker;
  if (!discovery || !hosts.length) return { services: [], errors: [] };
  const found = await discover(hosts);
  noteDiscovered(JSON.stringify(found.services));
  return found;
}

/** File config plus services discovered from Docker labels (when enabled). */
export async function getConfig(): Promise<LoadedConfig> {
  const cfg = loadConfig();
  const found = await discovered(cfg);
  if (!found.services.length && !found.errors.length) return cfg;
  return {
    ...cfg,
    services: mergeDiscovered(cfg.services, found.services),
    errors: [...cfg.errors, ...found.errors],
  };
}
