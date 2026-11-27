import { describe, expect, it } from 'vitest';
import { checkImage } from '@/lib/upload-client';

describe('checkImage', () => {
  it('accepts small jpg, png and webp', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp'])
      expect(checkImage({ size: 1000, type })).toBeNull();
  });
  it('rejects other types and anything over 5 MB', () => {
    expect(checkImage({ size: 10, type: 'application/pdf' })).toMatch(/JPG/);
    expect(checkImage({ size: 5 * 1024 * 1024 + 1, type: 'image/png' })).toMatch(/5 MB/);
    expect(checkImage({ size: 5 * 1024 * 1024, type: 'image/png' })).toBeNull();
  });
});
