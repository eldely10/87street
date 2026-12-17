-- 87 Street · add the Mixed Motion Light Wash Jean (pants) to a store that is already running.
--
-- A new, empty store gets this jean from seed-87.sql instead, so this does nothing
-- there. It also does nothing if the jean is already in the store. Photos are
-- served by the site from /media/87/ (cut-outs of the supplied hanger photos).

do $mixed_motion_light$
declare
  next_position integer;
  next_rail integer;
begin
  if not exists (select 1 from public.products) then
    raise notice 'Mixed Motion Light Wash Jean skipped: empty store, seed-87.sql adds it.';
    return;
  end if;
  if exists (select 1 from public.products where id = 'mm2' or slug = 'mixed-motion-light-wash-jean') then
    raise notice 'Mixed Motion Light Wash Jean skipped: already in the store.';
    return;
  end if;

  select coalesce(max(position), -1) + 1 into next_position from public.product_extras;
  select coalesce(max(position), -1) + 1 into next_rail from public.rail_placements;

  insert into public.media (id, src, alt, width, height, origin) values
    ('m87-mm-jean-blue-front', '/media/87/mm-jean-blue-front.webp', 'Mixed Motion Light Wash Jean, denim', 448, 898, 'supplied'),
    ('m87-rail-mm-jean-blue-front', '/media/87/rail/mm-jean-blue-front.webp', 'Mixed Motion Light Wash Jean, denim, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-mm-jean-blue-back', '/media/87/rail/mm-jean-blue-back.webp', 'Mixed Motion Light Wash Jean, denim, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-mm-jean-blue-side', '/media/87/rail/mm-jean-blue-side.webp', 'Mixed Motion Light Wash Jean, denim, side view on a hanger', 645, 1000, 'supplied')
  on conflict do nothing;

  insert into public.products (id, slug, name, category_id, status, price, summary, description, details, composition, care, fit, fabric, sizes) values
    ('mm2', 'mixed-motion-light-wash-jean', 'Mixed Motion Light Wash Jean', 'pants', 'active', 15800, '',
     'Light blue wide leg jean with a sun faded wash and black hand drawn prints: angels, the Mixed Motion stencil and “If you’ve seen it all, close your eyes.” Ripped at one knee.',
     array[]::text[], '', array[]::text[], '', null, array['28', '30', '32', '34', '36']::text[]);

  insert into public.product_extras (product_id, brand, tags, description_es, plate, fragrance, position) values
    ('mm2', '', array['new']::text[],
     'Jean azul claro de pierna ancha con lavado desgastado y estampados negros dibujados a mano: ángeles, el estarcido Mixed Motion y “If you’ve seen it all, close your eyes.” Roto en una rodilla.',
     false, null, next_position);

  insert into public.colorways (product_id, id, name, swatch, position) values
    ('mm2', 'denim', 'Denim', '#a9bcd6', 1);

  insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
    ('mm2', 'denim', 'gallery', 0, 'm87-mm-jean-blue-front'),
    ('mm2', 'denim', 'front', 0, 'm87-rail-mm-jean-blue-front'),
    ('mm2', 'denim', 'back', 0, 'm87-rail-mm-jean-blue-back'),
    ('mm2', 'denim', 'side', 0, 'm87-rail-mm-jean-blue-side');

  insert into public.variants (sku, product_id, colorway_id, size, stock) values
    ('MM2-DENIM-28', 'mm2', 'denim', '28', 10),
    ('MM2-DENIM-30', 'mm2', 'denim', '30', 10),
    ('MM2-DENIM-32', 'mm2', 'denim', '32', 10),
    ('MM2-DENIM-34', 'mm2', 'denim', '34', 10),
    ('MM2-DENIM-36', 'mm2', 'denim', '36', 10);

  insert into public.rail_placements (product_id, colorway_id, position) values
    ('mm2', 'denim', next_rail);

  raise notice 'Mixed Motion Light Wash Jean added.';
end;
$mixed_motion_light$;
