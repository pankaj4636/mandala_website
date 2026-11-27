/**
 * SEO helpers: titles, canonical URLs and JSON-LD (FR-SE-01, FR-SE-02).
 */
import { fromPricePaise, isSold, type Artwork } from './types';

export function pageTitle(title: string | undefined, siteName: string): string {
  if (!title || title === siteName) return siteName;
  const full = `${title} · ${siteName}`;
  return full.length <= 65 ? full : title;
}

/** Absolute canonical URL without query/hash and without a trailing slash (except root). */
export function canonicalUrl(pathname: string, site: URL | string): string {
  const u = new URL(pathname, site);
  u.search = '';
  u.hash = '';
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.toString();
}

/** Truncate to ~155 chars on a word boundary for meta descriptions. */
export function metaDescription(text: string, max = 155): string {
  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '')}…`;
}

type Json = Record<string, unknown>;

export function organizationLd(o: {
  name: string;
  url: string;
  logo?: string;
  sameAs?: string[];
  email?: string;
}): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: o.name,
    url: o.url,
    ...(o.logo ? { logo: o.logo } : {}),
    ...(o.email ? { email: o.email } : {}),
    ...(o.sameAs?.length ? { sameAs: o.sameAs } : {}),
  };
}

export function personLd(p: {
  name: string;
  url: string;
  jobTitle?: string;
  image?: string;
  sameAs?: string[];
}): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: p.name,
    url: p.url,
    jobTitle: p.jobTitle ?? 'Mandala artist',
    ...(p.image ? { image: p.image } : {}),
    ...(p.sameAs?.length ? { sameAs: p.sameAs } : {}),
  };
}

export function productLd(
  a: Artwork,
  o: { url: string; imageUrl: string | null; brand: string; artist: string },
): Json {
  const price = fromPricePaise(a);
  const inStock = !isSold(a) && a.variants.some((v) => v.stock > 0);
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: a.title,
    url: o.url,
    sku: a.slug,
    ...(o.imageUrl ? { image: [o.imageUrl] } : {}),
    description: metaDescription(a.seoDescription ?? a.storyHtml ?? a.title, 300),
    brand: { '@type': 'Brand', name: o.brand },
    additionalProperty: [
      a.medium && { '@type': 'PropertyValue', name: 'Medium', value: a.medium },
      a.widthCm &&
        a.heightCm && { '@type': 'PropertyValue', name: 'Size', value: `${a.widthCm} × ${a.heightCm} cm` },
      a.hoursTaken && { '@type': 'PropertyValue', name: 'Hours taken', value: a.hoursTaken },
    ].filter(Boolean),
    creator: { '@type': 'Person', name: o.artist },
    ...(price !== null
      ? {
          offers: {
            '@type': 'Offer',
            url: o.url,
            priceCurrency: 'INR',
            price: (price / 100).toFixed(2),
            availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
            itemCondition: 'https://schema.org/NewCondition',
            seller: { '@type': 'Organization', name: o.brand },
          },
        }
      : {}),
  };
}

export function breadcrumbLd(items: { name: string; url: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function faqLd(faqs: { q: string; a: string }[]): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

/** Serialise JSON-LD safely for an inline <script> (no "</script>" breakout). */
export function serialiseLd(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
