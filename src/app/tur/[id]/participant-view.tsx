"use client";
import { useActionState } from "react";
import { PendingButton } from "@/components/pending";
import type { FormState } from "@/components/action-form";
import { forgetStart } from "@/lib/saved-start";
import { setParticipantView } from "./preview-actions";

function useParticipantView(tripId: string, next: boolean) {
  return useActionState<FormState>(() => {
    forgetStart().catch(() => {}); // appen skal ikke åpnes med den andre visningen neste gang
    return setParticipantView(tripId, next);
  }, {});
}

function SwapIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" />
    </svg>
  );
}

/** Rollen øverst på turen, for arrangører. Trykk for å bytte mellom å se turen som arrangør og som deltaker. */
export function RoleToggle({ tripId, viewing }: { tripId: string; viewing: boolean }) {
  const [state, run, pending] = useParticipantView(tripId, !viewing);
  return (
    <form action={run}>
      <PendingButton type="submit" pending={pending} pendingLabel="Bytter …"
        aria-label={viewing ? "Deltaker. Bytt tilbake til arrangør" : "Arrangør. Se turen som deltaker"}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${viewing ? "bg-fjord-100 text-fjord-700 hover:bg-fjord-200" : "bg-sun-100 text-fjord-950 hover:bg-sun-300"}`}>
        {viewing ? "Deltaker" : "Arrangør"}<SwapIcon />
      </PendingButton>
      {state.error && <p role="alert" className="absolute inset-x-5 top-full rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 ring-1 ring-red-200">{state.error}</p>}
    </form>
  );
}

/** Ligger fast øverst så lenge visningen er på, så ingen glemmer det. */
export function ParticipantViewBanner({ tripId }: { tripId: string }) {
  const [, run, pending] = useParticipantView(tripId, false);
  return (
    <div className="bg-sun-300 text-fjord-950">
      <form action={run} className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-1">
        <p className="text-sm font-semibold">Du ser turen slik deltakerne ser den</p>
        <PendingButton type="submit" pending={pending} pendingLabel="Avslutter …" className="inline-flex min-h-11 shrink-0 items-center gap-2 px-2 text-sm font-bold underline">Avslutt</PendingButton>
      </form>
    </div>
  );
}
