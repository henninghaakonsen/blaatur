"use client";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { PendingButton } from "@/components/pending";

export type FormState = { error?: string };

/** Skjema som viser feilen fra serveren og beholder det brukeren skrev til lagringen lykkes. */
export function ActionForm({ action, submitLabel, pendingLabel, children }: {
  action: (f: FormData) => Promise<FormState>; submitLabel: string; pendingLabel?: string; children: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  // Next beholder siden man forlater i minnet. Går handlingen til en ny side, må skjemaet være friskt neste gang det åpnes.
  const saving = useRef(false);
  const [version, setVersion] = useState(0);
  useEffect(() => () => {
    if (!saving.current) return;
    saving.current = false;
    setVersion((v) => v + 1);
  }, []);
  const [state, run, pending] = useActionState<FormState, FormData>(async (_prev, f) => {
    saving.current = true;
    const result = await action(f); // kommer aldri tilbake hit når handlingen går til en ny side
    saving.current = false;
    if (!result.error) form.current?.reset();
    return result;
  }, {});
  return (
    // onSubmit i stedet for action, fordi React ellers tømmer skjemaet også når lagringen feiler.
    <form key={version} ref={form} className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      if (pending) return;
      const f = new FormData(e.currentTarget);
      startTransition(() => run(f));
    }}>
      {children}
      {state.error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{state.error}</p>}
      <PendingButton type="submit" className="btn" pending={pending} pendingLabel={pendingLabel}>{submitLabel}</PendingButton>
    </form>
  );
}
