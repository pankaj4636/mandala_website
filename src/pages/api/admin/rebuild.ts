import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { DEPLOY_HOOK_URL, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { requireAdmin } from '@/lib/admin-auth';
import { maybeRebuild } from '@/lib/rebuild';
import { createRebuildStore, fireDeployHook } from '@/lib/rebuild-supabase';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

/** POST /api/admin/rebuild: asks for a site rebuild after a save (FR-AD-03). Debounced to one build a minute. */
export const POST: APIRoute = async ({ request }) => {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Not configured.' }, 503);
  if (!(await requireAdmin(request, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY)))
    return json({ error: 'Not allowed.' }, 403);
  const hook = DEPLOY_HOOK_URL;
  if (!hook) return json({ outcome: 'unconfigured' });
  const db = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const outcome = await maybeRebuild(createRebuildStore(db), () => fireDeployHook(hook), true);
  return json({ outcome });
};
