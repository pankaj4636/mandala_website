// Runs axe-core over every built page (WCAG 2.1 A and AA rules that work without a layout engine) so a missing
// alt, label, landmark or heading order fails the build (NFR-AC). Colour contrast needs a real browser, so it is
// checked by hand in the launch checklist. Usage: npm run build && npm run a11y
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';

const quiet = new VirtualConsole(); // jsdom has no canvas; the pages still render without it

const root = 'dist/client';
const pages = [];
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.html')) pages.push(p);
  }
};
walk(root);

let failed = 0;
for (const page of pages) {
  const dom = new JSDOM(readFileSync(page, 'utf8'), {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: quiet,
  });
  dom.window.eval(axe.source);
  const res = await dom.window.axe.run(dom.window.document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  const name = page.replace(root, '') || '/';
  if (res.violations.length === 0) console.log(`  ✓ ${name}`);
  else {
    failed += res.violations.length;
    console.error(`  ✗ ${name}`);
    for (const v of res.violations)
      console.error(
        `      ${v.id} (${v.impact}): ${v.help}\n        ${v.nodes
          .slice(0, 2)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
      );
  }
  dom.window.close();
}
console.log(failed ? `\n${failed} accessibility problem(s)` : `\nAll ${pages.length} pages pass.`);
process.exit(failed ? 1 : 0);
