import { describe, expect, it } from 'vitest';
import { imageUrl, srcset } from '@/lib/cloudinary';

describe('imageUrl', () => {
  it('always asks for automatic format and quality', () => {
    expect(imageUrl('demo', 'art/lotus')).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/art/lotus',
    );
  });

  it('adds size, crop, gravity, dpr and raw transforms', () => {
    expect(
      imageUrl('demo', 'a b', {
        width: 430.4,
        height: 430,
        crop: 'fill',
        gravity: 'auto',
        dpr: 2,
        raw: 'e_sharpen',
      }),
    ).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_430,h_430,c_fill,g_auto,dpr_2,e_sharpen/a%20b',
    );
  });

  it('defaults to crop limit so images are never upscaled', () => {
    expect(imageUrl('demo', 'x', { width: 640 })).toContain('w_640,c_limit');
  });

  it('needs a cloud name', () => {
    expect(() => imageUrl('', 'x')).toThrow(/cloud name/);
  });
});

describe('srcset', () => {
  it('lists widths up to and including the source width', () => {
    const s = srcset('demo', 'x', 1000);
    expect(s.split(', ').map((p) => p.split(' ')[1])).toEqual(['360w', '430w', '640w', '860w', '1000w']);
  });

  it('crops to an aspect ratio when given', () => {
    expect(srcset('demo', 'x', 360, { aspect: 1 })).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_360,h_360,c_fill/x 360w',
    );
  });
});
