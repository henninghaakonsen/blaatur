// Regler for «Slett kontoen min». Rene funksjoner, så de kan testes uten database.

export type Membership = { trip_id: string; trip_name: string; role: "organizer" | "participant"; organizers: number; members: number };

/** Turer der brukeren er eneste arrangør og andre er med. Da må noen andre bli arrangør før kontoen kan slettes. */
export const deletionBlockers = (ms: Membership[]) =>
  ms.filter((m) => m.role === "organizer" && m.organizers <= 1 && m.members > 1);

/** Turer der brukeren er alene. De slettes sammen med kontoen, så det ikke blir liggende turer uten folk. */
export const soloTrips = (ms: Membership[]) => ms.filter((m) => m.members <= 1).map((m) => m.trip_id);

export const DELETE_CONFIRM_WORD = "SLETT";
export const confirmed = (input: unknown) => String(input ?? "").trim().toUpperCase() === DELETE_CONFIRM_WORD;
