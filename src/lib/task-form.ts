// Tolker skjemaet for oppgaver. Rene funksjoner, så reglene kan testes uten server og database.
import type { WorkoutCriteria } from "@/lib/task-rules";
import { SPORT_LABELS } from "@/lib/util";

const MAX_POINTS = 1000;

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

/** Tomt, null og negativt betyr «ingen krav». Norske desimaler med komma er lov. */
const positive = (f: FormData, key: string) => {
  const value = Number(text(f, key).replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

/** Hele poeng fra 0, eller null når tallet ikke er gyldig. */
export function parsePoints(f: FormData): number | null {
  const raw = text(f, "points");
  const value = Number(raw);
  return raw !== "" && Number.isInteger(value) && value >= 0 && value <= MAX_POINTS ? value : null;
}

export function parseCriteria(f: FormData): WorkoutCriteria {
  const sport = text(f, "sport");
  const weekly = f.get("window") === "week";
  const count = positive(f, "count");
  return {
    sports: sport in SPORT_LABELS ? [sport] : [],
    min_km: positive(f, "min_km"), min_minutes: positive(f, "min_minutes"),
    count: count && Math.ceil(count), // databasen krever et helt antall økter
    sum_km: positive(f, "sum_km"), sum_minutes: positive(f, "sum_minutes"),
    window: weekly ? "week" : "total", repeat: weekly && f.get("repeat") === "on",
  };
}
