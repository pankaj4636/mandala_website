import { describe, expect, it } from 'vitest';
import { isCronAuthorised } from '@/lib/cron-auth';

const secret = 'a-long-enough-secret-value';
describe('isCronAuthorised', () => {
  it('accepts the exact bearer token', () => expect(isCronAuthorised(`Bearer ${secret}`, secret)).toBe(true));
  it('rejects wrong, missing or malformed headers', () => {
    expect(isCronAuthorised('Bearer nope', secret)).toBe(false);
    expect(isCronAuthorised(secret, secret)).toBe(false);
    expect(isCronAuthorised(null, secret)).toBe(false);
    expect(isCronAuthorised('Bearer ', secret)).toBe(false);
  });
  it('denies everything when the secret is unset or too short', () => {
    expect(isCronAuthorised('Bearer x', undefined)).toBe(false);
    expect(isCronAuthorised('Bearer short', 'short')).toBe(false);
  });
});
