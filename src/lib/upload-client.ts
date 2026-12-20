/** Browser-side direct upload to Cloudinary using parameters signed by /api/upload-signature (FR-CM-03). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function checkImage(file: { size: number; type: string }): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'Each image must be under 5 MB.';
  return null;
}

export interface UploadResult {
  url: string;
  publicId: string;
  width: number;
  height: number;
}

/** `endpoint` and `headers` let the admin use its own signed route (folder 'artworks') with its bearer token. */
export async function uploadImageFull(
  file: Blob,
  endpoint = '/api/upload-signature',
  headers: Record<string, string> = {},
): Promise<UploadResult> {
  const sig = await fetch(endpoint, { method: 'POST', headers });
  if (!sig.ok) throw new Error('Uploads are not available right now.');
  const p = (await sig.json()) as {
    signature: string;
    apiKey: string;
    cloudName: string;
    folder: string;
    timestamp: number;
    allowed_formats: string;
    transformation: string;
  };
  const form = new FormData();
  form.set('file', file);
  form.set('api_key', p.apiKey);
  form.set('timestamp', String(p.timestamp));
  form.set('signature', p.signature);
  form.set('folder', p.folder);
  form.set('allowed_formats', p.allowed_formats);
  form.set('transformation', p.transformation);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(p.cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    // Cloudinary explains why (e.g. "Invalid Signature", "Unknown API key", "Invalid cloud_name"); show it so the cause is visible
    const detail = await res
      .json()
      .then((j: { error?: { message?: string } }) => j?.error?.message)
      .catch(() => undefined);
    throw new Error(
      detail ? `The image could not be uploaded: ${detail}` : 'The image could not be uploaded.',
    );
  }
  const r = (await res.json()) as { secure_url: string; public_id: string; width: number; height: number };
  return { url: r.secure_url, publicId: r.public_id, width: r.width, height: r.height };
}

export async function uploadImage(file: Blob): Promise<string> {
  return (await uploadImageFull(file)).url;
}
