-- Blåtur 10: deltakervisning. En arrangør kan se turen slik deltakerne ser den.
-- * Appen sender turens id i hodet x-view-as-participant. Da svarer is_trip_organizer «nei» for den turen, og alle
--   tilgangsreglene behandler arrangøren som en deltaker. Slik er det samme filter som for ekte deltakere, ikke en kopi.
-- * Hodet kan bare fjerne tilgang, aldri gi: brukeren må fortsatt stå som arrangør i trip_members for å få «ja».
-- * Rollen i trip_members endres ikke, og andre turer påvirkes ikke.
-- * Nye tilgangsregler må bruke is_trip_organizer, og ikke lese rollen selv. Ellers viser deltakervisningen for mye.
-- PostgREST legger hodene i request.headers. Innstillingen mangler eller er tom i andre tilkoblinger, derfor nullif.
-- Additiv og idempotent.

create or replace function is_trip_organizer(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-view-as-participant', '') <> t::text
    and exists (select 1 from trip_members where trip_id = t and user_id = auth.uid() and role = 'organizer');
$$;
