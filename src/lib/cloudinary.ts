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

/**
 * Signed browser upload parameters (FR-CM-03). The browser uploads straight to Cloudinary, so image bytes never
 * pass through the Worker. The signature fixes the folder and allowed formats, so a leaked signature cannot be
 * used for anything else, and it expires with the timestamp (Cloudinary rejects stale ones after an hour).
 */
export const UPLOAD_FORMATS = 'jpg,jpeg,png,webp';

export const UPLOAD_TRANSFORMATION = 'c_limit,w_4000,h_4000';

export async function signUpload(
  apiSecret: string,
  folder: string,
  timestamp: number,
): Promise<{
  signature: string;
  params: { folder: string; timestamp: number; allowed_formats: string; transformation: string };
}> {
  // an incoming transformation re-encodes the stored original, which drops EXIF (including GPS) and caps the size (NFR-SC-07)
  const params = {
    allowed_formats: UPLOAD_FORMATS,
    folder,
    timestamp,
    transformation: UPLOAD_TRANSFORMATION,
  };
  const toSign = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(toSign + apiSecret));
  const signature = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { signature, params };
}
