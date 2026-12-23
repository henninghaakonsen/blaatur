/** Supabase/PostgREST-feil (minimal form) som vi kan oversette til noe brukeren forstår. */
export type DbError = { code?: string; message: string; details?: string | null; hint?: string | null };

/**
 * Gjør en databasefeil om til en norsk melding. I produksjon skjuler Next.js meldingen fra kastede feil
 * og viser bare en «digest»-kode, så handlinger brukeren starter bør returnere denne teksten i stedet.
 */
export function friendlyDbError(error: DbError): string {
  const code = error.code ?? "";
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  // Funksjon eller tabell finnes ikke: migreringene er ikke kjørt (eller schema-cachen er gammel).
  if (["PGRST202", "PGRST205", "42883", "42P01"].includes(code)) {
    return "Databasen er ikke satt opp ennå. Migreringene i supabase/migrations må kjøres i Supabase (se README, «Oppsett»).";
  }
  // Brukeren logget inn før migreringene ble kjørt, og mangler derfor profil.
  if (code === "23503" && /profiles/.test(text)) {
    return "Profilen din mangler i databasen. Kjør migrering 0004_profiler_for_eksisterende_brukere.sql i Supabase og prøv igjen.";
  }
  // Meldinger vi selv kaster i databasen (raise exception … errcode P0001) er skrevet for brukeren.
  if (code === "P0001" && !/ikke innlogget/i.test(text)) return error.message;
  if (code === "23514" && !/"trips"/.test(text)) return "Noe av det du skrev inn, er ikke gyldig. Sjekk feltene og prøv igjen.";
  if (code === "23514") return "Sluttdatoen må være samme dag som eller etter startdatoen.";
  if (/ikke innlogget/i.test(text)) return "Du må være logget inn for å gjøre dette.";
  if (code === "42501") return "Du har ikke tilgang til å gjøre dette.";
  return "Noe gikk galt. Prøv igjen om litt.";
}
