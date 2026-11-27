import { describe, expect, it } from 'vitest';
import { fixtureArtworks } from '@/data/fixtures';
import {
  breadcrumbLd,
  canonicalUrl,
  faqLd,
  metaDescription,
  organizationLd,
  pageTitle,
  personLd,
  productLd,
  serialiseLd,
} from '@/lib/seo';

const art = (slug: string) => {
  const a = fixtureArtworks.find((x) => x.slug === slug);
  if (!a) throw new Error(slug);
  return a;
};

describe('pageTitle', () => {
  it('appends the site name when it fits', () => {
    expect(pageTitle('About', 'Mandala Art')).toBe('About · Mandala Art');
    expect(pageTitle(undefined, 'Mandala Art')).toBe('Mandala Art');
    expect(pageTitle('Mandala Art', 'Mandala Art')).toBe('Mandala Art');
    expect(pageTitle('x'.repeat(60), 'Mandala Art')).toBe('x'.repeat(60));
  });
});

describe('canonicalUrl', () => {
  it('drops query, hash and trailing slash', () => {
    expect(canonicalUrl('/collection/?type=print#x', 'https://a.in')).toBe('https://a.in/collection');
    expect(canonicalUrl('/', 'https://a.in')).toBe('https://a.in/');
  });
});

describe('metaDescription', () => {
  it('strips HTML and cuts on a word boundary', () => {
    expect(metaDescription('<p>Short</p>')).toBe('Short');
    const long = metaDescription('word '.repeat(60));
    expect(long.length).toBeLessThanOrEqual(155);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('JSON-LD', () => {
  it('builds Organization and Person', () => {
    expect(
      organizationLd({ name: 'M', url: 'https://a.in', sameAs: ['https://ig'], email: 'e', logo: 'l' }),
    ).toMatchObject({
      '@type': 'Organization',
      sameAs: ['https://ig'],
      email: 'e',
      logo: 'l',
    });
    expect(organizationLd({ name: 'M', url: 'u' })).not.toHaveProperty('sameAs');
    expect(personLd({ name: 'A', url: 'u', image: 'i', sameAs: ['s'] })).toMatchObject({
      '@type': 'Person',
      jobTitle: 'Mandala artist',
      image: 'i',
    });
    expect(personLd({ name: 'A', url: 'u' })).not.toHaveProperty('image');
  });

  it('builds a Product with an INR offer and availability', () => {
    const p = productLd(art('lotus-of-stillness'), { url: 'u', imageUrl: 'i', brand: 'B', artist: 'A' });
    expect(p).toMatchObject({
      '@type': 'Product',
      image: ['i'],
      offers: { priceCurrency: 'INR', price: '1800.00', availability: 'https://schema.org/InStock' },
    });
    const sold = productLd(art('the-quiet-centre'), { url: 'u', imageUrl: null, brand: 'B', artist: 'A' });
    expect(sold).toMatchObject({ offers: { availability: 'https://schema.org/SoldOut' } });
    expect(sold).not.toHaveProperty('image');
    const none = productLd(
      { ...art('sun-within'), variants: [] },
      { url: 'u', imageUrl: null, brand: 'B', artist: 'A' },
    );
    expect(none).not.toHaveProperty('offers');
  });

  it('builds breadcrumbs and FAQ', () => {
    expect(
      breadcrumbLd([
        { name: 'Home', url: '/' },
        { name: 'Shop', url: '/c' },
      ]),
    ).toMatchObject({
      itemListElement: [{ position: 1 }, { position: 2, name: 'Shop' }],
    });
    expect(faqLd([{ q: 'Q?', a: 'A' }])).toMatchObject({
      mainEntity: [{ name: 'Q?', acceptedAnswer: { text: 'A' } }],
    });
  });

  it('escapes < so data cannot close the script tag', () => {
    expect(serialiseLd({ x: '</script><script>' })).not.toContain('</script>');
  });
});
