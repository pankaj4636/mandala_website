import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { rateGuard } from '@/lib/rate-guard';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_RAZORPAY_KEY_ID, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { RAZORPAY_KEY_SECRET, SENTRY_DSN, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { startCheckout, type CheckoutRequest } from '@/lib/checkout-service';
import { createCheckoutRepo, createRazorpayGateway } from '@/lib/checkout-supabase';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/checkout: validates, re-prices, holds stock, creates the Razorpay order (FR-CO-04..07). */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const limited = await rateGuard('checkout', clientAddress);
  if (limited) return limited;
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !PUBLIC_RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return json({ error: 'Online checkout is not switched on yet. Please order on WhatsApp.' }, 503);
  }
  const raw = await request.text();
  if (raw.length > 20_000) return json({ error: 'Request too large.' }, 413);
  let body: CheckoutRequest;
  try {
    body = JSON.parse(raw) as CheckoutRequest;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  try {
    const result = await startCheckout(body, {
      repo: createCheckoutRepo(db),
      gateway: createRazorpayGateway(PUBLIC_RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
      customerId: null, // guest checkout; signed-in customers arrive with accounts (Week 5)
      now: new Date(),
    });
    if (!result.ok) return json({ error: result.error, fieldErrors: result.fieldErrors }, result.status);
    // the pay page (next commit) opens Razorpay for this order; the token lets a guest return to it
    return json({ redirect: `/pay/${result.orderId}?t=${encodeURIComponent(result.accessToken)}` });
  } catch (err) {
    await reportError(SENTRY_DSN, 'checkout', err);
    return json(
      { error: 'Something went wrong on our side. You have not been charged. Please try again.' },
      500,
    );
  }
};
