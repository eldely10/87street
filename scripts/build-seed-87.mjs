// Builds the 87 Street starter data from the product lists in index.html,
// and the one-file setup script for the Supabase SQL editor.
//
//   node scripts/build-seed-87.mjs
//
// Writes:
//   supabase/seed-87.sql   the 87 Street clothes and fragrances (runs only on an empty store)
//   supabase/setup-87.sql  every migration followed by that seed, for a fresh project
//
// Images stay where they are (served by the site from /media/87/...); only
// photos uploaded from the dashboard live in Supabase Storage.

import { readdir, readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";
import sharp from "sharp";

// ---------------------------------------------------------------------------
// The lists, read straight out of the page's script.

const html = await readFile("index.html", "utf8");
const start = html.indexOf("const COLORS");
const end = html.indexOf("/* ---------- words");
if (start < 0 || end < start) throw new Error("Could not find the product lists in index.html");
const sandbox = {};
vm.runInNewContext(`${html.slice(start, end)}\nthis.data = { COLORS, PRODUCTS, RAG, FRAGRANCES };`, sandbox);
const { COLORS, PRODUCTS, RAG, FRAGRANCES } = sandbox.data;

// ---------------------------------------------------------------------------
// Helpers

const q = (value) => (value === null || value === undefined ? "null" : `'${String(value).replace(/'/g, "''")}'`);
const arr = (values) => `array[${values.map(q).join(", ")}]::text[]`;
const json = (value) => `${q(JSON.stringify(value))}::jsonb`;
const rows = (table, columns, values) =>
  values.length ? `  insert into public.${table} (${columns.join(", ")}) values\n    ${values.map((v) => `(${v.join(", ")})`).join(",\n    ")}\n  on conflict do nothing;\n` : "";
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const sku = (p, c, s) => `${p}-${c}-${s}`.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase();
const STOCK = 10;

const CATEGORIES = [
  ["hoodie", "Hoodies"],
  ["jacket", "Jackets"],
  ["tee", "Tees"],
  ["pants", "Pants"],
  ["shorts", "Shorts"],
  ["cap", "Caps"],
  ["fragrance", "Fragrance"],
];

// ---------------------------------------------------------------------------
// Media: one row per image, with its real size.

const media = new Map();
async function mediaFor(src, alt) {
  if (media.has(src)) return media.get(src).id;
  const file = `public${src}`;
  const { width, height } = await sharp(file).metadata();
  const id = `m87-${src.replace(/^\/media\/87\//, "").replace(/\.\w+$/, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  media.set(src, { id, src, alt, width, height });
  return id;
}

const products = [];
const colorways = [];
const colorwayMedia = [];
const variants = [];
const extras = [];
const rail = [];

let position = 0;
for (const p of PRODUCTS) {
  products.push([q(p.id), q(slugify(p.name)), q(p.name), q(p.type), q("active"), String(Math.round(p.price * 100)), q(""), q(p.d.en), arr([]), q(""), arr([]), q(""), "null", arr(p.sizes)]);
  extras.push([q(p.id), q(p.brand), arr(p.tags), q(p.d.es), p.plate ? "true" : "false", "null", String(position++)]);
  for (const [i, c] of p.colors.entries()) {
    colorways.push([q(p.id), q(c), q(title(c)), q(COLORS[c]), String(i + 1)]);
    const photo = p.photos?.[c];
    if (photo) colorwayMedia.push([q(p.id), q(c), q("gallery"), "0", q(await mediaFor(photo, `${[p.brand, p.name].filter(Boolean).join(" ")}, ${c}`))]);
    for (const s of p.sizes) variants.push([q(sku(p.id, c, s)), q(p.id), q(c), q(s), String(STOCK)]);
  }
}

// The rail: every hanger photo set, RAG first, tops before bottoms (as on the site today).
const BOTTOMS = new Set(["pants", "shorts"]);
const ordered = [...RAG, ...PRODUCTS.filter((p) => !RAG.includes(p))];
const pieces = ordered.flatMap((p) => (p.rails ?? (p.rail ? [p.rail] : [])).map((r) => ({ p, r })));
const railOrder = [...pieces.filter((x) => !BOTTOMS.has(x.p.type)), ...pieces.filter((x) => BOTTOMS.has(x.p.type))];
for (const { p, r } of railOrder) {
  for (const view of ["front", "back", "side"]) {
    if (view === "back" && !r.back) continue;
    const src = `/media/87/rail/${r.key}-${view}.webp`;
    colorwayMedia.push([q(p.id), q(r.colour), q(view), "0", q(await mediaFor(src, `${[p.brand, p.name].filter(Boolean).join(" ")}, ${r.colour}, ${view} view on a hanger`))]);
  }
  rail.push([q(p.id), q(r.colour), String(rail.length)]);
}

// Fragrances: one "Bottle" colourway, one size, the photos in the gallery in view order.
for (const f of FRAGRANCES) {
  const size = `${f.ml} ml`;
  products.push([q(f.id), q(slugify(f.name)), q(f.name), q("fragrance"), q("active"), String(Math.round(f.price * 100)), q(""), q(f.d.en), arr([]), q(""), arr([]), q(""), "null", arr([size])]);
  const views = Object.keys(f.views ?? {});
  const fragrance = { g: f.g, kind: f.kind, ml: f.ml, tint: f.tint, glass: f.glass, ratio: f.ratio, views, notes: f.notes };
  extras.push([q(f.id), q(f.brand ?? ""), arr([]), q(f.d.es), "false", json(JSON.parse(JSON.stringify(fragrance))), String(position++)]);
  colorways.push([q(f.id), q("bottle"), q("Bottle"), q(f.tint), "1"]);
  for (const [i, view] of views.entries()) colorwayMedia.push([q(f.id), q("bottle"), q("gallery"), String(i), q(await mediaFor(f.views[view], `${f.name}, ${view} view`))]);
  variants.push([q(sku(f.id, "bottle", size)), q(f.id), q("bottle"), q(size), String(STOCK)]);
}

const body = [
  rows("categories", ["id", "label", "position"], CATEGORIES.map(([id, label], i) => [q(id), q(label), String(i)])),
  rows("media", ["id", "src", "alt", "width", "height", "origin"], [...media.values()].map((m) => [q(m.id), q(m.src), q(m.alt), String(m.width), String(m.height), q("supplied")])),
  rows("products", ["id", "slug", "name", "category_id", "status", "price", "summary", "description", "details", "composition", "care", "fit", "fabric", "sizes"], products),
  rows("product_extras", ["product_id", "brand", "tags", "description_es", "plate", "fragrance", "position"], extras),
  rows("colorways", ["product_id", "id", "name", "swatch", "position"], colorways),
  rows("colorway_media", ["product_id", "colorway_id", "role", "position", "media_id"], colorwayMedia),
  rows("variants", ["sku", "product_id", "colorway_id", "size", "stock"], variants),
  rows("rail_placements", ["product_id", "colorway_id", "position"], rail),
  `  insert into public.store_settings (id) values (true) on conflict do nothing;
  update public.store_settings set
    name = '87 Street',
    description = 'Streetwear picked by hand in Bayside, Miami.',
    currency = 'USD',
    locale = 'en-US',
    order_prefix = 'ST',
    rail = ${json({ eyebrow: "The rail · Bayside, Miami", heading: "See it yourself.", autoplay: false })}
  where id;
`,
].join("\n");

const seed = `-- 87 Street · starter data
--
-- Generated by scripts/build-seed-87.mjs from the product lists in index.html.
-- Do not edit by hand. Loads the 87 Street clothes and fragrances into an
-- empty store, with ${STOCK} of every size in stock. If the store already has
-- products or media, nothing is changed, so running it again is always safe.

do $seed$
begin
  if exists (select 1 from public.products) or exists (select 1 from public.media) then
    raise notice '87 Street seed skipped: the store already has content.';
    return;
  end if;

${body}
  raise notice '87 Street seed loaded: % products.', (select count(*) from public.products);
end;
$seed$;
`;

await writeFile("supabase/seed-87.sql", seed);

const dir = "supabase/migrations";
const migrations = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
const parts = await Promise.all(migrations.map(async (f) => `-- ===== ${f} =====\n\n${await readFile(`${dir}/${f}`, "utf8")}`));
await writeFile(
  "supabase/setup-87.sql",
  `-- 87 Street · one-file database setup
--
-- Generated by scripts/build-seed-87.mjs. Paste into the Supabase SQL editor of a
-- new project and run it once. Every statement is safe to run again.
-- Contains: ${migrations.join(", ")}, seed-87.sql

${parts.join("\n\n")}

-- ===== seed-87.sql =====

${seed}`,
);

console.log(`seed-87: ${products.length} products, ${media.size} media, ${colorways.length} colourways, ${rail.length} on the rail; setup-87.sql: ${migrations.length} migrations`);
