import { Suspense } from "react";
import Link from "next/link";
import { getTripContext, requireUser } from "@/lib/trip";
import { after } from "next/server";
import { buildJourney, type JourneyStop, tripPhase } from "@/lib/journey";
import { notifyDueHints } from "@/lib/push";
import { Countdown, JourneyTimeline } from "@/components/journey";
import { CheckIcon } from "@/components/payment-status";
import { OngoingPanel } from "@/components/ongoing-panel";
import { SavedStart } from "@/components/saved-start";
import { Chevron } from "@/components/ui";
import { MAX_WEEKS, splitTasks, type GroupSummary, type SingleTask } from "@/lib/ongoing";
import type { Completion } from "@/lib/sidequests";
import type { SimpleWorkout } from "@/lib/task-rules";
import { weeksHistoryStart } from "@/lib/weekly-progress";
import { osloToday, type Installment } from "@/lib/payments";

export default function TripPage(props: PageProps<"/tur/[id]">) {
  return (
    <Suspense fallback={<div className="skeleton h-40" />}>
      <Overview params={props.params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: PageProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const now = new Date();
  const today = osloToday(now);
  // Alt hentes samtidig. RLS gir deltakere bare publiserte hint og avslørte ting på pakkelisten.
  // Betaling nås fra tidslinjen og ikke fra bunnmenyen, som er full på smale skjermer.
  const [{ trip, isOrganizer }, { data: hints }, { data: groups }, { data: single }, { count: packCount }, { data: installments }, { data: myPayments, error: paymentsError }, { data: mine }, { data: workouts }] = await Promise.all([
    getTripContext(id),
    supabase.from("hints").select("id, body, publish_at").eq("trip_id", id),
    supabase.from("sidequests").select("id, title, emoji, published, starts_on, ends_on, sidequest_tasks(id, points, criteria)").eq("trip_id", id).order("sort").order("created_at")
      .returns<GroupSummary[]>(),
    supabase.from("sidequest_tasks").select("id, title, points, criteria, starts_on, ends_on").eq("trip_id", id).is("sidequest_id", null).eq("published", true)
      .order("sort").order("created_at").returns<SingleTask[]>(),
    supabase.from("packing_items").select("id", { count: "exact", head: true }).eq("trip_id", id),
    supabase.from("payment_installments").select("id, title, amount_kr, due_on").eq("trip_id", id).order("due_on").order("created_at").returns<Installment[]>(),
    supabase.from("installment_payments").select("installment_id").eq("user_id", user.id),
    supabase.from("task_completions").select("task_id, periods").eq("user_id", user.id).returns<Pick<Completion, "task_id" | "periods">[]>(),
    // Egne økter, så ukene som er klart kan vises. Nyeste først, så det er de eldste som faller ut hvis svaret blir kuttet.
    supabase.from("workouts").select("sport_type, distance_m, moving_time_s, started_at").eq("user_id", user.id)
      .gte("started_at", `${weeksHistoryStart(today, MAX_WEEKS)}T00:00:00+02:00`).order("started_at", { ascending: false }).returns<SimpleWorkout[]>(),
  ]);
  // Sender varsler for planlagte hint som har passert tidspunktet (i tillegg til cron). Først etter at medlemskapet er bekreftet.
  after(() => notifyDueHints().catch(() => {}));
  const paid = new Set((myPayments ?? []).map((p) => p.installment_id as string));
  const phase = tripPhase(trip, today);
  const { ongoing, stops } = splitTasks({
    base: `/tur/${id}/sidequests`, groups: groups ?? [], single: single ?? [], completions: mine ?? [], workouts: workouts ?? [], today, tripStartsOn: trip.starts_on,
  });
  const noHints = phase === "before" && !(hints ?? []).some((h) => new Date(h.publish_at) <= now);
  const showBudget = isOrganizer && !paymentsError;
  const journey = buildJourney({
    now, trip, tasks: stops, hints: hints ?? [], paid,
    installments: paymentsError ? [] : installments ?? [],
  });

  return (
    <>
      <SavedStart renderedAt={now.getTime()} />
      <div>
        <p className="mb-2 break-words font-semibold text-slate-600">{trip.name}</p>
        <Countdown today={today} trip={trip} />
      </div>
      {ongoing.length > 0 && <OngoingPanel items={ongoing} />}
      <JourneyTimeline
        journey={journey}
        today={today}
        packCount={packCount ?? 0}
        action={(stop) => <StopLink stop={stop} tripId={id} isOrganizer={isOrganizer} />}
        now={(noHints || showBudget) && (
          <>
            {noHints && (
              <p className="text-[15px]">Ingen hint ennå. <Link href="/profil" className="font-semibold text-fjord-600 underline">Slå på varsler</Link>, så får du beskjed når det kommer.</p>
            )}
            {showBudget && (
              <Link href={`/tur/${id}/betaling`} className="panel card-link flex min-h-14 items-center gap-3 px-4 font-semibold">
                <span className="flex-1">Budsjett og betaling</span><Chevron className="text-slate-600" />
              </Link>
            )}
          </>
        )}
      />
    </>
  );
}

/** Snarveien ved siden av et stopp på tidslinjen, der det finnes noe å gjøre. */
function StopLink({ stop, tripId, isOrganizer }: { stop: JourneyStop; tripId: string; isOrganizer: boolean }) {
  const base = `/tur/${tripId}`;
  if (stop.kind === "payment") {
    if (stop.status === "paid") {
      return (
        <Link href={`${base}/betaling`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-emerald-100 px-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-200">
          <CheckIcon />Betalt<span className="sr-only">: {stop.installment.title}. Se betalingene dine</span>
        </Link>
      );
    }
    const urgent = stop.status === "overdue" || stop.status === "soon";
    return <Link href={`${base}/betaling`} className={urgent ? "btn min-h-11 py-2" : "btn-ghost"}>Betal<span className="sr-only"> {stop.installment.title}</span></Link>;
  }
  if (stop.kind === "task") return <Link href={stop.task.href} className="btn-ghost">Se<span className="sr-only"> {stop.task.title}</span></Link>;
  if (stop.kind === "pack") return <Link href={`${base}/pakkeliste`} className="btn-ghost">Se listen</Link>;
  if (!isOrganizer) return null;
  if (stop.kind === "hint" && stop.planned) return <Link href={`${base}/hint`} className="btn-ghost">Endre</Link>;
  if (stop.kind === "departure") return <Link href={`${base}/plan`} className="btn-ghost">Se planen</Link>;
  return null;
}
