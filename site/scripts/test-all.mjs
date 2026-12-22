// One command for a fresh clone, in two passes:
//  1. demo content without a model -> ingest -> build -> privacy check -> Playwright (scripts/shots.mjs)
//  2. demo with the two-floor demo model -> model step (split + budget gate) -> ingest -> build ->
//     privacy check (with the size cap) -> Playwright for the 3D tour and free walk (scripts/shots-model.mjs)
// Playwright uses its bundled Chromium.
// Usage: npm run test:all   (needs ffmpeg for the demo video; set SKIP_DEMO=1 to test your own content)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadConfig } from './lib.mjs';

const cfg = loadConfig();
const port = Number(process.env.PORT || cfg.port || 18790);
const run = (cmd, args, env = {}) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
};

async function serveAndTest(script) {
  console.log(`\nstarting preview server on 127.0.0.1:${port}`);
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/`);
        if (r.ok) {
          break;
        }
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    try {
      run('node', [script], { PORT: String(port) });
      return true;
    } catch {
      return false;
    }
  } finally {
    server.kill();
    await new Promise((r) => setTimeout(r, 500));
  }
}

if (process.env.SKIP_DEMO) {
  // Your own content: build, check, test whatever the site has.
  run('npx', ['vite', 'build']);
  run('node', ['scripts/privacy-check.mjs']);
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'public/media/site.json'), 'utf8'));
  let ok = await serveAndTest('scripts/shots.mjs');
  if (site.model) {
    ok = (await serveAndTest('scripts/shots-model.mjs')) && ok;
  }
  process.exit(ok ? 0 : 1);
}

// Pass 1: demo without a model (Start opens the 360 viewer).
run('node', ['scripts/make-demo.mjs']);
run('node', ['scripts/ingest.mjs', '--sources', 'demo-content/sources.json', '--force']);
run('npx', ['vite', 'build']);
run('node', ['scripts/privacy-check.mjs']);
const pass1 = await serveAndTest('scripts/shots.mjs');

// Pass 2: demo with the two-floor demo model: model step (split, budgets), 3D tour, free walk.
run('node', ['scripts/make-demo.mjs', '--with-model']);
run('node', ['scripts/model.mjs', 'demo-content/model/demo-house.glb']);
const made = await fs.readdir(path.join(ROOT, 'public/media/model'));
if (!made.includes('model.json') || !made.includes('shell.glb') || !made.includes('shell-mobile.glb')) {
  console.error('model step did not write model.json + shell.glb + shell-mobile.glb');
  process.exit(1);
}
run('node', ['scripts/ingest.mjs', '--sources', 'demo-content/sources.json', '--force']);
run('npx', ['vite', 'build']);
run('node', ['scripts/privacy-check.mjs']);
const pass2 = await serveAndTest('scripts/shots-model.mjs');
console.log(`\npass 1 (no model): ${pass1 ? 'OK' : 'FAILED'}; pass 2 (with model): ${pass2 ? 'OK' : 'FAILED'}`);
process.exit(pass1 && pass2 ? 0 : 1);
