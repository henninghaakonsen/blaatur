"use server";
import { refresh } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { notifyDueHints } from "@/lib/push";
import { osloToUtc } from "@/lib/util";
import { createLogger } from "@/lib/log";
import { friendlyDbError } from "@/lib/db-errors";
import { checkSidequestDates } from "@/lib/sidequests";
import { cleanJpeg, removeDeletedPhotos, storePhoto } from "@/lib/photos";
import { MAX_PHOTOS_PER_TASK, PHOTO_MAX_BYTES } from "@/lib/photo-rules";
import type { FormState } from "@/components/action-form";

const log = createLogger("trip");

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};

type Ids = Record<string, string>;

/**
 * Klient for innlogget bruker, og «done» som logger utfallet av handlingen og kaster hvis den feilet. Logg bare id-er:
 * innholdet i planen, pakkelista og hintene er hemmelig for deltakerne. «Utført» betyr at databasen ikke ga feil. Endrer
 * eller sletter noen uten tilgang, treffer RLS null rader uten å gi feil.
 */
async function db(action: string, ids: Ids = {}) {
  const { supabase, user } = await getUser();
  if (!user) throw new Error("Ikke innlogget");
  const about = { action, userId: user.id, ...ids };
  const done = (error: { message: string } | null) => {
    if (error) {
      log.error({ ...about, err: error }, "Handlingen feilet");
      throw new Error(error.message);
    }
    log.info(about, "Handling utført");
  };
  const check = (error: { message: string } | null) => {
    done(error);
    refresh();
  };
  return { supabase, user, done, check };
}

// ---- Plan (RLS: kun arrangører) ----
export async function addPlanItem(tripId: string, f: FormData) {
  const { supabase, check } = await db("addPlanItem", { tripId });
  const { error } = await supabase.from("plan_items").insert({
    trip_id: tripId, day: str(f, "day"), starts_at: str(f, "starts_at"), kind: str(f, "kind") ?? "plan",
    title: str(f, "title"), description: str(f, "description"), location: str(f, "location"),
  });
  check(error);
}
export async function deletePlanItem(id: string) {
  const { supabase, check } = await db("deletePlanItem", { planItemId: id });
  check((await supabase.from("plan_items").delete().eq("id", id)).error);
}

// ---- Pakkeliste ----
export async function addPackingItem(tripId: string, f: FormData) {
  const { supabase, check } = await db("addPackingItem", { tripId });
  const { error } = await supabase.from("packing_items").insert({
    trip_id: tripId, item: str(f, "item"), category: str(f, "category"), revealed: f.get("revealed") === "on",
  });
  check(error);
}
export async function togglePackingReveal(id: string, revealed: boolean) {
  const { supabase, check } = await db(revealed ? "revealPackingItem" : "hidePackingItem", { packingItemId: id });
  check((await supabase.from("packing_items").update({ revealed }).eq("id", id)).error);
}
export async function deletePackingItem(id: string) {
  const { supabase, check } = await db("deletePackingItem", { packingItemId: id });
  check((await supabase.from("packing_items").delete().eq("id", id)).error);
}

// ---- Hint ----
export async function addHint(tripId: string, f: FormData) {
  const { supabase, check } = await db("addHint", { tripId });
  const when = str(f, "publish_at"); // datetime-local, tolkes som norsk tid
  const publishAt = when ? osloToUtc(when).toISOString() : new Date().toISOString();
  const { error } = await supabase.from("hints").insert({ trip_id: tripId, body: str(f, "body"), publish_at: publishAt });
  check(error);
  if (new Date(publishAt) <= new Date()) after(() => notifyDueHints());
}
export async function deleteHint(id: string) {
  const { supabase, check } = await db("deleteHint", { hintId: id });
  check((await supabase.from("hints").delete().eq("id", id)).error);
}

// ---- Trening ----
export async function addManualWorkout(f: FormData) {
  const { supabase, user, check } = await db("addManualWorkout");
  // Samme grenser som i databasen (0002_trening): ingen negative eller urealistiske verdier på topplista.
  const clamp = (v: number, max: number) => (Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0);
  const distanceKm = clamp(Number(String(f.get("distance_km") ?? "0").replace(",", ".")), 1000);
  const minutes = clamp(Number(f.get("minutes") ?? 0), 7 * 24 * 60);
  const date = str(f, "date") ?? new Date().toISOString().slice(0, 10);
  const { error } = await supabase.from("workouts").insert({
    user_id: user.id, source: "manual", sport_type: str(f, "sport_type") ?? "Workout", name: str(f, "name") ?? "",
    distance_m: Math.round(distanceKm * 1000), moving_time_s: Math.round(minutes * 60), started_at: `${date}T12:00:00Z`,
  });
  check(error);
}
export async function deleteWorkout(id: string) {
  const { supabase, check } = await db("deleteWorkout", { workoutId: id });
  check((await supabase.from("workouts").delete().eq("id", id)).error);
}

// ---- Tur og gjengen ----
export async function updateTrip(tripId: string, f: FormData) {
  const { supabase, check } = await db("updateTrip", { tripId });
  const { error } = await supabase.from("trips").update({
    name: str(f, "name"), starts_on: str(f, "starts_on"), ends_on: str(f, "ends_on"),
  }).eq("id", tripId);
  check(error);
}
// Turen har én deltakerlenke. Medarrangører utnevnes av en arrangør i Gjengen (setMemberRole).
export async function rotateInvite(tripId: string) {
  const { supabase, check } = await db("rotateInvite", { tripId });
  check((await supabase.rpc("rotate_invite", { p_trip: tripId })).error);
}
export async function setMemberRole(tripId: string, userId: string, role: "organizer" | "participant") {
  const { supabase, check } = await db("setMemberRole", { tripId, memberId: userId, role });
  check((await supabase.from("trip_members").update({ role }).eq("trip_id", tripId).eq("user_id", userId)).error);
}
export async function removeMember(tripId: string, userId: string) {
  const { supabase, user, done } = await db("removeMember", { tripId, memberId: userId });
  const { error } = await supabase.from("trip_members").delete().eq("trip_id", tripId).eq("user_id", userId);
  done(error);
  after(removeDeletedPhotos);
  if (userId === user.id) redirect("/");
  refresh();
}

// ---- Sidequests (RLS: arrangører lager og endrer) ----
export async function createSidequest(tripId: string, f: FormData) {
  const { supabase, done } = await db("createSidequest", { tripId });
  const { data, error } = await supabase.from("sidequests").insert({
    trip_id: tripId, title: str(f, "title"), description: str(f, "description"), emoji: str(f, "emoji") ?? "⭐",
    starts_on: str(f, "starts_on") ?? new Date().toISOString().slice(0, 10), ends_on: str(f, "ends_on"),
    published: f.get("published") === "on",
  }).select("id").single();
  done(error);
  redirect(`/tur/${tripId}/sidequests/${data!.id}`);
}
/** Feil returneres som tekst, så arrangøren ser hva som er galt i skjemaet. Databasen regner ut poengene på nytt (0008). */
export async function updateSidequestDates(tripId: string, id: string, f: FormData): Promise<FormState> {
  const { supabase, user, check } = await db("updateSidequestDates", { tripId, sidequestId: id });
  const failed = (error: { code?: string; message: string }): FormState => {
    log.error({ action: "updateSidequestDates", userId: user.id, tripId, sidequestId: id, err: error }, "Handlingen feilet");
    return { error: friendlyDbError(error) };
  };
  const { data: trip, error: tripError } = await supabase.from("trips").select("starts_on").eq("id", tripId).single<{ starts_on: string }>();
  if (tripError) return failed(tripError);
  const dates = { starts_on: str(f, "starts_on"), ends_on: str(f, "ends_on") };
  const invalid = checkSidequestDates(dates.starts_on, dates.ends_on, trip.starts_on);
  if (invalid) return { error: invalid };
  const { data, error } = await supabase.from("sidequests").update(dates).eq("id", id).eq("trip_id", tripId).select("id");
  if (error) return failed(error);
  // RLS gir null rader, ikke feil, når brukeren ikke er arrangør.
  if (!data.length) return { error: "Bare arrangører kan endre datoene." };
  check(null);
  return {};
}
export async function setSidequestPublished(id: string, published: boolean) {
  const { supabase, check } = await db(published ? "publishSidequest" : "unpublishSidequest", { sidequestId: id });
  check((await supabase.from("sidequests").update({ published }).eq("id", id)).error);
}
export async function deleteSidequest(tripId: string, id: string) {
  const { supabase, done } = await db("deleteSidequest", { tripId, sidequestId: id });
  const { error } = await supabase.from("sidequests").delete().eq("id", id);
  done(error);
  after(removeDeletedPhotos);
  redirect(`/tur/${tripId}/sidequests`);
}
export async function addTask(sidequestId: string, f: FormData) {
  const { supabase, check } = await db("addTask", { sidequestId });
  const num = (k: string) => { const v = Number(String(f.get(k) ?? "").replace(",", ".")); return v > 0 ? v : undefined; };
  const rule = f.get("rule") === "workout" ? "workout" : "manual";
  const sport = str(f, "sport");
  const weekly = f.get("window") === "week";
  const criteria = rule === "workout"
    ? {
        sports: sport ? [sport] : [], min_km: num("min_km"), min_minutes: num("min_minutes"), count: num("count"),
        sum_km: num("sum_km"), sum_minutes: num("sum_minutes"), window: weekly ? "week" : "total", repeat: weekly && f.get("repeat") === "on",
      }
    : {};
  check((await supabase.from("sidequest_tasks").insert({
    sidequest_id: sidequestId, title: str(f, "title"), description: str(f, "description"), points: num("points") ?? 1, rule, criteria,
    ...(f.get("photo_required") === "on" ? { photo_required: true } : {}), // utelatt ellers, så skjemaet virker før 0009 er kjørt
  })).error);
}
export async function deleteTask(id: string) {
  const { supabase, check } = await db("deleteTask", { taskId: id });
  check((await supabase.from("sidequest_tasks").delete().eq("id", id)).error);
  after(removeDeletedPhotos);
}
export async function toggleTask(taskId: string, done: boolean) {
  const { supabase, user, check } = await db(done ? "undoTask" : "completeTask", { taskId });
  const { error } = done
    ? await supabase.from("task_completions").delete().eq("task_id", taskId).eq("user_id", user.id).eq("source", "manual")
    : await supabase.from("task_completions").insert({ task_id: taskId, user_id: user.id, source: "manual" });
  check(error);
}

// ---- Bilder på oppgaver (0009_bilder.sql) ----
export async function setPhotoRequired(taskId: string, required: boolean) {
  const { supabase, check } = await db(required ? "requirePhoto" : "unrequirePhoto", { taskId });
  check((await supabase.from("sidequest_tasks").update({ photo_required: required }).eq("id", taskId)).error);
}
/** Feil returneres som tekst, så deltakeren ser hva som er galt. Er bilde påkrevd, godkjenner databasen oppgaven. */
export async function addTaskPhoto(taskId: string, f: FormData): Promise<FormState> {
  const { supabase, user, check } = await db("addTaskPhoto", { taskId });
  const failed = (error: { code?: string; message: string }): FormState => {
    log.error({ action: "addTaskPhoto", userId: user.id, taskId, err: error }, "Handlingen feilet");
    return { error: friendlyDbError(error) };
  };
  const file = f.get("photo");
  if (!(file instanceof Blob) || !file.size) return { error: "Velg et bilde." };
  if (file.size > PHOTO_MAX_BYTES) return { error: "Bildet er for stort. Prøv et annet." };

  // RLS: raden finnes bare for den som er med på turen og ser sidequesten. Lagringen under bruker service role.
  const { data: task, error: taskError } = await supabase.from("sidequest_tasks").select("sidequests(trip_id)").eq("id", taskId)
    .maybeSingle<{ sidequests: { trip_id: string } }>();
  if (taskError) return failed(taskError);
  if (!task) return { error: "Fant ikke oppgaven. Den kan være slettet." };
  const { count, error: countError } = await supabase.from("task_photos").select("id", { count: "exact", head: true }).eq("task_id", taskId).eq("user_id", user.id);
  if (countError) return failed(countError);
  if ((count ?? 0) >= MAX_PHOTOS_PER_TASK) return { error: `Du kan ha ${MAX_PHOTOS_PER_TASK} bilder på hver oppgave. Slett et av dem først.` };

  const jpeg = await cleanJpeg(new Uint8Array(await file.arrayBuffer()));
  if (!jpeg) return { error: "Bildet kunne ikke leses. Prøv et annet." };
  const { error } = await storePhoto({ tripId: task.sidequests.trip_id, taskId, userId: user.id, jpeg });
  if (error) return failed(error);
  check(null);
  return {};
}
/** RLS: egne bilder, og alle på turen for arrangører. */
export async function deleteTaskPhoto(photoId: string): Promise<FormState> {
  const { supabase, user, check } = await db("deleteTaskPhoto", { photoId });
  const { data, error } = await supabase.from("task_photos").delete().eq("id", photoId).select("id");
  if (error) {
    log.error({ action: "deleteTaskPhoto", userId: user.id, photoId, err: error }, "Handlingen feilet");
    return { error: friendlyDbError(error) };
  }
  if (!data.length) return { error: "Du kan ikke slette dette bildet." };
  after(removeDeletedPhotos);
  check(null);
  return {};
}
