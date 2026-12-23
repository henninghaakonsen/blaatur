import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { confirmDeauthorization, removeActivity, syncActivity } from "@/lib/strava";
import { isDeauthorization, parseStravaEvent, type StravaEvent } from "@/lib/strava-rules";
import { sendPushToTrip } from "@/lib/push";
import { km, sportLabel } from "@/lib/util";
import { isActive, usesWorkouts, type Sidequest, type Task } from "@/lib/sidequests";

// Strava verifiserer abonnementet med en GET (hub.challenge).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  if (sp.get("hub.mode") === "subscribe" && sp.get("hub.verify_token") === process.env.STRAVA_VERIFY_TOKEN) {
    return NextResponse.json({ "hub.challenge": sp.get("hub.challenge") });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

// Strava krever svar innen 2 sekunder, så selve jobben gjøres etter at vi har svart.
export async function POST(request: NextRequest) {
  const event = parseStravaEvent(await request.json().catch(() => null));
  if (!event) return new NextResponse("Bad Request", { status: 400 });
  const subscription = process.env.STRAVA_SUBSCRIPTION_ID?.trim();
  if (subscription && String(event.subscription_id) !== subscription) return new NextResponse("ok");
  after(() => handle(event, Boolean(subscription)).catch((e) => console.error("strava webhook", e)));
  return new NextResponse("ok");
}

// Strava signerer ikke webhooks, så hendelsen kan være forfalsket. Den er derfor bare et signal om å spørre Strava selv.
async function handle(event: StravaEvent, trustedSender: boolean) {
  const { data: acc, error } = await createAdminClient().from("strava_accounts").select("user_id").eq("athlete_id", event.owner_id).maybeSingle();
  if (error) throw new Error(`Kunne ikke slå opp Strava-koblingen: ${error.message}`);
  if (!acc) return;

  if (event.object_type === "athlete") {
    if (isDeauthorization(event)) await confirmDeauthorization(acc.user_id);
    return;
  }
  if (event.aspect_type === "delete") {
    await removeActivity(acc.user_id, event.owner_id, event.object_id, trustedSender);
    return;
  }
  const activity = await syncActivity(acc.user_id, event.owner_id, event.object_id);
  if (activity && event.aspect_type === "create") await announce(acc.user_id, activity);
}

/** Forteller gjengen på aktive turer at noen har trent. */
async function announce(userId: string, a: { name: string; sport_type: string; distance: number; moving_time: number }) {
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    admin.from("profiles").select("display_name, share_strava").eq("id", userId).single(),
    admin.from("trip_members").select("trip_id, trips(starts_on, sidequests(id, starts_on, ends_on, published, sidequest_tasks(rule)))").eq("user_id", userId)
      .returns<{ trip_id: string; trips: { starts_on: string; sidequests: (Pick<Sidequest, "id" | "starts_on" | "ends_on" | "published"> & { sidequest_tasks: { rule: Task["rule"] }[] })[] } }[]>(),
  ]);
  if (!profile?.share_strava) return; // bare varsle om økter brukeren har valgt å dele
  const name = profile?.display_name?.split(" ")[0] ?? "Noen";
  const what = a.distance > 0 ? `${km(a.distance)} km ${sportLabel(a.sport_type).toLowerCase()}` : sportLabel(a.sport_type).toLowerCase();
  for (const m of memberships ?? []) {
    const sq = m.trips.sidequests.find((s) => usesWorkouts(s.sidequest_tasks) && s.published && isActive(s, m.trips.starts_on, today));
    if (!sq) continue;
    await sendPushToTrip(m.trip_id, { title: `${name} har trent 💪`, body: `${what}: ${a.name}`, url: `/tur/${m.trip_id}/sidequests/${sq.id}`, tag: `workout-${userId}` }, { exceptUserId: userId });
  }
}
