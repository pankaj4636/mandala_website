import { describe, expect, it } from 'vitest';
import { normaliseWhatsAppNumber, waLink, waMessage } from '@/lib/whatsapp';

describe('normaliseWhatsAppNumber', () => {
  it('strips formatting and adds +91 to 10-digit Indian numbers', () => {
    expect(normaliseWhatsAppNumber('+91 98765 43210')).toBe('919876543210');
    expect(normaliseWhatsAppNumber('98765-43210')).toBe('919876543210');
    expect(normaliseWhatsAppNumber('447911123456')).toBe('447911123456');
  });
  it('rejects nonsense', () => {
    expect(() => normaliseWhatsAppNumber('12')).toThrow();
    expect(() => normaliseWhatsAppNumber('0000000000000000')).toThrow();
  });
});

describe('waLink', () => {
  it('encodes the message', () => {
    expect(waLink('9876543210', 'Hi & hello\nthere')).toBe(
      'https://wa.me/919876543210?text=Hi%20%26%20hello%0Athere',
    );
    expect(waLink('919876543210')).toBe('https://wa.me/919876543210');
  });
});

describe('waMessage', () => {
  it('prefills artwork title, slug and URL (FR-CL-10)', () => {
    const m = waMessage({
      page: 'artwork',
      title: 'Lotus of Stillness',
      slug: 'lotus-of-stillness',
      url: 'https://x.in/collection/lotus-of-stillness',
      variantLabel: 'A3 print',
    });
    expect(m).toContain('"Lotus of Stillness" (A3 print)');
    expect(m).toContain('Ref: lotus-of-stillness');
    expect(m).toContain('https://x.in/collection/lotus-of-stillness');
  });

  it('includes the request ID after a commission (FR-CM-04)', () => {
    const m = waMessage({ page: 'commission-request', ref: 'CM-0007', name: 'Asha', size: '45 cm' });
    expect(m).toContain('CM-0007');
    expect(m).toContain('Size: 45 cm');
    expect(m).not.toContain('Occasion');
  });

  it('covers every other page', () => {
    expect(waMessage({ page: 'order', number: 'MA-2026-0001' })).toContain('MA-2026-0001');
    expect(waMessage({ page: 'see-it-live', title: 'Sun', url: 'u' })).toContain('video call');
    expect(waMessage({ page: 'commission' })).toContain('custom mandala');
    expect(waMessage({ page: 'commission', ref: 'CM-1', summary: 's' })).toContain('CM-1.\ns');
    expect(waMessage({ page: 'general', path: '/about' })).toContain('/about');
    expect(waMessage({ page: 'general', path: '/' })).toContain('found your mandala art');
  });
});
