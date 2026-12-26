-- Blåtur 8: når en arrangør endrer start eller slutt på en sidequest, regnes treningsoppgavene ut på nytt for alle på
-- turen. Uten dette ville en økt som havner innenfor (eller utenfor) den nye perioden, ikke endret poengene før
-- deltakeren registrerte en ny økt. Manuelle avkrysninger røres ikke.
-- Additiv og idempotent: én ny funksjon og én ny trigger.

create or replace function sidequest_dates_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  for u in select user_id from trip_members where trip_id = new.trip_id loop
    perform evaluate_workout_tasks(u);
  end loop;
  return null;
end $$;

create or replace trigger sidequests_dates_evaluate after update of starts_on, ends_on on sidequests
  for each row when (old.starts_on is distinct from new.starts_on or old.ends_on is distinct from new.ends_on)
  execute function sidequest_dates_changed();

revoke execute on function sidequest_dates_changed() from public, anon, authenticated;
