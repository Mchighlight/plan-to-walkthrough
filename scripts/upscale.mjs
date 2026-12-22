// Upscales a render with Lanczos (e.g. 1920 -> 2560 wide), keeping the aspect ratio.
// Why: rendering at 1920 and upscaling avoids GPU out-of-memory crashes on 24-32 GB machines
// (see docs/lessons.md). Metadata is dropped.
// Usage: node scripts/upscale.mjs <in.png> [out.png] [--width 2560]
// Without out, writes <in>-<width>.png next to the input.
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const wi = args.indexOf('--width');
const width = wi >= 0 ? Number(args.splice(wi, 2)[1]) : 2560;
const [input, outArg] = args;
if (!input || !(width > 0)) {
  console.log('usage: node scripts/upscale.mjs <in> [out] [--width 2560]');
  process.exit(1);
}
const meta = await sharp(input).metadata();
if (meta.width >= width) {
  console.log(`${input} is already ${meta.width} wide; nothing to do`);
  process.exit(0);
}
const ext = path.extname(input);
const out = outArg || input.slice(0, -ext.length) + `-${width}${ext}`;
await sharp(input).resize({ width, kernel: 'lanczos3' }).toFile(out);
const m2 = await sharp(out).metadata();
console.log(`${input} ${meta.width}x${meta.height} -> ${out} ${m2.width}x${m2.height}`);
