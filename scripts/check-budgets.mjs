#!/usr/bin/env node
/**
 * Bundle budgets — fails (exit 1) when a built page ships more than SRS §5.1 allows.
 *   NFR-PF-04  JS per page (gzip): ≤ 60 KB home, ≤ 90 KB checkout, ≤ 30 KB other pages
 *   NFR-PF-05  CSS per page (gzip): ≤ 25 KB
 *   NFR-PF-06  Web fonts: ≤ 80 KB total
 * Counts external <script src>/<link rel=stylesheet> from dist plus inline <script>/<style>.
 * Usage: node scripts/check-budgets.mjs [distDir]
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const dist = process.argv[2] ?? (existsSync('dist/client') ? 'dist/client' : 'dist');

const JS_BUDGET = { home: 60 * KB, checkout: 90 * KB, default: 30 * KB };
const CSS_BUDGET = 25 * KB;
const FONT_BUDGET = 80 * KB;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const gz = (buf) => gzipSync(buf, { level: 9 }).length;
const cache = new Map();
function assetSize(url) {
  if (!url.startsWith('/') || url.startsWith('//')) return 0; // third-party scripts are banned elsewhere
  const file = join(dist, url.split(/[?#]/)[0]);
  if (!existsSync(file)) return 0;
  if (!cache.has(file)) cache.set(file, gz(readFileSync(file)));
  return cache.get(file);
}

function routeOf(htmlFile) {
  const r =
    '/' +
    relative(dist, htmlFile)
      .split(sep)
      .join('/')
      .replace(/(^|\/)index\.html$/, '')
      .replace(/\.html$/, '');
  return r === '/' ? '/' : r.replace(/\/$/, '');
}

function jsBudgetFor(route) {
  if (route === '/') return JS_BUDGET.home;
  if (route.startsWith('/checkout') || route.startsWith('/cart')) return JS_BUDGET.checkout;
  return JS_BUDGET.default;
}

const fmt = (n) => `${(n / KB).toFixed(1)} KB`;
const failures = [];
const rows = [];

for (const file of walk(dist).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  const route = routeOf(file);
  if (route.startsWith('/admin')) continue; // admin is SSR and not a public page

  let js = 0;
  let css = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] ?? '';
    if (/type=["']application\/(ld\+)?json["']/i.test(attrs)) continue; // JSON-LD is data, not JS
    const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    js += src ? assetSize(src) : gz(Buffer.from(m[2] ?? ''));
  }
  for (const m of html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi)) {
    const href = m[0].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) css += assetSize(href);
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) css += gz(Buffer.from(m[1] ?? ''));

  const jsMax = jsBudgetFor(route);
  rows.push({ route, js: fmt(js), jsMax: fmt(jsMax), css: fmt(css), cssMax: fmt(CSS_BUDGET) });
  if (js > jsMax) failures.push(`${route}: JS ${fmt(js)} > ${fmt(jsMax)} (NFR-PF-04)`);
  if (css > CSS_BUDGET) failures.push(`${route}: CSS ${fmt(css)} > ${fmt(CSS_BUDGET)} (NFR-PF-05)`);
}

const fontDir = join(dist, 'fonts');
const fonts = existsSync(fontDir)
  ? walk(fontDir)
      .filter((f) => f.endsWith('.woff2'))
      .reduce((sum, f) => sum + statSync(f).size, 0)
  : 0;
if (fonts > FONT_BUDGET) failures.push(`fonts: ${fmt(fonts)} > ${fmt(FONT_BUDGET)} (NFR-PF-06)`);

console.table(rows);
console.log(`fonts: ${fmt(fonts)} / ${fmt(FONT_BUDGET)}`);
if (failures.length) {
  console.error('\nBudget exceeded:\n  ' + failures.join('\n  '));
  process.exit(1);
}
console.log('\nAll budgets OK.');
