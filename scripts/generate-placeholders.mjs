#!/usr/bin/env node
/**
 * Generates geometric mandala SVGs used as PLACEHOLDERS until the artist's scans and
 * traced line art arrive (SRS §10.3):
 *   public/placeholders/<slug>.svg      — artwork "photos" for the sample catalogue
 *   src/data/loader-mandalas.json      — line-art path data for the loader (FR-LD-01)
 * Deterministic: same input, same output. Run: node scripts/generate-placeholders.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const C = 500; // centre of a 1000×1000 viewBox
const f = (n) => Math.round(n * 10) / 10;
const pt = (r, a) => [f(C + r * Math.cos(a)), f(C + r * Math.sin(a))];

/** One path containing n petals between radii r1 and r2. */
function petals(n, r1, r2, bulge = 0.5, offset = 0) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = offset + (i * 2 * Math.PI) / n;
    const w = (Math.PI / n) * bulge * 2;
    const [x1, y1] = pt(r1, a - w / 2);
    const [x2, y2] = pt(r2, a);
    const [x3, y3] = pt(r1, a + w / 2);
    const [c1x, c1y] = pt(r1 + (r2 - r1) * 0.75, a - w * 0.55);
    const [c2x, c2y] = pt(r1 + (r2 - r1) * 0.75, a + w * 0.55);
    d += `M${x1} ${y1}Q${c1x} ${c1y} ${x2} ${y2}Q${c2x} ${c2y} ${x3} ${y3}`;
  }
  return d;
}

/** Ring of small circles (dots) as one path. */
function dots(n, r, size) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const [x, y] = pt(r, (i * 2 * Math.PI) / n);
    d += `M${f(x - size)} ${y}a${size} ${size} 0 1 0 ${f(size * 2)} 0a${size} ${size} 0 1 0 ${f(-size * 2)} 0`;
  }
  return d;
}

const circle = (r) => `M${C - r} ${C}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

/** Zig-zag "lace" ring between two radii. */
function lace(n, r1, r2) {
  let d = '';
  for (let i = 0; i <= n * 2; i++) {
    const [x, y] = pt(i % 2 ? r2 : r1, (i * Math.PI) / n);
    d += `${i === 0 ? 'M' : 'L'}${x} ${y}`;
  }
  return d;
}

const designs = {
  lotus: (s) => [
    circle(40 * s),
    petals(8, 40 * s, 120 * s, 0.9),
    petals(16, 120 * s, 200 * s, 0.8, Math.PI / 16),
    dots(32, 225 * s, 6 * s),
    petals(16, 250 * s, 360 * s, 0.95),
    lace(48, 370 * s, 400 * s),
    petals(32, 410 * s, 470 * s, 0.7, Math.PI / 32),
    circle(480 * s),
  ],
  sun: (s) => [
    dots(1, 0, 30 * s),
    circle(70 * s),
    lace(24, 80 * s, 130 * s),
    circle(140 * s),
    petals(12, 150 * s, 330 * s, 0.55),
    petals(12, 170 * s, 300 * s, 0.4, Math.PI / 12),
    dots(24, 350 * s, 9 * s),
    lace(72, 380 * s, 420 * s),
    circle(440 * s),
    petals(36, 445 * s, 485 * s, 0.6),
  ],
  bloom: (s) => [
    petals(6, 0, 110 * s, 0.9),
    circle(120 * s),
    petals(12, 120 * s, 220 * s, 0.6),
    petals(12, 120 * s, 190 * s, 0.6, Math.PI / 12),
    circle(235 * s),
    dots(48, 260 * s, 5 * s),
    petals(24, 280 * s, 400 * s, 0.85),
    circle(415 * s),
    lace(96, 425 * s, 450 * s),
    dots(96, 470 * s, 4 * s),
  ],
  wheel: (s) => [
    circle(30 * s),
    circle(60 * s),
    petals(16, 60 * s, 160 * s, 0.35),
    circle(170 * s),
    lace(32, 180 * s, 220 * s),
    petals(8, 230 * s, 400 * s, 0.75),
    petals(8, 230 * s, 340 * s, 0.75, Math.PI / 8),
    dots(16, 420 * s, 12 * s),
    circle(450 * s),
    petals(48, 455 * s, 490 * s, 0.8),
  ],
};

// --- artwork placeholders ---------------------------------------------------
const artworks = [
  { slug: 'lotus-of-stillness', design: 'lotus', bg: '#f6f1e7', ink: '#1c1a17', accent: '#b08a3e' },
  { slug: 'sun-within', design: 'sun', bg: '#f3e6d0', ink: '#9a3412', accent: '#d97706' },
  { slug: 'midnight-bloom', design: 'bloom', bg: '#1e2a4a', ink: '#f8fafc', accent: '#c7d2fe' },
  { slug: 'the-quiet-centre', design: 'wheel', bg: '#f7f4ee', ink: '#1c1a17', accent: '#1c1a17' },
  { slug: 'moon-garden', design: 'bloom', bg: '#111111', ink: '#d4d4d8', accent: '#a1a1aa' },
  { slug: 'saffron-wheel', design: 'wheel', bg: '#fbefd9', ink: '#b45309', accent: '#b08a3e' },
];

mkdirSync('public/placeholders', { recursive: true });
for (const a of artworks) {
  const paths = designs[a.design](0.92);
  const body = paths
    .map(
      (d, i) =>
        `<path d="${d}" stroke="${i % 3 === 2 ? a.accent : a.ink}" stroke-width="${i % 3 === 2 ? 2.4 : 1.6}"/>`,
    )
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1600" height="1600"><rect width="1000" height="1000" fill="${a.bg}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>\n`;
  writeFileSync(`public/placeholders/${a.slug}.svg`, svg);
}

// --- loader line art (FR-LD-01): fewer rings so it stays small ----------------
const loader = ['lotus', 'sun', 'bloom', 'wheel'].map((name) => ({
  name,
  // whole-number coordinates: invisible at loader size, keeps the inline SVG small (FR-LD-02)
  paths: designs[name](0.95)
    .filter((_, i) => i % 2 === 0 || i < 3)
    .map((d) => d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n))))),
}));
writeFileSync('src/data/loader-mandalas.json', JSON.stringify(loader) + '\n');

console.log(`wrote ${artworks.length} placeholders and ${loader.length} loader mandalas`);
