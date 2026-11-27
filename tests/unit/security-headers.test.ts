import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS, buildCsp, headersFile, withSecurityHeaders } from '@/lib/security-headers';

describe('security headers', () => {
  it('public/_headers matches the middleware (regenerate with the headersFile helper)', () => {
    expect(readFileSync('public/_headers', 'utf8')).toBe(headersFile());
  });
  it('the CSP forbids plugins, framing and foreign form posts, and allows only the known hosts', () => {
    const csp = buildCsp();
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain('https://checkout.razorpay.com');
    expect(csp).toContain('https://challenges.cloudflare.com');
    expect(csp).not.toMatch(/script-src[^;]*\*(?!\.)/); // no wildcard script hosts
    expect(csp).not.toContain('unsafe-eval');
  });
  it('sends HSTS for two years and nosniff', () => {
    expect(SECURITY_HEADERS['Strict-Transport-Security']).toContain('max-age=63072000');
    expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');
  });
  it('adds missing headers but never overrides a route that set its own', () => {
    const r = withSecurityHeaders(new Response('x', { headers: { 'Referrer-Policy': 'no-referrer' } }));
    expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(r.headers.get('X-Frame-Options')).toBe('DENY');
  });
  it('copes with frozen headers such as a fetched response', () => {
    const frozen = Response.redirect('https://example.com/', 301);
    expect(withSecurityHeaders(frozen).headers.get('Content-Security-Policy')).toContain(
      "default-src 'self'",
    );
  });
});
