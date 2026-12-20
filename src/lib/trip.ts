import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";

export type Role = "organizer" | "participant";
export type Trip = {
  id: string; name: string; starts_on: string; ends_on: string;
  training_starts_on: string; weekly_goal_km: number | null;
};

/** Henter tur + min rolle. 404 hvis jeg ikke er medlem (RLS skjuler turen). */
export async function getTripContext(id: string) {
  const { supabase, user } = await getUser();
  if (!user) notFound();
  const [{ data: trip }, { data: membership }] = await Promise.all([
    supabase.from("trips").select("*").eq("id", id).maybeSingle<Trip>(),
    supabase.from("trip_members").select("role").eq("trip_id", id).eq("user_id", user.id).maybeSingle<{ role: Role }>(),
  ]);
  if (!trip || !membership) notFound();
  return { supabase, user, trip, role: membership.role, isOrganizer: membership.role === "organizer" };
}
