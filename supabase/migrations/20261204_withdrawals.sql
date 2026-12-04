-- SOLI STUDIO: funzione di recesso online (art. 54-bis Codice del Consumo).
-- Eseguire una sola volta nel Supabase SQL Editor.
-- Crea la tabella dei recessi e la funzione che i clienti usano per inviarli.
-- I clienti possono SOLO inviare una richiesta; leggerle e gestirle è riservato all'admin.

create table if not exists public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_at timestamptz not null default now(),
  customer_name text not null,
  customer_email text not null,
  order_ref text not null,
  items text,
  note text,
  status text not null default 'ricevuto'
);

alter table public.withdrawals enable row level security;
alter table public.withdrawals force row level security;
revoke all on table public.withdrawals from anon;
revoke all on table public.withdrawals from authenticated;
grant select, update on table public.withdrawals to authenticated;

drop policy if exists "Admins read withdrawals" on public.withdrawals;
create policy "Admins read withdrawals" on public.withdrawals
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins update withdrawals" on public.withdrawals;
create policy "Admins update withdrawals" on public.withdrawals
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Funzione pubblica per inviare un recesso: controlla i dati, salva la richiesta
-- e restituisce il codice della ricevuta con data e ora del server.
create or replace function public.submit_withdrawal(
  p_name text, p_email text, p_order text, p_items text default null, p_note text default null
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_ts timestamptz := now();
begin
  p_name  := btrim(coalesce(p_name, ''));
  p_email := lower(btrim(coalesce(p_email, '')));
  p_order := btrim(coalesce(p_order, ''));
  p_items := nullif(btrim(coalesce(p_items, '')), '');
  p_note  := nullif(btrim(coalesce(p_note, '')), '');

  if length(p_name) < 2 or length(p_name) > 120 then raise exception 'invalid_name'; end if;
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 200 then raise exception 'invalid_email'; end if;
  if length(p_order) < 1 or length(p_order) > 120 then raise exception 'invalid_order'; end if;
  if length(coalesce(p_items, '')) > 2000 or length(coalesce(p_note, '')) > 2000 then raise exception 'too_long'; end if;

  -- Limite anti-abuso: al massimo 5 richieste all'ora dalla stessa email.
  if (select count(*) from public.withdrawals
      where customer_email = p_email and created_at > v_ts - interval '1 hour') >= 5 then
    raise exception 'too_many';
  end if;

  v_code := 'REC-' || to_char(v_ts at time zone 'Europe/Rome', 'YYYYMMDD') || '-' ||
            upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));

  insert into public.withdrawals (code, created_at, customer_name, customer_email, order_ref, items, note)
  values (v_code, v_ts, p_name, p_email, p_order, p_items, p_note);

  return json_build_object('code', v_code, 'created_at', v_ts);
end $$;

revoke all on function public.submit_withdrawal(text, text, text, text, text) from public;
grant execute on function public.submit_withdrawal(text, text, text, text, text) to anon, authenticated;

-- Controllo: deve restituire la tabella withdrawals con rowsecurity = true
select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename = 'withdrawals';
