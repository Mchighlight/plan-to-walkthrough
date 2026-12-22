import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const has = (b) => spawnSync(b, ['-version']).status === 0;

test('join-video normalizes mixed segments and cross-fades them', { skip: !(has('ffmpeg') && has('ffprobe')) && 'ffmpeg not installed' }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-'));
  const seg = (name, size, rate) => {
    const f = path.join(d, name);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=${rate}:duration=2`, '-pix_fmt', 'yuv420p', f]);
    return f;
  };
  const a = seg('a.mp4', '320x240', 25);
  const b = seg('b.mp4', '640x360', 30);
  const c = seg('c.mp4', '480x480', 24);
  const out = path.join(d, 'out.mp4');
  const r = spawnSync('node', [path.join(ROOT, 'scripts', 'join-video.mjs'), '--out', out, '--width', '640', '--height', '360', '--fade', '0.5', '--min', '1', '--max', '10', a, b, c], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,r_frame_rate:format=duration', '-of', 'json', out], { encoding: 'utf8' }));
  assert.equal(probe.streams[0].width, 640);
  assert.equal(probe.streams[0].height, 360);
  assert.equal(probe.streams[0].r_frame_rate, '30/1');
  assert.ok(Math.abs(Number(probe.format.duration) - 5) < 0.2, `duration ${probe.format.duration}, want ~5 (3x2 s - 2x0.5 s)`);
  const strict = spawnSync('node', [path.join(ROOT, 'scripts', 'join-video.mjs'), '--out', out, '--width', '640', '--height', '360', '--strict', a, b], { encoding: 'utf8' });
  assert.equal(strict.status, 1, 'too short for the default 60-120 s window with --strict');
  fs.rmSync(d, { recursive: true, force: true });
});
