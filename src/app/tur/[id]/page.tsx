import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import { after } from "next/server";
import { daysUntil, fmtDate, km } from "@/lib/util";
import { notifyDueHints } from "@/lib/push";

export default function TripPage(props: PageProps<"/tur/[id]">) {
  return (
    <Suspense fallback={<div className="card h-40 animate-pulse" />}>
      <Overview params={props.params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: PageProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { supabase, trip, isOrganizer } = await getTripContext(id);
  // Sender varsler for planlagte hint som har passert tidspunktet (i tillegg til cron).
  after(() => notifyDueHints().catch(() => {}));
  const nowIso = new Date().toISOString();
  const [{ data: hints }, { data: board }] = await Promise.all([
    // Arrangører ser også planlagte hint, men oversikten viser bare publiserte.
    supabase.from("hints").select("id, body, publish_at").eq("trip_id", id).lte("publish_at", nowIso).order("publish_at", { ascending: false }),
    supabase.rpc("trip_leaderboard", { p_trip: id }),
  ]);
  const d = daysUntil(trip.starts_on);
  const totalKm = (board ?? []).reduce((s: number, r: { distance_m: number }) => s + Number(r.distance_m), 0);

  return (
    <>
      <section className="card bg-gradient-to-br from-fjord-600 to-fjord-900 text-white ring-0">
        {d > 0 ? (
          <>
            <p className="text-sm uppercase tracking-widest text-fjord-100">Avreise om</p>
            <p className="text-6xl font-bold">{d} <span className="text-2xl font-medium">dager</span></p>
          </>
        ) : daysUntil(trip.ends_on) >= 0 ? (
          <p className="text-4xl font-bold">Turen er i gang! 🎉</p>
        ) : (
          <p className="text-3xl font-bold">Turen er over. Takk for nå!</p>
        )}
        <p className="mt-2 text-fjord-100">{fmtDate(trip.starts_on)} til {fmtDate(trip.ends_on)}</p>
        {!isOrganizer && <p className="mt-3 text-sm text-fjord-100">Hvor dere skal? Det får du ikke vite her. 🤫</p>}
      </section>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="h2">Hint</h2>
          {isOrganizer && <Link href={`/tur/${id}/hint`} className="btn-ghost">Administrer hint</Link>}
        </div>
        {(hints ?? []).length === 0 ? (
          <p className="muted mt-2">Ingen hint ennå. Slå på varsler under Profil, så får du beskjed når det kommer.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {hints!.map((h) => (
              <li key={h.id} className="rounded-xl bg-fjord-50 p-3">
                <p className="whitespace-pre-wrap">{h.body}</p>
                <p className="muted mt-1">{fmtDate(h.publish_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Link href={`/tur/${id}/trening`} className="card flex items-center justify-between hover:ring-fjord-500">
        <div>
          <h2 className="h2">Treningen</h2>
          <p className="muted">Gjengen har til sammen {km(totalKm)} km siden {fmtDate(trip.training_starts_on, { day: "numeric", month: "short" })}</p>
        </div>
        <span className="text-2xl">🏃</span>
      </Link>
    </>
  );
}
