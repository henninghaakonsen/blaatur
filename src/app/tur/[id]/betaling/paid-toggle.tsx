"use client";
import { startTransition, useOptimistic, useState } from "react";
import { PendingButton } from "@/components/pending";
import { setPaid } from "./actions";

/** Viser endringen med en gang, og går tilbake med en feilmelding hvis lagringen ikke lykkes. */
export function PaidToggle({ installmentId, userId, name, hasPaid }: { installmentId: string; userId: string; name: string; hasPaid: boolean }) {
  const [paid, setOptimisticPaid] = useOptimistic(hasPaid);
  const [pending, setPending] = useOptimistic(false);
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    setError(null);
    startTransition(async () => {
      setOptimisticPaid(!hasPaid);
      setPending(true);
      try {
        const result = await setPaid(installmentId, userId, !hasPaid);
        if (result.error) setError(result.error);
      } catch {
        setError("Fikk ikke lagret. Sjekk nettet og prøv igjen.");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <span role="status">{paid && <span className="chip bg-emerald-100 text-emerald-800">✓ Betalt</span>}</span>
        <PendingButton type="button" onClick={toggle} pending={pending}
          aria-label={paid ? `Angre at ${name} har betalt` : `Marker at ${name} har betalt`}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition active:scale-95 ${paid ? "text-slate-600 underline underline-offset-2 hover:text-red-700" : "bg-fjord-600 text-white hover:bg-fjord-700"}`}>
          {paid ? "Angre" : "Marker betalt"}
        </PendingButton>
      </div>
      {error && <p role="alert" className="max-w-48 text-right text-xs font-medium text-red-800">{error}</p>}
    </div>
  );
}
