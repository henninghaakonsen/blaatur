-- Profiler opprettes av en trigger på auth.users (0001). Brukere som logget inn FØR migreringene ble kjørt,
-- har derfor ingen profil, og create_trip/join_trip feiler på fremmednøkkelen til profiles.
-- Denne migreringen lager manglende profiler, og sørger for at funksjonene ordner det selv framover.

insert into profiles (id, display_name, avatar_url)
select u.id,
       coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1), ''),
       u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do nothing;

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
revoke execute on function ensure_profile() from public, anon, authenticated;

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
  insert into trip_invites (trip_id, role) values (t, 'participant'), (t, 'organizer');
  return t;
end $$;

create or replace function join_trip(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv trip_invites;
begin
  if auth.uid() is null then raise exception 'ikke innlogget'; end if;
  perform ensure_profile();
  select * into inv from trip_invites where code = lower(trim(p_code));
  if not found then raise exception 'ugyldig kode'; end if;
  insert into trip_members (trip_id, user_id, role) values (inv.trip_id, auth.uid(), inv.role)
  on conflict (trip_id, user_id) do update
    set role = case when excluded.role = 'organizer' then 'organizer'::trip_role else trip_members.role end;
  return inv.trip_id;
end $$;
grant execute on function create_trip(text, date, date), join_trip(text) to authenticated;
