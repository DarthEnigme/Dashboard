import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "@/lib/config/schema";

// The channels whose endpoints a local server can't stand in for (Telegram's is fixed), and the
// bodies no other test looks at, against a mocked HTTP client.

const calls: { url: string; method?: string; headers?: Record<string, string>; body?: string }[] = [];
let statuses: number[] = [];
vi.mock("@/lib/http", () => ({
  http: vi.fn(async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string }) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    const status = statuses.shift() ?? 200;
    return { ok: status < 300, status, body: null };
  }),
}));

const { sendNotice, sendAlert } = await import("@/lib/alerts");
const base = { threshold: 2, certDays: 14 } as Settings["alerts"];
const notice = { kind: "cert", level: "error", message: "NAS: the TLS certificate expired.", url: "https://nas" } as const;

beforeEach(() => {
  calls.length = 0;
  statuses = [];
});

describe("sending to each channel", () => {
  it("Discord: the text as the embed title, the sender as username", async () => {
    expect(await sendNotice({ ...base, discord: "https://discord.test/hook", title: "Homelab" }, notice)).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: "https://discord.test/hook", method: "POST" });
    const body = JSON.parse(calls[0].body!);
    expect(body).toMatchObject({ username: "Homelab", embeds: [{ title: "NAS: the TLS certificate expired.", url: "https://nas", color: 0xf43f5e }] });
    expect(body.embeds[0].timestamp).toMatch(/^\d{4}-/);
  });

  it("Discord: a long text goes in the description", async () => {
    const message = "x".repeat(300);
    await sendNotice({ ...base, discord: "https://discord.test/hook" }, { kind: "test", level: "info", message });
    expect(JSON.parse(calls[0].body!).embeds[0]).toMatchObject({ title: "Dashboard", description: message, color: 0x8b5cf6 });
  });

  it("Telegram: posts to the bot's sendMessage with the link on its own line", async () => {
    expect(await sendNotice({ ...base, telegramToken: "123456:ABC-def", telegramChat: "42" }, notice)).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.telegram.org/bot123456:ABC-def/sendMessage");
    expect(JSON.parse(calls[0].body!)).toEqual({ chat_id: "42", text: "NAS: the TLS certificate expired.\nhttps://nas", disable_web_page_preview: true });
  });

  it("Telegram: a malformed token fails the channel without a request", async () => {
    expect(await sendNotice({ ...base, telegramToken: "x/../evil", telegramChat: "42" }, notice)).toEqual(["Telegram: the bot token looks wrong (expected 123456:ABC…)"]);
    expect(calls).toHaveLength(0);
  });

  it("Webhook: its own body template, values escaped for JSON", async () => {
    const cfg = { ...base, webhook: "https://hook.test/", webhookBody: '{"text":"{{message}}","who":"{{service}}","by":"{{title}}"}' };
    expect(await sendAlert(cfg, { service: 'NAS "1"', status: "down", httpStatus: 503 })).toEqual([]);
    expect(JSON.parse(calls[0].body!)).toEqual({ text: 'NAS "1" is DOWN (HTTP 503).', who: 'NAS "1"', by: "Dashboard" });
  });

  it("Matrix: retried once after a 5xx, with the same transaction id", async () => {
    statuses = [502, 200];
    const cfg = { ...base, matrix: "https://mx.test/", matrixToken: "tok", matrixRoom: "!r:mx.test" };
    expect(await sendNotice(cfg, notice)).toEqual([]);
    expect(calls).toHaveLength(2);
    expect(calls[0].method).toBe("PUT");
    expect(calls[1].url).toBe(calls[0].url);
  });

  it("sends nothing and says so without a channel", async () => {
    expect(await sendNotice(base, notice)).toEqual(["No alert channel configured"]);
    expect(calls).toHaveLength(0);
  });
});
