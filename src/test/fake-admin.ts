// Liten Supabase-etterligning i minnet for enhetstestene. Støtter bare det testene trenger.
type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export function fakeAdmin(tables: Tables) {
  return {
    from(name: string) {
      const filters: ((r: Row) => boolean)[] = [];
      let run = (rows: Row[]): Row[] => rows;
      let max = Infinity;
      const exec = () => run((tables[name] ?? []).filter((r) => filters.every((f) => f(r)))).slice(0, max).map((r) => ({ ...r }));
      const query = {
        select: () => query,
        returns: () => query,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return query; },
        in: (k: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[k])); return query; },
        lt: (k: string, v: string) => { filters.push((r) => String(r[k]) < v); return query; },
        order: (k: string) => { run = (rows) => [...rows].sort((a, b) => String(a[k]).localeCompare(String(b[k]))); return query; },
        limit: (n: number) => { max = n; return query; },
        update: (patch: Row) => {
          run = (hit) => { tables[name] = tables[name].map((r) => (hit.includes(r) ? { ...r, ...patch } : r)); return hit; };
          return query;
        },
        delete: () => {
          run = (hit) => { tables[name] = tables[name].filter((r) => !hit.includes(r)); return hit; };
          return query;
        },
        upsert: async (input: Row | Row[], opts?: { onConflict: string }) => {
          const key = opts?.onConflict ?? "user_id";
          const rows = [input].flat();
          tables[name] = [...(tables[name] ?? []).filter((r) => !rows.some((n) => n[key] === r[key])), ...rows];
          return { data: null, error: null };
        },
        maybeSingle: async () => ({ data: exec()[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: exec(), error: null }).then(resolve),
      };
      return query;
    },
  };
}
