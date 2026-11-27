/**
 * Admin access (FR-AD-01, NFR-SC-01). An admin is a Supabase user whose app_metadata.role is 'admin'. Only the
 * project owner can set that (SQL, see supabase/make-admin.sql), so nobody can promote themselves. The browser
 * admin uses the person's own session, so row-level security still enforces access in the database;
 * the server routes here check the same claim before using the service-role key.
 */
import { createClient } from '@supabase/supabase-js';

export interface AuthUser {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
}

export const isAdminUser = (u: AuthUser | null | undefined): boolean => u?.app_metadata?.['role'] === 'admin';

export const bearerToken = (header: string | null): string | null => {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return m?.[1] ?? null;
};

/** Verifies the bearer token with Supabase Auth and requires the admin role. Returns the user or null. */
export async function requireAdmin(
  request: Request,
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
  getUser?: (token: string) => Promise<AuthUser | null>,
): Promise<AuthUser | null> {
  const token = bearerToken(request.headers.get('authorization'));
  if (!token) return null;
  let user: AuthUser | null;
  if (getUser) user = await getUser(token);
  else {
    if (!supabaseUrl || !anonKey) return null;
    const db = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
    const { data, error } = await db.auth.getUser(token);
    user = error ? null : (data.user as AuthUser | null);
  }
  return isAdminUser(user) ? user : null;
}
