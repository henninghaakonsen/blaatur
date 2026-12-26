import { Suspense } from "react";
import { getTripContext, requireUser } from "@/lib/trip";
import { OrganizerOnly } from "@/components/organizer-only";
import { fmtDate } from "@/lib/util";
import { addPlanItem, deletePlanItem } from "../actions";

const KINDS: Record<string, string> = { plan: "📌 Plan", aktivitet: "🧗 Aktivitet", transport: "🚌 Transport", mat: "🍽️ Mat", overnatting: "🛏️ Overnatting" };

export default function PlanPage(props: PageProps<"/tur/[id]/plan">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><Plan params={props.params} /></Suspense>;
}

type Item = { id: string; day: string; starts_at: string | null; kind: string; title: string; description: string | null; location: string | null };

async function Plan({ params }: { params: PageProps<"/tur/[id]/plan">["params"] }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [{ trip, isOrganizer }, { data }] = await Promise.all([
    getTripContext(id),
    supabase.from("plan_items").select("*").eq("trip_id", id)
      .order("day").order("starts_at", { nullsFirst: true }).returns<Item[]>(),
  ]);
  if (!isOrganizer) return <OrganizerOnly />;

  const days: string[] = [];
  for (let d = new Date(`${trip.starts_on}T12:00:00Z`); d <= new Date(`${trip.ends_on}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const byDay = new Map<string, Item[]>();
  for (const it of data ?? []) byDay.set(it.day, [...(byDay.get(it.day) ?? []), it]);
  const allDays = [...new Set([...days, ...byDay.keys()])].sort();

  return (
    <>
      <p className="flex items-start gap-2 rounded-2xl bg-[#fff1c7] px-4 py-3 text-sm text-fjord-950">
        <span>🔒</span><span>Kun arrangører ser planen. Deltakerne får bare det dere publiserer som hint eller avslører i pakkelisten.</span>
      </p>
      {allDays.map((day) => (
        <section key={day} className="card">
          <div className="mb-2 flex items-baseline gap-2">
            <span className="eyebrow text-fjord-700">Dag {allDays.indexOf(day) + 1}</span>
            <h2 className="h2 capitalize">{fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}</h2>
          </div>
          <ul className="relative flex flex-col before:absolute before:bottom-4 before:left-[4.2rem] before:top-4 before:w-px before:bg-fjord-100">
            {(byDay.get(day) ?? []).map((it) => (
              <li key={it.id} className="relative flex gap-3 py-2.5">
                <span className="w-11 shrink-0 pt-0.5 text-right text-sm font-semibold tabular-nums text-slate-600">{it.starts_at?.slice(0, 5) ?? ""}</span>
                <span className="relative z-10 mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white"><span className="h-2.5 w-2.5 rounded-full bg-fjord-500 ring-4 ring-fjord-100" /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{it.title}</p>
                  <p className="mt-1"><span className="chip bg-fjord-50 text-fjord-700">{KINDS[it.kind] ?? it.kind}</span></p>
                  {it.location && <p className="muted">📍 {it.location}</p>}
                  {it.description && <p className="mt-1 whitespace-pre-wrap text-sm">{it.description}</p>}
                </div>
                <form action={deletePlanItem.bind(null, it.id)}><button className="btn-icon" aria-label="Slett">✕</button></form>
              </li>
            ))}
            {!(byDay.get(day) ?? []).length && <li className="muted py-2 pl-[5.2rem]">Ingenting planlagt ennå.</li>}
          </ul>
        </section>
      ))}
      <section className="card">
        <h2 className="h2 mb-3">Legg til i planen</h2>
        <form action={addPlanItem.bind(null, id)} className="grid gap-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><label className="label">Dag</label><input type="date" name="day" required defaultValue={trip.starts_on} className="input" /></div>
            <div><label className="label">Klokka</label><input type="time" name="starts_at" className="input" /></div>
          </div>
          <div><label className="label">Hva</label><input name="title" required className="input" placeholder="F.eks. Rafting i Sjoa" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Type</label>
              <select name="kind" className="input">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label">Sted</label><input name="location" className="input" /></div>
          </div>
          <div><label className="label">Notater</label><textarea name="description" rows={3} className="input" /></div>
          <button className="btn">Legg til</button>
        </form>
      </section>
    </>
  );
}
