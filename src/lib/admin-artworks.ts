/**
 * Artwork editor rules (FR-AD-02, FR-SE-04). Pure: validates the form and produces the rows to save,
 * mirroring the database constraints so the artist sees a clear message instead of a database error.
 */
import { rupeesToPaise } from './admin-commissions';

export const ARTWORK_STATUSES = ['draft', 'published', 'sold', 'archived'] as const;
export const SIZE_BANDS = ['S', 'M', 'L'] as const;
export const IMAGE_KINDS = ['main', 'detail', 'lifestyle', 'wall_preview'] as const;
export type ArtworkStatus = (typeof ARTWORK_STATUSES)[number];

export interface VariantForm {
  id?: string;
  label: string;
  price: string; // rupees as typed
  stock: string;
  sizeBand: string;
  isOriginal: boolean;
}
export interface ImageForm {
  id?: string;
  publicId: string;
  alt: string;
  kind: string;
  width: number;
  height: number;
}
export interface ArtworkForm {
  title: string;
  slug: string;
  type: 'original' | 'print_only';
  status: ArtworkStatus;
  year: string;
  medium: string;
  surface: string;
  widthCm: string;
  heightCm: string;
  framed: boolean;
  hoursTaken: string;
  penSize: string;
  story: string;
  makingNotes: string;
  seriesId: string;
  featured: boolean;
  seoTitle: string;
  seoDescription: string;
  variants: VariantForm[];
  images: ImageForm[];
}

export const slugify = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

export const EMPTY_ARTWORK: ArtworkForm = {
  title: '',
  slug: '',
  type: 'original',
  status: 'draft',
  year: '',
  medium: '',
  surface: '',
  widthCm: '',
  heightCm: '',
  framed: false,
  hoursTaken: '',
  penSize: '',
  story: '',
  makingNotes: '',
  seriesId: '',
  featured: false,
  seoTitle: '',
  seoDescription: '',
  variants: [{ label: 'Original', price: '', stock: '1', sizeBand: 'M', isOriginal: true }],
  images: [],
};

export interface ArtworkRows {
  artwork: Record<string, string | number | boolean | null>;
  variants: {
    id?: string;
    label: string;
    price_paise: number;
    stock: number;
    size_band: string;
    is_original: boolean;
    sort_order: number;
  }[];
  images: {
    id?: string;
    cloudinary_public_id: string;
    alt: string;
    kind: string;
    sort_order: number;
    width: number;
    height: number;
  }[];
}
export type ArtworkPlan = { ok: true; rows: ArtworkRows } | { ok: false; errors: string[] };

const num = (s: string): number | null | undefined => {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};
const text = (s: string): string | null => s.trim() || null;

export function planArtwork(f: ArtworkForm): ArtworkPlan {
  const errors: string[] = [];
  const title = f.title.trim();
  if (title.length < 1 || title.length > 120) errors.push('The title must be 1 to 120 characters.');
  const slug = f.slug.trim() || slugify(title);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    errors.push('The web address can use only lowercase letters, numbers and dashes.');
  if (!ARTWORK_STATUSES.includes(f.status)) errors.push('Unknown status.');

  const year = num(f.year);
  if (year === undefined || (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)))
    errors.push('Year must be between 1990 and 2100.');
  const w = num(f.widthCm);
  const h = num(f.heightCm);
  if (w === undefined || (w !== null && w <= 0))
    errors.push('Width must be a positive number of centimetres.');
  if (h === undefined || (h !== null && h <= 0))
    errors.push('Height must be a positive number of centimetres.');
  const hours = num(f.hoursTaken);
  if (hours === undefined || (hours !== null && hours < 0)) errors.push('Hours taken cannot be negative.');
  if (f.seoTitle.length > 70) errors.push('The search title can be at most 70 characters.');
  if (f.seoDescription.length > 170) errors.push('The search description can be at most 170 characters.');

  // variants
  const variants: ArtworkRows['variants'] = [];
  const originals = f.variants.filter((v) => v.isOriginal);
  if (originals.length > 1) errors.push('Only one variant can be the original.');
  f.variants.forEach((v, i) => {
    const n = i + 1;
    const price = rupeesToPaise(v.price);
    const stock = Number(v.stock);
    if (!v.label.trim()) errors.push(`Option ${n} needs a name.`);
    if (!price) errors.push(`Option ${n} needs a price in rupees.`);
    if (!Number.isInteger(stock) || stock < 0) errors.push(`Option ${n} needs a stock count of 0 or more.`);
    if (v.isOriginal && stock > 1) errors.push('An original is one of a kind: stock can only be 0 or 1.');
    if (!(SIZE_BANDS as readonly string[]).includes(v.sizeBand))
      errors.push(`Option ${n} needs a shipping size.`);
    if (price && Number.isInteger(stock) && stock >= 0) {
      variants.push({
        ...(v.id ? { id: v.id } : {}),
        label: v.label.trim(),
        price_paise: price,
        stock,
        size_band: v.sizeBand,
        is_original: v.isOriginal,
        sort_order: i,
      });
    }
  });

  // images: alt text is mandatory (FR-SE-04)
  const images: ArtworkRows['images'] = [];
  f.images.forEach((im, i) => {
    if (im.alt.trim().length < 5)
      errors.push(
        `Image ${i + 1} needs a description of at least 5 characters (for accessibility and search).`,
      );
    if (!(IMAGE_KINDS as readonly string[]).includes(im.kind))
      errors.push(`Image ${i + 1} has an unknown kind.`);
    images.push({
      ...(im.id ? { id: im.id } : {}),
      cloudinary_public_id: im.publicId,
      alt: im.alt.trim(),
      kind: im.kind,
      sort_order: i,
      width: im.width,
      height: im.height,
    });
  });
  if (images.filter((i) => i.kind === 'main').length > 1)
    errors.push('Only one image can be the main image.');

  if (f.status === 'published') {
    if (f.variants.length === 0)
      errors.push('Add at least one option (an original or a print) before publishing.');
    if (images.length === 0) errors.push('Add at least one image before publishing.');
    else if (!images.some((i) => i.kind === 'main')) errors.push('Choose a main image before publishing.');
  }
  if (f.type === 'print_only' && originals.length > 0)
    errors.push('A prints-only artwork cannot have an original option.');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    rows: {
      artwork: {
        slug,
        title,
        type: f.type,
        status: f.status,
        year: year ?? null,
        medium: text(f.medium),
        surface: text(f.surface),
        width_cm: w ?? null,
        height_cm: h ?? null,
        framed: f.framed,
        hours_taken: hours ?? null,
        pen_size: text(f.penSize),
        story: storyToHtml(f.story),
        making_notes: text(f.makingNotes),
        series_id: f.seriesId || null,
        featured: f.featured,
        seo_title: text(f.seoTitle),
        seo_description: text(f.seoDescription),
      },
      variants,
      images,
    },
  };
}

/** Moves an item in a list (used for the drag-to-reorder images and its keyboard buttons). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The story is typed as plain paragraphs (blank line between them) and stored as escaped <p> HTML, so no markup can be injected. */
export function storyToHtml(text: string): string | null {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return paras.length ? paras.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : null;
}

export function htmlToStory(html: string | null): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<\/?p>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}
