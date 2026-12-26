// Ukesmål: framgang denne uka og hvilke uker som er klart. Poengene kommer fra databasen (task_completions.periods).
import { osloToday } from "@/lib/payments";
import { qualifies, repeatsWeekly, type SimpleWorkout, type WorkoutCriteria } from "@/lib/task-rules";

const DAY_MS = 86_400_000;
/** Så mange uker vises, medregnet uka som pågår. */
const WEEKS_SHOWN = 6;

export type WeekGoal = { value: number; target: number; unit: "km" | "min" | "økter" };
export type Week = { monday: string; number: number; met: boolean };
export type WeeklyProgress = {
  weeks: Week[];
  /** null før perioden starter og etter at den er slutt. */
  current: { met: boolean; share: number; goals: WeekGoal[]; daysLeft: number } | null;
};

/** «95 av 150 min». Rundes ned, så «150 av 150» aldri vises før målet er nådd. */
export const goalText = (g: WeekGoal) => {
  const value = g.unit === "km" ? Math.floor(g.value * 10) / 10 : Math.floor(g.value);
  const unit = g.unit === "økter" && g.target === 1 ? "økt" : g.unit;
  return `${value.toLocaleString("nb-NO")} av ${g.target.toLocaleString("nb-NO")} ${unit}`;
};

const utc = (date: string) => new Date(`${date}T12:00:00Z`);
export const addDays = (date: string, days: number) => new Date(utc(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS);

export const mondayOf = (date: string) => addDays(date, -((utc(date).getUTCDay() + 6) % 7));

/** Uke 1 er uka med årets første torsdag. */
export function isoWeekNumber(date: string) {
  const thursday = addDays(mondayOf(date), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/** Mandagen i den eldste uka som vises. Eldre økter trengs ikke. */
export const weeksHistoryStart = (today: string, shown = WEEKS_SHOWN) => addDays(mondayOf(today), -7 * (shown - 1));

function weekGoals(c: WorkoutCriteria, workouts: SimpleWorkout[]): WeekGoal[] {
  const sum = (key: "distance_m" | "moving_time_s") => workouts.reduce((total, w) => total + Number(w[key]), 0);
  const sums: WeekGoal[] = [
    ...(c.sum_km ? [{ value: sum("distance_m") / 1000, target: c.sum_km, unit: "km" as const }] : []),
    ...(c.sum_minutes ? [{ value: sum("moving_time_s") / 60, target: c.sum_minutes, unit: "min" as const }] : []),
  ];
  const count = Math.max(1, c.count ?? 1);
  return count > 1 || !sums.length ? [...sums, { value: workouts.length, target: count, unit: "økter" }] : sums;
}

const isMet = (goals: WeekGoal[]) => goals.every((g) => g.value >= g.target);

export function weeklyProgress(c: WorkoutCriteria, workouts: SimpleWorkout[], from: string, to: string, today: string, shown = WEEKS_SHOWN): WeeklyProgress {
  const dated = workouts
    .map((w) => ({ w, date: osloToday(new Date(w.started_at)) }))
    .filter(({ w, date }) => date >= from && date <= to && qualifies(c, w));
  const goalsFor = (monday: string) => weekGoals(c, dated.filter((d) => mondayOf(d.date) === monday).map((d) => d.w));

  const last = today < to ? today : to;
  const weeks = Array.from({ length: shown }, (_, i) => addDays(weeksHistoryStart(today, shown), 7 * i))
    .filter((monday) => from <= last && monday >= mondayOf(from) && monday <= mondayOf(last))
    .map((monday) => ({ monday, number: isoWeekNumber(monday), met: isMet(goalsFor(monday)) }));
  if (today < from || today > to) return { weeks, current: null };

  const monday = mondayOf(today);
  const goals = goalsFor(monday);
  const sunday = addDays(monday, 6);
  return {
    weeks,
    current: {
      met: isMet(goals),
      share: Math.min(1, ...goals.map((g) => g.value / g.target)),
      goals,
      daysLeft: daysBetween(today, sunday < to ? sunday : to),
    },
  };
}

export const weeksLabel = (n: number) => `${n} ${n === 1 ? "uke" : "uker"}`;

/** Oppsummering av oppgaver. Ukesmål blir aldri «ferdige», så de telles i uker og ikke som oppgaver. */
export function summarizeTasks(
  tasks: { id: string; points: number; criteria: WorkoutCriteria }[],
  completions: { task_id: string; periods: number }[],
) {
  const periods = new Map(completions.map((c) => [c.task_id, c.periods]));
  const weekly = tasks.filter((t) => repeatsWeekly(t.criteria));
  const once = tasks.filter((t) => !repeatsWeekly(t.criteria));
  const done = once.filter((t) => periods.has(t.id)).length;
  const weeks = weekly.reduce((sum, t) => sum + (periods.get(t.id) ?? 0), 0);
  const text = [
    once.length || !weekly.length ? `${done} av ${once.length} oppgaver` : null,
    weekly.length ? `${weeksLabel(weeks)} klart` : null,
  ].filter(Boolean).join(" · ");
  return { total: once.length, done, weeks, points: tasks.reduce((sum, t) => sum + t.points * (periods.get(t.id) ?? 0), 0), text };
}
