/** Catalogue types shared by pages and components (mirror of the SRS §7 tables). */
import type { Paise } from './money';
import type { SizeBand } from './shipping';

export type ArtworkType = 'original' | 'print_only';
export type ArtworkStatus = 'draft' | 'published' | 'sold' | 'archived';
export type ImageKind = 'main' | 'detail' | 'lifestyle' | 'wall_preview';

export interface ArtworkImage {
  publicId: string; // Cloudinary public id, or a local /placeholders/*.svg path
  alt: string;
  kind: ImageKind;
  width: number;
  height: number;
}

export interface Variant {
  id: string;
  label: string;
  pricePaise: Paise;
  stock: number;
  sizeBand: SizeBand;
  isOriginal: boolean;
}

export interface Series {
  id: string;
  slug: string;
  name: string;
}

export interface Artwork {
  id: string;
  slug: string;
  title: string;
  type: ArtworkType;
  status: ArtworkStatus;
  year: number | null;
  medium: string | null;
  surface: string | null;
  widthCm: number | null;
  heightCm: number | null;
  framed: boolean;
  hoursTaken: number | null;
  penSize: string | null;
  strokeCount: number | null;
  storyHtml: string | null;
  dominantColours: string[];
  series: Series | null;
  /** gift collections this artwork belongs to (for offer scope); empty when unknown */
  collectionIds?: string[];
  featured: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  firstPublishedAt: string | null;
  images: ArtworkImage[];
  variants: Variant[];
}

export interface SiteSettings {
  contact: { whatsapp: string; email: string; reply_hours: number };
  shipping: {
    rates_paise: Record<SizeBand, Paise>;
    free_threshold_paise: Paise | null;
    dispatch_days: number;
  };
  loader: { captions: string[] };
  homepage: { featured_slugs: string[] };
  announcement: {
    enabled: boolean;
    text: string;
    link: string | null;
    starts_at: string | null;
    ends_at: string | null;
  };
}

/** Derived helpers */
export const isSold = (a: Artwork) => a.status === 'sold';
export const originalVariant = (a: Artwork) => a.variants.find((v) => v.isOriginal) ?? null;
export const mainImage = (a: Artwork) => a.images.find((i) => i.kind === 'main') ?? a.images[0] ?? null;
export function fromPricePaise(a: Artwork): Paise | null {
  const available = a.variants.filter((v) => v.stock > 0);
  const pool = available.length ? available : a.variants;
  return pool.length ? Math.min(...pool.map((v) => v.pricePaise)) : null;
}
