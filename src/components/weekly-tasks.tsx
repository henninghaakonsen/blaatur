import { Avatar, SectionTitle } from "@/components/ui";
import { describeCriteria, type SimpleWorkout } from "@/lib/task-rules";
import type { TaskItem } from "@/lib/trip-tasks";
import { fmtDate } from "@/lib/util";
import { weeklyProgress, weeksLabel, type WeekGoal, type WeeklyProgress } from "@/lib/weekly-progress";

type Completion = { task_id: string; user_id: string; periods: number; profiles: { display_name: string; avatar_url: string | null } };
type Props = {
  tasks: TaskItem[]; completions: Completion[]; workouts: SimpleWorkout[];
  userId: string; today: string;
  action?: (task: TaskItem) => React.ReactNode;
  /** Vises nederst på hver oppgave, f.eks. bilder. */
  extra?: (task: TaskItem) => React.ReactNode;
};

const goalText = (g: WeekGoal) => {
  // Rundes ned, så «150 av 150» aldri vises før målet er nådd.
  const value = g.unit === "km" ? Math.floor(g.value * 10) / 10 : Math.floor(g.value);
  const unit = g.unit === "økter" && g.target === 1 ? "økt" : g.unit;
  return `${value.toLocaleString("nb-NO")} av ${g.target.toLocaleString("nb-NO")} ${unit}`;
};
const daysLeftText = (days: number) => (days === 0 ? "Siste dag" : `${days} ${days === 1 ? "dag" : "dager"} igjen`);

/** Oppgaver som gir poeng for hver uke de klares. De blir aldri ferdige, så de har ingen vanlig hake. */
export function WeeklyTasks({ tasks, completions, workouts, userId, today, action, extra }: Props) {
  const items = tasks.map((task) => ({ task, progress: weeklyProgress(task.criteria, workouts, task.window.from, task.window.to, today) }));
  // Oppgavene kan ha hver sin sluttdato. Da ville én felles nedtelling vært feil.
  const daysLeft = new Set(items.flatMap((i) => i.progress.current?.daysLeft ?? []));
  const [sharedDaysLeft] = daysLeft.size === 1 ? daysLeft : [];
  return (
    <section className="card">
      <SectionTitle title="Hver uke" sub="Teller på nytt hver mandag, og gir poeng for hver uke du klarer"
        action={sharedDaysLeft !== undefined && <span className="muted shrink-0 pt-0.5">{daysLeftText(sharedDaysLeft)}</span>} />
      <ul className="flex flex-col gap-3">
        {items.map(({ task, progress }) => {
          const mine = completions.find((c) => c.task_id === task.id && c.user_id === userId);
          const others = completions.filter((c) => c.task_id === task.id && c.user_id !== userId);
          const weeks = mine?.periods ?? 0;
          return (
            <li key={task.id} className="panel p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{task.title}</p>
                  {task.description && <p className="text-sm text-slate-700">{task.description}</p>}
                  <p className="text-xs text-slate-600">⚡ {describeCriteria({ ...task.criteria, repeat: false })}</p>
                </div>
                <span className="shrink-0 pt-0.5 text-sm font-semibold text-slate-600">{task.points} p/uke</span>
                {action?.(task)}
              </div>
              <ThisWeek current={progress.current} notStarted={today < task.window.from} from={task.window.from} />
              {progress.weeks.length > 0 && <WeekStrip progress={progress} />}
              <p className="mt-3 text-sm text-slate-600">{weeksLabel(weeks)} klart · {weeks * task.points} poeng så langt</p>
              {others.length > 0 && <Others completions={others} />}
              {extra?.(task)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Kort versjon til oversikten over en gruppe: bare uka som pågår, og hvor mange uker som er klart. */
export function WeeklyRow({ task, weeks, workouts, today, action }: { task: TaskItem; weeks: number; workouts: SimpleWorkout[]; today: string; action?: React.ReactNode }) {
  const { from, to } = task.window;
  return (
    <li className="py-3.5">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 font-semibold">{task.title}</p>
        <span className="shrink-0 pt-0.5 text-sm font-semibold text-slate-600">{task.points} p/uke</span>
        {action}
      </div>
      <ThisWeek current={weeklyProgress(task.criteria, workouts, from, to, today).current} notStarted={today < from} from={from} />
      <p className="mt-2 text-xs text-slate-600">{weeksLabel(weeks)} klart · {weeks * task.points} poeng så langt</p>
    </li>
  );
}

function ThisWeek({ current, notStarted, from }: { current: WeeklyProgress["current"]; notStarted: boolean; from: string }) {
  if (!current) {
    return <p className="mt-3 text-sm text-slate-600">{notStarted ? `Starter ${fmtDate(from, { day: "numeric", month: "long" })}` : "Perioden er over"}</p>;
  }
  return (
    <div className="mt-3">
      <p className="text-sm">
        Denne uka: <b>{current.goals.map(goalText).join(" og ")}</b>
        {current.met && <span className="font-semibold text-fjord-700"> · Klart!</span>}
      </p>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-fjord-100">
        <div className="h-full rounded-full bg-fjord-600" style={{ width: `${current.share * 100}%` }} />
      </div>
    </div>
  );
}

function WeekStrip({ progress: { weeks, current } }: { progress: WeeklyProgress }) {
  return (
    <ol aria-label="Uke for uke" className="mt-4 flex justify-between gap-1 sm:justify-start sm:gap-4">
      {weeks.map((w, i) => {
        const isNow = !!current && i === weeks.length - 1;
        const status = w.met ? "klart" : isNow ? "pågår" : "ikke klart";
        const look = w.met ? "bg-fjord-600 text-white" : isNow ? "bg-white text-fjord-700 ring-2 ring-inset ring-fjord-600" : "bg-fjord-50 text-slate-600";
        return (
          <li key={w.monday} className="grid justify-items-center gap-1 text-xs text-slate-600">
            <span aria-hidden className={`grid h-9 w-9 place-items-center rounded-full text-xs font-semibold ${look}`}>
              {w.met ? "✓" : isNow ? `${Math.floor((current?.share ?? 0) * 100)}%` : "–"}
            </span>
            <span aria-hidden className={isNow ? "font-bold text-ink" : ""}>{isNow ? "Nå" : w.number}</span>
            <span className="sr-only">Uke {w.number}{isNow ? ", denne uka" : ""}: {status}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Others({ completions }: { completions: Completion[] }) {
  const [first] = completions;
  return (
    <div className="mt-1.5 flex items-center gap-1">
      <div className="flex -space-x-2">{completions.slice(0, 5).map((c) => <Avatar key={c.user_id} name={c.profiles.display_name} url={c.profiles.avatar_url} size={22} />)}</div>
      <span className="text-xs text-slate-600">
        {completions.length === 1 ? `${first.profiles.display_name.split(" ")[0]} har klart ${weeksLabel(first.periods)}` : `${completions.length} andre har klart minst én uke`}
      </span>
    </div>
  );
}
