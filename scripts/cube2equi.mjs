// Stitches six cube faces into one equirectangular (2:1) panorama with ffmpeg's v360 filter.
// Usage:
//   node scripts/cube2equi.mjs --front f.png --right r.png --back b.png --left l.png --up u.png --down d.png
//        --out pano.jpg [--width 4096] [--rot-up 0] [--rot-down 0] [--yaw 0]
// Face convention (most exporters): each side face is seen standing in the room looking at it.
// "up" is seen looking up with the BACK wall at the top of the image; "down" is seen looking
// down with the FRONT wall at the top. If your exporter differs, rotate those two faces with
// --rot-up / --rot-down (90, 180, 270) until the seams line up. --yaw turns the result
// (degrees, positive = view turns right) so the starting view faces the room's best side.
// The output's centre (yaw 0) is the front face.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const faces = Object.fromEntries(['front', 'right', 'back', 'left', 'up', 'down'].map((k) => [k, opt(k)]));
const out = opt('out');
if (Object.values(faces).some((f) => !f) || !out) {
  console.log('usage: cube2equi.mjs --front --right --back --left --up --down <files> --out <pano> [--width 4096] [--rot-up 0] [--rot-down 0] [--yaw 0]');
  process.exit(1);
}
const width = Number(opt('width', 4096));
const rot = { up: Number(opt('rot-up', 0)), down: Number(opt('rot-down', 0)) };
const yaw = Number(opt('yaw', 0));

const meta = await sharp(faces.front).metadata();
const n = meta.width;
if (meta.height !== n) {
  throw new Error('faces must be square');
}
// ffmpeg c3x2 default layout: row 1 = right, left, up; row 2 = down, front, back.
// Its up/down orientation matches the convention above (checked by test/cube2equi.test.mjs).
const layout = [['right', 0, 0], ['left', 1, 0], ['up', 2, 0], ['down', 0, 1], ['front', 1, 1], ['back', 2, 1]];
const extraRot = { up: 0, down: 0 };
const parts = [];
for (const [k, cx, cy] of layout) {
  let img = sharp(faces[k]).resize(n, n);
  const r = (((rot[k] || 0) + (extraRot[k] || 0)) % 360 + 360) % 360;
  if (r) {
    img = sharp(await img.toBuffer()).rotate(r);
  }
  parts.push({ input: await img.png().toBuffer(), left: cx * n, top: cy * n });
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cube-'));
const grid = path.join(tmp, 'c3x2.png');
await sharp({ create: { width: 3 * n, height: 2 * n, channels: 3, background: '#000' } }).composite(parts).png().toFile(grid);
const vf = `v360=input=c3x2:output=e:w=${width}:h=${width / 2}${yaw ? `:yaw=${yaw}` : ''}`;
try {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', grid, '-vf', vf, '-map_metadata', '-1', ...(out.endsWith('.jpg') ? ['-q:v', '2'] : []), out]);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`${out}: ${width}x${width / 2} from ${n}px faces`);
