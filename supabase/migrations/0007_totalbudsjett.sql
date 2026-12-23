-- Blåtur 7: ett totalbeløp per person for hele turen, i stedet for budsjettposter. Beløpet deles i delbetalinger (0006).
-- budget_items fra 0006 brukes ikke lenger av appen, men blir stående med dataene sine.
-- Additiv og idempotent: én ny tabell, og bare turer uten totalbeløp får et regnet ut fra gamle poster.

create table if not exists trip_budgets (
  trip_id uuid primary key references trips (id) on delete cascade,
  per_person_kr integer not null check (per_person_kr between 1 and 10000000)
);

alter table trip_budgets enable row level security;
drop policy if exists "totalbudsjett: kun arrangører" on trip_budgets;
create policy "totalbudsjett: kun arrangører" on trip_budgets for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

revoke all on trip_budgets from anon;
grant select, insert, update, delete on trip_budgets to authenticated;
grant all on trip_budgets to service_role;

-- Samme regnestykke som appen brukte: hele summen deles på antall personer og rundes opp til slutt.
insert into trip_budgets (trip_id, per_person_kr)
select b.trip_id, least(10000000, ceil(
  sum(case when b.per_person then b.amount_kr * m.people else b.amount_kr end)::numeric / max(m.people)))::int
from budget_items b
join (select trip_id, count(*) as people from trip_members group by trip_id) m on m.trip_id = b.trip_id
group by b.trip_id
on conflict (trip_id) do nothing;
