-- Blåtur 1/4: profiler, turer, roller, invitasjoner og det hemmelige innholdet (plan, pakkeliste, hint).
-- Prinsipp: deltakere skal ALDRI kunne lese plan, aktiviteter eller skjulte pakkeliste-elementer.
-- Det håndheves her i databasen, ikke bare i appen.
--
-- Regler for migreringene i denne mappa:
-- - Idempotente: kan kjøres flere ganger (if not exists, create or replace, drop … if exists før policyer).
-- - Når en migrering har kjørt i Supabase, endres den aldri. Endringer kommer som nye filer.
-- - Nye migreringer er additive: ingen drop av tabeller, kolonner eller data.

do $$ begin
  create type trip_role as enum ('organizer', 'participant');
exception when duplicate_object then null;
end $$;

-- Profiler ---------------------------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  -- Strava-vilkårene: en brukers Strava-data kan bare vises til andre med uttrykkelig samtykke.
  share_strava boolean not null default false,
  share_strava_at timestamptz,
  created_at timestamptz not null default now()
);

-- Profil fra Google-innloggingen (navn og bilde).
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1), ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create or replace trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Sikrer at innlogget bruker har profil. Trengs for brukere som logget inn før migreringene ble kjørt
-- (triggeren fanget dem ikke). 0004 lager profiler for alle slike brukere med en gang.
create or replace function ensure_profile() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  select u.id,
         coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1), ''),
         u.raw_user_meta_data ->> 'avatar_url'
  from auth.users u where u.id = auth.uid()
  on conflict (id) do nothing;
end $$;

-- Turer og medlemmer ---------------------------------------------------------------
create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  -- Null når den som laget turen har slettet kontoen sin. Turen blir stående for resten av gjengen.
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists trip_members (
  trip_id uuid not null references trips (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role trip_role not null default 'participant',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index if not exists trip_members_user_id_idx on trip_members (user_id);

-- Tilfeldig invitasjonskode: 12 heksadesimaltegn (48 tilfeldige bit) fra gen_random_uuid(), som er innebygd i
-- Postgres. Ingen avhengighet til pgcrypto, som ligger i et annet skjema på Supabase.
create or replace function new_invite_code() returns text
language sql volatile set search_path = public as $$
  select encode(substring(uuid_send(gen_random_uuid()) from 1 for 6), 'hex');
$$;

-- Én deltakerlenke per tur. Det finnes ingen arrangørlenke: en arrangør gjør andre til arrangør i appen.
create table if not exists trip_invites (
  code text primary key default new_invite_code(),
  trip_id uuid not null unique references trips (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Hjelpefunksjoner for RLS (security definer for å unngå rekursive RLS-sjekker) ---------------
create or replace function is_trip_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid());
$$;

create or replace function is_trip_organizer(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members where trip_id = t and user_id = auth.uid() and role = 'organizer');
$$;

create or replace function shares_trip_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from trip_members a join trip_members b on a.trip_id = b.trip_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

-- Medlemskap: alltid minst én arrangør, og bare rollen kan endres ----------------------------
-- Stopper at siste arrangør forlater turen, fjernes eller gjøres til deltaker.
-- Gjelder ikke når hele turen slettes, eller når arrangøren sletter kontoen sin.
create or replace function keep_one_organizer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role <> 'organizer' then return null; end if;
  if tg_op = 'UPDATE' and new.role = 'organizer' then return null; end if;
  if not exists (select 1 from trips where id = old.trip_id) then return null; end if;
  if not exists (select 1 from profiles where id = old.user_id) then return null; end if;
  if not exists (select 1 from trip_members where trip_id = old.trip_id and role = 'organizer') then
    raise exception 'Turen må ha minst én arrangør. Gjør noen andre til arrangør først.' using errcode = 'P0001';
  end if;
  return null;
end $$;

drop trigger if exists trip_members_keep_one_organizer on trip_members;
create constraint trigger trip_members_keep_one_organizer
  after update or delete on trip_members
  deferrable initially deferred
  for each row execute function keep_one_organizer();

create or replace function trip_members_immutable_keys() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.trip_id <> old.trip_id or new.user_id <> old.user_id then
    raise exception 'Kan bare endre rollen til et medlem.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace trigger trip_members_immutable_keys before update on trip_members
  for each row execute function trip_members_immutable_keys();

-- Hemmelig innhold (kun arrangører) ---------------------------------------------------
create table if not exists plan_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  day date not null,
  starts_at time,
  kind text not null default 'plan' check (kind in ('plan', 'aktivitet', 'transport', 'mat', 'overnatting')),
  title text not null,
  description text,
  location text,
  created_by uuid references profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists plan_items_trip_id_day_starts_at_idx on plan_items (trip_id, day, starts_at);

create table if not exists packing_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  item text not null,
  category text,
  revealed boolean not null default false, -- true = synlig for deltakere
  created_at timestamptz not null default now()
);
create index if not exists packing_items_trip_id_idx on packing_items (trip_id);

create table if not exists hints (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  body text not null,
  publish_at timestamptz not null default now(),
  notified_at timestamptz,
  created_by uuid references profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists hints_trip_id_publish_at_idx on hints (trip_id, publish_at);

-- Varsler (web push) -------------------------------------------------------------------
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id_idx on push_subscriptions (user_id);

-- RLS --------------------------------------------------------------------------------
alter table profiles enable row level security;
alter table trips enable row level security;
alter table trip_members enable row level security;
alter table trip_invites enable row level security;
alter table plan_items enable row level security;
alter table packing_items enable row level security;
alter table hints enable row level security;
alter table push_subscriptions enable row level security;

drop policy if exists "profiler: se deg selv og turkamerater" on profiles;
create policy "profiler: se deg selv og turkamerater" on profiles for select using (shares_trip_with(id));
drop policy if exists "profiler: oppdater egen" on profiles;
create policy "profiler: oppdater egen" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Turer opprettes bare via create_trip (ingen insert-policy).
drop policy if exists "turer: medlemmer ser" on trips;
create policy "turer: medlemmer ser" on trips for select using (is_trip_member(id));
drop policy if exists "turer: arrangører endrer" on trips;
create policy "turer: arrangører endrer" on trips for update using (is_trip_organizer(id)) with check (is_trip_organizer(id));
drop policy if exists "turer: arrangører sletter" on trips;
create policy "turer: arrangører sletter" on trips for delete using (is_trip_organizer(id));

-- Medlemmer legges bare til via create_trip og join_trip (ingen insert-policy).
drop policy if exists "medlemmer: medlemmer ser hverandre" on trip_members;
create policy "medlemmer: medlemmer ser hverandre" on trip_members for select using (is_trip_member(trip_id));
drop policy if exists "medlemmer: arrangører endrer roller" on trip_members;
create policy "medlemmer: arrangører endrer roller" on trip_members for update
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
drop policy if exists "medlemmer: arrangører fjerner, eller forlat selv" on trip_members;
create policy "medlemmer: arrangører fjerner, eller forlat selv" on trip_members for delete
  using (is_trip_organizer(trip_id) or user_id = auth.uid());

-- Koden lages av create_trip og byttes med rotate_invite. Arrangører kan bare lese den.
drop policy if exists "invitasjoner: arrangører ser" on trip_invites;
create policy "invitasjoner: arrangører ser" on trip_invites for select using (is_trip_organizer(trip_id));

drop policy if exists "plan: kun arrangører" on plan_items;
create policy "plan: kun arrangører" on plan_items for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

drop policy if exists "pakkeliste: arrangører alt" on packing_items;
create policy "pakkeliste: arrangører alt" on packing_items for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
drop policy if exists "pakkeliste: deltakere ser avslørte" on packing_items;
create policy "pakkeliste: deltakere ser avslørte" on packing_items for select
  using (revealed and is_trip_member(trip_id));

drop policy if exists "hint: arrangører alt" on hints;
create policy "hint: arrangører alt" on hints for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
drop policy if exists "hint: deltakere ser publiserte" on hints;
create policy "hint: deltakere ser publiserte" on hints for select
  using (publish_at <= now() and is_trip_member(trip_id));

drop policy if exists "push: egne abonnement" on push_subscriptions;
create policy "push: egne abonnement" on push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RPC-er --------------------------------------------------------------------------------
create or replace function create_trip(p_name text, p_starts_on date, p_ends_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  perform ensure_profile();
  insert into trips (name, starts_on, ends_on, created_by)
  values (p_name, p_starts_on, p_ends_on, auth.uid())
  returning id into t;
  insert into trip_members (trip_id, user_id, role) values (t, auth.uid(), 'organizer');
  insert into trip_invites (trip_id) values (t);
  return t;
end $$;

-- Bli med via deltakerlenken. Er man allerede med, beholdes rollen.
create or replace function join_trip(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  perform ensure_profile();
  select trip_id into t from trip_invites where code = lower(trim(p_code));
  if not found then raise exception 'ugyldig kode'; end if;
  insert into trip_members (trip_id, user_id, role) values (t, auth.uid(), 'participant')
  on conflict (trip_id, user_id) do nothing;
  return t;
end $$;

-- Ny lenke (f.eks. hvis den er delt med feil folk). Den gamle slutter å virke.
create or replace function rotate_invite(p_trip uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_trip_organizer(p_trip) then raise exception 'kun arrangører'; end if;
  update trip_invites set code = new_invite_code(), created_at = now() where trip_id = p_trip returning code into c;
  return c;
end $$;

-- Tilganger til funksjoner -----------------------------------------------------------------
-- Supabase gir anon og authenticated execute på nye funksjoner. Interne funksjoner skal ikke kunne kalles fra appen.
revoke execute on function handle_new_user(), ensure_profile(), new_invite_code(),
  keep_one_organizer(), trip_members_immutable_keys() from public, anon, authenticated;
revoke execute on function create_trip(text, date, date), join_trip(text), rotate_invite(uuid) from public, anon;
grant execute on function create_trip(text, date, date), join_trip(text), rotate_invite(uuid) to authenticated;
