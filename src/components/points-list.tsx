import { Avatar, SectionTitle } from "@/components/ui";

export type PointsRow = { user_id: string; display_name: string; avatar_url: string | null; points: number; tasks_done: number };

export function PointsList({ rows, userId, sub }: { rows: PointsRow[]; userId: string; sub?: string }) {
  return (
    <section className="card">
      <SectionTitle title="Poengliste" sub={sub} />
      <ol className="flex flex-col gap-1">
        {rows.map((r, i) => (
          <li key={r.user_id} className={`flex items-center gap-3 rounded-2xl px-2 py-2 ${r.user_id === userId ? "bg-fjord-50" : ""}`}>
            <span className="w-6 text-center text-sm font-bold text-slate-600">{i < 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
            <Avatar name={r.display_name} url={r.avatar_url} size={34} />
            <span className={`min-w-0 flex-1 truncate ${r.user_id === userId ? "font-bold" : "font-medium"}`}>{r.display_name}</span>
            <span className="text-xs text-slate-600">{r.tasks_done} oppg.</span>
            <span className="w-14 text-right font-display font-bold">{r.points} p</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
