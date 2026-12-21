-- Blåtur 5: oppgaver som løses av økter kan kreve et antall minutter til sammen (criteria.sum_minutes),
-- f.eks. «300 minutter trening til sammen». Alle aktivitetstyper teller likt når «sports» er tom.
-- Additiv og idempotent: erstatter bare funksjonen workout_task_met. Kriterier uten sum_minutes virker som før.

create or replace function workout_task_met(p_criteria jsonb, p_user uuid, p_from date, p_to date, p_manual_only boolean)
returns boolean language sql stable security definer set search_path = public as $$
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
  select exists (
    select 1 from q, c group by q.bucket, c.cnt, c.sum_m, c.sum_s
    having count(*) >= c.cnt
       and coalesce(sum(q.distance_m), 0) >= c.sum_m
       and coalesce(sum(q.moving_time_s), 0) >= c.sum_s
  );
$$;

revoke execute on function workout_task_met(jsonb, uuid, date, date, boolean) from public, anon, authenticated;
