-- Blåtur 4/4 (bare data): profiler for brukere som logget inn før migreringene ble kjørt.
-- Triggeren fra 0001 lager profil ved første innlogging, men fanger ikke brukere som fantes fra før.
-- Trygt å kjøre flere ganger: eksisterende profiler røres ikke.
insert into profiles (id, display_name, avatar_url)
select u.id,
       coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1), ''),
       u.raw_user_meta_data ->> 'avatar_url'
from auth.users u
on conflict (id) do nothing;
