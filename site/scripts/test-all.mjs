// One command for a fresh clone: demo content -> ingest -> model check -> build ->
// privacy check -> preview server -> Playwright tests (bundled Chromium) -> stop server.
// Usage: npm run test:all   (needs ffmpeg for the demo video; set SKIP_DEMO=1 to test your own content)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadConfig } from './lib.mjs';

const cfg = loadConfig();
const port = Number(process.env.PORT || cfg.port || 18790);
const run = (cmd, args, env = {}) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
};

if (!process.env.SKIP_DEMO) {
  run('node', ['scripts/make-demo.mjs']);
  run('node', ['scripts/ingest.mjs', '--sources', 'demo-content/sources.json', '--force']);
  // The model step on the demo GLB, written to a temp folder so walk mode keeps the preview house.
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'model-check-'));
  run('node', ['scripts/model.mjs', 'demo-content/model/demo-house.glb'], { MODEL_OUT: tmp });
  const made = await fs.readdir(tmp);
  if (!made.includes('house.glb') || !made.includes('house-mobile.glb')) {
    console.error('model step did not write house.glb + house-mobile.glb');
    process.exit(1);
  }
  await fs.rm(tmp, { recursive: true, force: true });
}
run('npx', ['vite', 'build']);
run('node', ['scripts/privacy-check.mjs']);

console.log(`\nstarting preview server on 127.0.0.1:${port}`);
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
let code = 1;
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
    run('node', ['scripts/shots.mjs'], { PORT: String(port) });
    code = 0;
  } catch {
    code = 1;
  }
} finally {
  server.kill();
}
process.exit(code);
