/**
 * Per-IP rate limits (NFR-SC-06, NFR-SC-13). Counting happens in Postgres (rate_limit_hit), so every Worker
 * instance shares one count. The IP is hashed before it is stored. If the database cannot be reached the request
 * is allowed: a limiter outage must not take checkout down, and Turnstile still guards the forms.
 */
export const RATE_RULES = {
  contact: { limit: 5, windowSeconds: 3600 },
  commission: { limit: 5, windowSeconds: 3600 },
  checkout: { limit: 10, windowSeconds: 3600 },
  coupon: { limit: 10, windowSeconds: 3600 },
  notify: { limit: 10, windowSeconds: 3600 },
  upload: { limit: 20, windowSeconds: 3600 },
} as const;

export type RateRule = keyof typeof RATE_RULES;

export interface RateDb {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export async function hashKey(rule: string, ip: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${rule}|${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return `${rule}:${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** true when the request may go ahead */
export async function allowRequest(
  db: RateDb,
  rule: RateRule,
  ip: string | null | undefined,
): Promise<boolean> {
  if (!ip) return true; // local development has no address
  const r = RATE_RULES[rule];
  try {
    const { data, error } = await db.rpc('rate_limit_hit', {
      p_key: await hashKey(rule, ip),
      p_limit: r.limit,
      p_window_seconds: r.windowSeconds,
    });
    if (error) {
      console.error('rate limit check failed', error.message);
      return true;
    }
    return data !== false;
  } catch (e) {
    console.error('rate limit check failed', e instanceof Error ? e.message : e);
    return true;
  }
}

export const tooManyRequests = (rule: RateRule): Response =>
  new Response(JSON.stringify({ error: 'Too many requests. Please try again in a while.' }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json',
      'Retry-After': String(RATE_RULES[rule].windowSeconds),
      'Cache-Control': 'no-store',
    },
  });
