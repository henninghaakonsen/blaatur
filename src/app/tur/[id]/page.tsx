import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import { after } from "next/server";
import { daysUntil, fmtDate, km } from "@/lib/util";
import { notifyDueHints } from "@/lib/push";
import { Empty, SectionTitle } from "@/components/ui";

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

  const weeks = Math.floor(d / 7);
  const ongoing = d <= 0 && daysUntil(trip.ends_on) >= 0;

  return (
    <>
      <section className="card overflow-hidden p-0">
        <div className="flex items-stretch">
          <div className="flex-1 p-5">
            {d > 0 ? (
              <>
                <p className="eyebrow text-fjord-500">Avreise om</p>
                <p className="mt-1 font-display text-6xl font-bold leading-none tracking-tight text-ink">
                  {d}<span className="ml-2 text-2xl font-semibold text-slate-400">dager</span>
                </p>
                <p className="muted mt-2">Det er {weeks} uker og {d % 7} dager. Rekker fint å komme i form!</p>
              </>
            ) : ongoing ? (
              <p className="font-display text-3xl font-bold">Turen er i gang! 🎉</p>
            ) : (
              <p className="font-display text-2xl font-bold">Turen er over. Takk for nå!</p>
            )}
          </div>
          {!isOrganizer && d > 0 && (
            <div className="grid w-28 place-items-center bg-gradient-to-b from-sun-300 to-sun-400 p-3 text-center">
              <div>
                <p className="text-3xl">🤫</p>
                <p className="mt-1 text-xs font-semibold leading-tight text-fjord-950">Hvor? Det er hemmelig.</p>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <SectionTitle title="Hint" sub={isOrganizer ? undefined : "Arrangørene slipper litt etter litt"}
          action={isOrganizer && <Link href={`/tur/${id}/hint`} className="btn-ghost">Administrer</Link>} />
        {(hints ?? []).length === 0 ? (
          <Empty icon="🔍">Ingen hint ennå. Slå på varsler under Profil, så får du beskjed når det kommer.</Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {hints!.map((h, i) => (
              <li key={h.id} className={`relative rounded-2xl p-4 pl-12 ${i === 0 ? "bg-gradient-to-br from-sun-300/60 to-sun-300/20" : "bg-fjord-50"}`}>
                <span className="absolute left-4 top-4 text-xl">{i === 0 ? "✨" : "🔍"}</span>
                <p className="whitespace-pre-wrap font-medium">{h.body}</p>
                <p className="muted mt-1 text-xs">{fmtDate(h.publish_at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Link href={`/tur/${id}/trening`} className="card card-link flex items-center gap-4 bg-gradient-to-br from-fjord-600 to-fjord-800 text-white">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 text-2xl">🏃</span>
        <div className="flex-1">
          <p className="eyebrow text-fjord-200">Gjengen totalt</p>
          <p className="font-display text-3xl font-bold">{km(totalKm)} km</p>
          <p className="text-sm text-fjord-200">siden {fmtDate(trip.training_starts_on, { day: "numeric", month: "long" })}</p>
        </div>
        <span className="text-2xl text-fjord-200" aria-hidden>›</span>
      </Link>
    </>
  );
}
