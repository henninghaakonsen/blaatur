"use client";
import { startTransition, useActionState, useRef } from "react";
import { PendingButton } from "@/components/pending";

export type FormState = { error?: string };

/** Skjema som viser feilen fra serveren og beholder det brukeren skrev til lagringen lykkes. */
export function ActionForm({ action, submitLabel, pendingLabel, children }: {
  action: (f: FormData) => Promise<FormState>; submitLabel: string; pendingLabel?: string; children: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState<FormState, FormData>(async (_prev, f) => {
    const result = await action(f);
    if (!result.error) form.current?.reset();
    return result;
  }, {});
  return (
    // onSubmit i stedet for action, fordi React ellers tømmer skjemaet også når lagringen feiler.
    <form ref={form} className="grid gap-3" onSubmit={(e) => {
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
