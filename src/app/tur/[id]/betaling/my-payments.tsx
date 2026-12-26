import { CopyButton } from "@/components/copy-button";
import { Deadline, PaymentChip } from "@/components/payment-status";
import { Empty, SectionTitle } from "@/components/ui";
import { installmentStatus, kr, sumKr, type Installment, type PaymentInfo } from "@/lib/payments";

/** Det den innloggede selv skal betale, med frister og hvordan. Likt for deltakere og arrangører. */
export function MyPayments({ installments, paid, info, today, isOrganizer }: {
  installments: Installment[]; paid: ReadonlySet<string>; info: PaymentInfo | null; today: string; isOrganizer: boolean;
}) {
  const unpaid = installments.filter((i) => !paid.has(i.id));
  const total = sumKr(installments);
  const left = sumKr(unpaid);
  return (
    <section className="card">
      <SectionTitle title="Din betaling" sub={installments.length > 0 ? `Du har betalt ${kr(total - left)} av ${kr(total)}${left > 0 ? `. ${kr(left)} gjenstår.` : "."}` : undefined} />
      {installments.length === 0 ? (
        <Empty icon="💸">{isOrganizer ? "Ingen betalinger ennå. Legg inn budsjettet under, og del det opp." : "Ingenting å betale ennå."}</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-fjord-100">
          {installments.map((i) => {
            const status = installmentStatus(i.due_on, paid.has(i.id), today);
            return (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{i.title}</p>
                  <p className="muted"><Deadline dueOn={i.due_on} status={status} /></p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p className="font-display text-lg font-bold">{kr(i.amount_kr)}</p>
                  <PaymentChip status={status} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {installments.length > 0 && unpaid.length === 0 && (
        <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Du har betalt alt. Takk! 🎉</p>
      )}
      {unpaid.length > 0 && <HowToPay next={unpaid[0]} info={info} />}
    </section>
  );
}

function HowToPay({ next, info }: { next: Installment; info: PaymentInfo | null }) {
  if (!info) return <p className="muted mt-3">Arrangøren har ikke lagt inn hvordan du betaler ennå.</p>;
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-fjord-50 p-4">
      <p className="text-sm">
        Neste: <b>{kr(next.amount_kr)}</b> for «{next.title}»{info.recipient && <> til <b>{info.recipient}</b></>}.
        {" "}Skriv inn beløpet selv i Vipps.
      </p>
      {info.vipps_url && <a href={info.vipps_url} target="_blank" rel="noopener noreferrer" className="btn">Betal med Vipps</a>}
      {info.vipps_number && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">Vipps-nummer <b className="whitespace-nowrap text-base">{info.vipps_number}</b></p>
          <CopyButton value={info.vipps_number} label="Kopier nummer" />
        </div>
      )}
      <p className="muted text-xs">Arrangøren krysser av når pengene har kommet inn.</p>
    </div>
  );
}
