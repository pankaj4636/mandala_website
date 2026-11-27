import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_CONTACT_EMAIL, PUBLIC_SITE_NAME, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { loadOrderForGuest } from '@/lib/order-view';
import { certificatePdf } from '@/lib/pdf';
import { SITE } from '@/lib/site';

export const prerender = false;

/** GET /api/order/[id]/certificate.pdf?t=token&s=serial: certificate for an original in a paid order (FR-OR-05). */
export const GET: APIRoute = async ({ params, url }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return new Response('not configured', { status: 503 });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const order = await loadOrderForGuest(db, params.id ?? '', url.searchParams.get('t'));
  const serial = url.searchParams.get('s');
  const item = order?.items.find((i) => i.coaSerial !== null && i.coaSerial === serial);
  if (!order || !item?.coaSerial) return new Response('not found', { status: 404 });
  const bytes = await certificatePdf(
    {
      serial: item.coaSerial,
      title: item.title.replace(/\s+—\s+Original$/, ''),
      buyerName: order.buyerName,
      issuedAt: new Date(),
    },
    { siteName: PUBLIC_SITE_NAME, artistName: SITE.artistName, contactEmail: PUBLIC_CONTACT_EMAIL },
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="certificate-${item.coaSerial}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
};
