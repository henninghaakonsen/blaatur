-- Blåtur 5: minutter til sammen og ukemål med poeng for hver uke.
-- * criteria.sum_minutes: krever et antall aktive minutter til sammen, f.eks. «150 minutter i løpet av én uke».
--   Alle aktivitetstyper teller likt når «sports» er tom.
-- * criteria.repeat (med window = 'week'): oppgaven gir poeng for hver kalenderuke (mandag–søndag) målet nås.
--   Antall uker lagres i task_completions.periods, og poenglista ganger poengene med det.
-- Additiv og idempotent: én ny kolonne med standardverdi, én ny funksjon, og create or replace av eksisterende
-- funksjoner med samme signatur. Oppgaver uten de nye feltene virker som før.

alter table task_completions add column if not exists periods integer not null default 1;
do $$ begin
  -- Bare automatiske ukemål kan ha mer enn én periode. Hindrer at noen krysser av en manuell oppgave med 99 uker.
  alter table task_completions add constraint task_completions_periods_valid check (periods >= 1 and (source = 'workout' or periods = 1));
exception when duplicate_object then null; end $$;

-- Antall perioder (uker, eller én for hele perioden) der brukerens økter oppfyller kriteriene.
create or replace function workout_task_periods(p_criteria jsonb, p_user uuid, p_from date, p_to date, p_manual_only boolean)
returns integer language sql stable security definer set search_path = public as $$
  with c as (
    select coalesce((p_criteria ->> 'min_km')::numeric, 0) * 1000 as min_m,
           coalesce((p_criteria ->> 'min_minutes')::numeric, 0) * 60 as min_s,
           greatest(coalesce((p_criteria ->> 'count')::int, 1), 1) as cnt,
           coalesce((p_criteria ->> 'sum_km')::numeric, 0) * 1000 as sum_m,
           coalesce((p_criteria ->> 'sum_minutes')::numeric, 0) * 60 as sum_s,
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
  select count(*)::int from (
    select 1 from q, c group by q.bucket, c.cnt, c.sum_m, c.sum_s
    having count(*) >= c.cnt
       and coalesce(sum(q.distance_m), 0) >= c.sum_m
       and coalesce(sum(q.moving_time_s), 0) >= c.sum_s
  ) met;
$$;

create or replace function workout_task_met(p_criteria jsonb, p_user uuid, p_from date, p_to date, p_manual_only boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select workout_task_periods(p_criteria, p_user, p_from, p_to, p_manual_only) > 0;
$$;

create or replace function evaluate_workout_tasks(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; n integer; manual_n integer; repeats boolean;
begin
  for r in
    select k.*, s.starts_on as sq_from, coalesce(s.ends_on, t.starts_on - 1) as sq_to
    from sidequest_tasks k
    join sidequests s on s.id = k.sidequest_id
    join trips t on t.id = s.trip_id
    join trip_members m on m.trip_id = t.id and m.user_id = p_user
    where k.rule = 'workout'
  loop
    n := workout_task_periods(r.criteria, p_user, r.sq_from, r.sq_to, false);
    if n > 0 then
      manual_n := workout_task_periods(r.criteria, p_user, r.sq_from, r.sq_to, true);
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

-- Poenglista: poeng ganges med antall uker for ukemål (periods er 1 for alle andre oppgaver).
create or replace function sidequest_points(p_sidequest uuid)
returns table (user_id uuid, display_name text, avatar_url text, points bigint, tasks_done bigint)
language sql stable security invoker set search_path = public as $$
  select p.id, p.display_name, p.avatar_url, coalesce(sum(k.points * c.periods), 0)::bigint, count(k.id)
  from sidequests s
  join trip_members m on m.trip_id = s.trip_id
  join profiles p on p.id = m.user_id
  left join (task_completions c join sidequest_tasks k on k.id = c.task_id and k.sidequest_id = p_sidequest)
    on c.user_id = m.user_id
  where s.id = p_sidequest
  group by p.id, p.display_name, p.avatar_url
  order by 4 desc, 5 desc, 2;
$$;
grant execute on function sidequest_points(uuid) to authenticated;

revoke execute on function workout_task_periods(jsonb, uuid, date, date, boolean),
  workout_task_met(jsonb, uuid, date, date, boolean), evaluate_workout_tasks(uuid) from public, anon, authenticated;
