-- 87 Street · add the Mixed Motion Jean (pants) to a store that is already running.
--
-- A new, empty store gets this jean from seed-87.sql instead, so this does nothing
-- there. It also does nothing if the jean is already in the store. Photos are
-- served by the site from /media/87/ (cut-outs of the supplied hanger photos).

do $mixed_motion$
declare
  next_position integer;
  next_rail integer;
begin
  if not exists (select 1 from public.products) then
    raise notice 'Mixed Motion Jean skipped: empty store, seed-87.sql adds it.';
    return;
  end if;
  if exists (select 1 from public.products where id = 'mm1' or slug = 'mixed-motion-jean') then
    raise notice 'Mixed Motion Jean skipped: already in the store.';
    return;
  end if;

  select coalesce(max(position), -1) + 1 into next_position from public.product_extras;
  select coalesce(max(position), -1) + 1 into next_rail from public.rail_placements;

  insert into public.media (id, src, alt, width, height, origin) values
    ('m87-mm-jean-front', '/media/87/mm-jean-front.webp', 'Mixed Motion Jean, black', 478, 957, 'supplied'),
    ('m87-rail-mm-jean-front', '/media/87/rail/mm-jean-front.webp', 'Mixed Motion Jean, black, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-mm-jean-back', '/media/87/rail/mm-jean-back.webp', 'Mixed Motion Jean, black, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-mm-jean-side', '/media/87/rail/mm-jean-side.webp', 'Mixed Motion Jean, black, side view on a hanger', 645, 1000, 'supplied')
  on conflict do nothing;

  insert into public.products (id, slug, name, category_id, status, price, summary, description, details, composition, care, fit, fabric, sizes) values
    ('mm1', 'mixed-motion-jean', 'Mixed Motion Jean', 'pants', 'active', 15800, '',
     'Washed black wide leg jean covered in white hand drawn prints: angels, the Mixed Motion stencil and “If you’ve seen it all, close your eyes.” Ripped at one knee.',
     array[]::text[], '', array[]::text[], '', null, array['28', '30', '32', '34', '36']::text[]);

  insert into public.product_extras (product_id, brand, tags, description_es, plate, fragrance, position) values
    ('mm1', '', array['new']::text[],
     'Jean negro lavado de pierna ancha cubierto de estampados blancos dibujados a mano: ángeles, el estarcido Mixed Motion y “If you’ve seen it all, close your eyes.” Roto en una rodilla.',
     false, null, next_position);

  insert into public.colorways (product_id, id, name, swatch, position) values
    ('mm1', 'black', 'Black', '#1d1d20', 1);

  insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
    ('mm1', 'black', 'gallery', 0, 'm87-mm-jean-front'),
    ('mm1', 'black', 'front', 0, 'm87-rail-mm-jean-front'),
    ('mm1', 'black', 'back', 0, 'm87-rail-mm-jean-back'),
    ('mm1', 'black', 'side', 0, 'm87-rail-mm-jean-side');

  insert into public.variants (sku, product_id, colorway_id, size, stock) values
    ('MM1-BLACK-28', 'mm1', 'black', '28', 10),
    ('MM1-BLACK-30', 'mm1', 'black', '30', 10),
    ('MM1-BLACK-32', 'mm1', 'black', '32', 10),
    ('MM1-BLACK-34', 'mm1', 'black', '34', 10),
    ('MM1-BLACK-36', 'mm1', 'black', '36', 10);

  insert into public.rail_placements (product_id, colorway_id, position) values
    ('mm1', 'black', next_rail);

  raise notice 'Mixed Motion Jean added.';
end;
$mixed_motion$;
