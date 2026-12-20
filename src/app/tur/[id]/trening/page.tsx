import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import { createAdminClient } from "@/lib/supabase/server";
import { duration, fmtDate, km, SPORT_LABELS, sportLabel } from "@/lib/util";
import { PoweredByStrava, ViewOnStrava } from "@/components/strava";
import { Avatar, Empty, SPORT_EMOJI } from "@/components/ui";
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
        <Link href="/profil" className="card card-link flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#FC5200]/10 text-xl">🔗</span>
          <span className="flex-1 text-sm"><b>Koble til Strava</b><br /><span className="text-slate-500">så kommer øktene dine inn automatisk</span></span>
          <span className="text-xl text-slate-300" aria-hidden>›</span>
        </Link>
      )}

      {goal && (
        <section className="card">
          <div className="flex items-end justify-between">
            <div>
              <p className="eyebrow text-fjord-500">Ukesmålet ditt</p>
              <p className="mt-1 font-display text-3xl font-bold">{km(myWeekKm * 1000)} <span className="text-lg font-semibold text-slate-400">/ {goal} km</span></p>
            </div>
            <span className="text-3xl">{myWeekKm >= goal ? "🏆" : "🎯"}</span>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-fjord-50">
            <div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${Math.min(100, (myWeekKm / goal) * 100)}%` }} />
          </div>
        </section>
      )}

      <section className="card">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="h2">Toppliste</h2>
            <p className="muted">{period === "uke" ? `Fra mandag ${fmtDate(weekStart, { day: "numeric", month: "short" })}` : `Fra ${fmtDate(trip.training_starts_on, { day: "numeric", month: "short" })}`}</p>
          </div>
          <div className="flex rounded-full bg-fjord-50 p-1 text-sm font-semibold">
            <Link href="?periode=totalt" className={`rounded-full px-3 py-1.5 transition ${period === "totalt" ? "bg-white text-fjord-700 shadow-sm" : "text-slate-500"}`}>Totalt</Link>
            <Link href="?periode=uke" className={`rounded-full px-3 py-1.5 transition ${period === "uke" ? "bg-white text-fjord-700 shadow-sm" : "text-slate-500"}`}>Uka</Link>
          </div>
        </div>
        <ol className="flex flex-col gap-1">
          {(board ?? []).map((r, i) => {
            const medal = i < 3 && Number(r.distance_m) > 0 ? ["🥇", "🥈", "🥉"][i] : null;
            const me = r.user_id === user.id;
            return (
              <li key={r.user_id} className={`flex items-center gap-3 rounded-2xl px-2 py-2 ${me ? "bg-fjord-50" : ""}`}>
                <span className="w-6 text-center text-sm font-bold text-slate-400">{medal ?? i + 1}</span>
                <Avatar name={r.display_name} url={r.avatar_url} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`truncate ${me ? "font-bold" : "font-medium"}`}>{r.display_name}</span>
                    <span className="font-display font-bold tabular-nums">{km(r.distance_m)} <span className="text-xs font-medium text-slate-400">km</span></span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fjord-100/70">
                    <div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${(Number(r.distance_m) / max) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{r.workouts} økter · {duration(r.moving_time_s)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <details className="card group">
        <summary className="flex cursor-pointer items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-fjord-50 text-xl text-fjord-600 transition group-open:rotate-45">+</span>
          <span className="h2 flex-1">Registrer økt manuelt</span>
        </summary>
        <form action={addManualWorkout} className="mt-4 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Type</label>
              <select name="sport_type" className="input" defaultValue="Run">{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label">Dato</label><input type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Distanse (km)</label><input name="distance_km" inputMode="decimal" className="input" placeholder="0" /></div>
            <div><label className="label">Tid (min)</label><input name="minutes" type="number" min="0" className="input" placeholder="0" /></div>
          </div>
          <input name="name" placeholder="Beskrivelse (valgfritt)" className="input" />
          <button className="btn">Lagre økt</button>
        </form>
      </details>

      <section className="card">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="h2">Siste økter</h2>
          <PoweredByStrava />
        </div>
        <p className="muted mb-2 text-xs">Strava-økter vises bare for de som har valgt å dele dem med gjengen.</p>
        <ul className="flex flex-col">
          {(feed ?? []).map((w) => (
            <li key={w.id} className="flex items-start gap-3 border-t border-fjord-50 py-3 first:border-0">
              <div className="relative">
                <Avatar name={w.profiles.display_name} size={40} />
                <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-white text-xs shadow-sm">{SPORT_EMOJI[w.sport_type] ?? "💪"}</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm"><b>{w.profiles.display_name.split(" ")[0]}</b> <span className="text-slate-500">· {w.name || sportLabel(w.sport_type)}</span></p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {Number(w.distance_m) > 0 && <span className="chip bg-fjord-50 text-fjord-700">{km(w.distance_m)} km</span>}
                  {w.moving_time_s > 0 && <span className="chip bg-fjord-50 text-fjord-700">{duration(w.moving_time_s)}</span>}
                  <span className="text-xs text-slate-400">{fmtDate(w.started_at, { weekday: "short", day: "numeric", month: "short" })}</span>
                </div>
                {w.strava_id && <div className="mt-1"><ViewOnStrava id={w.strava_id} /></div>}
              </div>
              {w.user_id === user.id && (
                <form action={deleteWorkout.bind(null, w.id)}><button className="btn-icon" aria-label="Slett">✕</button></form>
              )}
            </li>
          ))}
          {!(feed ?? []).length && <li><Empty icon="🏃‍♀️">Ingen økter ennå. Ut på tur!</Empty></li>}
        </ul>
      </section>
    </>
  );
}
