import type { APIRoute } from 'astro';
import { reportError } from '@/lib/error-report';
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
  SENTRY_DSN,
  SUPABASE_SERVICE_ROLE_KEY,
} from 'astro:env/server';
import { runDueCampaign } from '@/lib/campaign-service';
import { sendAbandonedCarts } from '@/lib/abandoned-cart-service';
import {
  createAbandonedRepo,
  createCampaignRepo,
  createStockAlertRepo,
  createWelcomeRepo,
} from '@/lib/campaign-supabase';
import { isCronAuthorised } from '@/lib/cron-auth';
import { createResendSender } from '@/lib/resend';
import { sendStockAlerts } from '@/lib/stock-alert-service';
import { sendWelcomes } from '@/lib/welcome-service';

export const prerender = false;

const ARTIST_STORY =
  'Every mandala here is drawn by hand, one pen stroke at a time, and can take many days. Thank you for being part of the story.';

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
    const siteUrl = (site ?? new URL('https://example.com')).toString().replace(/\/$/, '');
    const welcomes = await sendWelcomes(createWelcomeRepo(db), send, {
      siteName: PUBLIC_SITE_NAME,
      siteUrl,
      whatsapp: PUBLIC_WHATSAPP_NUMBER,
      postalAddress,
      tokenSecret,
      campaignId: 'welcome',
      artistStory: ARTIST_STORY,
    });
    const alerts = await sendStockAlerts(createStockAlertRepo(db, PUBLIC_CLOUDINARY_CLOUD_NAME ?? ''), send, {
      siteName: PUBLIC_SITE_NAME,
      siteUrl,
      whatsapp: PUBLIC_WHATSAPP_NUMBER,
      postalAddress,
      campaignId: 'notify-me',
    });
    const carts = await sendAbandonedCarts(
      createAbandonedRepo(db, PUBLIC_CLOUDINARY_CLOUD_NAME ?? ''),
      send,
      {
        siteName: PUBLIC_SITE_NAME,
        siteUrl,
        whatsapp: PUBLIC_WHATSAPP_NUMBER,
        postalAddress,
        tokenSecret,
        campaignId: 'abandoned-cart',
      },
    );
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
    return Response.json({ ...result, welcomes, alerts, carts });
  } catch (e) {
    await reportError(SENTRY_DSN, 'cron/campaigns', e);
    return new Response('error', { status: 500 });
  }
};
