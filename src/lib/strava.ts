import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { missingEnv, STRAVA_ENV } from "@/lib/env";

const API = "https://www.strava.com/api/v3";
// activity:read gir aktiviteter synlige for "Alle" og "Følgere". Private ("Bare meg") hentes aldri.
export const STRAVA_SCOPE = "read,activity:read";

type TokenResponse = { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number } };
export type StravaActivity = {
  id: number; name: string; sport_type: string; type?: string; distance: number; moving_time: number;
  total_elevation_gain: number; start_date: string; visibility?: string; private?: boolean;
};

export function authorizeUrl(origin: string, state: string) {
  const missing = missingEnv(STRAVA_ENV);
  if (missing.length) throw new Error(`Strava er ikke satt opp: mangler ${missing.join(", ")}`);
  const u = new URL("https://www.strava.com/oauth/authorize");
  u.searchParams.set("client_id", process.env.STRAVA_CLIENT_ID!.trim());
  u.searchParams.set("redirect_uri", `${origin}/api/strava/callback`);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("approval_prompt", "auto");
  u.searchParams.set("scope", STRAVA_SCOPE);
  u.searchParams.set("state", state);
  return u.toString();
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: process.env.STRAVA_CLIENT_ID, client_secret: process.env.STRAVA_CLIENT_SECRET, ...body }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Strava token-feil ${res.status}: ${await res.text()}`);
  return res.json();
}

export const exchangeCode = (code: string) => tokenRequest({ code, grant_type: "authorization_code" });

/** Gir et gyldig access token for brukeren, og fornyer det ved behov. */
export async function getAccessToken(userId: string) {
  const admin = createAdminClient();
  const { data: acc } = await admin.from("strava_accounts").select("*").eq("user_id", userId).maybeSingle();
  if (!acc) return null;
  if (new Date(acc.expires_at).getTime() - Date.now() > 120_000) return acc.access_token as string;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: acc.refresh_token });
  await admin.from("strava_accounts").update({
    access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(),
  }).eq("user_id", userId);
  return t.access_token;
}

async function stravaGet<T>(token: string, path: string): Promise<{ status: number; data: T | null }> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) return { status: res.status, data: null };
  return { status: res.status, data: (await res.json()) as T };
}

function toRow(userId: string, a: StravaActivity) {
  return {
    user_id: userId, source: "strava", strava_id: a.id, sport_type: a.sport_type ?? a.type ?? "Workout", name: a.name ?? "",
    distance_m: a.distance ?? 0, moving_time_s: a.moving_time ?? 0, elevation_m: a.total_elevation_gain ?? 0, started_at: a.start_date,
  };
}

const isPrivate = (a: StravaActivity) => a.private || a.visibility === "only_me";

/** Henter én aktivitet og lagrer/oppdaterer den. Slettes hvis den er blitt privat eller borte. */
export async function syncActivity(userId: string, activityId: number) {
  const admin = createAdminClient();
  const token = await getAccessToken(userId);
  if (!token) return null;
  const { status, data } = await stravaGet<StravaActivity>(token, `/activities/${activityId}`);
  if (!data || isPrivate(data)) {
    if (status === 404 || status === 403 || (data && isPrivate(data))) {
      await admin.from("workouts").delete().eq("strava_id", activityId).eq("user_id", userId);
    }
    return null;
  }
  await admin.from("workouts").upsert(toRow(userId, data), { onConflict: "strava_id" });
  return data;
}

/** Sjekker om brukeren fortsatt har gitt appen tilgang hos Strava. */
export async function stillAuthorized(userId: string) {
  const token = await getAccessToken(userId).catch(() => null);
  if (!token) return false;
  const { status } = await stravaGet<unknown>(token, "/athlete");
  return status !== 401;
}

/** Henter historikk etter en dato (brukes rett etter tilkobling). */
export async function backfill(userId: string, after: Date) {
  const admin = createAdminClient();
  const token = await getAccessToken(userId);
  if (!token) return 0;
  let count = 0;
  for (let page = 1; page <= 5; page++) {
    const { data } = await stravaGet<StravaActivity[]>(token, `/athlete/activities?after=${Math.floor(after.getTime() / 1000)}&per_page=100&page=${page}`);
    if (!data?.length) break;
    const rows = data.filter((a) => !isPrivate(a)).map((a) => toRow(userId, a));
    if (rows.length) await admin.from("workouts").upsert(rows, { onConflict: "strava_id" });
    count += rows.length;
    if (data.length < 100) break;
  }
  return count;
}

export async function deauthorize(userId: string) {
  const token = await getAccessToken(userId).catch(() => null);
  if (token) await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  await forgetStrava(userId);
}

/** Sletter Strava-koblingen og alle økter hentet fra Strava. Manuelle økter blir stående. */
export async function forgetStrava(userId: string) {
  const admin = createAdminClient();
  const { error } = await admin.from("workouts").delete().eq("user_id", userId).eq("source", "strava");
  if (error) throw new Error(`Kunne ikke slette Strava-økter: ${error.message}`);
  await admin.from("strava_accounts").delete().eq("user_id", userId);
}
