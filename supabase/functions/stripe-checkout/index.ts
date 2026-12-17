// Supabase Edge Function: 87 Street's Buy button, paid with Stripe. See handler.ts.
//
// Deploy:   npx supabase functions deploy stripe-checkout --no-verify-jwt
// Secrets (set by the store owner, in Supabase → Edge Functions → Secrets):
//   STRIPE_SECRET_KEY       from Stripe → Developers → API keys (sk_live_… or sk_test_…)
//   STRIPE_WEBHOOK_SECRET   optional: the signing secret of a webhook endpoint pointing
//                           at this function for checkout.session.completed and
//                           checkout.session.async_payment_succeeded (whsec_…)
//   SITE_URL                optional, defaults to https://87streets.com
//
// SUPABASE_URL and the server key are provided by Supabase automatically.

import { createStripeCheckoutHandler } from "./handler.ts";

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Response | Promise<Response>): void };

function serverKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    if (keys.default) return keys.default;
  } catch {
    // Fall through to the legacy key.
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

Deno.serve(
  createStripeCheckoutHandler({
    supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
    serverKey: serverKey(),
    stripeKey: Deno.env.get("STRIPE_SECRET_KEY"),
    webhookSecret: Deno.env.get("STRIPE_WEBHOOK_SECRET"),
    siteUrl: Deno.env.get("SITE_URL"),
  }),
);
