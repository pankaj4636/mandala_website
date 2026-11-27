import { describe, expect, it } from 'vitest';
import {
  EMPTY_ARTWORK,
  htmlToStory,
  moveItem,
  storyToHtml,
  planArtwork,
  slugify,
  type ArtworkForm,
} from '@/lib/admin-artworks';

const orig = { label: 'Original', price: '25,000', stock: '1', sizeBand: 'M', isOriginal: true };
const print = { label: 'A4 print', price: '1800', stock: '20', sizeBand: 'S', isOriginal: false };
const img = { publicId: 'a/b', alt: 'Lotus mandala in teal', kind: 'main', width: 100, height: 100 };
const good: ArtworkForm = {
  ...EMPTY_ARTWORK,
  title: 'Lotus of Stillness',
  year: '2026',
  widthCm: '30',
  heightCm: '42',
  variants: [
    { label: 'Original', price: '25,000', stock: '1', sizeBand: 'M', isOriginal: true },
    { label: 'A4 print', price: '1800', stock: '20', sizeBand: 'S', isOriginal: false },
  ],
  images: [img],
};
const errs = (f: ArtworkForm) => {
  const p = planArtwork(f);
  return p.ok ? [] : p.errors;
};

describe('slugify', () => {
  it('makes a clean address', () => {
    expect(slugify('  Lotus of Stillness! ')).toBe('lotus-of-stillness');
    expect(slugify('Café Mandala 5')).toBe('cafe-mandala-5');
  });
});

describe('planArtwork', () => {
  it('turns a good form into rows with paise, slug and order', () => {
    const p = planArtwork(good);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.rows.artwork).toMatchObject({
      slug: 'lotus-of-stillness',
      title: 'Lotus of Stillness',
      year: 2026,
      width_cm: 30,
      status: 'draft',
    });
    expect(p.rows.variants.map((v) => [v.label, v.price_paise, v.stock, v.sort_order])).toEqual([
      ['Original', 2500000, 1, 0],
      ['A4 print', 180000, 20, 1],
    ]);
    expect(p.rows.images[0]).toMatchObject({ cloudinary_public_id: 'a/b', sort_order: 0 });
  });
  it('requires alt text on every image (FR-SE-04)', () => {
    expect(errs({ ...good, images: [{ ...img, alt: 'hi' }] }).join()).toContain('description');
  });
  it('mirrors the database rules for originals, prices and stock', () => {
    expect(errs({ ...good, variants: [{ ...orig, stock: '2' }] }).join()).toContain('one of a kind');
    expect(errs({ ...good, variants: [orig, { ...orig }] }).join()).toContain('Only one variant');
    expect(errs({ ...good, variants: [{ ...print, price: '0' }] }).join()).toContain('price');
    expect(errs({ ...good, variants: [{ ...print, stock: '-1' }] }).join()).toContain('stock');
    expect(errs({ ...good, type: 'print_only' }).join()).toContain('prints-only');
  });
  it('publishing needs an option, an image and a main image', () => {
    expect(errs({ ...good, status: 'published', variants: [] }).join()).toContain('at least one option');
    expect(errs({ ...good, status: 'published', images: [] }).join()).toContain('at least one image');
    expect(errs({ ...good, status: 'published', images: [{ ...img, kind: 'detail' }] }).join()).toContain(
      'main image',
    );
    expect(errs({ ...good, status: 'published' })).toEqual([]);
  });
  it('checks numbers, address and search-field lengths', () => {
    expect(errs({ ...good, year: '1800' }).join()).toContain('Year');
    expect(errs({ ...good, widthCm: '-3' }).join()).toContain('Width');
    expect(errs({ ...good, heightCm: 'x' }).join()).toContain('Height');
    expect(errs({ ...good, slug: 'Bad Slug' }).join()).toContain('web address');
    expect(errs({ ...good, seoTitle: 'x'.repeat(71) }).join()).toContain('70');
    expect(errs({ ...good, title: '' }).join()).toContain('title');
  });
  it('allows only one main image', () => {
    expect(errs({ ...good, images: [img, { ...img }] }).join()).toContain('Only one image');
  });
});

describe('moveItem', () => {
  it('reorders and ignores bad indexes', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
  });
});

describe('story text', () => {
  it('stores escaped paragraphs and reads them back', () => {
    const html = storyToHtml('First <b>line</b>\nsecond line\n\nNew paragraph & more');
    expect(html).toBe('<p>First &lt;b&gt;line&lt;/b&gt;<br>second line</p><p>New paragraph &amp; more</p>');
    expect(htmlToStory(html)).toBe('First <b>line</b>\nsecond line\n\nNew paragraph & more');
    expect(storyToHtml('   ')).toBeNull();
    expect(htmlToStory(null)).toBe('');
  });
  it('plans the story as html', () => {
    const p = planArtwork({ ...good, story: 'A <script>x</script>' });
    expect(p.ok && p.rows.artwork['story']).toBe('<p>A &lt;script&gt;x&lt;/script&gt;</p>');
  });
});
