"use server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { createLogger } from "@/lib/log";

const log = createLogger("trip");

export type CreateTripState = { error?: string };

export async function createTrip(_prev: CreateTripState, formData: FormData): Promise<CreateTripState> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { error: "Appen mangler kobling til databasen (Supabase-variablene er ikke satt i Vercel)." };
  }
  const { supabase, user } = await getUser();
  if (!user) redirect("/");
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: String(formData.get("name") || "Blåtur"),
    p_starts_on: String(formData.get("starts_on")),
    p_ends_on: String(formData.get("ends_on")),
  });
  if (error) {
    // Hele feilen havner i Vercel-loggen, brukeren får en forståelig melding.
    log.error({ err: error, userId: user.id }, "Kunne ikke opprette tur");
    return { error: friendlyDbError(error) };
  }
  log.info({ userId: user.id, tripId: data }, "Tur opprettet");
  redirect(`/tur/${data}`);
}

export async function joinTrip(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  redirect(`/bli-med/${encodeURIComponent(code)}`);
}
