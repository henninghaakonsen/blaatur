// Regler for oppgaver som løses automatisk fra treningsøkter.
// Samme logikk finnes i databasen (workout_task_met i 0003_sidequests.sql); denne brukes i demoen og til tekst.
import { SPORT_LABELS } from "@/lib/util";

export type WorkoutCriteria = {
  sports?: string[];
  min_km?: number;
  min_minutes?: number;
  count?: number;
  sum_km?: number;
  sum_minutes?: number;
  window?: "total" | "week";
  /** Med window = "week": poeng for hver uke målet nås, ikke bare én gang. */
  repeat?: boolean;
};

/** Ukemål gir poeng per uke; alle andre oppgaver én gang. */
export const repeatsWeekly = (c: WorkoutCriteria) => !!c.repeat && c.window === "week";

export type SimpleWorkout = { sport_type: string; distance_m: number; moving_time_s: number; started_at: string; source?: string };

/** «Løp minst 10 km» / «3 økter på én uke» osv. */
export function describeCriteria(c: WorkoutCriteria) {
  const sports = c.sports?.length ? c.sports.map((s) => (SPORT_LABELS[s] ?? s).toLowerCase()).join(" eller ") : null;
  const count = Math.max(1, c.count ?? 1);
  const parts: string[] = [];
  const sums = [c.sum_km && `${c.sum_km} km`, c.sum_minutes && `${c.sum_minutes} minutter`].filter(Boolean);
  if (sums.length) parts.push(`${sums.join(" og ")} ${sports ?? "trening"} til sammen`);
  else parts.push(count > 1 ? `${count} økter${sports ? ` med ${sports}` : ""}` : `én økt${sports ? ` med ${sports}` : ""}`);
  const each: string[] = [];
  if (c.min_km) each.push(`minst ${c.min_km} km`);
  if (c.min_minutes) each.push(`minst ${c.min_minutes} min`);
  if (each.length) parts.push(`${count > 1 || c.sum_km || c.sum_minutes ? "hver på" : "på"} ${each.join(" og ")}`);
  if (repeatsWeekly(c)) parts.push("hver uke, med poeng for hver uke du klarer det");
  else if (c.window === "week") parts.push("i løpet av én uke");
  return parts.join(" ");
}

/** Om en økt teller for oppgaven: riktig aktivitet og lang nok. Perioden sjekkes for seg. */
export const qualifies = (c: WorkoutCriteria, w: SimpleWorkout) =>
  (!c.sports?.length || c.sports.includes(w.sport_type))
  && w.distance_m >= (c.min_km ?? 0) * 1000
  && w.moving_time_s >= (c.min_minutes ?? 0) * 60;

function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day);
  return t.toISOString().slice(0, 10);
}

/** Antall perioder (uker, eller én for hele perioden) der kriteriene er oppfylt. Som workout_task_periods i databasen. */
export function criteriaPeriods(c: WorkoutCriteria, workouts: SimpleWorkout[], from: string, to: string) {
  const fromT = new Date(`${from}T00:00:00`).getTime();
  const toT = new Date(`${to}T23:59:59`).getTime();
  const q = workouts.filter((w) => {
    const t = new Date(w.started_at).getTime();
    return t >= fromT && t <= toT && qualifies(c, w);
  });
  const buckets = new Map<string, SimpleWorkout[]>();
  for (const w of q) {
    const key = c.window === "week" ? isoWeek(new Date(w.started_at)) : "all";
    buckets.set(key, [...(buckets.get(key) ?? []), w]);
  }
  const need = Math.max(1, c.count ?? 1);
  return [...buckets.values()].filter((ws) => ws.length >= need
    && ws.reduce((s, w) => s + w.distance_m, 0) >= (c.sum_km ?? 0) * 1000
    && ws.reduce((s, w) => s + w.moving_time_s, 0) >= (c.sum_minutes ?? 0) * 60).length;
}

export const criteriaMet = (c: WorkoutCriteria, workouts: SimpleWorkout[], from: string, to: string) =>
  criteriaPeriods(c, workouts, from, to) > 0;
