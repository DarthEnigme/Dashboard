import { z } from "zod";
import { mcStatus, type McStatus } from "@/lib/minecraft";
import type { WidgetResult } from "./types";
import { defineIntegration } from "./define";
import { msg } from "@/i18n";

const schema = z.object({
  host: z.string().min(1),
  /** Default 25565 (Java) or 19132 (Bedrock). */
  port: z.coerce.number().int().min(1).max(65535).optional(),
  edition: z.enum(["java", "bedrock"]).default("java"),
});

export function minecraftResult(s: McStatus): WidgetResult {
  const full = s.max > 0 && s.online >= s.max;
  return {
    fields: [
      { label: "Players", value: `${s.online} / ${s.max}`, raw: s.online, status: full ? "warn" : "ok" },
      { label: "Version", value: s.version || "–" },
      { label: "Ping", value: `${s.latencyMs} ms`, raw: s.latencyMs },
    ],
    list: [
      ...(s.motd ? [{ label: "MOTD", value: s.motd }] : []),
      ...s.players.map((p) => ({ label: p, value: "online", status: "ok" as const })),
    ],
  };
}

/** Minecraft server status (Java or Bedrock): players, version, ping and who is online. No plugin needed. */
export const minecraft = defineIntegration<typeof schema>({
  type: "minecraft",
  label: msg("Minecraft server"),
  category: "games",
  description: msg("Players online/max, version, ping, the MOTD and who is online (Java). Talks the game's own status protocol: no plugin or query port needed"),
  icon: "minecraft",
  aliases: ["Java", "Bedrock"],
  detect: { ports: [25565, 19132], images: ["itzg/minecraft"] },
  stability: "experimental",
  fields: [
    { key: "host", label: "Host", placeholder: "mc.example.com" },
    { key: "edition", label: "Edition", kind: "select", options: ["java", "bedrock"], placeholder: "java" },
    { key: "port", label: "Port", kind: "number", placeholder: "25565 (Java) / 19132 (Bedrock)" },
  ],
  schema,
  async fetch(cfg) {
    return minecraftResult(await mcStatus(cfg.edition, cfg.host, cfg.port));
  },
});
