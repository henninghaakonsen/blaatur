import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { DeleteSection } from "@/components/delete-section";
import { OrganizerOnly } from "@/components/organizer-only";
import { TaskGroupFields } from "@/components/task-group-fields";
import { PageTitle } from "@/components/ui";
import { osloToday } from "@/lib/payments";
import { sidequestEnd, type Sidequest, type Task } from "@/lib/sidequests";
import type { WorkoutCriteria } from "@/lib/task-rules";
import { getTripContext } from "@/lib/trip";
import { fmtDate, SPORT_LABELS } from "@/lib/util";
import { deleteTask, saveTask } from "../../../actions";

type P = PageProps<"/tur/[id]/sidequests/oppgave/[tid]">;

export default function TaskFormPage(props: P) {
  return <Suspense fallback={<div className="skeleton h-40" />}><TaskForm params={props.params} searchParams={props.searchParams} /></Suspense>;
}

/** Ny oppgave når adressen slutter på «ny» (med ?gruppe= når den lages fra en gruppe), ellers endring. */
async function TaskForm({ params, searchParams }: P) {
  const [{ id, tid }, { gruppe }] = await Promise.all([params, searchParams]);
  const { supabase, trip, isOrganizer } = await getTripContext(id);
  if (!isOrganizer) return <OrganizerOnly />;
  const isNew = tid === "ny";
  const [{ data: groups }, { data: task }] = await Promise.all([
    supabase.from("sidequests").select("*").eq("trip_id", id).order("sort").order("created_at").returns<Sidequest[]>(),
    isNew ? { data: null } : supabase.from("sidequest_tasks").select("*").eq("id", tid).eq("trip_id", id).maybeSingle<Task>(),
  ]);
  if (!isNew && !task) notFound();

  const options = (groups ?? []).map((g) => ({
    id: g.id, name: `${g.emoji} ${g.title}`,
    summary: `${fmtDate(g.starts_on, { day: "numeric", month: "short" })} – ${fmtDate(sidequestEnd(g, trip.starts_on), { day: "numeric", month: "short" })}, ${g.published ? "synlig" : "skjult"} for deltakerne.`,
  }));
  const preselected = options.find((g) => g.id === (task ? task.sidequest_id : gruppe))?.id ?? "";
  // Flyttes oppgaven ut av en gruppe, starter den med gruppens datoer og synlighet. Ellers kunne den mistet poeng eller blitt avslørt.
  const { starts_on, ends_on, published } = (groups ?? []).find((g) => g.id === task?.sidequest_id) ?? task ?? { starts_on: null, ends_on: null, published: true };
  const period = { starts_on: starts_on ?? osloToday(), ends_on, published };

  return (
    <>
      <PageTitle title={isNew ? "Ny oppgave" : "Endre oppgave"} />
      <div className="rounded-2xl bg-fjord-50 p-4">
        <ActionForm action={saveTask.bind(null, id, task?.id ?? null)} submitLabel={isNew ? "Legg til" : "Lagre"} pendingLabel={isNew ? "Legger til …" : undefined}>
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <label><span className="label">Oppgave</span><input name="title" required defaultValue={task?.title} className="input bg-white" placeholder="F.eks. Besøk en kompis" /></label>
            <label><span className="label">Poeng</span><input name="points" type="number" min="0" max="1000" required defaultValue={task?.points ?? 1} className="input bg-white" /></label>
          </div>
          <label><span className="label">Beskrivelse (valgfritt)</span><input name="description" defaultValue={task?.description ?? ""} className="input bg-white" /></label>
          <TaskGroupFields groups={options} initialGroup={preselected} period={period} maxDate={trip.ends_on} />
          {task ? <p className="text-sm text-slate-600">{task.rule === "workout" ? "⚡ Løses automatisk av treningsøkter." : "Hver deltaker krysser av selv."} Dette kan ikke endres etterpå.</p> : <RuleChoice />}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="photo_required" defaultChecked={task?.photo_required} className="mt-1" /> <span>📷 Krev bilde for å få oppgaven godkjent <span className="block text-xs text-slate-600">Alle kan legge til bilder uansett. For ukemål holder det med ett bilde.</span></span></label>
          {task?.rule !== "manual" && (
            // Kravene til økter vises bare når oppgaven løses av treningsøkter.
            <div className={task ? "grid gap-3" : "hidden gap-3 [form:has(input[value=workout]:checked)_&]:grid"}>
              <CriteriaFields criteria={task?.criteria ?? {}} />
            </div>
          )}
        </ActionForm>
      </div>
      {task && <DeleteSection label="Slett oppgaven" warning="Poeng og bilder som hører til oppgaven, slettes også." action={deleteTask.bind(null, id, task.id)} />}
    </>
  );
}

const RuleChoice = () => (
  <fieldset className="grid gap-2 text-sm">
    <legend className="label">Hvordan klares oppgaven?</legend>
    <label className="flex min-h-8 items-center gap-2"><input type="radio" name="rule" value="manual" defaultChecked /> Hver deltaker krysser av selv</label>
    <label className="flex min-h-8 items-center gap-2"><input type="radio" name="rule" value="workout" /> ⚡ Automatisk av treningsøkter</label>
  </fieldset>
);

function CriteriaFields({ criteria: c }: { criteria: WorkoutCriteria }) {
  const number = (name: "min_km" | "min_minutes" | "count" | "sum_km" | "sum_minutes", label: string) => (
    <label><span className="label">{label}</span>
      <input name={name} inputMode="decimal" defaultValue={c[name]?.toLocaleString("nb-NO", { useGrouping: false }) ?? ""} placeholder={name === "count" ? "1" : undefined} className="input bg-white" /></label>
  );
  return (
    <>
      <p className="text-xs text-slate-600">Økter fra Strava og økter registrert i appen teller. Tomme felt betyr ingen krav.</p>
      <div className="grid grid-cols-2 items-end gap-3">
        <label><span className="label">Aktivitet</span>
          <select name="sport" defaultValue={c.sports?.[0] ?? ""} className="input bg-white"><option value="">Alle</option>{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label><span className="label">Periode</span>
          <select name="window" defaultValue={c.window ?? "total"} className="input bg-white"><option value="total">Hele perioden</option><option value="week">Innenfor én uke</option></select></label>
        {number("min_km", "Min. km per økt")}
        {number("min_minutes", "Min. minutter per økt")}
        {number("count", "Antall økter")}
        {number("sum_km", "Km til sammen")}
        {number("sum_minutes", "Minutter til sammen")}
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="repeat" defaultChecked={c.repeat} className="mt-1" /> <span>Poeng for hver uke målet nås <span className="block text-xs text-slate-600">Gjelder når perioden er «Innenfor én uke». Ukene går fra mandag til søndag.</span></span></label>
    </>
  );
}
