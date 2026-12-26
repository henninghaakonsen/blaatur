// Budsjett og delbetalinger. Rene funksjoner, så de kan testes uten database.
import { fmtDate } from "@/lib/util";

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

export const MAX_PARTS = 12;

/** Like deler i hele kroner. Kronene som ikke går opp, legges på de første: 7000 i tre → 2334, 2333, 2333. */
export function splitAmount(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < total % parts ? 1 : 0));
}

/** Neste ledige nummer til «Betaling N», også når en betaling midt i rekka er slettet. */
export const nextPartNumber = (installments: { title: string }[]) =>
  1 + Math.max(installments.length, ...installments.map((i) => Number(i.title.match(/^Betaling (\d+)$/)?.[1] ?? 0)));

/** Samme dag hver måned fra og med `first`, men aldri etter `latest`. 31. januar etterfølges av 28. februar. */
export function monthlyDates(first: string, count: number, latest: string): string[] {
  const [y, m, d] = first.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const lastDay = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const date = new Date(Date.UTC(y, m - 1 + i, Math.min(d, lastDay))).toISOString().slice(0, 10);
    return date > latest && latest >= first ? latest : date;
  });
}

/** En delbetaling kan betales til og med fristen. */
export function installmentStatus(dueOn: string, paid: boolean, today: string): InstallmentStatus {
  if (paid) return "paid";
  if (dueOn < today) return "overdue";
  const days = (Date.parse(dueOn) - Date.parse(today)) / 86_400_000;
  return days <= SOON_DAYS ? "soon" : "upcoming";
}

/** «Frist 15. januar», med beskjed når den er nær eller har gått ut. Ordlyden må fungere uten farge. */
export function deadlineText(dueOn: string, status: InstallmentStatus): string {
  const date = fmtDate(dueOn, { day: "numeric", month: "long" });
  if (status === "overdue") return `Fristen var ${date}`;
  return status === "soon" ? `Snart frist: ${date}` : `Frist ${date}`;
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
