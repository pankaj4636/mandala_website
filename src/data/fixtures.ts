/**
 * Sample catalogue used when Supabase isn't configured (local preview, CI, Lighthouse).
 * Mirrors supabase/seed.sql. PLACEHOLDER content — replaced by the artist's real works.
 */
import type { Offer } from '@/lib/offers';
import type { Artwork, SiteSettings } from '@/lib/types';

const ph = (slug: string, title: string) => [
  {
    publicId: `/placeholders/${slug}.svg`,
    alt: `${title} — placeholder mandala until the artwork photograph is added`,
    kind: 'main' as const,
    width: 1600,
    height: 1600,
  },
];

const lotus = { id: 'series-lotus', slug: 'lotus', name: 'Lotus' };
const celestial = { id: 'series-celestial', slug: 'celestial', name: 'Celestial' };

const prints = (slug: string) => [
  {
    id: `${slug}-a4`,
    label: 'A4 print',
    pricePaise: 180000,
    stock: 20,
    sizeBand: 'S' as const,
    isOriginal: false,
  },
  {
    id: `${slug}-a3`,
    label: 'A3 print',
    pricePaise: 320000,
    stock: 10,
    sizeBand: 'M' as const,
    isOriginal: false,
  },
];

const base = {
  framed: false,
  featured: false,
  seoTitle: null,
  seoDescription: null,
  firstPublishedAt: '2026-11-01T10:00:00+05:30',
};

export const fixtureArtworks: Artwork[] = [
  {
    ...base,
    id: 'fx-1',
    slug: 'lotus-of-stillness',
    title: 'Lotus of Stillness',
    type: 'original',
    status: 'published',
    year: 2026,
    medium: 'Micron pen and gold ink',
    surface: 'Archival paper',
    widthCm: 45,
    heightCm: 45,
    framed: true,
    hoursTaken: 62,
    penSize: '0.05 mm',
    strokeCount: 48000,
    storyHtml:
      '<p>Drawn over six quiet weeks, this lotus opens in sixteen petals — one for each phase of a breath held and released.</p><p>The gold ring marks the moment of stillness at the centre of every busy day.</p>',
    dominantColours: ['gold', 'black'],
    series: lotus,
    featured: true,
    seoTitle: 'Lotus of Stillness — handmade mandala original',
    seoDescription:
      'One-of-one 45 cm lotus mandala in Micron pen and gold ink, framed. Signed with certificate of authenticity.',
    images: ph('lotus-of-stillness', 'Lotus of Stillness'),
    variants: [
      { id: 'fx-1-o', label: 'Original', pricePaise: 3200000, stock: 1, sizeBand: 'L', isOriginal: true },
      ...prints('fx-1'),
    ],
  },
  {
    ...base,
    id: 'fx-2',
    slug: 'sun-within',
    title: 'Sun Within',
    type: 'original',
    status: 'published',
    year: 2026,
    medium: 'Acrylic and fineliner',
    surface: 'Canvas',
    widthCm: 60,
    heightCm: 60,
    hoursTaken: 80,
    penSize: '0.1 mm',
    strokeCount: 61000,
    storyHtml:
      '<p>A twelve-rayed sun, painted in turmeric and vermilion, for homes that want warmth at their centre.</p>',
    dominantColours: ['orange', 'red', 'gold'],
    series: celestial,
    featured: true,
    images: ph('sun-within', 'Sun Within'),
    variants: [
      { id: 'fx-2-o', label: 'Original', pricePaise: 4500000, stock: 1, sizeBand: 'L', isOriginal: true },
    ],
  },
  {
    ...base,
    id: 'fx-3',
    slug: 'midnight-bloom',
    title: 'Midnight Bloom',
    type: 'print_only',
    status: 'published',
    year: 2025,
    medium: 'Giclée print of ink original',
    surface: 'Cotton rag paper',
    widthCm: 30,
    heightCm: 30,
    hoursTaken: 40,
    penSize: '0.05 mm',
    strokeCount: 30500,
    storyHtml: '<p>White ink on a deep indigo ground — a flower that only opens at night.</p>',
    dominantColours: ['blue', 'white'],
    series: lotus,
    featured: true,
    images: ph('midnight-bloom', 'Midnight Bloom'),
    variants: prints('fx-3'),
  },
  {
    ...base,
    id: 'fx-4',
    slug: 'the-quiet-centre',
    title: 'The Quiet Centre',
    type: 'original',
    status: 'sold',
    year: 2025,
    medium: 'Micron pen',
    surface: 'Archival paper',
    widthCm: 30,
    heightCm: 30,
    framed: true,
    hoursTaken: 35,
    penSize: '0.03 mm',
    strokeCount: 27000,
    storyHtml:
      '<p>The smallest of the series and the most intricate: thirty-five hours spent within a thirty-centimetre circle.</p>',
    dominantColours: ['black'],
    series: null,
    featured: true,
    images: ph('the-quiet-centre', 'The Quiet Centre'),
    variants: [
      { id: 'fx-4-o', label: 'Original', pricePaise: 1800000, stock: 0, sizeBand: 'M', isOriginal: true },
    ],
  },
  {
    ...base,
    id: 'fx-5',
    slug: 'moon-garden',
    title: 'Moon Garden',
    type: 'original',
    status: 'published',
    year: 2026,
    medium: 'Gel pen on black paper',
    surface: 'Black card',
    widthCm: 40,
    heightCm: 40,
    hoursTaken: 50,
    penSize: '0.4 mm',
    strokeCount: 39000,
    storyHtml: '<p>Silver lines on black — a garden that only appears by moonlight.</p>',
    dominantColours: ['black', 'silver'],
    series: celestial,
    images: ph('moon-garden', 'Moon Garden'),
    variants: [
      { id: 'fx-5-o', label: 'Original', pricePaise: 2400000, stock: 1, sizeBand: 'M', isOriginal: true },
    ],
  },
  {
    ...base,
    id: 'fx-6',
    slug: 'saffron-wheel',
    title: 'Saffron Wheel',
    type: 'print_only',
    status: 'published',
    year: 2026,
    medium: 'Giclée print of acrylic original',
    surface: 'Cotton rag paper',
    widthCm: 42,
    heightCm: 42,
    hoursTaken: 55,
    penSize: '0.1 mm',
    strokeCount: 42000,
    storyHtml: '<p>A wheel of saffron and gold, made for pooja rooms and morning light.</p>',
    dominantColours: ['orange', 'gold'],
    series: null,
    images: ph('saffron-wheel', 'Saffron Wheel'),
    variants: prints('fx-6'),
  },
];

export const fixtureSettings: SiteSettings = {
  contact: { whatsapp: '910000000000', email: 'hello@example.com', reply_hours: 24 },
  shipping: { rates_paise: { S: 15000, M: 25000, L: 40000 }, free_threshold_paise: 500000, dispatch_days: 3 },
  loader: {
    captions: [
      'Every line begins at the centre',
      'Hours become patterns',
      'Patience, drawn by hand',
      'Made for your walls',
    ],
  },
  homepage: { featured_slugs: ['lotus-of-stillness', 'sun-within', 'midnight-bloom', 'the-quiet-centre'] },
  announcement: { enabled: false, text: '', link: null, starts_at: null, ends_at: null },
};

/** Sample automatic offer so badges are visible in local development. Replace by creating a real offer in the admin. */
export const fixtureOffers: Offer[] = [
  {
    id: 'fixture-festive',
    name: 'Festive prints',
    code: null,
    kind: 'percent',
    value: 10,
    buyN: null,
    maxDiscountPaise: null,
    minOrderPaise: 0,
    scope: 'prints',
    scopeIds: [],
    includeOriginals: false,
    firstOrderOnly: false,
    membersOnly: false,
    customerId: null,
    startsAt: null,
    endsAt: null,
    active: true,
  },
];
