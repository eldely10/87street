-- 87 Street · add the Emotion Sleeveless Tee (shirts) and the DUAA Logo Denim Short (shorts)
-- to a store that is already running.
--
-- A new, empty store gets both from seed-87.sql instead, so this does nothing there.
-- Each piece is also skipped if it is already in the store. Photos are served by the
-- site from /media/87/ (cut-outs of the supplied hanger photos).
--
-- The tee goes on the rail after the last top, before the bottoms. The short has no
-- side photo yet, so it is in the shop but not on the rail.

do $emotion_duaa$
declare
  next_position integer;
  next_rail integer;
begin
  if not exists (select 1 from public.products) then
    raise notice 'Emotion tee and DUAA short skipped: empty store, seed-87.sql adds them.';
    return;
  end if;

  select coalesce(max(position), -1) + 1 into next_position from public.product_extras;

  if exists (select 1 from public.products where id = 'me1' or slug = 'emotion-sleeveless-tee') then
    raise notice 'Emotion Sleeveless Tee skipped: already in the store.';
  else
    select coalesce(max(r.position), -1) + 1 into next_rail
      from public.rail_placements r
      join public.products p on p.id = r.product_id
     where p.category_id not in ('pants', 'shorts');
    update public.rail_placements set position = position + 1 where position >= next_rail;

    insert into public.media (id, src, alt, width, height, origin) values
      ('m87-me-tank-front', '/media/87/me-tank-front.webp', 'Emotion Sleeveless Tee, black', 579, 783, 'supplied'),
      ('m87-rail-me-tank-front', '/media/87/rail/me-tank-front.webp', 'Emotion Sleeveless Tee, black, front view on a hanger', 645, 1000, 'supplied'),
      ('m87-rail-me-tank-back', '/media/87/rail/me-tank-back.webp', 'Emotion Sleeveless Tee, black, back view on a hanger', 645, 1000, 'supplied'),
      ('m87-rail-me-tank-side', '/media/87/rail/me-tank-side.webp', 'Emotion Sleeveless Tee, black, side view on a hanger', 645, 1000, 'supplied')
    on conflict do nothing;

    insert into public.products (id, slug, name, category_id, status, price, summary, description, details, composition, care, fit, fabric, sizes) values
      ('me1', 'emotion-sleeveless-tee', 'Emotion Sleeveless Tee', 'tee', 'active', 9800, '',
       'Washed black sleeveless tee with raw cut armholes and hem, and a cream collage print on the front: EMOTION in cut-out letters, faces and “No promise of tomorrow.” Plain back.',
       array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]);

    insert into public.product_extras (product_id, brand, tags, description_es, plate, fragrance, position) values
      ('me1', '', array['new']::text[],
       'Camiseta sin mangas negro lavado con sisas y bajo sin rematar, y un estampado collage color crema al frente: EMOTION en letras recortadas, rostros y “No promise of tomorrow.” Espalda lisa.',
       false, null, next_position);
    next_position := next_position + 1;

    insert into public.colorways (product_id, id, name, swatch, position) values
      ('me1', 'black', 'Black', '#1d1d20', 1);

    insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
      ('me1', 'black', 'gallery', 0, 'm87-me-tank-front'),
      ('me1', 'black', 'front', 0, 'm87-rail-me-tank-front'),
      ('me1', 'black', 'back', 0, 'm87-rail-me-tank-back'),
      ('me1', 'black', 'side', 0, 'm87-rail-me-tank-side');

    insert into public.variants (sku, product_id, colorway_id, size, stock) values
      ('ME1-BLACK-S', 'me1', 'black', 'S', 10),
      ('ME1-BLACK-M', 'me1', 'black', 'M', 10),
      ('ME1-BLACK-L', 'me1', 'black', 'L', 10),
      ('ME1-BLACK-XL', 'me1', 'black', 'XL', 10);

    insert into public.rail_placements (product_id, colorway_id, position) values
      ('me1', 'black', next_rail);

    raise notice 'Emotion Sleeveless Tee added.';
  end if;

  if exists (select 1 from public.products where id = 'du1' or slug = 'logo-denim-short') then
    raise notice 'DUAA Logo Denim Short skipped: already in the store.';
  else
    insert into public.media (id, src, alt, width, height, origin) values
      ('m87-duaa-short-front', '/media/87/duaa-short-front.webp', 'DUAA Logo Denim Short, denim', 672, 810, 'supplied')
    on conflict do nothing;

    insert into public.products (id, slug, name, category_id, status, price, summary, description, details, composition, care, fit, fabric, sizes) values
      ('du1', 'logo-denim-short', 'Logo Denim Short', 'shorts', 'active', 11000, '',
       'Light wash denim short with a faded DUAA print, a rhinestone arc, white flower patches down both sides, a cream drawcord and a raw frayed hem.',
       array[]::text[], '', array[]::text[], '', null, array['28', '30', '32', '34', '36']::text[]);

    insert into public.product_extras (product_id, brand, tags, description_es, plate, fragrance, position) values
      ('du1', 'DUAA', array['new']::text[],
       'Short de mezclilla de lavado claro con el estampado DUAA desgastado, un arco de pedrería, parches de flores blancos a ambos lados, cordón crema y bajo deshilachado.',
       false, null, next_position);

    insert into public.colorways (product_id, id, name, swatch, position) values
      ('du1', 'denim', 'Denim', '#a9bcd6', 1);

    insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
      ('du1', 'denim', 'gallery', 0, 'm87-duaa-short-front');

    insert into public.variants (sku, product_id, colorway_id, size, stock) values
      ('DU1-DENIM-28', 'du1', 'denim', '28', 10),
      ('DU1-DENIM-30', 'du1', 'denim', '30', 10),
      ('DU1-DENIM-32', 'du1', 'denim', '32', 10),
      ('DU1-DENIM-34', 'du1', 'denim', '34', 10),
      ('DU1-DENIM-36', 'du1', 'denim', '36', 10);

    raise notice 'DUAA Logo Denim Short added.';
  end if;
end;
$emotion_duaa$;
