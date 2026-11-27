import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { RAZORPAY_KEY_SECRET, SENTRY_DSN, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { PUBLIC_RAZORPAY_KEY_ID } from 'astro:env/client';
import { requireAdmin } from '@/lib/admin-auth';
import { buildPaymentLink, createPaymentLink } from '@/lib/commission-payment';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/admin/commission-link {commissionId, kind}: a Razorpay link for the advance or balance (FR-CM-06). */
export const POST: APIRoute = async ({ request }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !PUBLIC_RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET)
    return json({ error: 'Not configured.' }, 503);
  if (!(await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)))
    return json({ error: 'Not allowed.' }, 403);
  const b = (await request.json().catch(() => ({}))) as { commissionId?: unknown; kind?: unknown };
  if (typeof b.commissionId !== 'string' || (b.kind !== 'advance' && b.kind !== 'balance'))
    return json({ error: 'Bad request.' }, 400);
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const { data: c } = await db
    .from('commissions')
    .select('ref, name, email, phone, quote_paise, advance_paise')
    .eq('id', b.commissionId)
    .maybeSingle();
  if (!c || !c.quote_paise) return json({ error: 'Set a quote first.' }, 409);
  const advance = c.advance_paise ?? 0;
  const amount = b.kind === 'advance' ? advance : c.quote_paise - advance;
  if (amount < 100) return json({ error: 'Set an advance amount first.' }, 409);
  try {
    const link = await createPaymentLink(
      PUBLIC_RAZORPAY_KEY_ID,
      RAZORPAY_KEY_SECRET,
      buildPaymentLink({
        ref: c.ref,
        kind: b.kind,
        amountPaise: amount,
        name: c.name,
        email: c.email,
        phone: c.phone,
        expireBy: Math.floor(Date.now() / 1000) + 14 * 86400,
      }),
    );
    if (b.kind === 'advance')
      await db.from('commissions').update({ razorpay_payment_link_id: link.id }).eq('id', b.commissionId);
    return json({ url: link.shortUrl, amountPaise: amount });
  } catch (err) {
    await reportError(SENTRY_DSN, 'admin/commission-link', err);
    return json({ error: 'Could not create the link.' }, 502);
  }
};
