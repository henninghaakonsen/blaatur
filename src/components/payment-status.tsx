import { deadlineText, type InstallmentStatus } from "@/lib/payments";

// Betalingsstatus skal alltid leses av ord og ikon, aldri bare av farge.

export function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

const UNPAID_COLORS: Record<Exclude<InstallmentStatus, "paid">, string> = {
  overdue: "bg-red-100 text-red-800",
  soon: "bg-sun-300/50 text-fjord-950",
  upcoming: "bg-slate-100 text-slate-700",
};

/** «✓ Betalt» eller «Ikke betalt». Hvor mye det haster, står i fristen ved siden av. */
export function PaymentChip({ status }: { status: InstallmentStatus }) {
  if (status === "paid") return <span className="chip whitespace-nowrap bg-emerald-100 text-emerald-800"><CheckIcon className="h-3.5 w-3.5" />Betalt</span>;
  return (
    <span className={`chip whitespace-nowrap ${UNPAID_COLORS[status]}`}>
      <span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-current" />Ikke betalt
    </span>
  );
}

export function Deadline({ dueOn, status }: { dueOn: string; status: InstallmentStatus }) {
  return <span className={`inline-block ${status === "overdue" ? "font-semibold text-red-800" : ""}`}>{deadlineText(dueOn, status)}</span>;
}
