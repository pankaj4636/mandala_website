import { describe, expect, it, vi } from 'vitest';
import { welcomeEmail } from '@/lib/marketing-emails';
import { sendWelcomes, type WelcomeRepo } from '@/lib/welcome-service';

const ctx = {
  siteName: 'Mandala',
  siteUrl: 'https://x.in',
  whatsapp: '919999999999',
  postalAddress: '1 Road, Pune',
  tokenSecret: 's'.repeat(40),
  campaignId: 'welcome',
  artistStory: 'I draw <b>mandalas</b> by hand.',
};
const person = {
  subscriberId: 's1',
  email: 'a@x.in',
  code: 'WELCOME-AB12CD',
  endsAt: '2026-12-28T10:00:00Z',
};

describe('welcomeEmail', () => {
  it('shows the code, the expiry, the story (escaped) and unsubscribe links', async () => {
    const e = await welcomeEmail({ code: person.code, percent: 5, endsAt: person.endsAt }, person, ctx);
    expect(e.subject).toContain('5% off');
    expect(e.html).toContain('WELCOME-AB12CD');
    expect(e.html).toContain('28 December 2026');
    expect(e.html).toContain('&lt;b&gt;mandalas&lt;/b&gt;');
    expect(e.html).not.toContain('<b>mandalas</b>');
    expect(e.text).toContain('WELCOME-AB12CD');
    expect(e.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(e.html).toContain('1 Road, Pune');
  });
});

describe('sendWelcomes', () => {
  const repo = (people = [person]): WelcomeRepo => ({
    claim: vi.fn(async () => people),
    unclaim: vi.fn(async () => undefined),
  });
  it('sends one email per person', async () => {
    const send = vi.fn(async () => undefined);
    expect(await sendWelcomes(repo(), send, ctx)).toEqual({ sent: 1, failed: 0 });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('puts a person back in the queue when their email fails', async () => {
    const r = repo();
    const res = await sendWelcomes(r, vi.fn().mockRejectedValue(new Error('x')), ctx);
    expect(res).toEqual({ sent: 0, failed: 1 });
    expect(r.unclaim).toHaveBeenCalledWith('s1', 'WELCOME-AB12CD');
  });
  it('does nothing when nobody is waiting', async () => {
    const send = vi.fn();
    expect(await sendWelcomes(repo([]), send, ctx)).toEqual({ sent: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });
});
