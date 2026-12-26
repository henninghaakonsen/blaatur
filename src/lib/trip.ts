import { cache } from "react";
import { notFound } from "next/navigation";
import type { HeaderProfile } from "@/components/profile-link";
import { getSessionUser } from "@/lib/supabase/server";

export type Role = "organizer" | "participant";
export type Trip = {
  id: string; name: string; starts_on: string; ends_on: string;
};

/** Innlogget bruker på en turside, ellers 404. Lar siden starte egne spørringer samtidig med getTripContext. */
export async function requireUser() {
  const { supabase, user } = await getSessionUser();
  if (!user) notFound();
  return { supabase, user };
}

/** Henter tur + min rolle, én gang per forespørsel. 404 hvis jeg ikke er medlem (RLS skjuler turen). */
export const getTripContext = cache(async (id: string) => {
  const { supabase, user } = await requireUser();
  const [{ data: trip }, { data: membership }] = await Promise.all([
    supabase.from("trips").select("*").eq("id", id).maybeSingle<Trip>(),
    supabase.from("trip_members").select("role, profiles(display_name, avatar_url)").eq("trip_id", id).eq("user_id", user.id).maybeSingle<{ role: Role; profiles: HeaderProfile | null }>(),
  ]);
  if (!trip || !membership) notFound();
  return { supabase, user, trip, profile: membership.profiles, role: membership.role, isOrganizer: membership.role === "organizer" };
});
