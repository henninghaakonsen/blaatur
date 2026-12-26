import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { notifyDueHints, sendPushToTrip } from "@/lib/push";
import { cleanUpStaleAccounts } from "@/lib/strava";
import { removeDeletedPhotos } from "@/lib/photos";
import { missingEnv, STRAVA_ENV } from "@/lib/env";
import { km } from "@/lib/util";
import { trainingActive } from "@/lib/sidequests";
import { loadTaskWindows } from "@/lib/task-windows";
import { createLogger } from "@/lib/log";

const log = createLogger("cron");

// Kjøres av Vercel Cron (se vercel.json). Vercel sender "Authorization: Bearer $CRON_SECRET".
export async function GET(request: NextRequest) {
  // Uten CRON_SECRET ville «Bearer undefined» sluppet gjennom. Da stenger vi heller ruta.
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    log.warn({ hasCronSecret: Boolean(secret) }, "Avviste et kall til den daglige jobben");
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const startedAt = Date.now();
  log.info("Daglig jobb starter");
  const hints = await notifyDueHints();
  const isMonday = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Oslo", weekday: "short" }).format(new Date()) === "Mon";
  let summaries = 0;
  if (isMonday) summaries = await weeklySummaries();
  // Bare opprydding i døde koblinger. Aktiviteter kommer via webhook og hentes aldri herfra.
  const stravaRemoved = missingEnv(STRAVA_ENV).length ? 0 : await cleanUpStaleAccounts().catch((e) => {
    log.error({ err: e }, "Opprydding i Strava-koblinger feilet");
    return 0;
  });
  const photosRemoved = await removeDeletedPhotos(); // bare det som ikke ble slettet med en gang
  log.info({ hints, summaries, stravaRemoved, photosRemoved, durationMs: Date.now() - startedAt }, "Daglig jobb ferdig");
  return NextResponse.json({ hints, summaries, stravaRemoved, photosRemoved });
}

async function weeklySummaries() {
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data: trips, error } = await admin.from("trips").select("id, name, starts_on").gte("ends_on", today)
    .returns<{ id: string; name: string; starts_on: string }[]>();
  if (error) log.error({ err: error }, "Kunne ikke lese turene til ukesoppsummeringen");
  // Én oppsummering per tur der en synlig treningsoppgave pågår, uansett hvor mange grupper den har.
  const windows = await Promise.all((trips ?? []).map((t) => loadTaskWindows(admin, t.id, t.starts_on)));
  const active = (trips ?? []).filter((_, i) => trainingActive(windows[i], today));
  for (const t of active) {
    const { data: members } = await admin.from("trip_members").select("user_id, profiles(display_name, share_strava)").eq("trip_id", t.id)
      .returns<{ user_id: string; profiles: { display_name: string; share_strava: boolean } }[]>();
    const ids = (members ?? []).map((m) => m.user_id);
    const { data: ws } = await admin.from("workouts").select("user_id, source, distance_m").in("user_id", ids).gte("started_at", weekAgo);
    // Respekter Strava-samtykket: bare delte Strava-økter og manuelle økter teller i fellesvarselet.
    const sharing = new Set((members ?? []).filter((m) => m.profiles.share_strava).map((m) => m.user_id));
    const per = new Map<string, number>();
    for (const w of ws ?? []) {
      if (w.source === "strava" && !sharing.has(w.user_id)) continue;
      per.set(w.user_id, (per.get(w.user_id) ?? 0) + Number(w.distance_m));
    }
    const total = [...per.values()].reduce((a, b) => a + b, 0);
    const [topId, topM] = [...per.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const top = members?.find((m) => m.user_id === topId)?.profiles.display_name.split(" ")[0];
    const days = Math.round((new Date(t.starts_on).getTime() - Date.now()) / 86_400_000);
    await sendPushToTrip(t.id, {
      title: `${km(total)} km sist uke 📈`,
      body: `${top ? `${top} toppet med ${km(topM!)} km. ` : ""}${days} dager igjen til ${t.name}!`,
      url: `/tur/${t.id}/sidequests?fane=poeng`,
      tag: `weekly-${t.id}`,
    });
  }
  return active.length;
}
