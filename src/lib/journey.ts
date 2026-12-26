// Reisen: alt som har skjedd og skal skje fram til turen, i rekkefølge. Rene funksjoner, så de kan testes uten database.
import { installmentStatus, osloToday, type Installment, type InstallmentStatus } from "@/lib/payments";

export type JourneyHint = { id: string; body: string; publish_at: string };

/** En oppgave eller gruppe på datoen den starter eller slutter. Det som pågår over tid, ligger i «Pågår nå» og ikke her. */
export type TaskStop = { id: string; href: string; title: string; sub: string; date: string; done: boolean; hidden: boolean };

export type JourneyStop = { key: string; date: string } & (
  | { kind: "hint"; hint: JourneyHint; planned: boolean }
  | { kind: "payment"; installment: Installment; status: InstallmentStatus }
  | { kind: "task"; task: TaskStop }
  | { kind: "pack" }
  | { kind: "departure" }
  | { kind: "home" }
);

/** `overdue` er ubetalte frister som har gått ut. De hører til «i dag», for det er nå noe må gjøres. */
export type Journey = { past: JourneyStop[]; overdue: JourneyStop[]; upcoming: JourneyStop[] };

const DAY_MS = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const dayBefore = (date: string) => new Date(Date.parse(date) - DAY_MS).toISOString().slice(0, 10);

/** Turens fase på en gitt dag. Siste turdag regnes som underveis. */
export function tripPhase(trip: { starts_on: string; ends_on: string }, today: string): "before" | "ongoing" | "over" {
  if (today < trip.starts_on) return "before";
  return today <= trip.ends_on ? "ongoing" : "over";
}

const RECENT_STOPS = 3;
/** Hvor mange av de eldste stoppene som brettes sammen, så «i dag» er synlig uten å bla. Det nyeste hintet brettes aldri bort. */
export function foldedCount(past: JourneyStop[]): number {
  const newestHint = past.findLastIndex((s) => s.kind === "hint");
  const keepFrom = Math.max(0, past.length - RECENT_STOPS);
  return newestHint === -1 ? keepFrom : Math.min(keepFrom, newestHint);
}

export function buildJourney({ now, trip, hints, installments = [], paid = new Set(), tasks = [] }: {
  now: Date;
  trip: { starts_on: string; ends_on: string };
  hints: JourneyHint[];
  installments?: Installment[];
  paid?: ReadonlySet<string>;
  tasks?: TaskStop[];
}): Journey {
  const today = osloToday(now);
  const stops: JourneyStop[] = [
    ...hints.map((hint): JourneyStop => ({
      kind: "hint", key: `hint-${hint.id}`, date: osloToday(new Date(hint.publish_at)), hint, planned: new Date(hint.publish_at) > now,
    })).sort((a, b) => (a.kind === "hint" && b.kind === "hint" ? Date.parse(a.hint.publish_at) - Date.parse(b.hint.publish_at) : 0)),
    ...installments.map((i): JourneyStop => ({
      kind: "payment", key: `payment-${i.id}`, date: i.due_on, installment: i, status: installmentStatus(i.due_on, paid.has(i.id), today),
    })),
    ...tasks.map((task): JourneyStop => ({ kind: "task", key: `task-${task.id}`, date: task.date, task })),
    { kind: "pack", key: "pack", date: dayBefore(trip.starts_on) },
    { kind: "departure", key: "departure", date: trip.starts_on },
    { kind: "home", key: "home", date: trip.ends_on },
  ];
  const isOverdue = (s: JourneyStop) => s.kind === "payment" && s.status === "overdue";
  // Publiserte hint fra i dag har skjedd. Alt annet med dagens dato gjenstår.
  const isPast = (s: JourneyStop) => (s.kind === "hint" ? !s.planned : s.date < today);
  const ordered = stops.toSorted((a, b) => a.date.localeCompare(b.date)); // stabil, så rekkefølgen over gjelder innenfor en dag
  return {
    past: ordered.filter((s) => isPast(s) && !isOverdue(s) && s.kind !== "pack"),
    overdue: ordered.filter(isOverdue),
    upcoming: ordered.filter((s) => !isPast(s)),
  };
}
