import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { deauthorize } from "@/lib/strava";
import { removeDeletedPhotos } from "@/lib/photos";
import { createLogger } from "@/lib/log";
import { deletionBlockers, soloTrips, type Membership } from "@/lib/account-rules";

const log = createLogger("account");

/** Brukerens turer med antall arrangører og medlemmer. Leses med service role fordi tellingen gjelder hele turen. */
export async function memberships(userId: string): Promise<Membership[]> {
  const admin = createAdminClient();
  const { data: mine, error } = await admin.from("trip_members").select("trip_id, role, trips(name)").eq("user_id", userId)
    .returns<{ trip_id: string; role: Membership["role"]; trips: { name: string } }[]>();
  if (error) throw new Error(`Kunne ikke lese medlemskap: ${error.message}`);
  if (!mine?.length) return [];
  const { data: all, error: e2 } = await admin.from("trip_members").select("trip_id, role").in("trip_id", mine.map((m) => m.trip_id));
  if (e2) throw new Error(`Kunne ikke lese medlemskap: ${e2.message}`);
  return mine.map((m) => {
    const rows = (all ?? []).filter((r) => r.trip_id === m.trip_id);
    return { trip_id: m.trip_id, trip_name: m.trips.name, role: m.role, members: rows.length, organizers: rows.filter((r) => r.role === "organizer").length };
  });
}

/**
 * Sletter kontoen og alt som hører til: profil, medlemskap, økter, Strava-kobling (tilgangen trekkes også tilbake hos
 * Strava), varslingsadresser, avkrysninger og bilder. Turer brukeren er alene på, slettes også. Turer andre er med på blir
 * stående. Returnerer turene som stopper slettingen fordi brukeren er eneste arrangør.
 */
export async function deleteAccount(userId: string) {
  const ms = await memberships(userId);
  const blockers = deletionBlockers(ms);
  if (blockers.length) {
    log.info({ userId, blockingTrips: blockers.length }, "Kontoen ble ikke slettet: brukeren er eneste arrangør");
    return { deleted: false as const, blockers };
  }

  const admin = createAdminClient();
  await deauthorize(userId);
  const solo = soloTrips(ms);
  if (solo.length) {
    const { error } = await admin.from("trips").delete().in("id", solo);
    if (error) throw new Error(`Kunne ikke slette turer: ${error.message}`);
  }
  // Profilen og alt som peker på den slettes via «on delete cascade» fra auth.users.
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new Error(`Kunne ikke slette brukeren: ${error.message}`);
  await removeDeletedPhotos();
  log.info({ userId, deletedTrips: solo.length }, "Kontoen er slettet");
  return { deleted: true as const, blockers: [] };
}
