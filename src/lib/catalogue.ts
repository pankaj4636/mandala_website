/**
 * Build-time catalogue access. Static pages call these during `astro build`; the artist's
 * publish triggers a rebuild (FR-AD-03). Uses the public anon key, so row-level security
 * returns published/sold work only (NFR-SC-04). Without Supabase keys (local preview, CI)
 * it serves the sample fixtures instead.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { fixtureArtworks, fixtureOffers, fixtureSettings } from '@/data/fixtures';
import type { Offer } from './offers';
import type { Artwork, ArtworkImage, SiteSettings, Variant } from './types';

let client: SupabaseClient | null | undefined;
function db(): SupabaseClient | null {
  if (client === undefined) {
    client =
      PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY
        ? createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
        : null;
  }
  return client;
}

export const usingFixtures = () => db() === null;

const ARTWORK_SELECT = `
  id, slug, title, type, status, year, medium, surface, width_cm, height_cm, framed, hours_taken,
  pen_size, stroke_count, story, dominant_colours, featured, seo_title, seo_description, first_published_at,
  series:series_id ( id, slug, name ),
  artwork_images ( cloudinary_public_id, alt, kind, width, height, sort_order ),
  variants ( id, label, price_paise, stock, size_band, is_original, sort_order )
`;

interface Row {
  id: string;
  slug: string;
  title: string;
  type: Artwork['type'];
  status: Artwork['status'];
  year: number | null;
  medium: string | null;
  surface: string | null;
  width_cm: number | null;
  height_cm: number | null;
  framed: boolean;
  hours_taken: number | null;
  pen_size: string | null;
  stroke_count: number | null;
  story: string | null;
  dominant_colours: string[];
  featured: boolean;
  seo_title: string | null;
  seo_description: string | null;
  first_published_at: string | null;
  series: { id: string; slug: string; name: string } | null;
  artwork_images: {
    cloudinary_public_id: string;
    alt: string;
    kind: ArtworkImage['kind'];
    width: number;
    height: number;
    sort_order: number;
  }[];
  variants: {
    id: string;
    label: string;
    price_paise: number;
    stock: number;
    size_band: Variant['sizeBand'];
    is_original: boolean;
    sort_order: number;
  }[];
}

const bySort = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order;

function toArtwork(r: Row): Artwork {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    type: r.type,
    status: r.status,
    year: r.year,
    medium: r.medium,
    surface: r.surface,
    widthCm: r.width_cm === null ? null : Number(r.width_cm),
    heightCm: r.height_cm === null ? null : Number(r.height_cm),
    framed: r.framed,
    hoursTaken: r.hours_taken === null ? null : Number(r.hours_taken),
    penSize: r.pen_size,
    strokeCount: r.stroke_count,
    storyHtml: r.story,
    dominantColours: r.dominant_colours,
    series: r.series,
    featured: r.featured,
    seoTitle: r.seo_title,
    seoDescription: r.seo_description,
    firstPublishedAt: r.first_published_at,
    images: [...r.artwork_images].sort(bySort).map((i) => ({
      publicId: i.cloudinary_public_id,
      alt: i.alt,
      kind: i.kind,
      width: i.width,
      height: i.height,
    })),
    variants: [...r.variants].sort(bySort).map((v) => ({
      id: v.id,
      label: v.label,
      pricePaise: v.price_paise,
      stock: v.stock,
      sizeBand: v.size_band,
      isOriginal: v.is_original,
    })),
  };
}

let artworksCache: Promise<Artwork[]> | undefined;

/** All public artworks, newest first. Cached for the duration of one build. */
export function getArtworks(): Promise<Artwork[]> {
  artworksCache ??= (async () => {
    const supabase = db();
    if (!supabase) return fixtureArtworks;
    const { data, error } = await supabase
      .from('artworks')
      .select(ARTWORK_SELECT)
      .in('status', ['published', 'sold'])
      .order('first_published_at', { ascending: false });
    if (error) throw new Error(`Loading artworks failed: ${error.message}`);
    return (data as unknown as Row[]).map(toArtwork);
  })();
  return artworksCache;
}

export async function getArtwork(slug: string): Promise<Artwork | undefined> {
  return (await getArtworks()).find((a) => a.slug === slug);
}

let settingsCache: Promise<SiteSettings> | undefined;

/** Public settings merged over sensible defaults. */
export function getSettings(): Promise<SiteSettings> {
  settingsCache ??= (async () => {
    const supabase = db();
    if (!supabase) return fixtureSettings;
    const { data, error } = await supabase.from('settings').select('key, value').eq('is_public', true);
    if (error) throw new Error(`Loading settings failed: ${error.message}`);
    const merged: Record<string, unknown> = { ...fixtureSettings };
    for (const row of data ?? []) {
      const key = row.key as keyof SiteSettings;
      merged[key] = { ...(fixtureSettings[key] as object), ...(row.value as object) };
    }
    return merged as unknown as SiteSettings;
  })();
  return settingsCache;
}

/** Homepage featured works in the admin-chosen order (FR-HM-03, FR-AD-07). */
export async function getFeatured(limit = 4): Promise<Artwork[]> {
  const [all, settings] = await Promise.all([getArtworks(), getSettings()]);
  const chosen = settings.homepage.featured_slugs
    .map((s) => all.find((a) => a.slug === s))
    .filter((a): a is Artwork => Boolean(a));
  const rest = all.filter((a) => a.featured && !chosen.includes(a));
  return [...chosen, ...rest].slice(0, limit);
}

interface PublicOfferRow {
  id: string;
  name: string;
  kind: Offer['kind'];
  value: number;
  buy_n: number | null;
  max_discount_paise: number | null;
  min_order_paise: number;
  scope: Offer['scope'];
  scope_ids: string[];
  include_originals: boolean;
  first_order_only: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

let offersCache: Promise<Offer[]> | undefined;

/** Live automatic offers the artist chose to badge (FR-OF-09). Read through the public_offers view. */
export function getPublicOffers(): Promise<Offer[]> {
  offersCache ??= (async () => {
    const supabase = db();
    if (!supabase) return fixtureOffers;
    const { data, error } = await supabase.from('public_offers').select('*');
    if (error) throw new Error(`Loading offers failed: ${error.message}`);
    return (data as unknown as PublicOfferRow[]).map<Offer>((o) => ({
      id: o.id,
      name: o.name,
      code: null,
      kind: o.kind,
      value: o.value,
      buyN: o.buy_n,
      maxDiscountPaise: o.max_discount_paise,
      minOrderPaise: o.min_order_paise,
      scope: o.scope,
      scopeIds: o.scope_ids,
      includeOriginals: o.include_originals,
      firstOrderOnly: o.first_order_only,
      membersOnly: false,
      customerId: null,
      startsAt: o.starts_at ? new Date(o.starts_at) : null,
      endsAt: o.ends_at ? new Date(o.ends_at) : null,
      active: true,
    }));
  })();
  return offersCache;
}
