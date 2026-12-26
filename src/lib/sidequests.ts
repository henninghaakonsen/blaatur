import type { WorkoutCriteria } from "@/lib/task-rules";
import { fmtDate } from "@/lib/util";

/** En sidequest heter «gruppe» i appen: oppgaver som deler datoer, synlighet og poengliste. */
export type Sidequest = {
  id: string; trip_id: string; title: string; description: string | null; emoji: string;
  starts_on: string; ends_on: string | null; published: boolean; sort: number;
};
/** Uten gruppe (sidequest_id = null) gjelder oppgavens egne datoer og synlighet. Ellers bestemmer gruppen. */
export type Task = {
  id: string; trip_id: string; sidequest_id: string | null; title: string; description: string | null; points: number;
  rule: "manual" | "workout"; criteria: WorkoutCriteria; sort: number; photo_required: boolean;
  starts_on: string | null; ends_on: string | null; published: boolean;
};
export type Completion = { task_id: string; user_id: string; source: "manual" | "workout"; periods: number };

/**
 * Trening er én av flere måter å løse en oppgave på. En gruppe og turens poengside viser treningsdelen (km-liste, økter,
 * registrering) når minst én oppgave løses fra treningsøkter.
 */
export const usesWorkouts = (tasks: Pick<Task, "rule">[]) => tasks.some((t) => t.rule === "workout");

/** Siste dag gruppen eller oppgaven gjelder: egen sluttdato, ellers dagen før turen. */
export const sidequestEnd = (sq: Pick<Sidequest, "ends_on">, tripStartsOn: string) => {
  if (sq.ends_on) return sq.ends_on;
  const d = new Date(`${tripStartsOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

const isDate = (v: string | null): v is string => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; // avviser også 31. februar
};

/** Feilmelding når datoene ikke kan lagres, ellers null. Tom sluttdato betyr «til dagen før turen». */
export function checkSidequestDates(startsOn: string | null, endsOn: string | null, tripStartsOn: string): string | null {
  if (!isDate(startsOn)) return "Velg en gyldig startdato.";
  if (endsOn === null) {
    return startsOn < tripStartsOn ? null : "Uten sluttdato må startdatoen være før turen. Velg en tidligere startdato eller en sluttdato.";
  }
  if (!isDate(endsOn)) return "Velg en gyldig sluttdato, eller la feltet stå tomt.";
  return endsOn < startsOn ? "Sluttdatoen må være samme dag som eller etter startdatoen." : null;
}

type Period = Pick<Sidequest, "starts_on" | "ends_on" | "published">;
export type TaskWindow = { from: string; to: string; published: boolean };

/** Når oppgaven gjelder og om deltakerne ser den. Samme regel som i databasen (0011_enkeltoppgaver.sql). */
export function taskWindow(task: Pick<Task, "starts_on" | "ends_on" | "published">, group: Period | null | undefined, tripStartsOn: string): TaskWindow {
  const { starts_on, ends_on, published } = group ?? task;
  return { from: starts_on ?? tripStartsOn, to: sidequestEnd({ ends_on }, tripStartsOn), published };
}

/** Perioden km-lista for hele turen dekker: fra den første synlige treningsoppgaven starter til den siste slutter. */
export function trainingPeriod(tasks: { rule: Task["rule"]; window: TaskWindow }[]): { from: string; to: string } | null {
  const windows = tasks.filter((t) => t.rule === "workout" && t.window.published).map((t) => t.window);
  if (!windows.length) return null;
  return {
    from: windows.reduce((min, w) => (w.from < min ? w.from : min), windows[0].from),
    to: windows.reduce((max, w) => (w.to > max ? w.to : max), windows[0].to),
  };
}

/** Om økter teller på turen akkurat nå, altså om en synlig treningsoppgave pågår. */
export const trainingActive = (tasks: { rule: Task["rule"]; window: TaskWindow }[], today: string) =>
  tasks.some((t) => t.rule === "workout" && t.window.published && t.window.from <= today && t.window.to >= today);

/** Topplista i treningsdelen kan rangeres på kilometer eller aktive minutter (alle aktiviteter teller likt). */
export type BoardMetric = "km" | "minutter";
type BoardRow = { distance_m: number | string; moving_time_s: number | string };

export const boardValue = (r: BoardRow, metric: BoardMetric) => Number(metric === "km" ? r.distance_m : r.moving_time_s);

export const sortBoard = <T extends BoardRow>(rows: T[], metric: BoardMetric) =>
  [...rows].sort((a, b) => boardValue(b, metric) - boardValue(a, metric));

/** Summen for hele gjengen, i meter eller sekunder. */
export const boardTotal = (rows: BoardRow[], metric: BoardMetric) => rows.reduce((s, r) => s + boardValue(r, metric), 0);

const day = (date: string) => fmtDate(date, { day: "numeric", month: "long" });

/** Det deltakeren trenger å vite om når en oppgave gjelder, ellers null. `ownEnd` er satt når oppgaven har egen sluttdato. */
export function dateNote({ from, to }: Pick<TaskWindow, "from" | "to">, ownEnd: string | null, today: string): string | null {
  if (today < from) return `Starter ${day(from)}${ownEnd ? `, varer til ${day(to)}` : ""}`;
  if (today > to) return `Varte til ${day(to)}`;
  return ownEnd ? `Til ${day(to)}` : null;
}

/** Poengene mine og plasseringen blant dem som har fått poeng, for oppgavene i én gruppe. */
export function standing(tasks: Pick<Task, "id" | "points">[], completions: Pick<Completion, "task_id" | "user_id" | "periods">[], userId: string) {
  const value = new Map(tasks.map((t) => [t.id, t.points]));
  const totals = completions.reduce((sums, c) => {
    const earned = (value.get(c.task_id) ?? 0) * c.periods;
    return new Map(sums).set(c.user_id, (sums.get(c.user_id) ?? 0) + earned);
  }, new Map<string, number>());
  const points = totals.get(userId) ?? 0;
  return { points, rank: points > 0 ? 1 + [...totals.values()].filter((p) => p > points).length : null };
}
