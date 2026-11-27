import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
import { rateGuard } from '@/lib/rate-guard';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SENTRY_DSN, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { quoteCheckout, type QuoteRequest } from '@/lib/checkout-service';
import { createCheckoutRepo } from '@/lib/checkout-supabase';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/quote: server-side price preview with an optional discount code. Creates and holds nothing. */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY)
    return json({ error: 'Offers are not switched on yet.' }, 503);
  const raw = await request.text();
  if (raw.length > 20_000) return json({ error: 'Request too large.' }, 413);
  let body: QuoteRequest;
  try {
    body = JSON.parse(raw) as QuoteRequest;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  // only typed codes are limited: plain cart pricing happens on every change (NFR-SC-13)
  if (typeof body.code === 'string' && body.code.trim()) {
    const limited = await rateGuard('coupon', clientAddress);
    if (limited) return limited;
  }
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  try {
    const q = await quoteCheckout(body, { repo: createCheckoutRepo(db), customerId: null, now: new Date() });
    return q.ok ? json(q) : json({ error: q.error }, q.status);
  } catch (err) {
    await reportError(SENTRY_DSN, 'quote', err);
    return json({ error: 'Could not price your cart. Please try again.' }, 500);
  }
};
