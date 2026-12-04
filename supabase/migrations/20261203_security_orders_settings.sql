-- SOLI STUDIO: regole di accesso (RLS) per ordini e impostazioni.
-- Eseguire una sola volta nel Supabase SQL Editor, DOPO le migrazioni del 2 dicembre.
-- Effetto: solo gli amministratori riconosciuti da public.is_admin() possono
-- leggere o modificare ordini e impostazioni. I visitatori (anon) non vedono nulla.
-- Le funzioni server che usano la chiave service_role non sono toccate.

do $$
begin
  -- ORDINI: dati personali dei clienti (nomi, email, indirizzi)
  if to_regclass('public.orders') is not null then
    execute 'alter table public.orders enable row level security';
    execute 'alter table public.orders force row level security';
    execute 'revoke all on table public.orders from anon';
    execute 'drop policy if exists "Admins manage orders" on public.orders';
    execute 'create policy "Admins manage orders" on public.orders for all to authenticated using (public.is_admin()) with check (public.is_admin())';
  end if;

  -- IMPOSTAZIONI: modificabili solo dagli amministratori
  if to_regclass('public.settings') is not null then
    execute 'alter table public.settings enable row level security';
    execute 'revoke insert, update, delete on table public.settings from anon';
    execute 'drop policy if exists "Admins manage settings" on public.settings';
    execute 'create policy "Admins manage settings" on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin())';
  end if;
end $$;

-- ===================================================================
-- CONTROLLI (eseguire dopo; sono solo letture, non modificano nulla)
-- ===================================================================

-- 1) Tabelle SENZA RLS: il risultato deve essere VUOTO.
select tablename as tabella_senza_rls
from pg_tables
where schemaname = 'public' and rowsecurity = false;

-- 2) Elenco di tutte le regole: nessuna regola su orders/profiles/admins deve
--    avere roles = {anon} o {public} con qual = true.
select tablename, policyname, roles, cmd, qual
from pg_policies
where schemaname in ('public','storage')
order by tablename, policyname;

-- 3) Come funziona is_admin(): NON deve basarsi su user_metadata
--    (quei dati li può modificare l'utente stesso). Deve leggere una tabella
--    di amministratori che i clienti non possono modificare, oppure app_metadata.
select pg_get_functiondef('public.is_admin()'::regprocedure);

-- 4) Bucket: product-images pubblico (solo foto prodotti), pattern-files privato.
select id, public from storage.buckets;
