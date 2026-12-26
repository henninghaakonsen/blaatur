// Rene regler for Strava-integrasjonen, uten nettverk og database, så de er enkle å teste.

/** Midlertidig feil (nettverk, 5xx, rate limit). Koblingen er fortsatt god, så ingenting skal slettes. */
export class StravaTemporaryError extends Error {}

/** Strava har avvist refresh tokenet: utøveren har trukket tilbake tilgangen, eller tokenet er dødt. */
export class StravaRevokedError extends Error {}

type StravaErrorBody = { error?: unknown; errors?: { resource?: unknown; field?: unknown; code?: unknown }[] };

/**
 * Er svaret fra /oauth/token et klart nei til selve refresh tokenet? Feil i appens egne nøkler (resource «Application»)
 * gir også 400/401, men må aldri tolkes slik: da ville en feil i Vercel slettet koblingene til alle.
 */
export function isRevokedRefreshToken(status: number, body: string) {
  if (status !== 400 && status !== 401) return false;
  let parsed: StravaErrorBody | null;
  try {
    parsed = JSON.parse(body) as StravaErrorBody | null;
  } catch {
    return false;
  }
  if (parsed?.error === "invalid_grant") return true;
  return Array.isArray(parsed?.errors)
    && parsed.errors.some((e) => (e?.resource === "RefreshToken" || e?.field === "refresh_token") && e?.code === "invalid");
}

const QUARTER_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
const nextWindow = (now: number, size: number) => (Math.floor(now / size) + 1) * size;

/** Forbruk (0–1) av kvoten per 15 minutter og per døgn. Strava har én samlet kvote og én for lesing; den høyeste gjelder. */
export function rateLimitUsage(headers: Headers) {
  const ratios = ["x-ratelimit", "x-readratelimit"].map((name) => {
    const limits = (headers.get(`${name}-limit`) ?? "").split(",").map(Number);
    const usage = (headers.get(`${name}-usage`) ?? "").split(",").map(Number);
    return [0, 1].map((i) => (limits[i] > 0 && usage[i] >= 0 ? usage[i] / limits[i] : 0));
  });
  return { quarter: Math.max(...ratios.map((r) => r[0])), day: Math.max(...ratios.map((r) => r[1])) };
}

/** Tidspunktet vi tidligst kan kalle Strava igjen, eller null når kvoten ikke er brukt opp. Døgnet nullstilles ved midnatt UTC. */
export function pausedUntil(status: number, headers: Headers, now: number) {
  const { quarter, day } = rateLimitUsage(headers);
  if (day >= 1) return nextWindow(now, DAY_MS);
  if (quarter >= 1 || status === 429) return nextWindow(now, QUARTER_MS);
  return null;
}

export type StravaEvent = {
  object_type: "activity" | "athlete"; object_id: number; aspect_type: "create" | "update" | "delete";
  owner_id: number; subscription_id: number; updates: Record<string, unknown>;
};

const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** Tolker en webhook-hendelse. Null når den ikke har formen Strava dokumenterer. */
export function parseStravaEvent(body: unknown): StravaEvent | null {
  if (typeof body !== "object" || body === null) return null;
  const e = body as Record<string, unknown>;
  if (e.object_type !== "activity" && e.object_type !== "athlete") return null;
  if (e.aspect_type !== "create" && e.aspect_type !== "update" && e.aspect_type !== "delete") return null;
  if (!isId(e.object_id) || !isId(e.owner_id) || !isId(e.subscription_id)) return null;
  const updates = typeof e.updates === "object" && e.updates !== null ? (e.updates as Record<string, unknown>) : {};
  return { object_type: e.object_type, object_id: e.object_id, aspect_type: e.aspect_type, owner_id: e.owner_id, subscription_id: e.subscription_id, updates };
}

/** Utøveren har trukket tilbake tilgangen inne på Strava. */
export const isDeauthorization = (e: StravaEvent) => e.object_type === "athlete" && String(e.updates.authorized) === "false";

const DEFAULT_HISTORY_DAYS = 30;

/**
 * Hvor langt tilbake historikken hentes ved tilkobling: fra den tidligste sidequesten, men alltid minst 30 dager. Starter
 * alle sidequestene fram i tid, ville «after» ellers blitt en framtidig dato, og den gir 400 fra Strava.
 */
export function historyStart(sidequestStarts: string[], now: number) {
  const starts = sidequestStarts.map((d) => Date.parse(d)).filter(Number.isFinite);
  return new Date(Math.min(now - DEFAULT_HISTORY_DAYS * DAY_MS, ...starts));
}

/** Samme grenser som workouts_sane_values i 0002_trening.sql. Én økt utenfor ville ellers stoppet hele historikken. */
export const hasSaneValues = (a: { distance?: number; moving_time?: number; total_elevation_gain?: number }) => {
  const within = (v: number | undefined, min: number, max: number) => (v ?? 0) >= min && (v ?? 0) <= max;
  return within(a.distance, 0, 1_000_000) && within(a.moving_time, 0, 604_800) && within(a.total_elevation_gain, -1000, 100_000);
};
