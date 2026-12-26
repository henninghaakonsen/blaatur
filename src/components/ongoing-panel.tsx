import Link from "next/link";
import { Chevron, ProgressRing } from "@/components/ui";
import type { OngoingItem, WeekMark } from "@/lib/ongoing";

const MARKS: Record<WeekMark["status"], string> = {
  met: "h-full bg-fjord-600",
  missed: "h-1/3 bg-fjord-300",
  now: "h-full bg-sun-400",
  ahead: "h-full bg-fjord-200",
};

/** Oppgaver som varer over tid, øverst på Reisen. Tidslinjen under har bare det som skjer på en dato. */
export function OngoingPanel({ items }: { items: OngoingItem[] }) {
  return (
    <section aria-labelledby="paagaar" className="rounded-2xl bg-fjord-50 px-4 pt-3.5">
      <h2 id="paagaar" className="font-semibold">Pågår nå</h2>
      <ul className="divide-y divide-fjord-200">
        {items.map((item) => <li key={item.id}><OngoingRow item={item} /></li>)}
      </ul>
    </section>
  );
}

function OngoingRow({ item: { href, emoji, title, hidden, share, line, until, summary, weeks } }: { item: OngoingItem }) {
  return (
    <Link href={href} className="card-link block py-3.5">
      <span className="flex items-center gap-3">
        <span className="rounded-full bg-white"><ProgressRing value={share} max={1}>{emoji}</ProgressRing></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{title}{hidden && <span className="chip ml-2 bg-slate-200 text-slate-700">Skjult</span>}</span>
          <span className="muted block">{line}{!weeks && ` · ${until}`}</span>
        </span>
        <Chevron className="text-slate-600" />
      </span>
      {weeks && (
        <>
          <WeekMarks marks={weeks.marks} />
          <span className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-slate-600">
            <span>Uke {weeks.current} av {weeks.marks.length} · {until}</span>
            <span>{summary}</span>
          </span>
        </>
      )}
    </Link>
  );
}

/** Én strek per uke, med litt luft mellom månedene. Teksten under sier det samme, så strekene er skjult for skjermlesere. */
function WeekMarks({ marks }: { marks: WeekMark[] }) {
  return (
    <span aria-hidden className="mt-3 flex h-4 items-end gap-[1.5px]">
      {marks.map((m) => (
        <span key={m.monday} className={`max-w-4 flex-1 rounded-[2px] ${MARKS[m.status]} ${m.startsMonth ? "ml-[2.5px]" : ""} ${m.isNow ? "ring-[1.5px] ring-sun-400" : ""}`} />
      ))}
    </span>
  );
}
