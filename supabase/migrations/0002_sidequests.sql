-- Sidequests: valgfrie utfordringer per tur. Turen er hovedsaken.
-- En sidequest er en samling oppgaver. En oppgave løses manuelt (kryss av) eller automatisk fra treningsøkter.

create table if not exists sidequests (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  title text not null,
  description text,
  emoji text not null default '⭐',
  starts_on date not null default current_date,
  ends_on date,                               -- null = til dagen før turen
  show_distance_board boolean not null default false, -- km-toppliste og feed (treningssidequests)
  config jsonb not null default '{}',         -- f.eks. { "weekly_goal_km": 20 }
  published boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sidequests_trip_id_sort_idx on sidequests (trip_id, sort);

create table if not exists sidequest_tasks (
  id uuid primary key default gen_random_uuid(),
  sidequest_id uuid not null references sidequests (id) on delete cascade,
  title text not null,
  description text,
  points integer not null default 1 check (points >= 0),
  rule text not null default 'manual' check (rule in ('manual', 'workout')),
  -- rule = 'workout': { "sports": ["Run"], "min_km": 10, "min_minutes": 0, "count": 1, "sum_km": 0, "window": "total" | "week" }
  criteria jsonb not null default '{}',
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sidequest_tasks_sidequest_id_sort_idx on sidequest_tasks (sidequest_id, sort);

create table if not exists task_completions (
  task_id uuid not null references sidequest_tasks (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  source text not null check (source in ('manual', 'workout')),
  uses_strava boolean not null default false, -- true = kun oppnådd med Strava-økter (samtykke styrer synlighet)
  note text,
  completed_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create or replace function task_trip(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.trip_id from sidequest_tasks k join sidequests s on s.id = k.sidequest_id where k.id = t;
$$;

create or replace function sidequest_visible(sq uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sidequests s where s.id = sq
    and (is_trip_organizer(s.trip_id) or (s.published and is_trip_member(s.trip_id))));
$$;

alter table sidequests enable row level security;
alter table sidequest_tasks enable row level security;
alter table task_completions enable row level security;

drop policy if exists "sidequests: arrangører alt" on sidequests;
create policy "sidequests: arrangører alt" on sidequests for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
drop policy if exists "sidequests: deltakere ser publiserte" on sidequests;
create policy "sidequests: deltakere ser publiserte" on sidequests for select
  using (published and is_trip_member(trip_id));

drop policy if exists "oppgaver: arrangører alt" on sidequest_tasks;
create policy "oppgaver: arrangører alt" on sidequest_tasks for all
  using (is_trip_organizer((select trip_id from sidequests where id = sidequest_id)))
  with check (is_trip_organizer((select trip_id from sidequests where id = sidequest_id)));
drop policy if exists "oppgaver: medlemmer ser synlige" on sidequest_tasks;
create policy "oppgaver: medlemmer ser synlige" on sidequest_tasks for select using (sidequest_visible(sidequest_id));

-- Fullføringer: egne alltid; andres hvis de ikke bygger på Strava, eller personen deler Strava.
drop policy if exists "fullført: se" on task_completions;
create policy "fullført: se" on task_completions for select using (
  user_id = auth.uid() or (is_trip_member(task_trip(task_id)) and (not uses_strava or shares_strava(user_id))));
drop policy if exists "fullført: kryss av manuelle" on task_completions;
create policy "fullført: kryss av manuelle" on task_completions for insert with check (
  user_id = auth.uid() and source = 'manual' and is_trip_member(task_trip(task_id))
  and exists (select 1 from sidequest_tasks k where k.id = task_id and k.rule = 'manual' and sidequest_visible(k.sidequest_id)));
drop policy if exists "fullført: angre egne manuelle" on task_completions;
create policy "fullført: angre egne manuelle" on task_completions for delete using (user_id = auth.uid() and source = 'manual');

-- Flytt dagens treningsoppsett over til en treningssidequest per tur (bare turer som ikke har noen sidequest ennå,
-- så det er trygt å kjøre flere ganger). Kolonnene trips.training_starts_on og trips.weekly_goal_km blir stående
-- ubrukt i stedet for å slettes: da kan ingen data forsvinne.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'trips' and column_name = 'training_starts_on') then
    insert into sidequests (trip_id, title, description, emoji, starts_on, ends_on, show_distance_board, config)
    select t.id, 'Kom i form', 'Tren mot turen. Økter fra Strava og manuelle økter teller.', '🏃',
           t.training_starts_on, t.starts_on - 1, true,
           case when t.weekly_goal_km is null then '{}'::jsonb else jsonb_build_object('weekly_goal_km', t.weekly_goal_km) end
    from trips t
    where not exists (select 1 from sidequests s where s.trip_id = t.id);
  end if;
end $$;

-- Automatisk løsning av treningsoppgaver ------------------------------------
-- Sjekker om en brukers økter oppfyller kriteriene, eventuelt bare med manuelle økter.
create or replace function workout_task_met(p_criteria jsonb, p_user uuid, p_from date, p_to date, p_manual_only boolean)
returns boolean language sql stable security definer set search_path = public as $$
  with c as (
    select coalesce((p_criteria ->> 'min_km')::numeric, 0) * 1000 as min_m,
           coalesce((p_criteria ->> 'min_minutes')::numeric, 0) * 60 as min_s,
           greatest(coalesce((p_criteria ->> 'count')::int, 1), 1) as cnt,
           coalesce((p_criteria ->> 'sum_km')::numeric, 0) * 1000 as sum_m,
           coalesce(p_criteria ->> 'window', 'total') as win,
           coalesce(array(select jsonb_array_elements_text(p_criteria -> 'sports')), '{}') as sports
  ), q as (
    select w.*, case when c.win = 'week' then date_trunc('week', w.started_at at time zone 'Europe/Oslo') else null end as bucket
    from workouts w, c
    where w.user_id = p_user
      and w.started_at >= (p_from::timestamp at time zone 'Europe/Oslo')
      and w.started_at < ((p_to + 1)::timestamp at time zone 'Europe/Oslo')
      and (cardinality(c.sports) = 0 or w.sport_type = any (c.sports))
      and w.distance_m >= c.min_m and w.moving_time_s >= c.min_s
      and (not p_manual_only or w.source = 'manual')
  )
  select exists (
    select 1 from q, c group by q.bucket, c.cnt, c.sum_m
    having count(*) >= c.cnt and coalesce(sum(q.distance_m), 0) >= c.sum_m
  );
$$;

create or replace function evaluate_workout_tasks(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; met boolean; manual_met boolean;
begin
  for r in
    select k.*, s.starts_on as sq_from, coalesce(s.ends_on, t.starts_on - 1) as sq_to
    from sidequest_tasks k
    join sidequests s on s.id = k.sidequest_id
    join trips t on t.id = s.trip_id
    join trip_members m on m.trip_id = t.id and m.user_id = p_user
    where k.rule = 'workout'
  loop
    met := workout_task_met(r.criteria, p_user, r.sq_from, r.sq_to, false);
    if met then
      manual_met := workout_task_met(r.criteria, p_user, r.sq_from, r.sq_to, true);
      insert into task_completions (task_id, user_id, source, uses_strava)
      values (r.id, p_user, 'workout', not manual_met)
      on conflict (task_id, user_id) do update set uses_strava = excluded.uses_strava
        where task_completions.source = 'workout';
    else
      delete from task_completions where task_id = r.id and user_id = p_user and source = 'workout';
    end if;
  end loop;
end $$;

create or replace function workouts_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform evaluate_workout_tasks(coalesce(new.user_id, old.user_id));
  return null;
end $$;

create or replace trigger workouts_evaluate_tasks after insert or update or delete on workouts
  for each row execute function workouts_changed();

-- Når en arrangør endrer en oppgave, sjekk alle medlemmer på nytt.
create or replace function tasks_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.rule = 'workout' then
    for u in select m.user_id from trip_members m join sidequests s on s.trip_id = m.trip_id where s.id = new.sidequest_id loop
      perform evaluate_workout_tasks(u);
    end loop;
  else
    delete from task_completions where task_id = new.id and source = 'workout';
  end if;
  return null;
end $$;

create or replace trigger sidequest_tasks_evaluate after insert or update of rule, criteria on sidequest_tasks
  for each row execute function tasks_changed();

-- Topplister ----------------------------------------------------------------
create or replace function sidequest_points(p_sidequest uuid)
returns table (user_id uuid, display_name text, avatar_url text, points bigint, tasks_done bigint)
language sql stable security invoker set search_path = public as $$
  select p.id, p.display_name, p.avatar_url, coalesce(sum(k.points), 0)::bigint, count(k.id)
  from sidequests s
  join trip_members m on m.trip_id = s.trip_id
  join profiles p on p.id = m.user_id
  left join (task_completions c join sidequest_tasks k on k.id = c.task_id and k.sidequest_id = p_sidequest)
    on c.user_id = m.user_id
  where s.id = p_sidequest
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc, 2;
$$;

drop function if exists trip_leaderboard(uuid, timestamptz);
create or replace function sidequest_distance(p_sidequest uuid, p_from timestamptz default null)
returns table (user_id uuid, display_name text, avatar_url text, distance_m numeric, moving_time_s bigint, workouts bigint)
language sql stable security invoker set search_path = public as $$
  select p.id, p.display_name, p.avatar_url,
         coalesce(sum(w.distance_m), 0), coalesce(sum(w.moving_time_s), 0)::bigint, count(w.id)
  from sidequests s
  join trip_members m on m.trip_id = s.trip_id
  join trips t on t.id = s.trip_id
  join profiles p on p.id = m.user_id
  left join workouts w on w.user_id = m.user_id
    and w.started_at >= greatest(coalesce(p_from, s.starts_on::timestamptz), s.starts_on::timestamptz)
    and w.started_at < (coalesce(s.ends_on, t.starts_on - 1) + 1)::timestamptz
  where s.id = p_sidequest
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc;
$$;
grant execute on function sidequest_points, sidequest_distance to authenticated;

-- create_trip uten treningsfelt
drop function if exists create_trip(text, date, date, date);
create or replace function create_trip(p_name text, p_starts_on date, p_ends_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  insert into trips (name, starts_on, ends_on, created_by)
  values (p_name, p_starts_on, p_ends_on, auth.uid())
  returning id into t;
  insert into trip_members (trip_id, user_id, role) values (t, auth.uid(), 'organizer');
  insert into trip_invites (trip_id, role) values (t, 'participant'), (t, 'organizer');
  return t;
end $$;
grant execute on function create_trip(text, date, date) to authenticated;

-- Interne hjelpefunksjoner skal ikke kalles direkte av klienter.
revoke execute on function evaluate_workout_tasks(uuid), workout_task_met(jsonb, uuid, date, date, boolean) from public, anon, authenticated;
