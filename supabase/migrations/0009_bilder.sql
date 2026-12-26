-- Blåtur 9: bilder på oppgaver.
-- * Alle på turen kan legge bilder på alle synlige oppgaver.
-- * photo_required: oppgaven blir ikke godkjent før deltakeren har lagt til et bilde.
--   - Løses den ved avkrysning, krysses den av når bildet kommer inn.
--   - Løses den av økter, må både økta og bildet være på plass. Ett bilde holder, også for ukemål.
--   - Fjernes det siste bildet, faller godkjenningen bort. Slik kan en arrangør også avvise et bilde.
-- * Filene ligger i en privat bøtte uten tilgangsregler, så bare serveren (service role) når dem. Serveren fjerner
--   metadata (også posisjon) før lagring. Derfor kan heller ingen skrive rader i task_photos direkte.
-- * Databasen kan ikke slette filer. Når en rad forsvinner, uansett grunn, legges stien i photo_deletions, og serveren
--   sletter filen (src/lib/photos.ts).
-- Additiv og idempotent. evaluate_workout_tasks er ikke endret: kravet håndheves av en trigger på task_completions.

alter table sidequest_tasks add column if not exists photo_required boolean not null default false;

create table if not exists task_photos (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references sidequest_tasks (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists task_photos_task_id_user_id_idx on task_photos (task_id, user_id);
create index if not exists task_photos_user_id_idx on task_photos (user_id);

create table if not exists photo_deletions (
  path text primary key,
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-photos', 'task-photos', false, 4194304, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Tilgang ---------------------------------------------------------------------
alter table task_photos enable row level security;
alter table photo_deletions enable row level security; -- ingen regler: bare service role

-- Den som ser oppgaven, ser bildene. Reglene på sidequest_tasks gjelder i underspørringen, så skjulte sidequests er skjult.
drop policy if exists "bilder: de som ser oppgaven" on task_photos;
create policy "bilder: de som ser oppgaven" on task_photos for select
  using (user_id = auth.uid() or exists (select 1 from sidequest_tasks k where k.id = task_id));
drop policy if exists "bilder: slett egne, arrangører alle" on task_photos;
create policy "bilder: slett egne, arrangører alle" on task_photos for delete
  using (user_id = auth.uid() or is_trip_organizer(task_trip(task_id)));

revoke all on task_photos, photo_deletions from anon, authenticated;
grant select, delete on task_photos to authenticated;
grant all on task_photos, photo_deletions to service_role;

-- Bildekravet -----------------------------------------------------------------
create or replace function require_task_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Samme lås som i task_photo_removed: avkrysning og sletting av siste bilde samtidig skal ikke gi godkjenning uten bilde.
  perform pg_advisory_xact_lock(hashtextextended(new.task_id::text || new.user_id::text, 0));
  if not exists (select 1 from sidequest_tasks where id = new.task_id and photo_required)
     or exists (select 1 from task_photos where task_id = new.task_id and user_id = new.user_id)
     -- Godkjent før bilde ble påkrevd: beholdes, og ukemål kan fortsatt oppdateres.
     or exists (select 1 from task_completions where task_id = new.task_id and user_id = new.user_id) then
    return new;
  end if;
  if new.source = 'workout' then return null; end if; -- prøves på nytt når bildet kommer
  raise exception 'Legg til et bilde for å få oppgaven godkjent.' using errcode = 'P0001';
end $$;

create or replace trigger task_completions_require_photo before insert on task_completions
  for each row execute function require_task_photo();

create or replace function task_photo_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare task sidequest_tasks;
begin
  select * into task from sidequest_tasks where id = new.task_id;
  if not task.photo_required then return null; end if;
  if task.rule = 'workout' then
    perform evaluate_workout_tasks(new.user_id);
  else
    insert into task_completions (task_id, user_id, source) values (new.task_id, new.user_id, 'manual')
    on conflict (task_id, user_id) do nothing;
  end if;
  return null;
end $$;

create or replace trigger task_photos_added after insert on task_photos
  for each row execute function task_photo_added();

create or replace function task_photo_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(old.task_id::text || old.user_id::text, 0));
  insert into photo_deletions (path) values (old.path) on conflict (path) do nothing;
  if exists (select 1 from sidequest_tasks where id = old.task_id and photo_required)
     and not exists (select 1 from task_photos where task_id = old.task_id and user_id = old.user_id) then
    delete from task_completions where task_id = old.task_id and user_id = old.user_id;
  end if;
  return null;
end $$;

create or replace trigger task_photos_removed after delete on task_photos
  for each row execute function task_photo_removed();

-- Fjernes kravet, kan økter som manglet bilde, gi poeng med en gang.
create or replace function task_photo_requirement_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.rule = 'workout' and not new.photo_required then
    for u in select m.user_id from trip_members m join sidequests s on s.trip_id = m.trip_id where s.id = new.sidequest_id loop
      perform evaluate_workout_tasks(u);
    end loop;
  end if;
  return null;
end $$;

create or replace trigger sidequest_tasks_photo_required after update of photo_required on sidequest_tasks
  for each row when (old.photo_required is distinct from new.photo_required)
  execute function task_photo_requirement_changed();

-- Den som ikke er med lenger, kan ikke slette bildene sine selv, så de slettes når medlemskapet forsvinner.
create or replace function member_photos_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from task_photos p using sidequest_tasks k, sidequests s
  where p.user_id = old.user_id and k.id = p.task_id and s.id = k.sidequest_id and s.trip_id = old.trip_id;
  return null;
end $$;

create or replace trigger trip_members_remove_photos after delete on trip_members
  for each row execute function member_photos_removed();

revoke execute on function require_task_photo(), task_photo_added(), task_photo_removed(), task_photo_requirement_changed(),
  member_photos_removed() from public, anon, authenticated;
