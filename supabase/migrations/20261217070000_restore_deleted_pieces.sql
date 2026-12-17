-- 87 Street · put back 12 pieces that were deleted from the running store on 2026-12-17:
-- the 5 RAG pieces (rg1-rg5), the Script Logo Tee (as3), both caps (as4, as7) and
-- 4 fragrances (f1-f4). Rows are copied from seed-87.sql, so each piece comes back
-- with the same photos, sizes, stock (10 each), prices and texts as when it was seeded.
--
-- A new, empty store gets these from seed-87.sql instead, so this does nothing there.
-- Rows that are still in the store are left as they are (on conflict do nothing).
-- The rail is renumbered so the RAG pieces hang first again, before the other tops
-- and the bottoms, as on the site before.

do $restore_pieces$
begin
  if not exists (select 1 from public.products) then
    raise notice 'Restore skipped: empty store, seed-87.sql adds these pieces.';
    return;
  end if;

  insert into public.categories (id, label, position) values
    ('hoodie', 'Hoodies', 0),
    ('jacket', 'Jackets', 1),
    ('tee', 'Tees', 2),
    ('pants', 'Pants', 3),
    ('shorts', 'Shorts', 4),
    ('cap', 'Caps', 5),
    ('fragrance', 'Fragrance', 6)
  on conflict do nothing;

  insert into public.media (id, src, alt, width, height, origin) values
    ('m87-tee-script', '/media/87/tee-script.webp', 'Almost Someday Script Logo Tee, cream', 760, 900, 'supplied'),
    ('m87-cap-hound', '/media/87/cap-hound.webp', 'Almost Someday Houndstooth AL Cap, houndstooth', 900, 823, 'supplied'),
    ('m87-cap-cupid', '/media/87/cap-cupid.webp', 'Almost Someday Cupid Cap, white', 900, 697, 'supplied'),
    ('m87-rag-hoodie-front', '/media/87/rag-hoodie-front.webp', 'RAG Jharokha Paisley Hoodie, sky', 1095, 1400, 'supplied'),
    ('m87-rag-tank-front', '/media/87/rag-tank-front.webp', 'RAG Faith Stayed Tank Top, black', 855, 1400, 'supplied'),
    ('m87-rag-jacket-front', '/media/87/rag-jacket-front.webp', 'RAG Tapestry Jungle Biker Jacket, forest', 1059, 1400, 'supplied'),
    ('m87-rag-tee-front', '/media/87/rag-tee-front.webp', 'RAG Spirit of the Forest Tee, red', 1133, 1400, 'supplied'),
    ('m87-rag-harrington-front', '/media/87/rag-harrington-front.webp', 'RAG Studded Suede Harrington, crimson', 1081, 1400, 'supplied'),
    ('m87-rail-rag-hoodie-front', '/media/87/rail/rag-hoodie-front.webp', 'RAG Jharokha Paisley Hoodie, sky, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-hoodie-back', '/media/87/rail/rag-hoodie-back.webp', 'RAG Jharokha Paisley Hoodie, sky, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-hoodie-side', '/media/87/rail/rag-hoodie-side.webp', 'RAG Jharokha Paisley Hoodie, sky, side view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tank-front', '/media/87/rail/rag-tank-front.webp', 'RAG Faith Stayed Tank Top, black, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tank-back', '/media/87/rail/rag-tank-back.webp', 'RAG Faith Stayed Tank Top, black, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tank-side', '/media/87/rail/rag-tank-side.webp', 'RAG Faith Stayed Tank Top, black, side view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-jacket-front', '/media/87/rail/rag-jacket-front.webp', 'RAG Tapestry Jungle Biker Jacket, forest, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-jacket-back', '/media/87/rail/rag-jacket-back.webp', 'RAG Tapestry Jungle Biker Jacket, forest, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-jacket-side', '/media/87/rail/rag-jacket-side.webp', 'RAG Tapestry Jungle Biker Jacket, forest, side view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tee-front', '/media/87/rail/rag-tee-front.webp', 'RAG Spirit of the Forest Tee, red, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tee-back', '/media/87/rail/rag-tee-back.webp', 'RAG Spirit of the Forest Tee, red, back view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-tee-side', '/media/87/rail/rag-tee-side.webp', 'RAG Spirit of the Forest Tee, red, side view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-harrington-front', '/media/87/rail/rag-harrington-front.webp', 'RAG Studded Suede Harrington, crimson, front view on a hanger', 645, 1000, 'supplied'),
    ('m87-rail-rag-harrington-side', '/media/87/rail/rag-harrington-side.webp', 'RAG Studded Suede Harrington, crimson, side view on a hanger', 645, 1000, 'supplied')
  on conflict do nothing;

  insert into public.products (id, slug, name, category_id, status, price, summary, description, details, composition, care, fit, fabric, sizes) values
    ('as3', 'script-logo-tee', 'Script Logo Tee', 'tee', 'active', 5800, '', 'Heavy cream tee with raw edge seams and the puff print Almost Someday script on the chest.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('as4', 'houndstooth-al-cap', 'Houndstooth AL Cap', 'cap', 'active', 4800, '', 'Houndstooth crown, suede brim and a raised AL monogram stitched in cream.', array[]::text[], '', array[]::text[], '', null, array['One size']::text[]),
    ('as7', 'cupid-cap', 'Cupid Cap', 'cap', 'active', 4500, '', 'White crown, bright blue brim and Almost Someday embroidered over a cupid.', array[]::text[], '', array[]::text[], '', null, array['One size']::text[]),
    ('rg1', 'jharokha-paisley-hoodie', 'Jharokha Paisley Hoodie', 'hoodie', 'active', 24700, '', 'All-over paisley fleece hoodie with appliqué patchwork panels and an arched architectural print on the back. Brushed fleece inside, raw-edge patches outside.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('rg2', 'faith-stayed-tank-top', 'Faith Stayed Tank Top', 'tee', 'active', 9800, '', 'Washed-black sleeveless tee with a hand-brushed FAITH print on the front and a gothic triple cross on the back. Boxy fit, heavyweight cotton.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('rg3', 'tapestry-jungle-biker-jacket', 'Tapestry Jungle Biker Jacket', 'jacket', 'active', 29300, '', 'Biker jacket cut from a heavy woven tapestry in green, rust and black, with an asymmetric zip, a sun motif at the chest and a raw frayed hem.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('rg4', 'spirit-of-the-forest-tee', 'Spirit of the Forest Tee', 'tee', 'active', 11700, '', 'Oversized red tee with a small chest logo and a full-back illustrated elephant print. Heavyweight jersey, dropped shoulder.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('rg5', 'studded-suede-harrington', 'Studded Suede Harrington', 'jacket', 'active', 27300, '', 'Crimson suede-feel Harrington scattered with hand-set metal studs, with a two-way silver zip and elasticated cuffs and hem.', array[]::text[], '', array[]::text[], '', null, array['S', 'M', 'L', 'XL']::text[]),
    ('f1', 'noir-87', 'Noir 87', 'fragrance', 'active', 9500, '', 'Dark and dry. Built for late nights in the city.', array[]::text[], '', array[]::text[], '', null, array['100 ml']::text[]),
    ('f2', 'midnight-bayside', 'Midnight Bayside', 'fragrance', 'active', 8500, '', 'Fresh like the bay after dark. Easy to wear every day.', array[]::text[], '', array[]::text[], '', null, array['100 ml']::text[]),
    ('f3', 'blanc-87', 'Blanc 87', 'fragrance', 'active', 9500, '', 'Soft and bright with a warm finish that stays on the skin.', array[]::text[], '', array[]::text[], '', null, array['90 ml']::text[]),
    ('f4', 'biscayne-bloom', 'Biscayne Bloom', 'fragrance', 'active', 7200, '', 'Miami in spring. Citrus up top, flowers all day.', array[]::text[], '', array[]::text[], '', null, array['50 ml']::text[])
  on conflict do nothing;

  insert into public.product_extras (product_id, brand, tags, description_es, plate, fragrance, position) values
    ('as3', 'Almost Someday', array['best']::text[], 'Camiseta gruesa color crema con costuras sin rematar y el logo Almost Someday en relieve en el pecho.', true, null, 2),
    ('as4', 'Almost Someday', array['limited']::text[], 'Corona de pata de gallo, visera de gamuza y monograma AL en relieve bordado en crema.', false, null, 3),
    ('as7', 'Almost Someday', array['best']::text[], 'Corona blanca, visera azul brillante y Almost Someday bordado sobre un cupido.', false, null, 6),
    ('rg1', 'RAG', array['new']::text[], 'Hoodie de felpa con estampado paisley completo, paneles de parches aplicados y un estampado arquitectónico en arco en la espalda. Felpa cepillada por dentro.', false, null, 9),
    ('rg2', 'RAG', array['new']::text[], 'Camiseta sin mangas negro lavado con el estampado FAITH pintado a mano al frente y una triple cruz gótica en la espalda. Corte boxy, algodón grueso.', false, null, 10),
    ('rg3', 'RAG', array['new', 'limited']::text[], 'Chaqueta biker cortada de un tapiz tejido grueso en verde, óxido y negro, con cierre asimétrico, un sol en el pecho y el borde deshilachado.', false, null, 11),
    ('rg4', 'RAG', array['new']::text[], 'Camiseta roja oversize con un logo pequeño en el pecho y un elefante ilustrado en toda la espalda. Jersey grueso, hombro caído.', false, null, 12),
    ('rg5', 'RAG', array['limited']::text[], 'Harrington carmesí con tacto de gamuza y tachas metálicas puestas a mano, cierre plateado doble y puños y borde elásticos.', false, null, 13),
    ('f1', '', array[]::text[], 'Oscura y seca. Hecha para noches largas en la ciudad.', false, '{"g":"men","kind":"Eau de Parfum","ml":100,"tint":"#3a3632","glass":"dark","views":[],"notes":{"top":{"en":"Bergamot, black pepper","es":"Bergamota, pimienta negra"},"heart":{"en":"Leather, cedar","es":"Cuero, cedro"},"base":{"en":"Amber, vetiver","es":"Ámbar, vetiver"}}}'::jsonb, 23),
    ('f2', '', array[]::text[], 'Fresca como la bahía de noche. Fácil de usar todos los días.', false, '{"g":"men","kind":"Eau de Toilette","ml":100,"tint":"#8d969c","glass":"clear","views":[],"notes":{"top":{"en":"Sea salt, grapefruit","es":"Sal marina, toronja"},"heart":{"en":"Lavender, sage","es":"Lavanda, salvia"},"base":{"en":"Driftwood, musk","es":"Madera de mar, almizcle"}}}'::jsonb, 24),
    ('f3', '', array[]::text[], 'Suave y luminosa, con un final cálido que se queda en la piel.', false, '{"g":"women","kind":"Eau de Parfum","ml":90,"tint":"#e9dccb","glass":"clear","views":[],"notes":{"top":{"en":"Pear, pink pepper","es":"Pera, pimienta rosa"},"heart":{"en":"Jasmine, white rose","es":"Jazmín, rosa blanca"},"base":{"en":"Vanilla, sandalwood","es":"Vainilla, sándalo"}}}'::jsonb, 25),
    ('f4', '', array[]::text[], 'Miami en primavera. Cítricos al inicio, flores todo el día.', false, '{"g":"women","kind":"Eau de Parfum","ml":50,"tint":"#d9c1bd","glass":"clear","views":[],"notes":{"top":{"en":"Mandarin, neroli","es":"Mandarina, neroli"},"heart":{"en":"Orange blossom, peony","es":"Azahar, peonía"},"base":{"en":"Musk, tonka","es":"Almizcle, tonka"}}}'::jsonb, 26)
  on conflict do nothing;

  insert into public.colorways (product_id, id, name, swatch, position) values
    ('as3', 'cream', 'Cream', '#ece4d3', 1),
    ('as4', 'houndstooth', 'Houndstooth', '#8a6a4c', 1),
    ('as7', 'white', 'White', '#f4f3ef', 1),
    ('rg1', 'sky', 'Sky', '#A9C4E8', 1),
    ('rg2', 'black', 'Black', '#1d1d20', 1),
    ('rg3', 'forest', 'Forest', '#1F5B3A', 1),
    ('rg4', 'red', 'Red', '#B0141B', 1),
    ('rg5', 'crimson', 'Crimson', '#A3121B', 1),
    ('f1', 'bottle', 'Bottle', '#3a3632', 1),
    ('f2', 'bottle', 'Bottle', '#8d969c', 1),
    ('f3', 'bottle', 'Bottle', '#e9dccb', 1),
    ('f4', 'bottle', 'Bottle', '#d9c1bd', 1)
  on conflict do nothing;

  insert into public.colorway_media (product_id, colorway_id, role, position, media_id) values
    ('as3', 'cream', 'gallery', 0, 'm87-tee-script'),
    ('as4', 'houndstooth', 'gallery', 0, 'm87-cap-hound'),
    ('as7', 'white', 'gallery', 0, 'm87-cap-cupid'),
    ('rg1', 'sky', 'gallery', 0, 'm87-rag-hoodie-front'),
    ('rg2', 'black', 'gallery', 0, 'm87-rag-tank-front'),
    ('rg3', 'forest', 'gallery', 0, 'm87-rag-jacket-front'),
    ('rg4', 'red', 'gallery', 0, 'm87-rag-tee-front'),
    ('rg5', 'crimson', 'gallery', 0, 'm87-rag-harrington-front'),
    ('rg1', 'sky', 'front', 0, 'm87-rail-rag-hoodie-front'),
    ('rg1', 'sky', 'back', 0, 'm87-rail-rag-hoodie-back'),
    ('rg1', 'sky', 'side', 0, 'm87-rail-rag-hoodie-side'),
    ('rg2', 'black', 'front', 0, 'm87-rail-rag-tank-front'),
    ('rg2', 'black', 'back', 0, 'm87-rail-rag-tank-back'),
    ('rg2', 'black', 'side', 0, 'm87-rail-rag-tank-side'),
    ('rg3', 'forest', 'front', 0, 'm87-rail-rag-jacket-front'),
    ('rg3', 'forest', 'back', 0, 'm87-rail-rag-jacket-back'),
    ('rg3', 'forest', 'side', 0, 'm87-rail-rag-jacket-side'),
    ('rg4', 'red', 'front', 0, 'm87-rail-rag-tee-front'),
    ('rg4', 'red', 'back', 0, 'm87-rail-rag-tee-back'),
    ('rg4', 'red', 'side', 0, 'm87-rail-rag-tee-side'),
    ('rg5', 'crimson', 'front', 0, 'm87-rail-rag-harrington-front'),
    ('rg5', 'crimson', 'side', 0, 'm87-rail-rag-harrington-side')
  on conflict do nothing;

  insert into public.variants (sku, product_id, colorway_id, size, stock) values
    ('AS3-CREAM-S', 'as3', 'cream', 'S', 10),
    ('AS3-CREAM-M', 'as3', 'cream', 'M', 10),
    ('AS3-CREAM-L', 'as3', 'cream', 'L', 10),
    ('AS3-CREAM-XL', 'as3', 'cream', 'XL', 10),
    ('AS4-HOUNDSTOOTH-ONE-SIZE', 'as4', 'houndstooth', 'One size', 10),
    ('AS7-WHITE-ONE-SIZE', 'as7', 'white', 'One size', 10),
    ('RG1-SKY-S', 'rg1', 'sky', 'S', 10),
    ('RG1-SKY-M', 'rg1', 'sky', 'M', 10),
    ('RG1-SKY-L', 'rg1', 'sky', 'L', 10),
    ('RG1-SKY-XL', 'rg1', 'sky', 'XL', 10),
    ('RG2-BLACK-S', 'rg2', 'black', 'S', 10),
    ('RG2-BLACK-M', 'rg2', 'black', 'M', 10),
    ('RG2-BLACK-L', 'rg2', 'black', 'L', 10),
    ('RG2-BLACK-XL', 'rg2', 'black', 'XL', 10),
    ('RG3-FOREST-S', 'rg3', 'forest', 'S', 10),
    ('RG3-FOREST-M', 'rg3', 'forest', 'M', 10),
    ('RG3-FOREST-L', 'rg3', 'forest', 'L', 10),
    ('RG3-FOREST-XL', 'rg3', 'forest', 'XL', 10),
    ('RG4-RED-S', 'rg4', 'red', 'S', 10),
    ('RG4-RED-M', 'rg4', 'red', 'M', 10),
    ('RG4-RED-L', 'rg4', 'red', 'L', 10),
    ('RG4-RED-XL', 'rg4', 'red', 'XL', 10),
    ('RG5-CRIMSON-S', 'rg5', 'crimson', 'S', 10),
    ('RG5-CRIMSON-M', 'rg5', 'crimson', 'M', 10),
    ('RG5-CRIMSON-L', 'rg5', 'crimson', 'L', 10),
    ('RG5-CRIMSON-XL', 'rg5', 'crimson', 'XL', 10),
    ('F1-BOTTLE-100-ML', 'f1', 'bottle', '100 ml', 10),
    ('F2-BOTTLE-100-ML', 'f2', 'bottle', '100 ml', 10),
    ('F3-BOTTLE-90-ML', 'f3', 'bottle', '90 ml', 10),
    ('F4-BOTTLE-50-ML', 'f4', 'bottle', '50 ml', 10)
  on conflict do nothing;

  -- Hang the RAG pieces first again: move the rest along, then close the gaps.
  update public.rail_placements set position = position + 1000
   where product_id not in ('rg1', 'rg2', 'rg3', 'rg4', 'rg5', 'as3', 'as4', 'as7', 'f1', 'f2', 'f3', 'f4');

  insert into public.rail_placements (product_id, colorway_id, position) values
    ('rg1', 'sky', 0),
    ('rg2', 'black', 1),
    ('rg3', 'forest', 2),
    ('rg4', 'red', 3),
    ('rg5', 'crimson', 4)
  on conflict do nothing;

  with ordered as (
    select product_id, colorway_id, row_number() over (order by position, product_id, colorway_id) - 1 as pos
      from public.rail_placements
  )
  update public.rail_placements r set position = o.pos
    from ordered o
   where r.product_id = o.product_id and r.colorway_id = o.colorway_id;

  raise notice 'Restored pieces: % products in the store.', (select count(*) from public.products);
end;
$restore_pieces$;
