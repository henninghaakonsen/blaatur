import { ActionForm } from "@/components/action-form";
import { CheckIcon } from "@/components/payment-status";
import { Avatar, SectionTitle } from "@/components/ui";
import { kr, nextPartNumber, sumKr, type Installment, type Payment, type PaymentInfo } from "@/lib/payments";
import { fmtDate } from "@/lib/util";
import { addInstallment, deleteInstallment, saveBudget, savePaymentInfo, updateInstallment } from "./actions";
import { PaidToggle } from "./paid-toggle";
import { SplitForm } from "./split-form";

export type Person = { id: string; name: string; avatar: string | null };

/** Har betalt, men er ikke lenger med på turen. Navnet er da ikke lenger synlig for arrangøren (RLS på profiler). */
const formerPayers = (people: Person[], paid: ReadonlySet<string>) => [...paid].filter((id) => !people.some((p) => p.id === id));

// ---- Delbetalinger og hvem som har betalt ----
export function InstallmentsSection({ tripId, installments, payments, people, today }: {
  tripId: string; installments: Installment[]; payments: Payment[]; people: Person[]; today: string;
}) {
  const paidBy = (i: Installment) => new Set(payments.filter((p) => p.installment_id === i.id).map((p) => p.user_id));
  // Penger fra folk som har forlatt turen, er også betalt inn, så de teller med på begge sider.
  const formerPaid = (i: Installment) => i.amount_kr * formerPayers(people, paidBy(i)).length;
  const collected = installments.reduce((a, i) => a + i.amount_kr * paidBy(i).size, 0);
  const expected = installments.reduce((a, i) => a + i.amount_kr * people.length + formerPaid(i), 0);
  return (
    <section className="card">
      <SectionTitle title="Innbetalinger" sub={installments.length > 0 ? `${kr(collected)} av ${kr(expected)} er betalt inn` : "Ingen betalinger ennå"} />
      {expected > 0 && (
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-fjord-50">
          <div className="h-full rounded-full bg-fjord-600" style={{ width: `${(collected / expected) * 100}%` }} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        {installments.map((i) => <InstallmentCard key={i.id} installment={i} people={people} paid={paidBy(i)} today={today} />)}
      </div>
      <details className="mt-3">
        <summary className="btn-ghost w-full cursor-pointer">+ Legg til én betaling</summary>
        <div className="mt-3">
          <ActionForm action={addInstallment.bind(null, tripId)} submitLabel="Legg til">
            <InstallmentFields />
            <p className="muted">Alle på turen ser navn, beløp og frist, så ikke røp hvor dere skal.</p>
          </ActionForm>
        </div>
      </details>
    </section>
  );
}

function InstallmentCard({ installment: i, people, paid, today }: { installment: Installment; people: Person[]; paid: ReadonlySet<string>; today: string }) {
  const paidCount = people.filter((p) => paid.has(p.id)).length;
  const allPaid = paidCount === people.length;
  const late = i.due_on < today && !allPaid;
  return (
    <details className="rounded-2xl bg-fjord-50 p-4">
      <summary className="flex cursor-pointer items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{i.title}</p>
          <p className="muted">{kr(i.amount_kr)} per person · {late ? "fristen var" : "frist"} {fmtDate(i.due_on)}</p>
        </div>
        <span className={`chip whitespace-nowrap ${allPaid ? "bg-emerald-100 text-emerald-800" : late ? "bg-red-100 text-red-800" : "bg-white text-slate-700"}`}>
          {allPaid ? <><CheckIcon className="h-3.5 w-3.5" />Alle har betalt</> : `${paidCount} av ${people.length} betalt`}
        </span>
        <span className="text-slate-600" aria-hidden>▾</span>
      </summary>
      <ul className="mt-3 flex flex-col divide-y divide-fjord-100">
        {people.map((p) => <PayerRow key={p.id} installmentId={i.id} person={p} hasPaid={paid.has(p.id)} late={late} />)}
        {formerPayers(people, paid).map((id) => (
          <PayerRow key={id} installmentId={i.id} person={{ id, name: "Har forlatt turen", avatar: null }} hasPaid late={false} />
        ))}
      </ul>
      <details className="mt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-fjord-700">✏️ Endre eller slett</summary>
        <div className="mt-2 flex flex-col gap-3">
          <ActionForm action={updateInstallment.bind(null, i.id)} submitLabel="Lagre">
            <InstallmentFields title={i.title} amount={i.amount_kr} dueOn={i.due_on} lockAmount={paid.size > 0} />
          </ActionForm>
          {paid.size > 0
            ? <p className="muted">Noen har betalt, så beløpet er låst og delbetalingen kan ikke slettes. Mangler det penger, lager du en ny delbetaling for resten.</p>
            : <ActionForm action={deleteInstallment.bind(null, i.id)} submitLabel="Slett delbetalingen" pendingLabel="Sletter …">{null}</ActionForm>}
        </div>
      </details>
    </details>
  );
}

function PayerRow({ installmentId, person: p, hasPaid, late }: { installmentId: string; person: Person; hasPaid: boolean; late: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar name={p.name} url={p.avatar} size={32} />
      <PaidToggle installmentId={installmentId} userId={p.id} name={p.name} hasPaid={hasPaid} late={late} />
    </li>
  );
}

function InstallmentFields({ title, amount, dueOn, lockAmount = false }: { title?: string; amount?: number; dueOn?: string; lockAmount?: boolean }) {
  return (
    <>
      <label><span className="label">Navn</span><input name="title" required maxLength={80} defaultValue={title} placeholder="F.eks. Depositum" className="input" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Kroner per person</span><input name="amount" required inputMode="numeric" defaultValue={amount} readOnly={lockAmount} className="input read-only:text-slate-600" /></label>
        <label><span className="label">Frist</span><input type="date" name="due_on" required defaultValue={dueOn} className="input" /></label>
      </div>
    </>
  );
}

// ---- Budsjett ----
export function BudgetSection({ tripId, perPerson, installments, firstDue, tripStart }: {
  tripId: string; perPerson: number | null; installments: Installment[]; firstDue: string; tripStart: string;
}) {
  const remaining = perPerson === null ? 0 : perPerson - sumKr(installments);
  return (
    <section className="card">
      <SectionTitle title="Budsjett" sub="Hva hele turen koster for hver person" />
      <ActionForm action={saveBudget.bind(null, tripId)} submitLabel="Lagre budsjett">
        <label><span className="label">Kroner per person</span><input name="amount" required inputMode="numeric" defaultValue={perPerson ?? ""} placeholder="F.eks. 7000" className="input" /></label>
      </ActionForm>
      {remaining > 0 && (
        <div className="mt-5 border-t border-fjord-100 pt-5">
          <h3 className="font-display font-semibold">Del opp {kr(remaining)}</h3>
          <p className="muted mb-3">{installments.length > 0 ? "Dette er ikke fordelt på betalinger ennå." : "Vi foreslår like deler med en måned mellom. Du kan endre alt før du lagrer."}</p>
          <SplitForm key={`${remaining}-${installments.length}`} tripId={tripId} amount={remaining} firstNumber={nextPartNumber(installments)} firstDue={firstDue} lastDue={tripStart} />
        </div>
      )}
      {perPerson !== null && remaining === 0 && <p className="muted mt-3">✓ Hele beløpet er delt opp i betalinger.</p>}
      {remaining < 0 && <p className="mt-3 text-sm font-medium text-red-800">Betalingene er til sammen {kr(-remaining)} mer enn budsjettet.</p>}
    </section>
  );
}

// ---- Vipps ----
export function VippsSection({ tripId, info }: { tripId: string; info: PaymentInfo | null }) {
  return (
    <section className="card">
      <SectionTitle title="Betaling med Vipps" sub="Lim inn en lenke fra Vipps, skriv et nummer, eller begge deler. Alle på turen ser dette." />
      <ActionForm action={savePaymentInfo.bind(null, tripId)} submitLabel="Lagre">
        <label><span className="label">Betales til</span><input name="recipient" maxLength={80} defaultValue={info?.recipient ?? ""} placeholder="Navnet på den som samler inn" className="input" /></label>
        <label><span className="label">Vipps-lenke</span><input name="vipps_url" inputMode="url" defaultValue={info?.vipps_url ?? ""} placeholder="https://qr.vipps.no/…" className="input" /></label>
        <label><span className="label">Mobil- eller Vipps-nummer</span><input name="vipps_number" inputMode="tel" defaultValue={info?.vipps_number ?? ""} className="input" /></label>
      </ActionForm>
    </section>
  );
}
