// Renders a known direction-coloured scene as cube faces and as a direct equirect, stitches the
// faces with scripts/cube2equi.mjs and checks both panoramas match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const colour = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [((x / l + 1) / 2) * 255, ((y / l + 1) / 2) * 255, ((z / l + 1) / 2) * 255];
};
// Front = -z, right = +x, up = +y. u to the right, v up, both in [-1, 1].
const DIRS = {
  front: (u, v) => [u, v, -1],
  right: (u, v) => [1, v, u],
  back: (u, v) => [-u, v, 1],
  left: (u, v) => [-1, v, -u],
  up: (u, v) => [u, 1, v], // top of image = back (+z)
  down: (u, v) => [u, -1, -v], // top of image = front (-z)
};
async function face(name, n, file) {
  const buf = Buffer.alloc(n * n * 3);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = ((x + 0.5) / n) * 2 - 1;
      const v = 1 - ((y + 0.5) / n) * 2;
      buf.set(colour(...DIRS[name](u, v)).map(Math.round), (y * n + x) * 3);
    }
  }
  await sharp(buf, { raw: { width: n, height: n, channels: 3 } }).png().toFile(file);
}
async function equi(w, file) {
  const h = w / 2;
  const buf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = (((x + 0.5) / w) * 2 - 1) * Math.PI;
      buf.set(colour(Math.cos(lat) * Math.sin(lon), Math.sin(lat), -Math.cos(lat) * Math.cos(lon)).map(Math.round), (y * w + x) * 3);
    }
  }
  await sharp(buf, { raw: { width: w, height: h, channels: 3 } }).png().toFile(file);
}

test('cube faces stitch into the matching equirectangular panorama', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c2e-'));
  const args = [];
  for (const k of Object.keys(DIRS)) {
    const f = path.join(dir, `${k}.png`);
    await face(k, 256, f);
    args.push('--' + k, f);
  }
  const out = path.join(dir, 'out.png');
  execFileSync('node', [path.join(ROOT, 'scripts', 'cube2equi.mjs'), ...args, '--out', out, '--width', '1024']);
  const ref = path.join(dir, 'ref.png');
  await equi(1024, ref);
  const a = await sharp(out).removeAlpha().raw().toBuffer();
  const b = await sharp(ref).removeAlpha().raw().toBuffer();
  assert.equal(a.length, b.length, `sizes differ: ${a.length} vs ${b.length}`);
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(a[i] - b[i]);
  }
  const mean = sum / a.length;
  fs.rmSync(dir, { recursive: true, force: true });
  assert.ok(mean < 4, `mean abs difference ${mean.toFixed(2)} (want < 4)`);
});
