import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripContext, requireUser } from "@/lib/trip";
import { LinkContent, SubmitButton } from "@/components/pending";
import { createAdminClient } from "@/lib/supabase/server";
import { duration, fmtDate, km, SPORT_LABELS, sportLabel } from "@/lib/util";
import { describeCriteria, repeatsWeekly, type SimpleWorkout } from "@/lib/task-rules";
import { summarizeTasks, weeksHistoryStart } from "@/lib/weekly-progress";
import { osloToday } from "@/lib/payments";
import { boardTotal, boardValue, sidequestEnd, sortBoard, usesWorkouts, type BoardMetric, type Sidequest, type Task } from "@/lib/sidequests";
import { type TaskPhoto } from "@/lib/photo-rules";
import { TaskPhotoSection } from "@/components/task-photo-section";
import { WeeklyTasks } from "@/components/weekly-tasks";
import { ActionForm } from "@/components/action-form";
import { PoweredByStrava, ViewOnStrava } from "@/components/strava";
import { Avatar, Chevron, Empty, ProgressRing, SectionTitle, SPORT_EMOJI } from "@/components/ui";
import { addManualWorkout, addTask, deleteSidequest, deleteTask, deleteWorkout, setSidequestPublished, toggleTask, updateSidequestDates } from "../../actions";

type P = PageProps<"/tur/[id]/sidequests/[sid]">;

export default function SidequestPage(props: P) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Page params={props.params} searchParams={props.searchParams} /></Suspense>;
}

type Row = { user_id: string; display_name: string; avatar_url: string | null; distance_m: number; moving_time_s: number; workouts: number };
type PointsRow = { user_id: string; display_name: string; avatar_url: string | null; points: number; tasks_done: number };
type Workout = { id: string; user_id: string; source: string; strava_id: number | null; sport_type: string; name: string; distance_m: number; moving_time_s: number; started_at: string; profiles: { display_name: string } };
type Done = { task_id: string; user_id: string; source: string; periods: number; profiles: { display_name: string; avatar_url: string | null } };

function mondayThisWeek() {
  const oslo = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Oslo" }));
  oslo.setDate(oslo.getDate() - ((oslo.getDay() + 6) % 7));
  return oslo.toISOString().slice(0, 10);
}

async function Page({ params, searchParams }: { params: P["params"]; searchParams: P["searchParams"] }) {
  const { id, sid } = await params;
  const sp = await searchParams;
  const period = sp.periode === "uke" ? "uke" : "totalt";
  const metric: BoardMetric = sp.vis === "minutter" ? "minutter" : "km";
  const { supabase, user } = await requireUser();
  const today = osloToday();
  const [{ trip, isOrganizer }, { data: sq }, { data: tasks }, { data: memberIds }, { data: done }, { data: points }, { data: photos }, { data: myWorkouts }] = await Promise.all([
    getTripContext(id),
    supabase.from("sidequests").select("*").eq("id", sid).eq("trip_id", id).maybeSingle<Sidequest>(),
    supabase.from("sidequest_tasks").select("*").eq("sidequest_id", sid).order("sort").order("created_at").returns<Task[]>(),
    supabase.from("trip_members").select("user_id").eq("trip_id", id).returns<{ user_id: string }[]>(),
    supabase.from("task_completions").select("task_id, user_id, source, periods, profiles(display_name, avatar_url), sidequest_tasks!inner(sidequest_id)")
      .eq("sidequest_tasks.sidequest_id", sid).returns<Done[]>(),
    supabase.rpc("sidequest_points", { p_sidequest: sid }) as unknown as Promise<{ data: PointsRow[] | null }>,
    supabase.from("task_photos").select("id, task_id, user_id, created_at, profiles(display_name), sidequest_tasks!inner(sidequest_id)")
      .eq("sidequest_tasks.sidequest_id", sid).order("created_at").returns<TaskPhoto[]>(),
    // Egne økter i ukene som vises under «Hver uke». +02:00 er tidligst mulige midnatt i Norge, og weeklyProgress plasserer øktene i riktig uke.
    supabase.from("workouts").select("sport_type, distance_m, moving_time_s, started_at").eq("user_id", user.id)
      .gte("started_at", `${weeksHistoryStart(today)}T00:00:00+02:00`).returns<SimpleWorkout[]>(),
  ]);
  if (!sq) notFound();
  const until = sidequestEnd(sq, trip.starts_on);
  const photoSection = (t: Task) => (
    <TaskPhotoSection task={t} photos={(photos ?? []).filter((p) => p.task_id === t.id)} userId={user.id} isOrganizer={isOrganizer}
      done={(done ?? []).some((c) => c.task_id === t.id && c.user_id === user.id)} />
  );
  const summary = summarizeTasks(tasks ?? [], (done ?? []).filter((c) => c.user_id === user.id));
  const weekly = (tasks ?? []).filter((t) => repeatsWeekly(t.criteria));
  const once = (tasks ?? []).filter((t) => !repeatsWeekly(t.criteria));

  return (
    <>
      <Link href={`/tur/${id}/sidequests`} className="-mb-4 -ml-1 inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-fjord-700"><Chevron direction="left" /> Alle sidequests</Link>
      <section className="card">
        <div className="flex items-center gap-4">
          <ProgressRing value={summary.done} max={summary.total}>{sq.emoji}</ProgressRing>
          <div className="flex-1">
            <h1 className="h1">{sq.title}</h1>
            {sq.description && <p className="muted">{sq.description}</p>}
            <p className="muted">{summary.text}, {fmtDate(sq.starts_on, { day: "numeric", month: "short" })} – {fmtDate(until, { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
        </div>
        {isOrganizer && (
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={setSidequestPublished.bind(null, sid, !sq.published)}>
              <SubmitButton className={`chip ${sq.published ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{sq.published ? "👁️ Synlig for deltakerne" : "🔒 Skjult for deltakerne"}</SubmitButton>
            </form>
            <form action={deleteSidequest.bind(null, id, sid)}><SubmitButton className="chip bg-red-50 text-red-600" pendingLabel="Sletter …">Slett sidequest</SubmitButton></form>
          </div>
        )}
        {isOrganizer && (
          <details className="mt-3 rounded-2xl bg-fjord-50 p-4">
            <summary className="cursor-pointer font-semibold text-fjord-700">📅 Endre datoer</summary>
            <div className="mt-3">
              <ActionForm action={updateSidequestDates.bind(null, id, sid)} submitLabel="Lagre datoer">
                <div className="grid grid-cols-2 gap-3">
                  <label><span className="label">Fra</span><input type="date" name="starts_on" required defaultValue={sq.starts_on} className="input bg-white" /></label>
                  <label><span className="label">Til (valgfritt)</span><input type="date" name="ends_on" max={trip.ends_on} defaultValue={sq.ends_on ?? ""} className="input bg-white" /></label>
                </div>
                <p className="text-xs text-slate-600">Uten sluttdato varer den til dagen før turen. Økter i perioden teller, også de som allerede er registrert.</p>
              </ActionForm>
            </div>
          </details>
        )}
      </section>

      {weekly.length > 0 && (
        <WeeklyTasks tasks={weekly} completions={done ?? []} workouts={myWorkouts ?? []} userId={user.id} from={sq.starts_on} to={until} today={today} extra={photoSection}
          action={(t) => isOrganizer && <form action={deleteTask.bind(null, t.id)}><SubmitButton icon className="btn-icon -mr-2 -mt-2" aria-label={`Slett ${t.title}`} pendingLabel="Sletter …">✕</SubmitButton></form>} />
      )}

      {(once.length > 0 || !weekly.length || isOrganizer) && <section className="card">
        <SectionTitle title={weekly.length ? "Én gang" : "Oppgaver"} sub={once.some((t) => t.rule === "workout") ? "⚡-oppgaver løses automatisk av treningsøkter, fra Strava eller registrert her" : undefined} />
        <ul className="flex flex-col divide-y divide-fjord-100">
          {once.map((t) => {
            const mine = (done ?? []).find((c) => c.task_id === t.id && c.user_id === user.id);
            const others = (done ?? []).filter((c) => c.task_id === t.id && c.user_id !== user.id);
            const needsPhoto = t.photo_required && !mine && !(photos ?? []).some((p) => p.task_id === t.id && p.user_id === user.id);
            const box = `mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${mine ? "bg-fjord-600 text-white" : "bg-white ring-2 ring-inset ring-slate-400"}`;
            return (
              <li key={t.id} className="flex items-start gap-3 py-3.5">
                {t.rule === "manual" && needsPhoto ? (
                  <span className={box} aria-hidden>📷</span>
                ) : t.rule === "manual" ? (
                  <form action={toggleTask.bind(null, t.id, !!mine)}><SubmitButton icon className={box} aria-label={mine ? "Angre" : "Kryss av"}>{mine ? "✓" : ""}</SubmitButton></form>
                ) : (
                  <span className={box}>{mine ? "✓" : "⚡"}</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${mine ? "text-slate-600" : ""}`}>{t.title}</p>
                  {t.description && <p className="text-sm text-slate-700">{t.description}</p>}
                  <p className="text-xs text-slate-600">{t.rule === "workout" ? `⚡ Løses automatisk: ${describeCriteria(t.criteria)}` : t.photo_required ? "📷 Bilde påkrevd" : "Kryss av selv når du har gjort det"}</p>
                  {photoSection(t)}
                  {others.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1">
                      <div className="flex -space-x-2">{others.slice(0, 5).map((c) => <Avatar key={c.user_id} name={c.profiles.display_name} url={c.profiles.avatar_url} size={22} />)}</div>
                      <span className="text-xs text-slate-600">{others.length === 1 ? `${others[0].profiles.display_name.split(" ")[0]} har klart den` : `${others.length} andre har klart den`}</span>
                    </div>
                  )}
                </div>
                <span className="pt-1 text-sm font-semibold text-slate-600">{t.points} p</span>
                {isOrganizer && <form action={deleteTask.bind(null, t.id)}><SubmitButton icon className="btn-icon" aria-label="Slett" pendingLabel="Sletter …">✕</SubmitButton></form>}
              </li>
            );
          })}
          {!once.length && <Empty icon="📝">{weekly.length ? "Ingen engangsoppgaver ennå." : "Ingen oppgaver ennå."}</Empty>}
        </ul>
        {isOrganizer && (
          <details className="mt-3 rounded-2xl bg-fjord-50 p-4">
            <summary className="cursor-pointer font-semibold text-fjord-700">+ Ny oppgave</summary>
            <form action={addTask.bind(null, sid)} className="mt-3 grid gap-3">
              <div className="grid grid-cols-[1fr_5rem] gap-3">
                <div><label className="label">Oppgave</label><input name="title" required className="input bg-white" placeholder="F.eks. Løp en halvmaraton" /></div>
                <div><label className="label">Poeng</label><input name="points" type="number" min="0" defaultValue={1} className="input bg-white" /></div>
              </div>
              <div><label className="label">Beskrivelse (valgfritt)</label><input name="description" className="input bg-white" /></div>
              <fieldset className="grid gap-2 text-sm">
                <legend className="label">Hvordan klares oppgaven?</legend>
                <label className="flex items-center gap-2"><input type="radio" name="rule" value="manual" defaultChecked /> Hver deltaker krysser av selv</label>
                <label className="flex items-center gap-2"><input type="radio" name="rule" value="workout" /> ⚡ Automatisk av treningsøkter</label>
              </fieldset>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="photo_required" className="mt-1" /> <span>📷 Krev bilde for å få oppgaven godkjent <span className="block text-xs text-slate-600">Alle kan legge til bilder uansett. For ukemål holder det med ett bilde.</span></span></label>
              {/* Kravene til økter vises bare når oppgaven løses av treningsøkter. */}
              <div className="hidden gap-3 [form:has(input[value=workout]:checked)_&]:grid">
              <p className="text-xs text-slate-600">Økter fra Strava og økter registrert i appen teller. Tomme felt betyr ingen krav.</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Aktivitet</label><select name="sport" className="input bg-white"><option value="">Alle</option>{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                <div><label className="label">Periode</label><select name="window" className="input bg-white"><option value="total">Hele perioden</option><option value="week">Innenfor én uke</option></select></div>
                <div><label className="label">Min. km per økt</label><input name="min_km" inputMode="decimal" className="input bg-white" /></div>
                <div><label className="label">Min. minutter per økt</label><input name="min_minutes" inputMode="numeric" className="input bg-white" /></div>
                <div><label className="label">Antall økter</label><input name="count" inputMode="numeric" placeholder="1" className="input bg-white" /></div>
                <div><label className="label">Km til sammen</label><input name="sum_km" inputMode="decimal" className="input bg-white" /></div>
                <div><label className="label">Minutter til sammen</label><input name="sum_minutes" inputMode="numeric" className="input bg-white" /></div>
              </div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="repeat" className="mt-1" /> <span>Poeng for hver uke målet nås <span className="block text-xs text-slate-600">Gjelder når perioden er «Innenfor én uke». Ukene går fra mandag til søndag.</span></span></label>
              </div>
              <SubmitButton className="btn" pendingLabel="Legger til …">Legg til oppgave</SubmitButton>
            </form>
          </details>
        )}
      </section>}

      <section className="card">
        <SectionTitle title="Poengliste" />
        <ol className="flex flex-col gap-1">
          {(points ?? []).map((r, i) => (
            <li key={r.user_id} className={`flex items-center gap-3 rounded-2xl px-2 py-2 ${r.user_id === user.id ? "bg-fjord-50" : ""}`}>
              <span className="w-6 text-center text-sm font-bold text-slate-600">{i < 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
              <Avatar name={r.display_name} url={r.avatar_url} size={34} />
              <span className={`flex-1 ${r.user_id === user.id ? "font-bold" : "font-medium"}`}>{r.display_name}</span>
              <span className="text-xs text-slate-600">{r.tasks_done} oppg.</span>
              <span className="w-14 text-right font-display font-bold">{r.points} p</span>
            </li>
          ))}
        </ol>
      </section>

      {usesWorkouts(tasks ?? []) && (
        <Suspense fallback={<div className="skeleton h-40" />}>
          <Distance sq={sq} memberIds={(memberIds ?? []).map((m) => m.user_id)} period={period} metric={metric} until={until} />
        </Suspense>
      )}
    </>
  );
}

async function Distance({ sq, memberIds, period, metric, until }: { sq: Sidequest; memberIds: string[]; period: "uke" | "totalt"; metric: BoardMetric; until: string }) {
  const { supabase, user } = await requireUser();
  const weekStart = mondayThisWeek();
  const [{ data: board }, { data: feed }, { data: strava }] = await Promise.all([
    supabase.rpc("sidequest_distance", { p_sidequest: sq.id, ...(period === "uke" ? { p_from: `${weekStart}T00:00:00+01:00` } : {}) }) as unknown as Promise<{ data: Row[] | null }>,
    supabase.from("workouts").select("id, user_id, source, strava_id, sport_type, name, distance_m, moving_time_s, started_at, profiles(display_name)")
      .in("user_id", memberIds).gte("started_at", sq.starts_on).lte("started_at", `${until}T23:59:59`)
      .order("started_at", { ascending: false }).limit(15).returns<Workout[]>(),
    createAdminClient().from("strava_accounts").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const rows = sortBoard(board ?? [], metric);
  const value = (r: Row) => boardValue(r, metric);
  const max = Math.max(1, ...rows.map(value));
  const total = boardTotal(rows, metric);
  const href = (p: string, m: BoardMetric) => `?periode=${p}${m === "minutter" ? "&vis=minutter" : ""}`;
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
            <p className="muted">{period === "uke" ? `Fra mandag ${fmtDate(weekStart, { day: "numeric", month: "short" })}` : `Fra ${fmtDate(sq.starts_on, { day: "numeric", month: "short" })}`}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            <div className="flex rounded-full bg-fjord-50 p-1">
              <Link href={href(period, "km")} className={seg(metric === "km")}><LinkContent>Km</LinkContent></Link>
              <Link href={href(period, "minutter")} className={seg(metric === "minutter")}><LinkContent>Minutter</LinkContent></Link>
            </div>
            <div className="flex rounded-full bg-fjord-50 p-1">
              <Link href={href("totalt", metric)} className={seg(period === "totalt")}><LinkContent>Totalt</LinkContent></Link>
              <Link href={href("uke", metric)} className={seg(period === "uke")}><LinkContent>Uka</LinkContent></Link>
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
