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
  const distanceKm = Number(String(f.get("distance_km") ?? "0").replace(",", ".")) || 0;
  const minutes = Number(f.get("minutes") ?? 0) || 0;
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
  const goal = str(f, "weekly_goal_km");
  const { error } = await supabase.from("trips").update({
    name: str(f, "name"), starts_on: str(f, "starts_on"), ends_on: str(f, "ends_on"),
    training_starts_on: str(f, "training_starts_on"), weekly_goal_km: goal ? Number(goal.replace(",", ".")) : null,
  }).eq("id", tripId);
  check(error);
}
export async function rotateInvite(tripId: string, role: "organizer" | "participant") {
  const { supabase } = await db();
  check((await supabase.rpc("rotate_invite", { p_trip: tripId, p_role: role })).error);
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
