import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripContext } from "@/lib/trip";
import { loadTripTasks } from "@/lib/trip-tasks";
import { fmtDate } from "@/lib/util";
import { repeatsWeekly } from "@/lib/task-rules";
import { summarizeTasks } from "@/lib/weekly-progress";
import { osloToday } from "@/lib/payments";
import { sidequestEnd, usesWorkouts } from "@/lib/sidequests";
import { PointsList, type PointsRow } from "@/components/points-list";
import { EditLink, taskEditHref, TaskList } from "@/components/task-list";
import { TaskPhotoSection } from "@/components/task-photo-section";
import { TrainingSection, trainingView, type TrainingView } from "@/components/training-section";
import { WeeklyTasks } from "@/components/weekly-tasks";
import { Empty, ProgressRing, SectionTitle } from "@/components/ui";

type P = PageProps<"/tur/[id]/sidequests/[sid]">;

export default function GroupPage(props: P) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Page params={props.params} searchParams={props.searchParams} /></Suspense>;
}

async function Page({ params, searchParams }: P) {
  const [{ id, sid }, view] = await Promise.all([params, searchParams.then(trainingView)]);
  const { trip, isOrganizer, supabase, user } = await getTripContext(id);
  const today = osloToday();
  const [{ groups, completions, photos, workouts }, { data: points }] = await Promise.all([
    loadTripTasks(supabase, { tripId: id, tripStartsOn: trip.starts_on, userId: user.id, today }),
    supabase.rpc("sidequest_points", { p_sidequest: sid }) as unknown as Promise<{ data: PointsRow[] | null }>,
  ]);
  const group = groups.find((g) => g.id === sid);
  if (!group) notFound();
  const until = sidequestEnd(group, trip.starts_on);
  const summary = summarizeTasks(group.tasks, completions.filter((c) => c.user_id === user.id));
  const weekly = group.tasks.filter((t) => repeatsWeekly(t.criteria));
  const once = group.tasks.filter((t) => !repeatsWeekly(t.criteria));
  const context = { tripId: id, userId: user.id, isOrganizer, today, completions, photos };

  return (
    <>
      <section className="card">
        <div className="flex items-center gap-4">
          <ProgressRing value={summary.done} max={summary.total}>{group.emoji}</ProgressRing>
          <div className="min-w-0 flex-1">
            <h1 className="h1 break-words">{group.title}</h1>
            {group.description && <p className="muted">{group.description}</p>}
            <p className="muted">{summary.text}, {fmtDate(group.starts_on, { day: "numeric", month: "short" })} – {fmtDate(until, { day: "numeric", month: "short", year: "numeric" })}</p>
          </div>
        </div>
        {isOrganizer && (
          <>
            {!group.published && <p className="chip mt-3 bg-slate-100 text-slate-600">Skjult for deltakerne</p>}
            <div className="mt-3 flex gap-3">
              <Link href={`/tur/${id}/sidequests/oppgave/ny?gruppe=${sid}`} className="btn-ghost flex-1">+ Ny oppgave</Link>
              <Link href={`/tur/${id}/sidequests/gruppe/${sid}`} className="btn-ghost flex-1">Endre gruppen</Link>
            </div>
          </>
        )}
      </section>

      <PointsList rows={points ?? []} userId={user.id} sub={`Bare oppgavene i ${group.title}`} />

      {weekly.length > 0 && (
        <WeeklyTasks tasks={weekly} completions={completions} workouts={workouts} userId={user.id} today={today}
          extra={(t) => <TaskPhotoSection task={t} photos={photos.filter((p) => p.task_id === t.id)} userId={user.id} isOrganizer={isOrganizer} done={completions.some((c) => c.task_id === t.id && c.user_id === user.id)} />}
          action={(t) => isOrganizer && <EditLink href={taskEditHref(id, t.id)} label={t.title} />} />
      )}
      {(once.length > 0 || !weekly.length) && (
        <section className="card">
          <SectionTitle title={weekly.length ? "Én gang" : "Oppgaver"} />
          {once.length ? <TaskList tasks={once} context={context} /> : <Empty icon="📝">Ingen oppgaver i gruppen ennå.</Empty>}
        </section>
      )}

      {usesWorkouts(group.tasks) && <Training tripId={id} from={group.starts_on} to={until} view={view} />}
    </>
  );
}

const Training = (props: { tripId: string; from: string; to: string; view: TrainingView }) => (
  <Suspense fallback={<div className="skeleton h-40" />}><TrainingSection {...props} /></Suspense>
);
