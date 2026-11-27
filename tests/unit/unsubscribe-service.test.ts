import { describe, expect, it, vi } from 'vitest';
import { signToken } from '@/lib/signed-token';
import {
  checkToken,
  cleanSwitches,
  unsubscribeNow,
  updatePreferences,
  type SubscriberRepo,
} from '@/lib/unsubscribe-service';

const secret = 's'.repeat(40);
const exp = Math.floor(Date.now() / 1000) + 3600;
const tok = (purpose: 'unsubscribe' | 'preferences', e = exp) =>
  signToken({ sub: 'sub-1', purpose, exp: e }, secret);
const repo = (o: Partial<SubscriberRepo> = {}): SubscriberRepo => ({
  unsubscribe: vi.fn(async () => undefined),
  getPrefs: vi.fn(async () => ({ new_artworks: true, offers: true, newsletter: false })),
  turnOff: vi.fn(async () => undefined),
  ...o,
});

describe('checkToken', () => {
  it('accepts a valid token for its purpose only', async () => {
    expect(await checkToken(await tok('unsubscribe'), secret, 'unsubscribe')).toEqual({
      ok: true,
      subscriberId: 'sub-1',
    });
    expect(await checkToken(await tok('unsubscribe'), secret, 'preferences')).toMatchObject({ ok: false });
  });
  it('rejects missing, expired, tampered tokens and a missing secret', async () => {
    expect(await checkToken(null, secret, 'unsubscribe')).toMatchObject({ ok: false });
    expect(await checkToken(await tok('unsubscribe', 1), secret, 'unsubscribe')).toMatchObject({ ok: false });
    expect(await checkToken((await tok('unsubscribe')) + 'x', secret, 'unsubscribe')).toMatchObject({
      ok: false,
    });
    expect(await checkToken(await tok('unsubscribe'), undefined, 'unsubscribe')).toMatchObject({ ok: false });
  });
});

describe('unsubscribeNow', () => {
  it('unsubscribes on a valid token and not otherwise', async () => {
    const r = repo();
    expect(await unsubscribeNow(await tok('unsubscribe'), secret, r)).toMatchObject({ ok: true });
    expect(r.unsubscribe).toHaveBeenCalledWith('sub-1');
    const r2 = repo();
    expect(await unsubscribeNow('junk', secret, r2)).toMatchObject({ ok: false });
    expect(r2.unsubscribe).not.toHaveBeenCalled();
  });
});

describe('updatePreferences', () => {
  it('turns off only the switches that were on and are no longer ticked', async () => {
    const r = repo();
    await updatePreferences(await tok('preferences'), secret, ['new_artworks'], r);
    expect(r.turnOff).toHaveBeenCalledWith('sub-1', ['offers']);
  });
  it('does nothing when nothing changes, and cannot turn anything on', async () => {
    const r = repo();
    await updatePreferences(await tok('preferences'), secret, ['new_artworks', 'offers', 'newsletter'], r);
    expect(r.turnOff).not.toHaveBeenCalled();
  });
  it('ignores unknown names and refuses an unknown subscriber or a wrong-purpose token', async () => {
    expect(cleanSwitches(['offers', 'hack', 5])).toEqual(['offers']);
    expect(
      await updatePreferences(
        await tok('preferences'),
        secret,
        [],
        repo({ getPrefs: vi.fn(async () => null) }),
      ),
    ).toMatchObject({ ok: false });
    expect(await updatePreferences(await tok('unsubscribe'), secret, [], repo())).toMatchObject({
      ok: false,
    });
  });
});
