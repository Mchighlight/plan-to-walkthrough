// Joins walkthrough video segments into one MP4: every segment is scaled/padded to the same
// size and frame rate, joined with short cross-fades, metadata removed, web-ready (+faststart).
// Render the exterior from the main project and each interior from its room copy, one segment
// per fresh session, then join them here.
// Usage:
//   node scripts/join-video.mjs --out walkthrough.mp4 seg1.mp4 seg2.mp4 ... \
//        [--fade 0.6] [--width 1920] [--height 1080] [--fps 30] [--crf 20] [--min 60] [--max 120] [--strict]
// Segments play in the order given. --min/--max check the total length (seconds); a miss is a
// warning, or an error with --strict.
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opts = {};
const segs = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--strict') {
    opts.strict = true;
  } else if (argv[i].startsWith('--')) {
    opts[argv[i].slice(2)] = argv[++i];
  } else {
    segs.push(argv[i]);
  }
}
const out = opts.out;
if (!out || segs.length === 0) {
  console.log('usage: join-video.mjs --out <file.mp4> <segment>... [--fade 0.6] [--width 1920] [--height 1080] [--fps 30] [--crf 20] [--min 60] [--max 120] [--strict]');
  process.exit(1);
}
const fade = Number(opts.fade ?? 0.6);
const W = Number(opts.width ?? 1920);
const H = Number(opts.height ?? 1080);
const fps = Number(opts.fps ?? 30);
const crf = String(opts.crf ?? 20);
const min = Number(opts.min ?? 60);
const max = Number(opts.max ?? 120);

const duration = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim());
const durs = segs.map(duration);
for (const [i, d] of durs.entries()) {
  if (!(d > fade * 2)) {
    console.error(`segment ${segs[i]} is too short (${d}s) for a ${fade}s fade`);
    process.exit(1);
  }
}
const total = durs.reduce((a, b) => a + b, 0) - fade * (segs.length - 1);

const inputs = segs.flatMap((s) => ['-i', s]);
const norm = segs.map((_, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p,settb=AVTB[v${i}]`);
const chain = [];
let last = 'v0';
let offset = 0;
for (let i = 1; i < segs.length; i++) {
  offset += durs[i - 1] - fade;
  const label = i === segs.length - 1 ? 'vout' : `x${i}`;
  chain.push(`[${last}][v${i}]xfade=transition=fade:duration=${fade}:offset=${offset.toFixed(3)}[${label}]`);
  last = label;
}
const graph = [...norm, ...chain].join(';');
const map = segs.length === 1 ? '[v0]' : '[vout]';
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', map, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', out], { stdio: 'inherit' });
const got = duration(out);
console.log(`${out}: ${segs.length} segments, ${got.toFixed(1)} s at ${W}x${H} ${fps} fps (expected ${total.toFixed(1)} s)`);
if (got < min || got > max) {
  const msg = `length ${got.toFixed(1)} s is outside ${min}-${max} s`;
  if (opts.strict) {
    console.error('ERROR ' + msg);
    process.exit(1);
  }
  console.log('WARN ' + msg);
}
