-- 87 Street · buy with Clover (replaces Stripe).
--
-- Buy sends the bag and the shipping address to the clover-checkout Edge Function,
-- which prices the bag with checkout_quote_87 and opens a Clover Hosted Checkout page.
-- Clover has no call to look a checkout up afterwards, and its payment notice names
-- only the checkout session. So what was bought, and where it goes, is kept here from
-- the start, and Clover's signed notice (webhook) turns it into a paid order in /admin.
--
--   start_clover_checkout_87(id, customer, quote)  keeps a checkout before Clover is asked
--   attach_clover_session_87(id, session)           adds Clover's session id to it
--   record_clover_order_87(session, payment)        the sale, once Clover says it is paid (safe to repeat)
--   clover_checkout_status_87(id)                   what the thank-you page shows
--
-- Only the server role (the Edge Function) may call these. Safe to run again.

create table if not exists public.clover_checkouts (
  id uuid primary key,
  created_at timestamptz not null default now(),
  session text unique,
  customer jsonb not null,
  quote jsonb not null,
  order_id uuid references public.orders (id) on delete set null,
  payment text,
  paid_at timestamptz
);
create index if not exists clover_checkouts_created_idx on public.clover_checkouts (created_at);
-- Names and addresses: no policies, so nobody reads it through the API.
alter table public.clover_checkouts enable row level security;
revoke all on public.clover_checkouts from public, anon, authenticated;

create or replace function public.start_clover_checkout_87(p_id uuid, p_customer jsonb, p_quote jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- Checkouts nobody paid for are not kept forever.
  delete from public.clover_checkouts where paid_at is null and created_at < now() - interval '90 days';
  insert into public.clover_checkouts (id, customer, quote) values (p_id, p_customer, p_quote);
end;
$$;

create or replace function public.attach_clover_session_87(p_id uuid, p_session text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.clover_checkouts set session = p_session where id = p_id and session is null;
  if not found then raise exception 'unknown_checkout'; end if;
end;
$$;

create or replace function public.clover_receipt_87(p_order uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', o.reference, 'email', o.email, 'name', o.name,
    'currency', o.currency, 'subtotal', o.subtotal, 'shipping', o.shipping, 'total', o.total)
    from public.orders o where o.id = p_order;
$$;

-- null when the session is not one of the shop's (the same Clover account may take other payments).
create or replace function public.record_clover_order_87(p_session text, p_payment text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c public.clover_checkouts;
  v_prefix text;
  v_order uuid;
  line record;
begin
  -- The row lock makes repeated notices wait their turn.
  select * into c from public.clover_checkouts where session = p_session for update;
  if c.id is null then return null; end if;
  if c.paid_at is not null then return public.clover_receipt_87(c.order_id); end if;

  select s.order_prefix into v_prefix from public.store_settings s where s.id;
  insert into public.orders (
    reference, status, payment_status, payment_method, payment_method_label, currency,
    subtotal, shipping, total, email, name, address, confirmed_at, paid_at
  ) values (
    coalesce(v_prefix, 'ST') || '-' || nextval('public.order_number_seq'),
    'confirmed', 'paid', 'clover', 'Card (Clover)', upper(c.quote ->> 'currency'),
    (c.quote ->> 'subtotal')::integer, (c.quote ->> 'shipping')::integer, (c.quote ->> 'total')::integer,
    c.customer ->> 'email', c.customer ->> 'name', c.customer -> 'address', now(), now()
  ) returning id into v_order;

  -- The bag as it was priced when Clover charged for it. The money is already
  -- taken, so the stock goes down even if it was short.
  perform 1 from public.variants v
    where v.sku in (select l ->> 'sku' from jsonb_array_elements(c.quote -> 'lines') l)
    order by v.sku for update;
  for line in
    select l.value as item, l.ordinality::integer as position, coalesce(v.colorway_id, '') as colorway_id
      from jsonb_array_elements(c.quote -> 'lines') with ordinality l
      left join public.variants v on v.sku = l.value ->> 'sku'
     order by l.ordinality
  loop
    insert into public.order_items (order_id, position, sku, product_id, colorway_id, product_name, colorway_name, size, unit_price, quantity, line_total, image_src)
    values (v_order, line.position, line.item ->> 'sku', line.item ->> 'productId', line.colorway_id, line.item ->> 'name', line.item ->> 'colorway', line.item ->> 'size',
            (line.item ->> 'unitPrice')::integer, (line.item ->> 'quantity')::integer,
            (line.item ->> 'unitPrice')::integer * (line.item ->> 'quantity')::integer, line.item ->> 'imageSrc');
    update public.variants set stock = greatest(stock - (line.item ->> 'quantity')::integer, 0) where sku = line.item ->> 'sku';
  end loop;

  insert into public.order_events (order_id, kind, to_value, note) values
    (v_order, 'placed', 'confirmed',
     'Paid with Clover' || case when (c.quote ->> 'express')::boolean then ', express shipping' else ', standard shipping' end),
    (v_order, 'payment', 'paid', 'Clover payment ' || coalesce(nullif(p_payment, ''), '(no id)'));

  update public.clover_checkouts set order_id = v_order, payment = nullif(p_payment, ''), paid_at = now() where id = c.id;
  return public.clover_receipt_87(v_order);
end;
$$;

create or replace function public.clover_checkout_status_87(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'status', case when c.paid_at is null then 'pending' else 'paid' end,
           'order', public.clover_receipt_87(c.order_id))
    from public.clover_checkouts c where c.id = p_id;
$$;

revoke all on function public.start_clover_checkout_87(uuid, jsonb, jsonb), public.attach_clover_session_87(uuid, text),
  public.clover_receipt_87(uuid), public.record_clover_order_87(text, text), public.clover_checkout_status_87(uuid)
  from public, anon, authenticated;
grant execute on function public.start_clover_checkout_87(uuid, jsonb, jsonb), public.attach_clover_session_87(uuid, text),
  public.record_clover_order_87(text, text), public.clover_checkout_status_87(uuid)
  to service_role;
