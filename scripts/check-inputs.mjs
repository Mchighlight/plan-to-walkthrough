// Checks inputs/manifest.yaml: which required inputs are missing, which optional ones
// fall back to a default, and whether every listed file exists.
// Usage: node scripts/check-inputs.mjs [manifest]   Exit 0 = ready, 1 = something required is missing.
import fs from 'node:fs';
import path from 'node:path';
import { parseYamlLite } from './lib/yaml-lite.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const file = path.resolve(process.argv[2] || path.join(ROOT, 'inputs', 'manifest.yaml'));
if (!fs.existsSync(file)) {
  console.log(`No manifest at ${path.relative(process.cwd(), file)}.`);
  console.log('Copy inputs/manifest.example.yaml to inputs/manifest.yaml and fill it in (see docs/inputs.md).');
  process.exit(1);
}
let m;
try {
  m = parseYamlLite(fs.readFileSync(file, 'utf8'));
} catch (err) {
  console.log(`Could not read ${file}: ${err.message}`);
  process.exit(1);
}
const base = path.dirname(file);
const missing = [];
const defaults = [];
const notes = [];

function exists(p) {
  return typeof p === 'string' && p.trim() !== '' && fs.existsSync(path.resolve(base, p));
}
function files(list) {
  return (Array.isArray(list) ? list : list ? [list] : []).filter((p) => typeof p === 'string' && p.trim() !== '');
}
function checkFiles(label, list, required) {
  const all = files(list);
  const found = all.filter(exists);
  for (const p of all.filter((x) => !exists(x))) {
    (required ? missing : notes).push(`${label}: file not found: ${p}`);
  }
  return found.length;
}

// House plan
const hp = m.house_plan || {};
if (checkFiles('house plan', hp.floor_plans, true) === 0) {
  missing.push('house plan: no floor plan found. Need one floor plan per level (PDF or image) with a scale or written dimensions.');
}
const levels = Number(m.project?.levels || 1);
if (files(hp.floor_plans).length && files(hp.floor_plans).length < levels) {
  notes.push(`house plan: ${levels} levels but ${files(hp.floor_plans).length} floor plan file(s); fine if one file holds all levels.`);
}
if (!hp.scale_note) {
  missing.push('house plan: say how to read the scale (scale_note), e.g. "1/4 in = 1 ft" or "dimensions written on plan".');
}
checkFiles('elevations', hp.elevations, false) || defaults.push('elevations: none, so the agent uses the house style and photos for the outside look.');
hp.roof_pitch || defaults.push('roof pitch: not given, using 6/12.');
hp.ceiling_heights || defaults.push('ceiling heights: not given, using 9 ft (2.7 m) first floor and 8 ft (2.4 m) upper floors.');
exists(hp.window_door_schedule) || defaults.push('window/door schedule: none, so sizes are read off the plan or standard sizes are used (door 36x80 in, windows 36x60 in).');

// Site plan
const sp = m.site_plan || {};
if (!exists(sp.file)) {
  missing.push('site plan: not found. Need the lot shape, where the house sits (setbacks), driveway and walks, and a north arrow. A dimensioned sketch is fine.');
} else {
  for (const [k, v] of Object.entries(sp.shows || {})) {
    if (v === false) {
      defaults.push(`site plan: no ${k.replace(/_/g, ' ')}; ${k === 'north_arrow' ? 'the agent assumes the front faces south and asks you to confirm' : 'the agent asks you or draws a simple default'}.`);
    }
  }
}

// Photos
const ph = m.photos || {};
const ext = checkFiles('exterior photos', ph.exterior, false);
const int = checkFiles('interior photos', ph.interior, false);
const insp = checkFiles('inspiration photos', ph.inspiration, false);
if (ext + int + insp === 0) {
  defaults.push('photos: none, so the look comes from the house style and finish list only. Photos of each side of the house and each room (or inspiration photos) give much better results.');
} else if (ext === 0) {
  notes.push('photos: no exterior photos; add one per side of the house if you can.');
}

// Style
const st = m.style || {};
if (!st.house_style) {
  missing.push('house style: say what kind of house it is (coastal, modern farmhouse, craftsman, Mediterranean, mid-century, ...).');
}
if (!st.interior && !st.exterior) {
  defaults.push('finishes: no finish/color list, so the agent proposes one from the house style and asks you to approve it before rendering.');
}
st.furniture || defaults.push('furniture: no wishes given, so the agent furnishes each room simply in the house style.');

const say = (title, list) => {
  if (list.length) {
    console.log(`\n${title}`);
    for (const x of list) {
      console.log('  - ' + x);
    }
  }
};
console.log(`Manifest: ${path.relative(process.cwd(), file)}`);
say('MISSING (required, ask the person before starting):', missing);
say('DEFAULTS that will be used (tell the person):', defaults);
say('NOTES:', notes);
console.log(missing.length ? `\nNot ready: ${missing.length} required item(s) missing.` : '\nReady: all required inputs are present.');
process.exit(missing.length ? 1 : 0);
