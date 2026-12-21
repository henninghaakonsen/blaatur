import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { backfill, exchangeCode, STRAVA_SCOPE } from "@/lib/strava";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(new URL(`/profil?strava=${q}`, request.url));
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));
  if (sp.get("error") || !sp.get("code")) return back("avbrutt");
  if (sp.get("state") !== request.cookies.get("strava_state")?.value) return back("feil");
  const granted = (sp.get("scope") ?? "").split(",");
  if (!STRAVA_SCOPE.split(",").every((s) => granted.includes(s))) return back("mangler-tilgang");

  let t: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    t = await exchangeCode(sp.get("code")!);
  } catch (e) {
    console.error("Strava token-utveksling feilet", e);
    return back("feil");
  }
  if (!t.athlete?.id) return back("feil");
  const admin = createAdminClient();
  // Én Strava-konto kan bare være koblet til én bruker.
  await admin.from("strava_accounts").delete().eq("athlete_id", t.athlete.id).neq("user_id", user.id);
  const { error } = await admin.from("strava_accounts").upsert({
    user_id: user.id, athlete_id: t.athlete.id, access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: new Date(t.expires_at * 1000).toISOString(),
  });
  if (error) return back("feil");

  // Hent historikk fra den tidligste treningsstarten på turene brukeren er med på.
  after(async () => {
    const { data: m } = await admin.from("trip_members").select("trip_id").eq("user_id", user.id);
    // Alle sidequests på turene, ikke bare de med treningsoppgaver: oppgaver kan legges til senere.
    const { data: sqs } = await admin.from("sidequests").select("starts_on")
      .in("trip_id", (m ?? []).map((r) => r.trip_id));
    const dates = (sqs ?? []).map((r) => r.starts_on as string).sort();
    const from = dates[0] ? new Date(dates[0]) : new Date(Date.now() - 30 * 86_400_000);
    await backfill(user.id, from);
  });
  const res = back("koblet");
  res.cookies.delete({ name: "strava_state", path: "/api/strava" });
  return res;
}
