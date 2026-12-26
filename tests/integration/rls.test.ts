// Integrasjonstester for tilgangsreglene (RLS), rollene og migreringene, mot ekte Postgres.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, runMigrations, startTestDb, type TestDb } from "./db";

let db: TestDb;
let arr: string, delt: string, fremmed: string, trip: string, code: string;

beforeAll(async () => {
  db = await startTestDb();
  arr = await createUser(db, "Arrangør Anne");
  delt = await createUser(db, "Deltaker Dag");
  fremmed = await createUser(db, "Fremmed Frida");

  trip = await asUser(db, arr, async (q) => {
    const { rows } = await q("select create_trip('Hemmelig tur', '2027-09-16', '2027-09-19') as id");
    const id = rows[0].id as string;
    await q("insert into plan_items (trip_id, day, title) values ($1, '2027-09-16', 'Fly til Tromsø')", [id]);
    await q("insert into packing_items (trip_id, item, revealed) values ($1, 'Ullundertøy', true), ($1, 'Pass', false)", [id]);
    await q("insert into hints (trip_id, body, publish_at) values ($1, 'Ta med badetøy', now() - interval '1 day'), ($1, 'Nordlys', now() + interval '30 days')", [id]);
    return id;
  });
  code = (await db.admin.query("select code from trip_invites where trip_id = $1", [trip])).rows[0].code;
  await asUser(db, delt, (q) => q("select join_trip($1)", [code]));
});

afterAll(async () => {
  await db?.stop();
});

describe("migreringene", () => {
  it("kan kjøres en gang til uten feil (idempotente)", async () => {
    await expect(runMigrations(db.admin)).resolves.toBeUndefined();
  });
});

describe("hemmeligheter for deltakere", () => {
  it("deltakeren ser ikke planen", async () => {
    const { rows } = await asUser(db, delt, (q) => q("select * from plan_items where trip_id = $1", [trip]));
    expect(rows).toHaveLength(0);
  });

  it("arrangøren ser planen", async () => {
    const { rows } = await asUser(db, arr, (q) => q("select * from plan_items where trip_id = $1", [trip]));
    expect(rows).toHaveLength(1);
  });

  it("deltakeren ser bare avslørte pakkeliste-elementer", async () => {
    const { rows } = await asUser(db, delt, (q) => q("select item from packing_items where trip_id = $1", [trip]));
    expect(rows.map((r) => r.item)).toEqual(["Ullundertøy"]);
  });

  it("deltakeren ser bare publiserte hint", async () => {
    const { rows } = await asUser(db, delt, (q) => q("select body from hints where trip_id = $1", [trip]));
    expect(rows.map((r) => r.body)).toEqual(["Ta med badetøy"]);
  });

  it("deltakeren kan ikke legge inn planpunkter", async () => {
    await expect(asUser(db, delt, (q) => q("insert into plan_items (trip_id, day, title) values ($1, '2027-09-17', 'Snik')", [trip])))
      .rejects.toThrow(/row-level security/);
  });

  it("deltakeren ser ikke invitasjonskodene", async () => {
    const { rows } = await asUser(db, delt, (q) => q("select * from trip_invites where trip_id = $1", [trip]));
    expect(rows).toHaveLength(0);
  });

  it("en som ikke er med på turen, ser ingenting", async () => {
    const counts = await asUser(db, fremmed, async (q) => {
      const t = await q("select count(*)::int as n from trips where id = $1", [trip]);
      const m = await q("select count(*)::int as n from trip_members where trip_id = $1", [trip]);
      const h = await q("select count(*)::int as n from hints where trip_id = $1", [trip]);
      return [t.rows[0].n, m.rows[0].n, h.rows[0].n];
    });
    expect(counts).toEqual([0, 0, 0]);
  });
});

describe("roller", () => {
  it("alle blir med som deltaker via lenken, og en ugyldig kode avvises", async () => {
    const ny = await createUser(db, "Ny Nils");
    await expect(asUser(db, ny, (q) => q("select join_trip('finnesikke123')"))).rejects.toThrow(/ugyldig kode/);
    await asUser(db, ny, (q) => q("select join_trip($1)", [code]));
    const { rows } = await db.admin.query("select role from trip_members where trip_id = $1 and user_id = $2", [trip, ny]);
    expect(rows[0].role).toBe("participant");
  });

  it("en ny bruker som blir med via lenken, vises i Gjengen-lista for arrangøren", async () => {
    const ny = await createUser(db, "Lenke Lise");
    await db.admin.query("delete from profiles where id = $1", [ny]); // som om profil-triggeren ikke hadde kjørt
    await asUser(db, ny, (q) => q("select join_trip($1)", [code]));
    // Samme spørring som Gjengen-siden: trip_members med profiles.
    const { rows } = await asUser(db, arr, (q) => q(
      "select m.user_id, p.display_name from trip_members m left join profiles p on p.id = m.user_id where m.trip_id = $1", [trip]));
    expect(rows).toContainEqual({ user_id: ny, display_name: "Lenke Lise" });
  });

  it("en arrangør som bruker lenken igjen, forblir arrangør", async () => {
    await asUser(db, arr, (q) => q("select join_trip($1)", [code]));
    const { rows } = await db.admin.query("select role from trip_members where trip_id = $1 and user_id = $2", [trip, arr]);
    expect(rows[0].role).toBe("organizer");
  });

  it("en bruker uten profil (logget inn før migreringene) kan likevel opprette tur", async () => {
    const gammel = await createUser(db, "Gammel Gunnar");
    await db.admin.query("delete from profiles where id = $1", [gammel]);
    const id = await asUser(db, gammel, async (q) => (await q("select create_trip('Tur', '2027-12-01', '2027-12-02') as id")).rows[0].id);
    expect(id).toBeTruthy();
  });

  it("en deltaker kan ikke gjøre seg selv til arrangør", async () => {
    const { rowCount } = await asUser(db, delt, (q) =>
      q("update trip_members set role = 'organizer' where trip_id = $1 and user_id = $2", [trip, delt]));
    expect(rowCount).toBe(0);
  });

  it("siste arrangør kan ikke forlate turen eller bli deltaker", async () => {
    await expect(asUser(db, arr, (q) => q("delete from trip_members where trip_id = $1 and user_id = $2", [trip, arr])))
      .rejects.toThrow(/minst én arrangør/);
    await expect(asUser(db, arr, (q) => q("update trip_members set role = 'participant' where trip_id = $1 and user_id = $2", [trip, arr])))
      .rejects.toThrow(/minst én arrangør/);
  });

  it("arrangøren kan gjøre en deltaker til arrangør, og så gå ned selv", async () => {
    const t2 = await asUser(db, arr, async (q) => (await q("select create_trip('Tur 2', '2027-10-01', '2027-10-02') as id")).rows[0].id as string);
    const c2 = (await db.admin.query("select code from trip_invites where trip_id = $1", [t2])).rows[0].code;
    await asUser(db, delt, (q) => q("select join_trip($1)", [c2]));
    await asUser(db, arr, async (q) => {
      await q("update trip_members set role = 'organizer' where trip_id = $1 and user_id = $2", [t2, delt]);
      await q("update trip_members set role = 'participant' where trip_id = $1 and user_id = $2", [t2, arr]);
    });
    const { rows } = await db.admin.query("select user_id, role from trip_members where trip_id = $1 order by role", [t2]);
    expect(rows).toEqual([{ user_id: delt, role: "organizer" }, { user_id: arr, role: "participant" }]);
  });

  it("et medlemskap kan ikke flyttes til en annen person", async () => {
    await expect(asUser(db, arr, (q) => q("update trip_members set user_id = $1 where trip_id = $2 and user_id = $3", [arr, trip, delt])))
      .rejects.toThrow(/bare endre rollen/);
  });

  it("arrangøren kan lage ny deltakerlenke, og den gamle slutter å virke", async () => {
    const { rows } = await asUser(db, arr, (q) => q("select rotate_invite($1) as code", [trip]));
    expect(rows[0].code).toMatch(/^[0-9a-f]{12}$/);
    const ny = await createUser(db, "Sen Siri");
    await expect(asUser(db, ny, (q) => q("select join_trip($1)", [code]))).rejects.toThrow(/ugyldig kode/);
    code = rows[0].code;
  });
});

describe("trening og Strava-samtykke", () => {
  it("manuelle økter kan ikke ha Strava-id eller negativ distanse", async () => {
    await expect(asUser(db, delt, (q) => q("insert into workouts (user_id, source, strava_id, sport_type, started_at) values ($1, 'manual', 42, 'Run', now())", [delt])))
      .rejects.toThrow(/workouts_manual_no_strava_id/);
    await expect(asUser(db, delt, (q) => q("insert into workouts (user_id, source, sport_type, distance_m, started_at) values ($1, 'manual', 'Run', -5000, now())", [delt])))
      .rejects.toThrow(/workouts_sane_values/);
  });

  it("Strava-økter vises bare for andre når eieren deler dem", async () => {
    await db.admin.query("insert into workouts (user_id, source, strava_id, sport_type, distance_m, started_at) values ($1, 'strava', 1001, 'Run', 8000, now())", [delt]);
    const seen = () => asUser(db, arr, async (q) => (await q("select count(*)::int as n from workouts where user_id = $1 and source = 'strava'", [delt])).rows[0].n);
    expect(await seen()).toBe(0);
    await asUser(db, delt, (q) => q("update profiles set share_strava = true where id = $1", [delt]));
    expect(await seen()).toBe(1);
  });

  it("Strava-nøklene kan ikke leses av innloggede brukere", async () => {
    await db.admin.query("insert into strava_accounts (user_id, athlete_id, access_token, refresh_token, expires_at) values ($1, 7, 'a', 'r', now())", [delt]);
    const { rows } = await asUser(db, delt, (q) => q("select * from strava_accounts"));
    expect(rows).toHaveLength(0);
  });

  it("en oppgave som løses av økter, fullføres automatisk", async () => {
    const task = await asUser(db, arr, async (q) => {
      const sq = (await q("insert into sidequests (trip_id, title, starts_on, ends_on) values ($1, 'Kom i form', current_date - 7, current_date + 7) returning id", [trip])).rows[0].id;
      return (await q("insert into sidequest_tasks (sidequest_id, title, rule, criteria) values ($1, 'Løp 5 km', 'workout', '{\"sports\":[\"Run\"],\"min_km\":5}') returning id", [sq])).rows[0].id as string;
    });
    await asUser(db, arr, (q) => q("insert into workouts (user_id, source, sport_type, distance_m, started_at) values ($1, 'manual', 'Run', 6000, now())", [arr]));
    const { rows } = await db.admin.query("select user_id, source from task_completions where task_id = $1 order by user_id", [task]);
    // Arrangøren med manuell økt, og deltakeren med Strava-økta fra testen over.
    expect(rows).toEqual([{ user_id: arr, source: "workout" }, { user_id: delt, source: "workout" }].sort((a, b) => a.user_id.localeCompare(b.user_id)));
  });

  it("en oppgave med minutter til sammen teller alle aktiviteter likt", async () => {
    const task = await asUser(db, arr, async (q) => {
      const sq = (await q("insert into sidequests (trip_id, title, starts_on, ends_on) values ($1, 'Flest aktive minutter', current_date - 7, current_date + 7) returning id", [trip])).rows[0].id;
      return (await q("insert into sidequest_tasks (sidequest_id, title, rule, criteria) values ($1, '2 timer aktivitet', 'workout', '{\"sum_minutes\":120}') returning id", [sq])).rows[0].id as string;
    });
    const done = async () => (await db.admin.query("select user_id from task_completions where task_id = $1", [task])).rows.map((r) => r.user_id);
    const økt = (sport: string, min: number) => asUser(db, arr, (q) =>
      q("insert into workouts (user_id, source, sport_type, moving_time_s, started_at) values ($1, 'manual', $2, $3, now())", [arr, sport, min * 60]));

    await økt("Yoga", 60);
    expect(await done()).toEqual([]);
    await økt("Ride", 70);
    expect(await done()).toEqual([arr]);
  });

  it("et ukemål i minutter gir poeng for hver uke det nås, og en manuell oppgave kan ikke få flere uker", async () => {
    const { sq, task } = await asUser(db, arr, async (q) => {
      const sq = (await q("insert into sidequests (trip_id, title, starts_on, ends_on) values ($1, 'Aktive minutter hver uke', current_date - 21, current_date + 7) returning id", [trip])).rows[0].id as string;
      const task = (await q("insert into sidequest_tasks (sidequest_id, title, points, rule, criteria) values ($1, '150 min i uka', 2, 'workout', '{\"sum_minutes\":150,\"window\":\"week\",\"repeat\":true}') returning id", [sq])).rows[0].id as string;
      return { sq, task };
    });
    const økt = (daysAgo: number, min: number) => asUser(db, delt, (q) =>
      q("insert into workouts (user_id, source, sport_type, moving_time_s, started_at) values ($1, 'manual', 'Walk', $2, date_trunc('week', now()) - make_interval(days => $3) + interval '12 hours')", [delt, min * 60, daysAgo]));
    await økt(14, 160); // to uker før denne
    await økt(7, 100);  // forrige uke, for lite
    await økt(0, 150);  // denne uka

    const { rows } = await db.admin.query("select periods from task_completions where task_id = $1 and user_id = $2", [task, delt]);
    expect(rows).toEqual([{ periods: 2 }]);
    const points = await asUser(db, delt, async (q) => (await q("select points from sidequest_points($1) where user_id = $2", [sq, delt])).rows[0].points);
    expect(Number(points)).toBe(4);

    const manual = await asUser(db, arr, async (q) => (await q("insert into sidequest_tasks (sidequest_id, title) values ($1, 'Kryss av') returning id", [sq])).rows[0].id as string);
    await expect(asUser(db, delt, (q) => q("insert into task_completions (task_id, user_id, source, periods) values ($1, $2, 'manual', 99)", [manual, delt])))
      .rejects.toThrow(/task_completions_periods_valid/);
  });

  it("når arrangøren flytter datoene på en sidequest, regnes poengene ut på nytt", async () => {
    const { sq, task } = await asUser(db, arr, async (q) => {
      const sq = (await q("insert into sidequests (trip_id, title, starts_on) values ($1, 'Starter senere', '2026-12-28') returning id", [trip])).rows[0].id as string;
      const task = (await q("insert into sidequest_tasks (sidequest_id, title, rule, criteria) values ($1, 'Gå på ski', 'workout', '{\"sports\":[\"NordicSki\"]}') returning id", [sq])).rows[0].id as string;
      return { sq, task };
    });
    await asUser(db, delt, (q) => q("insert into workouts (user_id, source, sport_type, distance_m, started_at) values ($1, 'manual', 'NordicSki', 8000, '2026-12-25T10:00:00Z')", [delt]));
    const done = async () => (await db.admin.query("select user_id from task_completions where task_id = $1", [task])).rows.map((r) => r.user_id);
    const flytt = (user: string, from: string, to: string | null) =>
      asUser(db, user, async (q) => (await q("update sidequests set starts_on = $2, ends_on = $3 where id = $1", [sq, from, to])).rowCount);

    expect(await done()).toEqual([]);
    expect(await flytt(arr, "2026-12-25", null)).toBe(1);
    expect(await done()).toEqual([delt]);
    expect(await flytt(arr, "2026-12-20", "2026-12-24")).toBe(1);
    expect(await done()).toEqual([]);
    // En deltaker treffer ingen rader, så datoene står.
    expect(await flytt(delt, "2026-12-25", null)).toBe(0);
    expect(await done()).toEqual([]);
  });
});

describe("kontosletting", () => {
  it("frakobling av Strava fjerner poeng fra Strava-økter, men ikke fra manuelle økter", async () => {
    const bruker = await createUser(db, "Frakoblet Frode");
    await asUser(db, bruker, (q) => q("select join_trip($1)", [code]));
    const sq = (await db.admin.query("insert into sidequests (trip_id, title, starts_on, published) values ($1, 'Frakobling', '2027-01-01', true) returning id", [trip])).rows[0].id;
    const task = async (km: number) => (await db.admin.query(
      "insert into sidequest_tasks (sidequest_id, title, points, rule, criteria) values ($1, 'Løp', 10, 'workout', $2) returning id", [sq, { sum_km: km }])).rows[0].id as string;
    const [kort, lang] = [await task(5), await task(20)];
    await db.admin.query("insert into strava_accounts (user_id, athlete_id, access_token, refresh_token, expires_at) values ($1, 4242, 'a', 'r', now())", [bruker]);
    await db.admin.query(`insert into workouts (user_id, source, strava_id, sport_type, distance_m, started_at)
      values ($1, 'strava', 424201, 'Run', 15000, '2027-02-01'), ($1, 'manual', null, 'Run', 6000, '2027-02-02')`, [bruker]);
    const done = async () => (await db.admin.query("select task_id, uses_strava from task_completions where user_id = $1 order by uses_strava", [bruker])).rows;
    expect(await done()).toEqual([{ task_id: kort, uses_strava: false }, { task_id: lang, uses_strava: true }]);

    // Samme spørringer som forgetStrava() i src/lib/strava.ts.
    await db.admin.query("delete from workouts where user_id = $1 and source = 'strava'", [bruker]);
    await db.admin.query("delete from strava_accounts where user_id = $1", [bruker]);

    expect(await done()).toEqual([{ task_id: kort, uses_strava: false }]);
    expect((await db.admin.query("select source from workouts where user_id = $1", [bruker])).rows).toEqual([{ source: "manual" }]);
  });

  it("sletting av en deltaker fjerner medlemskap, økter, Strava-kobling, varsler og avkrysninger", async () => {
    const borte = await createUser(db, "Borte Bjørn");
    await asUser(db, borte, (q) => q("select join_trip($1)", [code]));
    await db.admin.query("insert into workouts (user_id, source, sport_type, moving_time_s, started_at) values ($1, 'manual', 'Run', 600, now())", [borte]);
    await db.admin.query("insert into strava_accounts (user_id, athlete_id, access_token, refresh_token, expires_at) values ($1, 99, 'a', 'r', now())", [borte]);
    await db.admin.query("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/x', 'p', 'a')", [borte]);

    await db.admin.query("delete from auth.users where id = $1", [borte]);

    for (const table of ["profiles", "trip_members", "workouts", "strava_accounts", "push_subscriptions", "task_completions"]) {
      const col = table === "profiles" ? "id" : "user_id";
      const { rows } = await db.admin.query(`select count(*)::int as n from ${table} where ${col} = $1`, [borte]);
      expect({ table, n: rows[0].n }).toEqual({ table, n: 0 });
    }
  });

  it("en bruker som har laget tur, plan og hint, kan slettes", async () => {
    const t3 = await asUser(db, fremmed, async (q) => {
      const id = (await q("select create_trip('Fridas tur', '2027-11-01', '2027-11-02') as id")).rows[0].id as string;
      await q("insert into plan_items (trip_id, day, title) values ($1, '2027-11-01', 'Middag')", [id]);
      await q("insert into hints (trip_id, body) values ($1, 'Hint')", [id]);
      return id;
    });
    await db.admin.query("delete from auth.users where id = $1", [fremmed]);
    const { rows } = await db.admin.query("select created_by from trips where id = $1", [t3]);
    expect(rows).toEqual([{ created_by: null }]);
  });
});
