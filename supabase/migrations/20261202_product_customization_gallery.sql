-- SOLI STUDIO: gallery prodotto e tempi di realizzazione personalizzati
-- Eseguire una sola volta in Supabase SQL Editor. RLS resta attivo.
alter table public.products
  add column if not exists gallery jsonb not null default '[]'::jsonb,
  add column if not exists production_days integer not null default 14;

alter table public.products drop constraint if exists products_production_days_positive;
alter table public.products add constraint products_production_days_positive check (production_days >= 1 and production_days <= 365);

-- Le opzioni con supplemento sono salvate nel JSONB options già presente:
-- {"fields":["size","yarn"],"sizes":[{"name":"S","price_delta":0}],"yarns":[{"name":"Cotone","price_delta":0}]}
-- Nessuna policy RLS viene disattivata o resa più permissiva da questa migrazione.


-- Privilegi SQL di base: non sostituiscono RLS. Le policy continuano a
-- limitare le scritture agli amministratori tramite public.is_admin().
grant select on table public.products, public.categories, public.faqs to anon;
grant select, insert, update, delete on table public.products, public.categories, public.faqs to authenticated;
