import type { APIRoute } from 'astro';
import { getArtworks } from '@/lib/catalogue';
import { buildSitemapXml, type SitemapEntry } from '@/lib/sitemap';

export const prerender = true;

/** Only routes that exist are listed; add new public pages here as they ship. */
const STATIC_ROUTES = [
  '/',
  '/collection',
  '/originals',
  '/prints',
  '/about',
  '/contact',
  '/commissions',
  '/policies/shipping',
  '/policies/returns',
  '/policies/privacy',
  '/policies/terms',
];

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL('https://example.com');
  const abs = (p: string) => new URL(p, base).toString();
  const artworks = await getArtworks();
  const entries: SitemapEntry[] = [
    ...STATIC_ROUTES.map((p) => ({ loc: abs(p) })),
    ...artworks.map((a) => ({ loc: abs(`/collection/${a.slug}`), lastmod: a.firstPublishedAt ?? undefined })),
  ];
  return new Response(buildSitemapXml(entries), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
