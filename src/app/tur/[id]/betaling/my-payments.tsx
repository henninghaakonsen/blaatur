import { CopyButton } from "@/components/copy-button";
import { Empty, SectionTitle } from "@/components/ui";
import { installmentStatus, kr, sumKr, type Installment, type InstallmentStatus, type PaymentInfo } from "@/lib/payments";
import { fmtDate } from "@/lib/util";

const STATUS: Record<InstallmentStatus, { label: string; className: string }> = {
  paid: { label: "✓ Betalt", className: "bg-emerald-50 text-emerald-700" },
  overdue: { label: "Fristen er ute", className: "bg-red-50 text-red-800" },
  soon: { label: "Snart frist", className: "bg-sun-300/50 text-fjord-950" },
  upcoming: { label: "Ikke betalt", className: "bg-slate-100 text-slate-600" },
};

/** Det den innloggede selv skal betale, med frister og hvordan. Likt for deltakere og arrangører. */
export function MyPayments({ installments, paid, info, today, isOrganizer }: {
  installments: Installment[]; paid: ReadonlySet<string>; info: PaymentInfo | null; today: string; isOrganizer: boolean;
}) {
  const unpaid = installments.filter((i) => !paid.has(i.id));
  return (
    <section className="card">
      <SectionTitle title="Din betaling" sub={installments.length > 0 ? `${kr(sumKr(installments))} til sammen` : undefined} />
      {installments.length === 0 ? (
        <Empty icon="💸">{isOrganizer ? "Ingen betalinger ennå. Legg inn budsjettet under, og del det opp." : "Ingenting å betale ennå."}</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-fjord-100">
          {installments.map((i) => {
            const status = STATUS[installmentStatus(i.due_on, paid.has(i.id), today)];
            return (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{i.title}</p>
                  <p className="muted">Frist {fmtDate(i.due_on)}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p className="font-display text-lg font-bold">{kr(i.amount_kr)}</p>
                  <span className={`chip ${status.className}`}>{status.label}</span>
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
