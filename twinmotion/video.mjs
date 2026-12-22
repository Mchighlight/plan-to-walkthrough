// Export one walkthrough video segment, one fresh Twinmotion session per segment.
//
// UNTESTED against a live Twinmotion: the tool names come from 2027.1's tool list (GetVideoTimeline,
// SetVideoPartSettings, ExportVideo), but the argument names are best guesses. The script reads
// the schema first and warns about any mismatch; correct it with --args. Run --dry-run first.
//
// Segments: the exterior from the main project, each interior from its room copy (lighter, so it
// doesn't crash). Then join them: node scripts/join-video.mjs --out walkthrough.mp4 seg1.mp4 seg2.mp4 ...
//
// Usage:
//   node twinmotion/video.mjs --project <.tm> --media <video name> --out <folder> --name <file>
//        [--shot <queue row>] [--width 1920] [--height 1080] [--fps 30] [--timeout 3600]
//        [--args '{...}'] [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { call, ROOT } from './tm.mjs';
import { restart, quit } from './session.mjs';
import { schemaOf, checkArgs, exportWithWatchdog, findMediaGuid } from './export-run.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const project = opt('project');
const media = opt('media');
const outDir = path.resolve(opt('out', path.join(ROOT, 'work', 'renders', 'video')));
const name = opt('name', media);
const shot = opt('shot');
const timeoutS = Number(opt('timeout', 3600));
const exportArgs = {
  mediaName: media,
  format: 'mp4',
  outputFolder: outDir,
  fileName: name,
  bOverwrite: true,
  width: Number(opt('width', 1920)),
  height: Number(opt('height', 1080)),
  fps: Number(opt('fps', 30)),
  ...JSON.parse(opt('args', '{}')),
};
if (!project || !media) {
  console.log('usage: video.mjs --project <.tm> --media <video name> --out <folder> --name <file> [--width 1920] [--height 1080] [--fps 30] [--dry-run]');
  process.exit(1);
}
const queue = (state, output = '', note = '') => {
  if (shot) {
    try {
      execFileSync('node', [path.join(ROOT, 'scripts', 'queue.mjs'), 'set', shot, state, output, note], { stdio: 'inherit' });
    } catch {
      // no queue file: fine
    }
  }
};

if (argv.includes('--dry-run')) {
  const schema = await schemaOf('ExportVideo').catch(() => null);
  console.log('DRY RUN. ExportVideo schema:', schema ? JSON.stringify(schema, null, 1) : '(not listed, or Twinmotion is not running)');
  checkArgs('ExportVideo', schema, exportArgs);
  console.log('ExportVideo would get:', JSON.stringify(exportArgs));
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
queue('rendering', '', `video ${exportArgs.width}x${exportArgs.height}`);
let res;
try {
  await restart(project);
  await call('SetRenderQuality', { viewDistance: 'Low', antiAliasing: 'Low', postProcessing: 'Low', shadows: 'Low', textures: 'Low', effects: 'High' });
  const { guid } = await findMediaGuid(media);
  if (!guid) {
    throw new Error(`no video named "${media}" in this project`);
  }
  const tl = await call('GetVideoTimeline', { mediaGuid: guid }, { read: true }).catch((e) => ({ error: e.message }));
  console.log('timeline:', JSON.stringify(tl).slice(0, 600));
  checkArgs('ExportVideo', await schemaOf('ExportVideo'), exportArgs);
  res = await exportWithWatchdog('ExportVideo', exportArgs, { timeoutS, memLog: path.join(outDir, `${name}.gpu.log`) });
  console.log(`exported in ${res.seconds} s, peak GPU memory ${res.peak.toFixed(1)} GB`);
} catch (err) {
  console.error('VIDEO FAILED: ' + err.message);
  queue('failed', '', err.message.slice(0, 120));
  await quit().catch(() => {});
  process.exit(1);
}
await quit().catch(() => {});
const file = path.join(outDir, `${name}.mp4`);
if (!fs.existsSync(file)) {
  queue('failed', '', 'export returned but no file was written');
  console.error('no file at', file);
  process.exit(1);
}
const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());
queue('landed', path.relative(ROOT, file), `${dur.toFixed(1)} s; peak ${res.peak.toFixed(1)} GB; watch it end to end`);
console.log('VIDEO_OK', file, `${dur.toFixed(1)} s`);
