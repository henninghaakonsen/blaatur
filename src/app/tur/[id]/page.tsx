import { Suspense } from "react";
import Link from "next/link";
import { getTripContext, requireUser } from "@/lib/trip";
import { after } from "next/server";
import { daysUntil, fmtDate } from "@/lib/util";
import { notifyDueHints } from "@/lib/push";
import { Empty, SectionTitle } from "@/components/ui";
import type { Installment } from "@/lib/payments";
import { PaymentCard } from "./betaling/payment-card";

export default function TripPage(props: PageProps<"/tur/[id]">) {
  return (
    <Suspense fallback={<div className="card h-40 animate-pulse" />}>
      <Overview params={props.params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: PageProps<"/tur/[id]">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const nowIso = new Date().toISOString();
  // Alt hentes samtidig. RLS gir deltakere tomme svar på planlagte hint og planpunkter.
  // Betaling ligger som et kort her og ikke i bunnmenyen, som er full på smale skjermer.
  const [{ trip, isOrganizer }, { data: hints }, { data: sqs }, { data: scheduled }, { data: planCount }, { data: installments }, { data: myPayments, error: paymentsError }, { data: mine }] = await Promise.all([
    getTripContext(id),
    supabase.from("hints").select("id, body, publish_at").eq("trip_id", id).lte("publish_at", nowIso).order("publish_at", { ascending: false }),
    supabase.from("sidequests").select("id, title, emoji, published, sidequest_tasks(id, points)").eq("trip_id", id).order("sort").order("created_at")
      .returns<{ id: string; title: string; emoji: string; published: boolean; sidequest_tasks: { id: string; points: number }[] }[]>(),
    supabase.from("hints").select("id").eq("trip_id", id).gt("publish_at", nowIso),
    supabase.from("plan_items").select("id").eq("trip_id", id),
    supabase.from("payment_installments").select("id, title, amount_kr, due_on").eq("trip_id", id).order("due_on").order("created_at").returns<Installment[]>(),
    supabase.from("installment_payments").select("installment_id").eq("user_id", user.id),
    supabase.from("task_completions").select("task_id").eq("user_id", user.id),
  ]);
  // Sender varsler for planlagte hint som har passert tidspunktet (i tillegg til cron). Først etter at medlemskapet er bekreftet.
  after(() => notifyDueHints().catch(() => {}));
  const paidIds = new Set((myPayments ?? []).map((p) => p.installment_id as string));
  const doneIds = new Set((mine ?? []).map((c) => c.task_id as string));
  const d = daysUntil(trip.starts_on);

  const weeks = Math.floor(d / 7);
  const ongoing = d <= 0 && daysUntil(trip.ends_on) >= 0;

  return (
    <>
      <section className="card overflow-hidden p-0">
        <div className="flex items-stretch">
          <div className="flex-1 p-5">
            {d > 0 ? (
              <>
                <p className="eyebrow text-fjord-700">Avreise om</p>
                <p className="mt-1 font-display text-6xl font-bold leading-none tracking-tight text-ink">
                  {d}<span className="ml-2 text-2xl font-semibold text-slate-600">dager</span>
                </p>
                <p className="muted mt-2">
                  {isOrganizer ? `Planen har ${planCount?.length ?? 0} punkter, og ${scheduled?.length ?? 0} hint ligger klare.` : `Det er ${weeks} uker og ${d % 7} dager.`}
                </p>
              </>
            ) : ongoing ? (
              <p className="font-display text-3xl font-bold">Turen er i gang! 🎉</p>
            ) : (
              <p className="font-display text-2xl font-bold">Turen er over. Takk for nå!</p>
            )}
          </div>
          {!isOrganizer && d > 0 && (
            <div className="grid w-28 place-items-center bg-gradient-to-b from-sun-300 to-sun-400 p-3 text-center">
              <div>
                <p className="text-3xl">🤫</p>
                <p className="mt-1 text-xs font-semibold leading-tight text-fjord-950">Hvor? Det er hemmelig.</p>
              </div>
            </div>
          )}
        </div>
      </section>

      {!paymentsError && (isOrganizer || (installments ?? []).length > 0) && (
        <PaymentCard tripId={id} installments={installments ?? []} paid={paidIds} isOrganizer={isOrganizer} />
      )}

      <section className="card">
        <SectionTitle title="Hint" sub={isOrganizer ? undefined : "Arrangørene slipper litt etter litt"}
          action={isOrganizer && <Link href={`/tur/${id}/hint`} className="btn-ghost">Administrer</Link>} />
        {(hints ?? []).length === 0 ? (
          <Empty icon="🔍">Ingen hint ennå. <Link href="/profil" className="font-semibold text-fjord-600 underline">Slå på varsler</Link>, så får du beskjed når det kommer.</Empty>
        ) : (
          <ul className="flex flex-col gap-3">
            {hints!.map((h, i) => (
              <li key={h.id} className={`relative rounded-2xl p-4 pl-12 ${i === 0 ? "bg-gradient-to-br from-sun-300/60 to-sun-300/20" : "bg-fjord-50"}`}>
                <span className="absolute left-4 top-4 text-xl">{i === 0 ? "✨" : "🔍"}</span>
                <p className="whitespace-pre-wrap font-medium">{h.body}</p>
                <p className="muted mt-1 text-xs">{fmtDate(h.publish_at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(sqs ?? []).length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="eyebrow text-fjord-700">Sidequests</p>
            <Link href={`/tur/${id}/sidequests`} className="text-sm font-semibold text-fjord-600">Se alle</Link>
          </div>
          <div className="flex flex-col gap-3">
            {sqs!.map((sq) => {
              const ts = sq.sidequest_tasks;
              const done = ts.filter((t) => doneIds.has(t.id));
              const pts = done.reduce((a, t) => a + t.points, 0);
              const max = ts.reduce((a, t) => a + t.points, 0);
              return (
                <Link key={sq.id} href={`/tur/${id}/sidequests/${sq.id}`} className="card card-link flex items-center gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fjord-50 text-2xl">{sq.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold">{sq.title}{!sq.published && <span className="chip ml-2 bg-slate-100 text-slate-600">Skjult</span>}</p>
                    <p className="muted">{done.length} av {ts.length} oppgaver · {pts} av {max} poeng</p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fjord-50">
                      <div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${max ? (pts / max) * 100 : 0}%` }} />
                    </div>
                  </div>
                  <span className="text-xl text-slate-300" aria-hidden>›</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
