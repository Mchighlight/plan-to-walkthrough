// Playwright test for a site WITH a house model (bundled Chromium, never channel "chrome").
// Covers the 3D tour: Start opens it at the first stop, the ring follows the pointer, a click
// glides to the nearest sweep in sight, the guided Play tour, dollhouse, floor plan, and that
// visitors can always leave. The click points match the demo model (npm run demo:model); with
// your own model set DEMO_MODEL=0 to skip those, and check them by hand.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { loadConfig } from './lib.mjs';
import { exitTests } from './exit-tests.mjs';

const CFG = loadConfig();
const BASE = process.env.BASE || `http://127.0.0.1:${process.env.PORT || CFG.port || 18790}/`;
const SITE = await (await fetch(BASE + 'media/site.json')).json();
const DEMO = process.env.DEMO_MODEL !== '0';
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

if (!SITE.model?.parts?.length) {
  check('site has a model (run the model step first)', false);
  process.exit(1);
}

for (const [pname, opts] of Object.entries(PROFILES)) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  // The phone drag in the tests is a synthetic PointerEvent with no real pointer behind it, so the
  // dollhouse orbit control's setPointerCapture throws; real touches don't. Ignore only that one.
  page.on('pageerror', (e) => {
    if (!/setPointerCapture/.test(e.message)) {
      errors.push(e.message);
    }
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
    }
  });
  const shot = (n) => page.screenshot({ path: `${OUT}${pname}-model-${n}.png` });
  const ex = (fn) => page.evaluate(fn);
  const settled = () => page.waitForFunction(() => window.__explore && !window.__explore.busy(), null, { timeout: 20000 });
  const tap = (sel) => (pname === 'phone' ? page.tap(sel) : page.click(sel));

  // ---------- 3D tour ----------
  await page.goto(BASE + '?debug', { waitUntil: 'networkidle' });
  await tap('#start');
  await page.waitForFunction(() => window.__explore, null, { timeout: 30000 });
  await sleep(1500);
  await shot('1-explore');
  check(`${pname} Start opens the 3D tour`, page.url().endsWith('#explore'), page.url().split('#')[1]);
  const sweeps = await ex(() => window.__explore.sweeps());
  check(`${pname} 3D tour finds sweep points`, sweeps.length >= 2, sweeps.join(','));
  const route0 = SITE.guidedTour?.route?.[0]?.room;
  if (route0) {
    check(`${pname} tour starts at the first stop`, (await ex(() => window.__explore.current())) === route0, route0);
  }
  check(`${pname} 3D tour opens on the cover (dollhouse + Play)`, (await ex(() => window.__explore.mode())) === 'dollhouse' && (await ex(() => window.__explore.cover())));
  await tap('.cover-play');
  await page.waitForFunction(() => window.__explore.mode() === 'pano', null, { timeout: 15000 }).catch(() => {});
  await settled();
  check(`${pname} Play flies into the first point`, (await ex(() => window.__explore.mode())) === 'pano' && !(await ex(() => window.__explore.cover())), await ex(() => window.__explore.current()));
  await shot('1b-first-point');

  // Hop to another sweep: the camera glides to it.
  const target = sweeps[2] || sweeps[1];
  await page.evaluate((id) => window.__explore.go(id), target);
  await settled();
  const cur = await ex(() => window.__explore.current());
  const title = await page.textContent('#view-title');
  check(`${pname} hop to another sweep`, cur === target, `${cur} / title "${title}"`);
  await shot('2-hop');

  if (DEMO) {
    // Click-to-glide: stand in the living room, face the kitchen floor, click it.
    await page.evaluate(() => window.__explore.go('living'));
    await settled();
    const shown = await ex(() => window.__explore.ringsShown());
    check(`${pname} floor circles only for points in sight`, shown.includes('kitchen') && shown.includes('front-porch') && !shown.includes('bedroom-1') && !shown.includes('upstairs-hall'), shown.join(','));
    if (pname === 'desktop') {
      // Arrow Up steps to the point ahead (the living room faces -Z: the kitchen side? pick by view).
      await ex(() => window.__explore.lookAt(1, 1.5, 7)); // face the stairs point
      await page.keyboard.press('ArrowUp');
      await page.waitForFunction(() => !window.__explore.busy() && window.__explore.current() === 'stairs', null, { timeout: 8000 }).catch(() => {});
      check(`${pname} Arrow Up steps to the point ahead`, (await ex(() => window.__explore.current())) === 'stairs', await ex(() => window.__explore.current()));
      await page.evaluate(() => window.__explore.go('living'));
      await settled();
    }
    await ex(() => window.__explore.lookAt(3.2, 0, 4.2));
    await sleep(300);
    const pt = await ex(() => window.__explore.screenOf(3.2, 0, 4.2));
    if (pname === 'desktop') {
      await page.mouse.move(pt.x + 30, pt.y + 10);
      await page.mouse.move(pt.x, pt.y, { steps: 3 });
      await sleep(200);
      const under = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return e ? e.tagName + '.' + e.className : 'none';
      }, [pt.x, pt.y]);
      check(`${pname} ring follows the pointer`, await ex(() => window.__explore.cursor()), `at ${Math.round(pt.x)},${Math.round(pt.y)} over ${under}, busy ${await ex(() => window.__explore.busy())}, at ${await ex(() => window.__explore.current())}`);
      await shot('2b-cursor');
      await page.mouse.click(pt.x, pt.y);
    } else {
      await page.touchscreen.tap(pt.x, pt.y);
    }
    await sleep(200);
    await settled();
    check(`${pname} click on the floor glides to the nearest sweep`, (await ex(() => window.__explore.current())) === 'kitchen', await ex(() => window.__explore.current()));
    // Line of sight: from the porch, the kitchen is behind the front wall, so a click near it
    // goes to the nearest point you can see (the living room, through the door).
    await page.evaluate(() => window.__explore.go('front-porch'));
    await settled();
    const picked = await ex(() => window.__explore.pick(3, 0, 4));
    check(`${pname} click goes only to sweeps in sight`, picked === 'living', `picked ${picked}`);
  }

  // Guided tour: Play, it advances on its own, Next/Previous, then any drag hands control back.
  const stops = (await ex(() => window.__explore.guide())).stops;
  await tap('.guide-play');
  await sleep(300);
  let g = await ex(() => window.__explore.guide());
  check(`${pname} guided tour plays`, g.playing && g.index === 0, `stops ${stops.join(',')}`);
  check(`${pname} guided tour shows a caption`, await page.locator('.guide-caption').isVisible(), (await page.textContent('.guide-caption')) || '');
  await settled();
  const yawA = await ex(() => window.__explore.yaw());
  await sleep(1500);
  const yawB = await ex(() => window.__explore.yaw());
  check(`${pname} guided tour looks around slowly`, Math.abs(yawB - yawA) > 0.02, `yaw ${yawA.toFixed(2)} -> ${yawB.toFixed(2)}`);
  await shot('3-guided');
  await page.waitForFunction(() => window.__explore.guide().index >= 1, null, { timeout: 20000 }).catch(() => {});
  g = await ex(() => window.__explore.guide());
  check(`${pname} guided tour moves on by itself`, g.index >= 1 && g.playing, `stop ${g.index + 1}`);
  await settled();
  await tap('.guide-next');
  await page.waitForFunction((i) => window.__explore.guide().index === i, g.index + 1, { timeout: 5000 }).catch(() => {});
  await settled();
  const afterNext = await ex(() => ({ g: window.__explore.guide(), cur: window.__explore.current() }));
  check(`${pname} guided Next`, afterNext.g.index === g.index + 1 && afterNext.cur === stops[afterNext.g.index], `${afterNext.cur}`);
  await tap('.guide-prev');
  await page.waitForFunction((i) => window.__explore.guide().index === i, g.index, { timeout: 5000 }).catch(() => {});
  await settled();
  const afterPrev = await ex(() => ({ g: window.__explore.guide(), cur: window.__explore.current() }));
  check(`${pname} guided Previous`, afterPrev.g.index === g.index && afterPrev.cur === stops[g.index], `${afterPrev.cur}`);
  // A drag on the view = the visitor takes over.
  const box = await page.locator('.explore canvas').boundingBox();
  await page.evaluate(([x, y]) => {
    const c = document.querySelector('.explore canvas');
    const o = (cx) => ({ pointerId: 5, pointerType: 'mouse', clientX: cx, clientY: y, bubbles: true, isPrimary: true });
    c.dispatchEvent(new PointerEvent('pointerdown', o(x)));
    c.dispatchEvent(new PointerEvent('pointermove', o(x - 60)));
    c.dispatchEvent(new PointerEvent('pointerup', o(x - 60)));
  }, [box.x + box.width / 2, box.y + box.height / 2]);
  await sleep(300);
  g = await ex(() => window.__explore.guide());
  check(`${pname} any input hands control back`, !g.playing, `playing ${g.playing}`);

  // Dollhouse and floor plan.
  await tap('.mode-btn[data-mode="dollhouse"]');
  await sleep(1200);
  check(`${pname} dollhouse view`, (await ex(() => window.__explore.mode())) === 'dollhouse' && (await ex(() => window.__explore.cut())) < 1000);
  await shot('4-dollhouse');
  const floorBtns = await page.locator('.floor-bar button').count();
  if (floorBtns > 2) {
    const allCut = await ex(() => window.__explore.cut());
    await tap('.floor-bar button[data-floor="1"]');
    await sleep(500);
    const f1Cut = await ex(() => window.__explore.cut());
    check(`${pname} dollhouse floor picker cuts upper floors`, f1Cut < allCut, `cut ${allCut.toFixed(2)} -> ${f1Cut.toFixed(2)}`);
    await shot('5-dollhouse-floor1');
  }
  await tap('.mode-btn[data-mode="floorplan"]');
  await sleep(1200);
  const cam = await ex(() => window.__explore.camera());
  check(`${pname} floor plan view (top-down)`, (await ex(() => window.__explore.mode())) === 'floorplan' && cam.ortho, `camera y ${cam.y.toFixed(1)}`);
  await shot('6-floorplan');
  await tap('.mode-btn[data-mode="pano"]');
  await page.waitForFunction(() => window.__explore.mode() === 'pano', null, { timeout: 8000 }).catch(() => {});
  await settled();
  check(`${pname} back to 360 from the floor plan`, (await ex(() => window.__explore.mode())) === 'pano');
  // Visitors must never get stuck in the 3D tour.
  await exitTests({
    page,
    pname,
    base: BASE,
    hash: 'explore',
    root: '.explore',
    ready: () => page.waitForFunction(() => window.__explore, null, { timeout: 30000 }),
    check,
    shot: (n) => shot(n),
  });
  check(`${pname} 3D tour torn down after leaving`, await ex(() => !document.querySelector('.explore') && !window.__explore));
  check(`${pname} no page errors (model)`, errors.length === 0, errors.slice(0, 5).join(' | '));
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
