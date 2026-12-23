// Budsjett og delbetalinger. Rene funksjoner, så de kan testes uten database.

export type BudgetItem = { id: string; title: string; amount_kr: number; per_person: boolean };
export type Installment = { id: string; title: string; amount_kr: number; due_on: string };
export type Payment = { installment_id: string; user_id: string };
export type PaymentInfo = { recipient: string | null; vipps_url: string | null; vipps_number: string | null };
export type InstallmentStatus = "paid" | "overdue" | "soon" | "upcoming";

const MAX_KR = 10_000_000; // samme grense som i databasen (0006)
const SOON_DAYS = 7;

export const kr = (n: number) => `${n.toLocaleString("nb-NO")} kr`;
export const sumKr = (xs: { amount_kr: number }[]) => xs.reduce((a, x) => a + x.amount_kr, 0);

/** Dagens dato i Norge som «2027-03-01», også når serveren går på UTC. */
export const osloToday = (now = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(now);

export const itemTotal = (item: BudgetItem, people: number) => item.amount_kr * (item.per_person ? people : 1);

/** Hele budsjettet og hva det blir per person, rundet opp til hele kroner. */
export function budgetSummary(items: BudgetItem[], people: number) {
  const total = items.reduce((a, i) => a + itemTotal(i, people), 0);
  return { total, perPerson: people > 0 ? Math.ceil(total / people) : 0 };
}

/** En delbetaling kan betales til og med fristen. */
export function installmentStatus(dueOn: string, paid: boolean, today: string): InstallmentStatus {
  if (paid) return "paid";
  if (dueOn < today) return "overdue";
  const days = (Date.parse(dueOn) - Date.parse(today)) / 86_400_000;
  return days <= SOON_DAYS ? "soon" : "upcoming";
}

/** «1500», «1 500 kr», «1.500,-» → 1500. Null når det ikke er et positivt beløp i hele kroner. */
export function parseKr(input: string | null | undefined): number | null {
  const s = (input ?? "").toLowerCase().replace(/\s|kr\.?/g, "").replace(/,(-|0{1,2})$/, "");
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(s)) return null;
  const n = Number(s.replaceAll(".", ""));
  return n >= 1 && n <= MAX_KR ? n : null;
}

/** Finner Vipps-lenken i teksten (delt tekst fra Vipps kan ha ord rundt). Null hvis den ikke går til Vipps. */
export function parseVippsUrl(input: string | null | undefined): string | null {
  const raw = input?.match(/https:\/\/\S+/i)?.[0];
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const trusted = /^([a-z0-9-]+\.)*(vipps\.no|vippsmobilepay\.com)$/.test(url.hostname);
    return trusted && !url.port && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Mobilnummer eller Vipps-nummer, uten mellomrom og +47. */
export function parseVippsNumber(input: string | null | undefined): string | null {
  const s = (input ?? "").replace(/[\s-]/g, "").replace(/^(\+|00)47(?=\d{8}$)/, "");
  return /^\d{4,12}$/.test(s) ? s : null;
}
