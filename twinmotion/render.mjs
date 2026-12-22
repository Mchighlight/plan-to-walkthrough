// One still per fresh Twinmotion session, with a watchdog and a GPU memory log.
// Steps: restart Twinmotion with the project -> viewport quality Low -> set exposure, white
// balance and no bloom/flare/dirt on the image's camera -> export at --width (default 1920) ->
// log peak GPU memory -> quit Twinmotion -> upscale to --final (default 2560) with Lanczos ->
// update the render queue row.
//
// Usage:
//   node twinmotion/render.mjs --project <room copy .tm> --media <image name in Twinmotion>
//        --out <folder> --name <file name without .png> [--shot <queue row>]
//        [--width 1920] [--final 2560] [--wb 5600] [--tint 0] [--bias 1.0] [--timeout 900]
//        [--path-tracer]
//
// The output folder should be one Twinmotion may write to without asking (Documents, Desktop,
// Downloads or the project's folder); for others Twinmotion asks the person first.
// Never point --project at your main project: render from a room-only copy (room-copy.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { call } from './tm.mjs';
import { restart, quit, alive, crashed, memWatch } from './session.mjs';
import { ROOT } from './tm.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes('--' + k);
const project = opt('project');
const media = opt('media');
const outDir = path.resolve(opt('out', path.join(ROOT, 'work', 'renders')));
const name = opt('name', media);
const shot = opt('shot');
const width = Number(opt('width', 1920));
const finalW = Number(opt('final', 2560));
const timeoutS = Number(opt('timeout', 900));
const env = {
  wb: Number(opt('wb', 5600)),
  tint: Number(opt('tint', 0)),
  bias: Number(opt('bias', 1.0)),
};
if (!project || !media) {
  console.log('usage: render.mjs --project <copy.tm> --media <image name> --out <folder> --name <file> [--shot id] [--width 1920] [--final 2560] [--wb 5600] [--tint 0] [--bias 1] [--timeout 900] [--path-tracer]');
  process.exit(1);
}
const queue = (state, output = '', note = '') => {
  if (shot) {
    try {
      execFileSync('node', [path.join(ROOT, 'scripts', 'queue.mjs'), 'set', shot, state, output, note], { stdio: 'inherit' });
    } catch {
      // queue file missing: not fatal
    }
  }
};

async function findMedia() {
  const all = [];
  let offset = 0;
  for (;;) {
    const r = await call('ListAllMedias', { offset, limit: 50 }, { read: true });
    const items = r.items || [];
    all.push(...items);
    if (!r.nextOffset || r.nextOffset <= offset) {
      break;
    }
    offset = r.nextOffset;
  }
  const hit = all.find((m) => m.name === media);
  if (!hit) {
    throw new Error(`no media named "${media}"; have: ${all.map((m) => m.name).slice(0, 20).join(', ')}`);
  }
  return hit.guid;
}

fs.mkdirSync(outDir, { recursive: true });
const memLog = path.join(outDir, `${name}.gpu.log`);
queue('rendering', '', `width ${width}`);
let peak = 0;
let watch = null;
try {
  console.log('restarting Twinmotion with', project);
  await restart(project);
  // Low viewport quality while exporting: the export uses its own settings, and a lighter
  // viewport leaves more GPU memory for it.
  await call('SetRenderQuality', { viewDistance: 'Low', antiAliasing: 'Low', postProcessing: 'Low', shadows: 'Low', textures: 'Low', effects: 'High' });
  const guid = await findMedia();
  const changes = [
    { name: 'CameraBloomAndFlaresIntensity', value: { number: 0 } },
    { name: 'CameraLensFlare', value: { number: 0 } },
    { name: 'CameraLensDirt', value: { number: 0 } },
    { name: 'WhiteBalanceTemperature', value: { number: env.wb } },
    { name: 'WhiteTint', value: { number: env.tint } },
  ];
  if (flag('path-tracer')) {
    // The path tracer needs manual exposure: auto exposure comes out far too dark.
    changes.push({ name: 'AutoExposureToggle', value: { bBoolean: false } }, { name: 'ManualExposureBias', value: { number: env.bias } });
  } else {
    changes.push({ name: 'AutoExposureToggle', value: { bBoolean: true } }, { name: 'AutoExposureBias', value: { number: env.bias } });
  }
  await call('SetEnvironmentParameters', { changes, mediaGuid: guid });
  await call('SetImageSettings', { mediaName: media, width, height: Math.round((width * 9) / 16), bPathTracer: flag('path-tracer') });

  watch = memWatch(memLog);
  const t0 = Date.now();
  // Watchdog: give up when the timeout passes OR Twinmotion dies, whichever comes first.
  const exportCall = call('ExportImage', { mediaName: media, format: 'png', outputFolder: outDir, fileName: name, bOverwrite: true, supersamplingPercent: 100 }, { timeoutS });
  let exporting = true;
  const deathCheck = (async () => {
    while (exporting) {
      await new Promise((r) => setTimeout(r, 5000));
      if (exporting && (crashed() || !(await alive()))) {
        throw new Error('Twinmotion died during export (GPU out of memory?)');
      }
    }
  })();
  try {
    await Promise.race([exportCall, deathCheck]);
  } finally {
    exporting = false;
    exportCall.catch(() => {});
    deathCheck.catch(() => {});
  }
  peak = watch.stop();
  console.log(`exported in ${Math.round((Date.now() - t0) / 1000)} s, peak GPU memory ${peak.toFixed(1)} GB`);
} catch (err) {
  peak = watch ? watch.stop() : peak;
  console.error('RENDER FAILED: ' + err.message);
  queue('failed', '', `${err.message.slice(0, 120)}; peak ${peak.toFixed(1)} GB`);
  await quit().catch(() => {});
  process.exit(1);
}
await quit().catch((e) => console.error('quit: ' + e.message));

const file = path.join(outDir, `${name}.png`);
if (!fs.existsSync(file)) {
  queue('failed', '', 'export returned but no file was written');
  console.error(`no file at ${file}`);
  process.exit(1);
}
const meta = await sharp(file).metadata();
if (finalW > meta.width) {
  const tmp = file + '.up.png';
  await sharp(file).resize({ width: finalW, kernel: 'lanczos3' }).png().toFile(tmp);
  fs.renameSync(tmp, file);
  console.log(`upscaled ${meta.width} -> ${finalW}`);
}
queue('landed', path.relative(ROOT, file), `peak ${peak.toFixed(1)} GB; wb ${env.wb} tint ${env.tint} bias ${env.bias}; run the QA checklist`);
console.log('RENDER_OK', file);
