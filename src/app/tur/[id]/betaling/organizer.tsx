import { ActionForm } from "@/components/action-form";
import { Avatar, Empty, SectionTitle } from "@/components/ui";
import { budgetSummary, itemTotal, kr, sumKr, type BudgetItem, type Installment, type Payment, type PaymentInfo } from "@/lib/payments";
import { fmtDate } from "@/lib/util";
import { addBudgetItem, addInstallment, deleteBudgetItem, deleteInstallment, savePaymentInfo, setPaid, updateInstallment } from "./actions";

export type Person = { id: string; name: string; avatar: string | null };

/** Har betalt, men er ikke lenger med på turen. Navnet er da ikke lenger synlig for arrangøren (RLS på profiler). */
const formerPayers = (people: Person[], paid: ReadonlySet<string>) => [...paid].filter((id) => !people.some((p) => p.id === id));

// ---- Delbetalinger og hvem som har betalt ----
export function InstallmentsSection({ tripId, installments, payments, people, items, today }: {
  tripId: string; installments: Installment[]; payments: Payment[]; people: Person[]; items: BudgetItem[]; today: string;
}) {
  const paidBy = (i: Installment) => new Set(payments.filter((p) => p.installment_id === i.id).map((p) => p.user_id));
  // Penger fra folk som har forlatt turen, er også betalt inn, så de teller med på begge sider.
  const formerPaid = (i: Installment) => i.amount_kr * formerPayers(people, paidBy(i)).length;
  const collected = installments.reduce((a, i) => a + i.amount_kr * paidBy(i).size, 0);
  const expected = installments.reduce((a, i) => a + i.amount_kr * people.length + formerPaid(i), 0);
  const missing = budgetSummary(items, people.length).perPerson - sumKr(installments);
  return (
    <section className="card">
      <SectionTitle title="Innbetalinger" sub={installments.length > 0 ? `${kr(collected)} av ${kr(expected)} er betalt inn` : "Del opp betalingen med en frist for hver del"} />
      {expected > 0 && (
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-fjord-50">
          <div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${(collected / expected) * 100}%` }} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        {installments.map((i) => <InstallmentCard key={i.id} installment={i} people={people} paid={paidBy(i)} today={today} />)}
      </div>
      <details className="group mt-3" open={installments.length === 0}>
        <summary className="btn-ghost w-full cursor-pointer">+ Ny delbetaling</summary>
        <div className="mt-3">
          <ActionForm action={addInstallment.bind(null, tripId)} submitLabel="Legg til delbetaling">
            <InstallmentFields amount={missing > 0 ? missing : undefined} />
            <p className="muted">
              Alle på turen ser navn, beløp og frist, så ikke røp hvor dere skal.
              {missing > 0 && ` Beløpet er det som gjenstår av budsjettet per person.`}
            </p>
          </ActionForm>
        </div>
      </details>
    </section>
  );
}

function InstallmentCard({ installment: i, people, paid, today }: { installment: Installment; people: Person[]; paid: ReadonlySet<string>; today: string }) {
  const paidCount = people.filter((p) => paid.has(p.id)).length;
  const late = i.due_on < today && paidCount < people.length;
  return (
    <details className="rounded-2xl bg-fjord-50 p-4">
      <summary className="flex cursor-pointer items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{i.title}</p>
          <p className="muted">{kr(i.amount_kr)} per person · frist {fmtDate(i.due_on)}</p>
        </div>
        <span className={`chip whitespace-nowrap ${paidCount === people.length ? "bg-emerald-50 text-emerald-700" : late ? "bg-red-50 text-red-800" : "bg-white text-slate-700"}`}>
          {paidCount} av {people.length} betalt
        </span>
        <span className="text-slate-600" aria-hidden>▾</span>
      </summary>
      <ul className="mt-3 flex flex-col divide-y divide-fjord-100">
        {people.map((p) => <PayerRow key={p.id} installmentId={i.id} person={p} hasPaid={paid.has(p.id)} />)}
        {formerPayers(people, paid).map((id) => (
          <PayerRow key={id} installmentId={i.id} person={{ id, name: "Har forlatt turen", avatar: null }} hasPaid />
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
            : <ActionForm action={deleteInstallment.bind(null, i.id)} submitLabel="Slett delbetalingen">{null}</ActionForm>}
        </div>
      </details>
    </details>
  );
}

function PayerRow({ installmentId, person: p, hasPaid }: { installmentId: string; person: Person; hasPaid: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Avatar name={p.name} url={p.avatar} size={32} />
      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
      <form action={setPaid.bind(null, installmentId, p.id, !hasPaid)}>
        <button aria-label={hasPaid ? `${p.name}: betalt. Angre` : `Marker at ${p.name} har betalt`}
          className={`chip min-h-11 px-3.5 ${hasPaid ? "bg-emerald-100 text-emerald-800" : "bg-white text-fjord-700 ring-1 ring-fjord-200"}`}>
          {hasPaid ? "✓ Betalt" : "Marker betalt"}
        </button>
      </form>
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
export function BudgetSection({ tripId, items, installments, people }: { tripId: string; items: BudgetItem[]; installments: Installment[]; people: number }) {
  const { total, perPerson } = budgetSummary(items, people);
  const gap = perPerson - sumKr(installments);
  return (
    <section className="card">
      <SectionTitle title="Budsjett" sub="Bare arrangørene ser postene" />
      {items.length === 0 ? <Empty icon="🧮">Legg inn hva turen koster, så regner vi ut beløpet per person.</Empty> : (
        <>
          <ul className="flex flex-col divide-y divide-fjord-50">
            {items.map((it) => (
              <li key={it.id} className="flex items-center gap-3 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{it.title}</p>
                  {it.per_person && <p className="muted text-xs">{kr(it.amount_kr)} per person</p>}
                </div>
                <span className="font-semibold">{kr(itemTotal(it, people))}</span>
                <form action={deleteBudgetItem.bind(null, it.id)}><button className="btn-icon" aria-label={`Slett ${it.title}`}>✕</button></form>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-3 rounded-2xl bg-fjord-50 p-4">
            <div><dt className="muted">Totalt</dt><dd className="font-display text-xl font-bold">{kr(total)}</dd></div>
            <div><dt className="muted">Per person ({people})</dt><dd className="font-display text-xl font-bold">{kr(perPerson)}</dd></div>
          </dl>
          <p className="muted mt-2">
            {gap > 0 ? `Delbetalingene mangler ${kr(gap)} per person for å dekke budsjettet.`
              : gap < 0 ? `Delbetalingene gir ${kr(-gap)} mer per person enn budsjettet.`
              : "Delbetalingene dekker budsjettet."}
          </p>
        </>
      )}
      <div className="mt-4">
        <ActionForm action={addBudgetItem.bind(null, tripId)} submitLabel="Legg til post">
          <div className="grid grid-cols-2 gap-3">
            <label><span className="label">Hva</span><input name="title" required maxLength={80} placeholder="F.eks. Hytte" className="input" /></label>
            <label><span className="label">Kroner</span><input name="amount" required inputMode="numeric" className="input" /></label>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="per_person" /> Beløpet er per person</label>
        </ActionForm>
      </div>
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
