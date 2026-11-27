import { describe, expect, it, vi } from 'vitest';
import { RATE_RULES, allowRequest, hashKey, tooManyRequests } from '@/lib/rate-limit';

const db = (data: unknown, error: { message: string } | null = null) => ({
  rpc: vi.fn(async () => ({ data, error })),
});

describe('rate limit', () => {
  it('matches the SRS limits', () => {
    expect(RATE_RULES.contact.limit).toBe(5);
    expect(RATE_RULES.commission.limit).toBe(5);
    expect(RATE_RULES.checkout.limit).toBe(10);
    expect(RATE_RULES.coupon.limit).toBe(10);
  });
  it('hashes the address and separates rules', async () => {
    const a = await hashKey('contact', '1.2.3.4');
    expect(a).not.toContain('1.2.3.4');
    expect(a).not.toBe(await hashKey('checkout', '1.2.3.4'));
    expect(a).toBe(await hashKey('contact', '1.2.3.4'));
  });
  it('allows or blocks by the database answer and sends the rule to it', async () => {
    const d = db(false);
    expect(await allowRequest(d, 'contact', '1.2.3.4')).toBe(false);
    expect(d.rpc).toHaveBeenCalledWith(
      'rate_limit_hit',
      expect.objectContaining({ p_limit: 5, p_window_seconds: 3600 }),
    );
    expect(await allowRequest(db(true), 'contact', '1.2.3.4')).toBe(true);
  });
  it('lets requests through when there is no address or the database fails', async () => {
    expect(await allowRequest(db(false), 'contact', null)).toBe(true);
    expect(await allowRequest(db(null, { message: 'down' }), 'contact', '1.2.3.4')).toBe(true);
    const boom = { rpc: vi.fn(async () => Promise.reject(new Error('net'))) };
    expect(await allowRequest(boom, 'contact', '1.2.3.4')).toBe(true);
  });
  it('429 carries Retry-After', () => {
    const r = tooManyRequests('checkout');
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('3600');
  });
});
