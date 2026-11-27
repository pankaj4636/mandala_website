import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import {
  PUBLIC_CLOUDINARY_CLOUD_NAME,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_SITE_NAME,
  PUBLIC_SUPABASE_ANON_KEY,
  PUBLIC_SUPABASE_URL,
  PUBLIC_WHATSAPP_NUMBER,
} from 'astro:env/client';
import {
  EMAIL_FROM,
  EMAIL_TOKEN_SECRET,
  POSTAL_ADDRESS,
  RESEND_API_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
} from 'astro:env/server';
import { requireAdmin } from '@/lib/admin-auth';
import { buildTestEmail, type Campaign } from '@/lib/campaign-service';
import { createCampaignRepo } from '@/lib/campaign-supabase';
import { createResendSender } from '@/lib/resend';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/admin/campaign-test {campaignId}: sends the campaign, marked [TEST], to the signed-in admin only. */
export const POST: APIRoute = async ({ request, site }) => {
  if (
    !PUBLIC_SUPABASE_URL ||
    !SUPABASE_SERVICE_ROLE_KEY ||
    !RESEND_API_KEY ||
    !EMAIL_FROM ||
    !EMAIL_TOKEN_SECRET ||
    !POSTAL_ADDRESS
  )
    return json({ error: 'Email is not configured yet.' }, 503);
  const admin = await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY);
  if (!admin?.email) return json({ error: 'Not allowed.' }, 403);
  const { campaignId } = (await request.json().catch(() => ({}))) as { campaignId?: unknown };
  if (typeof campaignId !== 'string') return json({ error: 'Bad request.' }, 400);
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const { data } = await db
    .from('email_campaigns')
    .select('id,kind,subject,artwork_ids,offer_id')
    .eq('id', campaignId)
    .maybeSingle();
  if (!data) return json({ error: 'Campaign not found.' }, 404);
  const built = await buildTestEmail(
    createCampaignRepo(db, PUBLIC_CLOUDINARY_CLOUD_NAME ?? ''),
    data as Campaign,
    admin.email, // always the admin's own address, never taken from the request
    {
      siteName: PUBLIC_SITE_NAME,
      siteUrl: (site ?? new URL('https://example.com')).toString().replace(/\/$/, ''),
      whatsapp: PUBLIC_WHATSAPP_NUMBER,
      postalAddress: POSTAL_ADDRESS,
      tokenSecret: EMAIL_TOKEN_SECRET,
      campaignId: data.id as string,
    },
  );
  if (!built.ok) return json({ error: built.reason }, 409);
  try {
    await createResendSender(RESEND_API_KEY, EMAIL_FROM, PUBLIC_CONTACT_EMAIL)(built.email);
    return json({ sentTo: admin.email });
  } catch (err) {
    console.error('test send failed', err instanceof Error ? err.message : err);
    return json({ error: 'Could not send the test.' }, 502);
  }
};
