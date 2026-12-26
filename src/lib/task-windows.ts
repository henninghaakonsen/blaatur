import "server-only";
import type { createAdminClient } from "@/lib/supabase/server";
import { createLogger } from "@/lib/log";
import { taskWindow, type Sidequest, type Task } from "@/lib/sidequests";

type Row = Pick<Task, "rule" | "starts_on" | "ends_on" | "published"> & { sidequests: Pick<Sidequest, "starts_on" | "ends_on" | "published"> | null };

/** Når oppgavene på en tur gjelder. For webhook og cron, som ikke har en innlogget bruker. */
export async function loadTaskWindows(admin: ReturnType<typeof createAdminClient>, tripId: string, tripStartsOn: string) {
  const { data, error } = await admin.from("sidequest_tasks").select("rule, starts_on, ends_on, published, sidequests(starts_on, ends_on, published)")
    .eq("trip_id", tripId).returns<Row[]>();
  if (error) createLogger("trip").error({ err: error, tripId }, "Kunne ikke lese oppgavene på turen");
  return (data ?? []).map((t) => ({ rule: t.rule, window: taskWindow(t, t.sidequests, tripStartsOn) }));
}
