-- SOLI STUDIO: ordini con codice e stato, "I miei ordini", collegamento ordine all'account, preferiti.
-- Eseguire una sola volta nel Supabase SQL Editor, DOPO 20261203_security_orders_settings.sql.

-- ===================== ORDINI =====================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.orders add column if not exists code text;
alter table public.orders add column if not exists user_id uuid;
alter table public.orders add column if not exists status text not null default 'in_attesa_pagamento';
alter table public.orders add column if not exists payment_status text not null default 'in_attesa';
alter table public.orders add column if not exists payment_ref text;
alter table public.orders add column if not exists customer_name text;
alter table public.orders add column if not exists customer_email text;
alter table public.orders add column if not exists customer_phone text;
alter table public.orders add column if not exists shipping_address jsonb;
alter table public.orders add column if not exists items jsonb;
alter table public.orders add column if not exists amount_items numeric(10,2);
alter table public.orders add column if not exists amount_shipping numeric(10,2);
alter table public.orders add column if not exists amount_total numeric(10,2);
alter table public.orders add column if not exists currency text not null default 'EUR';
alter table public.orders add column if not exists lang text not null default 'it';
alter table public.orders add column if not exists tracking_code text;
alter table public.orders add column if not exists status_updated_at timestamptz not null default now();

create unique index if not exists orders_code_key on public.orders (code);
create index if not exists orders_user_id_idx on public.orders (user_id);

-- Stati ammessi
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in
  ('in_attesa_pagamento','ricevuto','in_lavorazione','spedito','consegnato','annullato','rimborsato')) not valid;

-- Aggiorna la data dell'ultimo cambio di stato
create or replace function public.orders_touch_status() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status or new.tracking_code is distinct from old.tracking_code then
    new.status_updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists orders_touch_status on public.orders;
create trigger orders_touch_status before update on public.orders
  for each row execute function public.orders_touch_status();

-- Regole di accesso: l'admin gestisce tutto (regola già esistente "Admins manage orders"),
-- il cliente con account può solo LEGGERE i propri ordini già pagati.
alter table public.orders enable row level security;
alter table public.orders force row level security;
revoke all on table public.orders from anon;
grant select on table public.orders to authenticated;

drop policy if exists "Customers read own orders" on public.orders;
create policy "Customers read own orders" on public.orders
  for select to authenticated
  using (user_id = auth.uid() and status <> 'in_attesa_pagamento');

-- Collegare un ordine fatto senza account: servono codice ordine + email usata per l'ordine.
create or replace function public.claim_order(p_code text, p_email text) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_owner uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select code, user_id into v_code, v_owner from public.orders
   where upper(code) = upper(btrim(p_code))
     and lower(customer_email) = lower(btrim(p_email))
     and status <> 'in_attesa_pagamento'
   limit 1;
  if not found then raise exception 'not_found'; end if;
  if v_owner is not null and v_owner <> v_uid then raise exception 'already_linked'; end if;
  update public.orders set user_id = v_uid where code = v_code;
  return json_build_object('ok', true, 'code', v_code);
end $$;

revoke all on function public.claim_order(text, text) from public;
grant execute on function public.claim_order(text, text) to authenticated;

-- ===================== PREFERITI =====================
create table if not exists public.favorites (
  user_id uuid not null default auth.uid(),
  product_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.favorites enable row level security;
alter table public.favorites force row level security;
revoke all on table public.favorites from anon;
grant select, insert, delete on table public.favorites to authenticated;

drop policy if exists "Own favorites read" on public.favorites;
create policy "Own favorites read" on public.favorites for select to authenticated using (user_id = auth.uid());
drop policy if exists "Own favorites insert" on public.favorites;
create policy "Own favorites insert" on public.favorites for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Own favorites delete" on public.favorites;
create policy "Own favorites delete" on public.favorites for delete to authenticated using (user_id = auth.uid());

-- ===================== CONTROLLO =====================
select tablename, rowsecurity from pg_tables
 where schemaname = 'public' and tablename in ('orders','favorites') order by tablename;
