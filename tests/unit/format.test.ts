import { describe, expect, it } from 'vitest';
import { cmToIn, dimensionsLabel, excerpt, hoursLabel } from '@/lib/format';

describe('dimensionsLabel', () => {
  it('shows cm and inches', () => {
    expect(dimensionsLabel(45, 45)).toBe('45 × 45 cm (17.7 × 17.7 in)');
    expect(dimensionsLabel(30.5, 40)).toBe('30.5 × 40 cm (12 × 15.7 in)');
    expect(cmToIn(2.54)).toBe(1);
  });
  it('returns null without a size', () => {
    expect(dimensionsLabel(null, 40)).toBeNull();
    expect(dimensionsLabel(40, null)).toBeNull();
  });
});

describe('hoursLabel', () => {
  it('pluralises and hides empty values', () => {
    expect(hoursLabel(62)).toBe('62 hours');
    expect(hoursLabel(1)).toBe('1 hour');
    expect(hoursLabel(7.5)).toBe('7.5 hours');
    expect(hoursLabel(0)).toBeNull();
    expect(hoursLabel(null)).toBeNull();
  });
});

describe('excerpt', () => {
  it('takes the first two sentences as plain text', () => {
    expect(excerpt('<p>One. Two!</p><p>Three.</p>')).toBe('One. Two!');
    expect(excerpt('<p>One. Two! Three.</p>', 1)).toBe('One.');
  });
  it('handles empty and sentence-less input', () => {
    expect(excerpt(null)).toBe('');
    expect(excerpt('<p>no full stop</p>')).toBe('no full stop');
  });
});
