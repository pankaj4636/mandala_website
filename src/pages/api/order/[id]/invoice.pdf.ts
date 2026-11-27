import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_CONTACT_EMAIL, PUBLIC_SITE_NAME, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { loadOrderForGuest } from '@/lib/order-view';
import { invoicePdf } from '@/lib/pdf';
import { SITE } from '@/lib/site';

export const prerender = false;

/** GET /api/order/[id]/invoice.pdf?t=token: invoice for a paid order (FR-OR-06). */
export const GET: APIRoute = async ({ params, url }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return new Response('not configured', { status: 503 });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const order = await loadOrderForGuest(db, params.id ?? '', url.searchParams.get('t'));
  if (!order) return new Response('not found', { status: 404 });
  if (order.status === 'pending_payment' || order.status === 'cancelled')
    return new Response('no invoice for this order', { status: 409 });
  const bytes = await invoicePdf(
    order,
    { siteName: PUBLIC_SITE_NAME, artistName: SITE.artistName, contactEmail: PUBLIC_CONTACT_EMAIL },
    new Date(),
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="invoice-${order.number}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
};
