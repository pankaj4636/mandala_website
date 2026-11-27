import { describe, expect, it, vi } from 'vitest';
import { buildEnvelope, parseDsn, reportError, scrub } from '@/lib/error-report';

const DSN = 'https://abc123@o1.ingest.sentry.io/4507';

describe('error reporting', () => {
  it('parses a DSN and rejects junk', () => {
    expect(parseDsn(DSN)).toEqual({
      key: 'abc123',
      host: 'o1.ingest.sentry.io',
      projectId: '4507',
      protocol: 'https:',
    });
    expect(parseDsn('nope')).toBeNull();
    expect(parseDsn(undefined)).toBeNull();
    expect(parseDsn('https://o1.ingest.sentry.io/4507')).toBeNull();
  });
  it('removes emails, bearer tokens and JWTs from messages', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9abcdefghij.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdEFGHijkl';
    const out = scrub(`failed for asha@example.com with Bearer abc.def and ${jwt}`);
    expect(out).not.toContain('asha@example.com');
    expect(out).not.toContain('abc.def');
    expect(out).not.toContain('eyJhbGci');
  });
  it('builds a three-line envelope to the right URL with only a route tag', () => {
    const d = parseDsn(DSN);
    if (!d) throw new Error('dsn');
    const { url, body } = buildEnvelope(
      d,
      new Error('boom'),
      { route: 'checkout' },
      new Date('2026-11-28T00:00:00Z'),
      'e'.repeat(32),
    );
    expect(url).toBe('https://o1.ingest.sentry.io/api/4507/envelope/?sentry_key=abc123&sentry_version=7');
    const lines = body.split('\n');
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[2] ?? '{}')).toMatchObject({ level: 'error', tags: { route: 'checkout' } });
  });
  it('posts when configured, only logs when not, and never throws', async () => {
    const f = vi.fn(async () => new Response('ok'));
    await reportError(DSN, 'cron/cleanup', new Error('x'), f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    const g = vi.fn();
    await reportError(undefined, 'r', new Error('x'), g as unknown as typeof fetch);
    expect(g).not.toHaveBeenCalled();
    await expect(
      reportError(DSN, 'r', 'str', (async () => Promise.reject(new Error('net'))) as typeof fetch),
    ).resolves.toBeUndefined();
  });
});
