/** Site-wide constants. Brand name, artist name and domain are open items (SRS §10.3). */
export const SITE = {
  name: 'Mandala Art', // TODO: artist's brand name
  artistName: 'The Artist', // TODO: artist's name
  tagline: 'Hand-drawn mandalas, one line at a time',
  description:
    'Handmade mandala art from India — one-of-one originals, museum-grade prints and custom commissions, drawn by hand and shipped across India.',
  locale: 'en_IN',
  instagram: null as string | null, // TODO: e.g. 'https://www.instagram.com/<handle>'
  ogImage: '/og-default.png',
} as const;
