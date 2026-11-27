import type { SupabaseClient } from '@supabase/supabase-js';

export interface TabProps {
  db: SupabaseClient;
  cloudName: string;
}
