import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { missingEnv, STRAVA_ENV } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { hasSaneValues, isRevokedRefreshToken, pausedUntil, rateLimitUsage, StravaRevokedError, StravaTemporaryError } from "@/lib/strava-rules";

const log = createLogger("strava");

const API = "https://www.strava.com/api/v3";
// activity:read gir aktiviteter synlige for "Alle" og "Følgere". Private ("Bare meg") hentes aldri.
export const STRAVA_SCOPE = "read,activity:read";

const TIMEOUT_MS = 10_000;
const EXPIRY_MARGIN_MS = 120_000;
const CONCURRENT_REFRESH_GRACE_MS = 2_000;
const STALE_DAYS = 30;
const STALE_BATCH = 10;
const BACKFILL_PAGE_SIZE = 200; // Stravas maksimum, gir færrest kall
const BACKFILL_MAX_PAGES = 4;
const BACKFILL_MAX_USAGE = 0.8;

type TokenResponse = { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number } };
export type StravaActivity = {
  id: number; name: string; sport_type: string; type?: string; distance: number; moving_time: number;
  total_elevation_gain: number; start_date: string; visibility?: string; private?: boolean;
  athlete?: { id: number };
};

export function authorizeUrl(origin: string, state: string) {
  const missing = missingEnv(STRAVA_ENV);
  if (missing.length) throw new Error(`Strava er ikke satt opp: mangler ${missing.join(", ")}`);
  const u = new URL("https://www.strava.com/oauth/authorize");
  u.searchParams.set("client_id", clientId());
  u.searchParams.set("redirect_uri", `${origin}/api/strava/callback`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("approval_prompt", "auto");
  u.searchParams.set("scope", STRAVA_SCOPE);
  u.searchParams.set("state", state);
  return u.toString();
}

const clientId = () => (process.env.STRAVA_CLIENT_ID ?? "").trim();
const clientSecret = () => (process.env.STRAVA_CLIENT_SECRET ?? "").trim();

// Når kvoten er brukt opp, venter vi til neste vindu i stedet for å prøve igjen. Gjelder per serverinstans.
let pauseUntil = 0;

/** Adressen uten id-er og parametere, så loggen ikke får Strava-id-er eller koder. */
const pathOf = (url: string) => new URL(url).pathname.replace(/\d{2,}/g, ":id");

/** Alle kall til Strava går hit. Kaster StravaTemporaryError ved nettverksfeil, 5xx og brukt kvote. */
async function stravaFetch(url: string, init: RequestInit, { ignorePause = false } = {}): Promise<Response> {
  if (!ignorePause && Date.now() < pauseUntil) throw new StravaTemporaryError("Strava-kvoten er brukt opp, venter til neste vindu");
  const call = { method: init.method ?? "GET", path: pathOf(url) };
  const startedAt = Date.now();
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    log.warn({ ...call, durationMs: Date.now() - startedAt, err: e }, "Fikk ikke kontakt med Strava");
    throw new StravaTemporaryError("Fikk ikke kontakt med Strava", { cause: e });
  }
  const { quarter, day } = rateLimitUsage(res.headers);
  log[res.ok ? "info" : "warn"]({ ...call, status: res.status, durationMs: Date.now() - startedAt, quotaQuarter: quarter, quotaDay: day }, "Strava svarte");
  const pause = pausedUntil(res.status, res.headers, Date.now());
  if (pause) {
    pauseUntil = pause;
    log.warn({ pausedUntil: new Date(pause).toISOString() }, "Strava-kvoten er brukt opp, kallene stopper til neste vindu");
  }
  if (res.status === 429 || res.status >= 500) throw new StravaTemporaryError(`Strava svarte ${res.status}`);
  return res;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await stravaFetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId(), client_secret: clientSecret(), ...body }),
  });
  if (res.ok) return res.json();
  const text = await res.text();
  if (body.grant_type === "refresh_token" && isRevokedRefreshToken(res.status, text)) throw new StravaRevokedError("Refresh tokenet er ikke lenger gyldig");
  throw new Error(`Strava token-feil ${res.status}: ${text}`);
}

export const exchangeCode = (code: string) => tokenRequest({ code, grant_type: "authorization_code" });

type Account = { user_id: string; athlete_id: number; access_token: string; refresh_token: string; expires_at: string };

async function readAccount(userId: string): Promise<Account | null> {
  const { data, error } = await createAdminClient().from("strava_accounts").select("*").eq("user_id", userId).maybeSingle<Account>();
  if (error) throw new Error(`Kunne ikke lese Strava-koblingen: ${error.message}`);
  return data;
}

/** Gir et gyldig access token, og fornyer det ved behov. Null når brukeren ikke er (eller ikke lenger er) koblet til. */
export async function getAccessToken(userId: string, { forceRefresh = false } = {}): Promise<string | null> {
  const acc = await readAccount(userId);
  if (!acc) return null;
  if (!forceRefresh && new Date(acc.expires_at).getTime() - Date.now() > EXPIRY_MARGIN_MS) return acc.access_token;
  let t: TokenResponse;
  try {
    t = await tokenRequest({ grant_type: "refresh_token", refresh_token: acc.refresh_token });
  } catch (e) {
    if (e instanceof StravaRevokedError) return handleRevoked(acc);
    throw e;
  }
  // Betinget på det gamle tokenet, så vi ikke skriver over en ny kobling som kom til i mellomtiden.
  const { error } = await createAdminClient().from("strava_accounts").update({
    access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(),
  }).eq("user_id", userId).eq("refresh_token", acc.refresh_token);
  if (error) throw new Error(`Kunne ikke lagre fornyet Strava-token: ${error.message}`);
  log.info({ userId }, "Strava-token fornyet");
  return t.access_token;
}

/**
 * Strava avviste refresh tokenet. Et refresh token dør også idet et samtidig kall fornyer det, så vi gir det andre kallet
 * tid til å lagre og leser på nytt. Er tokenet uendret, er tilgangen borte, og koblingen slettes.
 */
async function handleRevoked(acc: Account): Promise<string | null> {
  await new Promise((resolve) => setTimeout(resolve, CONCURRENT_REFRESH_GRACE_MS));
  const current = await readAccount(acc.user_id);
  if (!current) return null;
  if (current.refresh_token !== acc.refresh_token) {
    log.info({ userId: acc.user_id }, "Et samtidig kall hadde alt fornyet Strava-tokenet");
    return current.access_token;
  }
  await forgetStrava(acc.user_id);
  log.info({ userId: acc.user_id }, "Strava-tilgangen er trukket tilbake. Koblingen og Strava-øktene er slettet");
  return null;
}

/**
 * Leser fra API-et på vegne av brukeren. Ved 401 fornyes tokenet én gang: er tilgangen trukket tilbake, ryddes koblingen
 * og svaret er null. Ellers prøves kallet én gang til, aldri flere.
 */
async function stravaGet(userId: string, path: string): Promise<Response | null> {
  const get = (token: string) => stravaFetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const token = await getAccessToken(userId);
  if (!token) return null;
  const res = await get(token);
  if (res.status !== 401) return res;
  const renewed = await getAccessToken(userId, { forceRefresh: true });
  return renewed ? get(renewed) : null;
}

function toRow(userId: string, a: StravaActivity) {
  return {
    user_id: userId, source: "strava", strava_id: a.id, sport_type: a.sport_type ?? a.type ?? "Workout", name: a.name ?? "",
    distance_m: a.distance ?? 0, moving_time_s: a.moving_time ?? 0, elevation_m: a.total_elevation_gain ?? 0, started_at: a.start_date,
  };
}

const isPrivate = (a: StravaActivity) => a.private || a.visibility === "only_me";

async function deleteActivity(userId: string, activityId: number) {
  const { error } = await createAdminClient().from("workouts").delete().eq("strava_id", activityId).eq("user_id", userId);
  if (error) throw new Error(`Kunne ikke slette Strava-økt: ${error.message}`);
}

type SaveResult = { connected: boolean; saved: number; skippedPrivate: number; skippedInvalid: number };

/** Lagrer økter. «connected» er false når koblingen er borte: da er ingenting blitt stående. */
async function saveActivities(userId: string, activities: StravaActivity[]): Promise<SaveResult> {
  const visible = activities.filter((a) => !isPrivate(a));
  const rows = visible.filter(hasSaneValues).map((a) => toRow(userId, a));
  const skipped = { skippedPrivate: activities.length - visible.length, skippedInvalid: visible.length - rows.length };
  if (rows.length) {
    const { error } = await createAdminClient().from("workouts").upsert(rows, { onConflict: "strava_id" });
    if (error) throw new Error(`Kunne ikke lagre Strava-økter: ${error.message}`);
  }
  // Koblet brukeren fra mens vi hentet, ville øktene ellers blitt liggende uten at noe rydder dem.
  if (await readAccount(userId)) return { connected: true, saved: rows.length, ...skipped };
  await forgetStrava(userId);
  return { connected: false, saved: 0, ...skipped };
}

/**
 * Henter én aktivitet og lagrer/oppdaterer den. Slettes hvis den er blitt privat eller borte. En 403 kan gjelde hele appen,
 * så den sletter ingenting. Tilhører aktiviteten en annen utøver, er hendelsen forfalsket og ignoreres.
 */
export async function syncActivity(userId: string, athleteId: number, activityId: number) {
  const res = await stravaGet(userId, `/activities/${activityId}`);
  if (!res) {
    log.warn({ userId }, "Økta ble ikke hentet: brukeren er ikke lenger koblet til Strava");
    return null;
  }
  if (res.status === 404) {
    await deleteActivity(userId, activityId);
    log.info({ userId }, "Økta finnes ikke på Strava og er fjernet her");
    return null;
  }
  if (!res.ok) throw new Error(`Strava svarte ${res.status} for en aktivitet: ${await res.text()}`);
  const activity = (await res.json()) as StravaActivity;
  if (activity.athlete?.id !== athleteId) {
    log.warn({ userId }, "Økta tilhører en annen utøver og er ignorert");
    return null;
  }
  if (isPrivate(activity)) {
    await deleteActivity(userId, activityId);
    log.info({ userId }, "Økta er privat på Strava og lagres ikke");
    return null;
  }
  if (!hasSaneValues(activity)) {
    await deleteActivity(userId, activityId);
    log.warn({ userId }, "Økta har urimelige verdier og lagres ikke");
    return null;
  }
  const { connected } = await saveActivities(userId, [activity]);
  if (!connected) {
    log.warn({ userId }, "Økta ble ikke lagret: brukeren koblet fra Strava underveis");
    return null;
  }
  log.info({ userId }, "Økt fra Strava lagret");
  return activity;
}

/**
 * Behandler en delete-hendelse. Har vi ikke økta, trengs ingen kall. Ellers bekrefter Strava at den er borte.
 * Svarer ikke Strava, slettes den likevel når avsenderen er sjekket mot abonnementet: hendelsen kommer ikke på nytt,
 * og en slettet økt skal ikke bli stående.
 */
export async function removeActivity(userId: string, athleteId: number, activityId: number, trustedSender: boolean) {
  const { data, error } = await createAdminClient().from("workouts").select("id").eq("strava_id", activityId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Kunne ikke lese økt: ${error.message}`);
  if (!data) {
    log.info({ userId }, "Slettet på Strava, men vi hadde ikke økta");
    return;
  }
  try {
    await syncActivity(userId, athleteId, activityId);
  } catch (e) {
    if (!trustedSender || !(e instanceof StravaTemporaryError)) throw e;
    await deleteActivity(userId, activityId);
    log.info({ userId }, "Økta er fjernet uten bekreftelse, fordi Strava ikke svarte");
  }
}

/**
 * Behandler en hendelse om at utøveren har trukket tilbake tilgangen. Hendelsen er ikke signert, så vi spør Strava ved å
 * fornye tokenet: blir det avvist, slettes koblingen. Får vi ikke bekreftet det nå, settes koblingen først i køen for den
 * daglige kontrollen.
 */
export async function confirmDeauthorization(userId: string) {
  try {
    if (!(await getAccessToken(userId, { forceRefresh: true }))) return;
    log.warn({ userId }, "Fikk beskjed om frakobling, men Strava-tilgangen virker fortsatt. Beholder koblingen");
  } catch (e) {
    log.error({ err: e, userId }, "Kunne ikke bekrefte Strava-frakobling, prøver igjen i neste daglige kontroll");
  }
  const { error } = await createAdminClient().from("strava_accounts").update({ expires_at: new Date(0).toISOString() }).eq("user_id", userId);
  if (error) throw new Error(`Kunne ikke merke Strava-koblingen for ny kontroll: ${error.message}`);
}

/**
 * Daglig opprydding: koblinger som ikke er brukt på lenge, kan være trukket tilbake uten at hendelsen nådde oss. Vi fornyer
 * tokenet, og døde koblinger slettes. Henter ingen aktiviteter. Hver kobling sjekkes høyst én gang per STALE_DAYS.
 */
export async function cleanUpStaleAccounts() {
  const staleBefore = new Date(Date.now() - STALE_DAYS * 86_400_000).toISOString();
  const { data, error } = await createAdminClient().from("strava_accounts").select("user_id").lt("expires_at", staleBefore)
    .order("expires_at").limit(STALE_BATCH).returns<{ user_id: string }[]>();
  if (error) throw new Error(`Kunne ikke lese gamle Strava-koblinger: ${error.message}`);
  let removed = 0;
  let failed = 0;
  for (const { user_id } of data ?? []) {
    try {
      if (!(await getAccessToken(user_id, { forceRefresh: true }))) removed++;
    } catch (e) {
      failed++;
      log.error({ err: e, userId: user_id }, "Kontroll av gammel Strava-kobling feilet");
      if (e instanceof StravaTemporaryError) break; // Strava er nede eller kvoten er brukt opp. Resten tas i morgen.
    }
  }
  log.info({ found: data?.length ?? 0, removed, failed }, "Kontroll av gamle Strava-koblinger ferdig");
  return removed;
}

/** Henter historikk etter en dato. Kjøres bare rett etter tilkobling, resten kommer via webhook. */
export async function backfill(userId: string, after: Date) {
  const startedAt = Date.now();
  const total = { pages: 0, fetched: 0, saved: 0, skippedPrivate: 0, skippedInvalid: 0 };
  let stoppedBy = "sidegrense";
  log.info({ userId, from: after.toISOString() }, "Henter Strava-historikk");
  for (let page = 1; page <= BACKFILL_MAX_PAGES; page++) {
    const res = await stravaGet(userId, `/athlete/activities?after=${Math.floor(after.getTime() / 1000)}&per_page=${BACKFILL_PAGE_SIZE}&page=${page}`);
    if (!res) {
      total.saved = 0; // koblingen er borte, og da er øktene fra Strava slettet
      stoppedBy = "frakoblet";
      break;
    }
    if (!res.ok) throw new Error(`Strava svarte ${res.status} for historikk: ${await res.text()}`);
    const activities = (await res.json()) as StravaActivity[];
    if (!activities.length) { // en side kan være kortere enn per_page uten å være den siste
      stoppedBy = "ingen flere";
      break;
    }
    const result = await saveActivities(userId, activities);
    if (!result.connected) {
      total.saved = 0;
      stoppedBy = "frakoblet";
      break;
    }
    total.pages++;
    total.fetched += activities.length;
    total.saved += result.saved;
    total.skippedPrivate += result.skippedPrivate;
    total.skippedInvalid += result.skippedInvalid;
    const { quarter, day } = rateLimitUsage(res.headers);
    if (Math.max(quarter, day) >= BACKFILL_MAX_USAGE) {
      stoppedBy = "sparer kvote til webhooks";
      break;
    }
  }
  log.info({ userId, ...total, stoppedBy, durationMs: Date.now() - startedAt }, "Strava-historikk ferdig");
  return total.fetched;
}

/** Trekker tilbake appens tilgang hos Strava, så utøveren ikke lenger teller som tilkoblet. */
export async function revokeToken(token: string) {
  const request = () => stravaFetch("https://www.strava.com/oauth/revoke", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ token, token_type_hint: "refresh_token" }).toString(),
  }, { ignorePause: true }); // dette er siste sjanse til å bruke tokenet
  const res = await request().catch((e) => {
    if (e instanceof StravaTemporaryError) return request(); // trygt å gjenta ifølge Strava, og bare én gang
    throw e;
  });
  if (!res.ok) throw new Error(`Strava svarte ${res.status} på tilbaketrekking`);
}

/** Brukeren kobler fra i appen. Dataene våre slettes selv om Strava ikke svarer. */
export async function deauthorize(userId: string) {
  const acc = await readAccount(userId);
  if (acc) await revokeToken(acc.refresh_token).catch((e) => log.error({ err: e, userId }, "Kunne ikke trekke tilbake Strava-tilgangen"));
  await forgetStrava(userId);
  log.info({ userId, wasConnected: acc !== null }, "Strava er koblet fra, og øktene derfra er slettet");
}

/** Sletter Strava-koblingen og alle økter hentet fra Strava. Manuelle økter blir stående. */
export async function forgetStrava(userId: string) {
  const admin = createAdminClient();
  // Øktene først: feiler det, står koblingen igjen, og oppryddingen prøves på nytt neste gang tokenet brukes.
  const { error } = await admin.from("workouts").delete().eq("user_id", userId).eq("source", "strava");
  if (error) throw new Error(`Kunne ikke slette Strava-økter: ${error.message}`);
  const { error: accountError } = await admin.from("strava_accounts").delete().eq("user_id", userId);
  if (accountError) throw new Error(`Kunne ikke slette Strava-koblingen: ${accountError.message}`);
}

/** Glemmer andre brukeres kobling til samme Strava-konto. */
async function forgetAthlete(athleteId: number, exceptUserId?: string) {
  const { data, error } = await createAdminClient().from("strava_accounts").select("user_id").eq("athlete_id", athleteId).maybeSingle<{ user_id: string }>();
  if (error) throw new Error(`Kunne ikke lese Strava-koblingen: ${error.message}`);
  if (!data || data.user_id === exceptUserId) return;
  await forgetStrava(data.user_id);
  log.info({ userId: data.user_id }, "Strava-kontoen er koblet fra denne brukeren, fordi den ble koblet til på nytt et annet sted");
}

/** Lagrer en ny kobling. Én Strava-konto hører til én bruker, og en bruker har høyst én Strava-konto. */
export async function connectAccount(userId: string, t: TokenResponse & { athlete: { id: number } }) {
  await forgetAthlete(t.athlete.id, userId);
  const previous = await readAccount(userId);
  if (previous && previous.athlete_id !== t.athlete.id) await deauthorize(userId);
  const { error } = await createAdminClient().from("strava_accounts").upsert({
    user_id: userId, athlete_id: t.athlete.id, access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: new Date(t.expires_at * 1000).toISOString(),
  });
  if (error) throw new Error(`Kunne ikke lagre Strava-koblingen: ${error.message}`);
  log.info({ userId, reconnected: previous !== null }, "Strava er koblet til");
}

/**
 * Brukeren godkjente appen, men uten å gi lesetilgang til aktiviteter. Da teller utøveren som tilkoblet hos Strava uten at
 * vi får noe, så vi trekker tilgangen tilbake. Det gjør også eventuelle tidligere tokens for utøveren ugyldige.
 */
export async function rejectPartialAccess(code: string) {
  const t = await exchangeCode(code);
  await revokeToken(t.refresh_token);
  if (t.athlete?.id) await forgetAthlete(t.athlete.id);
}
