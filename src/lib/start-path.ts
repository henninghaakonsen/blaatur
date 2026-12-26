type TripDates = { id: string; starts_on: string; ends_on: string };

/** Hvor appen åpnes: turen som pågår eller kommer først, ellers listen over turer. Datoer som «2027-09-16», i norsk tid. */
export function startPath(trips: readonly TripDates[], today: string): string {
  const [next] = trips.filter((t) => t.ends_on >= today).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return next ? `/tur/${next.id}` : "/";
}
