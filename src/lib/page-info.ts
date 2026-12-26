/** Settes av proxy.ts på hver forespørsel, så serverkomponentene vet hvilken side som vises. */
export const PAGE_HEADER = "x-blatur-path";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ID_NAMES: Record<string, string> = { tur: "tripId", sidequests: "sidequestId", gruppe: "sidequestId", oppgave: "taskId" };
const WORDS = new Set(["tur", "sidequests", "gruppe", "oppgave", "ny", "betaling", "gjengen", "hint", "pakkeliste", "plan", "profil", "bli-med", "installer", "apne", "personvern"]);

/**
 * Siden som mønster («/tur/:tripId/plan») og de interne id-ene i adressen, til loggen. Alt ukjent blir «:ukjent», fordi adressen
 * kan ha invitasjonskoder og demo-nøkkelen.
 */
export function pageInfo(pathname: string): { page: string } & Record<string, string> {
  const parts = pathname.split("/").filter(Boolean);
  const ids: Record<string, string> = {};
  const pattern = parts.map((part, i) => {
    if (WORDS.has(part)) return part;
    const name = i > 0 ? ID_NAMES[parts[i - 1]] : undefined;
    if (!name || !UUID.test(part)) return ":ukjent";
    ids[name] = part;
    return `:${name}`;
  });
  return { page: `/${pattern.join("/")}`, ...ids };
}
