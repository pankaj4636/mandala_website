/** Site-wide constants. Brand name, artist name and domain are open items (SRS §10.3). */
export const SITE = {
  name: 'Mandala Art', // TODO: artist's brand name
  artistName: 'The Artist', // TODO: artist's name
  /** registered business name and postal address, shown in policies and email footers (open item §10.3) */
  legalName: 'Mandala Art', // TODO: legal / trading name
  postalAddress: 'Address to be added', // TODO: postal address for policies and invoices
  tagline: 'Hand-drawn mandalas, one line at a time',
  description:
    'Handmade mandala art from India — one-of-one originals, museum-grade prints and custom commissions, drawn by hand and shipped across India.',
  locale: 'en_IN',
  instagram: null as string | null, // TODO: e.g. 'https://www.instagram.com/<handle>'
  ogImage: '/og-default.png',
  /** artist portrait (Cloudinary public id or /path); null shows a placeholder */
  artistPortrait: null as string | null,
  /** 20 s muted process video (MP4 URL) and its poster; null hides the video (FR-HM-04) */
  processVideo: null as { src: string; poster: string } | null,
  /** short bio for the homepage — in her own words (open item) */
  artistIntro: [
    'I started drawing mandalas to slow down. Years later, every piece still begins the same way: a single dot at the centre, and hours of patient lines moving outward.',
    'Each original is drawn entirely by hand — no stencils, no printing, no shortcuts.',
  ],
} as const;
