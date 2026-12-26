import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { backfill, connectAccount, exchangeCode, rejectPartialAccess, STRAVA_SCOPE } from "@/lib/strava";
import { historyStart } from "@/lib/strava-rules";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const back = (q: string) => NextResponse.redirect(new URL(`/profil?strava=${q}`, request.url));
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));
  if (sp.get("error") || !sp.get("code")) return back("avbrutt");
  if (sp.get("state") !== request.cookies.get("strava_state")?.value) return back("feil");
  const granted = (sp.get("scope") ?? "").split(",");
  if (!STRAVA_SCOPE.split(",").every((s) => granted.includes(s))) {
    await rejectPartialAccess(sp.get("code")!).catch((e) => console.error("Kunne ikke trekke tilbake delvis Strava-tilgang", e));
    return back("mangler-tilgang");
  }

  let t: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    t = await exchangeCode(sp.get("code")!);
  } catch (e) {
    console.error("Strava token-utveksling feilet", e);
    return back("feil");
  }
  if (!t.athlete?.id) return back("feil");
  try {
    await connectAccount(user.id, { ...t, athlete: t.athlete });
  } catch (e) {
    console.error("Strava-koblingen kunne ikke lagres", e);
    return back("feil");
  }

  // Hent historikk én gang. Nye økter kommer deretter via webhook.
  after(async () => {
    const admin = createAdminClient();
    const { data: m } = await admin.from("trip_members").select("trip_id").eq("user_id", user.id);
    // Alle sidequests på turene, ikke bare de med treningsoppgaver: oppgaver kan legges til senere.
    const { data: sqs } = await admin.from("sidequests").select("starts_on")
      .in("trip_id", (m ?? []).map((r) => r.trip_id));
    const from = historyStart((sqs ?? []).map((r) => r.starts_on as string), Date.now());
    await backfill(user.id, from).catch((e) => console.error("Henting av Strava-historikk feilet", e));
  });
  const res = back("koblet");
  res.cookies.delete({ name: "strava_state", path: "/api/strava" });
  return res;
}
