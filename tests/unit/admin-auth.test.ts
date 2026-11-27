import { describe, expect, it } from 'vitest';
import { bearerToken, isAdminUser, requireAdmin } from '@/lib/admin-auth';

const req = (h?: string) =>
  new Request('https://x.in/api/admin/x', { headers: h ? { authorization: h } : {} });

describe('isAdminUser', () => {
  it('needs app_metadata.role = admin (user_metadata cannot grant it)', () => {
    expect(isAdminUser({ id: '1', app_metadata: { role: 'admin' } })).toBe(true);
    expect(isAdminUser({ id: '1', app_metadata: { role: 'customer' } })).toBe(false);
    expect(isAdminUser({ id: '1', app_metadata: {} })).toBe(false);
    expect(isAdminUser({ id: '1' })).toBe(false);
    expect(isAdminUser(null)).toBe(false);
  });
});

describe('bearerToken', () => {
  it('extracts a bearer token only', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def');
    expect(bearerToken('bearer abc')).toBe('abc');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken('Bearer a b')).toBeNull();
  });
});

describe('requireAdmin', () => {
  const admin = async () => ({ id: 'a', app_metadata: { role: 'admin' } });
  it('returns the admin, and null for no token, a non-admin or an unknown token', async () => {
    expect(await requireAdmin(req('Bearer t'), 'u', 'k', admin)).toMatchObject({ id: 'a' });
    expect(await requireAdmin(req(), 'u', 'k', admin)).toBeNull();
    expect(
      await requireAdmin(req('Bearer t'), 'u', 'k', async () => ({
        id: 'c',
        app_metadata: { role: 'customer' },
      })),
    ).toBeNull();
    expect(await requireAdmin(req('Bearer t'), 'u', 'k', async () => null)).toBeNull();
  });
  it('fails closed when Supabase is not configured', async () => {
    expect(await requireAdmin(req('Bearer t'), undefined, undefined)).toBeNull();
  });
});
