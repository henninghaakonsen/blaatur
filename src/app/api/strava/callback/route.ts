import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { backfill, connectAccount, exchangeCode, rejectPartialAccess, STRAVA_SCOPE } from "@/lib/strava";
import { historyStart } from "@/lib/strava-rules";
import { createLogger, errorCode } from "@/lib/log";

const log = createLogger("strava");

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(new URL(`/profil?strava=${q}`, request.url));
  const { user } = await getUser();
  if (!user) {
    log.warn("Kom tilbake fra Strava uten å være innlogget");
    return NextResponse.redirect(new URL("/", request.url));
  }
  const userId = user.id;
  if (sp.get("error") || !sp.get("code")) {
    log.info({ userId, reason: errorCode(sp.get("error")) }, "Strava-tilkoblingen ble avbrutt");
    return back("avbrutt");
  }
  const expectedState = request.cookies.get("strava_state")?.value;
  if (sp.get("state") !== expectedState) {
    log.warn({ userId, hasStateCookie: Boolean(expectedState) }, "Strava-tilkoblingen ble avvist: state stemmer ikke");
    return back("feil");
  }
  const granted = (sp.get("scope") ?? "").split(",");
  if (!STRAVA_SCOPE.split(",").every((s) => granted.includes(s))) {
    log.warn({ userId }, "Brukeren ga ikke Blåtur lov til å lese aktiviteter. Trekker tilbake tilgangen");
    await rejectPartialAccess(sp.get("code")!).catch((e) => log.error({ err: e, userId }, "Kunne ikke trekke tilbake delvis Strava-tilgang"));
    return back("mangler-tilgang");
  }

  let t: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    t = await exchangeCode(sp.get("code")!);
  } catch (e) {
    log.error({ err: e, userId }, "Strava token-utveksling feilet");
    return back("feil");
  }
  if (!t.athlete?.id) {
    log.error({ userId }, "Strava svarte uten utøver");
    return back("feil");
  }
  try {
    await connectAccount(userId, { ...t, athlete: t.athlete });
  } catch (e) {
    log.error({ err: e, userId }, "Strava-koblingen kunne ikke lagres");
    return back("feil");
  }

  // Hent historikk én gang. Nye økter kommer deretter via webhook.
  after(async () => {
    const admin = createAdminClient();
    const { data: m, error: tripsError } = await admin.from("trip_members").select("trip_id").eq("user_id", userId);
    // Alle grupper og enkeltoppgaver på turene, ikke bare de med trening: treningsoppgaver kan legges til senere.
    const tripIds = (m ?? []).map((r) => r.trip_id);
    const [groups, single] = await Promise.all([
      admin.from("sidequests").select("starts_on").in("trip_id", tripIds),
      admin.from("sidequest_tasks").select("starts_on").in("trip_id", tripIds).is("sidequest_id", null),
    ]);
    const err = tripsError ?? groups.error ?? single.error;
    if (err) log.error({ err, userId }, "Fant ikke startdatoene til oppgavene, henter bare de siste 30 dagene");
    const from = historyStart([...(groups.data ?? []), ...(single.data ?? [])].map((r) => r.starts_on as string), Date.now());
    await backfill(userId, from).catch((e) => log.error({ err: e, userId }, "Henting av Strava-historikk feilet"));
  });
  const res = back("koblet");
  res.cookies.delete({ name: "strava_state", path: "/api/strava" });
  return res;
}
