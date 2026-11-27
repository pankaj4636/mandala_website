import { describe, expect, it } from 'vitest';
import { fixtureArtworks } from '@/data/fixtures';
import {
  applyFilters,
  bandOf,
  colourOptions,
  parseFilters,
  serialiseFilters,
  sizeOf,
  toFilterItem,
  type Filters,
} from '@/lib/filters';

const items = fixtureArtworks.map(toFilterItem);
const run = (f: Partial<Filters>) => applyFilters(items, { sort: 'newest', ...f });

describe('sizeOf / bandOf', () => {
  it('buckets by the longest side', () => {
    expect(sizeOf(30, 20)).toBe('small');
    expect(sizeOf(45, 45)).toBe('medium');
    expect(sizeOf(60, 40)).toBe('large');
    expect(sizeOf(null, 40)).toBeNull();
  });
  it('buckets prices at ₹5,000 and ₹25,000 (inclusive upper edge)', () => {
    expect(bandOf(499_999)).toBe('under-5000');
    expect(bandOf(500_000)).toBe('5000-25000');
    expect(bandOf(2_500_000)).toBe('5000-25000');
    expect(bandOf(2_500_001)).toBe('over-25000');
  });
});

describe('parseFilters / serialiseFilters', () => {
  it('round-trips valid values', () => {
    const f = parseFilters(
      new URLSearchParams(
        'type=print&size=small&colour=Gold&price=under-5000&availability=sold&sort=price-asc',
      ),
    );
    expect(f).toEqual({
      type: 'print',
      size: 'small',
      colour: 'gold',
      price: 'under-5000',
      availability: 'sold',
      sort: 'price-asc',
    });
    expect(parseFilters(new URLSearchParams(serialiseFilters(f)))).toEqual(f);
  });
  it('ignores junk and omits defaults', () => {
    const f = parseFilters(new URLSearchParams('type=<script>&sort=hacked&colour=1;drop&size=huge'));
    expect(f).toEqual({ sort: 'newest' });
    expect(serialiseFilters(f)).toBe('');
  });
});

describe('applyFilters', () => {
  it('filters by type: originals include sold ones, prints include original+print works', () => {
    expect(run({ type: 'original' })).toEqual(
      expect.arrayContaining(['lotus-of-stillness', 'sun-within', 'the-quiet-centre', 'moon-garden']),
    );
    expect(run({ type: 'original' })).not.toContain('midnight-bloom');
    expect(run({ type: 'print' }).sort()).toEqual(['lotus-of-stillness', 'midnight-bloom', 'saffron-wheel']);
  });
  it('filters by availability, size, colour and price', () => {
    expect(run({ availability: 'sold' })).toEqual(['the-quiet-centre']);
    expect(run({ availability: 'available' })).not.toContain('the-quiet-centre');
    expect(run({ size: 'large' })).toEqual(['sun-within']);
    expect(run({ colour: 'gold' }).sort()).toEqual(['lotus-of-stillness', 'saffron-wheel', 'sun-within']);
    expect(run({ price: 'under-5000' }).sort()).toEqual([
      'lotus-of-stillness',
      'midnight-bloom',
      'saffron-wheel',
    ]);
    expect(run({ price: 'over-25000' })).toEqual(['sun-within']);
  });
  it('combines filters', () => {
    expect(run({ type: 'print', colour: 'gold' }).sort()).toEqual(['lotus-of-stillness', 'saffron-wheel']);
    expect(run({ type: 'print', size: 'large' })).toEqual([]);
  });
  it('sorts by price both ways and newest by default', () => {
    const asc = run({ sort: 'price-asc' });
    const desc = run({ sort: 'price-desc' });
    expect(asc[asc.length - 1]).toBe('sun-within');
    expect(desc[0]).toBe('sun-within');
    expect(asc).toHaveLength(6);
    expect(run({})).toHaveLength(6);
  });
  it('puts items without a price last when ascending', () => {
    const noPrice = { ...toFilterItem(fixtureArtworks[0] as never), id: 'x', pricePaise: null };
    expect(applyFilters([noPrice, ...items], { sort: 'price-asc' }).pop()).toBe('x');
    expect(applyFilters([noPrice, ...items], { sort: 'price-desc' }).pop()).toBe('x');
  });
});

describe('colourOptions', () => {
  it('lists distinct colours alphabetically', () => {
    const c = colourOptions(items);
    expect(c).toEqual([...c].sort());
    expect(new Set(c).size).toBe(c.length);
    expect(c).toContain('gold');
  });
});
