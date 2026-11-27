/**
 * One-click unsubscribe and the preference centre (FR-EM-07, NFR-PR-06). Links carry a signed token, so
 * no login is needed. A GET never changes anything (mail scanners prefetch links); only POST does.
 * The preference centre can only switch things OFF; switching on needs a signed-in account so consent is recorded.
 */
import { verifyToken } from './signed-token';

export interface Prefs {
  new_artworks: boolean;
  offers: boolean;
  newsletter: boolean;
}

export interface SubscriberRepo {
  unsubscribe(subscriberId: string): Promise<void>;
  getPrefs(subscriberId: string): Promise<Prefs | null>;
  /** turns the named switches off, leaving the others */
  turnOff(subscriberId: string, switches: (keyof Prefs)[]): Promise<void>;
}

export type TokenCheck = { ok: true; subscriberId: string } | { ok: false; message: string };

const BAD =
  'This link is not valid or has expired. Use the link in your most recent email, or sign in to change your email choices.';

export async function checkToken(
  token: string | null,
  secret: string | undefined,
  purpose: 'unsubscribe' | 'preferences',
): Promise<TokenCheck> {
  if (!token || !secret) return { ok: false, message: BAD };
  const v = await verifyToken(token, secret, purpose);
  return v.ok ? { ok: true, subscriberId: v.payload.sub } : { ok: false, message: BAD };
}

export async function unsubscribeNow(
  token: string | null,
  secret: string | undefined,
  repo: SubscriberRepo,
): Promise<{ ok: boolean; message: string }> {
  const c = await checkToken(token, secret, 'unsubscribe');
  if (!c.ok) return c;
  await repo.unsubscribe(c.subscriberId);
  return {
    ok: true,
    message:
      'You have been unsubscribed. You will not receive marketing emails from us. Order emails still arrive as normal.',
  };
}

const SWITCHES = ['new_artworks', 'offers', 'newsletter'] as const;

/** Keeps only known switch names, so a form cannot turn anything else off. */
export const cleanSwitches = (raw: readonly unknown[]): (keyof Prefs)[] =>
  SWITCHES.filter((s) => raw.includes(s));

export async function updatePreferences(
  token: string | null,
  secret: string | undefined,
  keep: readonly unknown[],
  repo: SubscriberRepo,
): Promise<{ ok: boolean; message: string }> {
  const c = await checkToken(token, secret, 'preferences');
  if (!c.ok) return c;
  const current = await repo.getPrefs(c.subscriberId);
  if (!current) return { ok: false, message: BAD };
  const keepSet = new Set(cleanSwitches(keep));
  const off = SWITCHES.filter((s) => current[s] && !keepSet.has(s));
  if (off.length > 0) await repo.turnOff(c.subscriberId, off);
  return { ok: true, message: 'Your email choices are saved.' };
}
