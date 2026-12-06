// node scripts/screens.mjs  (with `python3 -m http.server 8093` running in this folder)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:8093/';
const browser = await chromium.launch();
const errors = [];
const shot = async (url, file, opts = {}, act) => {
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', ...(opts.ctx || {}) });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(file + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(file + ': ' + m.text()); });
  await page.goto(base + url, { waitUntil: 'networkidle' });
  if (act) await act(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/${file}.png`, fullPage: !!opts.full });
  await ctx.close();
};
await shot('', 'split', { full: true });
await shot('?view=harmony&demo=3', 'harmony-ask', {}, async (p) => {
  for (let k = 0; k < 4; k++) { await p.click('#h-panel button.primary'); await p.click('#h-panel .choice:not([disabled]) >> nth=0'); }
  await p.click('#h-panel button.primary');
});
await shot('?view=harmony&demo=3&sim=1&n=16', 'harmony-sim', {}, async (p) => { await p.waitForSelector('#h-panel .card-h', { timeout: 20000 }); });
await shot('', 'compare-area', {}, async (p) => {
  await p.click('#fromArea');
  await p.fill('#bids tbody tr:nth-child(2) td:nth-child(2) input', '1400');
  await p.fill('#bids tbody tr:nth-child(2) td:nth-child(5) input', '100');
});
await shot('?view=how', 'how');
await shot('', 'dark', { dark: true, full: true });
await shot('', 'phone', { vp: { width: 390, height: 844 }, ctx: { deviceScaleFactor: 2, isMobile: true, hasTouch: true }, full: true });
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
