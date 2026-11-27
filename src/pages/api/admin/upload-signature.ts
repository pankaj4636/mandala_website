import type { APIRoute } from 'astro';
import {
  PUBLIC_CLOUDINARY_CLOUD_NAME,
  PUBLIC_SUPABASE_ANON_KEY,
  PUBLIC_SUPABASE_URL,
} from 'astro:env/client';
import { CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } from 'astro:env/server';
import { requireAdmin } from '@/lib/admin-auth';
import { signUpload } from '@/lib/cloudinary';

export const prerender = false;

/** POST /api/admin/upload-signature: signed browser upload into the 'artworks' folder (FR-AD-02). Admins only. */
export const POST: APIRoute = async ({ request }) => {
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (!CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET || !PUBLIC_CLOUDINARY_CLOUD_NAME)
    return new Response(JSON.stringify({ error: 'Uploads are not switched on yet.' }), {
      status: 503,
      headers: h,
    });
  if (!(await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)))
    return new Response(JSON.stringify({ error: 'Not allowed.' }), { status: 403, headers: h });
  const { signature, params } = await signUpload(
    CLOUDINARY_API_SECRET,
    'artworks',
    Math.floor(Date.now() / 1000),
  );
  return new Response(
    JSON.stringify({
      signature,
      apiKey: CLOUDINARY_API_KEY,
      cloudName: PUBLIC_CLOUDINARY_CLOUD_NAME,
      ...params,
    }),
    { headers: h },
  );
};
