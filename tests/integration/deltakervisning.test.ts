// Deltakervisningen: en arrangør som slår den på, skal få nøyaktig de samme radene som en ekte deltaker, og ikke kunne endre
// noe som arrangør. Testen går gjennom alle tabellene i databasen, så nye tabeller blir med av seg selv.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PREVIEW_HEADER } from "@/lib/preview";
import { asUser, createUser, startTestDb, type Query, type TestDb } from "./db";

let db: TestDb;
let arr: string, medarr: string, dag: string, trip: string, otherTrip: string, sq: string;
let tables: string[];

const asParticipantView = <T>(fn: (q: Query) => Promise<T>, tripId = trip) => asUser(db, arr, fn, { [PREVIEW_HEADER]: tripId });
const titles = (q: Query) => q("select title from plan_items").then(({ rows }) => rows.map((r) => r.title));

/** Alle radene brukeren ser i en tabell, eller «ingen tilgang». */
const read = (table: string) => async (q: Query) => {
  try {
    return (await q(`select to_jsonb(t) as row from public.${table} t`)).rows.map((r) => JSON.stringify(r.row)).sort();
  } catch (e) {
    return (e as Error).message;
  }
};

beforeAll(async () => {
  db = await startTestDb();
  [arr, medarr, dag] = [await createUser(db, "Anne"), await createUser(db, "Mona"), await createUser(db, "Dag")];
  const newTrip = (name: string) => asUser(db, arr, async (q) => (await q("select create_trip($1, '2027-09-16', '2027-09-19') as id", [name])).rows[0].id as string);
  [trip, otherTrip] = [await newTrip("Tur"), await newTrip("Annen tur")];
  for (const [t, title] of [[trip, "Rafting"], [otherTrip, "Fisketur"]]) {
    await db.admin.query("insert into plan_items (trip_id, day, title) values ($1, '2027-09-16', $2)", [t, title]);
  }
  await db.admin.query("insert into trip_members (trip_id, user_id, role) values ($1, $2, 'organizer'), ($1, $3, 'participant'), ($4, $3, 'participant')", [trip, medarr, dag, otherTrip]);
  await db.admin.query("insert into packing_items (trip_id, item, revealed) values ($1, 'Ull', true), ($1, 'Pass', false)", [trip]);
  await db.admin.query("insert into hints (trip_id, body, publish_at) values ($1, 'Sluppet', now() - interval '1 day'), ($1, 'Kommer', now() + interval '9 days')", [trip]);
  await db.admin.query("insert into trip_budgets (trip_id, per_person_kr) values ($1, 5000)", [trip]);
  await db.admin.query("insert into budget_items (trip_id, title, amount_kr) values ($1, 'Hytte', 9000)", [trip]);
  await db.admin.query("insert into payment_info (trip_id, vipps_number, created_by) values ($1, '12345', $2)", [trip, medarr]);
  const { rows: [part] } = await db.admin.query("insert into payment_installments (trip_id, title, amount_kr, due_on) values ($1, 'Depositum', 500, '2027-03-01') returning id", [trip]);
  await db.admin.query("insert into installment_payments (installment_id, user_id) values ($1, $2)", [part.id, medarr]);
  await db.admin.query("insert into workouts (user_id, source, sport_type, distance_m, started_at) values ($1, 'manual', 'Run', 6000, now())", [medarr]);
  for (const [title, published] of [["Åpen", true], ["Skjult", false]] as const) {
    const { rows: [row] } = await db.admin.query("insert into sidequests (trip_id, title, published) values ($1, $2, $3) returning id", [trip, title, published]);
    if (published) sq = row.id;
    const { rows: [task] } = await db.admin.query("insert into sidequest_tasks (sidequest_id, title) values ($1, $2) returning id", [row.id, title]);
    await db.admin.query("insert into task_photos (task_id, user_id, path) values ($1, $2, $3)", [task.id, medarr, `${title}.jpg`]);
    await db.admin.query("insert into task_completions (task_id, user_id, source) values ($1, $2, 'manual')", [task.id, medarr]);
  }
  tables = (await db.admin.query("select tablename from pg_tables where schemaname = 'public' order by 1")).rows.map((r) => r.tablename);
});
afterAll(async () => { await db?.stop(); });

describe("deltakervisning", () => {
  it("gir de samme radene som en ekte deltaker får, i alle tabeller", async () => {
    const [seen, expected] = await Promise.all([asParticipantView, <T>(fn: (q: Query) => Promise<T>) => asUser(db, dag, fn)].map(async (as) => {
      const out: Record<string, unknown> = {};
      for (const table of tables) out[table] = await as(read(table));
      return out;
    }));
    // Arrangøren er fortsatt arrangør på den andre turen. Den testes for seg under.
    const without = (all: Record<string, unknown>) => Object.fromEntries(Object.entries(all).map(([table, rows]) => [table, Array.isArray(rows) ? rows.filter((r) => !r.includes(otherTrip)) : rows]));
    expect(without(seen)).toEqual(without(expected));
    expect(seen.packing_items).toHaveLength(1); // sikrer at sammenligningen ikke bare er tom mot tom
    expect(seen.hints).toHaveLength(1);
  });

  it("viser alt igjen når den er av, og påvirker ikke andre turer eller rollen", async () => {
    expect(await asUser(db, arr, titles)).toEqual(expect.arrayContaining(["Rafting", "Fisketur"]));
    expect(await asParticipantView(titles)).toEqual(["Fisketur"]);
    const { rows } = await db.admin.query("select role from trip_members where trip_id = $1 and user_id = $2", [trip, arr]);
    expect(rows).toEqual([{ role: "organizer" }]);
  });

  it("kan ikke endre noe som arrangør imens", async () => {
    await expect(asParticipantView((q) => q("insert into plan_items (trip_id, day, title) values ($1, '2027-09-17', 'Snik')", [trip]))).rejects.toThrow(/row-level security/);
    await expect(asParticipantView((q) => q("select rotate_invite($1)", [trip]))).rejects.toThrow(/kun arrangører/);
    expect(await asParticipantView(async (q) => (await q("update sidequests set title = 'Endret' where id = $1", [sq])).rowCount)).toBe(0);
  });

  it("gir ikke en deltaker flere rettigheter", async () => {
    for (const value of [trip, otherTrip, "", "tull"]) {
      expect(await asUser(db, dag, titles, { [PREVIEW_HEADER]: value })).toEqual([]);
    }
  });

  it("tåler at hodene mangler eller er tomme, slik de er utenfor PostgREST", async () => {
    const organizer = (setup?: string) => asUser(db, arr, async (q) => {
      if (setup !== undefined) await q("select set_config('request.headers', $1, true)", [setup]);
      return (await q("select is_trip_organizer($1) as yes", [trip])).rows[0].yes;
    });
    expect([await organizer(), await organizer("")]).toEqual([true, true]);
  });
});
