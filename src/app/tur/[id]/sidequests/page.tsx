import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import { loadTripTasks, type Group, type TripTasks } from "@/lib/trip-tasks";
import { osloToday } from "@/lib/payments";
import { repeatsWeekly } from "@/lib/task-rules";
import { standing, trainingPeriod } from "@/lib/sidequests";
import { summarizeTasks } from "@/lib/weekly-progress";
import { fmtDate } from "@/lib/util";
import { LinkContent } from "@/components/pending";
import { PointsList, type PointsRow } from "@/components/points-list";
import { EditLink, taskEditHref, TaskList, type TaskListContext } from "@/components/task-list";
import { TaskPhotoSection } from "@/components/task-photo-section";
import { TrainingSection, trainingView, type TrainingView } from "@/components/training-section";
import { WeeklyRow, WeeklyTasks } from "@/components/weekly-tasks";
import { Chevron, Empty, PageTitle, SectionTitle, segment, SEGMENTS } from "@/components/ui";

type P = PageProps<"/tur/[id]/sidequests">;

export default function TasksPage(props: P) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Tasks params={props.params} searchParams={props.searchParams} /></Suspense>;
}

async function Tasks({ params, searchParams }: P) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const showPoints = query.fane === "poeng";
  const { trip, isOrganizer, supabase, user } = await getTripContext(id);
  const today = osloToday();
  const data = await loadTripTasks(supabase, { tripId: id, tripStartsOn: trip.starts_on, userId: user.id, today });
  const visible = data.items.filter((t) => t.window.published);
  const summary = summarizeTasks(visible, data.completions.filter((c) => c.user_id === user.id));
  const base = `/tur/${id}/sidequests`;
  return (
    <>
      <PageTitle title="Oppgaver" sub={visible.length ? `${summary.text} · ${summary.points} poeng` : "Ting å gjøre fram mot turen, alene eller sammen"} />
      <nav aria-label="Visning" className={SEGMENTS}>
        <Link replace href={base} aria-current={showPoints ? undefined : "page"} className={segment(!showPoints)}><LinkContent>Å gjøre</LinkContent></Link>
        <Link replace href={`${base}?fane=poeng`} aria-current={showPoints ? "page" : undefined} className={segment(showPoints)}><LinkContent>Poeng</LinkContent></Link>
      </nav>
      {showPoints
        ? <Points tripId={id} data={data} view={trainingView(query)} />
        : <Todo data={data} context={{ tripId: id, userId: user.id, isOrganizer, today, completions: data.completions, photos: data.photos }} />}
    </>
  );
}

function Todo({ data: { single, groups, completions, photos, workouts }, context }: { data: TripTasks; context: TaskListContext }) {
  const { tripId, userId, isOrganizer, today } = context;
  const weekly = single.filter((t) => repeatsWeekly(t.criteria));
  const once = single.filter((t) => !repeatsWeekly(t.criteria));
  return (
    <>
      {isOrganizer && (
        <div className="flex gap-3">
          <Link href={`/tur/${tripId}/sidequests/oppgave/ny`} className="btn-ghost flex-1">+ Ny oppgave</Link>
          <Link href={`/tur/${tripId}/sidequests/gruppe/ny`} className="btn-ghost flex-1">+ Ny gruppe</Link>
        </div>
      )}
      {!single.length && !groups.length && (
        <Empty icon="🚩">{isOrganizer ? "Ingen oppgaver ennå. Lag den første over." : "Arrangørene har ikke laget noen oppgaver ennå."}</Empty>
      )}
      {weekly.length > 0 && (
        <WeeklyTasks tasks={weekly} completions={completions} workouts={workouts} userId={userId} today={today}
          extra={(t) => <TaskPhotoSection task={t} photos={photos.filter((p) => p.task_id === t.id)} userId={userId} isOrganizer={isOrganizer} done={completions.some((c) => c.task_id === t.id && c.user_id === userId)} />}
          action={(t) => isOrganizer && <EditLink href={taskEditHref(tripId, t.id)} label={t.title} />} />
      )}
      {once.length > 0 && (
        <section className={groups.length ? "" : "card"}>
          {(groups.length > 0 || weekly.length > 0) && <SectionTitle title={groups.length ? "Enkeltoppgaver" : "Én gang"} />}
          <TaskList tasks={once} context={context} />
        </section>
      )}
      {groups.map((g) => <GroupPanel key={g.id} group={g} workouts={workouts} context={context} />)}
    </>
  );
}

function GroupPanel({ group: g, workouts, context }: { group: Group; workouts: TripTasks["workouts"]; context: TaskListContext }) {
  const { tripId, userId, isOrganizer, today, completions } = context;
  const weekly = g.tasks.filter((t) => repeatsWeekly(t.criteria));
  const once = g.tasks.filter((t) => !repeatsWeekly(t.criteria));
  const { points, rank } = standing(g.tasks, completions, userId);
  const [when, date] = today < g.starts_on ? ["Starter", g.starts_on] : g.ends_on ? [today > g.ends_on ? "Varte til" : "Til", g.ends_on] : [null, null];
  const status = [when && `${when} ${fmtDate(date, { day: "numeric", month: "short" })}`, `${points} poeng`, rank && `du er nr. ${rank}`].filter(Boolean).join(" · ");
  return (
    <section aria-label={g.title} className="panel">
      <Link href={`/tur/${tripId}/sidequests/${g.id}`} className="card-link flex items-center gap-3 border-b border-fjord-100 bg-fjord-50 px-4 py-3">
        <span aria-hidden className="text-2xl">{g.emoji}</span>
        <span className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold leading-tight">{g.title}</h2>
          <span className="block text-xs text-slate-600">{status}</span>
          {isOrganizer && !g.published && <span className="chip mt-1.5 bg-slate-200 text-slate-700">Skjult for deltakerne</span>}
        </span>
        <Chevron className="text-slate-600" />
      </Link>
      <div className="px-4">
        {weekly.length > 0 && (
          <ul className={`divide-y divide-fjord-100 ${once.length ? "border-b border-fjord-100" : ""}`}>
            {weekly.map((t) => (
              <WeeklyRow key={t.id} task={t} workouts={workouts} today={today} weeks={completions.find((c) => c.task_id === t.id && c.user_id === userId)?.periods ?? 0}
                action={isOrganizer && <EditLink href={taskEditHref(tripId, t.id)} label={t.title} />} />
            ))}
          </ul>
        )}
        {once.length > 0 && <TaskList tasks={once} context={context} compact />}
        {!g.tasks.length && <p className="muted py-3.5">Ingen oppgaver i gruppen ennå.</p>}
      </div>
    </section>
  );
}

async function Points({ tripId, data, view }: { tripId: string; data: TripTasks; view: TrainingView }) {
  const { supabase, user } = await getTripContext(tripId);
  const { data: rows } = await (supabase.rpc("trip_points", { p_trip: tripId }) as unknown as Promise<{ data: PointsRow[] | null }>);
  const training = trainingPeriod(data.items);
  return (
    <>
      <PointsList rows={rows ?? []} userId={user.id} sub={data.groups.length ? "Alle oppgavene til sammen, også de i grupper" : undefined} />
      {training && (
        <Suspense fallback={<div className="skeleton h-40" />}>
          <TrainingSection tripId={tripId} from={training.from} to={training.to} view={view} tab="poeng" />
        </Suspense>
      )}
    </>
  );
}
