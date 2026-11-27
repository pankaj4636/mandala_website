import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { allowRequest, tooManyRequests, type RateRule } from './rate-limit';

/** Returns a 429 response when this address is over the limit for the rule, otherwise null. */
export async function rateGuard(rule: RateRule, ip: string | null | undefined): Promise<Response | null> {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  return (await allowRequest(db, rule, ip)) ? null : tooManyRequests(rule);
}
