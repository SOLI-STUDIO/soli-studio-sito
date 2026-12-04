-- SOLI STUDIO: peso prodotti e varianti colore con fotografia dedicata.
-- Eseguire una sola volta nel Supabase SQL Editor del progetto collegato al sito.

alter table public.products
  add column if not exists weight_g integer not null default 0,
  add column if not exists variants jsonb not null default '[]'::jsonb;

alter table public.products
  drop constraint if exists products_weight_g_nonnegative;
alter table public.products
  add constraint products_weight_g_nonnegative check (weight_g >= 0);


-- RLS: il catalogo pubblico legge solo record attivi; gli admin autenticati
-- possono creare, modificare ed eliminare prodotti, categorie e FAQ.
-- La funzione public.is_admin() è già richiamata dal pannello tramite RPC.
alter table public.products enable row level security;
alter table public.categories enable row level security;
alter table public.faqs enable row level security;

drop policy if exists "Public can read active products" on public.products;
create policy "Public can read active products" on public.products
for select to anon, authenticated using (active = true);
drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products" on public.products
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can read active categories" on public.categories;
create policy "Public can read active categories" on public.categories
for select to anon, authenticated using (active = true);
drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories" on public.categories
for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can read active faqs" on public.faqs;
create policy "Public can read active faqs" on public.faqs
for select to anon, authenticated using (active = true);
drop policy if exists "Admins manage faqs" on public.faqs;
create policy "Admins manage faqs" on public.faqs
for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Bucket pubblico per le immagini prodotto/varianti. Le scritture sono riservate
-- agli amministratori riconosciuti dalla funzione public.is_admin().
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Product images are publicly readable" on storage.objects;
create policy "Product images are publicly readable"
on storage.objects for select
using (bucket_id = 'product-images');

drop policy if exists "Admins can upload product images" on storage.objects;
create policy "Admins can upload product images"
on storage.objects for insert to authenticated
with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admins can update product images" on storage.objects;
create policy "Admins can update product images"
on storage.objects for update to authenticated
using (bucket_id = 'product-images' and public.is_admin())
with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admins can delete product images" on storage.objects;
create policy "Admins can delete product images"
on storage.objects for delete to authenticated
using (bucket_id = 'product-images' and public.is_admin());

-- Verifica rapida: controlla che le due colonne siano presenti.
select column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'products'
  and column_name in ('weight_g','variants')
order by column_name;


-- Catalogo digitale: distingue articoli fisici e pattern PDF.
alter table public.products
  add column if not exists kind text not null default 'physical',
  add column if not exists pdf_path text;
alter table public.products drop constraint if exists products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('physical','pattern'));

-- I PDF restano in un bucket privato: non sono esposti con URL pubblici.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pattern-files', 'pattern-files', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/pdf'];
drop policy if exists "Admins manage pattern files" on storage.objects;
create policy "Admins manage pattern files" on storage.objects for all to authenticated
using (bucket_id = 'pattern-files' and public.is_admin())
with check (bucket_id = 'pattern-files' and public.is_admin());
