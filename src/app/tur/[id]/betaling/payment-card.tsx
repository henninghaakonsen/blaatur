import Link from "next/link";
import { installmentStatus, kr, osloToday, type Installment } from "@/lib/payments";
import { fmtDate } from "@/lib/util";

/** Kortet på oversikten: neste betaling og lenke til betalingssiden. */
export function PaymentCard({ tripId, installments, paid, isOrganizer }: {
  tripId: string; installments: Installment[]; paid: ReadonlySet<string>; isOrganizer: boolean;
}) {
  const next = installments.find((i) => !paid.has(i.id));
  const overdue = next && installmentStatus(next.due_on, false, osloToday()) === "overdue";
  const summary = next
    ? `${next.title}: ${kr(next.amount_kr)}, frist ${fmtDate(next.due_on, { day: "numeric", month: "long" })}`
    : installments.length > 0 ? "Du har betalt alt" : "Legg inn budsjett og frister";
  return (
    <Link href={`/tur/${tripId}/betaling`} className="card card-link flex items-center gap-4">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fjord-50 text-2xl" aria-hidden>💸</span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-bold">{isOrganizer ? "Budsjett og betaling" : "Betaling"}{overdue && <span className="chip ml-2 bg-red-50 align-middle text-red-800">Fristen er ute</span>}</p>
        <p className="muted">{summary}</p>
      </div>
      <span className="text-xl text-slate-300" aria-hidden>›</span>
    </Link>
  );
}
