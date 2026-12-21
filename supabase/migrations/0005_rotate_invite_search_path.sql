-- rotate_invite kaller gen_random_bytes fra pgcrypto. På Supabase ligger pgcrypto i skjemaet «extensions»,
-- men funksjonen har search_path = public, så «Ny lenke» feilet med «function gen_random_bytes(integer) does not exist».
-- Samme funksjon som i 0001, bare med extensions i search_path. Idempotent; angre ved å kjøre definisjonen fra 0001.
create or replace function rotate_invite(p_trip uuid, p_role trip_role) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  if not is_trip_organizer(p_trip) then raise exception 'kun arrangører'; end if;
  update trip_invites set code = encode(gen_random_bytes(6), 'hex'), created_at = now()
  where trip_id = p_trip and role = p_role returning code into c;
  return c;
end $$;
grant execute on function rotate_invite(uuid, trip_role) to authenticated;
