-- Sikkerhet og dataintegritet før ekte brukere kommer på.
-- Alt her er additivt og kan kjøres flere ganger. Ingen tabeller, kolonner eller rader slettes.
-- Nye sjekker legges inn som NOT VALID: de gjelder alle nye og endrede rader, men eksisterende rader
-- sjekkes ikke, så migreringen kan ikke feile på gamle data. Angre: se nederst i filen.

-- 1. Kontosletting ----------------------------------------------------------
-- Personvernsiden lover at kontoer kan slettes. Uten dette stopper fremmednøklene fra trips, plan_items
-- og hints slettingen av en bruker som har laget en tur, et planpunkt eller et hint.
-- Nå blir «laget av» bare tomt, og turen og innholdet blir stående for resten av gjengen.
alter table trips alter column created_by drop not null;

alter table trips drop constraint if exists trips_created_by_fkey;
alter table trips add constraint trips_created_by_fkey
  foreign key (created_by) references profiles (id) on delete set null;

alter table plan_items drop constraint if exists plan_items_created_by_fkey;
alter table plan_items add constraint plan_items_created_by_fkey
  foreign key (created_by) references profiles (id) on delete set null;

alter table hints drop constraint if exists hints_created_by_fkey;
alter table hints add constraint hints_created_by_fkey
  foreign key (created_by) references profiles (id) on delete set null;

-- 2. Treningsøkter ------------------------------------------------------------
-- Manuelle økter kan ikke ha en Strava-id (ellers kan noen «reservere» andres Strava-økter),
-- og distanse/tid må være realistiske, så ingen kan trekke ned eller blåse opp topplista.
alter table workouts drop constraint if exists workouts_manual_no_strava_id;
alter table workouts add constraint workouts_manual_no_strava_id
  check (source <> 'manual' or strava_id is null) not valid;

alter table workouts drop constraint if exists workouts_sane_values;
alter table workouts add constraint workouts_sane_values
  check (distance_m >= 0 and distance_m <= 1000000      -- maks 1000 km på én økt
         and moving_time_s >= 0 and moving_time_s <= 604800 -- maks 7 døgn
         and elevation_m >= -1000 and elevation_m <= 100000) not valid;

-- 3. Alltid minst én arrangør ----------------------------------------------------
-- Uten arrangør kan ingen redigere turen, plan eller invitasjoner, og bare service role kan rydde opp.
-- Stopper at siste arrangør forlater turen, fjernes eller gjøres til deltaker.
-- Gjelder ikke når hele turen slettes, eller når arrangøren sletter kontoen sin.
create or replace function keep_one_organizer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role <> 'organizer' then return null; end if;
  if tg_op = 'UPDATE' and new.role = 'organizer' and new.trip_id = old.trip_id then return null; end if;
  if not exists (select 1 from trips where id = old.trip_id) then return null; end if;
  if not exists (select 1 from profiles where id = old.user_id) then return null; end if;
  if not exists (select 1 from trip_members where trip_id = old.trip_id and role = 'organizer') then
    raise exception 'Turen må ha minst én arrangør. Gjør noen andre til arrangør først.'
      using errcode = 'P0001';
  end if;
  return null;
end $$;
revoke execute on function keep_one_organizer() from public, anon, authenticated;

drop trigger if exists trip_members_keep_one_organizer on trip_members;
create constraint trigger trip_members_keep_one_organizer
  after update or delete on trip_members
  deferrable initially deferred
  for each row execute function keep_one_organizer();

-- 4. Medlemskap kan ikke flyttes til en annen tur eller bruker -----------------
-- Arrangører får endre rolle, ikke hvem eller hvilken tur raden gjelder.
drop policy if exists "medlemmer: arrangører endrer roller" on trip_members;
create policy "medlemmer: arrangører endrer roller" on trip_members for update
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

create or replace function trip_members_immutable_keys() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.trip_id <> old.trip_id or new.user_id <> old.user_id then
    raise exception 'Kan bare endre rollen til et medlem.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function trip_members_immutable_keys() from public, anon, authenticated;

drop trigger if exists trip_members_immutable_keys on trip_members;
create trigger trip_members_immutable_keys before update on trip_members
  for each row execute function trip_members_immutable_keys();

-- 5. Indeks for RLS-sjekken på fullføringer --------------------------------------
create index if not exists task_completions_user_id_idx on task_completions (user_id);

-- Angre (kjøres for hånd ved behov, i denne rekkefølgen):
--   drop trigger if exists trip_members_immutable_keys on trip_members;
--   drop function if exists trip_members_immutable_keys();
--   drop trigger if exists trip_members_keep_one_organizer on trip_members;
--   drop function if exists keep_one_organizer();
--   alter table workouts drop constraint if exists workouts_sane_values;
--   alter table workouts drop constraint if exists workouts_manual_no_strava_id;
--   drop index if exists task_completions_user_id_idx;
--   (fremmednøklene kan stå: «on delete set null» endrer ingen data, den hindrer bare at kontosletting stopper.
--    created_by på trips kan settes tilbake til not null hvis ingen rader har null.)
