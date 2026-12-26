import { Suspense } from "react";
import { getTripContext, requireUser } from "@/lib/trip";
import { SubmitButton } from "@/components/pending";
import { OrganizerOnly } from "@/components/organizer-only";
import { PlanTabs } from "../plan-tabs";
import { fmtDate } from "@/lib/util";
import { addHint, deleteHint } from "../actions";

export default function HintPage(props: PageProps<"/tur/[id]/hint">) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Hints params={props.params} /></Suspense>;
}

async function Hints({ params }: { params: PageProps<"/tur/[id]/hint">["params"] }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [{ isOrganizer }, { data }] = await Promise.all([
    getTripContext(id),
    supabase.from("hints").select("id, body, publish_at, notified_at").eq("trip_id", id).order("publish_at", { ascending: false }),
  ]);
  if (!isOrganizer) return <OrganizerOnly />;
  const now = new Date();

  return (
    <>
      <PlanTabs tripId={id} active="hint" />
      <section className="card">
        <h2 className="h2 mb-1">Slipp et hint</h2>
        <p className="muted mb-3">Alle på turen får push-varsel når hintet publiseres. La tidspunktet stå tomt for å publisere nå.</p>
        <form action={addHint.bind(null, id)} className="grid gap-3">
          <textarea name="body" required rows={3} className="input" placeholder="F.eks. Ta med noe du tåler å bli våt i 💦" />
          <div><label className="label">Publiser (norsk tid)</label><input type="datetime-local" name="publish_at" className="input" /></div>
          <SubmitButton className="btn">Lagre hint</SubmitButton>
        </form>
      </section>
      <section className="card">
        <h2 className="h2">Alle hint</h2>
        <ul className="mt-2 flex flex-col divide-y divide-fjord-100">
          {(data ?? []).map((h) => {
            const scheduled = new Date(h.publish_at) > now;
            return (
              <li key={h.id} className="flex gap-3 py-2.5">
                <div className="flex-1">
                  <p className="whitespace-pre-wrap">{h.body}</p>
                  <p className={`chip mt-1.5 ${scheduled ? "bg-sun-300/50 text-fjord-950" : "bg-emerald-50 text-emerald-700"}`}>
                    {scheduled ? "⏰ Planlagt " : "✓ Publisert "}
                    {fmtDate(h.publish_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
                <form action={deleteHint.bind(null, h.id)}><SubmitButton icon className="btn-icon" aria-label="Slett" pendingLabel="Sletter …">✕</SubmitButton></form>
              </li>
            );
          })}
          {!(data ?? []).length && <li className="muted py-2">Ingen hint ennå.</li>}
        </ul>
      </section>
    </>
  );
}
