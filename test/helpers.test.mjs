// Unit tests for the helper scripts. No SketchUp or Twinmotion needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { parseYamlLite } from '../scripts/lib/yaml-lite.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptw-'));
const node = (args, opts = {}) => spawnSync('node', args, { encoding: 'utf8', ...opts });

test('yaml-lite reads the example manifest', () => {
  const m = parseYamlLite(fs.readFileSync(path.join(ROOT, 'inputs', 'manifest.example.yaml'), 'utf8'));
  assert.equal(m.house_plan.required, true);
  assert.deepEqual(m.house_plan.floor_plans, ['plans/level-1.pdf', 'plans/level-2.pdf']);
  assert.equal(m.house_plan.roof_pitch, '8/12');
  assert.equal(m.site_plan.shows.north_arrow, true);
  assert.equal(m.style.house_style, 'coastal');
  assert.equal(m.outputs.still_width, 1920);
  assert.equal(m.style.window_door_schedule, undefined);
});

test('yaml-lite rejects tabs and bad lines with a line number', () => {
  assert.throws(() => parseYamlLite('a:\n\tb: 1\n'), /line 2/);
  assert.throws(() => parseYamlLite('just text\n'), /line 1/);
});

test('check-inputs: missing required inputs fail, a complete set passes', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'plans'));
  const manifest = path.join(d, 'manifest.yaml');
  fs.writeFileSync(manifest, 'project:\n  levels: 1\nhouse_plan:\n  floor_plans:\n    - plans/l1.pdf\n  scale_note: "1/4 in = 1 ft"\nsite_plan:\n  file: plans/site.pdf\nstyle:\n  house_style: craftsman\n');
  let r = node([path.join(ROOT, 'scripts', 'check-inputs.mjs'), manifest]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /house plan: no floor plan found/);
  assert.match(r.stdout, /site plan: not found/);
  fs.writeFileSync(path.join(d, 'plans', 'l1.pdf'), 'x');
  fs.writeFileSync(path.join(d, 'plans', 'site.pdf'), 'x');
  r = node([path.join(ROOT, 'scripts', 'check-inputs.mjs'), manifest]);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /roof pitch: not given, using 6\/12/);
  assert.match(r.stdout, /photos: none/);
  fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace('house_style: craftsman', 'house_style: ""'));
  r = node([path.join(ROOT, 'scripts', 'check-inputs.mjs'), manifest]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /house style/);
});

test('queue: init, add, set, next, list', () => {
  const d = tmp();
  const env = { ...process.env, QUEUE: path.join(d, 'QUEUE.md') };
  const q = (...a) => node([path.join(ROOT, 'scripts', 'queue.mjs'), ...a], { env });
  assert.equal(q('init').status, 0);
  assert.equal(q('add', 'kitchen_wide', 'first', 'shot').status, 0);
  assert.equal(q('add', 'living_360').status, 0);
  assert.equal(q('add', 'kitchen_wide').status, 1, 'duplicate refused');
  assert.equal(q('next').stdout.trim(), 'kitchen_wide');
  assert.equal(q('set', 'kitchen_wide', 'landed', 'work/renders/k.png', 'peak 19.8 GB').status, 0);
  assert.equal(q('set', 'kitchen_wide', 'bogus').status, 1);
  assert.equal(q('next').stdout.trim(), 'living_360');
  const text = fs.readFileSync(env.QUEUE, 'utf8');
  assert.match(text, /\| kitchen_wide \| landed \| work\/renders\/k\.png \| .* \| \d+% \| peak 19\.8 GB \|/);
  assert.match(q('list').stdout, /landed\s+kitchen_wide/);
});

test('strip-exif removes metadata and keeps the image', async () => {
  const d = tmp();
  const f = path.join(d, 'photo.jpg');
  await sharp({ create: { width: 64, height: 32, channels: 3, background: '#88aacc' } })
    .withExif({ IFD0: { Copyright: 'someone', ImageDescription: 'test' } })
    .jpeg()
    .toFile(f);
  let r = node([path.join(ROOT, 'scripts', 'strip-exif.mjs'), '--check', d]);
  assert.equal(r.status, 1, 'metadata found before');
  r = node([path.join(ROOT, 'scripts', 'strip-exif.mjs'), d]);
  assert.equal(r.status, 0);
  r = node([path.join(ROOT, 'scripts', 'strip-exif.mjs'), '--check', d]);
  assert.equal(r.status, 0, r.stdout);
  const m = await sharp(f).metadata();
  assert.equal(m.width, 64);
  assert.equal(m.exif, undefined);
});

test('privacy-scan finds deny terms, keys and home paths, and passes a clean folder', () => {
  const d = tmp();
  const deny = path.join(d, 'deny.txt');
  fs.writeFileSync(deny, '# my words\nMaple Hollow Lane\n');
  fs.mkdirSync(path.join(d, 'site'));
  fs.writeFileSync(path.join(d, 'site', 'ok.md'), 'A coastal house with a porch.\n');
  let r = node([path.join(ROOT, 'scripts', 'privacy-scan.mjs'), path.join(d, 'site')], { env: { ...process.env, DENY_FILE: deny } });
  assert.equal(r.status, 0, r.stdout);
  fs.writeFileSync(path.join(d, 'site', 'bad.md'), 'Built on maple hollow lane.\nsee /Users/someone/Desktop/plan.pdf\n'); // privacy-scan:allow (test fixture)
  fs.writeFileSync(path.join(d, 'site', 'cfg.js'), 'const api_key = "abcd1234efgh5678ijkl";\n'); // gitleaks:allow privacy-scan:allow (fake test fixture)
  r = node([path.join(ROOT, 'scripts', 'privacy-scan.mjs'), path.join(d, 'site')], { env: { ...process.env, DENY_FILE: deny } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /bad\.md:1: deny term #1/);
  assert.doesNotMatch(r.stdout, /maple hollow/i, 'the term itself is never printed');
  assert.match(r.stdout, /bad\.md:2: macOS home path/);
  assert.match(r.stdout, /cfg\.js:1: API key assignment/);
});

test('upscale doubles a small image with lanczos', async () => {
  const d = tmp();
  const f = path.join(d, 'r.png');
  await sharp({ create: { width: 192, height: 108, channels: 3, background: '#ffffff' } }).png().toFile(f);
  execFileSync('node', [path.join(ROOT, 'scripts', 'upscale.mjs'), f, '--width', '256']);
  const m = await sharp(path.join(d, 'r-256.png')).metadata();
  assert.equal(m.width, 256);
  assert.equal(m.height, 144);
});
