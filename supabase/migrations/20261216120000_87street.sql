-- 87 Street · store fields on top of the core catalogue
--
-- The 87 Street storefront (index.html) needs a few things the core schema
-- doesn't have: a brand per product, the New / Best seller / Limited tags, a
-- Spanish description, the shop order, and the fragrance details (notes,
-- bottle size and tint). They live in one side table so the core catalogue
-- functions stay as they are.
--
--   product_extras         one row per product, readable when the product is live
--   storefront_87()        the published catalogue plus these fields, in one call
--   assert_publishable()   relaxed: a shop photo (gallery) counts as well as a
--                          rail front photo, and fragrances may use the drawn bottle
--
-- Safe to run again.

create table if not exists public.product_extras (
  product_id text primary key references public.products (id) on delete cascade,
  brand text not null default '' check (char_length(brand) <= 80),
  tags text[] not null default '{}' check (tags <@ array['new', 'best', 'limited']::text[]),
  description_es text not null default '' check (char_length(description_es) <= 4000),
  -- Keep the shop photo's own background instead of showing it as a cut-out.
  plate boolean not null default false,
  -- Fragrances only: { g: 'men'|'women', kind, ml, tint, glass, ratio, views: ['front', …],
  --   notes: { top: {en, es}, heart: {en, es}, base: {en, es} } }
  fragrance jsonb check (fragrance is null or jsonb_typeof(fragrance) = 'object'),
  -- Order in the shop grid, lowest first.
  position integer not null default 0
);

alter table public.product_extras enable row level security;

drop policy if exists product_extras_admin_all on public.product_extras;
create policy product_extras_admin_all on public.product_extras for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists product_extras_public_read on public.product_extras;
create policy product_extras_public_read on public.product_extras for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'active'));

revoke all on table public.product_extras from anon, authenticated;
grant select on table public.product_extras to anon, authenticated;
grant insert, update, delete on table public.product_extras to authenticated;

-- ---------------------------------------------------------------------------
-- The storefront's one call. Runs with the caller's rights, so row level
-- security shows visitors live products only.

create or replace function public.storefront_87()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'catalog', public.catalog_json(false),
    'extras', coalesce((
      select jsonb_object_agg(e.product_id, jsonb_strip_nulls(jsonb_build_object(
        'brand', e.brand, 'tags', to_jsonb(e.tags), 'es', e.description_es, 'plate', e.plate,
        'fragrance', e.fragrance, 'position', e.position
      )))
      from public.product_extras e
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.storefront_87() from public, anon, authenticated;
grant execute on function public.storefront_87() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Publishing. 87 Street shows most pieces from a single shop photo, and only
-- some hang on the rail, so either photo is enough. Fragrances without a photo
-- are drawn as a bottle in their tint.

create or replace function public.assert_publishable(p_product text)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  missing text;
begin
  if not exists (select 1 from public.products where id = p_product and price > 0 and cardinality(sizes) > 0) then
    raise exception 'not_publishable' using detail = 'price_or_sizes';
  end if;
  if not exists (select 1 from public.colorways where product_id = p_product) then
    raise exception 'not_publishable' using detail = 'colorways';
  end if;
  if exists (select 1 from public.products where id = p_product and category_id = 'fragrance') then
    return;
  end if;
  select c.name into missing from public.colorways c
   where c.product_id = p_product
     and not exists (
       select 1 from public.colorway_media cm
        where cm.product_id = c.product_id and cm.colorway_id = c.id and cm.role in ('front', 'gallery')
     )
   limit 1;
  if missing is not null then
    raise exception 'not_publishable' using detail = 'front_image:' || missing;
  end if;
end;
$$;

revoke all on function public.assert_publishable(text) from public, anon, authenticated;
grant execute on function public.assert_publishable(text) to authenticated;
