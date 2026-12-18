import { describe, expect, it } from "vitest";
import { ALERT_CHANNEL_DEFS, ALERT_CHANNELS } from "@/lib/alertChannels";
import { ALERT_SENDERS } from "@/lib/alertSend";
import { configuredChannels } from "@/lib/alerts";
import { maskRaw } from "@/lib/config/sanitize";
import { MASK, settingsSchema } from "@/lib/config/schema";

// What every alert channel definition promises, checked for all of them at once: adding a channel
// that breaks one of these fails here, not in Settings or when an alert should have gone out.

const getPath = (o: unknown, path: string) => path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);

/** Settings with every field of every channel filled in. */
function everythingFilled() {
  const alerts: Record<string, unknown> = {};
  for (const f of ALERT_CHANNEL_DEFS.flatMap((c) => c.fields)) {
    const path = f.key.split(".").slice(1);
    let o = alerts;
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[path.at(-1)!] = f.kind === "number" ? 587 : `v-${f.key}@example.com`;
  }
  return { alerts };
}

describe("alert channel definitions", () => {
  it("have unique ids and a label", () => {
    expect(new Set(ALERT_CHANNELS).size).toBe(ALERT_CHANNELS.length);
    for (const c of ALERT_CHANNEL_DEFS) expect(c.label.trim(), c.id).not.toBe("");
  });

  it("offer a field in the form for every setting a channel needs", () => {
    for (const c of ALERT_CHANNEL_DEFS) {
      const keys = c.fields.map((f) => f.key);
      expect(c.requires.length, c.id).toBeGreaterThan(0);
      expect(c.requires.filter((k) => !keys.includes(`alerts.${k}`)), c.id).toEqual([]);
      for (const k of keys) expect(k.startsWith("alerts."), k).toBe(true);
    }
  });

  it("use settings the schema keeps, so a filled-in form turns every channel on", () => {
    const { alerts } = settingsSchema.parse(everythingFilled());
    expect(configuredChannels(alerts)).toEqual(ALERT_CHANNELS);
  });

  it("never send a secret field to the browser, and mask nothing else", () => {
    const raw = everythingFilled();
    const masked = maskRaw("settings", raw) as Record<string, unknown>;
    for (const f of ALERT_CHANNEL_DEFS.flatMap((c) => c.fields)) {
      expect(getPath(masked, f.key), f.key).toBe(f.secret ? MASK : getPath(raw, f.key));
    }
  });

  it("each have a way to send, and nothing sends that isn't defined", () => {
    expect(Object.keys(ALERT_SENDERS).sort()).toEqual([...ALERT_CHANNELS].sort());
  });
});
