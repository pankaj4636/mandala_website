import { describe, expect, it } from 'vitest';
import { POLICY_SLUGS, buildPolicies } from '@/content/policies';
import { fixtureSettings } from '@/data/fixtures';

const b = { name: 'Mandala Art', legalName: 'Mandala Art Studio', address: '1 Road, Pune' };
const text = (slug: string, s = fixtureSettings) =>
  JSON.stringify(buildPolicies(s, b).find((p) => p.slug === slug));

describe('buildPolicies', () => {
  it('has every page Razorpay needs, each with sections (FR-TR-05)', () => {
    const ps = buildPolicies(fixtureSettings, b);
    expect(ps.map((p) => p.slug)).toEqual([...POLICY_SLUGS]);
    for (const p of ps) {
      expect(p.sections.length).toBeGreaterThanOrEqual(5);
      expect(p.description.length).toBeGreaterThan(20);
    }
  });
  it('quotes the same shipping numbers the checkout uses', () => {
    const t = text('shipping');
    expect(t).toContain('within 3 working days');
    expect(t).toContain('₹150');
    expect(t).toContain('₹5,000');
  });
  it('drops the free-shipping sentence when there is no threshold', () => {
    const s = { ...fixtureSettings, shipping: { ...fixtureSettings.shipping, free_threshold_paise: null } };
    expect(text('shipping', s)).not.toContain('Shipping is free on orders');
  });
  it('privacy covers collection, sharing, retention and deletion (NFR-PR-01)', () => {
    const t = text('privacy');
    for (const w of [
      'What we collect',
      'Who we share it with',
      'How long we keep it',
      'delete your account',
      'Razorpay',
    ])
      expect(t).toContain(w);
  });
  it('shows the business address and contact in terms and privacy', () => {
    expect(text('terms')).toContain('1 Road, Pune');
    expect(text('privacy')).toContain(fixtureSettings.contact.email);
  });
});
