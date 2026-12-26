import { Suspense } from "react";
import Link from "next/link";
import { getTripContext, requireUser } from "@/lib/trip";
import { SubmitButton } from "@/components/pending";
import { summarizeTasks } from "@/lib/weekly-progress";
import { usesWorkouts, type Completion, type Sidequest, type Task } from "@/lib/sidequests";
import { Chevron, Empty, PageTitle, ProgressRing } from "@/components/ui";
import { createSidequest } from "../actions";

export default function SidequestsPage(props: PageProps<"/tur/[id]/sidequests">) {
  return <Suspense fallback={<div className="skeleton h-40" />}><List params={props.params} /></Suspense>;
}

type SidequestWithTasks = Sidequest & { sidequest_tasks: Pick<Task, "id" | "points" | "rule" | "criteria">[] };

async function List({ params }: { params: PageProps<"/tur/[id]/sidequests">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const [{ trip, isOrganizer }, { data: sqs }, { data: mine }] = await Promise.all([
    getTripContext(id),
    supabase.from("sidequests").select("*, sidequest_tasks(id, points, rule, criteria)").eq("trip_id", id).order("sort").order("created_at").returns<SidequestWithTasks[]>(),
    supabase.from("task_completions").select("task_id, periods").eq("user_id", user.id).returns<Pick<Completion, "task_id" | "periods">[]>(),
  ]);

  return (
    <>
      <PageTitle title="Sidequests" sub="Utfordringer fram mot turen, med oppgaver som gir poeng. Noen krysser du av selv, andre løses av treningsøkter." />
      {!(sqs ?? []).length && <div className="card"><Empty icon="🚩">{isOrganizer ? "Ingen sidequests ennå. Lag den første under." : "Arrangørene har ikke laget noen sidequests ennå."}</Empty></div>}
      {(sqs ?? []).map((sq) => {
        const ts = sq.sidequest_tasks;
        const summary = summarizeTasks(ts, mine ?? []);
        return (
          <Link key={sq.id} href={`/tur/${id}/sidequests/${sq.id}`} className="card card-link">
            <div className="flex items-center gap-4">
              <ProgressRing value={summary.done} max={summary.total}>{sq.emoji}</ProgressRing>
              <div className="flex-1">
                <p className="font-display text-xl font-bold">{sq.title}</p>
                {sq.description && <p className="muted">{sq.description}</p>}
              </div>
              <Chevron className="text-slate-600" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip bg-fjord-50 text-fjord-700">{summary.text}, {summary.points} poeng</span>
              {usesWorkouts(ts) && <span className="chip bg-[#FC5200]/10 text-[#c23d00]">⚡ Økter teller</span>}
              {!sq.published && <span className="chip bg-slate-100 text-slate-600">Skjult for deltakere</span>}
            </div>
          </Link>
        );
      })}
      {isOrganizer && (
        <details className="card group">
          <summary className="flex cursor-pointer items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sun-300/60 text-xl transition group-open:rotate-45">+</span>
            <span className="h2">Ny sidequest</span>
          </summary>
          <form action={createSidequest.bind(null, id)} className="mt-4 grid gap-3">
            <div className="grid grid-cols-[4.5rem_1fr] gap-3">
              <div><label className="label">Ikon</label><input name="emoji" defaultValue="⭐" className="input text-center" /></div>
              <div><label className="label">Tittel</label><input name="title" required placeholder="F.eks. Kom i form eller Turferdigheter" className="input" /></div>
            </div>
            <div><label className="label">Beskrivelse</label><input name="description" className="input" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Fra</label><input type="date" name="starts_on" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></div>
              <div><label className="label">Til (tom = før turen)</label><input type="date" name="ends_on" max={trip.ends_on} className="input" /></div>
            </div>
            <p className="text-xs text-slate-600">Oppgavene legger du til etterpå. Velger du at en oppgave løses fra treningsøkter, får sidequesten også km-liste og økter.</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked /> Synlig for deltakerne</label>
            <SubmitButton className="btn" pendingLabel="Oppretter …">Opprett</SubmitButton>
          </form>
        </details>
      )}
    </>
  );
}
