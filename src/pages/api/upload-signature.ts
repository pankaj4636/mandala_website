import type { APIRoute } from 'astro';
import { rateGuard } from '@/lib/rate-guard';
import { PUBLIC_CLOUDINARY_CLOUD_NAME } from 'astro:env/client';
import { CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } from 'astro:env/server';
import { signUpload } from '@/lib/cloudinary';

export const prerender = false;

/** POST /api/upload-signature: parameters for a direct browser upload of a commission reference image or sketch. */
export const POST: APIRoute = async ({ clientAddress }) => {
  const limited = await rateGuard('upload', clientAddress);
  if (limited) return limited;
  if (!CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET || !PUBLIC_CLOUDINARY_CLOUD_NAME)
    return new Response(JSON.stringify({ error: 'Uploads are not switched on yet.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  const { signature, params } = await signUpload(
    CLOUDINARY_API_SECRET,
    'commissions',
    Math.floor(Date.now() / 1000),
  );
  return new Response(
    JSON.stringify({
      signature,
      apiKey: CLOUDINARY_API_KEY,
      cloudName: PUBLIC_CLOUDINARY_CLOUD_NAME,
      ...params,
    }),
    {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    },
  );
};
