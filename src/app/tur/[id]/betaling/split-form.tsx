"use client";
import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { kr, MAX_PARTS, monthlyDates, parseKr, splitAmount } from "@/lib/payments";
import { addInstallments } from "./actions";

type Part = { amount: string; dueOn: string };

const suggest = (amount: number, count: number, firstDue: string, lastDue: string): Part[] => {
  const dates = monthlyDates(firstDue, count, lastDue);
  return splitAmount(amount, count).map((a, i) => ({ amount: String(a), dueOn: dates[i] }));
};

/** Deler beløpet i like deler med en frist i måneden. Beløp og frister kan justeres før de lagres. */
export function SplitForm({ tripId, amount, firstNumber, firstDue, lastDue }: {
  tripId: string; amount: number; firstNumber: number; firstDue: string; lastDue: string;
}) {
  const [parts, setParts] = useState(() => suggest(amount, Math.min(3, amount), firstDue, lastDue));
  const edit = (index: number, change: Partial<Part>) => setParts(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
  // Beløpene fordeles på nytt, men frister som alt er satt, beholdes.
  const resize = (count: number) => {
    const nextDue = monthlyDates(parts.at(-1)?.dueOn || firstDue, 2, lastDue)[1];
    setParts(splitAmount(amount, count).map((a, i) => ({ amount: String(a), dueOn: parts[i]?.dueOn ?? nextDue })));
  };
  const sum = parts.reduce((a, p) => a + (parseKr(p.amount) ?? 0), 0);
  const max = Math.min(MAX_PARTS, amount);

  return (
    <ActionForm action={addInstallments.bind(null, tripId)} submitLabel={parts.length === 1 ? "Lagre betalingen" : `Lagre ${parts.length} betalinger`}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium" id="antall">Antall betalinger</span>
        <div role="group" aria-labelledby="antall" className="flex items-center gap-2">
          <button type="button" className="btn-ghost w-11 text-lg" aria-label="Færre" disabled={parts.length <= 1} onClick={() => resize(parts.length - 1)}>−</button>
          <output className="w-6 text-center font-display text-xl font-bold">{parts.length}</output>
          <button type="button" className="btn-ghost w-11 text-lg" aria-label="Flere" disabled={parts.length >= max} onClick={() => resize(parts.length + 1)}>+</button>
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        {parts.map((p, i) => {
          const title = `Betaling ${firstNumber + i}`;
          return (
            <li key={i} className="rounded-2xl bg-fjord-50 p-3">
              <p className="mb-2 font-semibold">{title}</p>
              <input type="hidden" name="title" value={title} />
              <div className="grid grid-cols-2 gap-2">
                <label><span className="label">Kroner</span><input name="amount" required inputMode="numeric" value={p.amount} onChange={(e) => edit(i, { amount: e.target.value })} className="input bg-white" /></label>
                <label><span className="label">Frist</span><input type="date" name="due_on" required value={p.dueOn} onChange={(e) => edit(i, { dueOn: e.target.value })} className="input bg-white" /></label>
              </div>
            </li>
          );
        })}
      </ul>
      <p className={sum === amount ? "muted" : "text-sm font-medium text-red-800"} aria-live="polite">
        Til sammen {kr(sum)} per person{sum !== amount && `, men det skal være ${kr(amount)}`}.
      </p>
    </ActionForm>
  );
}
