import type { SavedService, TestOutcome } from "@/lib/integrationTest";

export type { SavedService, TestOutcome };

/** Field errors (by field key; "" for the whole form), or what running it gave (absent when only validating). */
export type TestReply = { errors: Record<string, string>; outcome?: undefined } | { errors?: undefined; outcome?: TestOutcome };

/** Ask the server to check, and unless `validateOnly` run, unsaved integration settings. Throws on anything but an answer. */
export async function testIntegration(body: { widget: unknown; saved?: SavedService; name?: string; validateOnly?: boolean }): Promise<TestReply> {
  const res = await fetch("/api/integrations/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 422) return { errors: data.errors ?? {} };
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return body.validateOnly ? {} : { outcome: data as TestOutcome };
}
