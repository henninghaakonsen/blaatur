// Regresjon: 0001 feilet i Supabase med «function gen_random_bytes(integer) does not exist», fordi pgcrypto
// ligger i skjemaet extensions og ikke er i søkestien når migreringene kjøres. Disse testene sørger for at
// testdatabasen er satt opp likt, og at ingen migrering bruker utvidelsesfunksjoner uten skjemanavn.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationFiles, startTestDb, type TestDb } from "./db";

let db: TestDb;
beforeAll(async () => { db = await startTestDb(); });
afterAll(async () => { await db?.stop(); });

describe("testdatabasen ligner Supabase", () => {
  it("pgcrypto finnes bare i skjemaet extensions", async () => {
    const { rows } = await db.admin.query(
      "select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto'");
    expect(rows).toEqual([{ nspname: "extensions" }]);
  });

  it("gen_random_bytes er ikke synlig uten skjemanavn i en ny tilkobling", async () => {
    const c = new Client({ connectionString: db.url });
    await c.connect();
    try {
      await expect(c.query("select gen_random_bytes(6)")).rejects.toThrow(/does not exist/);
    } finally {
      await c.end();
    }
  });
});

describe("migreringene", () => {
  it.each(migrationFiles())("%s bruker ikke pgcrypto-funksjoner uten skjemanavn", (f) => {
    const sql = readFileSync(join(__dirname, "../../supabase/migrations", f), "utf8")
      .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(sql).not.toMatch(/(?<!extensions\.)\b(gen_random_bytes|digest|crypt|gen_salt|hmac|pgp_sym_encrypt|pgp_sym_decrypt)\s*\(/i);
  });
});
