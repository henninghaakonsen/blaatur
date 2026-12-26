// Regler for bilder på oppgaver. Rene funksjoner og tall som brukes både i nettleseren og på serveren.
// Selve bildekravet håndheves i databasen (0009_bilder.sql).

/** Lengste side i pikslene vi lagrer. Skarpt nok på en mobil, og som regel under 500 kB. */
export const PHOTO_MAX_SIDE = 1600;
export const THUMB_SIDE = 240;
/** Etter komprimering i nettleseren. Må være under bodySizeLimit i next.config.ts og Vercels grense på 4,5 MB. */
export const PHOTO_MAX_BYTES = 3_500_000;
/** Per person og oppgave, så lagringsplassen ikke fylles opp. */
export const MAX_PHOTOS_PER_TASK = 5;

export type TaskPhoto = { id: string; task_id: string; user_id: string; created_at: string; profiles: { display_name: string } };

/** Størrelsen bildet skal skaleres til. Små bilder forstørres ikke. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Hva deltakeren mangler på en oppgave med bildekrav, ellers null. */
export function photoHint(task: { rule: "manual" | "workout"; photo_required?: boolean }, done: boolean, hasPhoto: boolean): string | null {
  if (!task.photo_required || done) return null;
  if (task.rule === "manual") return hasPhoto ? "Bildet er på plass. Kryss av for å få den godkjent." : "Legg til et bilde for å få den godkjent.";
  return hasPhoto ? "Bildet er på plass. Oppgaven godkjennes når treningen er i mål." : "Krever også et bilde for å bli godkjent.";
}
