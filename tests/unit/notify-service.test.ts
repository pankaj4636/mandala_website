import { describe, expect, it, vi } from 'vitest';
import { requestNotify, type NotifyRepo } from '@/lib/notify-service';

const A = '11111111-1111-4111-8111-111111111111';
const V = '22222222-2222-4222-8222-222222222222';
const repo = (o: Partial<NotifyRepo> = {}): NotifyRepo => ({
  findVariant: vi.fn(async () => ({ artworkId: A, unavailable: true })),
  findArtwork: vi.fn(async () => ({ unavailable: true })),
  addAlert: vi.fn(async () => true),
  ...o,
});

describe('requestNotify', () => {
  it('records a back-in-stock request for a sold-out print', async () => {
    const r = repo();
    expect(
      await requestNotify({ email: ' Asha@X.in ', kind: 'back_in_stock', variantId: V }, r),
    ).toMatchObject({ ok: true });
    expect(r.addAlert).toHaveBeenCalledWith({
      email: 'asha@x.in',
      kind: 'back_in_stock',
      artworkId: A,
      variantId: V,
    });
  });
  it('records a similar-pieces request for a sold original', async () => {
    const r = repo();
    expect(await requestNotify({ email: 'a@b.in', kind: 'similar', artworkId: A }, r)).toMatchObject({
      ok: true,
    });
    expect(r.addAlert).toHaveBeenCalledWith({
      email: 'a@b.in',
      kind: 'similar',
      artworkId: A,
      variantId: null,
    });
  });
  it('says so when the same request already exists', async () => {
    const r = repo({ addAlert: vi.fn(async () => false) });
    const res = await requestNotify({ email: 'a@b.in', kind: 'back_in_stock', variantId: V }, r);
    expect(res).toMatchObject({ ok: true, message: expect.stringContaining('already') });
  });
  it('refuses when the piece is actually available', async () => {
    expect(
      await requestNotify(
        { email: 'a@b.in', kind: 'back_in_stock', variantId: V },
        repo({ findVariant: vi.fn(async () => ({ artworkId: A, unavailable: false })) }),
      ),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await requestNotify(
        { email: 'a@b.in', kind: 'similar', artworkId: A },
        repo({ findArtwork: vi.fn(async () => ({ unavailable: false })) }),
      ),
    ).toMatchObject({ ok: false, status: 409 });
  });
  it('validates input without touching the database', async () => {
    const r = repo();
    for (const bad of [
      { email: 'nope', kind: 'similar', artworkId: A },
      { email: 'a@b.in', kind: 'weird', artworkId: A },
      { email: 'a@b.in', kind: 'similar', artworkId: 'not-a-uuid' },
      { email: 'a@b.in', kind: 'back_in_stock', variantId: A + 'x' },
    ]) {
      expect(await requestNotify(bad, r)).toMatchObject({ ok: false, status: 400 });
    }
    expect(r.addAlert).not.toHaveBeenCalled();
  });
  it('unknown targets are a 400, and a filled honeypot stores nothing', async () => {
    expect(
      await requestNotify(
        { email: 'a@b.in', kind: 'similar', artworkId: A },
        repo({ findArtwork: vi.fn(async () => null) }),
      ),
    ).toMatchObject({ ok: false, status: 400 });
    const r = repo();
    expect(
      await requestNotify({ email: 'a@b.in', kind: 'similar', artworkId: A, website: 'http://spam' }, r),
    ).toMatchObject({ ok: true });
    expect(r.addAlert).not.toHaveBeenCalled();
  });
});
