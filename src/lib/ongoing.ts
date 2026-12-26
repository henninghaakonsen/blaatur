// Fordeler oppgavene på Reisen: det som pågår over tid ligger i «Pågår nå», det som skjer på en dato blir punkter på tidslinjen.
import type { TaskStop } from "@/lib/journey";
import { taskWindow, type Completion, type Sidequest, type Task } from "@/lib/sidequests";
import { repeatsWeekly, type SimpleWorkout } from "@/lib/task-rules";
import { fmtDate } from "@/lib/util";
import { addDays, daysBetween, goalText, mondayOf, summarizeTasks, weeklyProgress } from "@/lib/weekly-progress";

/** Lengste periode som vises uke for uke, og så langt tilbake øktene hentes. */
export const MAX_WEEKS = 53;

type TaskSummary = Pick<Task, "id" | "points" | "criteria">;
export type GroupSummary = Pick<Sidequest, "id" | "title" | "emoji" | "published" | "starts_on" | "ends_on"> & { sidequest_tasks: TaskSummary[] };
export type SingleTask = TaskSummary & Pick<Task, "title" | "starts_on" | "ends_on">;
type Done = Pick<Completion, "task_id" | "periods">;

export type WeekMark = { monday: string; status: "met" | "missed" | "now" | "ahead"; isNow: boolean; startsMonth: boolean };
export type OngoingItem = {
  id: string; href: string; emoji: string; title: string; hidden: boolean;
  /** Hvor full ringen er, 0–1. For ukesmål gjelder den uka som pågår. */
  share: number;
  line: string; until: string; summary: string;
  /** null når ingen oppgaver gjentas hver uke, eller når perioden er for lang. */
  weeks: { marks: WeekMark[]; current: number } | null;
};

type Input = {
  base: string; groups: GroupSummary[]; single: SingleTask[]; completions: Done[]; workouts: SimpleWorkout[]; today: string; tripStartsOn: string;
};
type Bundle = { id: string; href: string; emoji: string; title: string; hidden: boolean; from: string; to: string; tasks: TaskSummary[] };

const day = (date: string) => fmtDate(date, { day: "numeric", month: "short" });
/** Uka hører til måneden torsdagen er i, som for ISO-uker. */
const monthOf = (monday: string) => addDays(monday, 3).slice(0, 7);

export function splitTasks({ base, groups, single, completions, workouts, today, tripStartsOn }: Input): { ongoing: OngoingItem[]; stops: TaskStop[] } {
  const windowOf = (p: Pick<Task, "starts_on" | "ends_on">) => {
    const { from, to } = taskWindow({ ...p, published: true }, null, tripStartsOn);
    return { from, to };
  };
  const bundle = (t: SingleTask): Bundle => ({ id: t.id, href: base, emoji: "🚩", title: t.title, hidden: false, ...windowOf(t), tasks: [t] });
  const weekly = single.filter((t) => repeatsWeekly(t.criteria));
  const once = single.filter((t) => !repeatsWeekly(t.criteria));
  const open = once.filter((t) => !t.ends_on).map(bundle);
  // Enkeltoppgaver uten frist slutter samtidig. De samles, ellers ville Reisen blitt en hel oppgaveliste. Bare ulik start gir egne punkter.
  const starts = [...new Set(open.map((b) => (b.from > today ? b.from : "")))];
  const shared = starts.map((start): Bundle => {
    const same = open.filter((b) => (b.from > today ? b.from : "") === start);
    if (start && same.length === 1) return same[0];
    return { ...same[0], id: `single-${start}`, title: groups.length || weekly.length ? "Enkeltoppgaver" : "Oppgaver", tasks: same.flatMap((b) => b.tasks) };
  });

  const bundles: Bundle[] = [
    ...groups.map((g): Bundle => ({ id: g.id, href: `${base}/${g.id}`, emoji: g.emoji, title: g.title, hidden: !g.published, ...windowOf(g), tasks: g.sidequest_tasks })),
    ...weekly.map(bundle),
    ...shared,
  ];
  const isActive = (b: Bundle) => b.from <= today && today <= b.to;
  return {
    ongoing: bundles.filter(isActive).map((b) => ongoingItem(b, completions, workouts, today)),
    stops: [
      ...bundles.filter((b) => !isActive(b)).map((b) => periodStop(b, completions, today)),
      ...once.filter((t) => t.ends_on).map((t) => deadlineStop(bundle(t), completions, today)),
    ],
  };
}

function ongoingItem({ tasks, from, to, ...b }: Bundle, completions: Done[], workouts: SimpleWorkout[], today: string): OngoingItem {
  const summary = summarizeTasks(tasks, completions);
  const item = { id: b.id, href: b.href, emoji: b.emoji, title: b.title, hidden: b.hidden, until: `til ${day(to)}`, summary: summary.text };
  const progress = tasks.filter((t) => repeatsWeekly(t.criteria)).map((t) => weeklyProgress(t.criteria, workouts, from, to, today, MAX_WEEKS));
  const current = progress.flatMap((p) => p.current ?? []);
  if (!current.length) return { ...item, share: summary.total ? summary.done / summary.total : 0, line: summary.text, weeks: null };

  const met = current.filter((c) => c.met).length;
  const line = met === current.length ? "Klart denne uka!"
    : current.length === 1 ? `${current[0].goals.map(goalText).join(" og ")} denne uka`
      : `${met} av ${current.length} ukesmål denne uka`;
  const metWeeks = progress.map((p) => new Set(p.weeks.filter((w) => w.met).map((w) => w.monday)));
  return {
    ...item, line,
    share: current.reduce((sum, c) => sum + c.share, 0) / current.length,
    weeks: weekMarks(from, to, today, (monday) => metWeeks.every((weeks) => weeks.has(monday))),
  };
}

function weekMarks(from: string, to: string, today: string, isMet: (monday: string) => boolean): OngoingItem["weeks"] {
  const first = mondayOf(from), thisWeek = mondayOf(today);
  const count = daysBetween(first, mondayOf(to)) / 7 + 1;
  if (count > MAX_WEEKS) return null;
  const marks = Array.from({ length: count }, (_, i): WeekMark => {
    const monday = addDays(first, 7 * i);
    const isNow = monday === thisWeek;
    const status = isMet(monday) ? "met" : isNow ? "now" : monday < thisWeek ? "missed" : "ahead";
    return { monday, status, isNow, startsMonth: i > 0 && monthOf(monday) !== monthOf(addDays(monday, -7)) };
  });
  return { marks, current: daysBetween(first, thisWeek) / 7 + 1 };
}

/** Noe som ikke har startet, står på startdatoen. Noe som er over, står på sluttdatoen. */
function periodStop(b: Bundle, completions: Done[], today: string): TaskStop {
  const { total, done, text } = summarizeTasks(b.tasks, completions);
  const upcoming = today < b.from;
  return {
    id: b.id, href: b.href, title: `${b.emoji} ${b.title}`, hidden: b.hidden,
    date: upcoming ? b.from : b.to,
    sub: upcoming ? `Starter · varer til ${day(b.to)}` : `Avsluttet · ${text}`,
    done: !upcoming && total > 0 && done === total,
  };
}

function deadlineStop(b: Bundle, completions: Done[], today: string): TaskStop {
  const done = completions.some((c) => c.task_id === b.id);
  const { points } = b.tasks[0];
  const deadline = today > b.to ? `Fristen var ${day(b.to)}` : today < b.from ? `Starter ${day(b.from)}, frist ${day(b.to)}` : `Frist ${day(b.to)}`;
  return { id: b.id, href: b.href, title: `${b.emoji} ${b.title}`, hidden: false, date: b.to, sub: `${done ? "Klart" : deadline} · ${points} poeng`, done };
}
