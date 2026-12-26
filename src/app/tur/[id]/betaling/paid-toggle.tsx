"use client";
import { startTransition, useOptimistic, useState } from "react";
import { PaymentChip } from "@/components/payment-status";
import { PendingButton } from "@/components/pending";
import { setPaid } from "./actions";

/** Navn, status og knapp for én person. Viser endringen med en gang, og går tilbake med en feilmelding hvis lagringen ikke lykkes. */
export function PaidToggle({ installmentId, userId, name, hasPaid, late }: { installmentId: string; userId: string; name: string; hasPaid: boolean; late: boolean }) {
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
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{name}</p>
          <p role="status" className="mt-0.5"><PaymentChip status={paid ? "paid" : late ? "overdue" : "upcoming"} /></p>
        </div>
        <PendingButton type="button" onClick={toggle} pending={pending}
          aria-label={paid ? `Angre at ${name} har betalt` : `Marker at ${name} har betalt`}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition active:scale-95 ${paid ? "text-slate-600 underline underline-offset-2 hover:text-red-700" : "bg-fjord-600 text-white hover:bg-fjord-700"}`}>
          {paid ? "Angre" : "Marker betalt"}
        </PendingButton>
      </div>
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-800">{error}</p>}
    </div>
  );
}
