-- 87 Street · hang the DUAA Logo Denim Short (du1) on the rail.
--
-- Adds its front, back and side hanger photos and a rail place at the end of the rail.
-- The side view is a stand-in built from the front and back photos until a real side
-- photo is supplied; replacing /media/87/rail/duaa-short-side.webp is enough to swap it.
--
-- A new, empty store gets all of this from seed-87.sql instead, so this does nothing
-- there. It also does nothing if the short is missing or already on the rail.

do $duaa_rail$
begin
  if not exists (select 1 from public.products) then
    raise notice 'DUAA short rail skipped: empty store, seed-87.sql adds it.';
    return;
  end if;
  if not exists (select 1 from public.colorways where product_id = 'du1' and id = 'denim') then
    raise notice 'DUAA short rail skipped: du1 denim is not in the store.';
    return;
  end if;
  if exists (select 1 from public.rail_placements where product_id = 'du1') then
    raise notice 'DUAA short rail skipped: already on the rail.';
    return;
  end if;

  insert into public.media (id, src, alt, width, height, origin) values
    ('m87-rail-duaa-short-front', '/media/87/rail/duaa-short-front.webp', 'DUAA Logo Denim Short, denim, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-duaa-short-back', '/media/87/rail/duaa-short-back.webp', 'DUAA Logo Denim Short, denim, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-duaa-short-side', '/media/87/rail/duaa-short-side.webp', 'DUAA Logo Denim Short, denim, side view on a hanger', 645, 1000, 'supplied')
  on conflict do nothing;

  insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
    ('du1', 'denim', 'front', 0, 'm87-rail-duaa-short-front'),
    ('du1', 'denim', 'back', 0, 'm87-rail-duaa-short-back'),
    ('du1', 'denim', 'side', 0, 'm87-rail-duaa-short-side')
  on conflict do nothing;

  insert into public.rail_placements (product_id, colorway_id, position)
    select 'du1', 'denim', coalesce(max(position), -1) + 1 from public.rail_placements;

  raise notice 'DUAA Logo Denim Short is on the rail.';
end;
$duaa_rail$;
