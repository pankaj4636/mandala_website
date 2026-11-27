import { describe, expect, it, vi } from 'vitest';
import { maybeRebuild, type RebuildState, type RebuildStore } from '@/lib/rebuild';

const store = (s: RebuildState) => {
  const st = { ...s };
  const t: RebuildStore = {
    read: async () => ({ ...st }),
    write: vi.fn(async (n) => void Object.assign(st, n)),
  };
  return { t, st };
};

describe('maybeRebuild', () => {
  it('fires on a save when quiet, and records the time', async () => {
    const { t, st } = store({ lastAt: null, pending: false });
    const fire = vi.fn(async () => true);
    expect(await maybeRebuild(t, fire, true, 1000)).toBe('started');
    expect(st).toEqual({ lastAt: 1000, pending: false });
  });
  it('defers a save inside the 60-second window and keeps it pending', async () => {
    const { t, st } = store({ lastAt: 1000, pending: false });
    const fire = vi.fn(async () => true);
    expect(await maybeRebuild(t, fire, true, 1030)).toBe('deferred');
    expect(fire).not.toHaveBeenCalled();
    expect(st.pending).toBe(true);
  });
  it('the scheduled run fires a pending rebuild once the window has passed', async () => {
    const { t, st } = store({ lastAt: 1000, pending: true });
    const fire = vi.fn(async () => true);
    expect(await maybeRebuild(t, fire, false, 1061)).toBe('started');
    expect(st).toEqual({ lastAt: 1061, pending: false });
  });
  it('does nothing when nothing is pending', async () => {
    const { t } = store({ lastAt: 1, pending: false });
    const fire = vi.fn(async () => true);
    expect(await maybeRebuild(t, fire, false, 9999)).toBe('idle');
    expect(fire).not.toHaveBeenCalled();
  });
  it('keeps the request pending when the hook fails', async () => {
    const { t, st } = store({ lastAt: null, pending: false });
    expect(await maybeRebuild(t, async () => false, true, 500)).toBe('failed');
    expect(st.pending).toBe(true);
  });
});
