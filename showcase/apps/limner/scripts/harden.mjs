// node scripts/harden.mjs  (with `python3 -m http.server 8094` running in this folder)
// Edge cases: no tubes, slider extremes, a large portrait photo, a non-image, a custom size, the exports.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ready = async () => {
  await p.waitForTimeout(400);
  await p.waitForFunction(() => document.getElementById('progress').hidden && /regions/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
  return p.textContent('#status');
};
const set = (id, v) => p.$eval(id, (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, v);

await p.goto('http://localhost:8094/');
console.log('default:', await ready());
for (const cb of await p.$$('#tubes input')) if (await cb.isChecked()) await cb.uncheck();
console.log('no tubes:', await ready(), '|', (await p.textContent('.pot .meta')).trim().slice(0, 40));
for (const cb of await p.$$('#tubes input')) await cb.check();
await set('#k', 30); await set('#detail', 10);
console.log('30 colours, fine:', await ready());
await set('#k', 4); await set('#detail', 1);
console.log('4 colours, coarse:', await ready());

const big = await p.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 4000;
  const g = c.getContext('2d');
  for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${Math.random() * 360},60%,${30 + Math.random() * 50}%)`; g.beginPath(); g.arc(Math.random() * 3000, Math.random() * 4000, 50 + Math.random() * 400, 0, 7); g.fill(); }
  const bl = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  return [...new Uint8Array(await bl.arrayBuffer())];
});
await set('#k', 20);
await ready();
const t0 = Date.now();
await p.setInputFiles('#file', { name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big) });
console.log('3000×4000 portrait:', await ready(), `${Date.now() - t0} ms`, p.url());
await p.setInputFiles('#file', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
console.log('text file:', await p.textContent('#status'));
await p.selectOption('#size', 'custom');
await p.fill('#cw', '15'); await p.fill('#ch', '15'); await p.press('#ch', 'Tab');
console.log('custom 15 × 15:', await ready(), '|', await p.textContent('#cropNote'));
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlSvg')]);
const svg = readFileSync(await dl.path(), 'utf8');
console.log('svg:', svg.length, 'bytes', svg.slice(0, 100));
const [dl2] = await Promise.all([p.waitForEvent('download'), p.click('#dlPng')]);
console.log('png:', dl2.suggestedFilename());
await p.evaluate(() => { window.print = () => {}; });
await p.click('#print');
console.log('print key rows:', await p.$$eval('.print-area tbody tr', (r) => r.length));
console.log(errs.length ? 'errors: ' + errs.join('\n') : 'no console errors');
await b.close();
