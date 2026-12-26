// Deltakervisning: en arrangør ser turen slik deltakerne ser den.
//
// Turen ligger i en informasjonskapsel og sendes til databasen i et HTTP-hode. Der svarer is_trip_organizer «nei» for turen
// (0010_deltakervisning.sql), så de samme reglene (RLS) som gjelder for deltakere, gjelder for arrangøren. Rollen endres aldri,
// og hodet kan bare fjerne tilgang.

export const PREVIEW_COOKIE = "deltakervisning";
export const PREVIEW_HEADER = "x-view-as-participant";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Turen som vises som deltaker, eller null når visningen er av. */
export function previewedTrip(cookie: string | undefined): string | null {
  const id = cookie?.toLowerCase() ?? "";
  return UUID.test(id) ? id : null;
}

export function previewHeaders(tripId: string | null): Record<string, string> {
  return tripId ? { [PREVIEW_HEADER]: tripId } : {};
}
