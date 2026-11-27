# SRS — Mandala Artist E-commerce Website

Nov 27, 2026 · @krish

## 1. Introduction

This SRS defines a lightweight, production-ready website where one mandala artist presents, sells and takes commissions for her work, with WhatsApp and email as first-class contact channels. The site must feel premium within 3 seconds, earn a first-time buyer's trust, and load fast on Indian 4G phones.

### 1.1 Purpose

This document is the single agreed reference for the client (the artist), the developer (Krish) and any future contributor. Every feature built must trace to a requirement ID here (FR-xx, NFR-xx).

### 1.2 Scope

**In scope (v1.0):**

- Brand experience: mandala loading animation, story-led homepage, artist "Herstory" page
- Shop: originals and prints, cart, Razorpay checkout, order tracking
- Offers and coupons: coupon codes, automatic offers, welcome and referral codes
- Customer accounts: login, order history, wishlist, saved addresses, email preferences
- Email automation: every new artwork is emailed to all opted-in customers, plus welcome, abandoned-cart and back-in-stock emails
- Commissions: request form with the symmetry sketch pad, sent to WhatsApp and email
- Trust: certificate of authenticity, buyer photos, reviews, clear policies
- Admin panel for the artist: artworks, orders, offers, customers, campaigns, commissions, reviews, site content
- SEO, analytics, transactional email

**Out of scope (v1.0, candidates for later phases):** multi-currency checkout, AR wall preview, blog, workshops booking, marketplace for other artists.

### 1.3 Definitions

| Term | Meaning |
| --- | --- |
| Original | One-of-one hand-made artwork; stock is always 1 |
| Print | Reproduction of an original, sold in size variants, stock tracked per variant |
| Commission | Custom artwork requested by a buyer; quoted and paid outside the cart in v1.0 |
| COA | Certificate of authenticity, a signed PDF issued per original sold |
| Reservation | Temporary 15-minute hold on an original while its buyer pays |
| LCP / INP / CLS | Core Web Vitals: largest contentful paint, interaction to next paint, cumulative layout shift |
| SSG / SSR | Static site generation at build time / server-side rendering on request |

### 1.4 References

- Design references: emilyjeffords.com (layout and tone), goodearth.in (loading experience), kerrirosenthal.com (artwork trust details)
- IEEE 29148 structure for requirements documents
- Razorpay payment gateway documentation; Digital Personal Data Protection Act, 2023 (India)

## 2. Overall description

The site is a new, standalone direct-to-buyer store that replaces discovery through Instagram DMs with a branded, trustworthy shop the artist fully owns.

### 2.1 Product perspective

Today buyers find her on social media and negotiate in chat, which caps visibility and trust. The website becomes the hub: Instagram, Google search and WhatsApp all point into it, and every sale, commission and buyer photo is captured there.

### 2.2 User classes

| User | Goal | Key needs |
| --- | --- | --- |
| First-time buyer (mobile, India) | Decide whether she is a real, skilled artist | Premium first impression, detail zoom, story, reviews, clear price and shipping |
| Gift buyer | Find a meaningful gift by occasion and budget | Gift collections, gift note, delivery date estimate |
| Commission client | Get a custom mandala (name, colours, meaning) | Simple brief, sketch pad, WhatsApp reply, clear quote |
| Registered customer | Reorder quickly and hear about new work first | Login, order history, saved addresses, wishlist, new-artwork emails, member offers |
| Returning collector | See new work first | New-release email, early access, newsletter |
| Artist (admin) | Run the shop from her phone | Add artwork in under 3 minutes, see orders, create offers, mark shipped |
| Developer (super-admin) | Maintain and deploy | Logs, backups, environment config |

### 2.3 Operating environment

- Browsers: last 2 versions of Chrome, Safari (iOS), Edge, Firefox, Samsung Internet
- Primary device: Android phone on 4G; target viewport 360 to 430 px wide; desktop from 1280 px
- Admin panel must be fully usable on a phone

### 2.4 Design and implementation constraints

- Lightweight first: zero JavaScript on pages that don't need it; interactive parts load only where used
- Low running cost: free tiers only where their terms allow commercial use; a paid database plan from launch so the shop never pauses (exact monthly cost confirmed at setup, excluding domain and gateway fees)
- No GPL theme or page-builder lock-in; the code is owned by the client
- India-first payments (UPI, cards, netbanking) through Razorpay

### 2.5 Assumptions and dependencies

- The artist provides high-resolution photos (scans or evenly lit shots) of each artwork, plus lifestyle shots
- Prices are in INR; shipping is India-wide in v1.0; international orders go through WhatsApp enquiry
- The artist ships herself through a courier aggregator (such as Shiprocket) and enters the tracking number manually
- Razorpay account activation needs live policy pages and a business or individual KYC; this must start in week 1
- GST invoicing applies only if the artist is GST-registered (open item)

## 3. Sitemap and routes

The site has 18 route groups, most statically generated so they serve from the CDN with no server work; only cart, checkout, order tracking, customer account, email preference and admin routes run on the server.

| Route | Page | Rendering | Priority |
| --- | --- | --- | --- |
| `/` | Home: loader, hero, detail zoom, featured works, story, buyer photos, commission teaser, trust strip | SSG | Must |
| `/collection` | All artworks with filters (type, size, colour, price, availability) | SSG + client filter | Must |
| `/collection/[slug]` | Artwork detail: zoom, story, making, specs, offer badge, buy, wishlist, WhatsApp | SSG, rebuilt on edit | Must |
| `/originals`, `/prints` | Filtered views of the collection | SSG | Must |
| `/offers` | Active public offers and the artworks they apply to | SSG, rebuilt when offers change | Should |
| `/gifts` and `/gifts/[occasion]` | Gift collections (housewarming, wedding, Diwali, corporate) | SSG | Should |
| `/commission` | Commission journey, symmetry sketch pad, request form | SSG + island | Must |
| `/about` | Herstory: her story, process video, studio, press | SSG | Must |
| `/in-homes` | Buyer photos and reviews | SSG | Should |
| `/contact` | WhatsApp, email, form, FAQ | SSG + form endpoint | Must |
| `/cart`, `/checkout` | Cart, coupon field, Razorpay checkout | SSR | Must |
| `/order/[id]` | Order status and tracking (link sent by email) | SSR | Must |
| `/account/login` | Email code or Google sign-in | SSR | Must |
| `/account/*` | Orders, wishlist, addresses, commissions, email preferences, profile and deletion | SSR, noindex | Must |
| `/email/preferences`, `/email/unsubscribe` | One-click unsubscribe and preference centre from email links (signed token, no login) | SSR, noindex | Must |
| `/policies/*` | Shipping, returns, privacy, terms, contact details | SSG | Must |
| `/admin/*` | Artist dashboard | SSR, auth-protected, noindex | Must |
| `/sitemap.xml`, `/robots.txt` | Search engine files | Generated at build | Must |

## 4. Functional requirements

There are 116 functional requirements across 14 modules; 79 are Must for launch. Priority uses MoSCoW: Must (launch blocker), Should (launch if time allows), Could (phase 2).

### 4.1 Loading experience (LD)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-LD-01 | On a visitor's first session, show a full-screen loader where 3 to 4 of the artist's mandalas (traced to SVG line art) draw themselves stroke by stroke, with a one-line caption each | Must |
| FR-LD-02 | Loader is pure inline SVG + CSS/Web Animations API, under 15 KB total, no animation library | Must |
| FR-LD-03 | Loader ends when the page is ready or after 3.5 s, whichever is later but never beyond 4 s; it never blocks content longer than 4 s | Must |
| FR-LD-04 | Repeat visits (sessionStorage flag) show a single small mandala for page transitions only | Must |
| FR-LD-05 | Last mandala scales into the homepage hero (no hard cut) | Should |
| FR-LD-06 | Honour `prefers-reduced-motion`: show a static mandala and fade, no stroke animation | Must |
| FR-LD-07 | A visible Skip control is available from the first frame | Must |

### 4.2 Homepage (HM)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-HM-01 | Hero: one signature artwork, one line of copy, two CTAs (Explore the collection, Commission yours) | Must |
| FR-HM-02 | Detail reveal: on scroll, zoom from the full mandala to pen-stroke level; show hours, pen size and stroke count from the artwork's data | Must |
| FR-HM-03 | Featured originals: 3 to 4 large cards with name, size, availability tag and price | Must |
| FR-HM-04 | Artist section: portrait, 2 to 3 lines of story, 20 s muted process video (lazy-loaded) | Must |
| FR-HM-05 | "In real homes" strip: buyer photos with first name and city | Should |
| FR-HM-06 | Commission teaser: 4-step journey with link to `/commission` | Must |
| FR-HM-07 | Trust strip: COA, secure packaging, India-wide shipping, WhatsApp reply within 24 h | Must |
| FR-HM-08 | Instagram strip of 6 latest posts, cached at build time (no third-party embed script) | Could |
| FR-HM-09 | Newsletter signup with double opt-in | Should |

### 4.3 Collection and artwork pages (CL)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CL-01 | Collection grid with filters: type (original, print), size, dominant colour, price band, availability; filter state kept in the URL | Must |
| FR-CL-02 | Sort by newest, price low to high, price high to low | Must |
| FR-CL-03 | Sold originals stay visible with a Sold tag and an "Order a similar piece" CTA linking to commission | Must |
| FR-CL-04 | Artwork page gallery: 4 to 8 images, deep zoom (pinch on mobile) using responsive AVIF/WebP | Must |
| FR-CL-05 | Artwork page shows: title, year, medium, paper or canvas, size (cm and in), framed or unframed, original or print, hours taken, price | Must |
| FR-CL-06 | "Story of this mandala": meaning, symbolism and inspiration (rich text) | Must |
| FR-CL-07 | "The making": optional 15 s time-lapse video, lazy-loaded | Should |
| FR-CL-08 | Wall preview: artwork composited on 2 to 3 room photos at true scale | Should |
| FR-CL-09 | Print variants: size selector with per-variant price and stock | Must |
| FR-CL-10 | Buttons: Buy now, Add to cart, Ask about this piece (WhatsApp prefilled with title, slug and URL) | Must |
| FR-CL-11 | "See it live": request a WhatsApp video call to view the original | Should |
| FR-CL-12 | "Order in my colours" links to commission with this artwork pre-selected as reference | Should |
| FR-CL-13 | Related works (same series or palette), 4 items | Should |

### 4.4 Cart and checkout (CO)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CO-01 | Guest checkout or signed-in checkout with saved addresses prefilled; collect name, phone, email, shipping address, optional gift note; optional "email me new artworks" checkbox (unticked by default) | Must |
| FR-CO-02 | Cart stored in localStorage; prices and stock re-validated on the server at checkout | Must |
| FR-CO-03 | Originals are reserved for 15 minutes when checkout starts; reservation released on timeout or failure | Must |
| FR-CO-04 | Shipping charge from a rate table by artwork size band; free shipping above an admin-set threshold | Must |
| FR-CO-05 | Pincode check with estimated delivery days | Should |
| FR-CO-06 | Coupon field and automatic offers at checkout, applied by the rules in module 4.12; the discount line shows the offer name and amount saved | Must |
| FR-CO-07 | Prepaid only (UPI, cards, netbanking, wallets); cash on delivery disabled for originals | Must |
| FR-CO-08 | Order is marked Paid only after a verified Razorpay webhook signature, never from the browser callback alone | Must |
| FR-CO-09 | Payment success page shows order number, summary, and next steps | Must |

### 4.5 Orders and fulfilment (OR)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-OR-01 | Order states: Pending payment, Paid, Packed, Shipped, Delivered, Cancelled, Refunded | Must |
| FR-OR-02 | On Paid: email to buyer, email + WhatsApp alert link to the artist, stock decremented, original marked Sold | Must |
| FR-OR-03 | Admin enters courier and tracking number; buyer gets a Shipped email with the tracking link | Must |
| FR-OR-04 | Buyer can view status at `/order/[id]?t=<token>` without logging in | Must |
| FR-OR-05 | COA PDF generated per original sold (artwork photo, title, size, medium, date, serial number, artist signature image) and attached to the Shipped email | Must |
| FR-OR-06 | Invoice PDF per order (GST fields shown only if GST is enabled in settings) | Must |
| FR-OR-07 | 7 days after Delivered, email asking for a review and a photo of the artwork on their wall | Should |

### 4.6 Commissions (CM)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CM-01 | Commission page explains 4 steps: share intention, choose size and colours, approve sketch, receive framed art | Must |
| FR-CM-02 | Symmetry sketch pad: draw on a canvas mirrored 4 to 24 ways; export as PNG; under 10 KB of JS, loaded only on this page | Should |
| FR-CM-03 | Request form: name, phone, email, occasion, size, colours, meaning or names to include, budget band, deadline, reference images (up to 3, 5 MB each), optional sketch | Must |
| FR-CM-04 | On submit: save request, email the artist with all details, show a "Continue on WhatsApp" button with a prefilled summary and request ID | Must |
| FR-CM-05 | Admin can move a request through New, Quoted, Advance paid, In progress, Sketch approved, Completed, Declined | Must |
| FR-CM-06 | Admin can send a Razorpay payment link for the advance or balance from the request page | Should |

### 4.7 Contact and WhatsApp (CT)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CT-01 | Floating WhatsApp button on all public pages using a `wa.me` click-to-chat link with page-aware prefilled text | Must |
| FR-CT-02 | Contact form (name, email, phone, message) with spam protection (honeypot + Cloudflare Turnstile) | Must |
| FR-CT-03 | Business email shown with `mailto:` link; expected reply time shown | Must |
| FR-CT-04 | FAQ: shipping time, framing, care, returns, commissions, custom sizes | Must |

### 4.8 Trust and social proof (TR)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-TR-01 | Reviews linked to a real order (verified badge); admin approves before publishing | Should |
| FR-TR-02 | Buyer photo gallery with first name and city, approved by admin | Should |
| FR-TR-03 | Press, exhibitions and achievements block on About | Could |
| FR-TR-04 | Packaging section with photos (flat, corner-protected, waterproof) | Must |
| FR-TR-05 | Policy pages required for Razorpay activation are live before go-live | Must |

### 4.9 About / Herstory (AB)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AB-01 | Story in her own words, portrait, studio photos, process video | Must |
| FR-AB-02 | Her tools and method (pens, paper, hours) and what mandalas mean to her | Must |

### 4.10 Admin panel (AD)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AD-01 | Login by email magic link or password for up to 3 admin users; sessions expire after 7 days | Must |
| FR-AD-02 | Artwork CRUD: images (drag to reorder), all fields from FR-CL-05/06, variants, series, tags, featured flag, SEO title and description | Must |
| FR-AD-03 | Publishing an artwork triggers a site rebuild; the page is live within 3 minutes | Must |
| FR-AD-04 | Orders list with filters by status; order detail with status change, tracking entry, invoice and COA download | Must |
| FR-AD-05 | Commission requests list and detail (FR-CM-05) | Must |
| FR-AD-06 | Review and buyer-photo moderation | Should |
| FR-AD-07 | Settings: shipping rates, free-shipping threshold, WhatsApp number, email, GST toggle, homepage featured items, loader captions | Must |
| FR-AD-08 | Dashboard: revenue this month, orders by status, top artworks, new commission requests | Should |
| FR-AD-09 | Offers and coupons management, customer list, and email campaigns (modules 4.12 to 4.14) | Must |
| FR-AD-10 | CSV export of orders | Could |

### 4.11 SEO and marketing (SE)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-SE-01 | Unique title, meta description, canonical URL and Open Graph image for every public page | Must |
| FR-SE-02 | JSON-LD: Organization, Person (artist), Product with Offer and availability, BreadcrumbList, FAQPage | Must |
| FR-SE-03 | Auto-generated `sitemap.xml` and `robots.txt`; admin and checkout set to noindex | Must |
| FR-SE-04 | Image alt text required on upload (admin form blocks save without it) | Must |
| FR-SE-05 | Privacy-friendly analytics with events: view\_item, add\_to\_cart, begin\_checkout, purchase, whatsapp\_click, commission\_submit | Must |
| FR-SE-06 | Meta Pixel and Conversions API, loaded only after cookie consent | Could |

### 4.12 Offers and coupons (OF)

Offers stay restrained so the brand keeps its premium feel: originals are excluded from automatic offers by default, and the site never shows fake countdowns or inflated "was" prices.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-OF-01 | Offer types: percentage off, flat amount off, free shipping, and "buy N prints, get X% off" | Must |
| FR-OF-02 | Delivery: coupon code typed by the customer, or automatic offer applied with no code | Must |
| FR-OF-03 | Rules per offer: start and end date-time, minimum order value, maximum discount cap, total usage limit, per-customer limit, first order only, signed-in customers only | Must |
| FR-OF-04 | Scope per offer: whole store, prints only, originals, specific artworks, series or gift collections | Must |
| FR-OF-05 | Originals are excluded from automatic offers unless the admin ticks "include originals" on that offer | Must |
| FR-OF-06 | One discount per order: when several apply, the one that saves the customer the most is used, and the cart says which | Must |
| FR-OF-07 | Server validates every code and recalculates the discount at checkout; a use is counted only when the order is Paid; reserved uses are released if payment fails | Must |
| FR-OF-08 | Clear error messages: expired, not started, minimum not met, already used, not valid for these items | Must |
| FR-OF-09 | Display: optional announcement bar (admin text, link, dates), an "Offer" badge on eligible artworks, and the offer price on the artwork page | Should |
| FR-OF-10 | Welcome code: a single-use code (for example 5% off the first print order) emailed after signup or newsletter opt-in, valid 30 days | Should |
| FR-OF-11 | Personal codes: admin generates single-use codes for one customer (apology, loyalty, influencer), or a batch of N unique codes | Should |
| FR-OF-12 | Referral: each customer has a code that gives a friend a discount; the customer receives a reward code after the friend's first paid order (self-referral blocked by email and phone) | Could |
| FR-OF-13 | Win-back: customers with no order in 180 days receive a one-time code (only if opted in to offers) | Could |
| FR-OF-14 | Offer report: uses, orders, revenue, total discount given, per offer | Should |

### 4.13 Customer accounts (AC)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AC-01 | Sign up and sign in with a 6-digit email code (passwordless) or Google sign-in; no passwords stored | Must |
| FR-AC-02 | Guest checkout stays available; after a guest order, a one-tap "save my details" creates the account and links past orders with the same verified email | Must |
| FR-AC-03 | Orders page: every order with status, tracking link, invoice and COA download, and "buy again" for prints | Must |
| FR-AC-04 | Saved addresses (up to 5) with one default, prefilled at checkout | Must |
| FR-AC-05 | Wishlist: heart icon on artworks; guests' hearts are kept in the browser and merged at sign-in | Should |
| FR-AC-06 | "Notify me" on sold-out prints and on sold originals ("tell me about similar pieces") | Should |
| FR-AC-07 | Email preferences with separate switches: new artworks, offers, newsletter; order emails are always sent | Must |
| FR-AC-08 | Commission history: requests with status, quotes and payment links | Should |
| FR-AC-09 | Profile edit (name, phone) and "delete my account and data", completed within 7 days | Must |
| FR-AC-10 | Members-only offers: offers flagged "signed-in customers only" show on the account page | Could |

### 4.14 Email automation (EM)

The headline automation: when the artist publishes a new artwork, every customer and subscriber who opted in to new-artwork emails receives a beautiful email about it, with no extra work from her.

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-EM-01 | When an artwork is published for the first time (not on later edits), the system creates a "New artwork" campaign automatically | Must |
| FR-EM-02 | Recipients: all customers and subscribers with "new artworks" switched on and a verified email; anyone unsubscribed, bounced or who complained is excluded automatically | Must |
| FR-EM-03 | The email is built from the artwork's data: main image, title, size, medium, first 2 lines of its story, price (or "Original, one of one"), "View the artwork" button with UTM tags, and a WhatsApp button | Must |
| FR-EM-04 | On publish, the admin sees a "Notify subscribers" switch (on by default), a preview, and "send test to me"; the campaign sends 30 minutes later and can be cancelled or edited until then | Must |
| FR-EM-05 | Artworks published within the same 30-minute window are combined into one email ("3 new mandalas") so customers are never spammed | Should |
| FR-EM-06 | Early access: an optional window (for example 24 h) during which only subscribers can see and buy the new original through a private link | Could |
| FR-EM-07 | Every marketing email carries one-click unsubscribe (List-Unsubscribe header), a preferences link and the sender's postal contact | Must |
| FR-EM-08 | Sending runs in the background through a queue in batches within the provider's rate limits; bounces and spam complaints suppress the address automatically | Must |
| FR-EM-09 | Campaign report: sent, delivered, opened, clicked, and orders that came from it | Should |
| FR-EM-10 | Offer campaigns: admin sends an offer email to a segment (all opted-in, past buyers, wishlist holders of an artwork, no order in 180 days) | Should |
| FR-EM-11 | Welcome email after signup or opt-in, with the artist's story and the welcome code | Should |
| FR-EM-12 | Abandoned cart: one reminder 4 hours after a signed-in customer (or a checkout that captured an opted-in email) leaves items, only if the items are still available | Should |
| FR-EM-13 | Back in stock and similar-piece alerts for customers who used "Notify me" | Should |
| FR-EM-14 | Email templates match the site design (ivory, gold, serif headings), render well in Gmail, Outlook and Apple Mail, and stay under 100 KB of HTML | Must |

## 5. Non-functional requirements

The homepage must load its main content in under 2.5 s on a mid-range Android phone on 4G, while shipping under 60 KB of JavaScript; CI fails the build if any budget below is exceeded.

### 5.1 Performance budget (lightweight)

| ID | Metric | Budget | How it is checked |
| --- | --- | --- | --- |
| NFR-PF-01 | LCP (mobile, 4G, 75th percentile) | ≤ 2.5 s | Lighthouse CI + real-user Web Vitals |
| NFR-PF-02 | INP | ≤ 200 ms | Real-user Web Vitals |
| NFR-PF-03 | CLS | ≤ 0.1 | Lighthouse CI |
| NFR-PF-04 | JavaScript per public page (gzip) | ≤ 60 KB home, ≤ 30 KB content pages, ≤ 90 KB checkout | Bundle size check in CI |
| NFR-PF-05 | CSS (gzip) | ≤ 25 KB, critical CSS inlined | CI |
| NFR-PF-06 | Web fonts | 2 families, subset to Latin, WOFF2, ≤ 80 KB total, `font-display: swap`, self-hosted | CI |
| NFR-PF-07 | Hero image | AVIF/WebP, ≤ 120 KB at 430 px width, preloaded | CI |
| NFR-PF-08 | Initial page weight (home, excluding lazy media) | ≤ 500 KB | Lighthouse CI |
| NFR-PF-09 | Lighthouse mobile scores | Performance ≥ 90, Accessibility ≥ 95, Best practices ≥ 95, SEO 100 | Lighthouse CI on every pull request |
| NFR-PF-10 | Server response for SSR routes | ≤ 600 ms TTFB (p75, India) | Hosting analytics |

Rules that keep it light: no jQuery, no UI kit, no animation library (CSS + Web Animations API only), no third-party embeds above the fold, every image lazy-loaded below the fold with width and height set, videos load on interaction or when scrolled into view.

### 5.2 Security

- NFR-SC-01: HTTPS only, HSTS, strict Content-Security-Policy, X-Frame-Options DENY on admin
- NFR-SC-02: All prices, stock and totals computed on the server; client values never trusted
- NFR-SC-03: Razorpay webhook signature verified with the webhook secret; payments idempotent by `razorpay_payment_id`
- NFR-SC-04: Database row-level security: public role reads only published artworks; writes only through server functions or admin role
- NFR-SC-05: Secrets only in environment variables; never in the client bundle or the repository
- NFR-SC-06: Rate limits: contact and commission forms 5 per hour per IP; checkout creation 10 per hour per IP; Turnstile on forms
- NFR-SC-07: File uploads checked by type and size (images only, 5 MB), re-encoded on the server, EXIF location data removed
- NFR-SC-08: Dependency audit in CI; no package with a known high-severity issue at release
- NFR-SC-09: No card data touches our servers (Razorpay Checkout handles it)

Customer accounts add these:

- NFR-SC-10: Sign-in codes are 6 digits, single-use, expire in 10 minutes, and allow 5 attempts; at most 5 codes per email per hour
- NFR-SC-11: Sessions use secure, httpOnly, SameSite=Lax cookies lasting 30 days; "sign out of all devices" revokes them all
- NFR-SC-12: A customer can read and change only their own orders, addresses, wishlist and preferences (enforced by row-level security on `customer_id`)
- NFR-SC-13: Coupon codes are not guessable (at least 8 characters for generated codes) and code checks are rate-limited to 10 per hour per IP

### 5.3 Reliability and operations

- NFR-RL-01: Public pages are static on a CDN, so they stay up even if the database is down; target 99.9% monthly availability
- NFR-RL-02: Daily automated database backup kept 7 days, plus a weekly export to separate storage kept 8 weeks
- NFR-RL-03: Error monitoring with alerts to the developer for checkout and webhook failures
- NFR-RL-04: A nightly job reconciles Razorpay payments with orders and flags mismatches
- NFR-RL-05: Staging environment mirrors production with Razorpay test keys

### 5.4 Accessibility

- NFR-AC-01: WCAG 2.2 AA: colour contrast ≥ 4.5:1 for text, full keyboard navigation, visible focus, labelled form fields
- NFR-AC-02: All animation respects `prefers-reduced-motion`; nothing flashes more than 3 times per second
- NFR-AC-03: Every artwork image has meaningful alt text describing the mandala

### 5.5 SEO

- NFR-SE-01: All public content rendered as HTML at build time (no client-only rendering of content)
- NFR-SE-02: Clean, permanent slugs; changing a slug creates a 301 redirect automatically
- NFR-SE-03: Target pages for buyer search terms such as "handmade mandala art India", "mandala for pooja room", "custom name mandala", "housewarming gift mandala"

### 5.6 Privacy and legal (India)

- NFR-PR-01: Privacy policy explains what is collected (contact, address, order data), why, retention, and how to request deletion, in line with the DPDP Act, 2023
- NFR-PR-02: Collect only what fulfilment needs; no date of birth, no account passwords for buyers
- NFR-PR-03: Marketing email and tracking pixels only after explicit opt-in
- NFR-PR-04: Order data retained as tax law requires; commission reference images deleted 12 months after completion

Marketing email rules:

- NFR-PR-05: Marketing email (new artworks, offers, newsletter) goes only to people who opted in; the opt-in time, source and wording are stored as proof of consent
- NFR-PR-06: Unsubscribe works in one click with no login and takes effect at once; the address is never emailed marketing again unless the person opts in again
- NFR-PR-07: Order, shipping and account emails are transactional and are sent regardless of marketing preferences
- NFR-PR-08: The sending domain is authenticated (SPF, DKIM, DMARC) and the spam complaint rate is kept under 0.1%; campaigns pause automatically if it rises above that

### 5.7 Maintainability

- NFR-MT-01: TypeScript throughout, ESLint + Prettier, strict mode
- NFR-MT-02: Unit tests for pricing, shipping, reservation and webhook logic (≥ 80% coverage of those modules); end-to-end test of browse → checkout → paid with Playwright
- NFR-MT-03: README covers setup, environment variables, deploy and restore steps; the artist gets a 1-page admin guide

## 6. Architecture and tech stack

The site is an Astro app on Cloudflare: public pages are pre-built HTML on the CDN with almost no JavaScript, and only cart, checkout, webhooks and admin run as server functions.

```mermaid
flowchart TB
  buyer["Buyer on phone<br/>Browses, buys, chats on WhatsApp"]
  artist["Artist (admin)<br/>Adds art, ships orders"]
  subgraph edge["Cloudflare edge"]
    static["Static pages (Astro SSG)<br/>Home, collection, artwork, about, policies<br/>Rebuilt when the artist publishes"]
    server["Server routes (Astro SSR)<br/>Cart, checkout, account, order status<br/>Razorpay webhook, admin panel, email queue"]
  end
  buyer --> static
  buyer --> server
  artist --> server
  static --> supabase["Supabase<br/>Postgres, auth"]
  static --> cloudinary["Cloudinary<br/>AVIF/WebP images"]
  server --> supabase
  server --> cloudinary
  server --> razorpay["Razorpay<br/>Payments + webhooks"]
  server --> resend["Resend<br/>Transactional + campaign email"]
```

The artist's edits trigger a rebuild of the static pages; every service call (database, images, payments, email) goes through server-side modules, never straight from the browser with secret keys.

### 6.1 Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Astro (latest stable) + TypeScript | Ships zero JS by default; interactive "islands" only where needed; static and server rendering in one app |
| Interactive islands | Preact (about 3 KB) for cart, filters, admin forms; vanilla TS for loader and sketch pad | React-compatible API at a fraction of the size |
| Styling | Tailwind CSS, purged at build, plus design tokens as CSS variables | Only used classes ship; CSS stays under 25 KB |
| Hosting | Cloudflare Pages + Workers (Astro Cloudflare adapter) | Free tier allows commercial use; edge locations in India; static pages survive backend outages |
| Database and auth | Supabase Postgres + Auth, Mumbai region, paid plan at launch | Row-level security, backups, magic-link login; a paid plan never pauses |
| Images | Cloudinary | Automatic AVIF/WebP, responsive sizes, deep-zoom friendly |
| Payments | Razorpay | UPI, cards, netbanking, payment links, India KYC |
| Email | Resend | Simple API, good deliverability with domain authentication |
| PDFs | pdf-lib on the server | COA and invoice without a headless browser |
| Scheduled jobs | Cloudflare Cron Triggers + Cloudflare Queues | Reservation cleanup every 5 minutes, nightly payment reconciliation, delayed campaign sends; the queue sends campaign emails in batches with retries |
| Monitoring | Sentry (errors) + Cloudflare Web Analytics (cookieless) | Alerts on checkout failures; privacy-friendly traffic stats |
| CI/CD | GitHub Actions: typecheck, lint, unit tests, Playwright, Lighthouse CI, bundle budgets | A pull request that breaks a budget cannot merge |

### 6.2 Environments and deployment

- **Local:** Astro dev server, Supabase local (Docker), Razorpay test keys
- **Staging:** `staging.<domain>`, password-protected, Razorpay test mode; every pull request gets a preview URL
- **Production:** `<domain>`, merge to `main` deploys; database migrations run before deploy and are reversible
- Rebuild trigger: admin save calls a Cloudflare deploy hook, debounced to one build per 60 s

### 6.3 Repository structure

```text
src/
  pages/            routes from section 3 (index, collection, commission, admin, api)
  components/       Astro components (static) and islands/ (Preact)
  lib/              db, razorpay, email, cloudinary, pricing, shipping, reservations
  styles/           tokens.css, global.css
  content/          policy pages in Markdown
public/mandalas/    traced SVG line art for the loader
supabase/           SQL migrations, row-level security policies, seed data
tests/              unit (Vitest) and e2e (Playwright)
```

## 7. Data model

Twenty PostgreSQL tables cover v1.0; money is stored as integer paise, and every table has `id` (UUID), `created_at` and `updated_at`.

| Table | Key fields | Notes |
| --- | --- | --- |
| `artworks` | slug (unique), title, type (original, print\_only), status (draft, published, sold, archived), first\_published\_at, year, medium, surface, width\_cm, height\_cm, framed, hours\_taken, pen\_size, stroke\_count, story (rich text), making\_notes, dominant\_colours\[\], series\_id, featured, seo\_title, seo\_description | `first_published_at` set once; it triggers the new-artwork campaign |
| `artwork_images` | artwork\_id, cloudinary\_public\_id, alt (required), kind (main, detail, lifestyle, wall\_preview), sort\_order, width, height | Alt text is mandatory |
| `variants` | artwork\_id, label ("Original", "A4 print", "A3 print"), price\_paise, stock, sku, size\_band (S, M, L), is\_original | Size band drives shipping |
| `series` | slug, name, description | Groups works for related items and collections |
| `collections` | slug, name, kind (gift, theme), description, artwork\_ids\[\] | Powers `/gifts/[occasion]` |
| `reservations` | variant\_id, order\_id, expires\_at | Unique on variant\_id while active; cleaned by a scheduled job |
| `customers` | auth\_user\_id (nullable for guests), email (unique, verified\_at), name, phone, google\_linked, referral\_code, deleted\_at | One row per email; guest orders link here |
| `addresses` | customer\_id, label, name, phone, line1, line2, city, state, pincode, is\_default | Up to 5 per customer |
| `wishlist_items` | customer\_id, artwork\_id | Unique pair |
| `stock_alerts` | customer\_id or email, artwork\_id or variant\_id, kind (back\_in\_stock, similar), notified\_at | Powers "Notify me" |
| `orders` | number (MA-2026-0001), customer\_id, status, buyer\_name, phone, email, shipping\_address (JSON), gift\_note, subtotal\_paise, shipping\_paise, discount\_paise, total\_paise, offer\_id, razorpay\_order\_id, razorpay\_payment\_id (unique), access\_token, courier, tracking\_no, paid\_at, shipped\_at, delivered\_at | `access_token` secures `/order/[id]` for guests |
| `order_items` | order\_id, variant\_id, title\_snapshot, price\_paise, discount\_paise, qty, coa\_serial | Snapshot keeps history if artwork changes |
| `offers` | name, code (unique, nullable for automatic offers), kind (percent, flat, free\_shipping, buy\_n), value, max\_discount\_paise, min\_order\_paise, scope (all, prints, originals, artworks, series, collection), scope\_ids\[\], include\_originals, first\_order\_only, members\_only, starts\_at, ends\_at, max\_uses, per\_customer\_limit, customer\_id (personal codes), show\_badge, active | Covers coupons, automatic offers, welcome, personal and referral codes |
| `offer_redemptions` | offer\_id, order\_id, customer\_id or email, status (reserved, used, released) | Counts uses only when Paid |
| `email_subscribers` | email (unique), customer\_id, new\_artworks, offers, newsletter (booleans), consent\_at, consent\_source, consent\_text, unsubscribed\_at, suppressed\_reason (bounce, complaint) | Single source of truth for marketing consent |
| `email_campaigns` | kind (new\_artwork, offer, newsletter, welcome, abandoned\_cart, stock\_alert), subject, artwork\_ids\[\], offer\_id, segment, status (scheduled, sending, sent, cancelled), scheduled\_for, sent\_count, open\_count, click\_count, order\_count | New-artwork campaigns are created by the publish event |
| `email_sends` | campaign\_id, subscriber\_id, provider\_message\_id, status (queued, sent, delivered, bounced, complained, opened, clicked) | Updated by provider webhooks |
| `commissions` | ref (CM-0001), customer\_id, status, name, phone, email, occasion, size, colours, meaning, budget\_band, deadline, sketch\_url, reference\_urls\[\], quote\_paise, notes | Status flow from FR-CM-05 |
| `reviews` | order\_id, artwork\_id, rating (1–5), text, photo\_url, first\_name, city, approved | Verified by linked order |
| `settings` | key, value (JSON) | WhatsApp number, shipping rates, free-shipping threshold, GST toggle, loader captions, announcement bar, campaign delay |

Admin users come from the auth provider's users table, with a `role` claim of `admin`; customers sign in through the same provider with a customer role, mapped to their row in the customers table.

## 8. External interfaces

Seven external services are used, each behind a small server-side module so any one can be swapped without touching pages.

| Service | Used for | Interface | Failure behaviour |
| --- | --- | --- | --- |
| Razorpay | Payments, refunds, payment links for commissions | Orders API (server), Checkout.js (loaded on `/checkout` only), webhooks `payment.captured`, `payment.failed`, `refund.processed` | Order stays Pending; reservation and coupon use released; buyer sees a retry button |
| Supabase | PostgreSQL, admin and customer auth (email code, Google), storage for commission uploads | Server-side client with service key; anon key with row-level security for reads | Static pages unaffected; checkout and account pages show "try again in a minute" |
| Google Identity | "Continue with Google" sign-in for customers | OAuth 2.0 through Supabase Auth | Email code sign-in still works |
| Cloudinary | Artwork image storage and on-the-fly AVIF/WebP resizing, email images | Upload from admin; `f_auto,q_auto,w_<n>` delivery URLs with `srcset` | Build uses last known URLs; images are CDN-cached |
| Resend | Transactional email and marketing campaigns (new artwork, offers, welcome, abandoned cart) | REST API with batch sending and React Email templates; delivery, bounce and complaint webhooks; SPF, DKIM and DMARC on the domain | Queue retries 3 times with backoff; failed sends logged; campaign resumes from where it stopped |
| WhatsApp | Buyer-to-artist chat | `https://wa.me/<number>?text=<url-encoded message>` links; no API in v1.0 | Falls back to email link |
| Cloudflare Turnstile | Bot protection on forms and sign-in | Widget on form pages + server verification | Form refuses submission and shows a retry message |

WhatsApp Cloud API notifications to buyers (order confirmed, shipped) are a phase 2 option; they need Meta business verification and approved message templates.

### 8.1 Key flows

1. **Buy an original:** buyer clicks Buy → server validates price, stock and any coupon, creates a reservation (15 min) and a Razorpay order → Checkout.js opens → payment → webhook verified → order Paid, coupon use counted, artwork Sold, emails sent, site rebuild queued.
2. **Commission:** buyer submits form (with optional sketch) → stored, artist emailed → buyer continues on WhatsApp with request ID → artist quotes and sends a Razorpay payment link from admin.
3. **Publish artwork:** artist saves in admin → deploy hook triggers a rebuild → new static page live within 3 minutes.
4. **New-artwork email:** first publish sets `first_published_at` → a campaign is scheduled 30 minutes ahead (artist can preview, test, edit or cancel) → at send time the page is confirmed live → the queue sends to every opted-in subscriber in batches → delivery, open and click events update the campaign report → orders from the email's link are attributed to it.
5. **Sign in:** customer enters email → 6-digit code emailed → code verified → session cookie set → guest orders with that email linked to the account.

## 9. Design system

The look is calm, editorial and gallery-like (Emily Jeffords' layout, Good Earth's loading moment): ivory, ink and antique gold, with her art supplying all the colour.

| Token | Value | Use |
| --- | --- | --- |
| Background | `#FAF7F2` ivory | Page background |
| Surface | `#FFFFFF` | Cards, modals |
| Ink | `#1C1A17` | Headings, body text |
| Muted ink | `#6B655C` | Captions, metadata |
| Gold | `#B08A3E` | Accent lines, loader strokes, active states (never body text) |
| Deep accent | `#5B2A3A` | Primary buttons (contrast 4.5:1 or more on ivory) |
| Hairline | `#E7E0D4` | Borders, dividers |
| Heading font | Cormorant Garamond (self-hosted, 500 and 600) | Titles, hero line, artwork names |
| Body font | Inter (self-hosted, 400 and 500) | Body, UI, prices |
| Spacing | 4 px base scale: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128 | Generous white space around art |
| Corners | 2 px on images, 999 px on pill buttons | Gallery feel, no heavy rounding |
| Motion | 300 to 600 ms, ease-out; loader strokes 1.2 to 1.5 s | Slow and calm; none faster than 150 ms |

Design rules:

- Art is the hero: images take 60 to 100% of the width on mobile; nothing overlays an artwork except the zoom control
- One primary action per screen; no popups, no countdown timers, no fake discounts
- Prices shown in full with ₹ and Indian digit grouping (₹12,500)
- Photography standard: scans or daylight shots on a neutral background, colour-corrected, plus at least one wall photo per original
- Dark mode is not required in v1.0; the ivory theme is part of the brand

The palette and fonts are a proposal to confirm with the artist (open item); a dark "ink and gold" theme is the alternative.

## 10. Phases, acceptance and open items

Launch (v1.0) takes about 8 weeks from the day photos and content arrive; Razorpay KYC must start in week 1 because activation can take days.

### 10.1 Phases

1. **Week 1 — Foundation:** repo, Astro + Supabase + Cloudinary setup, design tokens, CI with performance budgets, staging deploy; start Razorpay KYC and domain email (SPF, DKIM, DMARC).
2. **Week 2 — Brand experience:** loader with her traced mandalas, homepage, About, design approval from the artist.
3. **Week 3 — Catalogue:** collection, artwork pages, filters, zoom, wall preview, SEO and JSON-LD.
4. **Week 4 — Commerce:** cart, reservations, Razorpay checkout and webhooks, order emails, invoice and COA PDFs.
5. **Week 5 — Offers and accounts:** offer engine (codes, automatic offers, rules, one-discount logic), customer sign-in, orders page, addresses, wishlist, email preferences.
6. **Week 6 — Email automation:** subscriber consent model, new-artwork campaign on publish with preview and 30-minute delay, queue sending, unsubscribe, welcome email, campaign report.
7. **Week 7 — Admin and commissions:** admin panel (artworks, orders, offers, customers, campaigns), commission page with sketch pad, contact, policies.
8. **Week 8 — Hardening and launch:** end-to-end tests, accessibility and security review, real-device testing, content entry of 20+ artworks, go-live, Search Console and analytics.
9. **Phase 2 (after launch):** reviews flow, gift collections, referral and win-back codes, abandoned-cart and back-in-stock emails, early access, WhatsApp Cloud API notifications, Meta pixel, international shipping.

### 10.2 Acceptance criteria for go-live

- [ ] Every Must requirement passes its test on staging
- [ ] Lighthouse mobile on home, collection and an artwork page: Performance ≥ 90, Accessibility ≥ 95, SEO 100
- [ ] Live ₹1 test payment completes end to end; webhook marks the order Paid; refund processed
- [ ] Two buyers trying to buy the same original at once: only one succeeds
- [ ] A coupon with a limit of 1 use cannot be used twice, even by two buyers paying at the same moment; an expired code is refused with the right message
- [ ] When a percentage code and an automatic offer both apply, the cart uses the larger saving and names it
- [ ] Customer signs in with an email code and with Google, sees past guest orders, saves an address, and deletes the account
- [ ] Publishing a test artwork sends the new-artwork email to opted-in test subscribers only, after the 30-minute delay, and nothing goes to unsubscribed addresses
- [ ] One-click unsubscribe from Gmail works and stops the next campaign to that address
- [ ] Artist adds a new artwork from her phone and it is live within 3 minutes
- [ ] Order, shipped, sign-in and campaign emails land in the Gmail inbox, not spam
- [ ] All policy pages live; Razorpay account activated in live mode
- [ ] Backup restore tested once on staging
- [ ] Site tested on a low-end Android phone (Chrome) and an iPhone (Safari)

### 10.3 Open items for the artist

- [ ] Brand name, domain and logo (or a wordmark we design)
- [ ] 20+ artworks with high-resolution photos, sizes, medium, hours taken, story and price
- [ ] 4 to 5 mandalas chosen for the loader (to trace into SVG)
- [ ] Her story in her own words, portrait and studio photos, 20 s process video
- [ ] Print sizes and prices; framing options
- [ ] Shipping: courier, rates by size, free-shipping threshold, packaging photos
- [ ] Returns policy for originals vs prints
- [ ] Launch offers: welcome code value, any festive offer, and whether originals are ever discounted
- [ ] Existing buyer contacts: only people who agreed to hear from her can be imported as subscribers
- [ ] GST registration status (yes or no) and PAN for Razorpay KYC
- [ ] WhatsApp business number and business email
- [ ] Confirm theme: ivory + gold (proposed) or dark ink + gold
