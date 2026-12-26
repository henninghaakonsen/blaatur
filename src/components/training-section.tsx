import Link from "next/link";
import { addManualWorkout, deleteWorkout } from "@/app/tur/[id]/actions";
import { LinkContent, SubmitButton } from "@/components/pending";
import { PoweredByStrava, ViewOnStrava } from "@/components/strava";
import { Avatar, Empty, SPORT_EMOJI } from "@/components/ui";
import { osloToday } from "@/lib/payments";
import { boardTotal, boardValue, sortBoard, type BoardMetric } from "@/lib/sidequests";
import { createAdminClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/trip";
import { duration, fmtDate, km, osloToUtc, SPORT_LABELS, sportLabel } from "@/lib/util";
import { mondayOf } from "@/lib/weekly-progress";

type Row = { user_id: string; display_name: string; avatar_url: string | null; distance_m: number; moving_time_s: number; workouts: number };
type Workout = { id: string; user_id: string; source: string; strava_id: number | null; sport_type: string; name: string; distance_m: number; moving_time_s: number; started_at: string; profiles: { display_name: string } };
export type TrainingView = { period: "uke" | "totalt"; metric: BoardMetric };

export const trainingView = (params: Record<string, string | string[] | undefined>): TrainingView =>
  ({ period: params.periode === "uke" ? "uke" : "totalt", metric: params.vis === "minutter" ? "minutter" : "km" });

/** Km-liste, registrering og siste økter for en periode. Brukes både for en gruppe og for hele turen. */
export async function TrainingSection({ tripId, from, to, view, tab }: {
  tripId: string; from: string; to: string; view: TrainingView;
  /** Fanen siden står på, så lenkene her ikke bytter den. */
  tab?: string;
}) {
  const { period, metric } = view;
  const { supabase, user } = await requireUser();
  const weekStart = mondayOf(osloToday());
  const boardFrom = period === "uke" && weekStart > from ? weekStart : from;
  const { data: members } = await supabase.from("trip_members").select("user_id").eq("trip_id", tripId).returns<{ user_id: string }[]>();
  const memberIds = (members ?? []).map((m) => m.user_id);
  const [{ data: board }, { data: feed }, { data: strava }] = await Promise.all([
    supabase.rpc("trip_distance", { p_trip: tripId, p_from: boardFrom, p_to: to }) as unknown as Promise<{ data: Row[] | null }>,
    supabase.from("workouts").select("id, user_id, source, strava_id, sport_type, name, distance_m, moving_time_s, started_at, profiles(display_name)")
      .in("user_id", memberIds).gte("started_at", osloToUtc(`${from}T00:00`).toISOString()).lte("started_at", osloToUtc(`${to}T23:59:59`).toISOString())
      .order("started_at", { ascending: false }).limit(15).returns<Workout[]>(),
    createAdminClient().from("strava_accounts").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const rows = sortBoard(board ?? [], metric);
  const value = (r: Row) => boardValue(r, metric);
  const max = Math.max(1, ...rows.map(value));
  const total = boardTotal(rows, metric);
  const href = (p: string, m: BoardMetric) => `?${new URLSearchParams({ ...(tab ? { fane: tab } : {}), periode: p, ...(m === "minutter" ? { vis: m } : {}) })}`;
  const seg = (on: boolean) => `rounded-full px-3 py-1.5 transition ${on ? "bg-white text-fjord-700 shadow-sm" : "text-slate-600"}`;

  return (
    <>
      {!strava && (
        <Link href="/profil" className="card card-link flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#FC5200]/10 text-xl">🔗</span>
          <span className="flex-1 text-sm"><b>Koble til Strava</b><br /><span className="text-slate-600">så kommer øktene dine inn automatisk</span></span>
          <span className="text-xl text-slate-300" aria-hidden>›</span>
        </Link>
      )}

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h2">{metric === "km" ? "Kilometer" : "Aktive minutter"}</h2>
            <p className="muted">{`Fra ${fmtDate(boardFrom, { day: "numeric", month: "short" })}`}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            <div className="flex rounded-full bg-fjord-50 p-1">
              <Link replace href={href(period, "km")} className={seg(metric === "km")}><LinkContent>Km</LinkContent></Link>
              <Link replace href={href(period, "minutter")} className={seg(metric === "minutter")}><LinkContent>Minutter</LinkContent></Link>
            </div>
            <div className="flex rounded-full bg-fjord-50 p-1">
              <Link replace href={href("totalt", metric)} className={seg(period === "totalt")}><LinkContent>Totalt</LinkContent></Link>
              <Link replace href={href("uke", metric)} className={seg(period === "uke")}><LinkContent>Uka</LinkContent></Link>
            </div>
          </div>
        </div>
        <p className="mb-3 rounded-2xl bg-fjord-50 px-3 py-2 text-sm">Gjengen til sammen: <b>{metric === "km" ? `${km(total)} km` : duration(total)}</b></p>
        <ol className="flex flex-col gap-1">
          {rows.map((r, i) => {
            const medal = i < 3 && value(r) > 0 ? ["🥇", "🥈", "🥉"][i] : null;
            const me = r.user_id === user.id;
            return (
              <li key={r.user_id} className={`flex items-center gap-3 rounded-2xl px-2 py-2 ${me ? "bg-fjord-50" : ""}`}>
                <span className="w-6 text-center text-sm font-bold text-slate-600">{medal ?? i + 1}</span>
                <Avatar name={r.display_name} url={r.avatar_url} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`truncate ${me ? "font-bold" : "font-medium"}`}>{r.display_name}</span>
                    <span className="font-display font-bold tabular-nums">{metric === "km" ? <>{km(r.distance_m)} <span className="text-xs font-medium text-slate-600">km</span></> : duration(r.moving_time_s)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fjord-100/70">
                    <div className="h-full rounded-full bg-fjord-600" style={{ width: `${(value(r) / max) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{r.workouts} økter · {metric === "km" ? duration(r.moving_time_s) : `${km(r.distance_m)} km`}</p>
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
          <SubmitButton className="btn">Lagre økt</SubmitButton>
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
                <p className="truncate text-sm"><b>{w.profiles.display_name.split(" ")[0]}</b> <span className="text-slate-600">· {w.name || sportLabel(w.sport_type)}</span></p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {Number(w.distance_m) > 0 && <span className="chip bg-fjord-50 text-fjord-700">{km(w.distance_m)} km</span>}
                  {w.moving_time_s > 0 && <span className="chip bg-fjord-50 text-fjord-700">{duration(w.moving_time_s)}</span>}
                  <span className="text-xs text-slate-600">{fmtDate(w.started_at, { weekday: "short", day: "numeric", month: "short" })}</span>
                </div>
                {w.strava_id && <div className="mt-1"><ViewOnStrava id={w.strava_id} /></div>}
              </div>
              {w.user_id === user.id && (
                <form action={deleteWorkout.bind(null, w.id)}><SubmitButton icon className="btn-icon" aria-label="Slett" pendingLabel="Sletter …">✕</SubmitButton></form>
              )}
            </li>
          ))}
          {!(feed ?? []).length && <li><Empty icon="🏃‍♀️">Ingen økter ennå. Ut på tur!</Empty></li>}
        </ul>
      </section>
    </>
  );
}
