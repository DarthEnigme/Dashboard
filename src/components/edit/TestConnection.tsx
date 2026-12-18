"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, PlugZap } from "lucide-react";
import type { FailureKind } from "@/lib/integrationTest";
import { msg } from "@/i18n";
import { useT } from "@/i18n/client";
import { FieldChip } from "../WidgetFields";
import { testIntegration, type SavedService, type TestOutcome } from "./integrationTest";

/** What went wrong, in words, by kind; the server's own message follows as the detail. */
const failure: Record<FailureKind, string> = {
  auth: msg("Wrong key or password"),
  tls: msg("Certificate not trusted: turn on “Allow self-signed TLS” if the service uses its own"),
  unreachable: msg("Can’t reach the service: check the URL and that it is running"),
  status: msg("The service answered with an error"),
  format: msg("That isn’t this service’s API: check the URL"),
  timeout: msg("The service took too long to answer"),
  error: msg("The test failed"),
};

interface Props {
  widget: unknown;
  saved?: SavedService;
  name: string;
  /** Field errors from the schema, shown on the form's fields. */
  onInvalid: (errors: Record<string, string>) => void;
}

/** "Test connection": runs the integration once with the unsaved settings and shows what the tile would. */
export function TestConnection({ widget, saved, name, onInvalid }: Props) {
  const t = useT();
  const [state, setState] = useState<{ kind: "idle" | "busy" } | { kind: "done"; outcome: TestOutcome } | { kind: "problem"; text: string }>({ kind: "idle" });
  const busy = state.kind === "busy";

  const run = async () => {
    setState({ kind: "busy" });
    try {
      const reply = await testIntegration({ widget, saved, name });
      onInvalid(reply.errors ?? {});
      setState(reply.outcome ? { kind: "done", outcome: reply.outcome } : { kind: "problem", text: t("Fix the highlighted settings first.") });
    } catch (e) {
      setState({ kind: "problem", text: (e as Error).message });
    }
  };

  // The answer shows below the button, often past the dialog's fold.
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.kind === "done" || state.kind === "problem") answer.current?.scrollIntoView({ block: "nearest" });
  }, [state]);

  const outcome = state.kind === "done" ? state.outcome : undefined;
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className="flex w-fit items-center gap-1.5 rounded-full bg-track px-3.5 py-1.5 text-sm font-medium hover:bg-hover disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}
        {t("Test connection")}
      </button>
      <div ref={answer} role="status" aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {outcome?.ok && (
          <>
            <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--ok)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {t("Connected. The tile will show:")}
            </p>
            {outcome.result.fields.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(4.25rem,1fr))] gap-1.5">
                {outcome.result.fields.slice(0, 8).map((f) => (
                  <FieldChip key={f.label} field={f} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">{t("No fields yet (nothing to report right now).")}</p>
            )}
            {!!outcome.result.list?.length && (
              <ul className="flex flex-col text-xs">
                {outcome.result.list.slice(0, 4).map((r, i) => (
                  <li key={`${r.label}-${i}`} className="flex justify-between gap-3 rounded-md px-1 py-0.5 odd:bg-row">
                    <span className="truncate text-muted">{r.label}</span>
                    <span className="shrink-0 font-medium tabular-nums">{r.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {outcome && !outcome.ok && (
          <div className="flex gap-2 rounded-xl bg-[var(--err)]/12 px-3 py-2 text-sm text-[var(--err)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0">
              <span className="block font-medium">{t(failure[outcome.kind])}</span>
              <span className="block text-xs break-words opacity-80">{outcome.message}</span>
            </span>
          </div>
        )}
        {state.kind === "problem" && <p className="text-sm text-[var(--err)]">{state.text}</p>}
      </div>
    </div>
  );
}
