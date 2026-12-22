// Shared Playwright checks: a visitor can always get out of a full-screen view (back arrow,
// browser Back/Forward, a direct link, Esc, full screen). Used by shots.mjs (360 viewer) and
// shots-model.mjs (3D tour).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function exitTests({ page, pname, base, hash, root, ready, check, shot }) {
  const homeShown = () => page.evaluate(() => !document.getElementById('home').hidden && document.getElementById('view').hidden);
  const tapOrClick = (sel) => (pname === 'phone' ? page.tap(sel) : page.click(sel));
  const arrowOnTop = () =>
    page.evaluate(() => {
      const a = document.getElementById('back');
      const r = a.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!el && a.contains(el);
    });
  const isOpen = () => page.evaluate((sel) => !!document.querySelector(sel), root);
  async function enterFromHome() {
    await page.goto(base + '?debug', { waitUntil: 'networkidle' });
    await page.evaluate((h) => {
      location.hash = h; // same as clicking a link to it
    }, hash);
    await ready();
    await sleep(800);
  }
  async function lookAround() {
    // Drag on the view the way a visitor would (mouse drag / finger drag).
    const box = await page.locator(`${root} canvas`).first().boundingBox();
    const x = box.x + box.width * 0.7;
    const y = box.y + box.height * 0.5;
    if (pname === 'phone') {
      await page.evaluate(
        ([px, py, sel]) => {
          const c = document.querySelector(`${sel} canvas`);
          const o = (cx) => ({ pointerId: 3, pointerType: 'touch', clientX: cx, clientY: py, bubbles: true, isPrimary: true });
          c.dispatchEvent(new PointerEvent('pointerdown', o(px)));
          c.dispatchEvent(new PointerEvent('pointermove', o(px - 80)));
          c.dispatchEvent(new PointerEvent('pointerup', o(px - 80)));
        },
        [x, y, root],
      );
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 120, y, { steps: 5 });
      await page.mouse.up();
    }
  }
  const v = `#${hash}`;

  // 1) Back arrow after looking around: goes home and adds no history entry.
  await enterFromHome();
  await lookAround();
  check(`${pname} ${v}: back arrow is on top`, await arrowOnTop());
  check(`${pname} ${v}: no pointer lock after clicking the view`, !(await page.evaluate(() => !!document.pointerLockElement)));
  const lenBefore = await page.evaluate(() => history.length);
  await tapOrClick('#back');
  await sleep(1200);
  check(`${pname} ${v}: back arrow -> landing`, await homeShown(), page.url());
  const lenAfter = await page.evaluate(() => history.length);
  check(`${pname} ${v}: back arrow adds no history entry`, lenAfter === lenBefore, `${lenBefore} -> ${lenAfter}`);
  check(`${pname} ${v}: torn down`, !(await isOpen()));
  // Forward re-enters, Back leaves again (history is consistent, not a trap).
  await page.goForward();
  await ready();
  await sleep(800);
  check(`${pname} ${v}: browser Forward re-enters`, await isOpen());
  await page.goBack();
  await sleep(1200);
  check(`${pname} ${v}: browser Back leaves`, await homeShown(), page.url());

  // 2) Opened by a direct link: back arrow still gets out.
  await page.goto(`${base}?debug#${hash}`, { waitUntil: 'networkidle' });
  await ready();
  await tapOrClick('#back');
  await sleep(1000);
  check(`${pname} direct ${v} link: back arrow -> landing`, await homeShown(), page.url());

  // 3) Esc (keyboard).
  if (pname === 'desktop') {
    await enterFromHome();
    await page.keyboard.press('Escape');
    await sleep(1200);
    check(`${pname} ${v}: Esc leaves`, await homeShown(), page.url());
  }

  // 4) Full screen: back arrow stays visible and works.
  await enterFromHome();
  if (await page.locator('#fullscreen').isVisible()) {
    await tapOrClick('#fullscreen');
    await sleep(800);
    check(`${pname} ${v}: full screen turns on`, await page.evaluate(() => !!document.fullscreenElement));
    check(`${pname} ${v}: full screen: back arrow is on top`, await arrowOnTop());
    await shot(`${hash}-fullscreen`);
    await tapOrClick('#back');
    await sleep(1200);
    check(`${pname} ${v}: full screen: back arrow -> landing`, await homeShown(), page.url());
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen());
  } else {
    check(`${pname} ${v}: full screen button present`, false, 'hidden');
  }
}
