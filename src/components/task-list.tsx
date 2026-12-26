import Link from "next/link";
import { toggleTask } from "@/app/tur/[id]/actions";
import { SubmitButton } from "@/components/pending";
import { TaskPhotoSection } from "@/components/task-photo-section";
import { Avatar } from "@/components/ui";
import type { TaskPhoto } from "@/lib/photo-rules";
import { dateNote } from "@/lib/sidequests";
import { describeCriteria } from "@/lib/task-rules";
import type { TaskCompletion, TaskItem } from "@/lib/trip-tasks";

export type TaskListContext = {
  tripId: string; userId: string; isOrganizer: boolean; today: string;
  completions: TaskCompletion[]; photos: TaskPhoto[];
};

export const EditLink = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} aria-label={`Endre ${label}`} className="-my-2.5 inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-fjord-700">Endre</Link>
);
export const taskEditHref = (tripId: string, taskId: string) => `/tur/${tripId}/sidequests/oppgave/${taskId}`;

/** Engangsoppgaver, med de uferdige først. `compact` er oversikten over en gruppe: bilder og hvem som har klart hva, står på gruppens side. */
export function TaskList({ tasks, context, compact = false }: { tasks: TaskItem[]; context: TaskListContext; compact?: boolean }) {
  const mine = new Set(context.completions.filter((c) => c.user_id === context.userId).map((c) => c.task_id));
  const ordered = [...tasks.filter((t) => !mine.has(t.id)), ...tasks.filter((t) => mine.has(t.id))];
  return (
    <ul className="flex flex-col divide-y divide-fjord-100">
      {ordered.map((t) => <TaskRow key={t.id} task={t} done={mine.has(t.id)} context={context} compact={compact} />)}
    </ul>
  );
}

function TaskRow({ task: t, done, context, compact }: { task: TaskItem; done: boolean; context: TaskListContext; compact: boolean }) {
  const { tripId, userId, isOrganizer, today } = context;
  const photos = context.photos.filter((p) => p.task_id === t.id);
  const others = context.completions.filter((c) => c.task_id === t.id && c.user_id !== userId);
  const started = today >= t.window.from;
  const note = dateNote(t.window, t.sidequest_id ? null : t.ends_on, today);
  const how = t.rule === "workout" ? `⚡ Løses automatisk: ${describeCriteria(t.criteria)}` : t.photo_required ? "📷 Bilde påkrevd" : "Kryss av selv når du har gjort det";
  return (
    <li className="flex items-start gap-3 py-3.5">
      <Tick task={t} done={done} canTick={started && !(t.photo_required && !photos.some((p) => p.user_id === userId))} />
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${done ? "text-slate-600" : ""}`}>{t.title}</p>
        {!compact && t.description && <p className="text-sm text-slate-700">{t.description}</p>}
        <p className="text-xs text-slate-600">{how}</p>
        {note && <p className="text-xs font-semibold">{note}</p>}
        {isOrganizer && !t.window.published && !t.sidequest_id && <span className="chip mt-1.5 bg-slate-100 text-slate-600">Skjult for deltakerne</span>}
        {/* Et bilde kan godkjenne oppgaven, så det kan først legges til når oppgaven har startet. */}
        {!compact && started && <TaskPhotoSection task={t} photos={photos} userId={userId} isOrganizer={isOrganizer} done={done} />}
        {!compact && others.length > 0 && (
          <div className="mt-1.5 flex items-center gap-1">
            <div className="flex -space-x-2">{others.slice(0, 5).map((c) => <Avatar key={c.user_id} name={c.profiles.display_name} url={c.profiles.avatar_url} size={22} />)}</div>
            <span className="text-xs text-slate-600">{others.length === 1 ? `${others[0].profiles.display_name.split(" ")[0]} har klart den` : `${others.length} andre har klart den`}</span>
          </div>
        )}
      </div>
      <span className="shrink-0 pt-0.5 text-sm font-semibold text-slate-600">{t.points} p</span>
      {isOrganizer && <EditLink href={taskEditHref(tripId, t.id)} label={t.title} />}
    </li>
  );
}

function Tick({ task: t, done, canTick }: { task: TaskItem; done: boolean; canTick: boolean }) {
  const look = `mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-fjord-600 text-white" : "bg-white ring-2 ring-inset ring-slate-400"}`;
  if (t.rule === "manual" && (done || canTick)) {
    return (
      <form action={toggleTask.bind(null, t.id, done)}>
        <SubmitButton icon className={`hit ${look}`} aria-label={`${done ? "Angre" : "Kryss av"} ${t.title}`}>{done ? "✓" : ""}</SubmitButton>
      </form>
    );
  }
  return <span className={look}><span aria-hidden>{done ? "✓" : t.rule === "workout" ? "⚡" : t.photo_required ? "📷" : ""}</span><span className="sr-only">{done ? "Klart" : "Ikke klart"}</span></span>;
}
