-- SOLI STUDIO: dal pagamento online alle RICHIESTE.
-- Il cliente invia una richiesta, tu la confermi via email con totale e metodo di pagamento,
-- il lavoro inizia dopo il pagamento.
-- Eseguire una sola volta nel Supabase SQL Editor, DOPO 20261204_orders_accounts_favorites.sql.

-- Nuovi dati della richiesta
alter table public.orders add column if not exists confirmed_at timestamptz;
alter table public.orders add column if not exists payment_due date;
alter table public.orders add column if not exists paid_at timestamptz;
alter table public.orders add column if not exists start_date date;
alter table public.orders add column if not exists production_time text;
alter table public.orders add column if not exists final_total numeric(10,2);
alter table public.orders add column if not exists payment_method text;
alter table public.orders add column if not exists admin_note text;

-- Nuovi stati
alter table public.orders drop constraint if exists orders_status_check;
update public.orders set status = 'richiesta'      where status = 'in_attesa_pagamento';
update public.orders set status = 'in_lavorazione' where status = 'ricevuto';
alter table public.orders alter column status set default 'richiesta';
alter table public.orders add constraint orders_status_check check (status in
  ('richiesta','confermata','in_lavorazione','spedito','consegnato','annullato','rimborsato'));

create or replace function public.orders_touch_status() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status or new.tracking_code is distinct from old.tracking_code then
    new.status_updated_at := now();
  end if;
  return new;
end $$;

-- Il cliente con account vede tutte le sue richieste, in qualsiasi stato
drop policy if exists "Customers read own orders" on public.orders;
create policy "Customers read own orders" on public.orders
  for select to authenticated
  using (user_id = auth.uid());

-- Collegare una richiesta fatta senza account (codice + email usata), in qualsiasi stato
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
   limit 1;
  if not found then raise exception 'not_found'; end if;
  if v_owner is not null and v_owner <> v_uid then raise exception 'already_linked'; end if;
  update public.orders set user_id = v_uid where code = v_code;
  return json_build_object('ok', true, 'code', v_code);
end $$;
revoke all on function public.claim_order(text, text) from public;
grant execute on function public.claim_order(text, text) to authenticated;

-- Controllo: deve mostrare gli stati presenti (dopo la conversione)
select status, count(*) from public.orders group by status order by status;
