// 87 Street · buy with Clover Hosted Checkout. Web-standard APIs only, so the same
// code runs in Supabase Edge Functions (index.ts) and in the local tests.
//
//   GET                                      { ready }: whether card payments are set up
//   POST { action: "start", items, express, lang, customer }
//        items: [{ product, colorway, size, quantity }] from the shop page's bag
//        customer: { name, email, line1, line2, city, region, postalCode }
//        The bag is priced by public.checkout_quote_87() (never by the browser) and
//        kept with the address, a Clover page is opened for exactly that, and { url }
//        comes back.
//   POST { action: "confirm", id }           the thank-you page, back from Clover:
//        whether the payment has been confirmed yet. Coming back proves nothing by itself.
//   POST from Clover (Clover-Signature)       the payment notice. This is what records
//        the sale in /admin, with public.record_clover_order_87().
//
// Clover's docs: https://docs.clover.com/docs/creating-a-hosted-checkout-session
//                https://docs.clover.com/docs/ecomm-hosted-checkout-webhook
//
// Errors use PostgREST's shape ({ message, code, details, hint }), like place-order.

export interface CloverCheckoutConfig {
  supabaseUrl: string;
  /** The project's secret (or legacy service_role) key. Never sent to the browser. */
  serverKey: string;
  merchantId?: string;
  /** Private token of a "Hosted Checkout" Ecommerce API token. */
  privateToken?: string;
  /** Signing secret of the Hosted Checkout webhook. Without it no sale could be confirmed, so Buy stays closed. */
  webhookSecret?: string;
  /** Use Clover's test system. */
  sandbox?: boolean;
  /** The live shop, where Clover sends shoppers back to. */
  siteUrl?: string;
  fetch?: typeof fetch;
}

const CLOVER = "https://api.clover.com";
const CLOVER_SANDBOX = "https://apisandbox.dev.clover.com";
const MAX_BODY = 32_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

/** Pages Clover may send shoppers back to (it only accepts https); anything else goes back to siteUrl. */
const RETURN_ORIGINS = [/^https:\/\/(www\.)?87streets\.com$/, /^https:\/\/[a-z0-9-]+\.hostingersite\.com$/];

const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));

const WORDS = {
  en: { std: "Standard shipping, 3 to 5 days", exp: "Express shipping, 1 to 2 days" },
  es: { std: "Envío estándar, 3 a 5 días", exp: "Envío exprés, 1 a 2 días" },
};

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });
const refuse = (status: number, message: string, details: string | null = null) => reply(status, { message, code: "87STREET", details, hint: null });

interface Quote {
  currency: string;
  lines: { sku: string; category: string; name: string; colorway: string; size: string; quantity: number; unitPrice: number }[];
  subtotal: number;
  shipping: number;
  total: number;
}

interface Customer {
  name: string;
  email: string;
  address: { line1: string; line2: string; city: string; region: string; postalCode: string; country: string };
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** Compares two strings in time that does not depend on where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Clover's webhook signature ("t=<time>,v1=<signature>"): HMAC-SHA256 of "<t>.<body>".
 * The time is not checked for age: a late or repeated notice is still a real payment,
 * and recording the same one twice changes nothing.
 */
export async function verifyCloverSignature(secret: string, header: string, body: string): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const signature = parts.find(([k]) => k === "v1")?.[1];
  if (!t || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return same(signature.toLowerCase(), hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`))));
}

/** Clover's docs list the notice's fields as labels ("MerchantId", "Data"), so names are matched loosely. */
function readNotice(raw: string) {
  const fields = new Map(Object.entries(JSON.parse(raw) as Record<string, unknown>).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ""), v]));
  const text = (...names: string[]) => names.map((n) => fields.get(n)).find((v): v is string => typeof v === "string" && v !== "") ?? "";
  return { type: text("type").toUpperCase(), status: text("status").toUpperCase(), payment: text("id"), merchant: text("merchantid"), session: text("checkoutsessionid", "data") };
}

function readCustomer(raw: unknown): Customer | null {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (key: string, max: number) => (typeof c[key] === "string" ? c[key].trim().replace(/\s+/g, " ").slice(0, max) : "");
  const customer = {
    name: text("name", 120),
    email: text("email", 254).toLowerCase(),
    address: { line1: text("line1", 200), line2: text("line2", 200), city: text("city", 100), region: text("region", 2).toUpperCase(), postalCode: text("postalCode", 10), country: "US" },
  };
  const a = customer.address;
  const good = customer.name && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email) && a.line1 && a.city && STATES.has(a.region) && /^\d{5}(-\d{4})?$/.test(a.postalCode);
  return good ? customer : null;
}

export function createCloverCheckoutHandler(config: CloverCheckoutConfig) {
  const http = config.fetch ?? fetch;
  const site = (() => {
    try {
      return new URL(config.siteUrl || "https://87streets.com").origin;
    } catch {
      return "https://87streets.com";
    }
  })();

  const rpc = (fn: string, args: unknown) =>
    http(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: config.serverKey,
        // Legacy service_role keys are JWTs; newer sb_secret_ keys go in apikey alone.
        ...(config.serverKey.startsWith("eyJ") ? { authorization: `Bearer ${config.serverKey}` } : {}),
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15_000),
    });

  /** Like rpc, for calls that only fail when something is broken. */
  const mustRpc = async (fn: string, args: unknown): Promise<unknown> => {
    const res = await rpc(fn, args);
    const text = await res.text();
    if (!res.ok) throw new Error(`${fn} ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  };

  async function start(body: { items?: unknown; express?: unknown; lang?: unknown; customer?: unknown }, request: Request): Promise<Response> {
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 25) return refuse(400, "invalid_items");
    const items = [];
    for (const raw of body.items as Record<string, unknown>[]) {
      const quantity = Number(raw?.quantity);
      const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
      const product = text(raw?.product, 80), colorway = text(raw?.colorway ?? "", 80), size = text(raw?.size, 24);
      if (!product || colorway === null || !size || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return refuse(400, "invalid_items");
      items.push({ product, colorway, size, quantity });
    }
    const customer = readCustomer(body.customer);
    if (!customer) return refuse(400, "invalid_customer");
    const express = body.express === true;
    const words = WORDS[body.lang === "es" ? "es" : "en"];

    const priced = await rpc("checkout_quote_87", { p_items: items, p_express: express });
    if (!priced.ok) {
      const e = (await priced.json().catch(() => ({}))) as { message?: string; details?: string };
      return priced.status >= 500 ? refuse(502, "checkout_unavailable") : refuse(400, e.message ?? "invalid_items", e.details ?? null);
    }
    const quote = (await priced.json()) as Quote;

    const requested = request.headers.get("origin") ?? "";
    const origin = RETURN_ORIGINS.some((r) => r.test(requested)) ? requested : site;
    const id = crypto.randomUUID();
    await mustRpc("start_clover_checkout_87", { p_id: id, p_customer: customer, p_quote: quote });

    const [firstName, ...rest] = customer.name.split(" ");
    const res = await http(`${config.sandbox ? CLOVER_SANDBOX : CLOVER}/invoicingcheckoutservice/v1/checkouts`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "87street-store/1.0",
        authorization: `Bearer ${config.privateToken}`,
        "x-clover-merchant-id": config.merchantId!,
      },
      body: JSON.stringify({
        customer: { firstName, lastName: rest.join(" ") || firstName, email: customer.email },
        shoppingCart: {
          lineItems: [
            ...quote.lines.map((l) => ({
              name: l.name,
              price: l.unitPrice,
              unitQty: l.quantity,
              note: (l.category === "fragrance" ? [l.size] : [l.colorway, l.size]).filter(Boolean).join(" · "),
            })),
            ...(quote.shipping > 0 ? [{ name: express ? words.exp : words.std, price: quote.shipping, unitQty: 1 }] : []),
          ],
        },
        redirectUrls: { success: `${origin}/?paid=${id}`, failure: `${origin}/?bag=open` },
        tips: { enabled: false },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`clover ${res.status}: ${text.slice(0, 300)}`);
    const session = JSON.parse(text) as { href?: string; checkoutSessionId?: string };
    if (!session.checkoutSessionId || !session.href?.startsWith("https://")) throw new Error("clover: no checkout in the answer");
    // Before the shopper can pay, so the payment notice always finds its bag.
    await mustRpc("attach_clover_session_87", { p_id: id, p_session: session.checkoutSessionId });
    return reply(200, { url: session.href });
  }

  async function webhook(raw: string, signature: string): Promise<Response> {
    if (!(await verifyCloverSignature(config.webhookSecret!, signature, raw))) return refuse(400, "invalid_signature");
    const notice = readNotice(raw);
    if (notice.type !== "PAYMENT" || notice.status !== "APPROVED") return reply(200, { received: true });
    if (notice.merchant && notice.merchant !== config.merchantId) return refuse(400, "wrong_merchant");
    // A failure here answers 502, never "received".
    const order = await mustRpc("record_clover_order_87", { p_session: notice.session, p_payment: notice.payment });
    if (!order) console.warn("clover-checkout: approved payment for a checkout this shop did not open", notice.payment);
    return reply(200, { received: true });
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const ready = Boolean(config.merchantId && config.privateToken && config.webhookSecret && config.serverKey && config.supabaseUrl);
    if (request.method === "GET") return reply(200, { ready });
    if (request.method !== "POST") return refuse(405, "method_not_allowed");
    if (!ready) return refuse(503, "payments_not_configured");

    const raw = await request.text();
    if (raw.length > MAX_BODY) return refuse(413, "invalid_request");
    try {
      const signature = request.headers.get("clover-signature");
      if (signature) return await webhook(raw, signature);

      let body: { action?: unknown; id?: unknown; items?: unknown; express?: unknown; lang?: unknown; customer?: unknown };
      try {
        body = JSON.parse(raw);
      } catch {
        return refuse(400, "invalid_request");
      }
      if (body?.action === "start") return await start(body, request);
      if (body?.action === "confirm") {
        if (typeof body.id !== "string" || !UUID.test(body.id)) return refuse(400, "invalid_checkout");
        const state = await mustRpc("clover_checkout_status_87", { p_id: body.id });
        return state ? reply(200, state) : refuse(404, "unknown_checkout");
      }
      return refuse(400, "invalid_request");
    } catch (error) {
      // Shown in Supabase → Edge Functions → Logs: a wrong token or merchant ID lands here.
      console.error("clover-checkout:", error instanceof Error ? error.message : error);
      return refuse(502, "checkout_unavailable");
    }
  };
}
