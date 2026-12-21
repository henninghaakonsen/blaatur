/** Miljøvariabler som må være satt i Vercel for at Strava-koblingen skal virke (leses bare på serveren). */
export const STRAVA_ENV = ["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"] as const;

/** Navnene på variablene som mangler eller er tomme. */
export function missingEnv(names: readonly string[], env: Record<string, string | undefined> = process.env) {
  return names.filter((n) => !env[n]?.trim());
}
