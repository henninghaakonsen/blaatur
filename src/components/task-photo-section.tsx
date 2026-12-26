import { TaskPhotos } from "@/components/task-photos";
import { photoHint, type TaskPhoto } from "@/lib/photo-rules";
import type { Task } from "@/lib/sidequests";

/** Bilder på én oppgave: hva som mangler, og bildene. */
export function TaskPhotoSection({ task, photos, userId, isOrganizer, done }: {
  task: Task; photos: TaskPhoto[]; userId: string; isOrganizer: boolean; done: boolean;
}) {
  const hint = photoHint(task, done, photos.some((p) => p.user_id === userId));
  return (
    <div className="mt-1">
      {hint && <p className="text-xs font-semibold text-fjord-700">{hint}</p>}
      <TaskPhotos taskId={task.id} taskTitle={task.title} photos={photos} userId={userId} isOrganizer={isOrganizer} />
    </div>
  );
}
