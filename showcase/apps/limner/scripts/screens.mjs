// node scripts/screens.mjs  (with `python3 -m http.server 8094` running in this folder)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:8094/';
const browser = await chromium.launch();
const errors = [];
const ready = (p) => p.waitForFunction(() => /regions/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
const shot = async (url, file, opts = {}, act) => {
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', ...(opts.ctx || {}) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(file + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(file + ': ' + m.text()); });
  await page.goto(base + url, { waitUntil: 'networkidle' });
  await ready(page);
  if (act) await act(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `screenshots/${file}.png`, fullPage: !!opts.full });
  await ctx.close();
};
const clickFacets = async (p, cls, n) => {
  await p.evaluate(() => scrollTo(0, 0));
  const pts = await p.evaluate(([cls, n]) => {
    const svg = document.getElementById('lines');
    return [...svg.querySelectorAll('text')].filter((t) => t.textContent === String(cls)).slice(0, n).map((t) => { const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  }, [cls, n]);
  for (const [x, y] of pts) await p.mouse.click(x, y);
};
await shot('?demo=dusk', 'dusk');
await shot('?demo=dusk&view=template', 'template');
await shot('?demo=pears', 'pears-pot', {}, async (p) => { await p.click('.pot[data-i="2"]'); await p.evaluate(() => scrollTo(0, 0)); });
await shot('?demo=pears&view=paint', 'paint', {}, async (p) => {
  for (const c of [1, 2, 3, 4]) { await p.click(`.pot[data-i="${c - 1}"]`); await clickFacets(p, c, 40); }
  await p.click('.pot[data-i="4"]');
  await p.click('#zoomIn'); await p.click('#zoomIn');
});
await shot('?demo=dusk&mixed=1', 'mixed', { full: true });
await shot('?demo=dusk', 'dark', { dark: true, full: true });
await shot('?demo=pears', 'phone', { vp: { width: 390, height: 844 }, ctx: { deviceScaleFactor: 2, isMobile: true, hasTouch: true }, full: true });
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
