// 360° export for one sweep point, one fresh Twinmotion session per export.
//
// UNTESTED against a live Twinmotion: the tool names come from 2027.1's tool list
// (CreatePanoramaSet, GetPanoramaSet, SetEnvironmentParameters, ExportImage), but the argument
// names are best guesses. The script reads each tool's schema first and warns about any mismatch;
// correct it with --args / --create-args. Run with --dry-run first.
//
// Usage:
//   node twinmotion/pano.mjs --project <room copy .tm> --media <panorama set name> --out <folder>
//        --name <file name> [--shot <queue row>] [--width 8192] [--wb 5600] [--tint 0] [--bias 1.0]
//        [--create x,y,z,yawDeg] [--create-args '{...}'] [--args '{...}'] [--timeout 1800] [--dry-run]
//
// --create x,y,z,yaw makes the panorama set at that camera position (metres, Twinmotion's frame,
// eye height about 1.5 m above the floor) when no media of that name exists. It must be the SAME
// spot as the ROOM_ marker or point list the website uses: the 3D tour depends on it.
// After export: an equirect is checked for 2:1 and its metadata stripped; if six cube faces come
// out instead, it prints the scripts/cube2equi.mjs command to stitch them. Then run the 360 QA list (docs/qa-checklist.md).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { call, ROOT } from './tm.mjs';
import { restart, quit } from './session.mjs';
import { schemaOf, checkArgs, exportWithWatchdog, findMediaGuid } from './export-run.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes('--' + k);
const project = opt('project');
const media = opt('media');
const outDir = path.resolve(opt('out', path.join(ROOT, 'work', 'renders', '360')));
const name = opt('name', media);
const shot = opt('shot');
const width = Number(opt('width', 8192));
const timeoutS = Number(opt('timeout', 1800));
const env = { wb: Number(opt('wb', 5600)), tint: Number(opt('tint', 0)), bias: Number(opt('bias', 1.0)) };
const dry = flag('dry-run');
if (!project || !media) {
  console.log('usage: pano.mjs --project <copy.tm> --media <panorama set> --out <folder> --name <file> [--create x,y,z,yaw] [--width 8192] [--dry-run]');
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

const create = opt('create');
let createArgs = null;
if (create) {
  // Position in metres in TWINMOTION's frame (Z up), as Twinmotion shows it. From the web model's
  // frame (glTF: Y up) that is usually (x, y, z) -> (x, -z, y), but check it with one test point
  // first (docs/twinmotion.md, "Coordinates and units").
  const [x, y, z, yaw] = create.split(',').map(Number);
  createArgs = { name: media, positionMeters: { x, y, z }, yawDegrees: yaw, ...JSON.parse(opt('create-args', '{}')) };
}
const exportArgs = { mediaName: media, format: 'png', outputFolder: outDir, fileName: name, bOverwrite: true, width, height: width / 2, ...JSON.parse(opt('args', '{}')) };

if (dry) {
  console.log('DRY RUN (nothing is restarted or exported)');
  for (const [tool, args] of [['CreatePanoramaSet', createArgs], ['ExportImage', exportArgs]]) {
    if (!args) {
      continue;
    }
    const schema = await schemaOf(tool).catch(() => null);
    console.log(`\n${tool} schema:`, schema ? JSON.stringify(schema, null, 1) : '(not listed: the server only lists the call_tool wrapper, or Twinmotion is not running)');
    checkArgs(tool, schema, args);
    console.log(`${tool} would get:`, JSON.stringify(args));
  }
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
queue('rendering', '', `360 ${width}`);
let res;
try {
  await restart(project);
  await call('SetRenderQuality', { viewDistance: 'Low', antiAliasing: 'Low', postProcessing: 'Low', shadows: 'Low', textures: 'Low', effects: 'High' });
  let { guid } = await findMediaGuid(media);
  if (!guid && createArgs) {
    checkArgs('CreatePanoramaSet', await schemaOf('CreatePanoramaSet'), createArgs);
    await call('CreatePanoramaSet', createArgs);
    guid = (await findMediaGuid(media)).guid;
  }
  if (!guid) {
    throw new Error(`no panorama set named "${media}" (pass --create x,y,z,yaw to make one)`);
  }
  console.log('panorama set:', JSON.stringify(await call('GetPanoramaSet', { mediaGuid: guid }, { read: true }).catch((e) => e.message)).slice(0, 400));
  // Same look as the room's stills: white balance, exposure, no bloom/flare/dirt.
  await call('SetEnvironmentParameters', {
    mediaGuid: guid,
    changes: [
      { name: 'CameraBloomAndFlaresIntensity', value: { number: 0 } },
      { name: 'CameraLensFlare', value: { number: 0 } },
      { name: 'CameraLensDirt', value: { number: 0 } },
      { name: 'WhiteBalanceTemperature', value: { number: env.wb } },
      { name: 'WhiteTint', value: { number: env.tint } },
      { name: 'AutoExposureToggle', value: { bBoolean: true } },
      { name: 'AutoExposureBias', value: { number: env.bias } },
    ],
  });
  checkArgs('ExportImage', await schemaOf('ExportImage'), exportArgs);
  res = await exportWithWatchdog('ExportImage', exportArgs, { timeoutS, memLog: path.join(outDir, `${name}.gpu.log`) });
  console.log(`exported in ${res.seconds} s, peak GPU memory ${res.peak.toFixed(1)} GB`);
} catch (err) {
  console.error('360 FAILED: ' + err.message);
  queue('failed', '', err.message.slice(0, 120));
  await quit().catch(() => {});
  process.exit(1);
}
await quit().catch(() => {});

// Equirect (one 2:1 file) or six cube faces?
const files = fs.readdirSync(outDir).filter((f) => f.startsWith(name) && /\.(png|jpe?g|exr)$/i.test(f));
let equi = path.join(outDir, `${name}.png`);
if (files.length >= 6 && !fs.existsSync(equi)) {
  // Face file names differ between versions: match them to front/right/back/left/up/down by eye.
  console.log(`six faces written: ${files.join(', ')}`);
  console.log(`stitch them: node scripts/cube2equi.mjs --front F --right R --back B --left L --up U --down D --out ${equi}`);
  queue('landed', '', 'cube faces: stitch with cube2equi.mjs, then run the 360 QA list');
  process.exit(0);
}
if (!fs.existsSync(equi)) {
  queue('failed', '', 'no 360 file written');
  console.error('no 360 file found for', name, 'in', outDir, files);
  process.exit(1);
}
const meta = await sharp(equi).metadata();
if (Math.abs(meta.width / meta.height - 2) > 0.01) {
  console.error(`not 2:1 (${meta.width}x${meta.height}): this is not an equirectangular 360`);
  queue('failed', path.relative(ROOT, equi), 'not 2:1');
  process.exit(1);
}
execFileSync('node', [path.join(ROOT, 'scripts', 'strip-exif.mjs'), equi], { stdio: 'inherit' });
queue('landed', path.relative(ROOT, equi), `360 ${meta.width}x${meta.height}; peak ${res.peak.toFixed(1)} GB; run the 360 QA list`);
console.log('PANO_OK', equi);
