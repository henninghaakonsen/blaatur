-- Blåtur 2/4: treningsøkter (Strava og manuelle) og Strava-koblingen.
-- Strava-vilkårene: en brukers Strava-data vises bare til andre når brukeren har samtykket (profiles.share_strava).

create table if not exists workouts (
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
  created_at timestamptz not null default now(),
  -- Manuelle økter kan ikke ha Strava-id (ellers kan noen «reservere» andres Strava-økter).
  constraint workouts_manual_no_strava_id check (source <> 'manual' or strava_id is null),
  -- Realistiske verdier, så ingen kan trekke ned eller blåse opp topplista.
  constraint workouts_sane_values check (
    distance_m >= 0 and distance_m <= 1000000          -- maks 1000 km på én økt
    and moving_time_s >= 0 and moving_time_s <= 604800 -- maks 7 døgn
    and elevation_m >= -1000 and elevation_m <= 100000)
);
create index if not exists workouts_user_id_started_at_idx on workouts (user_id, started_at desc);

-- Strava-tokens: RLS uten policyer => bare service role (serveren) kan lese og skrive.
create table if not exists strava_accounts (
  user_id uuid primary key references profiles (id) on delete cascade,
  athlete_id bigint not null unique,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now()
);

create or replace function shares_strava(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select share_strava from profiles where id = u), false);
$$;

alter table workouts enable row level security;
alter table strava_accounts enable row level security;

-- Manuelle økter deles med turkamerater. Strava-økter bare hvis eieren har samtykket.
drop policy if exists "økter: se egne og turkameraters" on workouts;
create policy "økter: se egne og turkameraters" on workouts for select
  using (user_id = auth.uid() or (shares_trip_with(user_id) and (source = 'manual' or shares_strava(user_id))));
drop policy if exists "økter: legg inn egne manuelle" on workouts;
create policy "økter: legg inn egne manuelle" on workouts for insert
  with check (user_id = auth.uid() and source = 'manual');
drop policy if exists "økter: endre egne manuelle" on workouts;
create policy "økter: endre egne manuelle" on workouts for update
  using (user_id = auth.uid() and source = 'manual') with check (user_id = auth.uid() and source = 'manual');
drop policy if exists "økter: slett egne" on workouts;
create policy "økter: slett egne" on workouts for delete using (user_id = auth.uid());
