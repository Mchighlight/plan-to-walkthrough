// Playwright test with the bundled Chromium (never channel "chrome").
// Screens every view on a desktop and a phone profile (site without a house model), checks
// that visitors can always leave a view, and fails on page errors.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { loadConfig } from './lib.mjs';
import { exitTests } from './exit-tests.mjs';

const CFG = loadConfig();
const BASE = process.env.BASE || `http://127.0.0.1:${process.env.PORT || CFG.port || 18790}/`;
// Test targets come from the built site, so the tests follow your own rooms and photos.
const SITE = await (await fetch(BASE + 'media/site.json')).json();
const JUMP = SITE.rooms[Math.min(2, SITE.rooms.length - 1)];
const HERO = (SITE.stills.find((x) => x.hero) || SITE.stills[0]).id;
const heroRe = new RegExp(`media/stills/${HERO}-[0-9]+\\.webp$`);
const OUT = new URL('../test-output/', import.meta.url).pathname;
await fs.mkdir(OUT, { recursive: true });

const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  },
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
}

for (const [pname, opts] of Object.entries(PROFILES)) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
    }
  });
  const shot = (n) => page.screenshot({ path: `${OUT}${pname}-${n}.png` });

  // Landing
  await page.goto(BASE + '?debug', { waitUntil: 'networkidle' });
  await shot('1-home');
  check(`${pname} landing has Start tour`, await page.locator('#start').isVisible());

  // 360 tour
  await page.click('#start');
  await page.waitForSelector('.psv-container', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('.psv-loader-container:not([style*="none"])') || true);
  await sleep(3500);
  await shot('2-tour');
  const title1 = await page.textContent('#view-title');
  check(`${pname} tour opens a room`, title1 && title1 !== '360° tour', title1);
  // Hotspot arrows exist (3D links render as elements in the viewer).
  const arrows = await page.locator('.psv-virtual-tour-arrow, .psv-virtual-tour-link').count();
  check(`${pname} tour shows hotspot arrows`, arrows > 0, `${arrows} arrows`);
  // Rooms drawer and jump.
  await page.click('.bar-actions .pill');
  await sleep(400);
  await shot('3-rooms');
  await page.click(`.drawer button[data-room="${JUMP.id}"]`);
  await sleep(3000);
  const title2 = await page.textContent('#view-title');
  check(`${pname} room jump via drawer`, title2 === JUMP.name && page.url().endsWith(`#tour/${JUMP.id}`), `${title2} / ${page.url().split('#')[1]}`);
  // Click a hotspot arrow to move rooms.
  const arrow = page.locator('.psv-virtual-tour-arrow, .psv-virtual-tour-link').first();
  if (await arrow.count()) {
    await arrow.click({ force: true }).catch(() => {});
    await sleep(3000);
    const title3 = await page.textContent('#view-title');
    check(`${pname} hotspot click moves room`, title3 !== JUMP.name, title3);
  }

  // The landing's Start button: with no model it opens the 360 viewer.
  await page.goto(BASE + '?debug', { waitUntil: 'networkidle' });
  await page.click('#start');
  await page.waitForSelector('.psv-container', { timeout: 15000 });
  check(`${pname} Start opens the 360 viewer (no model)`, page.url().includes('#tour'), page.url().split('#')[1]);
  check(`${pname} no 3D tour button without a model`, await page.locator('#alt-tour').isHidden());

  // Visitors must never get stuck in a view.
  await exitTests({
    page,
    pname,
    base: BASE,
    hash: 'tour',
    root: '.psv-container',
    ready: () => page.waitForSelector('.psv-container canvas', { timeout: 20000 }),
    check,
    shot,
  });

  // Photos
  await page.goto(BASE + '#photos', { waitUntil: 'networkidle' });
  await sleep(800);
  await shot('7-photos');
  const wantStills = await page.evaluate(async () => (await (await fetch('media/site.json')).json()).stills.length);
  const gotStills = await page.locator('.grid figure').count();
  check(`${pname} photo grid`, wantStills > 0 && gotStills === wantStills, `${gotStills}/${wantStills}`);
  await page.click('.grid button[data-i="1"]');
  await sleep(1500);
  await shot('8-lightbox');
  check(`${pname} lightbox opens`, await page.locator('.lightbox:not([hidden])').isVisible());
  await page.keyboard.press('Escape');

  // Video
  await page.goto(BASE + '#video', { waitUntil: 'networkidle' });
  await sleep(600);
  await shot('9-video');

  check(`${pname} no page errors`, errors.length === 0, errors.slice(0, 5).join(' | '));

  // Old open pages (tab or home-screen app kept across deploys). Own page: the 404s
  // forced here must not count as page errors above.
  {
    const rp = await ctx.newPage();
    // Record the cache mode the page asks for when it fetches the room list.
    await rp.addInitScript(() => {
      window.__siteFetches = [];
      const orig = window.fetch;
      window.fetch = (input, init) => {
        if (String(input).includes('site.json')) {
          window.__siteFetches.push((init && init.cache) || 'default');
        }
        return orig(input, init);
      };
    });
    const site = await (await rp.request.get(BASE + 'media/site.json')).json();
    const ready = site.rooms.filter((r) => r.ready);
    let phOk = ready.length > 0;
    for (const r of ready) {
      const res = await rp.request.get(BASE + `media/360/${r.id}-placeholder-thumb.webp`);
      phOk = phOk && res.ok();
    }
    check(`${pname} ready rooms keep their placeholder files`, phOk, `${ready.length} ready rooms`);

    // A thumb that 404s becomes a name card, not a broken image.
    await rp.route(/media\/360\/[^/]+-thumb\.webp$/, (route) => route.fulfill({ status: 404, body: '' }));
    await rp.goto(BASE + `#tour/${JUMP.id}`, { waitUntil: 'networkidle' });
    await sleep(1500);
    await rp.click('.pill');
    await sleep(800);
    const cards = await rp.locator('.drawer .thumb-card').count();
    const broken = await rp.evaluate(() => [...document.querySelectorAll('.drawer img')].filter((i) => i.complete && i.naturalWidth === 0).length);
    check(`${pname} failed room thumbs show a name card`, cards >= site.rooms.length && broken === 0, `${cards} cards, ${broken} broken`);
    const modes = await rp.evaluate(() => window.__siteFetches);
    check(`${pname} room list fetched with no-store`, modes.length > 0 && modes.every((m) => m === 'no-store'), modes.join(','));
    await rp.unroute(/media\/360\/[^/]+-thumb\.webp$/);

    // A photo that 404s becomes a caption card.
    await rp.route(heroRe, (route) => route.fulfill({ status: 404, body: '' }));
    await rp.goto(BASE + '#photos', { waitUntil: 'networkidle' });
    await sleep(1000);
    const pcards = await rp.locator('.grid .thumb-card').count();
    check(`${pname} failed photo shows a caption card`, pcards === 1, `${pcards} cards`);
    await rp.unroute(heroRe);

    // Coming back into view picks up a changed list without a reload.
    const before = await rp.locator('.grid figure').count();
    const fewer = { ...site, stills: site.stills.slice(0, -1) };
    await rp.route(/media\/site\.json$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fewer) }));
    await sleep(5200);
    await rp.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await sleep(1500);
    const after = await rp.locator('.grid figure').count();
    check(`${pname} list refreshes when the page comes back into view`, after === before - 1, `${before} -> ${after}`);
    await rp.close();
  }
  await ctx.close();
}

// Manifest + share tags.
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const res = await page.goto(BASE + 'manifest.webmanifest');
  const man = await res.json();
  check('manifest has icons + fullscreen', man.icons.length >= 3 && man.display === 'fullscreen');
  await page.goto(BASE);
  const og = await page.getAttribute('meta[property="og:image"]', 'content');
  check('og:image set', !!og, og);
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. Screens in ${OUT}`);
process.exit(failed.length ? 1 : 0);
