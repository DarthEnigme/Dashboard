import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { icsItems } from "@/integrations/calendar";
import { alertDecision, evaluate, undelivered } from "@/lib/alerts";

process.env.HOMEPAGE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "dash-review-"));

afterEach(() => vi.useRealTimers());

describe("calendar: repeating events", () => {
  const ics = (...events: string[][]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
  const from = new Date("2026-12-20T00:00:00Z");
  const to = new Date("2026-12-26T00:00:00Z");
  const base = ["UID:a", "DTSTART:20261221T100000Z", "DTEND:20261221T110000Z", "RRULE:FREQ=DAILY;COUNT=3", "SUMMARY:Standup"];
  const times = (text: string) => icsItems(text, from, to).map((i) => `${i.start.toISOString().slice(0, 16)} ${i.title}`);

  it("shows a moved occurrence at its new time and name, once", () => {
    const moved = ["UID:a", "RECURRENCE-ID:20261222T100000Z", "DTSTART:20261222T150000Z", "DTEND:20261222T160000Z", "SUMMARY:Standup (moved)"];
    expect(times(ics(base, moved)).sort()).toEqual(["2026-12-21T10:00 Standup", "2026-12-22T15:00 Standup (moved)", "2026-12-23T10:00 Standup"]);
  });

  it("leaves out excluded dates", () => {
    expect(times(ics([...base, "EXDATE:20261222T100000Z"]))).toEqual(["2026-12-21T10:00 Standup", "2026-12-23T10:00 Standup"]);
  });

  it("keeps all-day events on their day", () => {
    const items = icsItems(ics(["UID:b", "DTSTART;VALUE=DATE:20261222", "DTEND;VALUE=DATE:20261223", "RRULE:FREQ=WEEKLY;COUNT=1", "SUMMARY:Bins"]), from, to);
    expect(items).toHaveLength(1);
    expect(items[0].allDay).toBe(true);
    expect(items[0].start.getDate()).toBe(22);
  });
});

describe("a DOWN alert no channel took", () => {
  it("goes out again on the next failed check, and UP stays quiet if it never got out", () => {
    const down = evaluate({ failures: 0, down: false }, false, 1, 1000);
    const first = alertDecision({ failures: 0, down: false }, down.state, down.event, false);
    expect(first.send).toBe("down");
    const kept = undelivered(first.state);

    const still = evaluate(kept, false, 1, 2000);
    expect(alertDecision(kept, still.state, still.event, false)).toMatchObject({ send: "down", state: { suppressed: false } });

    const up = evaluate(kept, true, 1, 3000);
    expect(alertDecision(kept, up.state, up.event, false).send).toBeUndefined();
  });
});

describe("finance months", () => {
  it("follow the server's calendar, not UTC", async () => {
    const { localMonth } = await import("@/lib/day");
    expect(localMonth(new Date(2026, 11, 1, 0, 30))).toBe("2026-12");
    expect(localMonth(new Date(2026, 10, 30, 23, 30))).toBe("2026-11");
  });
});
