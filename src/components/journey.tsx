import type { ReactNode } from "react";
import { CheckIcon, Deadline, PaymentChip } from "@/components/payment-status";
import { PageTitle } from "@/components/ui";
import { daysBetween, foldedCount, tripPhase, type Journey, type JourneyStop } from "@/lib/journey";
import { kr } from "@/lib/payments";
import { fmtDate } from "@/lib/util";

// Tidslinjen på «Reisen». Brukes av både appen og demoen, så lenker og knapper sendes inn utenfra.

/** «16.–19. september», eller «30. august – 2. september» når turen går over et månedsskifte. */
function dateRange(from: string, to: string) {
  const long = { day: "numeric", month: "long" } as const;
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return sameMonth ? `${Number(from.slice(8))}.–${fmtDate(to, long)}` : `${fmtDate(from, long)} – ${fmtDate(to, long)}`;
}

/** Toppen av reisen: dager igjen før turen, ellers hvor i turen vi er. */
export function Countdown({ today, trip }: { today: string; trip: { starts_on: string; ends_on: string } }) {
  const dates = dateRange(trip.starts_on, trip.ends_on);
  const phase = tripPhase(trip, today);
  if (phase !== "before") return <PageTitle title={phase === "ongoing" ? "Turen er i gang!" : "Turen er over. Takk for nå!"} sub={dates} />;
  const days = daysBetween(today, trip.starts_on);
  const unit = days === 1 ? "dag" : "dager";
  return (
    <div className="flex items-end gap-4 pb-1">
      <h1 className="font-display text-[clamp(5rem,29vw,7.25rem)] font-extrabold leading-[0.86] tracking-[-0.05em] text-fjord-600">{days}<span className="sr-only"> {unit} til avreise</span></h1>
      <div className="min-w-0 pb-0.5">
        <p aria-hidden className="font-display text-lg font-bold leading-tight">{unit} til avreise</p>
        <p className="muted mt-0.5">{dates}</p>
      </div>
    </div>
  );
}

type Marker = "past" | "now" | "upcoming";
const DOTS: Record<Marker, string> = {
  past: "mt-1 h-3.5 w-3.5 bg-fjord-600",
  now: "h-[22px] w-[22px] border-[5px] border-fjord-900 bg-sun-400",
  upcoming: "mt-1 h-3.5 w-3.5 border-[3px] border-fjord-600 bg-white",
};

function Stop({ label, marker, last = false, done = false, children }: { label: string; marker: Marker; last?: boolean; done?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="w-14 shrink-0 whitespace-nowrap text-right text-[13px] font-semibold leading-[22px] text-slate-600">{label}</span>
      <span aria-hidden className="flex w-[22px] shrink-0 flex-col items-center">
        {done
          ? <span className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-emerald-700 text-white"><CheckIcon className="h-3.5 w-3.5" /></span>
          : <span className={`shrink-0 rounded-full ${DOTS[marker]}`} />}
        {!last && <span className={`mt-1 w-0 flex-1 border-l-[3px] ${marker === "past" ? "border-fjord-600" : "border-dashed border-fjord-300"}`} />}
      </span>
      <div className={`min-w-0 flex-1 ${last ? "" : "pb-6"}`}>{children}</div>
    </li>
  );
}

const isDone = (s: JourneyStop) => (s.kind === "payment" && s.status === "paid") || (s.kind === "task" && s.task.done);
const shortDate = (date: string) => fmtDate(date, { day: "numeric", month: "short" });

export type JourneyProps = {
  journey: Journey;
  today: string;
  /** Det som gjelder i dag. Uten innhold vises neste punkt på tidslinjen. */
  now: ReactNode;
  /** Hvor turen går, når det er avslørt. */
  destination?: string;
  packCount: number;
  /** Lenke eller knapp ved siden av et stopp. */
  action?: (stop: JourneyStop) => ReactNode;
};

export function JourneyTimeline({ journey, today, now, destination, packCount, action }: JourneyProps) {
  const { past, overdue, upcoming } = journey;
  const folded = foldedCount(past);
  const older = past.slice(0, folded);
  const newestHint = past.findLast((s) => s.kind === "hint")?.key;
  const stop = (s: JourneyStop, marker: Marker, last = false) => (
    <Stop key={s.key} label={shortDate(s.date)} marker={marker} last={last} done={isDone(s)}>
      <StopBody stop={s} marker={marker} highlight={s.key === newestHint} destination={destination} packCount={packCount} action={action?.(s)} />
    </Stop>
  );
  return (
    <section aria-labelledby="reisen">
      <h2 id="reisen" className="sr-only">Hint, frister og det som skjer fram til turen</h2>
      {older.length > 0 && (
        <details className="mb-3">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-fjord-700">Tidligere på reisen ({older.length})</summary>
          <ol aria-label="Tidligere på reisen">{older.map((s) => stop(s, "past"))}</ol>
        </details>
      )}
      <ol aria-label="Reisen">
        {past.slice(folded).map((s) => stop(s, "past"))}
        <Stop label="I dag" marker="now" last={upcoming.length === 0}>
          <div className="flex flex-col gap-3">
            <h3 className="sr-only">Dette kan du gjøre nå</h3>
            {overdue.map((s) => <StopBody key={s.key} stop={s} marker="now" packCount={packCount} action={action?.(s)} />)}
            {now || (overdue.length === 0 && <p className="text-[15px]">{nextUp(upcoming.find((s) => !isDone(s)), today)}</p>)}
          </div>
        </Stop>
        {upcoming.map((s, i) => stop(s, "upcoming", i === upcoming.length - 1))}
      </ol>
    </section>
  );
}

/** «Neste: Betaling 2 om 39 dager», så «I dag» aldri står tomt. */
function nextUp(stop: JourneyStop | undefined, today: string) {
  if (!stop) return "Ingenting mer på planen.";
  const title = stop.kind === "payment" ? stop.installment.title : describe(stop, 0, undefined, false).title;
  const days = daysBetween(today, stop.date);
  return `Neste: ${title} ${days === 0 ? "i dag" : days === 1 ? "i morgen" : `om ${days} dager`}`;
}

function StopBody({ stop: s, marker, highlight = false, destination, packCount, action }: {
  stop: JourneyStop; marker: Marker; highlight?: boolean; destination?: string; packCount: number; action?: ReactNode;
}) {
  if (s.kind === "payment") return <PaymentStop stop={s} action={action} />;
  const { title, sub } = describe(s, packCount, destination, marker === "past");
  if (s.kind === "hint") {
    return (
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-[22px] text-slate-600">{title}</p>
          <p className={`whitespace-pre-wrap break-words ${highlight ? "font-display text-xl font-bold leading-snug" : "text-[15px]"}`}>{s.hint.body}</p>
        </div>
        {action}
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className={s.kind === "departure" ? "font-display text-xl font-bold leading-[22px]" : "break-words font-semibold leading-[22px]"}>{title}</p>
        <p className="text-sm text-slate-600">{sub}</p>
        {s.kind === "task" && s.task.hidden && <span className="chip mt-1.5 bg-slate-100 text-slate-600">Skjult</span>}
      </div>
      {action}
    </div>
  );
}

/** Betalt vises av `action`, som da er en grønn «Betalt»-lenke. Ubetalt får frist og status skrevet ut. */
function PaymentStop({ stop: { installment: i, status }, action }: { stop: Extract<JourneyStop, { kind: "payment" }>; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold leading-[22px]">{i.title}</p>
        <p className="text-sm text-slate-600">{kr(i.amount_kr)}{status !== "paid" && <> · <Deadline dueOn={i.due_on} status={status} /></>}</p>
        {(status !== "paid" || !action) && <p className="mt-1.5"><PaymentChip status={status} /></p>}
      </div>
      {action}
    </div>
  );
}

function describe(s: Exclude<JourneyStop, { kind: "payment" }>, packCount: number, destination: string | undefined, happened: boolean): { title: string; sub: string } {
  switch (s.kind) {
    case "hint":
      return { title: s.planned ? `Planlagt hint, kl. ${new Date(s.hint.publish_at).toLocaleTimeString("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit" })}` : "Hint", sub: "" };
    case "task":
      return { title: s.task.title, sub: s.task.sub };
    case "pack":
      return { title: "Pakk sekken", sub: packCount === 0 ? "Listen er tom foreløpig" : `${packCount} ting på listen så langt` };
    case "departure":
      return { title: "Avreise", sub: happened ? "Turen startet" : destination ? `Vi skal til ${destination}` : "Hvor? Det er hemmelig." };
    case "home":
      return { title: "Hjemreise", sub: "Siste dag på turen" };
  }
}
