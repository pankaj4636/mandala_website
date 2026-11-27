/** Browser-side direct upload to Cloudinary using parameters signed by /api/upload-signature (FR-CM-03). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function checkImage(file: { size: number; type: string }): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'Each image must be under 5 MB.';
  return null;
}

export async function uploadImage(file: Blob): Promise<string> {
  const sig = await fetch('/api/upload-signature', { method: 'POST' });
  if (!sig.ok) throw new Error('Uploads are not available right now.');
  const p = (await sig.json()) as {
    signature: string;
    apiKey: string;
    cloudName: string;
    folder: string;
    timestamp: number;
    allowed_formats: string;
  };
  const form = new FormData();
  form.set('file', file);
  form.set('api_key', p.apiKey);
  form.set('timestamp', String(p.timestamp));
  form.set('signature', p.signature);
  form.set('folder', p.folder);
  form.set('allowed_formats', p.allowed_formats);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(p.cloudName)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error('The image could not be uploaded.');
  return ((await res.json()) as { secure_url: string }).secure_url;
}
