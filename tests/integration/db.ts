// Testdatabase for integrasjonstestene: en Postgres-container (Testcontainers) satt opp omtrent som Supabase,
// med alle migreringene i supabase/migrations kjørt i rekkefølge. Ingenting her rører en ekte database.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

const MIGRATIONS = join(__dirname, "../../supabase/migrations");

// Det Supabase har fra før: roller, auth.users, auth.uid(), storage.buckets og pgcrypto i skjemaet «extensions».
// I Supabase-imaget finnes alt dette allerede, og stubben gjør ingenting.
const SUPABASE_STUB = `
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
do $$ begin
  if to_regprocedure('auth.uid()') is null then
    create function auth.uid() returns uuid language sql stable as
      $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
  end if;
end $$;
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
grant execute on all functions in schema extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

/** Samme hovedversjon som Supabase-prosjektet (Postgres 15). */
export const DEFAULT_IMAGE = "postgres:15-alpine";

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
    // Vanlig Postgres 15 (samme hovedversjon som Supabase). Stubben under lager auth-skjema, roller og pgcrypto i
    // skjemaet extensions slik Supabase gjør. For å teste mot Supabase sitt eget image (ca. 3 GB): start
    // supabase/postgres selv og pek TEST_DATABASE_URL dit.
    const image = process.env.TEST_PG_IMAGE ?? DEFAULT_IMAGE;
    container = await new PostgreSqlContainer(image).withUsername("postgres").withPassword("postgres").withDatabase("postgres").start();
    url = container.getConnectionUri();
  }
  const admin = new Client({ connectionString: url });
  await admin.connect();
  // Som når Supabase CLI kjører migreringer: søkestien er "$user", public. pgcrypto og andre utvidelser ligger
  // i skjemaet extensions og er IKKE synlige uten skjemanavn. En migrering som bruker f.eks. gen_random_bytes
  // uten «extensions.» feiler derfor her, akkurat som i Supabase.
  await admin.query('set search_path = "$user", public');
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

// Radene er løst typet med vilje: testene leser bare kolonnene de sjekker.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }>;

/**
 * Kjører spørringer som en innlogget bruker (rollen authenticated, auth.uid() = userId) i én transaksjon.
 * `headers` er hodene i forespørselen, slik PostgREST gjør dem tilgjengelige for databasen.
 */
export async function asUser<T>(db: TestDb, userId: string, fn: (q: Query) => Promise<T>, headers: Record<string, string> = {}): Promise<T> {
  const c = new Client({ connectionString: db.url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await c.query("select set_config('request.headers', $1, true)", [JSON.stringify(headers)]);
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
