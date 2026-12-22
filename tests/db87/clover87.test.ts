import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCloverCheckoutHandler, verifyCloverSignature } from "../../supabase/functions/clover-checkout/handler.ts";
import { anon, createUser, expectError, owner, pool, rpc, server, type Caller } from "../db/db";

// The clover-checkout Edge Function and the database functions behind it. The
// handler runs for real and its database calls go through as service_role;
// Clover is a stand-in that keeps the checkouts it was asked to open.

const TOKEN = "clover-private-stand-in";
const MERCHANT = "MERCHANT87TEST";
const SECRET = "clover-signing-stand-in";

interface CloverRequest {
  customer: { firstName: string; lastName: string; email: string };
  shoppingCart: { lineItems: { name: string; price: number; unitQty: number; note?: string }[] };
  redirectUrls: { success: string; failure: string };
  tips: { enabled: boolean };
}
const sessions = new Map<string, CloverRequest>();
const hosts: string[] = [];
let shopper: Caller;

/** Routes the handler's requests: Clover to the stand-in, the database to real calls as service_role. */
const backend: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname.endsWith("clover.com")) {
    hosts.push(url.hostname);
    const headers = new Headers(init!.headers);
    if (headers.get("authorization") !== `Bearer ${TOKEN}` || headers.get("x-clover-merchant-id") !== MERCHANT) return Response.json({ message: "401 Unauthorized" }, { status: 401 });
    expect(url.pathname).toBe("/invoicingcheckoutservice/v1/checkouts");
    const checkoutSessionId = crypto.randomUUID();
    sessions.set(checkoutSessionId, JSON.parse(String(init!.body)) as CloverRequest);
    return Response.json({ href: `https://www.clover.com/checkout/${checkoutSessionId}`, checkoutSessionId });
  }
  const fn = url.pathname.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)$/)![1]!;
  try {
    const result = await rpc(server, fn, JSON.parse(String(init!.body)));
    // PostgREST answers functions that return nothing with an empty 204.
    return result === undefined || result === "" ? new Response(null, { status: 204 }) : Response.json(result);
  } catch (error) {
    const e = error as Error & { code?: string; detail?: string };
    return Response.json({ message: e.message, code: e.code, details: e.detail ?? null, hint: null }, { status: 400 });
  }
};

const all = { merchantId: MERCHANT, privateToken: TOKEN, webhookSecret: SECRET };
const handler = (secrets: Partial<typeof all> & { sandbox?: boolean } = all) => createCloverCheckoutHandler({ supabaseUrl: "http://db.test", serverKey: "server-key", ...secrets, fetch: backend });
const post = (body: unknown, origin = "https://87streets.com", h = handler()) =>
  h(new Request("http://edge.test/clover-checkout", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }));

const SAM = { name: "Sam Rivera", email: "Sam@Example.com", line1: "87 Bayside Ave", line2: "Apt 4", city: "Miami", region: "FL", postalCode: "33132" };
type Item = { product: string; colorway?: string; size: string; quantity: number };
const bag = (items: Item[], options: { express?: boolean; origin?: string; customer?: unknown } = {}) =>
  post({ action: "start", lang: "en", express: options.express ?? false, customer: options.customer ?? SAM, items: items.map((i) => ({ colorway: "", ...i })) }, options.origin);
const open = async (res: Response) => {
  expect(res.status).toBe(200);
  const session = ((await res.json()) as { url: string }).url.split("/").pop()!;
  const sent = sessions.get(session)!;
  return { session, sent, id: new URL(sent.redirectUrls.success).searchParams.get("paid")! };
};
const shippingOf = (sent: CloverRequest) => sent.shoppingCart.lineItems.find((l) => /shipping/i.test(l.name))?.price ?? 0;
const confirm = async (id: string) => (await (await post({ action: "confirm", id })).json()) as { status: string; order: { reference: string; total: number; subtotal: number; email: string; name: string } | null };

const sign = (body: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
const notify = (fields: Record<string, unknown>, signature?: string) => {
  const body = JSON.stringify(fields);
  return handler()(new Request("http://edge.test/", { method: "POST", headers: { "clover-signature": signature ?? sign(body) }, body }));
};
const approved = (session: string, more: Record<string, unknown> = {}) => ({ createdTime: 1642599079, message: "Approved for 100", status: "APPROVED", type: "PAYMENT", id: "PAY87", merchantId: MERCHANT, data: session, ...more });

const stock = async (sku: string) => (await owner<{ stock: number }>("select stock from public.variants where sku = $1", [sku]))[0]!.stock;
const price = async (id: string) => (await owner<{ price: number }>("select price from public.products where id = $1", [id]))[0]!.price;
const orders = async () => Number((await owner<{ n: string }>("select count(*) as n from public.orders"))[0]!.n);

beforeAll(async () => {
  shopper = await createUser("clover-shopper@example.com");
});
afterAll(() => pool.end());

describe("only the function can price a bag, keep a checkout or record a sale", () => {
  it("visitors and signed-in users cannot call the functions or read the addresses", async () => {
    const id = crypto.randomUUID();
    for (const caller of [anon, shopper]) {
      await expectError(rpc(caller, "checkout_quote_87", { p_items: [{ sku: "AS1-BLACK-M", quantity: 1 }] }), "permission denied");
      await expectError(rpc(caller, "start_clover_checkout_87", { p_id: id, p_customer: {}, p_quote: {} }), "permission denied");
      await expectError(rpc(caller, "attach_clover_session_87", { p_id: id, p_session: "x" }), "permission denied");
      await expectError(rpc(caller, "record_clover_order_87", { p_session: "x", p_payment: "y" }), "permission denied");
      await expectError(rpc(caller, "clover_checkout_status_87", { p_id: id }), "permission denied");
      await expectError(rpc(caller, "clover_receipt_87", { p_order: id }), "permission denied");
    }
    for (const role of ["anon", "authenticated"]) {
      expect(await owner("select has_table_privilege($1, 'public.clover_checkouts', 'select, insert, update, delete') as ok", [role])).toEqual([{ ok: false }]);
    }
  });
});

describe("Buy", () => {
  it("is closed until all three Clover secrets are set", async () => {
    const ready = async (secrets: Partial<typeof all>) => (await (await handler(secrets)(new Request("http://edge.test/"))).json()) as unknown;
    expect(await ready(all)).toEqual({ ready: true });
    for (const missing of ["merchantId", "privateToken", "webhookSecret"] as const) {
      expect(await ready({ ...all, [missing]: undefined })).toEqual({ ready: false });
    }
    expect((await post({ action: "start", items: [] }, undefined, handler({}))).status).toBe(503);
  });

  it("opens Clover for the bag at database prices, with shipping by the shop's rule", async () => {
    const { sent, id } = await open(await bag([
      { product: "as1", colorway: "black", size: "M", quantity: 2 },
      { product: "f5", size: "100ml", quantity: 1 },
    ]));
    const subtotal = 2 * (await price("as1")) + (await price("f5"));
    const shipping = subtotal >= 30000 ? 0 : 800;
    expect(sent.shoppingCart.lineItems).toEqual(expect.arrayContaining([
      { name: "Pintuck Sweatpant", price: await price("as1"), unitQty: 2, note: "Black · M" },
      expect.objectContaining({ price: await price("f5"), unitQty: 1, note: "100 ml" }),
    ]));
    expect(sent.shoppingCart.lineItems.reduce((t, l) => t + l.price * l.unitQty, 0)).toBe(subtotal + shipping);
    expect(sent.customer).toEqual({ firstName: "Sam", lastName: "Rivera", email: "sam@example.com" });
    expect(sent.tips).toEqual({ enabled: false });
    expect(sent.redirectUrls).toEqual({ success: `https://87streets.com/?paid=${id}`, failure: "https://87streets.com/?bag=open" });
    expect(hosts.at(-1)).toBe("api.clover.com");
  });

  it("charges $8 standard under $300, free over it, and $18 express", async () => {
    expect(shippingOf((await open(await bag([{ product: "as12", size: "30", quantity: 1 }]))).sent)).toBe(800);
    expect(shippingOf((await open(await bag([{ product: "as6", size: "30", quantity: 2 }]))).sent)).toBe(0);
    expect(shippingOf((await open(await bag([{ product: "as6", size: "30", quantity: 2 }], { express: true }))).sent)).toBe(1800);
  });

  it("sends shoppers back to a preview that asked, and to the shop otherwise", async () => {
    const back = async (origin: string) => new URL((await open(await bag([{ product: "as12", size: "30", quantity: 1 }], { origin }))).sent.redirectUrls.success).origin;
    expect(await back("https://engaged-springgreen-duck-75.hostingersite.com")).toBe("https://engaged-springgreen-duck-75.hostingersite.com");
    expect(await back("https://evil.example")).toBe("https://87streets.com");
    expect(await back("http://localhost:5173")).toBe("https://87streets.com"); // Clover only accepts https.
  });

  it("refuses bags it cannot sell and addresses it cannot ship to", async () => {
    expect(await (await bag([{ product: "as1", colorway: "black", size: "M", quantity: 11 }])).json()).toMatchObject({ message: "invalid_items" });
    expect(await (await bag([{ product: "nope", size: "M", quantity: 1 }])).json()).toMatchObject({ message: "unknown_item" });
    await owner("update public.variants set stock = 1 where sku = 'AS11-BLACK-L'");
    expect(await (await bag([{ product: "as11", colorway: "black", size: "L", quantity: 2 }])).json()).toMatchObject({ message: "insufficient_stock" });
    await owner("update public.products set status = 'draft' where id = 'as9'");
    expect(await (await bag([{ product: "as9", size: "M", quantity: 1 }])).json()).toMatchObject({ message: "unavailable_item" });
    await owner("update public.products set status = 'active' where id = 'as9'");
    for (const wrong of [{ email: "sam" }, { name: " " }, { line1: "" }, { city: "" }, { region: "ZZ" }, { postalCode: "E1 6AN" }]) {
      const res = await bag([{ product: "as12", size: "30", quantity: 1 }], { customer: { ...SAM, ...wrong } });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ message: "invalid_customer" });
    }
  });

  it("uses Clover's test system when asked, and says so plainly when Clover refuses", async () => {
    const start = { action: "start", customer: SAM, items: [{ product: "as12", colorway: "", size: "30", quantity: 1 }] };
    expect((await post(start, undefined, handler({ ...all, sandbox: true }))).status).toBe(200);
    expect(hosts.at(-1)).toBe("apisandbox.dev.clover.com");
    const refused = await post(start, undefined, handler({ ...all, privateToken: "wrong" }));
    expect(refused.status).toBe(502);
    expect(await refused.json()).toMatchObject({ message: "checkout_unavailable" });
  });
});

describe("Clover's payment notice", () => {
  it("records the sale once, at the prices charged, and takes it out of stock", async () => {
    const { session, id } = await open(await bag([{ product: "as2", colorway: "denim", size: "32", quantity: 2 }]));
    const before = { stock: await stock("AS2-DENIM-32"), orders: await orders() };
    const paid = await price("as2"), sub = 2 * paid, ship = sub >= 30000 ? 0 : 800;

    // Coming back to the shop is not proof of payment.
    expect(await confirm(id)).toEqual({ status: "pending", order: null });
    expect(await orders()).toBe(before.orders);

    await owner("update public.products set price = price + 5000 where id = 'as2'");
    expect((await notify(approved(session))).status).toBe(200);
    expect((await notify(approved(session))).status).toBe(200);
    await Promise.all([notify(approved(session)), notify(approved(session))]);
    await owner("update public.products set price = $1 where id = 'as2'", [paid]);

    const done = await confirm(id);
    expect(done).toMatchObject({ status: "paid", order: { email: "sam@example.com", name: "Sam Rivera", total: sub + ship } });
    expect(await orders()).toBe(before.orders + 1);
    expect(await stock("AS2-DENIM-32")).toBe(before.stock - 2);

    const [order] = await owner<{ id: string }>("select * from public.orders where reference = $1", [done.order!.reference]);
    expect(order).toMatchObject({
      status: "confirmed", payment_status: "paid", payment_method: "clover", payment_method_label: "Card (Clover)", currency: "USD", subtotal: sub, shipping: ship, total: sub + ship,
      address: { line1: "87 Bayside Ave", line2: "Apt 4", city: "Miami", region: "FL", postalCode: "33132", country: "US" },
    });
    expect(await owner("select sku, product_id, colorway_id, quantity, unit_price, line_total from public.order_items where order_id = $1", [order!.id])).toEqual([
      { sku: "AS2-DENIM-32", product_id: "as2", colorway_id: "denim", quantity: 2, unit_price: paid, line_total: sub },
    ]);
    const events = await owner<{ kind: string; note: string }>("select kind, note from public.order_events where order_id = $1 order by id", [order!.id]);
    expect(events).toEqual([{ kind: "placed", note: "Paid with Clover, standard shipping" }, { kind: "payment", note: "Clover payment PAY87" }]);
  });

  it("two notices at the same moment still make one order", async () => {
    const { session } = await open(await bag([{ product: "mm1", colorway: "black", size: "32", quantity: 1 }]));
    const before = await orders();
    const answers = await Promise.all([1, 2, 3, 4].map(() => notify(approved(session))));
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200]);
    expect(await orders()).toBe(before + 1);
  });

  it("reads the field names as Clover's docs and its users show them", async () => {
    for (const shape of [
      (s: string) => ({ "Created Time": 1642599079, Message: "Approved for 100", Status: "APPROVED", Type: "PAYMENT", Id: "PAY1", MerchantId: MERCHANT, Data: s }),
      (s: string) => ({ type: "PAYMENT", status: "APPROVED", message: "Approved for 185", checkoutSessionId: s }),
    ]) {
      const { session, id } = await open(await bag([{ product: "as12", size: "30", quantity: 1 }]));
      expect((await notify(shape(session))).status).toBe(200);
      expect((await confirm(id)).status).toBe("paid");
    }
  });

  it("records nothing for declined, unsigned, badly signed or other shops' notices", async () => {
    const { session, id } = await open(await bag([{ product: "mm2", colorway: "denim", size: "32", quantity: 1 }]));
    const body = JSON.stringify(approved(session));
    expect((await notify(approved(session, { status: "DECLINED" }))).status).toBe(200);
    expect((await notify(approved(session), sign(body, "another-secret"))).status).toBe(400);
    expect((await notify(approved(session), "t=1"))?.status).toBe(400);
    expect((await notify(approved(session, { merchantId: "SOMEONEELSE00" }))).status).toBe(400);
    expect((await post(approved(session))).status).toBe(400);
    expect((await confirm(id)).status).toBe("pending");
    // A payment taken elsewhere on the same Clover account is not the shop's sale.
    const before = await orders();
    expect((await notify(approved(crypto.randomUUID()))).status).toBe(200);
    expect(await orders()).toBe(before);
    expect(await verifyCloverSignature(SECRET, "t=1,v1=00", body)).toBe(false);
  });

  it("refuses made-up checkouts on the thank-you page", async () => {
    expect((await post({ action: "confirm", id: crypto.randomUUID() })).status).toBe(404);
    expect((await post({ action: "confirm", id: "../../v1/charges" })).status).toBe(400);
  });
});
