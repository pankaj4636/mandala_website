/**
 * Cloudinary delivery URLs (SRS §8): f_auto picks AVIF/WebP per browser, q_auto tunes
 * quality, and a width ladder feeds srcset so phones download phone-sized images
 * (FR-CL-04, NFR-PF-07).
 */

export const WIDTHS = [360, 430, 640, 860, 1080, 1440, 1920, 2560] as const;

export interface ImageOptions {
  width?: number;
  height?: number;
  crop?: 'fill' | 'limit' | 'fit' | 'pad';
  gravity?: 'auto' | 'center';
  quality?: 'auto' | 'auto:good' | 'auto:best' | 'auto:eco';
  /** device pixel ratio cap */
  dpr?: number;
  /** extra raw transformation, e.g. "e_sharpen:60" */
  raw?: string;
}

export function imageUrl(cloudName: string, publicId: string, opts: ImageOptions = {}): string {
  if (!cloudName) throw new Error('Cloudinary cloud name is not configured');
  const t = ['f_auto', `q_${opts.quality ?? 'auto'}`];
  if (opts.width) t.push(`w_${Math.round(opts.width)}`);
  if (opts.height) t.push(`h_${Math.round(opts.height)}`);
  if (opts.width || opts.height) t.push(`c_${opts.crop ?? 'limit'}`);
  if (opts.gravity && opts.crop === 'fill') t.push(`g_${opts.gravity}`);
  if (opts.dpr) t.push(`dpr_${opts.dpr}`);
  if (opts.raw) t.push(opts.raw);
  const id = publicId.split('/').map(encodeURIComponent).join('/');
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/${t.join(',')}/${id}`;
}

/** srcset for widths up to the source width (never upscale). */
export function srcset(
  cloudName: string,
  publicId: string,
  sourceWidth: number,
  opts: Omit<ImageOptions, 'width'> & { aspect?: number } = {},
): string {
  const { aspect, ...rest } = opts;
  const widths = WIDTHS.filter((w) => w <= sourceWidth);
  if (widths.length === 0 || widths[widths.length - 1] !== sourceWidth) widths.push(sourceWidth as never);
  return widths
    .map((w) => {
      const h = aspect ? Math.round(w / aspect) : undefined;
      return `${imageUrl(cloudName, publicId, { ...rest, width: w, ...(h ? { height: h, crop: rest.crop ?? 'fill' } : {}) })} ${w}w`;
    })
    .join(', ');
}
