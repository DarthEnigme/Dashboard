import { z } from "zod";
import { defineIntegration } from "./define";
import { actionDone, containerActions, containerTarget, parseContainers, type ContainerSummary } from "./containers";
import { msg } from "@/i18n";
import { connect } from "./client";
import { httpSettings, urlField, selfSigned, keyField } from "./common";

const schema = httpSettings.extend({
  /** API key (Settings → API Keys); sent as X-Api-Key. */
  key: z.string().min(1),
  /** Environment id ("0" is the local Docker host). */
  env: z.union([z.string(), z.number()]).transform(String).default("0"),
});
type Cfg = z.infer<typeof schema>;

export interface ArcaneContainer {
  id: string;
  names: string[];
  image: string;
  state: string;
  status: string;
  updateInfo?: { hasUpdate?: boolean };
}
interface ArcaneList<T> {
  success?: boolean;
  data: T;
}

export function fromArcane(c: ArcaneContainer): ContainerSummary {
  return {
    id: c.id,
    name: (c.names[0] ?? c.id.slice(0, 12)).replace(/^\//, ""),
    state: c.state,
    status: c.status,
    updateAvailable: c.updateInfo?.hasUpdate,
  };
}

const client = (cfg: Cfg, signal?: AbortSignal) => {
  const c = connect(cfg, { signal, auth: { kind: "header", name: "X-Api-Key", value: cfg.key } });
  const env = `/api/environments/${encodeURIComponent(cfg.env)}`;
  return {
    get: <T,>(path: string) => c.json<ArcaneList<T>>(`${env}/${path}`).then((r) => r.data),
    post: (path: string) => c.fetch(`${env}/${path}`, { method: "POST", timeoutMs: 60_000 }),
  };
};

const listContainers = (cfg: Cfg, signal?: AbortSignal) => client(cfg, signal).get<ArcaneContainer[]>("containers?limit=1000").then((cs) => cs.map(fromArcane));

/** Arcane (getarcane.app): containers running/stopped/unhealthy, projects, image updates, and per-container actions. */
export const arcane = defineIntegration<typeof schema>({
  type: "arcane",
  label: msg("Arcane"),
  category: "infrastructure",
  description: msg("Running / stopped / unhealthy containers, projects, image updates; start/stop/restart per container"),
  icon: "mdi-docker",
  detect: { ports: [3552], images: ["arcane"] },
  stability: "stable",
  fields: [
    urlField("http://arcane:3552"),
    keyField("API key", "Settings → API Keys."),
    { key: "env", label: "Environment ID", placeholder: "0", help: "0 is the local Docker host." },
    selfSigned(),
  ],
  schema,
  async fetch(cfg, { signal }) {
    const [containers, projects] = await Promise.all([
      listContainers(cfg, signal),
      client(cfg, signal)
        .get<unknown[]>("projects?limit=1000")
        .then((p) => (Array.isArray(p) ? p.length : undefined))
        .catch(() => undefined),
    ]);
    return parseContainers(containers, { stacks: projects, updates: containers.some((c) => c.updateAvailable !== undefined) });
  },
  actions: {
    async list(cfg) {
      return containerActions(cfg.env, await listContainers(cfg));
    },
    async run(cfg, action, target) {
      const id = containerTarget(cfg.env, action, target);
      const c = (await listContainers(cfg)).find((x) => x.id === id);
      if (!c) throw new Error("Container not found");
      const res = await client(cfg).post(`containers/${encodeURIComponent(c.id)}/${action}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; detail?: string };
        throw new Error(body.detail ?? body.error ?? body.message ?? `HTTP ${res.status} from Arcane`);
      }
      return actionDone(c.name, action);
    },
  },
});
