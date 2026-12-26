"use server";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import type { FormState } from "@/components/action-form";
import { friendlyDbError } from "@/lib/db-errors";
import { createLogger } from "@/lib/log";
import { PREVIEW_COOKIE, previewedTrip } from "@/lib/preview";
import { createClient, getUser } from "@/lib/supabase/server";

const log = createLogger("trip");

/** Slår deltakervisningen av eller på for denne nettleseren. Rollen i databasen endres ikke. */
export async function setParticipantView(tripId: string, on: boolean): Promise<FormState> {
  const { user } = await getUser();
  if (!user) return { error: "Du må være logget inn for å gjøre dette." };
  const about = { action: on ? "startParticipantView" : "stopParticipantView", userId: user.id, tripId };
  const store = await cookies();

  if (on) {
    const id = previewedTrip(tripId);
    if (!id) return { error: "Fant ikke turen." };
    // Spør databasen om den faktisk behandler oss som deltaker. Ellers ville visningen sett riktig ut, men vist for mye.
    const { data: stillOrganizer, error } = await (await createClient(id)).rpc("is_trip_organizer", { t: id });
    if (error) {
      log.error({ ...about, err: error }, "Handlingen feilet");
      return { error: friendlyDbError(error) };
    }
    if (stillOrganizer !== false) {
      log.error(about, "Deltakervisningen virker ikke, 0010 er ikke kjørt");
      return { error: "Databasen må oppdateres før du kan se turen som deltaker. Kjør migrering 0010_deltakervisning.sql i Supabase." };
    }
    store.set(PREVIEW_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  } else {
    store.delete(PREVIEW_COOKIE);
  }
  log.info(about, "Handling utført");
  refresh();
  return {};
}
