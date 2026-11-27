/**
 * Collection filters and sorting (FR-CL-01, FR-CL-02). Pure functions over a light item shape, so the
 * same logic runs at build time (originals/prints pages) and in the browser script on /collection,
 * and is unit-tested. Filter state lives in the URL query string.
 */
import { fromPricePaise, isSold, type Artwork } from './types';

export const SIZES = ['small', 'medium', 'large'] as const;
export const PRICE_BANDS = ['under-5000', '5000-25000', 'over-25000'] as const;
export const SORTS = ['newest', 'price-asc', 'price-desc'] as const;
export const TYPES = ['original', 'print'] as const;
export const AVAILABILITY = ['available', 'sold'] as const;

export type SizeFilter = (typeof SIZES)[number];
export type PriceBand = (typeof PRICE_BANDS)[number];
export type Sort = (typeof SORTS)[number];

export interface Filters {
  type?: (typeof TYPES)[number];
  size?: SizeFilter;
  colour?: string;
  price?: PriceBand;
  availability?: (typeof AVAILABILITY)[number];
  sort: Sort;
}

export interface FilterItem {
  id: string;
  hasOriginal: boolean;
  hasPrint: boolean;
  size: SizeFilter | null;
  colours: readonly string[];
  /** lowest available price in paise, null if none */
  pricePaise: number | null;
  available: boolean;
  publishedAt: number;
}

export const SIZE_LABELS: Record<SizeFilter, string> = {
  small: 'Small (up to 30 cm)',
  medium: 'Medium (31–45 cm)',
  large: 'Large (over 45 cm)',
};
export const PRICE_LABELS: Record<PriceBand, string> = {
  'under-5000': 'Under ₹5,000',
  '5000-25000': '₹5,000 – ₹25,000',
  'over-25000': 'Over ₹25,000',
};
export const SORT_LABELS: Record<Sort, string> = {
  newest: 'Newest',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
};

export function sizeOf(widthCm: number | null, heightCm: number | null): SizeFilter | null {
  if (!widthCm || !heightCm) return null;
  const longest = Math.max(widthCm, heightCm);
  return longest <= 30 ? 'small' : longest <= 45 ? 'medium' : 'large';
}

export function bandOf(paise: number): PriceBand {
  return paise < 500_000 ? 'under-5000' : paise <= 2_500_000 ? '5000-25000' : 'over-25000';
}

export function toFilterItem(a: Artwork): FilterItem {
  return {
    id: a.slug,
    hasOriginal: a.variants.some((v) => v.isOriginal),
    hasPrint: a.variants.some((v) => !v.isOriginal),
    size: sizeOf(a.widthCm, a.heightCm),
    colours: a.dominantColours,
    pricePaise: fromPricePaise(a),
    available: !isSold(a) && a.variants.some((v) => v.stock > 0),
    publishedAt: a.firstPublishedAt ? Date.parse(a.firstPublishedAt) : 0,
  };
}

const pick = <T extends string>(allowed: readonly T[], v: string | null): T | undefined =>
  allowed.find((a) => a === v);

/** Unknown or tampered values are ignored, never thrown. */
export function parseFilters(params: URLSearchParams): Filters {
  const colour = params.get('colour')?.toLowerCase().trim();
  const f: Filters = { sort: pick(SORTS, params.get('sort')) ?? 'newest' };
  const type = pick(TYPES, params.get('type'));
  const size = pick(SIZES, params.get('size'));
  const price = pick(PRICE_BANDS, params.get('price'));
  const availability = pick(AVAILABILITY, params.get('availability'));
  if (type) f.type = type;
  if (size) f.size = size;
  if (price) f.price = price;
  if (availability) f.availability = availability;
  if (colour && /^[a-z-]{2,20}$/.test(colour)) f.colour = colour;
  return f;
}

/** Canonical query string: only non-default values, stable order. */
export function serialiseFilters(f: Filters): string {
  const p = new URLSearchParams();
  if (f.type) p.set('type', f.type);
  if (f.size) p.set('size', f.size);
  if (f.colour) p.set('colour', f.colour);
  if (f.price) p.set('price', f.price);
  if (f.availability) p.set('availability', f.availability);
  if (f.sort !== 'newest') p.set('sort', f.sort);
  return p.toString();
}

export function matches(item: FilterItem, f: Filters): boolean {
  if (f.type === 'original' && !item.hasOriginal) return false;
  if (f.type === 'print' && !item.hasPrint) return false;
  if (f.size && item.size !== f.size) return false;
  if (f.colour && !item.colours.includes(f.colour)) return false;
  if (f.price && (item.pricePaise === null || bandOf(item.pricePaise) !== f.price)) return false;
  if (f.availability === 'available' && !item.available) return false;
  if (f.availability === 'sold' && item.available) return false;
  return true;
}

/** Ids of matching items, in the requested order. */
export function applyFilters(items: readonly FilterItem[], f: Filters): string[] {
  const out = items.filter((i) => matches(i, f));
  const price = (i: FilterItem) => i.pricePaise ?? Number.MAX_SAFE_INTEGER;
  out.sort((a, b) => {
    if (f.sort === 'price-asc') return price(a) - price(b) || b.publishedAt - a.publishedAt;
    if (f.sort === 'price-desc') {
      const pa = a.pricePaise ?? -1;
      const pb = b.pricePaise ?? -1;
      return pb - pa || b.publishedAt - a.publishedAt;
    }
    return b.publishedAt - a.publishedAt;
  });
  return out.map((i) => i.id);
}

/** Distinct colours across the catalogue, for the colour filter. */
export function colourOptions(items: readonly FilterItem[]): string[] {
  return [...new Set(items.flatMap((i) => i.colours))].sort();
}
