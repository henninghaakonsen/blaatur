-- Blåtur 11: oppgaver kan stå alene, uten sidequest. I appen heter en sidequest nå en gruppe.
-- * sidequest_id = null: enkeltoppgave. Da gjelder oppgavens egne starts_on, ends_on og published.
-- * sidequest_id satt: gruppen bestemmer datoer og synlighet, og oppgavens egne verdier brukes ikke.
-- * trip_id settes alltid fra gruppen når oppgaven har en. Slik kan den aldri peke på en annen tur enn gruppen gjør, og
--   kode som ikke kjenner kolonnen, virker som før.
-- * trip_points: samlet poengliste for turen. trip_distance: km-liste for en valgfri periode, for både turen og grupper.
-- Additiv og idempotent. Avkrysninger, bilder og poeng hører til oppgaven og røres ikke.

alter table sidequest_tasks alter column sidequest_id drop not null;
alter table sidequest_tasks add column if not exists trip_id uuid references trips (id) on delete cascade;
alter table sidequest_tasks add column if not exists starts_on date;
alter table sidequest_tasks add column if not exists ends_on date;            -- null = til dagen før turen
alter table sidequest_tasks add column if not exists published boolean not null default true;

update sidequest_tasks k set trip_id = s.trip_id from sidequests s where s.id = k.sidequest_id and k.trip_id is null;
alter table sidequest_tasks alter column trip_id set not null;
create index if not exists sidequest_tasks_trip_id_idx on sidequest_tasks (trip_id);

do $$ begin
  alter table sidequest_tasks add constraint sidequest_tasks_dates_valid
    check ((sidequest_id is not null or starts_on is not null) and (ends_on is null or starts_on is null or ends_on >= starts_on));
exception when duplicate_object then null; end $$;

create or replace function task_trip_from_group() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sidequest_id is not null then
    select s.trip_id into new.trip_id from sidequests s where s.id = new.sidequest_id;
  end if;
  return new;
end $$;

-- Verken grupper eller oppgaver flyttes mellom turer: tilgang, poeng og bilder hører til medlemmene på turen.
create or replace function trip_is_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.trip_id is not null and new.trip_id is distinct from old.trip_id then
    raise exception 'Kan ikke flyttes til en annen tur.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace trigger sidequests_trip_fixed before update of trip_id on sidequests
  for each row execute function trip_is_fixed();
-- Kjører etter sidequest_tasks_set_trip (alfabetisk rekkefølge), så turen fra en ny gruppe også sjekkes.
create or replace trigger sidequest_tasks_trip_fixed before update of sidequest_id, trip_id on sidequest_tasks
  for each row execute function trip_is_fixed();

create or replace trigger sidequest_tasks_set_trip before insert or update of sidequest_id, trip_id on sidequest_tasks
  for each row execute function task_trip_from_group();

-- Tilgang ---------------------------------------------------------------------
create or replace function task_trip(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select trip_id from sidequest_tasks where id = t;
$$;

drop policy if exists "oppgaver: arrangører alt" on sidequest_tasks;
create policy "oppgaver: arrangører alt" on sidequest_tasks for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));
drop policy if exists "oppgaver: medlemmer ser synlige" on sidequest_tasks;
create policy "oppgaver: medlemmer ser synlige" on sidequest_tasks for select
  using (case when sidequest_id is null then published and is_trip_member(trip_id) else sidequest_visible(sidequest_id) end);

-- Reglene over gjelder i underspørringen, så bare synlige oppgaver kan krysses av.
drop policy if exists "fullført: kryss av manuelle" on task_completions;
create policy "fullført: kryss av manuelle" on task_completions for insert with check (
  user_id = auth.uid() and source = 'manual' and is_trip_member(task_trip(task_id))
  and exists (select 1 from sidequest_tasks k where k.id = task_id and k.rule = 'manual'));

-- Automatisk løsning av treningsoppgaver --------------------------------------
create or replace function evaluate_workout_tasks(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; n integer; manual_n integer; repeats boolean;
begin
  for r in
    select k.*,
      case when k.sidequest_id is null then k.starts_on else s.starts_on end as from_day,
      coalesce(case when k.sidequest_id is null then k.ends_on else s.ends_on end, t.starts_on - 1) as to_day
    from sidequest_tasks k
    left join sidequests s on s.id = k.sidequest_id
    join trips t on t.id = k.trip_id
    join trip_members m on m.trip_id = t.id and m.user_id = p_user
    where k.rule = 'workout'
  loop
    n := workout_task_periods(r.criteria, p_user, r.from_day, r.to_day, false);
    if n > 0 then
      manual_n := workout_task_periods(r.criteria, p_user, r.from_day, r.to_day, true);
      repeats := coalesce((r.criteria ->> 'repeat')::boolean, false) and r.criteria ->> 'window' = 'week';
      insert into task_completions (task_id, user_id, source, uses_strava, periods)
      values (r.id, p_user, 'workout', manual_n < n, case when repeats then n else 1 end)
      on conflict (task_id, user_id) do update set uses_strava = excluded.uses_strava, periods = excluded.periods
        where task_completions.source = 'workout';
    else
      delete from task_completions where task_id = r.id and user_id = p_user and source = 'workout';
    end if;
  end loop;
end $$;

create or replace function tasks_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.rule = 'workout' then
    for u in select user_id from trip_members where trip_id = new.trip_id loop
      perform evaluate_workout_tasks(u);
    end loop;
  else
    delete from task_completions where task_id = new.id and source = 'workout';
  end if;
  return null;
end $$;

-- Også når oppgaven flyttes til en annen gruppe eller får nye datoer.
create or replace trigger sidequest_tasks_evaluate after insert or update of rule, criteria, sidequest_id, starts_on, ends_on on sidequest_tasks
  for each row execute function tasks_changed();

create or replace function task_photo_requirement_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.rule = 'workout' and not new.photo_required then
    for u in select user_id from trip_members where trip_id = new.trip_id loop
      perform evaluate_workout_tasks(u);
    end loop;
  end if;
  return null;
end $$;

create or replace function member_photos_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from task_photos p using sidequest_tasks k
  where p.user_id = old.user_id and k.id = p.task_id and k.trip_id = old.trip_id;
  return null;
end $$;

-- Topplister ------------------------------------------------------------------
-- Skjulte oppgaver teller ikke, så arrangører og deltakere ser den samme lista.
create or replace function trip_points(p_trip uuid)
returns table (user_id uuid, display_name text, avatar_url text, points bigint, tasks_done bigint)
language sql stable security invoker set search_path = public as $$
  with visible as (
    select k.id, k.points from sidequest_tasks k left join sidequests s on s.id = k.sidequest_id
    where k.trip_id = p_trip and case when k.sidequest_id is null then k.published else s.published end
  )
  select p.id, p.display_name, p.avatar_url, coalesce(sum(v.points * c.periods), 0)::bigint, count(v.id)
  from trip_members m
  join profiles p on p.id = m.user_id
  left join (task_completions c join visible v on v.id = c.task_id) on c.user_id = m.user_id
  where m.trip_id = p_trip
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc, 2;
$$;

-- Dagene er norske, som i workout_task_periods.
create or replace function trip_distance(p_trip uuid, p_from date, p_to date)
returns table (user_id uuid, display_name text, avatar_url text, distance_m numeric, moving_time_s bigint, workouts bigint)
language sql stable security invoker set search_path = public as $$
  select p.id, p.display_name, p.avatar_url,
         coalesce(sum(w.distance_m), 0), coalesce(sum(w.moving_time_s), 0)::bigint, count(w.id)
  from trip_members m
  join profiles p on p.id = m.user_id
  left join workouts w on w.user_id = m.user_id
    and w.started_at >= (p_from::timestamp at time zone 'Europe/Oslo')
    and w.started_at < ((p_to + 1)::timestamp at time zone 'Europe/Oslo')
  where m.trip_id = p_trip
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc, 2;
$$;

revoke execute on function trip_points(uuid), trip_distance(uuid, date, date) from public, anon;
grant execute on function trip_points(uuid), trip_distance(uuid, date, date) to authenticated;
revoke execute on function task_trip_from_group(), trip_is_fixed(), tasks_changed(), evaluate_workout_tasks(uuid),
  task_photo_requirement_changed(), member_photos_removed() from public, anon, authenticated;
