"use server";
import { refresh } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { notifyDueHints } from "@/lib/push";
import { osloToUtc } from "@/lib/util";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};

async function db() {
  const { supabase, user } = await getUser();
  if (!user) throw new Error("Ikke innlogget");
  return { supabase, user };
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
  refresh();
}

// ---- Plan (RLS: kun arrangører) ----
export async function addPlanItem(tripId: string, f: FormData) {
  const { supabase } = await db();
  const { error } = await supabase.from("plan_items").insert({
    trip_id: tripId, day: str(f, "day"), starts_at: str(f, "starts_at"), kind: str(f, "kind") ?? "plan",
    title: str(f, "title"), description: str(f, "description"), location: str(f, "location"),
  });
  check(error);
}
export async function deletePlanItem(id: string) {
  const { supabase } = await db();
  check((await supabase.from("plan_items").delete().eq("id", id)).error);
}

// ---- Pakkeliste ----
export async function addPackingItem(tripId: string, f: FormData) {
  const { supabase } = await db();
  const { error } = await supabase.from("packing_items").insert({
    trip_id: tripId, item: str(f, "item"), category: str(f, "category"), revealed: f.get("revealed") === "on",
  });
  check(error);
}
export async function togglePackingReveal(id: string, revealed: boolean) {
  const { supabase } = await db();
  check((await supabase.from("packing_items").update({ revealed }).eq("id", id)).error);
}
export async function deletePackingItem(id: string) {
  const { supabase } = await db();
  check((await supabase.from("packing_items").delete().eq("id", id)).error);
}

// ---- Hint ----
export async function addHint(tripId: string, f: FormData) {
  const { supabase } = await db();
  const when = str(f, "publish_at"); // datetime-local, tolkes som norsk tid
  const publishAt = when ? osloToUtc(when).toISOString() : new Date().toISOString();
  const { error } = await supabase.from("hints").insert({ trip_id: tripId, body: str(f, "body"), publish_at: publishAt });
  check(error);
  if (new Date(publishAt) <= new Date()) after(() => notifyDueHints());
}
export async function deleteHint(id: string) {
  const { supabase } = await db();
  check((await supabase.from("hints").delete().eq("id", id)).error);
}

// ---- Trening ----
export async function addManualWorkout(f: FormData) {
  const { supabase, user } = await db();
  // Samme grenser som i databasen (0004): ingen negative eller urealistiske verdier på topplista.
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
  const { supabase } = await db();
  check((await supabase.from("workouts").delete().eq("id", id)).error);
}

// ---- Tur og gjengen ----
export async function updateTrip(tripId: string, f: FormData) {
  const { supabase } = await db();
  const { error } = await supabase.from("trips").update({
    name: str(f, "name"), starts_on: str(f, "starts_on"), ends_on: str(f, "ends_on"),
  }).eq("id", tripId);
  check(error);
}
// Bare deltakerlenker. Medarrangører utnevnes av en arrangør i Gjengen (setMemberRole).
export async function rotateInvite(tripId: string) {
  const { supabase } = await db();
  check((await supabase.rpc("rotate_invite", { p_trip: tripId, p_role: "participant" })).error);
}
export async function setMemberRole(tripId: string, userId: string, role: "organizer" | "participant") {
  const { supabase } = await db();
  check((await supabase.from("trip_members").update({ role }).eq("trip_id", tripId).eq("user_id", userId)).error);
}
export async function removeMember(tripId: string, userId: string) {
  const { supabase, user } = await db();
  const { error } = await supabase.from("trip_members").delete().eq("trip_id", tripId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (userId === user.id) redirect("/");
  refresh();
}

// ---- Sidequests (RLS: arrangører lager og endrer) ----
export async function createSidequest(tripId: string, f: FormData) {
  const { supabase } = await db();
  const goal = str(f, "weekly_goal_km");
  const { data, error } = await supabase.from("sidequests").insert({
    trip_id: tripId, title: str(f, "title"), description: str(f, "description"), emoji: str(f, "emoji") ?? "⭐",
    starts_on: str(f, "starts_on") ?? new Date().toISOString().slice(0, 10), ends_on: str(f, "ends_on"),
    show_distance_board: f.get("show_distance_board") === "on", published: f.get("published") === "on",
    config: goal ? { weekly_goal_km: Number(goal.replace(",", ".")) } : {},
  }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/tur/${tripId}/sidequests/${data.id}`);
}
export async function setSidequestPublished(id: string, published: boolean) {
  const { supabase } = await db();
  check((await supabase.from("sidequests").update({ published }).eq("id", id)).error);
}
export async function deleteSidequest(tripId: string, id: string) {
  const { supabase } = await db();
  const { error } = await supabase.from("sidequests").delete().eq("id", id);
  if (error) throw new Error(error.message);
  redirect(`/tur/${tripId}/sidequests`);
}
export async function addTask(sidequestId: string, f: FormData) {
  const { supabase } = await db();
  const num = (k: string) => { const v = Number(String(f.get(k) ?? "").replace(",", ".")); return v > 0 ? v : undefined; };
  const rule = f.get("rule") === "workout" ? "workout" : "manual";
  const sport = str(f, "sport");
  const criteria = rule === "workout"
    ? { sports: sport ? [sport] : [], min_km: num("min_km"), min_minutes: num("min_minutes"), count: num("count"), sum_km: num("sum_km"), window: f.get("window") === "week" ? "week" : "total" }
    : {};
  check((await supabase.from("sidequest_tasks").insert({
    sidequest_id: sidequestId, title: str(f, "title"), description: str(f, "description"), points: num("points") ?? 1, rule, criteria,
  })).error);
}
export async function deleteTask(id: string) {
  const { supabase } = await db();
  check((await supabase.from("sidequest_tasks").delete().eq("id", id)).error);
}
export async function toggleTask(taskId: string, done: boolean) {
  const { supabase, user } = await db();
  const { error } = done
    ? await supabase.from("task_completions").delete().eq("task_id", taskId).eq("user_id", user.id).eq("source", "manual")
    : await supabase.from("task_completions").insert({ task_id: taskId, user_id: user.id, source: "manual" });
  check(error);
}
