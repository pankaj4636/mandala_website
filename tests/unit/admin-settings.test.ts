import { describe, expect, it } from 'vitest';
import { formFromSettings, planSettings } from '@/lib/admin-settings';
import { fixtureSettings } from '@/data/fixtures';

const base = formFromSettings(fixtureSettings);
const errs = (f: typeof base) => {
  const p = planSettings(f);
  return p.ok ? [] : p.errors;
};

describe('settings form', () => {
  it('round-trips the current settings without errors', () => {
    const p = planSettings(base);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.values['shipping']).toEqual(fixtureSettings.shipping);
    expect((p.values['contact'] as { reply_hours: number }).reply_hours).toBe(
      fixtureSettings.contact.reply_hours,
    );
  });
  it('normalises the WhatsApp number and stores rates as paise', () => {
    const p = planSettings({ ...base, whatsapp: '+91 98765 43210', rateS: '120.50', freeThreshold: '' });
    expect(p.ok && (p.values['contact'] as { whatsapp: string }).whatsapp).toBe('919876543210');
    expect(
      p.ok &&
        (p.values['shipping'] as { rates_paise: { S: number }; free_threshold_paise: null }).rates_paise.S,
    ).toBe(12050);
    expect(p.ok && (p.values['shipping'] as { free_threshold_paise: null }).free_threshold_paise).toBeNull();
  });
  it('rejects bad numbers, emails and ranges', () => {
    expect(errs({ ...base, whatsapp: 'abc' }).join()).toContain('WhatsApp');
    expect(errs({ ...base, email: 'no' }).join()).toContain('email');
    expect(errs({ ...base, replyHours: '0' }).join()).toContain('Reply');
    expect(errs({ ...base, rateM: '' }).join()).toContain('medium');
    expect(errs({ ...base, freeThreshold: 'lots' }).join()).toContain('Free-shipping');
    expect(errs({ ...base, dispatchDays: '99' }).join()).toContain('Dispatch');
    expect(errs({ ...base, captions: '' }).join()).toContain('captions');
    expect(errs({ ...base, featuredSlugs: 'Not A Slug' }).join()).toContain('web addresses');
  });
  it('checks the announcement', () => {
    expect(errs({ ...base, annEnabled: true, annText: '' }).join()).toContain('announcement text');
    expect(errs({ ...base, annLink: 'javascript:alert(1)' }).join()).toContain('link');
    expect(errs({ ...base, annStarts: '2026-12-10', annEnds: '2026-12-01' }).join()).toContain('end after');
    const p = planSettings({
      ...base,
      annEnabled: true,
      annText: 'Festive sale',
      annLink: '/offers',
      annStarts: '2026-12-01',
      annEnds: '2026-12-05',
    });
    expect(p.ok && p.values['announcement']).toMatchObject({
      enabled: true,
      link: '/offers',
      starts_at: '2026-12-01T00:00:00+05:30',
      ends_at: '2026-12-05T23:59:59+05:30',
    });
  });
});
