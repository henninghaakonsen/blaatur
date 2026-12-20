-- Blåtur: skjema, tilgangsregler (RLS) og hjelpefunksjoner.
-- Prinsipp: deltakere skal ALDRI kunne lese plan, aktiviteter eller skjulte pakkeliste-elementer.
-- Det håndheves her i databasen, ikke bare i appen.

create extension if not exists pgcrypto;

create type trip_role as enum ('organizer', 'participant');

-- Profiler ---------------------------------------------------------------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  -- Strava-vilkårene: en brukers Strava-data kan bare vises til andre med uttrykkelig samtykke.
  share_strava boolean not null default false,
  share_strava_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Turer og medlemmer -----------------------------------------------------
create table trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  training_starts_on date not null default current_date,
  weekly_goal_km numeric,
  created_by uuid not null references profiles (id),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table trip_members (
  trip_id uuid not null references trips (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role trip_role not null default 'participant',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on trip_members (user_id);

-- Invitasjonskoder ligger i egen tabell så deltakere ikke ser arrangør-koden.
create table trip_invites (
  code text primary key default encode(gen_random_bytes(6), 'hex'),
  trip_id uuid not null references trips (id) on delete cascade,
  role trip_role not null,
  created_at timestamptz not null default now(),
  unique (trip_id, role)
);

-- Hjelpefunksjoner (security definer for å unngå rekursive RLS-sjekker)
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

-- Hemmelig innhold (kun arrangører) --------------------------------------
create table plan_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  day date not null,
  starts_at time,
  kind text not null default 'plan' check (kind in ('plan', 'aktivitet', 'transport', 'mat', 'overnatting')),
  title text not null,
  description text,
  location text,
  created_by uuid references profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on plan_items (trip_id, day, starts_at);

create table packing_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  item text not null,
  category text,
  revealed boolean not null default false, -- true = synlig for deltakere
  created_at timestamptz not null default now()
);
create index on packing_items (trip_id);

create table hints (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  body text not null,
  publish_at timestamptz not null default now(),
  notified_at timestamptz,
  created_by uuid references profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on hints (trip_id, publish_at);

-- Trening ----------------------------------------------------------------
create table workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  source text not null check (source in ('strava', 'manual')),
  strava_id bigint unique,
  sport_type text not null,
  name text not null default '',
  distance_m numeric not null default 0,
  moving_time_s integer not null default 0,
  elevation_m numeric not null default 0,
  started_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index on workouts (user_id, started_at desc);

-- Strava-tokens: ingen RLS-policyer => kun service role (server) kan lese/skrive.
create table strava_accounts (
  user_id uuid primary key references profiles (id) on delete cascade,
  athlete_id bigint not null unique,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- RLS ----------------------------------------------------------------------
alter table profiles enable row level security;
alter table trips enable row level security;
alter table trip_members enable row level security;
alter table trip_invites enable row level security;
alter table plan_items enable row level security;
alter table packing_items enable row level security;
alter table hints enable row level security;
alter table workouts enable row level security;
alter table strava_accounts enable row level security;
alter table push_subscriptions enable row level security;

create policy "profiler: se deg selv og turkamerater" on profiles for select using (shares_trip_with(id));
create policy "profiler: oppdater egen" on profiles for update using (id = auth.uid());

create policy "turer: medlemmer ser" on trips for select using (is_trip_member(id));
create policy "turer: arrangører endrer" on trips for update using (is_trip_organizer(id));
create policy "turer: arrangører sletter" on trips for delete using (is_trip_organizer(id));

create policy "medlemmer: medlemmer ser hverandre" on trip_members for select using (is_trip_member(trip_id));
create policy "medlemmer: arrangører endrer roller" on trip_members for update using (is_trip_organizer(trip_id));
create policy "medlemmer: arrangører fjerner, eller forlat selv" on trip_members for delete
  using (is_trip_organizer(trip_id) or user_id = auth.uid());

create policy "invitasjoner: kun arrangører" on trip_invites for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

create policy "plan: kun arrangører" on plan_items for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

create policy "pakkeliste: arrangører alt" on packing_items for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
create policy "pakkeliste: deltakere ser avslørte" on packing_items for select
  using (revealed and is_trip_member(trip_id));

create policy "hint: arrangører alt" on hints for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
create policy "hint: deltakere ser publiserte" on hints for select
  using (publish_at <= now() and is_trip_member(trip_id));

create or replace function shares_strava(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select share_strava from profiles where id = u), false);
$$;

-- Manuelle økter deles med turkamerater. Strava-økter bare hvis eieren har samtykket.
create policy "økter: se egne og turkameraters" on workouts for select
  using (user_id = auth.uid() or (shares_trip_with(user_id) and (source = 'manual' or shares_strava(user_id))));
create policy "økter: legg inn egne manuelle" on workouts for insert
  with check (user_id = auth.uid() and source = 'manual');
create policy "økter: endre egne manuelle" on workouts for update
  using (user_id = auth.uid() and source = 'manual');
create policy "økter: slett egne" on workouts for delete using (user_id = auth.uid());

create policy "push: egne abonnement" on push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RPC-er ------------------------------------------------------------------
create or replace function create_trip(p_name text, p_starts_on date, p_ends_on date, p_training_starts_on date default current_date)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  insert into trips (name, starts_on, ends_on, training_starts_on, created_by)
  values (p_name, p_starts_on, p_ends_on, coalesce(p_training_starts_on, current_date), auth.uid())
  returning id into t;
  insert into trip_members (trip_id, user_id, role) values (t, auth.uid(), 'organizer');
  insert into trip_invites (trip_id, role) values (t, 'participant'), (t, 'organizer');
  return t;
end $$;

-- Bli med via kode. Rolle kan bare oppgraderes (deltaker -> arrangør), aldri nedgraderes.
create or replace function join_trip(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv trip_invites;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  select * into inv from trip_invites where code = lower(trim(p_code));
  if not found then raise exception 'ugyldig kode'; end if;
  insert into trip_members (trip_id, user_id, role) values (inv.trip_id, auth.uid(), inv.role)
  on conflict (trip_id, user_id) do update
    set role = case when excluded.role = 'organizer' then 'organizer'::trip_role else trip_members.role end;
  return inv.trip_id;
end $$;

-- Lag ny kode (f.eks. hvis en lenke er delt med feil folk)
create or replace function rotate_invite(p_trip uuid, p_role trip_role) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_trip_organizer(p_trip) then raise exception 'kun arrangører'; end if;
  update trip_invites set code = encode(gen_random_bytes(6), 'hex'), created_at = now()
  where trip_id = p_trip and role = p_role returning code into c;
  return c;
end $$;

-- Toppliste for en tur fra treningsstart (eller valgfri dato)
create or replace function trip_leaderboard(p_trip uuid, p_from timestamptz default null)
returns table (user_id uuid, display_name text, avatar_url text, distance_m numeric, moving_time_s bigint, workouts bigint)
language sql stable security invoker set search_path = public as $$
  select p.id, p.display_name, p.avatar_url,
         coalesce(sum(w.distance_m), 0), coalesce(sum(w.moving_time_s), 0)::bigint, count(w.id)
  from trip_members m
  join trips t on t.id = m.trip_id
  join profiles p on p.id = m.user_id
  left join workouts w on w.user_id = m.user_id
    and w.started_at >= coalesce(p_from, t.training_starts_on::timestamptz)
    and w.started_at < (t.ends_on + 1)::timestamptz
  where m.trip_id = p_trip and is_trip_member(p_trip)
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc;
$$;

grant execute on function create_trip, join_trip, rotate_invite, trip_leaderboard to authenticated;
