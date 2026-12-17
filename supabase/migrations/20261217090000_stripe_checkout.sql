-- 87 Street · buy with Stripe.
--
-- The shop page no longer places unpaid orders. Checkout shows the bag and a Buy
-- button; Buy sends the bag to the stripe-checkout Edge Function, which prices it
-- here (never from the browser) and opens a Stripe payment page. When the shopper
-- comes back paid, the same function asks Stripe for the session and records the
-- sale here, so it shows in /admin as a paid order.
--
--   checkout_quote_87(items, express)  the bag priced from the database, with stock checked
--   record_stripe_order_87(payload)     records one paid Stripe session (safe to call twice)
--
-- Only the server role (the Edge Function) may call either. Safe to run again.

alter table public.orders add column if not exists stripe_session text;
create unique index if not exists orders_stripe_session_key on public.orders (stripe_session) where stripe_session is not null;

-- Shipping, the same rule as the shop page (index.html): standard is $8 and free
-- from $300 (FREE_SHIP), express is $18. Amounts are in cents.
create or replace function public.checkout_quote_87(p_items jsonb, p_express boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  requested jsonb;
  line record;
  lines jsonb := '[]'::jsonb;
  short jsonb := '[]'::jsonb;
  v_subtotal integer := 0;
  v_shipping integer;
  v_currency text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 25 then
    raise exception 'invalid_items';
  end if;
  -- Each item names a variant by sku, or by product, colorway and size (what the
  -- shop page's bag holds). An empty colorway means the product's first one.
  begin
    select jsonb_object_agg(sku, quantity) into requested
      from (
        select sku, sum(quantity) as quantity
          from (
            select coalesce(
                     nullif(i ->> 'sku', ''),
                     (select v.sku from public.variants v
                        join public.colorways c on c.product_id = v.product_id and c.id = v.colorway_id
                       where v.product_id = i ->> 'product'
                         and (nullif(i ->> 'colorway', '') is null or v.colorway_id = i ->> 'colorway')
                         and lower(replace(v.size, ' ', '')) = lower(replace(coalesce(i ->> 'size', ''), ' ', ''))
                       order by c.position, v.sku
                       limit 1),
                     '?' || coalesce(i ->> 'product', '')) as sku,
                   (i ->> 'quantity')::integer as quantity
              from jsonb_array_elements(p_items) i
          ) resolved
         group by sku
      ) merged;
  exception when others then
    raise exception 'invalid_items';
  end;
  if exists (select 1 from jsonb_each_text(requested) r where r.value is null or r.value::integer not between 1 and 10) then
    raise exception 'invalid_items';
  end if;

  for line in
    select r.key as sku, r.value::integer as quantity, v.stock, v.product_id, v.colorway_id, v.size,
           p.name as product_name, p.price, p.status, p.category_id, c.name as colorway_name, p.sizes,
           coalesce(
             (select m.src from public.colorway_media cm join public.media m on m.id = cm.media_id
               where cm.product_id = v.product_id and cm.colorway_id = v.colorway_id and cm.role = 'gallery' order by cm.position limit 1),
             (select m.src from public.colorway_media cm join public.media m on m.id = cm.media_id
               where cm.product_id = v.product_id and cm.colorway_id = v.colorway_id and cm.role = 'front' limit 1)
           ) as image_src
      from jsonb_each_text(requested) r
      left join public.variants v on v.sku = r.key
      left join public.products p on p.id = v.product_id
      left join public.colorways c on c.product_id = v.product_id and c.id = v.colorway_id
     order by p.name, c.position, array_position(p.sizes, v.size)
  loop
    if line.product_id is null then raise exception 'unknown_item' using detail = line.sku; end if;
    if line.status <> 'active' then raise exception 'unavailable_item' using detail = line.sku; end if;
    if line.stock < line.quantity then
      short := short || jsonb_build_object('sku', line.sku, 'requested', line.quantity, 'available', line.stock);
    end if;
    v_subtotal := v_subtotal + line.price * line.quantity;
    lines := lines || jsonb_build_object(
      'sku', line.sku, 'productId', line.product_id, 'category', line.category_id, 'name', line.product_name, 'colorway', line.colorway_name,
      'size', line.size, 'quantity', line.quantity, 'unitPrice', line.price, 'imageSrc', line.image_src);
  end loop;

  if jsonb_array_length(short) > 0 then
    raise exception 'insufficient_stock' using detail = short::text;
  end if;

  v_shipping := case when p_express then 1800 when v_subtotal >= 30000 then 0 else 800 end;
  select coalesce(s.currency, 'USD') into v_currency from public.store_settings s where s.id;

  return jsonb_build_object(
    'currency', coalesce(v_currency, 'USD'), 'lines', lines,
    'subtotal', v_subtotal, 'shipping', v_shipping, 'total', v_subtotal + v_shipping,
    'express', coalesce(p_express, false));
end;
$$;

revoke all on function public.checkout_quote_87(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.checkout_quote_87(jsonb, boolean) to service_role;

-- p: { session, email, name, phone, address: { line1, line2, city, region, postalCode, country },
--      items: [{ sku, quantity, unitPrice }], subtotal, shipping, currency }   (amounts in cents, as Stripe charged them)
create or replace function public.record_stripe_order_87(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s public.store_settings;
  v_session text := btrim(coalesce(p ->> 'session', ''));
  v_order public.orders;
  address jsonb := case when jsonb_typeof(p -> 'address') = 'object' then p -> 'address' else '{}'::jsonb end;
  items jsonb := case when jsonb_typeof(p -> 'items') = 'array' then p -> 'items' else '[]'::jsonb end;
  line record;
  v_position integer := 0;
  v_subtotal integer;
  v_shipping integer;
begin
  if v_session !~ '^cs_(test|live)_[A-Za-z0-9]{8,200}$' then raise exception 'invalid_session'; end if;
  -- The thank-you page and Stripe's webhook can arrive together: one at a time.
  perform pg_advisory_xact_lock(hashtext('stripe:' || v_session));

  select * into v_order from public.orders o where o.stripe_session = v_session;
  if v_order.id is null then
    select * into s from public.store_settings where id;
    begin
      v_subtotal := (p ->> 'subtotal')::integer;
      v_shipping := (p ->> 'shipping')::integer;
    exception when others then
      raise exception 'invalid_amounts';
    end;
    if v_subtotal is null or v_shipping is null or v_subtotal < 0 or v_shipping < 0 then raise exception 'invalid_amounts'; end if;

    insert into public.orders (
      reference, status, payment_status, payment_method, payment_method_label, currency,
      subtotal, shipping, total, email, name, phone, address, stripe_session, confirmed_at, paid_at
    ) values (
      coalesce(s.order_prefix, 'ST') || '-' || nextval('public.order_number_seq'),
      'confirmed', 'paid', 'stripe', 'Card (Stripe)', upper(coalesce(nullif(p ->> 'currency', ''), s.currency, 'USD')),
      v_subtotal, v_shipping, v_subtotal + v_shipping,
      left(lower(btrim(coalesce(p ->> 'email', ''))), 254), left(btrim(coalesce(p ->> 'name', '')), 120),
      left(btrim(coalesce(p ->> 'phone', '')), 40),
      jsonb_build_object(
        'line1', left(coalesce(address ->> 'line1', ''), 200), 'line2', left(coalesce(address ->> 'line2', ''), 200),
        'city', left(coalesce(address ->> 'city', ''), 100), 'region', left(coalesce(address ->> 'region', ''), 100),
        'postalCode', left(coalesce(address ->> 'postalCode', ''), 20), 'country', left(coalesce(address ->> 'country', ''), 60)),
      v_session, now(), now()
    ) returning * into v_order;

    -- The money is already taken, so the stock goes down even if it was short.
    -- Each line keeps the price Stripe charged for it.
    perform 1 from public.variants v
      where v.sku in (select i ->> 'sku' from jsonb_array_elements(items) i)
      order by v.sku for update;
    for line in
      select x.sku, x.quantity, coalesce(x.unit_price, pr.price) as unit_price, v.product_id, v.colorway_id, v.size,
             pr.name as product_name, c.name as colorway_name,
             coalesce(
               (select m.src from public.colorway_media cm join public.media m on m.id = cm.media_id
                 where cm.product_id = v.product_id and cm.colorway_id = v.colorway_id and cm.role = 'gallery' order by cm.position limit 1),
               (select m.src from public.colorway_media cm join public.media m on m.id = cm.media_id
                 where cm.product_id = v.product_id and cm.colorway_id = v.colorway_id and cm.role = 'front' limit 1)
             ) as image_src
        from (
          select i ->> 'sku' as sku, sum((i ->> 'quantity')::integer)::integer as quantity, max((i ->> 'unitPrice')::integer) as unit_price
            from jsonb_array_elements(items) i
           where i ->> 'sku' is not null
           group by i ->> 'sku'
        ) x
        join public.variants v on v.sku = x.sku
        join public.products pr on pr.id = v.product_id
        join public.colorways c on c.product_id = v.product_id and c.id = v.colorway_id
       where x.quantity > 0
       order by pr.name, c.position, array_position(pr.sizes, v.size)
    loop
      v_position := v_position + 1;
      insert into public.order_items (order_id, position, sku, product_id, colorway_id, product_name, colorway_name, size, unit_price, quantity, line_total, image_src)
      values (v_order.id, v_position, line.sku, line.product_id, line.colorway_id, line.product_name, line.colorway_name, line.size, line.unit_price, line.quantity, line.unit_price * line.quantity, line.image_src);
      update public.variants set stock = greatest(stock - line.quantity, 0) where sku = line.sku;
    end loop;

    insert into public.order_events (order_id, kind, to_value, note) values
      (v_order.id, 'placed', 'confirmed', 'Paid with Stripe'),
      (v_order.id, 'payment', 'paid', v_session);
  end if;

  return jsonb_build_object(
    'reference', v_order.reference, 'email', v_order.email, 'name', v_order.name,
    'currency', v_order.currency, 'subtotal', v_order.subtotal, 'shipping', v_order.shipping, 'total', v_order.total);
end;
$$;

revoke all on function public.record_stripe_order_87(jsonb) from public, anon, authenticated;
grant execute on function public.record_stripe_order_87(jsonb) to service_role;
