import { describe, expect, it } from 'vitest';
import { clearPrefill, loadPrefill, parsePrefill, savePrefill } from '@/lib/prefill';

describe('prefill', () => {
  it('keeps only known string fields and caps their length', () => {
    expect(
      parsePrefill(JSON.stringify({ name: 'Asha', city: 5, hacker: 'x', line1: 'y'.repeat(900) })),
    ).toEqual({ name: 'Asha', line1: 'y'.repeat(500) });
  });
  it('survives bad JSON and missing storage', () => {
    expect(parsePrefill('not json')).toEqual({});
    expect(parsePrefill(null)).toEqual({});
    expect(loadPrefill(null)).toEqual({});
    expect(() => savePrefill({ name: 'A' }, null)).not.toThrow();
    expect(() => clearPrefill(null)).not.toThrow();
  });
  it('round-trips and clears', () => {
    const mem = new Map<string, string>();
    const st = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    savePrefill({ name: 'Asha', pincode: '411001' }, st);
    expect(loadPrefill(st)).toEqual({ name: 'Asha', pincode: '411001' });
    clearPrefill(st);
    expect(loadPrefill(st)).toEqual({});
  });
  it('tolerates storage that throws', () => {
    const bad = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
      removeItem: () => {
        throw new Error('x');
      },
    };
    expect(loadPrefill(bad)).toEqual({});
    expect(() => savePrefill({}, bad)).not.toThrow();
    expect(() => clearPrefill(bad)).not.toThrow();
  });
});
