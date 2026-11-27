/**
 * Security headers for every response (NFR-SC-01). One source of truth: the middleware applies them to server
 * responses and public/_headers repeats them for static files; a test keeps the two identical.
 * 'unsafe-inline' stays on scripts and styles because Astro inlines small scripts and styles; everything else is
 * pinned to the few hosts the site really talks to (Razorpay, Cloudflare Turnstile, Cloudinary, Supabase).
 */
export function buildCsp(): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://challenges.cloudflare.com https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://*.razorpay.com",
    "media-src 'self' https://res.cloudinary.com",
    "font-src 'self'",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.cloudinary.com https://api.razorpay.com https://lumberjack.razorpay.com https://cloudflareinsights.com",
    'frame-src https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': buildCsp(),
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

/** Adds the headers to a response without overwriting any the route set itself. */
export function withSecurityHeaders(res: Response): Response {
  // a redirect or an immutable response may have frozen headers, so copy when needed
  let headers = res.headers;
  const missing = Object.entries(SECURITY_HEADERS).filter(([k]) => !headers.has(k));
  if (missing.length === 0) return res;
  try {
    for (const [k, v] of missing) headers.set(k, v);
    return res;
  } catch {
    headers = new Headers(res.headers);
    for (const [k, v] of missing) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

/** The text of public/_headers (static files). */
export function headersFile(): string {
  return `/*\n${Object.entries(SECURITY_HEADERS)
    .map(([k, v]) => `  ${k}: ${v}`)
    .join('\n')}\n`;
}
