// Budsjett og betaling: hvem ser hva, hvem kan krysse av, og vern av det som er betalt.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser, createUser, runMigrations, startTestDb, type TestDb } from "./db";

let db: TestDb;
let arr: string, delt: string, annen: string, fremmed: string, trip: string, inst: string;

const markPaid = (by: string, user: string, installment = inst) => asUser(db, by, (q) =>
  q("insert into installment_payments (installment_id, user_id) values ($1, $2)", [installment, user]));

beforeAll(async () => {
  db = await startTestDb();
  arr = await createUser(db, "Betaling Arrangør");
  delt = await createUser(db, "Betaling Deltaker");
  annen = await createUser(db, "Betaling Annen");
  fremmed = await createUser(db, "Betaling Fremmed");
  trip = await asUser(db, arr, async (q) => (await q("select create_trip('Tur', '2027-09-16', '2027-09-19') as id")).rows[0].id as string);
  const code = (await db.admin.query("select code from trip_invites where trip_id = $1", [trip])).rows[0].code;
  for (const u of [delt, annen]) await asUser(db, u, (q) => q("select join_trip($1)", [code]));
  inst = await asUser(db, arr, async (q) => {
    await q("insert into budget_items (trip_id, title, amount_kr) values ($1, 'Fly til Tromsø', 12000)", [trip]);
    await q("insert into payment_info (trip_id, recipient, vipps_url) values ($1, 'Anne', 'https://qr.vipps.no/box/1')", [trip]);
    return (await q("insert into payment_installments (trip_id, title, amount_kr, due_on) values ($1, 'Depositum', 1500, '2027-03-01') returning id", [trip])).rows[0].id as string;
  });
  await markPaid(arr, delt);
  await markPaid(arr, annen);
});
afterAll(async () => { await db?.stop(); });

const counts = (user: string) => asUser(db, user, async (q) => {
  const n = async (table: string, col = "trip_id", id = trip) =>
    (await q(`select count(*)::int as n from ${table} where ${col} = $1`, [id])).rows[0].n as number;
  return {
    budsjett: await n("budget_items"), info: await n("payment_info"),
    delbetalinger: await n("payment_installments"), betalt: await n("installment_payments", "installment_id", inst),
  };
});

describe("innsyn", () => {
  it("arrangøren ser alt", async () => {
    expect(await counts(arr)).toEqual({ budsjett: 1, info: 1, delbetalinger: 1, betalt: 2 });
  });
  it("deltakeren ser delbetalinger og egen status, men verken budsjettet eller hva andre har betalt", async () => {
    expect(await counts(delt)).toEqual({ budsjett: 0, info: 1, delbetalinger: 1, betalt: 1 });
  });
  it("en som ikke er med på turen, ser ingenting", async () => {
    expect(await counts(fremmed)).toEqual({ budsjett: 0, info: 0, delbetalinger: 0, betalt: 0 });
  });
});

describe("totalbudsjett (0007)", () => {
  it("regnes ut fra gamle budsjettposter, og et beløp som er satt, overskrives ikke", async () => {
    await db.admin.query("insert into budget_items (trip_id, title, amount_kr, per_person) values ($1, 'Mat', 500, true), ($1, 'Buss', 2000, false), ($1, 'Hytte', 2000, false), ($1, 'Båt', 2000, false)", [trip]);
    await runMigrations(db.admin);
    const total = async () => (await db.admin.query("select per_person_kr from trip_budgets where trip_id = $1", [trip])).rows;
    expect(await total()).toEqual([{ per_person_kr: 6500 }]); // (12000 + 3 × 2000) delt på tre, pluss 500 hver, uten avrundingsfeil
    await asUser(db, arr, (q) => q("update trip_budgets set per_person_kr = 7000 where trip_id = $1", [trip]));
    await runMigrations(db.admin);
    expect(await total()).toEqual([{ per_person_kr: 7000 }]);
  });

  it("deltakeren kan verken se eller endre det", async () => {
    const [seen, changed] = await asUser(db, delt, async (q) => [
      (await q("select 1 from trip_budgets")).rowCount, (await q("update trip_budgets set per_person_kr = 1")).rowCount]);
    expect([seen, changed]).toEqual([0, 0]);
    await expect(asUser(db, fremmed, (q) => q("insert into trip_budgets (trip_id, per_person_kr) values ($1, 1)", [trip])))
      .rejects.toThrow(/row-level security/);
  });
});

describe("endringer", () => {
  it("deltakeren kan ikke registrere eller fjerne betalinger, eller endre delbetalinger og Vipps-lenken", async () => {
    const ny = await asUser(db, arr, async (q) =>
      (await q("insert into payment_installments (trip_id, title, amount_kr, due_on) values ($1, 'Rest', 2000, '2027-06-01') returning id", [trip])).rows[0].id as string);
    await expect(markPaid(delt, delt, ny)).rejects.toThrow(/row-level security/);
    const changed = await asUser(db, delt, async (q) => [
      (await q("delete from installment_payments where installment_id = $1", [inst])).rowCount,
      (await q("update payment_installments set amount_kr = 1 where id = $1", [ny])).rowCount,
      (await q("update payment_info set vipps_number = '90000000' where trip_id = $1", [trip])).rowCount,
    ]);
    expect(changed).toEqual([0, 0, 0]);
  });

  it("arrangøren kan bare krysse av folk som er med på turen", async () => {
    await expect(markPaid(arr, fremmed)).rejects.toThrow(/row-level security/);
  });

  it("en arrangør på en annen tur kan ikke krysse av her", async () => {
    await asUser(db, fremmed, (q) => q("select create_trip('Annen tur', '2027-10-01', '2027-10-02')"));
    await expect(markPaid(fremmed, arr)).rejects.toThrow(/row-level security/);
  });

  it.each(["https://evil.com/", "javascript:alert(1)", "https://vipps.no.evil.com/x", "https://vipps.no@evil.com/x"])("Vipps-lenken kan ikke være %s", async (url) => {
    await expect(asUser(db, arr, (q) => q("update payment_info set vipps_url = $1 where trip_id = $2", [url, trip])))
      .rejects.toThrow(/check constraint/);
  });
});

describe("når noen har betalt", () => {
  it("kan fristen endres, men ikke beløpet, og delbetalingen kan ikke slettes", async () => {
    await asUser(db, arr, (q) => q("update payment_installments set due_on = '2027-03-15' where id = $1", [inst]));
    await expect(asUser(db, arr, (q) => q("update payment_installments set amount_kr = 2000 where id = $1", [inst])))
      .rejects.toThrow(/allerede betalt/);
    await expect(asUser(db, arr, (q) => q("delete from payment_installments where id = $1", [inst])))
      .rejects.toThrow(/allerede betalt/);
  });

  it("kan delbetalingen slettes når avkryssingene er fjernet", async () => {
    const id = await asUser(db, arr, async (q) =>
      (await q("insert into payment_installments (trip_id, title, amount_kr, due_on) values ($1, 'Feil', 10, '2027-06-01') returning id", [trip])).rows[0].id as string);
    await markPaid(arr, delt, id);
    const { rowCount } = await asUser(db, arr, async (q) => {
      await q("delete from installment_payments where installment_id = $1", [id]);
      return q("delete from payment_installments where id = $1", [id]);
    });
    expect(rowCount).toBe(1);
  });
});

describe("eieren av Vipps-nummeret", () => {
  const owner = async () => (await db.admin.query("select created_by from payment_info where trip_id = $1", [trip])).rows[0]?.created_by;
  const setRole = (user: string, role: string) => asUser(db, arr, (q) =>
    q("update trip_members set role = $1 where trip_id = $2 and user_id = $3", [role, trip, user]));

  it("beholdes når en annen arrangør bare retter navnet, og byttes når nummeret byttes", async () => {
    await setRole(annen, "organizer");
    await asUser(db, arr, (q) => q("update payment_info set vipps_number = '90000000' where trip_id = $1", [trip]));
    await asUser(db, annen, (q) => q("update payment_info set recipient = 'Anne A' where trip_id = $1", [trip]));
    expect(await owner()).toBe(arr);
    await asUser(db, annen, (q) => q("update payment_info set vipps_number = '91111111' where trip_id = $1", [trip]));
    expect(await owner()).toBe(annen);
  });

  it("nummeret fjernes når eieren ikke lenger er arrangør", async () => {
    await setRole(annen, "participant");
    expect(await owner()).toBeUndefined();
    await asUser(db, arr, (q) => q("insert into payment_info (trip_id, vipps_number) values ($1, '90000000')", [trip]));
  });
});

describe("sletting", () => {
  it("når kontoen til den som la inn Vipps slettes, forsvinner nummeret, men betalingene består", async () => {
    await asUser(db, arr, (q) => q("update trip_members set role = 'organizer' where trip_id = $1 and user_id = $2", [trip, annen]));
    await db.admin.query("delete from auth.users where id = $1", [arr]);
    const info = await db.admin.query("select 1 from payment_info where trip_id = $1", [trip]);
    const paid = await db.admin.query("select marked_by from installment_payments where installment_id = $1", [inst]);
    expect(info.rowCount).toBe(0);
    expect(paid.rows).toEqual([{ marked_by: null }, { marked_by: null }]);
  });

  it("hele turen kan slettes selv om noen har betalt", async () => {
    const { rowCount } = await asUser(db, annen, (q) => q("delete from trips where id = $1", [trip]));
    expect(rowCount).toBe(1);
    expect((await db.admin.query("select 1 from installment_payments where installment_id = $1", [inst])).rowCount).toBe(0);
  });
});
