import { setPhotoRequired } from "@/app/tur/[id]/actions";
import { SubmitButton } from "@/components/pending";
import { TaskPhotos } from "@/components/task-photos";
import { photoHint, type TaskPhoto } from "@/lib/photo-rules";
import type { Task } from "@/lib/sidequests";

/** Bilder på én oppgave: hva som mangler, bildene, og arrangørens valg om å kreve bilde. */
export function TaskPhotoSection({ task, photos, userId, isOrganizer, done }: {
  task: Task; photos: TaskPhoto[]; userId: string; isOrganizer: boolean; done: boolean;
}) {
  const hint = photoHint(task, done, photos.some((p) => p.user_id === userId));
  return (
    <div className="mt-1">
      {hint && <p className="text-xs font-semibold text-fjord-700">{hint}</p>}
      <TaskPhotos taskId={task.id} taskTitle={task.title} photos={photos} userId={userId} isOrganizer={isOrganizer} />
      {isOrganizer && (
        <form action={setPhotoRequired.bind(null, task.id, !task.photo_required)}>
          <SubmitButton className="min-h-11 text-xs font-semibold text-slate-600 underline underline-offset-2">{task.photo_required ? "Ikke krev bilde" : "Krev bilde"}</SubmitButton>
        </form>
      )}
    </div>
  );
}
