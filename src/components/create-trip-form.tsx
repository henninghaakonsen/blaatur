"use client";
import { useActionState } from "react";
import { createTrip, type CreateTripState } from "@/app/actions";
import { SubmitButton } from "@/components/pending";

export function CreateTripForm() {
  const [state, action] = useActionState<CreateTripState, FormData>(createTrip, {});
  return (
    <form action={action} className="mt-4 grid gap-3">
      <div><label className="label">Navn</label><input name="name" required defaultValue="Blåtur 2027" className="input" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Fra</label><input type="date" name="starts_on" required defaultValue="2027-09-16" className="input" /></div>
        <div><label className="label">Til</label><input type="date" name="ends_on" required defaultValue="2027-09-19" className="input" /></div>
      </div>
      {state.error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{state.error}</p>}
      <SubmitButton className="btn" pendingLabel="Oppretter …">Opprett tur</SubmitButton>
      <p className="muted">Du blir arrangør. Etterpå får du én lenke til deltakere og én til medarrangører, og kan legge til sidequests.</p>
    </form>
  );
}
