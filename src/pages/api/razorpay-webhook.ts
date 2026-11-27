import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { PUBLIC_CONTACT_EMAIL, PUBLIC_SITE_NAME } from 'astro:env/client';
import {
  EMAIL_FROM,
  RAZORPAY_WEBHOOK_SECRET,
  RESEND_API_KEY,
  SENTRY_DSN,
  SUPABASE_SERVICE_ROLE_KEY,
} from 'astro:env/server';
import { createPaymentRepo } from '@/lib/checkout-supabase';
import { createCommissionPaymentRepo } from '@/lib/campaign-supabase';
import { handleCommissionPayment } from '@/lib/commission-payment';
import { artistNewOrder, customerReceipt } from '@/lib/order-emails';
import { loadOrderWithToken } from '@/lib/order-view';
import { handleWebhook } from '@/lib/payment-service';
import { createResendSender } from '@/lib/resend';

export const prerender = false;

/** POST /api/razorpay-webhook: the source of truth for "paid" (FR-CO-08, NFR-SC-03). */
export const POST: APIRoute = async ({ request, site }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !RAZORPAY_WEBHOOK_SECRET) {
    return new Response('not configured', { status: 503 });
  }
  // the signature covers the exact raw bytes, so read text, never parsed JSON
  const raw = await request.text();
  if (raw.length > 200_000) return new Response('too large', { status: 413 });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  try {
    const link = await handleCommissionPayment(
      raw,
      request.headers.get('x-razorpay-signature'),
      RAZORPAY_WEBHOOK_SECRET,
      createCommissionPaymentRepo(db),
    );
    if (link) return new Response(link.body, { status: link.status });
    const r = await handleWebhook(raw, request.headers.get('x-razorpay-signature'), {
      repo: createPaymentRepo(db, async (orderId) => {
        // best effort: the order is already paid, so a missing key or a send failure must not undo it
        if (!RESEND_API_KEY || !EMAIL_FROM)
          return console.warn('order emails skipped: RESEND_API_KEY or EMAIL_FROM not set');
        const found = await loadOrderWithToken(db, orderId);
        if (!found) return;
        const send = createResendSender(RESEND_API_KEY, EMAIL_FROM, PUBLIC_CONTACT_EMAIL);
        const ctx = {
          siteName: PUBLIC_SITE_NAME,
          siteUrl: (site ?? new URL('https://example.com')).toString(),
          artistEmail: PUBLIC_CONTACT_EMAIL,
          dispatchDays: 3,
        };
        await Promise.allSettled([
          send(customerReceipt(found.view, found.token, ctx)),
          send(artistNewOrder(found.view, ctx)),
        ]);
      }),
      webhookSecret: RAZORPAY_WEBHOOK_SECRET,
    });
    return new Response(r.body, { status: r.status });
  } catch (err) {
    await reportError(SENTRY_DSN, 'razorpay-webhook', err);
    // 500 makes Razorpay retry, which is what we want for a transient database error
    return new Response('error', { status: 500 });
  }
};
