// Denoises a path-traced render with Intel Open Image Denoise (oidnDenoise CLI).
// oidnDenoise reads and writes PFM (float) images, so this converts PNG -> PFM -> PNG with ffmpeg.
// Use it when the renderer's own denoiser is missing (e.g. Twinmotion's path tracer on macOS).
// Usage: node scripts/denoise.mjs <in.png> [out.png] [--hdr]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const hdr = args.includes('--hdr');
const [input, outArg] = args.filter((a) => !a.startsWith('--'));
if (!input) {
  console.log('usage: node scripts/denoise.mjs <in.png> [out.png] [--hdr]');
  process.exit(1);
}
for (const bin of ['oidnDenoise', 'ffmpeg']) {
  try {
    execFileSync(bin, bin === 'ffmpeg' ? ['-version'] : ['-h'], { stdio: 'ignore' });
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.error(`${bin} not found: see docs/install.md`);
      process.exit(2);
    }
  }
}
const ext = path.extname(input);
const out = outArg || input.slice(0, -ext.length) + '-denoised.png';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oidn-'));
const pin = path.join(tmp, 'in.pfm');
const pout = path.join(tmp, 'out.pfm');
try {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', input, '-pix_fmt', 'gbrpf32le', pin]);
  execFileSync('oidnDenoise', [hdr ? '--hdr' : '--ldr', pin, '-o', pout], { stdio: 'inherit' });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', pout, '-pix_fmt', 'rgb24', '-map_metadata', '-1', out]);
  console.log(`${input} -> ${out}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
