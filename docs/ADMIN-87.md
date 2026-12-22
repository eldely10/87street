# The 87 Street admin

87streets.com/admin is where the store is run: products, prices, stock per
size, photos, the clothes rail and orders. It is the dashboard that came with
this repo, renamed to 87 Street, with the fields the 87 Street shop uses
(brand, New / Best seller / Limited tags, Spanish descriptions, fragrance
notes).

## How it fits together

- **Database:** a Supabase project. `supabase/setup-87.sql` creates everything
  (every file in `supabase/migrations`, then `supabase/seed-87.sql`, which loads
  the products listed in `index.html` with 10 of every size in stock).
  The 87 Street additions are in `supabase/migrations/20261216120000_87street.sql`.
- **Store:** `index.html` asks the database for the catalogue
  (`storefront_87()`) when the page opens. If the site was built without the
  keys, or the database can't be reached within 4 seconds, it uses the product
  lists built into the page, so the shop never goes blank.
- **Admin:** `admin/index.html` + `src/admin`. Served at `/admin` (see
  `public/_redirects`).

Photos already on the site stay in `public/media/87`. Photos uploaded from the
admin go to the project's `media` storage bucket.

## Setting it up

1. Create a Supabase project (free tier). Run `supabase/setup-87.sql` in its
   SQL editor. It is safe to run again.
2. In Supabase, **Authentication → Sign In / Providers**: turn off
   "Allow new users to sign up". Only accounts you add can sign in.
3. **Authentication → Users → Add user**: your email and a password.
4. Make that account the owner, in the SQL editor:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

5. In the hosting settings (Hostinger: the site's Node.js environment
   variables), set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
   from Supabase's **Project Settings → API keys**, then rebuild. Both are
   public values. Never put the secret or service_role key in the site.

## Card payments (Clover)

Buy at checkout opens a Clover Hosted Checkout page through the
`clover-checkout` Edge Function. Clover's signed payment notice (webhook) is
what records the sale: it then shows in Orders as paid, with the shipping
address, and the stock goes down. Buy stays off until all three secrets are set.

1. Apply `supabase/migrations/20261222220000_clover_checkout.sql`, then
   `npx supabase functions deploy clover-checkout --no-verify-jwt`.
2. In the Clover dashboard, **Settings → View all settings → Ecommerce →
   Ecommerce API Tokens**: create a token of type **Hosted Checkout**.
3. In **Ecommerce → Hosted Checkout**: set the webhook URL to
   `https://<project>.supabase.co/functions/v1/clover-checkout`, click
   Generate for the signing secret, and save. Leave the redirect URLs empty:
   any set there replace the shop's own, and the thank-you page stops working.
4. In Supabase, **Edge Functions → Secrets**, add `CLOVER_MERCHANT_ID`,
   `CLOVER_PRIVATE_TOKEN` and `CLOVER_WEBHOOK_SECRET`.
5. Buy something small, check it appears in Orders, and refund it in Clover.

If a payment shows in Clover but not in Orders, the notice did not arrive:
check the webhook URL and secret. The bag and address are still in the
`clover_checkouts` table. A wrong token or merchant ID shows in the function's
logs. `CLOVER_SANDBOX=true` uses Clover's test system. Sales tax is not added.

## Not done yet

- The admin's Collections and Lookbook pages are hidden: the 87 Street shop
  doesn't use them.
