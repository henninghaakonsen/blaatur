// Oppgaver uten gruppe: hvem som ser dem, egne datoer, flytting inn og ut av grupper, og den samlede poenglista.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, startTestDb, type TestDb } from "./db";

let db: TestDb;
let arr: string, dag: string, fremmed: string, trip: string, annenTur: string;

const group = async (tripId = trip, published = true, from = "2027-01-01", to: string | null = null) => (await db.admin.query(
  "insert into sidequests (trip_id, title, starts_on, ends_on, published) values ($1, 'Gruppe', $2, $3, $4) returning id", [tripId, from, to, published])).rows[0].id as string;
type Extra = { sidequest?: string | null; from?: string; to?: string | null; published?: boolean; rule?: string; criteria?: object; points?: number };
const task = async (x: Extra = {}) => (await db.admin.query(
  `insert into sidequest_tasks (trip_id, sidequest_id, title, points, rule, criteria, starts_on, ends_on, published)
   values ($1, $2, 'Oppgave', $3, $4, $5, $6, $7, $8) returning id`,
  [trip, x.sidequest ?? null, x.points ?? 1, x.rule ?? "manual", x.criteria ?? {}, x.from ?? "2027-01-01", x.to ?? null, x.published ?? true])).rows[0].id as string;
const sees = (user: string, id: string, headers = {}) => asUser(db, user, async (q) => (await q("select 1 from sidequest_tasks where id = $1", [id])).rows.length === 1, headers);
const tick = (user: string, id: string) => asUser(db, user, (q) => q("insert into task_completions (task_id, user_id, source) values ($1, $2, 'manual')", [id, user]));
const isDone = async (user: string, id: string) => (await db.admin.query("select 1 from task_completions where task_id = $1 and user_id = $2", [id, user])).rows.length === 1;
const workout = (user: string, at: string, km = 6) => db.admin.query(
  "insert into workouts (user_id, source, sport_type, distance_m, moving_time_s, started_at) values ($1, 'manual', 'Run', $2, 1800, $3)", [user, km * 1000, at]);
const points = (user: string, of: string) => asUser(db, user, async (q) => Number((await q("select points from trip_points($1) where user_id = $2", [trip, of])).rows[0]?.points));

beforeAll(async () => {
  db = await startTestDb();
  [arr, dag, fremmed] = [await createUser(db, "Anne"), await createUser(db, "Dag"), await createUser(db, "Frida")];
  const newTrip = (user: string) => asUser(db, user, async (q) => (await q("select create_trip('Tur', '2027-09-16', '2027-09-19') as id")).rows[0].id as string);
  [trip, annenTur] = [await newTrip(arr), await newTrip(fremmed)];
  const { code } = (await db.admin.query("select code from trip_invites where trip_id = $1", [trip])).rows[0];
  await asUser(db, dag, (q) => q("select join_trip($1)", [code]));
});
afterAll(async () => { await db?.stop(); });

describe("tilgang", () => {
  it("deltakere ser synlige enkeltoppgaver, og bare arrangøren ser skjulte", async () => {
    const [open, hidden] = [await task(), await task({ published: false })];
    expect(await Promise.all([arr, dag, fremmed].map((u) => sees(u, open)))).toEqual([true, true, false]);
    expect(await Promise.all([arr, dag, fremmed].map((u) => sees(u, hidden)))).toEqual([true, false, false]);
    expect(await sees(arr, hidden, { "x-view-as-participant": trip })).toBe(false);
  });

  it("i en gruppe er det gruppen som bestemmer synligheten", async () => {
    expect(await sees(dag, await task({ sidequest: await group(trip, false), published: true }))).toBe(false);
    expect(await sees(dag, await task({ sidequest: await group(trip, true), published: false }))).toBe(true);
  });

  it("deltakere krysser av synlige enkeltoppgaver, men ikke skjulte", async () => {
    const open = await task();
    await tick(dag, open);
    expect(await isDone(dag, open)).toBe(true);
    await expect(tick(dag, await task({ published: false }))).rejects.toThrow(/row-level security/);
    await expect(tick(fremmed, open)).rejects.toThrow(/row-level security/);
  });

  it("bare arrangøren på turen kan lage, endre og flytte oppgaver", async () => {
    const add = (user: string, tripId: string, sidequest: string | null = null) => asUser(db, user, (q) =>
      q("insert into sidequest_tasks (trip_id, sidequest_id, title, starts_on) values ($1, $2, 'Ny', '2027-01-01')", [tripId, sidequest]));
    await add(arr, trip);
    await expect(add(dag, trip)).rejects.toThrow(/row-level security/);
    await expect(add(arr, annenTur)).rejects.toThrow(/row-level security/);
    // Turen følger gruppen, så man slipper ikke inn på en annen tur ved å oppgi sin egen.
    const theirs = await group(annenTur);
    await expect(add(arr, trip, theirs)).rejects.toThrow(/row-level security/);
    const mine = await task();
    await expect(asUser(db, arr, (q) => q("update sidequest_tasks set sidequest_id = $2 where id = $1", [mine, theirs]))).rejects.toThrow(/annen tur/);
    expect(await asUser(db, dag, async (q) => (await q("update sidequest_tasks set points = 99 where id = $1", [mine])).rowCount)).toBe(0);
  });

  it("grupper og oppgaver kan ikke flyttes til en annen tur, heller ikke av en som arrangerer begge", async () => {
    await expect(db.admin.query("update sidequests set trip_id = $2 where id = $1", [await group(), annenTur])).rejects.toThrow(/annen tur/);
    await expect(db.admin.query("update sidequest_tasks set trip_id = $2 where id = $1", [await task(), annenTur])).rejects.toThrow(/annen tur/);
  });

  it("kode som ikke kjenner trip_id, kan fortsatt lage oppgaver i en gruppe", async () => {
    const sq = await group();
    const { rows } = await asUser(db, arr, (q) => q("insert into sidequest_tasks (sidequest_id, title) values ($1, 'Gammel') returning trip_id", [sq]));
    expect(rows[0].trip_id).toBe(trip);
  });
});

describe("datoer", () => {
  it("en enkeltoppgave må ha startdato, og kan ikke slutte før den starter", async () => {
    const add = (from: string | null, to: string | null) => db.admin.query(
      "insert into sidequest_tasks (trip_id, title, starts_on, ends_on) values ($1, 'X', $2, $3)", [trip, from, to]);
    await expect(add(null, null)).rejects.toThrow(/sidequest_tasks_dates_valid/);
    await expect(add("2027-02-02", "2027-02-01")).rejects.toThrow(/sidequest_tasks_dates_valid/);
  });

  it("økter løser en enkeltoppgave bare i oppgavens periode, i norsk tid", async () => {
    const id = await task({ rule: "workout", criteria: { min_km: 5 }, from: "2027-02-01", to: "2027-02-28" });
    await workout(dag, "2027-01-31T22:30:00Z"); // 31. januar i Norge
    expect(await isDone(dag, id)).toBe(false);
    await workout(dag, "2027-01-31T23:30:00Z"); // 1. februar i Norge
    expect(await isDone(dag, id)).toBe(true);
    await db.admin.query("update sidequest_tasks set starts_on = '2027-02-02' where id = $1", [id]);
    expect(await isDone(dag, id)).toBe(false);
  });

  it("uten sluttdato varer den til dagen før turen", async () => {
    const id = await task({ rule: "workout", criteria: { sports: ["Run"], min_km: 20 }, from: "2027-08-01" });
    await workout(dag, "2027-09-16T10:00:00Z", 21);
    expect(await isDone(dag, id)).toBe(false);
    await workout(dag, "2027-09-15T10:00:00Z", 21);
    expect(await isDone(dag, id)).toBe(true);
  });

  it("flyttes oppgaven inn i eller ut av en gruppe, gjelder de nye datoene, og avkrysninger beholdes", async () => {
    const march = await group(trip, true, "2027-03-01", "2027-03-31");
    const auto = await task({ rule: "workout", criteria: { min_km: 30 }, from: "2027-05-01" });
    await workout(dag, "2027-03-10T10:00:00Z", 31);
    const move = (id: string, to: string | null) => asUser(db, arr, (q) => q("update sidequest_tasks set sidequest_id = $2 where id = $1", [id, to]));
    expect(await isDone(dag, auto)).toBe(false);
    await move(auto, march);
    expect(await isDone(dag, auto)).toBe(true);
    await move(auto, null);
    expect(await isDone(dag, auto)).toBe(false);

    const manual = await task();
    await tick(dag, manual);
    await move(manual, march);
    expect(await isDone(dag, manual)).toBe(true);
  });
});

describe("topplister", () => {
  it("samler poeng fra enkeltoppgaver og grupper, uten skjulte oppgaver, likt for arrangør og deltaker", async () => {
    await db.admin.query("delete from sidequest_tasks where trip_id = $1", [trip]);
    const ticked = [await task({ points: 2 }), await task({ points: 3, sidequest: await group() })];
    const hidden = [await task({ points: 10, published: false }), await task({ points: 20, sidequest: await group(trip, false) })];
    for (const id of [...ticked, ...hidden]) await db.admin.query("insert into task_completions (task_id, user_id, source) values ($1, $2, 'manual')", [id, dag]);
    expect([await points(dag, dag), await points(arr, dag), await points(arr, arr)]).toEqual([5, 5, 0]);
    expect((await asUser(db, fremmed, (q) => q("select * from trip_points($1)", [trip]))).rows).toEqual([]);
  });

  it("km-lista teller hele dager i perioden, og er tom for andre enn turen", async () => {
    await db.admin.query("delete from workouts where user_id = $1", [dag]);
    await workout(dag, "2027-04-01T10:00:00Z", 5);
    await workout(dag, "2027-04-30T20:00:00Z", 7);
    await workout(dag, "2027-04-30T22:30:00Z", 100); // 1. mai i Norge
    const list = (user: string) => asUser(db, user, async (q) => (await q("select display_name, distance_m from trip_distance($1, '2027-04-01', '2027-04-30')", [trip])).rows.map((r) => [r.display_name, Number(r.distance_m)]));
    expect(await list(arr)).toEqual([["Dag", 12000], ["Anne", 0]]);
    expect(await list(fremmed)).toEqual([]);
  });
});

describe("sletting", () => {
  it("bilder på enkeltoppgaver slettes når noen forlater turen, og oppgavene når turen slettes", async () => {
    const id = await task();
    await db.admin.query("insert into task_photos (task_id, user_id, path) values ($1, $2, 'enkelt.jpg')", [id, dag]);
    await asUser(db, dag, (q) => q("delete from trip_members where trip_id = $1 and user_id = $2", [trip, dag]));
    expect((await db.admin.query("select 1 from photo_deletions where path = 'enkelt.jpg'")).rows).toHaveLength(1);
    await db.admin.query("delete from trips where id = $1", [trip]);
    expect((await db.admin.query("select 1 from sidequest_tasks where id = $1", [id])).rows).toEqual([]);
  });
});
