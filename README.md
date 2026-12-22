# Mandala Art — artist e-commerce website

Direct-to-buyer store for a mandala artist: originals and prints, commissions,
WhatsApp and email contact. The full requirements live in [`docs/SRS.md`](docs/SRS.md);
every feature traces to an `FR-xx` / `NFR-xx` ID there.

## Stack

Astro + TypeScript · Preact islands · Tailwind CSS · Cloudflare Pages/Workers ·
Supabase (Postgres + Auth) · Cloudinary · Razorpay · Resend

## Getting started

```bash
npm install
cp .env.example .env    # fill in keys (see below)
npm run dev             # http://localhost:4321
```

## Scripts

| Script             | What it does                                                                      |
| ------------------ | --------------------------------------------------------------------------------- |
| `npm run dev`      | Astro dev server                                                                  |
| `npm run build`    | Production build (static pages + Cloudflare worker)                               |
| `npm run check`    | Astro + TypeScript type check                                                     |
| `npm run lint`     | ESLint                                                                            |
| `npm run format`   | Prettier                                                                          |
| `npm test`         | Vitest unit tests                                                                 |
| `npm run budgets`  | Fails if JS/CSS/font budgets (NFR-PF-04..06) are exceeded                         |
| `npm run db:test`  | Applies all migrations + seed to in-memory Postgres and runs RLS/behaviour checks |
| `npm run coverage` | Unit tests with the 80% coverage gate (NFR-MT-02)                                 |

## Project layout

```text
src/
  pages/        routes (SRS §3)
  components/   Astro components; islands/ for Preact
  lib/          db, pricing, shipping, whatsapp, money …
  styles/       tokens.css, global.css
  content/      policy pages in Markdown
public/mandalas/ traced SVG line art for the loader
supabase/       SQL migrations, RLS policies, seed data
tests/          unit (Vitest) and e2e (Playwright)
docs/           SRS and guides
```

## Database

```bash
npx supabase start          # local Postgres + Auth (needs Docker)
npx supabase db reset       # applies supabase/migrations and seed.sql
npm run db:test             # same SQL against in-memory Postgres, no Docker
```

Without `PUBLIC_SUPABASE_URL`/`PUBLIC_SUPABASE_ANON_KEY` the site builds from the sample
fixtures in `src/data/fixtures.ts`, so you can preview it with no backend.

## Progress (SRS §10.1)

- [x] **Week 1 — Foundation:** Astro + TS strict, Tailwind tokens, self-hosted fonts, ESLint/Prettier,
      Cloudflare adapter + typed env, Vitest, bundle budgets, GitHub Actions + Lighthouse CI,
      21-table schema with RLS, seed, core logic (money, shipping, offers, pricing, WhatsApp,
      Cloudinary, signed tokens)
- [x] **Week 2 — Brand experience:** SEO layout, header/footer, WhatsApp button, mandala loader,
      homepage (hero, detail reveal, featured works, artist, commission teaser, trust strip), Herstory
- [x] **Week 3 — Catalogue:** collection, originals and prints with URL filters, artwork pages with zoom,
      related works, sitemap and robots. (Wall preview still to do.)
- [x] **Week 4 — Commerce (built, not yet tested live):** cart, checkout, server re-pricing, stock holds, Razorpay
      order + webhook, order emails, PDF invoice and certificate, stale-order clean-up. Needs Supabase, Razorpay
      and Resend keys to test end to end.
- [x] **Week 5 — Offers and accounts (built, not tested live):** discount codes at checkout, offer badges
      and announcement bar, passwordless sign-in, order history, saved addresses, wishlist, email switches,
      account deletion, back-in-stock and similar-piece requests. Moved to later weeks: commission history
      (needs the commission page, Week 7) and welcome/personal codes (Week 6 email, Week 7 admin).
- [x] Week 6 — Email automation (built and unit/migration-tested; not tested against live Resend/Supabase)
      New-artwork campaign sender (batches, no double sends), marketing email, one-click unsubscribe and
      preference pages, Resend bounce/complaint webhook, welcome email with a single-use 5% print code,
      back-in-stock and similar-piece alerts. Jobs run from `.github/workflows/cleanup.yml` via
      `/api/cron/campaigns`. Needs `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_TOKEN_SECRET`, `POSTAL_ADDRESS`,
      `RESEND_WEBHOOK_SECRET`. Moved to Week 7 (needs the admin panel): campaign report, offer campaigns,
      "Notify subscribers" switch and preview, abandoned-cart reminder.
- [~] Week 7 — Admin panel, commissions page + sketch pad, contact, policies (built, not tested live)
  Done: policies (shipping, returns, privacy, terms), contact + FAQ, commission page with request form and
  symmetry sketch pad, offers/gifts/in-homes pages, admin at `/admin` (sign-in, dashboard, orders with
  shipping email and CSV, commissions, artwork editor with Cloudinary uploads, offers and single-use codes,
  settings, email campaign report, review moderation) and the debounced rebuild hook.
  Admin setup: run `supabase/make-admin.sql`, set the 7-day session limit, set `DEPLOY_HOOK_URL`.
  Open/click tracking is wired (set the Resend webhook to include delivered, opened, clicked, bounced, complained). Commission advance/balance payment links are built (admin request page; the signed payment_link.paid webhook marks the advance paid; enable payment_link.paid on the existing Razorpay webhook). Offer campaigns to a segment are built (Emails tab: pick an offer, audience, time). Customer list is built (Customers tab, CSV download). Abandoned-checkout reminder is built (one email 4h–2d after an unpaid checkout, opted-in only). Commission history is in the account (requests made with the same email are linked on sign-in). Wall preview is on artwork pages (drawn rooms at true scale; swap in real room photos later if wanted). Week 7 build is complete.
- [~] Week 8 — Hardening and launch. Built: security headers (CSP, HSTS), database-backed rate limits, nightly Razorpay reconciliation (enable the "Nightly payment reconciliation" workflow), scrubbed Sentry error reporting (`SENTRY_DSN`), cookie-free Cloudflare Web Analytics (`PUBLIC_CF_ANALYTICS_TOKEN`), axe accessibility check in CI, dark mode (follows the device setting, with a toggle in the header), and the launch checklist in `docs/LAUNCH.md`. Remaining: the manual checks in that checklist (live services, Lighthouse, colour contrast, real phones).

## Placeholders to replace (SRS §10.3)

| What                                       | Where                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| Brand name, artist name, domain, Instagram | `src/lib/site.ts`, `astro.config.mjs` (`site`)                                  |
| Her story, tools, meaning                  | `src/content/herstory.ts`                                                       |
| Portrait and 20 s process video            | `src/lib/site.ts` (`artistPortrait`, `processVideo`)                            |
| Loader mandalas (traced from her work)     | `src/data/loader-mandalas.json` (now generated geometry)                        |
| Artwork photos, prices, stories            | Supabase via admin (sample data in `supabase/seed.sql`, `src/data/fixtures.ts`) |
| WhatsApp number, email, shipping rates     | `settings` table / `.env`                                                       |

Every placeholder mandala comes from `scripts/generate-placeholders.mjs`.
