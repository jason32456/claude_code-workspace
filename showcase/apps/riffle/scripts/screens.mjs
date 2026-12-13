// Captures the README screenshots. Serve this folder on :8097 first, then run
// from the app folder: node scripts/screens.mjs [outdir] [only]
import { chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs';

const out = process.argv[2] || 'screenshots';
const only = process.argv[3];
const want = (n) => !only || only.split(',').includes(n);
const url = 'http://localhost:8097/?shots&seed=';
const args = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args });

async function open(ctxOpts, seed = 4) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.goto(url + seed, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  return { ctx, page };
}
const settle = async (page, ms = 500) => { await page.evaluate(() => window.__riffle.hud()); await page.waitForTimeout(ms); };
const clearToasts = (page) => page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));

const desk = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' };

{
  const { ctx, page } = await open(desk);
  if (want('title')) { await page.screenshot({ path: `${out}/title.png` }); console.log('title'); }
  await page.click('#b-start');
  await page.evaluate(() => { const X = window.__riffle; X.frozen = true; X.g.min = 14; });

  if (want('cast')) {
    // Stop the bot mid forward cast, loop in the air.
    await page.evaluate(() => {
      const X = window.__riffle;
      X.bot((g) => g.stats.casts >= 1 && X._bot.phase === 'fwd' && X._bot.t - X._bot.castT > 0.22, 60);
      X.view.snap = true;
    });
    await clearToasts(page);
    await settle(page);
    await page.screenshot({ path: `${out}/cast.png` });
    console.log('cast');
  }
  if (want('drift')) {
    await page.evaluate(() => {
      const X = window.__riffle;
      X.bot((g) => g.drift.length > 40 && g.drift.some((d) => d[2] > 0.14), 300, { mend: false });
      X.view.mode = 1; X.view.snap = true;
    });
    await clearToasts(page);
    await settle(page);
    await page.screenshot({ path: `${out}/drift.png` });
    console.log('drift');
  }
  if (want('fight') || want('catch')) {
    await page.evaluate(() => {
      const X = window.__riffle;
      X.view.mode = 0;
      X.bot((g) => !!g.hooked && g.hooked.t > 2.5 && g.hooked.tension > 0.6, 900, { mend: true });
      X.view.snap = true;
    });
    await settle(page);
    if (want('fight')) { await page.screenshot({ path: `${out}/fight.png` }); console.log('fight'); }
    await page.evaluate(() => {
      const X = window.__riffle;
      X.bot((g) => g.log.length > 0 && !g.hooked, 300);
    });
    await clearToasts(page);
    await settle(page);
    if (want('catch')) { await page.screenshot({ path: `${out}/catch.png` }); console.log('catch'); }
  }
  if (want('dusk') || want('log')) {
    await page.evaluate(() => {
      const X = window.__riffle;
      document.getElementById('catch').hidden = true;
      X.g.min = Math.max(X.g.min, 112);
      X.bot((g) => g.min > 128 && g.drift.length > 25, 900, { mend: true });
      X.view.mode = 1; X.view.snap = true;
    });
    await clearToasts(page);
    await settle(page);
    if (want('dusk')) { await page.screenshot({ path: `${out}/dusk.png` }); console.log('dusk'); }
    await page.evaluate(() => {
      const X = window.__riffle;
      X.bot(() => false, 900, { mend: true });
      if (X.g.hooked) X.bot((g) => !g.hooked, 200);
      X.openLog();
    });
    await page.waitForTimeout(600);
    if (want('log')) { await page.screenshot({ path: `${out}/log.png` }); console.log('log'); }
  }
  await ctx.close();
}

if (want('dark')) {
  const { ctx, page } = await open({ ...desk, colorScheme: 'dark' }, 9);
  await page.click('#b-start');
  await page.evaluate(() => {
    const X = window.__riffle; X.frozen = true; X.g.min = 60;
    X.bot((g) => !!g.hooked && g.hooked.t > 2 && g.hooked.tension > 0.5, 900, { mend: true });
    X.view.snap = true;
  });
  await clearToasts(page);
  await settle(page);
  await page.screenshot({ path: `${out}/dark.png` });
  console.log('dark');
  await ctx.close();
}

if (want('phone')) {
  const { ctx, page } = await open({ ...devices['iPhone 13'], colorScheme: 'light' }, 4);
  await page.screenshot({ path: `${out}/phone-title.png` });
  await page.click('#b-start');
  await page.evaluate(() => {
    const X = window.__riffle; X.frozen = true; X.g.min = 30;
    X.bot((g) => g.drift.length > 30, 300, { mend: true });
    X.view.snap = true;
  });
  await clearToasts(page);
  await settle(page);
  await page.screenshot({ path: `${out}/phone.png` });
  console.log('phone');
  await ctx.close();
}

await browser.close();
