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

## Not done yet

- **Orders from checkout.** The shop's checkout still confirms orders on the
  page only. Sending them to the admin's Orders page needs the `place-order`
  Edge Function deployed with a Cloudflare Turnstile key (`docs/DEPLOY.md`),
  and the checkout wired to it.
- **Card payments**, as before.
- The admin's Collections and Lookbook pages are hidden: the 87 Street shop
  doesn't use them.
