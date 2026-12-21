import type { WorkoutCriteria } from "@/lib/task-rules";

export type Sidequest = {
  id: string; trip_id: string; title: string; description: string | null; emoji: string;
  starts_on: string; ends_on: string | null;
  /** Utgått: trening er nå en oppgavetype. Brukes bare som reserve for gamle sidequests uten treningsoppgaver. */
  show_distance_board: boolean;
  /** Utgått (weekly_goal_km). Ligger igjen i databasen, men vises ikke. */
  config: { weekly_goal_km?: number }; published: boolean; sort: number;
};
export type Task = { id: string; sidequest_id: string; title: string; description: string | null; points: number; rule: "manual" | "workout"; criteria: WorkoutCriteria; sort: number };
export type Completion = { task_id: string; user_id: string; source: "manual" | "workout" };

/**
 * Trening er én av flere måter å løse en oppgave på. En sidequest viser treningsdelen (km-liste, økter,
 * registrering) når minst én oppgave løses fra treningsøkter. Gamle sidequests med show_distance_board beholder den.
 */
export const usesWorkouts = (sq: Pick<Sidequest, "show_distance_board">, tasks: Pick<Task, "rule">[]) =>
  tasks.some((t) => t.rule === "workout") || sq.show_distance_board;

/** Siste dag sidequesten gjelder: egen sluttdato, ellers dagen før turen. */
export const sidequestEnd = (sq: Pick<Sidequest, "ends_on">, tripStartsOn: string) => {
  if (sq.ends_on) return sq.ends_on;
  const d = new Date(`${tripStartsOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const isActive = (sq: Pick<Sidequest, "starts_on" | "ends_on">, tripStartsOn: string, today = new Date().toISOString().slice(0, 10)) =>
  sq.starts_on <= today && sidequestEnd(sq, tripStartsOn) >= today;
