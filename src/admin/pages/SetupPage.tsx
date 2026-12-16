import { Wordmark } from "@/components/Wordmark";

/** Shown at /admin while the site was built without a Supabase project. */
export default function SetupPage() {
  const steps = [
    ["Create a Supabase project", "Free tier is enough. Run supabase/setup-87.sql in its SQL editor: it sets up the database and loads the 87 Street products."],
    ["Add the keys to the site", "Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the hosting settings, then rebuild the site."],
    ["Create your login", "In Supabase, Authentication → Users → Add user, with your email and a password. Then make it the owner (docs/ADMIN-87.md)."],
    ["Sign in here", "Use that email and password."],
  ];
  return (
    <div className="min-h-svh bg-plaster px-6 py-16">
      <div className="mx-auto flex max-w-2xl flex-col gap-10">
        <Wordmark name="87 STREET" className="text-[13px]" />
        <div className="flex flex-col gap-3">
          <p className="label text-muted-foreground">Admin</p>
          <h1 className="type-wide text-[clamp(2rem,4vw,3rem)] font-extralight leading-tight">Connect the store to open the admin.</h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            The shop is running on the products built into the page. The admin needs a Supabase database to save products, prices, stock and photos.
          </p>
        </div>
        <ol className="flex flex-col divide-y divide-ink/10 border-y border-ink/10">
          {steps.map(([title, body], i) => (
            <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-2 py-5">
              <span className="tabular text-[13px] text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <p className="text-[15px] font-medium">{title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-[14px] text-muted-foreground">
          Full instructions: <code className="text-ink">docs/ADMIN-87.md</code>. <a href="/" className="underline underline-offset-2">Back to the store</a>
        </p>
      </div>
    </div>
  );
}
