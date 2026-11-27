/** sitemap.xml and robots.txt builders (FR-SE-03). Private routes are disallowed and noindex. */

export interface SitemapEntry {
  loc: string;
  lastmod?: string | undefined;
}

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export function buildSitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries
    .map(
      (e) =>
        `  <url><loc>${esc(e.loc)}</loc>${e.lastmod ? `<lastmod>${esc(e.lastmod.slice(0, 10))}</lastmod>` : ''}</url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Routes that must never be crawled: admin, cart and checkout, accounts, order and email links. */
export const PRIVATE_PATHS = [
  '/admin',
  '/api',
  '/cart',
  '/checkout',
  '/account',
  '/order',
  '/pay',
  '/unsubscribe',
  '/preferences',
  '/email',
] as const;

export function buildRobotsTxt(site: string): string {
  const base = site.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\n${PRIVATE_PATHS.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${base}/sitemap.xml\n`;
}
