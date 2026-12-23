-- Blåtur 6: budsjett, delbetalinger med frister og oversikt over hvem som har betalt.
-- * budget_items er hemmelig (kun arrangører): postene kan røpe hvor turen går.
-- * payment_installments og payment_info ser alle på turen: beløp per person, frist og hvordan man betaler.
-- * installment_payments: en rad betyr «betalt». Bare arrangører krysser av. Deltakere ser bare sin egen status.
-- Appen flytter ingen penger. Betalingen skjer i Vipps, og arrangøren registrerer den her.
-- Additiv og idempotent: bare nye tabeller, funksjoner og policyer.

create table if not exists budget_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  title text not null check (title <> ''),
  amount_kr integer not null check (amount_kr between 1 and 10000000),
  per_person boolean not null default false, -- true = beløpet gjelder hver person, false = hele gruppa
  created_at timestamptz not null default now()
);
create index if not exists budget_items_trip_id_idx on budget_items (trip_id);

-- Hvem det betales til. Slettes sammen med kontoen til den som la det inn, fordi nummeret kan være et privat telefonnummer.
create table if not exists payment_info (
  trip_id uuid primary key references trips (id) on delete cascade,
  recipient text,
  -- Bare lenker til Vipps, så knappen aldri kan peke et annet sted. Samme regel som parseVippsUrl i appen.
  vipps_url text check (vipps_url ~ '^https://([a-z0-9-]+\.)*(vipps\.no|vippsmobilepay\.com)/[^[:space:]]*$'),
  vipps_number text check (vipps_number ~ '^[0-9]{4,12}$'),
  created_by uuid not null default auth.uid() references profiles (id) on delete cascade,
  check (vipps_url is not null or vipps_number is not null)
);
create index if not exists payment_info_created_by_idx on payment_info (created_by);

create table if not exists payment_installments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  title text not null check (title <> ''),
  amount_kr integer not null check (amount_kr between 1 and 10000000), -- per person
  due_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists payment_installments_trip_id_due_on_idx on payment_installments (trip_id, due_on);

create table if not exists installment_payments (
  installment_id uuid not null references payment_installments (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  marked_by uuid default auth.uid() references profiles (id) on delete set null,
  paid_at timestamptz not null default now(),
  primary key (installment_id, user_id)
);
create index if not exists installment_payments_user_id_idx on installment_payments (user_id);
create index if not exists installment_payments_marked_by_idx on installment_payments (marked_by);

-- Når noen har betalt, kan ikke beløpet endres og delbetalingen ikke slettes. Ellers ville «betalt» bety noe annet enn
-- det som faktisk ble betalt. Gjelder ikke når hele turen slettes.
create or replace function protect_paid_installment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.amount_kr = old.amount_kr and new.trip_id = old.trip_id then return new; end if;
  if exists (select 1 from installment_payments where installment_id = old.id)
     and exists (select 1 from trips where id = old.trip_id) then
    raise exception 'Noen har allerede betalt denne. Fjern avkryssingene først, eller lag en ny delbetaling for resten.'
      using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace trigger payment_installments_protect_paid before update or delete on payment_installments
  for each row execute function protect_paid_installment();

-- Lås delbetalingen mens en avkryssing lagres, så beløpet ikke kan endres samtidig av en annen arrangør.
create or replace function lock_installment_for_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from payment_installments where id = new.installment_id for share;
  return new;
end $$;

create or replace trigger installment_payments_lock before insert on installment_payments
  for each row execute function lock_installment_for_payment();

-- created_by er den som la inn nummeret. Retter en annen arrangør bare navnet eller lenken, beholdes eieren av nummeret,
-- så det fortsatt forsvinner sammen med eierens konto. Settes alltid her, aldri fra appen.
create or replace function set_payment_info_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.vipps_number is not distinct from old.vipps_number
     and (new.vipps_number is not null or new.vipps_url is not distinct from old.vipps_url) then
    new.created_by := old.created_by;
  else
    new.created_by := coalesce(auth.uid(), new.created_by);
  end if;
  return new;
end $$;

create or replace trigger payment_info_owner before insert or update on payment_info
  for each row execute function set_payment_info_owner();

-- Den som ikke lenger er arrangør, kan ikke fjerne nummeret sitt selv. Da fjernes det automatisk.
create or replace function remove_former_organizer_payment_info() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'organizer' and (tg_op = 'DELETE' or new.role <> 'organizer') then
    delete from payment_info where trip_id = old.trip_id and created_by = old.user_id;
  end if;
  return null;
end $$;

create or replace trigger trip_members_payment_info after update or delete on trip_members
  for each row execute function remove_former_organizer_payment_info();

-- RLS --------------------------------------------------------------------------------
create or replace function installment_trip(i uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select trip_id from payment_installments where id = i;
$$;

alter table budget_items enable row level security;
alter table payment_info enable row level security;
alter table payment_installments enable row level security;
alter table installment_payments enable row level security;

drop policy if exists "budsjett: kun arrangører" on budget_items;
create policy "budsjett: kun arrangører" on budget_items for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

drop policy if exists "betalingsinfo: medlemmer ser" on payment_info;
create policy "betalingsinfo: medlemmer ser" on payment_info for select using (is_trip_member(trip_id));
drop policy if exists "betalingsinfo: arrangører endrer" on payment_info;
create policy "betalingsinfo: arrangører endrer" on payment_info for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

drop policy if exists "delbetalinger: medlemmer ser" on payment_installments;
create policy "delbetalinger: medlemmer ser" on payment_installments for select using (is_trip_member(trip_id));
drop policy if exists "delbetalinger: arrangører endrer" on payment_installments;
create policy "delbetalinger: arrangører endrer" on payment_installments for all
  using (is_trip_organizer(trip_id)) with check (is_trip_organizer(trip_id));

drop policy if exists "betalt: egen status, arrangører ser alle" on installment_payments;
create policy "betalt: egen status, arrangører ser alle" on installment_payments for select
  using (user_id = auth.uid() or is_trip_organizer(installment_trip(installment_id)));
drop policy if exists "betalt: arrangører krysser av medlemmer" on installment_payments;
create policy "betalt: arrangører krysser av medlemmer" on installment_payments for insert with check (
  is_trip_organizer(installment_trip(installment_id)) and marked_by = auth.uid()
  and exists (select 1 from trip_members m where m.trip_id = installment_trip(installment_id) and m.user_id = installment_payments.user_id));
drop policy if exists "betalt: arrangører angrer" on installment_payments;
create policy "betalt: arrangører angrer" on installment_payments for delete
  using (is_trip_organizer(installment_trip(installment_id)));

-- Tilganger ----------------------------------------------------------------------------
-- Eksplisitt, så det virker også når Supabase ikke gir nye tabeller tilgang automatisk. RLS over avgjør hvilke rader.
revoke all on budget_items, payment_info, payment_installments, installment_payments from anon;
grant select, insert, update, delete on budget_items, payment_info, payment_installments to authenticated;
grant select, insert, delete on installment_payments to authenticated;
revoke update on installment_payments from authenticated;
grant all on budget_items, payment_info, payment_installments, installment_payments to service_role;
revoke execute on function protect_paid_installment(), lock_installment_for_payment(), set_payment_info_owner(),
  remove_former_organizer_payment_info() from public, anon, authenticated;
