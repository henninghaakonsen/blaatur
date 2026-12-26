import { osloToday } from "@/lib/payments";
import { startPath } from "@/lib/start-path";
import { getSessionUser } from "@/lib/supabase/server";

type Row = { trips: { id: string; starts_on: string; ends_on: string } };

/** Startadressen til den installerte appen. Sender til den kommende turen, eller til forsiden når det ikke er noen. */
export async function GET() {
  const { supabase, user } = await getSessionUser();
  // Feiler oppslaget, går det til forsiden. Selve feilen logges av Supabase-klienten.
  const { data } = user
    ? await supabase.from("trip_members").select("trips(id, starts_on, ends_on)").eq("user_id", user.id).returns<Row[]>()
    : { data: null };
  const path = startPath((data ?? []).map((row) => row.trips), osloToday(new Date()));
  return new Response(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });
}
