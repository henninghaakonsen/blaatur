// Delt mellom nettleseren og serveren: hva som kan gå galt når noen slår varsler av eller på, og hva brukeren får vite.

export const PUSH_FAILURES = {
  "not-configured": "Varsler er ikke satt opp på serveren ennå. Det er ikke noe galt med telefonen din. Si fra til den som drifter appen.",
  denied: "Varsler er blokkert for Blåtur.",
  dismissed: "Du må trykke «Tillat» når telefonen spør. Trykk på knappen for å prøve igjen.",
  "service-worker": "Appen fikk ikke startet varseltjenesten. Lukk appen helt, åpne den igjen og prøv på nytt.",
  subscribe: "Telefonen fikk ikke slått på varsler. Sjekk nettet, lukk appen helt og prøv igjen.",
  "signed-out": "Du er logget ut. Logg inn igjen, og slå så på varsler.",
  offline: "Fikk ikke kontakt med Blåtur. Sjekk nettet og prøv igjen.",
  server: "Noe gikk galt hos oss, så varsler ble ikke slått på. Prøv igjen om litt.",
} as const;

export type PushFailure = keyof typeof PUSH_FAILURES;

export const isPushFailure = (v: unknown): v is PushFailure => typeof v === "string" && Object.hasOwn(PUSH_FAILURES, v);

// Varseltjenestene til Apple, Google, Mozilla og Microsoft. Serveren sender bare dit, så ingen kan få den til å kalle andre adresser.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(v: unknown): v is string {
  if (typeof v !== "string" || !URL.canParse(v)) return false;
  const { protocol, hostname, port } = new URL(v);
  return protocol === "https:" && !port && PUSH_HOSTS.some((host) => host.test(hostname));
}

/** Navnet på en feil fra nettleseren, for eksempel NotAllowedError. Alt annet utelates, så ingenting privat havner i loggen. */
export const browserErrorName = (v: unknown) => (typeof v === "string" && /^[A-Za-z]{1,40}$/.test(v) ? v : undefined);
