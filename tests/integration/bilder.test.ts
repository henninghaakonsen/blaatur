// Bilder på oppgaver: hvem som ser og sletter dem, bildekravet, og at filene til slettede bilder havner i slettekøen.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, startTestDb, type TestDb } from "./db";

let db: TestDb;
let arr: string, dag: string, eva: string, fremmed: string, trip: string, code: string, sq: string;
let n = 0;

const newTask = async (extra: { rule?: string; required?: boolean; criteria?: object; sidequest?: string } = {}) =>
  (await db.admin.query("insert into sidequest_tasks (sidequest_id, title, points, rule, criteria, photo_required) values ($1, 'Oppgave', 2, $2, $3, $4) returning id",
    [extra.sidequest ?? sq, extra.rule ?? "manual", extra.criteria ?? {}, extra.required ?? false])).rows[0].id as string;
/** Som serveren: service role lagrer raden etter at filen er lastet opp. */
const addPhoto = async (task: string, user: string) => {
  const path = `${trip}/${task}/${user}/${++n}.jpg`;
  const { rows } = await db.admin.query("insert into task_photos (task_id, user_id, path) values ($1, $2, $3) returning id", [task, user, path]);
  return { id: rows[0].id as string, path };
};
const visible = (task: string, user: string) => asUser(db, user, async (q) => (await q("select id from task_photos where task_id = $1", [task])).rows.length);
const deletePhoto = (id: string, user: string) => asUser(db, user, async (q) => (await q("delete from task_photos where id = $1", [id])).rowCount);
const tick = (task: string, user: string) => asUser(db, user, (q) => q("insert into task_completions (task_id, user_id, source) values ($1, $2, 'manual')", [task, user]));
const done = async (task: string) => (await db.admin.query("select user_id from task_completions where task_id = $1 order by user_id", [task])).rows.map((r) => r.user_id);
const queued = async (path: string) => (await db.admin.query("select 1 from photo_deletions where path = $1", [path])).rows.length === 1;
const run = (user: string) => db.admin.query("insert into workouts (user_id, source, sport_type, distance_m, started_at) values ($1, 'manual', 'Run', 6000, now())", [user]);

beforeAll(async () => {
  db = await startTestDb();
  [arr, dag, eva, fremmed] = [await createUser(db, "Anne"), await createUser(db, "Dag"), await createUser(db, "Eva"), await createUser(db, "Frida")];
  trip = await asUser(db, arr, async (q) => (await q("select create_trip('Tur', '2027-09-16', '2027-09-19') as id")).rows[0].id);
  code = (await db.admin.query("select code from trip_invites where trip_id = $1", [trip])).rows[0].code;
  for (const u of [dag, eva]) await asUser(db, u, (q) => q("select join_trip($1)", [code]));
  sq = (await db.admin.query("insert into sidequests (trip_id, title, starts_on, ends_on) values ($1, 'SQ', current_date - 7, current_date + 7) returning id", [trip])).rows[0].id;
});
afterAll(async () => { await db?.stop(); });

describe("tilgang", () => {
  it("bøtta er privat og tar bare imot JPEG", async () => {
    const { rows } = await db.admin.query("select public, allowed_mime_types from storage.buckets where id = 'task-photos'");
    expect(rows).toEqual([{ public: false, allowed_mime_types: ["image/jpeg"] }]);
  });

  it("alle på turen ser bildet, men ikke en utenfor", async () => {
    const task = await newTask();
    await addPhoto(task, dag);
    expect(await Promise.all([arr, dag, eva, fremmed].map((u) => visible(task, u)))).toEqual([1, 1, 1, 0]);
  });

  it("bilder i en skjult sidequest vises bare for arrangøren og den som tok dem", async () => {
    const hidden = (await db.admin.query("insert into sidequests (trip_id, title, published) values ($1, 'Skjult', false) returning id", [trip])).rows[0].id;
    const task = await newTask({ sidequest: hidden });
    await addPhoto(task, dag);
    expect(await Promise.all([arr, dag, eva].map((u) => visible(task, u)))).toEqual([1, 1, 0]);
  });

  it("ingen kan lagre rader utenom serveren, eller se slettekøen", async () => {
    const task = await newTask({ required: true });
    await expect(asUser(db, dag, (q) => q("insert into task_photos (task_id, user_id, path) values ($1, $2, 'juks.jpg')", [task, dag]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, dag, (q) => q("select * from photo_deletions"))).rejects.toThrow(/permission denied/);
  });

  it("man sletter egne bilder, arrangøren alle, og filen havner i slettekøen", async () => {
    const task = await newTask();
    const [first, second] = [await addPhoto(task, dag), await addPhoto(task, dag)];
    expect(await deletePhoto(first.id, eva)).toBe(0);
    expect(await deletePhoto(first.id, fremmed)).toBe(0);
    expect(await queued(first.path)).toBe(false);
    expect(await deletePhoto(first.id, dag)).toBe(1);
    expect(await deletePhoto(second.id, arr)).toBe(1);
    expect([await queued(first.path), await queued(second.path)]).toEqual([true, true]);
  });
});

describe("bildekrav", () => {
  it("et valgfritt bilde godkjenner ikke oppgaven og hindrer ikke avkrysning", async () => {
    const task = await newTask();
    await addPhoto(task, dag);
    expect(await done(task)).toEqual([]);
    await tick(task, eva);
    expect(await done(task)).toEqual([eva]);
  });

  it("med krav avvises avkrysning uten bilde, og bildet godkjenner oppgaven", async () => {
    const task = await newTask({ required: true });
    await expect(tick(task, dag)).rejects.toThrow(/Legg til et bilde/);
    await addPhoto(task, dag);
    expect(await done(task)).toEqual([dag]);
    await expect(tick(task, eva)).rejects.toThrow(/Legg til et bilde/); // andres bilde teller ikke
  });

  it("godkjenningen faller bort først når det siste bildet er slettet", async () => {
    const task = await newTask({ required: true });
    const [first, second] = [await addPhoto(task, dag), await addPhoto(task, dag)];
    await deletePhoto(first.id, dag);
    expect(await done(task)).toEqual([dag]);
    await deletePhoto(second.id, arr);
    expect(await done(task)).toEqual([]);
  });

  it("en treningsoppgave trenger både økt og bilde, uansett rekkefølge", async () => {
    const task = await newTask({ rule: "workout", required: true, criteria: { sports: ["Run"], min_km: 5 } });
    await run(dag);
    expect(await done(task)).toEqual([]);
    await addPhoto(task, eva);
    expect(await done(task)).toEqual([]);
    await addPhoto(task, dag);
    await run(eva);
    expect(await done(task)).toEqual([dag, eva].sort());
  });

  it("når kravet slås på, beholder de som alt er godkjent, poengene, og når det slås av, teller økter uten bilde", async () => {
    const setRequired = (task: string, on: boolean) => asUser(db, arr, (q) => q("update sidequest_tasks set photo_required = $2 where id = $1", [task, on]));
    const manual = await newTask();
    await tick(manual, dag);
    await setRequired(manual, true);
    expect(await done(manual)).toEqual([dag]);

    const workout = await newTask({ rule: "workout", required: true, criteria: { sports: ["Run"], min_km: 5 } });
    await run(dag);
    expect(await done(workout)).toEqual([]);
    await setRequired(workout, false);
    expect(await done(workout)).toContain(dag);
  });
});

describe("opprydding", () => {
  it("filene slettes når oppgaven, medlemskapet, kontoen eller turen forsvinner", async () => {
    const task = await newTask();
    const byTask = await addPhoto(task, dag);
    await asUser(db, arr, (q) => q("delete from sidequest_tasks where id = $1", [task]));
    expect(await queued(byTask.path)).toBe(true);

    const other = await newTask({ required: true });
    const byMember = await addPhoto(other, eva);
    await asUser(db, eva, (q) => q("delete from trip_members where trip_id = $1 and user_id = $2", [trip, eva]));
    expect(await queued(byMember.path)).toBe(true);

    const byAccount = await addPhoto(other, dag);
    const byTrip = await addPhoto(other, arr);
    await db.admin.query("delete from auth.users where id = $1", [dag]);
    expect(await queued(byAccount.path)).toBe(true);
    expect(await queued(byTrip.path)).toBe(false);
    await db.admin.query("delete from trips where id = $1", [trip]);
    expect(await queued(byTrip.path)).toBe(true);
  });
});
