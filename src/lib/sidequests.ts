export type SidequestType = "training";

export type Sidequest = {
  id: string; trip_id: string; type: SidequestType; title: string; description: string | null; emoji: string;
  starts_on: string; ends_on: string | null; config: { weekly_goal_km?: number }; published: boolean; sort: number;
};

/** Typene arrangørene kan velge. Legg til nye her (og i check-constrainten i databasen). */
export const SIDEQUEST_TYPES: Record<SidequestType, { label: string; emoji: string; description: string }> = {
  training: { label: "Trening", emoji: "🏃", description: "Felles toppliste med økter fra Strava og manuelle økter." },
};

/** Siste dag sidequesten gjelder: egen sluttdato, ellers dagen før turen. */
export const sidequestEnd = (sq: Pick<Sidequest, "ends_on">, tripStartsOn: string) => {
  if (sq.ends_on) return sq.ends_on;
  const d = new Date(`${tripStartsOn}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export const isActive = (sq: Pick<Sidequest, "starts_on" | "ends_on">, tripStartsOn: string, today = new Date().toISOString().slice(0, 10)) =>
  sq.starts_on <= today && sidequestEnd(sq, tripStartsOn) >= today;
