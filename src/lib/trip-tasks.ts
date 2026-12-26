import "server-only";
import type { requireUser } from "@/lib/trip";
import type { TaskPhoto } from "@/lib/photo-rules";
import { taskWindow, type Completion, type Sidequest, type Task, type TaskWindow } from "@/lib/sidequests";
import type { SimpleWorkout } from "@/lib/task-rules";
import { weeksHistoryStart } from "@/lib/weekly-progress";

export type TaskItem = Task & { window: TaskWindow };
export type TaskCompletion = Completion & { profiles: { display_name: string; avatar_url: string | null } };
export type Group = Sidequest & { tasks: TaskItem[] };

type Client = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** Alle oppgavene brukeren ser på turen (RLS), delt i grupper og enkeltoppgaver, med avkrysninger, bilder og egne økter. */
export async function loadTripTasks(supabase: Client, { tripId, tripStartsOn, userId, today }: { tripId: string; tripStartsOn: string; userId: string; today: string }) {
  const [sidequests, tasks, completions, photos, workouts] = await Promise.all([
    supabase.from("sidequests").select("*").eq("trip_id", tripId).order("sort").order("created_at").returns<Sidequest[]>(),
    supabase.from("sidequest_tasks").select("*").eq("trip_id", tripId).order("sort").order("created_at").returns<Task[]>(),
    supabase.from("task_completions").select("task_id, user_id, source, periods, profiles(display_name, avatar_url), sidequest_tasks!inner(trip_id)")
      .eq("sidequest_tasks.trip_id", tripId).returns<TaskCompletion[]>(),
    supabase.from("task_photos").select("id, task_id, user_id, created_at, profiles(display_name), sidequest_tasks!inner(trip_id)")
      .eq("sidequest_tasks.trip_id", tripId).order("created_at").returns<TaskPhoto[]>(),
    // Egne økter i ukene som vises for ukesmål. +02:00 er tidligst mulige midnatt i Norge, og weeklyProgress plasserer øktene i riktig uke.
    supabase.from("workouts").select("sport_type, distance_m, moving_time_s, started_at").eq("user_id", userId)
      .gte("started_at", `${weeksHistoryStart(today)}T00:00:00+02:00`).returns<SimpleWorkout[]>(),
  ]);
  const byId = new Map((sidequests.data ?? []).map((g) => [g.id, g]));
  const items: TaskItem[] = (tasks.data ?? []).map((t) => ({ ...t, window: taskWindow(t, t.sidequest_id ? byId.get(t.sidequest_id) : null, tripStartsOn) }));
  return {
    items,
    single: items.filter((t) => !t.sidequest_id),
    groups: (sidequests.data ?? []).map((g): Group => ({ ...g, tasks: items.filter((t) => t.sidequest_id === g.id) })),
    completions: completions.data ?? [],
    photos: photos.data ?? [],
    workouts: workouts.data ?? [],
  };
}
export type TripTasks = Awaited<ReturnType<typeof loadTripTasks>>;
