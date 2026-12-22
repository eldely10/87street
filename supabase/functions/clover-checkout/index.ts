// Supabase Edge Function: 87 Street's Buy button, paid with Clover. See handler.ts.
//
// Deploy:   npx supabase functions deploy clover-checkout --no-verify-jwt
// Secrets (set by the store owner, in Supabase → Edge Functions → Secrets). Buy stays
// off until all three are there:
//   CLOVER_MERCHANT_ID      the merchant ID (13 letters and numbers)
//   CLOVER_PRIVATE_TOKEN    private token of a "Hosted Checkout" Ecommerce API token
//   CLOVER_WEBHOOK_SECRET   signing secret from Clover → Settings → Ecommerce → Hosted
//                           Checkout, where the webhook URL is this function's address
//   CLOVER_SANDBOX          optional: "true" uses Clover's test system
//   SITE_URL                optional, defaults to https://87streets.com
//
// SUPABASE_URL and the server key are provided by Supabase automatically.

import { createCloverCheckoutHandler } from "./handler.ts";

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
  createCloverCheckoutHandler({
    supabaseUrl: Deno.env.get("SUPABASE_URL") ?? "",
    serverKey: serverKey(),
    merchantId: Deno.env.get("CLOVER_MERCHANT_ID")?.trim(),
    privateToken: Deno.env.get("CLOVER_PRIVATE_TOKEN")?.trim(),
    webhookSecret: Deno.env.get("CLOVER_WEBHOOK_SECRET")?.trim(),
    sandbox: Deno.env.get("CLOVER_SANDBOX") === "true",
    siteUrl: Deno.env.get("SITE_URL"),
  }),
);
