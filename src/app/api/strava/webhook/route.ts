import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { forgetStrava, stillAuthorized, syncActivity } from "@/lib/strava";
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

type StravaEvent = {
  object_type: "activity" | "athlete"; object_id: number; aspect_type: "create" | "update" | "delete";
  owner_id: number; subscription_id: number; updates?: Record<string, string>;
};

// Strava krever svar innen 2 sekunder, så selve jobben gjøres etter at vi har svart.
export async function POST(request: NextRequest) {
  const event = (await request.json()) as StravaEvent;
  if (process.env.STRAVA_SUBSCRIPTION_ID && String(event.subscription_id) !== process.env.STRAVA_SUBSCRIPTION_ID) {
    return new NextResponse("ok");
  }
  after(() => handle(event).catch((e) => console.error("strava webhook", e)));
  return new NextResponse("ok");
}

async function handle(event: StravaEvent) {
  const admin = createAdminClient();
  const { data: acc } = await admin.from("strava_accounts").select("user_id").eq("athlete_id", event.owner_id).maybeSingle();
  if (!acc) return;

  // Strava signerer ikke webhooks, så hendelsen kan være forfalsket. Vi stoler derfor ikke på den,
  // men spør Strava selv: frakobling sjekkes mot tokenet, sletting mot aktiviteten.
  if (event.object_type === "athlete") {
    if (event.updates?.authorized === "false" && !(await stillAuthorized(acc.user_id))) {
      await forgetStrava(acc.user_id);
    }
    return;
  }
  // syncActivity henter aktiviteten fra Strava og sletter den bare hvis den er borte eller privat.
  const activity = await syncActivity(acc.user_id, event.object_id);
  if (activity && event.aspect_type === "create") await announce(acc.user_id, activity);
}

/** Forteller gjengen på aktive turer at noen har trent. */
async function announce(userId: string, a: { name: string; sport_type: string; distance: number; moving_time: number }) {
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    admin.from("profiles").select("display_name, share_strava").eq("id", userId).single(),
    admin.from("trip_members").select("trip_id, trips(starts_on, sidequests(id, show_distance_board, starts_on, ends_on, published, sidequest_tasks(rule)))").eq("user_id", userId)
      .returns<{ trip_id: string; trips: { starts_on: string; sidequests: (Pick<Sidequest, "id" | "show_distance_board" | "starts_on" | "ends_on" | "published"> & { sidequest_tasks: { rule: Task["rule"] }[] })[] } }[]>(),
  ]);
  if (!profile?.share_strava) return; // bare varsle om økter brukeren har valgt å dele
  const name = profile?.display_name?.split(" ")[0] ?? "Noen";
  const what = a.distance > 0 ? `${km(a.distance)} km ${sportLabel(a.sport_type).toLowerCase()}` : sportLabel(a.sport_type).toLowerCase();
  for (const m of memberships ?? []) {
    const sq = m.trips.sidequests.find((s) => usesWorkouts(s, s.sidequest_tasks) && s.published && isActive(s, m.trips.starts_on, today));
    if (!sq) continue;
    await sendPushToTrip(m.trip_id, { title: `${name} har trent 💪`, body: `${what}: ${a.name}`, url: `/tur/${m.trip_id}/sidequests/${sq.id}`, tag: `workout-${userId}` }, { exceptUserId: userId });
  }
}
