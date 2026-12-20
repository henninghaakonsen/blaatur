import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import { createAdminClient } from "@/lib/supabase/server";
import { duration, fmtDate, km, SPORT_LABELS, sportLabel } from "@/lib/util";
import { PoweredByStrava, ViewOnStrava } from "@/components/strava";
import { addManualWorkout, deleteWorkout } from "../actions";

export default function TrainingPage(props: PageProps<"/tur/[id]/trening">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><Training params={props.params} searchParams={props.searchParams} /></Suspense>;
}

type Row = { user_id: string; display_name: string; avatar_url: string | null; distance_m: number; moving_time_s: number; workouts: number };
type Workout = { id: string; user_id: string; source: string; strava_id: number | null; sport_type: string; name: string; distance_m: number; moving_time_s: number; started_at: string; profiles: { display_name: string } };

function mondayThisWeek() {
  const d = new Date();
  const oslo = new Date(d.toLocaleString("en-US", { timeZone: "Europe/Oslo" }));
  const diff = (oslo.getDay() + 6) % 7;
  oslo.setDate(oslo.getDate() - diff);
  return oslo.toISOString().slice(0, 10);
}

async function Training({ params, searchParams }: { params: PageProps<"/tur/[id]/trening">["params"]; searchParams: PageProps<"/tur/[id]/trening">["searchParams"] }) {
  const { id } = await params;
  const sp = await searchParams;
  const period = sp.periode === "uke" ? "uke" : "totalt";
  const { supabase, user, trip } = await getTripContext(id);
  const weekStart = mondayThisWeek();

  const { data: memberIds } = await supabase.from("trip_members").select("user_id").eq("trip_id", id);
  const [{ data: board }, { data: weekBoard }, { data: feed }, { data: strava }] = await Promise.all([
    supabase.rpc("trip_leaderboard", { p_trip: id, ...(period === "uke" ? { p_from: `${weekStart}T00:00:00+01:00` } : {}) }) as unknown as Promise<{ data: Row[] | null }>,
    supabase.rpc("trip_leaderboard", { p_trip: id, p_from: `${weekStart}T00:00:00+01:00` }) as unknown as Promise<{ data: Row[] | null }>,
    supabase.from("workouts").select("id, user_id, source, strava_id, sport_type, name, distance_m, moving_time_s, started_at, profiles(display_name)")
      .in("user_id", (memberIds ?? []).map((m) => m.user_id)).gte("started_at", trip.training_starts_on)
      .order("started_at", { ascending: false }).limit(15).returns<Workout[]>(),
    createAdminClient().from("strava_accounts").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const max = Math.max(1, ...(board ?? []).map((r) => Number(r.distance_m)));
  const goal = trip.weekly_goal_km ? Number(trip.weekly_goal_km) : null;
  const myWeekKm = Number((weekBoard ?? []).find((r) => r.user_id === user.id)?.distance_m ?? 0) / 1000;

  return (
    <>
      {!strava && (
        <Link href="/profil" className="card flex items-center gap-3 bg-orange-50 ring-orange-200">
          <span className="text-2xl">🔗</span>
          <span className="flex-1 text-sm">Koble til Strava, så kommer øktene dine inn automatisk.</span>
          <span className="btn-ghost">Koble til</span>
        </Link>
      )}

      {goal && (
        <section className="card">
          <div className="flex items-baseline justify-between">
            <h2 className="h2">Ukesmålet ditt</h2>
            <p className="font-semibold">{km(myWeekKm * 1000)} / {goal} km</p>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-fjord-100">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (myWeekKm / goal) * 100)}%` }} />
          </div>
        </section>
      )}

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="h2">Toppliste</h2>
          <div className="flex gap-1 text-sm">
            <Link href="?periode=totalt" className={`rounded-full px-3 py-1 ${period === "totalt" ? "bg-fjord-600 text-white" : "ring-1 ring-fjord-100"}`}>Totalt</Link>
            <Link href="?periode=uke" className={`rounded-full px-3 py-1 ${period === "uke" ? "bg-fjord-600 text-white" : "ring-1 ring-fjord-100"}`}>Denne uka</Link>
          </div>
        </div>
        <p className="muted mt-1">{period === "uke" ? `Fra mandag ${fmtDate(weekStart, { day: "numeric", month: "short" })}` : `Fra ${fmtDate(trip.training_starts_on)}`}</p>
        <ol className="mt-3 flex flex-col gap-2.5">
          {(board ?? []).map((r, i) => (
            <li key={r.user_id} className="flex items-center gap-3">
              <span className="w-6 text-center font-bold text-fjord-600">{i < 3 && Number(r.distance_m) > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
              <div className="flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className={r.user_id === user.id ? "font-semibold" : ""}>{r.display_name}</span>
                  <span className="font-semibold">{km(r.distance_m)} km</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-fjord-50">
                  <div className="h-full rounded-full bg-fjord-500" style={{ width: `${(Number(r.distance_m) / max) * 100}%` }} />
                </div>
                <p className="muted mt-0.5 text-xs">{r.workouts} økter · {duration(r.moving_time_s)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <details className="card">
        <summary className="h2 cursor-pointer">+ Registrer økt manuelt</summary>
        <form action={addManualWorkout} className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Type</label>
              <select name="sport_type" className="input" defaultValue="Run">{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label">Dato</label><input type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Distanse (km)</label><input name="distance_km" inputMode="decimal" className="input" placeholder="0" /></div>
            <div><label className="label">Tid (minutter)</label><input name="minutes" type="number" min="0" className="input" /></div>
          </div>
          <input name="name" placeholder="Beskrivelse (valgfritt)" className="input" />
          <button className="btn">Lagre økt</button>
        </form>
      </details>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="h2">Siste økter</h2>
          <PoweredByStrava />
        </div>
        <p className="muted mt-1">Strava-økter vises bare for de som har valgt å dele dem med gjengen.</p>
        <ul className="mt-2 flex flex-col divide-y divide-slate-100">
          {(feed ?? []).map((w) => (
            <li key={w.id} className="flex items-center gap-3 py-2.5">
              <div className="flex-1">
                <p className="text-sm"><b>{w.profiles.display_name.split(" ")[0]}</b> · {sportLabel(w.sport_type)}{w.name ? `: ${w.name}` : ""}</p>
                <p className="muted">
                  {fmtDate(w.started_at, { weekday: "short", day: "numeric", month: "short" })}
                  {Number(w.distance_m) > 0 && ` · ${km(w.distance_m)} km`}
                  {w.moving_time_s > 0 && ` · ${duration(w.moving_time_s)}`}
                </p>
                {w.strava_id && <ViewOnStrava id={w.strava_id} />}
              </div>
              {w.user_id === user.id && (
                <form action={deleteWorkout.bind(null, w.id)}><button className="muted hover:text-red-600" aria-label="Slett">✕</button></form>
              )}
            </li>
          ))}
          {!(feed ?? []).length && <li className="muted py-2">Ingen økter ennå. Ut på tur! 🏃‍♀️</li>}
        </ul>
      </section>
    </>
  );
}
