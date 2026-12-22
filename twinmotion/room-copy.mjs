// Makes a room-only copy of a Twinmotion project: copies the main .tm file, opens the copy
// in a fresh Twinmotion, deletes every top-level object whose bounds miss the room box,
// keeps the landscape (ground, sky, containers) and trees within --keep-trees metres, then
// saves the copy. Rendering from a small copy needs far less GPU memory than the whole house.
//
// Usage:
//   node twinmotion/room-copy.mjs --main <house.tm> --copy <room_kitchen.tm>
//        --box '[xmin, xmax, ymin, ymax, zmin, zmax]'  (metres, Twinmotion's own axes)
//        [--keep-trees 30] [--keep '<name prefix>,<name prefix>'] [--dry-run]
//
// Find the box: in Twinmotion hover the room's corners and read the coordinates, or run
//   node twinmotion/tm.mjs call GetResourceInfo '{"resourceGuids":["<guid of the floor>"]}' --read
// Rules:
// - The main file is never changed; the script refuses if --copy equals --main.
// - Log every library item and material swap you then make in the copy (work/QUEUE.md), so you
//   can merge them back into the main project later.
// - The imported house model is one object holding many groups; whole-house objects that span
//   the box are kept, so walls around the room stay. Use --dry-run first and read the list.
import fs from 'node:fs';
import path from 'node:path';
import { call } from './tm.mjs';
import { restart } from './session.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const main = opt('main');
const copy = opt('copy');
const box = opt('box') ? JSON.parse(opt('box')) : null;
const treeR = Number(opt('keep-trees', 30));
const keepPrefixes = (opt('keep', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const dry = argv.includes('--dry-run');
if (!main || !copy || !Array.isArray(box) || box.length !== 6) {
  console.log("usage: room-copy.mjs --main <house.tm> --copy <room.tm> --box '[x0,x1,y0,y1,z0,z1]' [--keep-trees 30] [--keep a,b] [--dry-run]");
  process.exit(1);
}
if (path.resolve(main) === path.resolve(copy)) {
  console.error('refusing: --copy must be a different file from --main');
  process.exit(1);
}

const [x0, x1, y0, y1, z0, z1] = box;
const hits = (a, b) => b.x > x0 && a.x < x1 && b.y > y0 && a.y < y1 && b.z > z0 && a.z < z1;
const KEEP_TYPES = new Set(['Landscape', 'Container', 'Sky', 'Ocean', 'Ground']);

async function children(parentGuid) {
  const out = [];
  let offset = 0;
  for (;;) {
    const r = await call('ListSceneObjects', parentGuid ? { parentGuid, limit: 100, offset } : { limit: 100, offset }, { read: true });
    const items = r.items || Object.values(r).find(Array.isArray) || [];
    out.push(...items);
    if (items.length < 100) {
      break;
    }
    offset += 100;
  }
  return out;
}
async function info(guids) {
  const out = [];
  for (let i = 0; i < guids.length; i += 30) {
    out.push(...(await call('GetResourceInfo', { resourceGuids: guids.slice(i, i + 30) }, { read: true })).items);
  }
  return out;
}

fs.copyFileSync(main, copy);
console.log(`copied ${main} -> ${copy}`);
await restart(copy);
const before = await call('GetSceneStatistics', {}, { read: true });
const top = await children(null);
const cx = (x0 + x1) / 2;
const cy = (y0 + y1) / 2;
const del = [];
const kept = [];
for (const it of await info(top.map((o) => o.guid))) {
  const a = it.boundsMinMeters;
  const b = it.boundsMaxMeters;
  const t = it.type || '';
  if (!a || KEEP_TYPES.has(t) || /^landscape/i.test(it.name) || keepPrefixes.some((p) => it.name.startsWith(p))) {
    kept.push(`${t || '?'} ${it.name}`);
    continue;
  }
  const tree = t === 'Vegetation' || /tree|oak|pine|palm|maple|bush/i.test(it.name);
  const far = Math.hypot((a.x + b.x) / 2 - cx, (a.y + b.y) / 2 - cy);
  if (tree ? far > treeR : !hits(a, b)) {
    del.push(it.guid);
    if (!['OmniLight', 'SpotLight', 'Vegetation'].includes(t)) {
      console.log(`  delete ${t} ${it.name}`);
    }
  } else {
    kept.push(`${t || '?'} ${it.name}`);
  }
}
console.log(`keep ${kept.length}, delete ${del.length}`);
if (dry) {
  console.log('dry run: nothing deleted, copy not saved. Kept:\n  ' + kept.join('\n  '));
  process.exit(0);
}
for (let i = 0; i < del.length; i += 100) {
  await call('DeleteObjects', { resourceGuids: del.slice(i, i + 100) });
}
const after = await call('GetSceneStatistics', {}, { read: true });
await call('SaveProject', { filePath: path.resolve(copy), bOverwrite: true }, { timeoutS: 900 });
console.log('triangles before', before.triangleCount, 'after', after.triangleCount);
console.log('ROOM_COPY_DONE', copy);
