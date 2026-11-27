/**
 * Server error reporting to Sentry (SRS §6.1) without the SDK, which is too big for a Worker. Sends one event per
 * failure over HTTPS. Only the message, a short stack and a route tag are sent: never request bodies, headers,
 * emails or addresses (NFR-PR). If SENTRY_DSN is not set this just logs, so nothing breaks before launch.
 */
export interface ParsedDsn {
  key: string;
  host: string;
  projectId: string;
  protocol: string;
}

export function parseDsn(dsn: string | undefined): ParsedDsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, '').split('/').pop() ?? '';
    if (!u.username || !projectId) return null;
    return { key: u.username, host: u.host, projectId, protocol: u.protocol };
  } catch {
    return null;
  }
}

const SECRETISH =
  /(sk_[a-z]+_[A-Za-z0-9]+|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|Bearer\s+\S+|[\w.+-]+@[\w-]+\.[\w.-]+)/g;
/** strips tokens, JWTs and email addresses that can end up in an error message */
export const scrub = (s: string): string => s.replace(SECRETISH, '[removed]').slice(0, 1000);

export function buildEnvelope(
  dsn: ParsedDsn,
  err: unknown,
  tags: Record<string, string>,
  now = new Date(),
  eventId = crypto.randomUUID().replace(/-/g, ''),
): { url: string; body: string } {
  const message = scrub(err instanceof Error ? err.message : String(err));
  const stack = err instanceof Error && err.stack ? scrub(err.stack).slice(0, 1000) : undefined;
  const event = {
    event_id: eventId,
    timestamp: now.toISOString(),
    level: 'error',
    platform: 'javascript',
    environment: tags['environment'] ?? 'production',
    tags,
    exception: { values: [{ type: err instanceof Error ? err.name : 'Error', value: message }] },
    ...(stack ? { extra: { stack } } : {}),
  };
  const body = [
    JSON.stringify({ event_id: eventId, sent_at: now.toISOString() }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');
  return {
    url: `${dsn.protocol}//${dsn.host}/api/${dsn.projectId}/envelope/?sentry_key=${dsn.key}&sentry_version=7`,
    body,
  };
}

/** Never throws: reporting an error must not cause one. */
export async function reportError(
  dsnString: string | undefined,
  route: string,
  err: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const message = scrub(err instanceof Error ? err.message : String(err));
  console.error(`[${route}]`, message);
  const dsn = parseDsn(dsnString);
  if (!dsn) return;
  try {
    const { url, body } = buildEnvelope(dsn, err, { route });
    await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      body,
    });
  } catch {
    /* nothing more to do */
  }
}
