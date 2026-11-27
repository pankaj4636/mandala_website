import { describe, expect, it } from 'vitest';
import { PRIVATE_PATHS, buildRobotsTxt, buildSitemapXml } from '@/lib/sitemap';

describe('buildSitemapXml', () => {
  it('lists URLs with optional lastmod as a date', () => {
    const xml = buildSitemapXml([
      { loc: 'https://a.in/' },
      { loc: 'https://a.in/x', lastmod: '2026-11-01T10:00:00+05:30' },
    ]);
    expect(xml).toContain('<loc>https://a.in/</loc></url>');
    expect(xml).toContain('<lastmod>2026-11-01</lastmod>');
    expect(xml.startsWith('<?xml')).toBe(true);
  });
  it('escapes XML special characters', () => {
    expect(buildSitemapXml([{ loc: 'https://a.in/?a=1&b=<2>' }])).toContain('a=1&amp;b=&lt;2&gt;');
  });
});

describe('buildRobotsTxt', () => {
  it('blocks private routes and points to the sitemap', () => {
    const txt = buildRobotsTxt('https://a.in/');
    for (const p of PRIVATE_PATHS) expect(txt).toContain(`Disallow: ${p}`);
    expect(txt).toContain('Sitemap: https://a.in/sitemap.xml');
  });
});
