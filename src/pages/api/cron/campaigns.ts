import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import {
  PUBLIC_CLOUDINARY_CLOUD_NAME,
  PUBLIC_CONTACT_EMAIL,
  PUBLIC_SITE_NAME,
  PUBLIC_SUPABASE_URL,
  PUBLIC_WHATSAPP_NUMBER,
} from 'astro:env/client';
import {
  CRON_SECRET,
  EMAIL_FROM,
  EMAIL_TOKEN_SECRET,
  POSTAL_ADDRESS,
  RESEND_API_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
} from 'astro:env/server';
import { runDueCampaign } from '@/lib/campaign-service';
import { createCampaignRepo } from '@/lib/campaign-supabase';
import { isCronAuthorised } from '@/lib/cron-auth';
import { createResendSender } from '@/lib/resend';

export const prerender = false;

/** POST /api/cron/campaigns: sends the next batch of the next due campaign (FR-EM-01). Called every 5 minutes. */
export const POST: APIRoute = async ({ request, site }) => {
  if (!isCronAuthorised(request.headers.get('authorization'), CRON_SECRET))
    return new Response('unauthorised', { status: 401 });
  if (
    !PUBLIC_SUPABASE_URL ||
    !SUPABASE_SERVICE_ROLE_KEY ||
    !RESEND_API_KEY ||
    !EMAIL_FROM ||
    !EMAIL_TOKEN_SECRET
  )
    return new Response('not configured', { status: 503 });
  // marketing mail without a postal address would break the footer rule (FR-EM-07)
  if (!POSTAL_ADDRESS) return new Response('POSTAL_ADDRESS is not set', { status: 503 });
  const postalAddress = POSTAL_ADDRESS;
  const tokenSecret = EMAIL_TOKEN_SECRET;
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const send = createResendSender(RESEND_API_KEY, EMAIL_FROM, PUBLIC_CONTACT_EMAIL);
  try {
    const result = await runDueCampaign(
      createCampaignRepo(db, PUBLIC_CLOUDINARY_CLOUD_NAME ?? ''),
      send,
      (campaignId) => ({
        siteName: PUBLIC_SITE_NAME,
        siteUrl: (site ?? new URL('https://example.com')).toString().replace(/\/$/, ''),
        whatsapp: PUBLIC_WHATSAPP_NUMBER,
        postalAddress,
        tokenSecret,
        campaignId,
      }),
    );
    return Response.json(result);
  } catch (e) {
    console.error('campaign run failed', e instanceof Error ? e.message : e);
    return new Response('error', { status: 500 });
  }
};
