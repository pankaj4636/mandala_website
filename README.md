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

| Script            | What it does                                               |
| ----------------- | ---------------------------------------------------------- |
| `npm run dev`     | Astro dev server                                           |
| `npm run build`   | Production build (static pages + Cloudflare worker)        |
| `npm run check`   | Astro + TypeScript type check                              |
| `npm run lint`    | ESLint                                                     |
| `npm run format`  | Prettier                                                   |
| `npm test`        | Vitest unit tests                                          |
| `npm run budgets` | Fails if JS/CSS bundle budgets (NFR-PF-04/05) are exceeded |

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

See `docs/SRS.md` §10 for the phase plan.
