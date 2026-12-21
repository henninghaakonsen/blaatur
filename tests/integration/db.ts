// Testdatabase for integrasjonstestene: en Postgres-container (Testcontainers) satt opp omtrent som Supabase,
// med alle migreringene i supabase/migrations kjørt i rekkefølge. Ingenting her rører en ekte database.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

const MIGRATIONS = join(__dirname, "../../supabase/migrations");

// Det Supabase har fra før: roller, auth.users, auth.uid() og pgcrypto i skjemaet «extensions».
const SUPABASE_STUB = `
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
create or replace function auth.uid() returns uuid language sql stable as
  $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
grant execute on all functions in schema extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export type TestDb = { admin: Client; stop: () => Promise<void>; url: string };

export const migrationFiles = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

export async function runMigrations(client: Client) {
  for (const f of migrationFiles()) {
    const sql = readFileSync(join(MIGRATIONS, f), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw new Error(`${f}: ${(e as Error).message}`);
    }
  }
}

export async function startTestDb(): Promise<TestDb> {
  let container: StartedPostgreSqlContainer | null = null;
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer("postgres:16-alpine").start();
    url = container.getConnectionUri();
  }
  const admin = new Client({ connectionString: url });
  await admin.connect();
  // Som på Supabase: extensions ligger i søkestien for vanlige økter, men ikke i funksjoner med egen search_path.
  await admin.query(`alter database ${admin.database} set search_path = "$user", public, extensions`);
  await admin.query("set search_path = \"$user\", public, extensions");
  await admin.query(SUPABASE_STUB);
  await runMigrations(admin);
  return {
    admin,
    url,
    stop: async () => {
      await admin.end();
      await container?.stop();
    },
  };
}

/** Kjører spørringer som en innlogget bruker (rollen authenticated, auth.uid() = userId) i én transaksjon. */
// Radene er løst typet med vilje: testene leser bare kolonnene de sjekker.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }>;

export async function asUser<T>(db: TestDb, userId: string, fn: (q: Query) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: db.url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const result = await fn((sql, params) => c.query(sql, params) as never);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

let n = 0;
/** Lager en bruker i auth.users. Profilen lages av triggeren fra 0001. */
export async function createUser(db: TestDb, name: string) {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  await db.admin.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${name}@test.no`, { full_name: name }]);
  return id;
}
