import type { WorkoutCriteria } from "@/lib/task-rules";

export type Sidequest = {
  id: string; trip_id: string; title: string; description: string | null; emoji: string;
  starts_on: string; ends_on: string | null; published: boolean; sort: number;
};
export type Task = { id: string; sidequest_id: string; title: string; description: string | null; points: number; rule: "manual" | "workout"; criteria: WorkoutCriteria; sort: number };
export type Completion = { task_id: string; user_id: string; source: "manual" | "workout" };

/**
 * Trening er én av flere måter å løse en oppgave på. En sidequest viser treningsdelen (km-liste, økter,
 * registrering) når minst én oppgave løses fra treningsøkter.
 */
export const usesWorkouts = (tasks: Pick<Task, "rule">[]) => tasks.some((t) => t.rule === "workout");

/** Siste dag sidequesten gjelder: egen sluttdato, ellers dagen før turen. */
export const sidequestEnd = (sq: Pick<Sidequest, "ends_on">, tripStartsOn: string) => {
  if (sq.ends_on) return sq.ends_on;
  const d = new Date(`${tripStartsOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const isActive = (sq: Pick<Sidequest, "starts_on" | "ends_on">, tripStartsOn: string, today = new Date().toISOString().slice(0, 10)) =>
  sq.starts_on <= today && sidequestEnd(sq, tripStartsOn) >= today;

/** Topplista i treningsdelen kan rangeres på kilometer eller aktive minutter (alle aktiviteter teller likt). */
export type BoardMetric = "km" | "minutter";
type BoardRow = { distance_m: number | string; moving_time_s: number | string };

export const boardValue = (r: BoardRow, metric: BoardMetric) => Number(metric === "km" ? r.distance_m : r.moving_time_s);

export const sortBoard = <T extends BoardRow>(rows: T[], metric: BoardMetric) =>
  [...rows].sort((a, b) => boardValue(b, metric) - boardValue(a, metric));

/** Summen for hele gjengen, i meter eller sekunder. */
export const boardTotal = (rows: BoardRow[], metric: BoardMetric) => rows.reduce((s, r) => s + boardValue(r, metric), 0);
