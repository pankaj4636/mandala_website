import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { RAZORPAY_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { createPaymentRepo } from '@/lib/checkout-supabase';
import { handleWebhook } from '@/lib/payment-service';

export const prerender = false;

/** POST /api/razorpay-webhook: the source of truth for "paid" (FR-CO-08, NFR-SC-03). */
export const POST: APIRoute = async ({ request }) => {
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
    const r = await handleWebhook(raw, request.headers.get('x-razorpay-signature'), {
      repo: createPaymentRepo(db),
      webhookSecret: RAZORPAY_WEBHOOK_SECRET,
    });
    return new Response(r.body, { status: r.status });
  } catch (err) {
    console.error('webhook failed', err instanceof Error ? err.message : err);
    // 500 makes Razorpay retry, which is what we want for a transient database error
    return new Response('error', { status: 500 });
  }
};
