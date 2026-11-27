# Launch checklist

Everything below is a thing a person has to do or look at. The code is built and tested with automated checks, but
nothing has run against the live services yet, so work through this in order. Tick each box before moving on.

## 1. Accounts and keys

| Service           | What to create                                                     | Goes in                                                                          |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Supabase          | A project in a region near India (Mumbai)                          | `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`   |
| Cloudinary        | A cloud, then an API key                                           | `PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`    |
| Razorpay          | A live account (KYC takes days, start early), then a webhook       | `PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`       |
| Resend            | A verified sending domain (SPF, DKIM, DMARC records) and a webhook | `RESEND_API_KEY`, `EMAIL_FROM`, `RESEND_WEBHOOK_SECRET`                          |
| Cloudflare        | Workers project, a Turnstile widget, optional Web Analytics        | `PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `PUBLIC_CF_ANALYTICS_TOKEN` |
| Sentry (optional) | A project of type JavaScript                                       | `SENTRY_DSN`                                                                     |

Also set, with your own values: `CRON_SECRET` (a long random string), `EMAIL_TOKEN_SECRET` (another, 40+ characters),
`POSTAL_ADDRESS` (printed in every marketing email footer), `DEPLOY_HOOK_URL` (Cloudflare build hook),
`PUBLIC_SITE_NAME`, `PUBLIC_WHATSAPP_NUMBER`, `PUBLIC_CONTACT_EMAIL`. Secrets go in Cloudflare's encrypted variables,
never in the repository. `.env.example` lists every name.

## 2. Database

- [ ] Run every file in `supabase/migrations`, in order, in the Supabase SQL editor (or `supabase db push`).
- [ ] Turn on **Row level security** check: in Supabase, Table editor shows RLS enabled on every table.
- [ ] Sign in once on the live site with the artist's email, then run `supabase/make-admin.sql` with that email.
- [ ] Sign out and in again; `/admin` should now open. Try it with a second, non-admin email: it must refuse.
- [ ] Optional sample data: `supabase/seed.sql` (remove it before real launch).
- [ ] In Supabase Auth settings: site URL = the live domain, email OTP length 6, expiry 600 seconds.

## 3. Webhooks

- [ ] Razorpay: Settings, Webhooks, URL `https://YOURDOMAIN/api/razorpay-webhook`, secret = `RAZORPAY_WEBHOOK_SECRET`,
      events `payment.captured`, `payment.failed`, `order.paid`, `payment_link.paid`.
- [ ] Resend: webhook URL `https://YOURDOMAIN/api/resend-webhook`, secret = `RESEND_WEBHOOK_SECRET`,
      events delivered, opened, clicked, bounced, complained.

## 4. Scheduled jobs

In the GitHub repository: Settings, Secrets and variables, Actions.

- [ ] Secrets `SITE_URL` (https://YOURDOMAIN) and `CRON_SECRET` (same value as the site).
- [ ] Variable `CLEANUP_ENABLED` = `true`. This switches on the 5-minute job (stale holds, email campaigns,
      abandoned-checkout reminders) and the nightly payment reconciliation.
- [ ] Run each workflow once by hand (Actions, Run workflow) and confirm it ends green.

## 5. Content to replace

See "Placeholders to replace" in `README.md`. Before launch also replace: the legal name and postal address in
`src/lib/site.ts`, the four policies in `src/content/policies.ts` (have them read by a lawyer), the FAQ answers,
and the welcome code percentage (`WELCOME_PERCENT`, currently 5).

## 6. Test purchase (use Razorpay test mode first, then one real one)

- [ ] Add a print to the cart, check out as a guest with a real email, pay with a test UPI/card.
- [ ] The order shows as paid, the receipt email arrives, the artist email arrives, stock went down.
- [ ] Pay again and close the window before it finishes: the order cancels itself after an hour and stock returns.
- [ ] Buy an original: it is held for 15 minutes; a second browser cannot buy it meanwhile.
- [ ] Ship it from `/admin`: the shipped email arrives with tracking.
- [ ] Refund one test payment in Razorpay; mark the order refunded.
- [ ] Make a commission request with a reference image; the artist email arrives; create an advance payment link and pay
      it; the request moves to "Advance paid".
- [ ] Subscribe to the newsletter, confirm by email, receive the welcome code and use it once.
- [ ] Publish an artwork: a new-artwork campaign appears in the Emails tab and sends after the delay.
- [ ] Next morning: the nightly reconciliation workflow is green and the dashboard shows no "Payments to check".

## 7. Quality checks that need a real browser

The automated suite checks code, database rules, security headers, bundle sizes and page accessibility (axe). It
cannot see colours or feel speed, so do these by hand on the live site:

- [ ] Lighthouse (Chrome DevTools, mobile, throttled): Performance 90+, Accessibility 95+, Best practices 95+, SEO 95+
      on the home page, a collection page, an artwork page and checkout.
- [ ] Colour contrast on gold text over ivory and on buttons (WCAG AA, 4.5:1 for body text).
- [ ] Keyboard only: tab through home, an artwork, the cart and checkout; focus is always visible; nothing traps focus.
- [ ] A screen reader pass (VoiceOver or TalkBack) on an artwork page and the cart.
- [ ] Real phones: an Android mid-range phone on 4G and an iPhone, including the Razorpay window and UPI app switch.
- [ ] Look at the site in the browser console: no red CSP errors. If a service is blocked, add its host to
      `src/lib/security-headers.ts`, regenerate `public/_headers` (a test keeps them identical) and redeploy.
- [ ] Privacy check: upload a phone photo that has a location tag through the commission form, download the stored
      original from Cloudinary and confirm it carries no GPS data (`exiftool` or any EXIF viewer).
- [ ] Submit the sitemap (`/sitemap.xml`) to Google Search Console; confirm `robots.txt` blocks `/admin`, `/api`, `/order`.
- [ ] Test the email rendering in Gmail, Outlook and Apple Mail (the "Send test to me" button in the Emails tab).

## 8. After launch

- [ ] Watch Sentry (if enabled) and Cloudflare logs for the first week.
- [ ] Back up: Supabase daily backups are on for paid plans; export the database once a month on the free plan.
- [ ] Rotate `CRON_SECRET` and the Razorpay webhook secret if anyone who knew them leaves.
- [ ] Keep dependencies current: CI already fails on a high-severity advisory; update monthly.

## Rolling back

Cloudflare keeps previous deployments: roll back from the dashboard. Database migrations only move forward; a bad
one is fixed with a new migration, never by editing an old file.
