// 87 Street · buy with Stripe. Web-standard APIs only, so the same code runs in
// Supabase Edge Functions (index.ts) and in the local tests.
//
//   GET                                      { ready }: whether card payments are set up
//   POST { action: "start", items, express, lang }
//        items: [{ product, colorway, size, quantity }] from the shop page's bag
//        The bag is priced by public.checkout_quote_87() (never by the browser),
//        a Stripe Checkout page is opened for exactly that, and { url } comes back.
//   POST { action: "confirm", session }       the thank-you page, back from Stripe:
//        asks Stripe for the session and, once paid, records the sale with
//        public.record_stripe_order_87() so it shows in /admin.
//   POST from Stripe (Stripe-Signature)       the same, from Stripe's webhook, for
//        shoppers who close the tab before they come back. Optional.
//
// Errors use PostgREST's shape ({ message, code, details, hint }), like place-order.

export interface StripeCheckoutConfig {
  supabaseUrl: string;
  /** The project's secret (or legacy service_role) key. Never sent to the browser. */
  serverKey: string;
  /** Stripe secret key (sk_live_… or sk_test_…) or restricted key (rk_…). Without it, Buy stays closed. */
  stripeKey?: string;
  /** Signing secret of the Stripe webhook endpoint (whsec_…). Optional. */
  webhookSecret?: string;
  /** The live shop, used for Stripe's return links and product pictures. */
  siteUrl?: string;
  fetch?: typeof fetch;
  /** Milliseconds since 1970, for the webhook's timestamp check. */
  now?: () => number;
}

const STRIPE = "https://api.stripe.com/v1";
const STRIPE_VERSION = "2025-03-31.basil";
const MAX_BODY = 32_000;
const SESSION = /^cs_(test|live)_[A-Za-z0-9]{8,200}$/;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

/** Pages that may ask Stripe to send shoppers back to them; anything else goes back to siteUrl. */
const RETURN_ORIGINS = [/^https:\/\/(www\.)?87streets\.com$/, /^https:\/\/[a-z0-9-]+\.hostingersite\.com$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/];

const WORDS = {
  en: { std: "Standard, 3 to 5 days", free: "Free standard shipping, 3 to 5 days", exp: "Express, 1 to 2 days" },
  es: { std: "Estándar, 3 a 5 días", free: "Envío estándar gratis, 3 a 5 días", exp: "Exprés, 1 a 2 días" },
};

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json" } });
const refuse = (status: number, message: string, details: string | null = null) => reply(status, { message, code: "87STREET", details, hint: null });

interface Quote {
  currency: string;
  lines: { sku: string; category: string; name: string; colorway: string; size: string; quantity: number; unitPrice: number; imageSrc: string | null }[];
  subtotal: number;
  shipping: number;
  total: number;
  express: boolean;
}

interface Address {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
}

interface Session {
  id: string;
  status: string;
  payment_status: string;
  currency: string;
  amount_subtotal: number;
  total_details?: { amount_shipping?: number } | null;
  customer_details?: { email?: string | null; name?: string | null; phone?: string | null; address?: Address | null } | null;
  collected_information?: { shipping_details?: { name?: string | null; address?: Address | null } | null } | null;
  shipping_details?: { name?: string | null; address?: Address | null } | null;
}

/** Flattens nested values into Stripe's form encoding: a[b][0][c]=… */
function form(value: Record<string, unknown>): URLSearchParams {
  const out = new URLSearchParams();
  const walk = (prefix: string, v: unknown) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${prefix}[${i}]`, x));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) walk(prefix ? `${prefix}[${k}]` : k, x);
    else out.append(prefix, String(v));
  };
  walk("", value);
  return out;
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** Compares two strings in time that does not depend on where they differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Stripe's webhook signature: HMAC-SHA256 of "<t>.<body>" with the endpoint secret, within 5 minutes. */
export async function verifyStripeSignature(secret: string, header: string, body: string, nowMs: number): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || !/^\d+$/.test(t) || signatures.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return signatures.some((s) => same(s, expected));
}

export function createStripeCheckoutHandler(config: StripeCheckoutConfig) {
  const http = config.fetch ?? fetch;
  const now = config.now ?? Date.now;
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

  const stripe = async <T>(path: string, body?: URLSearchParams): Promise<T> => {
    const res = await http(`${STRIPE}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Bearer ${config.stripeKey}`,
        "stripe-version": STRIPE_VERSION,
        ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      },
      body,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!res.ok) throw new Error(`stripe ${res.status}: ${data.error?.message ?? "error"}`);
    return data;
  };

  const picture = (src: string | null, origin: string) => {
    if (!src) return undefined;
    try {
      const url = new URL(src, origin.startsWith("https://") ? origin : site);
      return url.protocol === "https:" ? [url.href] : undefined;
    } catch {
      return undefined;
    }
  };

  async function start(body: { items?: unknown; express?: unknown; lang?: unknown }, request: Request): Promise<Response> {
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 25) return refuse(400, "invalid_items");
    const items = [];
    for (const raw of body.items as Record<string, unknown>[]) {
      const quantity = Number(raw?.quantity);
      const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
      const product = text(raw?.product, 80), colorway = text(raw?.colorway ?? "", 80), size = text(raw?.size, 24);
      if (!product || colorway === null || !size || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) return refuse(400, "invalid_items");
      items.push({ product, colorway, size, quantity });
    }
    const express = body.express === true;
    const lang = body.lang === "es" ? "es" : "en";
    const words = WORDS[lang];

    const priced = await rpc("checkout_quote_87", { p_items: items, p_express: express });
    if (!priced.ok) {
      const e = (await priced.json().catch(() => ({}))) as { message?: string; details?: string };
      return priced.status >= 500 ? refuse(502, "checkout_unavailable") : refuse(400, e.message ?? "invalid_items", e.details ?? null);
    }
    const quote = (await priced.json()) as Quote;

    const requested = request.headers.get("origin") ?? "";
    const origin = RETURN_ORIGINS.some((r) => r.test(requested)) ? requested : site;
    const currency = quote.currency.toLowerCase();
    const days = express ? [1, 2] : [3, 5];
    const session = await stripe<{ id: string; url: string }>(
      "/checkout/sessions",
      form({
        mode: "payment",
        locale: lang,
        success_url: `${origin}/?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/?bag=open`,
        billing_address_collection: "auto",
        shipping_address_collection: { allowed_countries: ["US"] },
        metadata: { store: "87street" },
        line_items: quote.lines.map((l) => ({
          quantity: l.quantity,
          price_data: {
            currency,
            unit_amount: l.unitPrice,
            product_data: {
              name: l.name,
              description: (l.category === "fragrance" ? [l.size] : [l.colorway, l.size]).filter(Boolean).join(" · "),
              images: picture(l.imageSrc, origin),
              metadata: { sku: l.sku },
            },
          },
        })),
        shipping_options: [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              display_name: express ? words.exp : quote.shipping === 0 ? words.free : words.std,
              fixed_amount: { amount: quote.shipping, currency },
              delivery_estimate: { minimum: { unit: "business_day", value: days[0] }, maximum: { unit: "business_day", value: days[1] } },
            },
          },
        ],
      }),
    );
    return reply(200, { url: session.url });
  }

  /** Records a paid session (safe to repeat). Returns the receipt, or why there is none yet. */
  async function record(id: string): Promise<{ status: "paid"; order: unknown } | { status: "pending" | "unpaid" }> {
    const session = await stripe<Session>(`/checkout/sessions/${encodeURIComponent(id)}`);
    if (session.payment_status !== "paid") return { status: session.status === "complete" ? "pending" : "unpaid" };
    const lines = await stripe<{ data: { quantity: number; price: { unit_amount: number; product: { metadata?: Record<string, string> } } }[] }>(
      `/checkout/sessions/${encodeURIComponent(id)}/line_items?limit=100&expand[]=data.price.product`,
    );
    const shipTo = session.collected_information?.shipping_details ?? session.shipping_details ?? null;
    const customer = session.customer_details ?? {};
    const a: Address = shipTo?.address ?? customer.address ?? {};
    const saved = await rpc("record_stripe_order_87", {
      p: {
        session: session.id,
        email: customer.email ?? "",
        name: shipTo?.name ?? customer.name ?? "",
        phone: customer.phone ?? "",
        address: { line1: a.line1 ?? "", line2: a.line2 ?? "", city: a.city ?? "", region: a.state ?? "", postalCode: a.postal_code ?? "", country: a.country ?? "" },
        items: lines.data.map((l) => ({ sku: l.price.product.metadata?.sku, quantity: l.quantity, unitPrice: l.price.unit_amount })),
        subtotal: session.amount_subtotal,
        shipping: session.total_details?.amount_shipping ?? 0,
        currency: session.currency,
      },
    });
    if (!saved.ok) throw new Error(`record ${saved.status}: ${await saved.text()}`);
    return { status: "paid", order: await saved.json() };
  }

  async function webhook(raw: string, signature: string): Promise<Response> {
    if (!config.webhookSecret) return refuse(503, "webhook_not_configured");
    if (!(await verifyStripeSignature(config.webhookSecret, signature, raw, now()))) return refuse(400, "invalid_signature");
    const event = JSON.parse(raw) as { type?: string; data?: { object?: { id?: string; object?: string } } };
    const id = event.data?.object?.id ?? "";
    if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && SESSION.test(id)) {
      await record(id); // A failure answers 502, so Stripe tries again later.
    }
    return reply(200, { received: true });
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const ready = Boolean(config.stripeKey && config.serverKey && config.supabaseUrl);
    if (request.method === "GET") return reply(200, { ready });
    if (request.method !== "POST") return refuse(405, "method_not_allowed");
    if (!ready) return refuse(503, "payments_not_configured");

    const raw = await request.text();
    if (raw.length > MAX_BODY) return refuse(413, "invalid_request");
    try {
      const signature = request.headers.get("stripe-signature");
      if (signature) return await webhook(raw, signature);

      let body: { action?: unknown; session?: unknown; items?: unknown; express?: unknown; lang?: unknown };
      try {
        body = JSON.parse(raw);
      } catch {
        return refuse(400, "invalid_request");
      }
      if (body?.action === "start") return await start(body, request);
      if (body?.action === "confirm") {
        if (typeof body.session !== "string" || !SESSION.test(body.session)) return refuse(400, "invalid_session");
        return reply(200, await record(body.session));
      }
      return refuse(400, "invalid_request");
    } catch {
      return refuse(502, "checkout_unavailable");
    }
  };
}
