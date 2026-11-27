import type { SupabaseClient } from '@supabase/supabase-js';
import type { RebuildState, RebuildStore } from './rebuild';

const KEY = 'rebuild_state';

/** Stores the debounce state in the settings table under a key the storefront never reads. */
export function createRebuildStore(db: SupabaseClient): RebuildStore {
  return {
    async read() {
      const { data } = await db.from('settings').select('value').eq('key', KEY).maybeSingle();
      const v = (data?.value ?? {}) as Partial<RebuildState>;
      return { lastAt: typeof v.lastAt === 'number' ? v.lastAt : null, pending: v.pending === true };
    },
    async write(s) {
      const { error } = await db.from('settings').upsert({ key: KEY, value: s }, { onConflict: 'key' });
      if (error) throw new Error(`rebuild state: ${error.message}`);
    },
  };
}

/** POSTs the Cloudflare deploy hook. Returns false on any failure so the caller can retry later. */
export async function fireDeployHook(url: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    return (await fetchFn(url, { method: 'POST' })).ok;
  } catch {
    return false;
  }
}
