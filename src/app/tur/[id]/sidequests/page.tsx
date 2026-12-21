import { Suspense } from "react";
import Link from "next/link";
import { getTripContext } from "@/lib/trip";
import type { Completion, Sidequest, Task } from "@/lib/sidequests";
import { Empty } from "@/components/ui";
import { createSidequest } from "../actions";

export default function SidequestsPage(props: PageProps<"/tur/[id]/sidequests">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><List params={props.params} /></Suspense>;
}

async function List({ params }: { params: PageProps<"/tur/[id]/sidequests">["params"] }) {
  const { id } = await params;
  const { supabase, user, trip, isOrganizer } = await getTripContext(id);
  const { data: sqs } = await supabase.from("sidequests").select("*").eq("trip_id", id).order("sort").order("created_at").returns<Sidequest[]>();
  const ids = (sqs ?? []).map((s) => s.id);
  const { data: tasks } = await supabase.from("sidequest_tasks").select("id, sidequest_id, points").in("sidequest_id", ids).returns<Pick<Task, "id" | "sidequest_id" | "points">[]>();
  const { data: mine } = await supabase.from("task_completions").select("task_id").eq("user_id", user.id).returns<Pick<Completion, "task_id">[]>();
  const done = new Set((mine ?? []).map((c) => c.task_id));

  return (
    <>
      <p className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-700 shadow-sm ring-1 ring-fjord-100">Sidequests er utfordringer fram mot turen. Trening, ferdigheter eller noe helt annet.</p>
      {!(sqs ?? []).length && <div className="card"><Empty icon="🚩">{isOrganizer ? "Ingen sidequests ennå. Lag den første under." : "Arrangørene har ikke laget noen sidequests ennå."}</Empty></div>}
      {(sqs ?? []).map((sq) => {
        const ts = (tasks ?? []).filter((t) => t.sidequest_id === sq.id);
        const d = ts.filter((t) => done.has(t.id));
        return (
          <Link key={sq.id} href={`/tur/${id}/sidequests/${sq.id}`} className="card card-link">
            <div className="flex items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-fjord-500 to-fjord-800 text-3xl">{sq.emoji}</span>
              <div className="flex-1">
                <p className="font-display text-xl font-bold">{sq.title}</p>
                {sq.description && <p className="muted">{sq.description}</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip bg-fjord-50 text-fjord-700">✓ {d.length}/{ts.length} oppgaver · {d.reduce((a, t) => a + t.points, 0)} poeng</span>
              {sq.show_distance_board && <span className="chip bg-[#FC5200]/10 text-[#c23d00]">Trening</span>}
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
              <div><label className="label">Tittel</label><input name="title" required placeholder="F.eks. Kom i form" className="input" /></div>
            </div>
            <div><label className="label">Beskrivelse</label><input name="description" className="input" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Fra</label><input type="date" name="starts_on" defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></div>
              <div><label className="label">Til (tom = før turen)</label><input type="date" name="ends_on" max={trip.ends_on} className="input" /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="show_distance_board" /> Trening: vis km-toppliste og økter</label>
            <div><label className="label">Ukesmål per person (km, valgfritt)</label><input name="weekly_goal_km" inputMode="decimal" className="input" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked /> Synlig for deltakerne</label>
            <button className="btn">Opprett</button>
          </form>
        </details>
      )}
    </>
  );
}
