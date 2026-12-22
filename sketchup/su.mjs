// Drive SketchUp through sketchup/watcher.rb: launch it with the watcher, run queued Ruby
// scripts and wait for their log, check status, quit.
// Usage:
//   node sketchup/su.mjs launch <model.skp>     start SketchUp with the watcher and open the model
//   node sketchup/su.mjs run <script.rb> [--timeout 300]
//   node sketchup/su.mjs status
//   node sketchup/su.mjs quit [--no-save]
// Env: SU_APP (path to SketchUp.app or SketchUp.exe), SU_QUEUE (queue folder; default work/su-queue).
// Notes:
// - On macOS, never "open" a SketchUp that is not running without the watcher arguments:
//   it starts without the watcher and scripts are never picked up. "launch" handles this.
// - Close SketchUp before heavy Twinmotion renders: both share GPU memory.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const QUEUE = path.resolve(process.env.SU_QUEUE || path.join(ROOT, 'work', 'su-queue'));
const WATCHER = path.join(ROOT, 'sketchup', 'watcher.rb');
const ALIVE = path.join(QUEUE, 'watcher.alive');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isMac = process.platform === 'darwin';

function findApp() {
  if (process.env.SU_APP) {
    return process.env.SU_APP;
  }
  const dirs = isMac ? ['/Applications'] : ['C:\\Program Files\\SketchUp'];
  for (const d of dirs) {
    if (!fs.existsSync(d)) {
      continue;
    }
    const hits = fs.readdirSync(d).filter((n) => /^SketchUp 20\d\d$/.test(n)).sort();
    if (hits.length) {
      const last = path.join(d, hits[hits.length - 1]);
      return isMac ? path.join(last, 'SketchUp.app') : path.join(last, 'SketchUp.exe');
    }
  }
  throw new Error('SketchUp not found; set SU_APP to the app path');
}

function running() {
  try {
    if (isMac) {
      execFileSync('pgrep', ['-f', 'SketchUp.app/Contents/MacOS/SketchUp'], { stdio: 'ignore' });
      return true;
    }
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq SketchUp.exe', '/NH'], { encoding: 'utf8' });
    return /SketchUp\.exe/i.test(out);
  } catch {
    return false;
  }
}

function watcherAge() {
  try {
    return Date.now() / 1000 - Number(fs.readFileSync(ALIVE, 'utf8'));
  } catch {
    return Infinity;
  }
}

function nextId() {
  fs.mkdirSync(QUEUE, { recursive: true });
  const ids = fs.readdirSync(QUEUE).map((f) => Number((f.match(/^a(\d+)\./) || [])[1] || 0));
  return 'a' + (Math.max(0, ...ids) + 1);
}

// Queues a script (replacing __LOG__ with a log path), waits for "done" or an error file.
async function runScript(source, timeoutS = 300) {
  if (watcherAge() > 15) {
    throw new Error('the watcher is not answering: is SketchUp open with the watcher? (node sketchup/su.mjs launch <model>)');
  }
  const id = nextId();
  const log = path.join(QUEUE, `${id}.log`);
  const err = path.join(QUEUE, `${id}.done.err`);
  const body = source.replaceAll('__LOG__', log.replaceAll('\\', '/'));
  fs.writeFileSync(path.join(QUEUE, `${id}.rb.tmp`), body);
  fs.renameSync(path.join(QUEUE, `${id}.rb.tmp`), path.join(QUEUE, `${id}.rb`)); // appear whole
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutS * 1000) {
    if (fs.existsSync(err)) {
      const text = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') + fs.readFileSync(err, 'utf8');
      return { ok: false, id, text };
    }
    if (fs.existsSync(log)) {
      const text = fs.readFileSync(log, 'utf8');
      if (/(^|\n)done\s*$/.test(text)) {
        return { ok: !/(^|\n)ERROR/.test(text), id, text };
      }
    }
    await sleep(1000);
  }
  return { ok: false, id, text: `timeout after ${timeoutS} s (the script may still be running; check ${log})` };
}

async function launch(model) {
  if (!model || !fs.existsSync(model)) {
    throw new Error('give the path of an existing .skp file');
  }
  fs.mkdirSync(QUEUE, { recursive: true });
  if (running() && watcherAge() < 15) {
    console.log('SketchUp is already running with the watcher; opening the model through it');
    const r = await runScript(`Sketchup.open_file(${JSON.stringify(path.resolve(model))})\nFile.write('__LOG__', "opened\\ndone\\n")\n`, 120);
    console.log(r.text.trim());
    return;
  }
  if (running()) {
    throw new Error('SketchUp is running WITHOUT the watcher. Save your work and quit it, then launch again.');
  }
  const app = findApp();
  const env = { ...process.env, SU_QUEUE: QUEUE };
  if (isMac) {
    execFileSync('open', ['-n', '-a', app, path.resolve(model), '--args', '-RubyStartup', WATCHER], { env });
  } else {
    spawn(app, ['-RubyStartup', WATCHER, path.resolve(model)], { env, detached: true, stdio: 'ignore' }).unref();
  }
  for (let i = 0; i < 120; i++) {
    await sleep(2000);
    if (watcherAge() < 10) {
      const r = await runScript("File.write('__LOG__', \"model=#{Sketchup.active_model.path}\\ndone\\n\")", 60);
      console.log(r.text.split('\n')[0]);
      if (r.text.includes(path.basename(model))) {
        console.log('SU_OPEN');
        return;
      }
      console.log('Watcher is up but the model is not open yet (Welcome window?). Opening it through the watcher.');
      const r2 = await runScript(`Sketchup.open_file(${JSON.stringify(path.resolve(model))})\nFile.write('__LOG__', "opened\\ndone\\n")\n`, 120);
      console.log(r2.text.trim());
      return;
    }
  }
  throw new Error('SketchUp started but the watcher never answered. Check Extensions > Developer > Ruby Console for errors, and that the license/sign-in window is not waiting for the person.');
}

const [cmd, arg, ...rest] = process.argv.slice(2);
const ti = rest.indexOf('--timeout');
const timeout = ti >= 0 ? Number(rest[ti + 1]) : 300;
try {
  if (cmd === 'launch') {
    await launch(arg);
  } else if (cmd === 'run') {
    const r = await runScript(fs.readFileSync(arg, 'utf8'), timeout);
    console.log(`== ${r.id} ${r.ok ? 'OK' : 'FAILED'}\n${r.text.trim()}`);
    process.exit(r.ok ? 0 : 1);
  } else if (cmd === 'status') {
    const age = watcherAge();
    console.log(`SketchUp running: ${running()}; watcher last seen: ${Number.isFinite(age) ? Math.round(age) + ' s ago' : 'never'}; queue: ${QUEUE}`);
  } else if (cmd === 'quit') {
    const save = !(arg === '--no-save' || rest.includes('--no-save'));
    const r = await runScript(`m = Sketchup.active_model\n${save ? 'm.save if m.modified? && m.path != ""\n' : ''}File.write('__LOG__', "quitting\\ndone\\n")\nUI.start_timer(1, false) { Sketchup.quit }\n`, 60);
    console.log(r.text.trim());
    for (let i = 0; i < 30 && running(); i++) {
      await sleep(2000);
    }
    console.log(running() ? 'SU_STILL_OPEN (a dialog may be waiting for the person)' : 'SU_CLOSED');
  } else {
    console.log('usage: su.mjs launch <model.skp> | run <script.rb> [--timeout s] | status | quit [--no-save]');
    process.exit(cmd ? 1 : 0);
  }
} catch (err) {
  console.error('ERROR ' + err.message);
  process.exit(2);
}
