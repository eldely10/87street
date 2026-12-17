import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStripeCheckoutHandler, verifyStripeSignature } from "../../supabase/functions/stripe-checkout/handler.ts";
import { anon, createUser, expectError, owner, pool, rpc, server, type Caller } from "../db/db";

// The stripe-checkout Edge Function and the database functions behind it. The
// handler runs for real and its database calls go through as service_role;
// Stripe is a stand-in that keeps the sessions it was asked to create.

const STRIPE_KEY = "sk_test_stand_in";
const WEBHOOK_SECRET = "whsec_stand_in";

interface FakeSession {
  id: string;
  status: string;
  payment_status: string;
  form: URLSearchParams;
}
const sessions = new Map<string, FakeSession>();
let next = 1;
let shopper: Caller;

const linesOf = (f: URLSearchParams) => {
  const out = [];
  for (let i = 0; f.has(`line_items[${i}][quantity]`); i++) {
    const at = (k: string) => f.get(`line_items[${i}]${k}`);
    out.push({
      quantity: Number(at("[quantity]")),
      unit_amount: Number(at("[price_data][unit_amount]")),
      name: at("[price_data][product_data][name]"),
      description: at("[price_data][product_data][description]"),
      image: at("[price_data][product_data][images][0]"),
      sku: at("[price_data][product_data][metadata][sku]"),
    });
  }
  return out;
};
const shippingOf = (f: URLSearchParams) => Number(f.get("shipping_options[0][shipping_rate_data][fixed_amount][amount]"));

/** Routes the handler's requests: Stripe to the stand-in, the database to real calls as service_role. */
const backend: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname === "api.stripe.com") {
    if (new Headers(init!.headers).get("authorization") !== `Bearer ${STRIPE_KEY}`) return Response.json({ error: { message: "bad key" } }, { status: 401 });
    if (url.pathname === "/v1/checkout/sessions" && init!.method === "POST") {
      const id = `cs_test_StandIn${String(next++).padStart(6, "0")}`;
      sessions.set(id, { id, status: "open", payment_status: "unpaid", form: init!.body as URLSearchParams });
      return Response.json({ id, url: `https://checkout.stripe.com/c/pay/${id}` });
    }
    const m = url.pathname.match(/^\/v1\/checkout\/sessions\/([^/]+)(\/line_items)?$/);
    const s = m && sessions.get(decodeURIComponent(m[1]!));
    if (!s) return Response.json({ error: { message: "No such checkout.session" } }, { status: 404 });
    const lines = linesOf(s.form);
    if (m![2]) return Response.json({ data: lines.map((l) => ({ quantity: l.quantity, price: { unit_amount: l.unit_amount, product: { metadata: { sku: l.sku } } } })) });
    return Response.json({
      id: s.id,
      status: s.status,
      payment_status: s.payment_status,
      currency: "usd",
      amount_subtotal: lines.reduce((t, l) => t + l.quantity * l.unit_amount, 0),
      total_details: { amount_shipping: shippingOf(s.form) },
      customer_details: { email: "Sam@Example.com", name: "Card Holder", phone: null, address: { line1: "1 Bill St", city: "Miami", state: "FL", postal_code: "33137", country: "US" } },
      collected_information: { shipping_details: { name: "Sam Rivera", address: { line1: "87 Bayside Ave", line2: "Apt 4", city: "Miami", state: "FL", postal_code: "33132", country: "US" } } },
    });
  }
  const fn = url.pathname.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)$/)![1]!;
  try {
    return Response.json(await rpc(server, fn, JSON.parse(String(init!.body))));
  } catch (error) {
    const e = error as Error & { code?: string; detail?: string };
    return Response.json({ message: e.message, code: e.code, details: e.detail ?? null, hint: null }, { status: 400 });
  }
};

const handler = (stripeKey: string | null = STRIPE_KEY) =>
  createStripeCheckoutHandler({ supabaseUrl: "http://db.test", serverKey: "server-key", stripeKey: stripeKey ?? undefined, webhookSecret: WEBHOOK_SECRET, fetch: backend });
const post = (body: unknown, origin = "https://87streets.com") =>
  handler()(new Request("http://edge.test/stripe-checkout", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }));
const bag = (items: { product: string; colorway?: string; size: string; quantity: number }[], express = false, origin?: string) =>
  post({ action: "start", lang: "en", express, items: items.map((i) => ({ colorway: "", ...i })) }, origin);
const stock = async (sku: string) => (await owner<{ stock: number }>("select stock from public.variants where sku = $1", [sku]))[0]!.stock;
const price = async (id: string) => (await owner<{ price: number }>("select price from public.products where id = $1", [id]))[0]!.price;
const orders = async () => Number((await owner<{ n: string }>("select count(*) as n from public.orders"))[0]!.n);
const pay = (id: string) => Object.assign(sessions.get(id)!, { status: "complete", payment_status: "paid" });
const idOf = async (res: Response) => ((await res.json()) as { url: string }).url.split("/").pop()!;

beforeAll(async () => {
  shopper = await createUser("stripe-shopper@example.com");
});
afterAll(() => pool.end());

describe("only the function can price a bag or record a sale", () => {
  it("visitors and signed-in users cannot call either directly", async () => {
    for (const caller of [anon, shopper]) {
      await expectError(rpc(caller, "checkout_quote_87", { p_items: [{ sku: "AS1-BLACK-M", quantity: 1 }] }), "permission denied");
      await expectError(rpc(caller, "record_stripe_order_87", { p: { session: "cs_test_aaaaaaaaaaaa" } }), "permission denied");
    }
  });
});

describe("Buy", () => {
  it("is closed until the Stripe key is set", async () => {
    expect(await (await handler(null)(new Request("http://edge.test/", { method: "GET" }))).json()).toEqual({ ready: false });
    expect(await (await handler()(new Request("http://edge.test/", { method: "GET" }))).json()).toEqual({ ready: true });
    const res = await handler(null)(new Request("http://edge.test/", { method: "POST", body: JSON.stringify({ action: "start", items: [] }) }));
    expect(res.status).toBe(503);
  });

  it("opens Stripe for the bag at database prices, with shipping by the shop's rule", async () => {
    const res = await bag([
      { product: "as1", colorway: "black", size: "M", quantity: 2 },
      { product: "f5", size: "100ml", quantity: 1 },
    ]);
    expect(res.status).toBe(200);
    const s = sessions.get(await idOf(res))!;
    const lines = linesOf(s.form);
    expect(lines).toHaveLength(2);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sku: "AS1-BLACK-M", quantity: 2, unit_amount: await price("as1"), name: "Pintuck Sweatpant", description: "Black · M" }),
        expect.objectContaining({ sku: "F5-BOTTLE-100-ML", quantity: 1, unit_amount: await price("f5"), description: "100 ml" }),
      ]),
    );
    expect(lines.find((l) => l.sku === "AS1-BLACK-M")!.image).toMatch(/^https:\/\/87streets\.com\/media\/87\//);
    const subtotal = 2 * (await price("as1")) + (await price("f5"));
    expect(shippingOf(s.form)).toBe(subtotal >= 30000 ? 0 : 800);
    expect(s.form.get("mode")).toBe("payment");
    expect(s.form.get("success_url")).toBe("https://87streets.com/?paid={CHECKOUT_SESSION_ID}");
    expect(s.form.get("shipping_address_collection[allowed_countries][0]")).toBe("US");
  });

  it("charges $8 standard under $300, free over it, and $18 express", async () => {
    const one = sessions.get(await idOf(await bag([{ product: "as12", size: "30", quantity: 1 }])))!;
    expect(shippingOf(one.form)).toBe(800);
    const many = sessions.get(await idOf(await bag([{ product: "as6", size: "30", quantity: 2 }])))!;
    expect(shippingOf(many.form)).toBe(0);
    const fast = sessions.get(await idOf(await bag([{ product: "as6", size: "30", quantity: 2 }], true)))!;
    expect(shippingOf(fast.form)).toBe(1800);
  });

  it("sends shoppers back to a preview or local page that asked, and to the shop otherwise", async () => {
    const preview = sessions.get(await idOf(await bag([{ product: "as12", size: "30", quantity: 1 }], false, "https://engaged-springgreen-duck-75.hostingersite.com")))!;
    expect(preview.form.get("cancel_url")).toBe("https://engaged-springgreen-duck-75.hostingersite.com/?bag=open");
    const other = sessions.get(await idOf(await bag([{ product: "as12", size: "30", quantity: 1 }], false, "https://evil.example")))!;
    expect(other.form.get("success_url")).toBe("https://87streets.com/?paid={CHECKOUT_SESSION_ID}");
  });

  it("refuses bags it cannot sell", async () => {
    expect(await (await bag([{ product: "as1", colorway: "black", size: "M", quantity: 11 }])).json()).toMatchObject({ message: "invalid_items" });
    expect(await (await bag([{ product: "nope", size: "M", quantity: 1 }])).json()).toMatchObject({ message: "unknown_item" });
    await owner("update public.variants set stock = 1 where sku = 'AS11-BLACK-L'");
    const short = await bag([{ product: "as11", colorway: "black", size: "L", quantity: 2 }]);
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({ message: "insufficient_stock" });
    await owner("update public.products set status = 'draft' where id = 'as9'");
    expect(await (await bag([{ product: "as9", size: "M", quantity: 1 }])).json()).toMatchObject({ message: "unavailable_item" });
    await owner("update public.products set status = 'active' where id = 'as9'");
  });
});

describe("back from Stripe", () => {
  it("records a paid sale once, at the prices Stripe charged, and takes it out of stock", async () => {
    const id = await idOf(await bag([{ product: "as2", colorway: "denim", size: "32", quantity: 2 }]));
    const before = { stock: await stock("AS2-DENIM-32"), orders: await orders() };
    expect(await (await post({ action: "confirm", session: id })).json()).toEqual({ status: "unpaid" });
    expect(await orders()).toBe(before.orders);

    pay(id);
    const first = (await (await post({ action: "confirm", session: id })).json()) as { status: string; order: { reference: string; total: number; email: string; name: string } };
    const again = (await (await post({ action: "confirm", session: id })).json()) as typeof first;
    expect(first.status).toBe("paid");
    const sub = 2 * (await price("as2")), ship = sub >= 30000 ? 0 : 800;
    expect(first.order).toMatchObject({ email: "sam@example.com", name: "Sam Rivera", total: sub + ship });
    expect(again.order.reference).toBe(first.order.reference);
    expect(await orders()).toBe(before.orders + 1);
    expect(await stock("AS2-DENIM-32")).toBe(before.stock - 2);

    const [order] = await owner<{ status: string; payment_status: string; payment_method_label: string; address: Record<string, string>; subtotal: number; shipping: number; total: number; id: string }>(
      "select * from public.orders where stripe_session = $1",
      [id],
    );
    expect(order).toMatchObject({ status: "confirmed", payment_status: "paid", payment_method_label: "Card (Stripe)", subtotal: sub, shipping: ship, total: sub + ship });
    expect(order!.address).toEqual({ line1: "87 Bayside Ave", line2: "Apt 4", city: "Miami", region: "FL", postalCode: "33132", country: "US" });
    const items = await owner<{ sku: string; quantity: number; unit_price: number; line_total: number }>("select sku, quantity, unit_price, line_total from public.order_items where order_id = $1", [order!.id]);
    expect(items).toEqual([{ sku: "AS2-DENIM-32", quantity: 2, unit_price: await price("as2"), line_total: 2 * (await price("as2")) }]);
    const events = await owner<{ kind: string }>("select kind from public.order_events where order_id = $1 order by id", [order!.id]);
    expect(events.map((e) => e.kind)).toEqual(["placed", "payment"]);
  });

  it("keeps the price that was paid even if it changes before the sale is recorded", async () => {
    const paid = await price("as10");
    const id = await idOf(await bag([{ product: "as10", size: "30", quantity: 1 }]));
    await owner("update public.products set price = price + 5000 where id = 'as10'");
    pay(id);
    const done = (await (await post({ action: "confirm", session: id })).json()) as { order: { subtotal: number } };
    expect(done.order.subtotal).toBe(paid);
    await owner("update public.products set price = $1 where id = 'as10'", [paid]);
  });

  it("refuses made-up sessions", async () => {
    expect((await post({ action: "confirm", session: "cs_test_DoesNotExist1" })).status).toBe(502);
    expect((await post({ action: "confirm", session: "../../v1/charges" })).status).toBe(400);
  });
});

describe("Stripe's webhook", () => {
  const sign = async (body: string, t = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET) => {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`))), (b) => b.toString(16).padStart(2, "0")).join("");
    return `t=${t},v1=${mac}`;
  };
  const hook = (body: string, signature: string) => handler()(new Request("http://edge.test/", { method: "POST", headers: { "stripe-signature": signature }, body }));

  it("records a sale when the shopper never comes back", async () => {
    const id = await idOf(await bag([{ product: "mm1", colorway: "black", size: "32", quantity: 1 }]));
    pay(id);
    const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id, object: "checkout.session" } } });
    const res = await hook(body, await sign(body));
    expect(res.status).toBe(200);
    expect(await owner("select 1 from public.orders where stripe_session = $1", [id])).toHaveLength(1);
  });

  it("ignores calls that Stripe did not sign, or that are too old", async () => {
    const id = await idOf(await bag([{ product: "mm2", colorway: "denim", size: "32", quantity: 1 }]));
    pay(id);
    const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id } } });
    expect((await hook(body, await sign(body, undefined, "whsec_other"))).status).toBe(400);
    expect((await hook(body, await sign(body, Math.floor(Date.now() / 1000) - 600))).status).toBe(400);
    expect(await owner("select 1 from public.orders where stripe_session = $1", [id])).toHaveLength(0);
    expect(await verifyStripeSignature(WEBHOOK_SECRET, "t=1,v1=00", body, Date.now())).toBe(false);
  });
});
