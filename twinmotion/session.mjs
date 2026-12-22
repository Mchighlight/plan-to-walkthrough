// Twinmotion process control: quit, relaunch in the background, wait for the MCP server,
// open a project, check it is alive, and sample GPU memory.
// CLI:
//   node twinmotion/session.mjs restart <project.tm>   fresh Twinmotion with the project open
//   node twinmotion/session.mjs quit
//   node twinmotion/session.mjs alive                  exit 0 if Twinmotion runs and answers
//   node twinmotion/session.mjs mem [seconds]          print GPU memory once a second
// Env: TM_APP (path to Twinmotion.app / Twinmotion.exe).
// Why a fresh process per heavy job: GPU memory is not given back reliably between exports,
// and a crash mid-render is cheaper to recover from when nothing else was open (docs/lessons.md).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { init, call, reachable } from './tm.mjs';

const isMac = process.platform === 'darwin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Process names to look for. The editor's process name has changed between versions;
// add yours here if "alive" never finds it (Activity Monitor / Task Manager shows it).
const TM_PROCS = isMac ? ['TwinmotionCookedEditor', 'Twinmotion.app/Contents/MacOS'] : ['TwinmotionCookedEditor.exe', 'Twinmotion.exe'];
const CRASH_PROCS = isMac ? ['CrashReportClient'] : ['CrashReportClient.exe'];

export function findApp() {
  if (process.env.TM_APP) {
    return process.env.TM_APP;
  }
  const roots = isMac ? ['/Users/Shared/Epic Games', '/Applications'] : ['C:\\Program Files\\Epic Games'];
  for (const r of roots) {
    if (!fs.existsSync(r)) {
      continue;
    }
    const dirs = fs.readdirSync(r).filter((n) => /^Twinmotion/.test(n)).sort();
    for (const d of dirs.reverse()) {
      const p = isMac
        ? d.endsWith('.app') ? path.join(r, d) : path.join(r, d, 'Twinmotion.app')
        : path.join(r, d, 'Twinmotion.exe');
      if (fs.existsSync(p)) {
        return p;
      }
    }
  }
  throw new Error('Twinmotion not found; set TM_APP');
}

function pids(names) {
  const out = [];
  for (const n of names) {
    try {
      if (isMac) {
        out.push(...execFileSync('pgrep', ['-f', n], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number));
      } else {
        const csv = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${n}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
        for (const line of csv.split('\n')) {
          const m = line.match(/^"[^"]+","(\d+)"/);
          if (m) {
            out.push(Number(m[1]));
          }
        }
      }
    } catch {
      // none
    }
  }
  return [...new Set(out)].filter((p) => p !== process.pid);
}

function kill(pidList, force = false) {
  for (const p of pidList) {
    try {
      if (isMac) {
        process.kill(p, force ? 'SIGKILL' : 'SIGTERM');
      } else {
        execFileSync('taskkill', ['/PID', String(p), ...(force ? ['/F'] : [])], { stdio: 'ignore' });
      }
    } catch {
      // already gone
    }
  }
}

export function crashed() {
  return pids(CRASH_PROCS).length > 0;
}

// Alive = the process exists, no crash reporter is up, and the server answers.
export async function alive() {
  return pids(TM_PROCS).length > 0 && !crashed() && (await reachable());
}

export async function quit() {
  kill(pids(TM_PROCS));
  for (let i = 0; i < 30 && pids(TM_PROCS).length; i++) {
    await sleep(2000);
  }
  kill(pids(TM_PROCS), true);
  kill(pids(CRASH_PROCS), true);
  for (let i = 0; i < 20 && (await reachable()); i++) {
    await sleep(2000);
  }
  if (pids([...TM_PROCS, ...CRASH_PROCS]).length) {
    throw new Error('Twinmotion or its crash reporter is still running; close it by hand');
  }
}

// Quits any running copy, waits for memory to settle, launches in the background,
// waits for the MCP server, starts a session and opens the project.
export async function restart(project, { settleS = 30 } = {}) {
  if (!project || !fs.existsSync(project)) {
    throw new Error(`project not found: ${project}`);
  }
  await quit();
  await sleep(settleS * 1000);
  const app = findApp();
  if (isMac) {
    execFileSync('open', ['-g', '-a', app]);
  } else {
    spawn(app, [], { detached: true, stdio: 'ignore' }).unref();
  }
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    await sleep(5000);
    up = await reachable();
  }
  if (!up) {
    throw new Error('the MCP server never came up: is it turned on with "Start automatically"? (docs/twinmotion.md)');
  }
  await sleep(20000); // the server answers before the editor is ready for heavy calls
  await init();
  const r = await call('OpenProject', { filePath: path.resolve(project) }, { timeoutS: 900 });
  await sleep(15000);
  if (!(await alive())) {
    throw new Error('Twinmotion died while opening the project (GPU out of memory?)');
  }
  return r;
}

// GPU memory in GB. macOS: the GPU's "Alloc system memory" (Apple silicon shares system RAM).
// Windows/NVIDIA: nvidia-smi memory.used. Returns null if it can't be read.
export function gpuMemGB() {
  try {
    if (isMac) {
      const o = execFileSync('ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8' });
      const m = o.match(/"Alloc system memory"=(\d+)/);
      return m ? Number(m[1]) / 1073741824 : null;
    }
    const o = execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], { encoding: 'utf8' });
    return Number(o.split('\n')[0]) / 1024;
  } catch {
    return null;
  }
}

// Samples GPU memory every second until stop() is called; returns { stop(): peakGB }.
export function memWatch(logFile = null) {
  let peak = 0;
  const t = setInterval(() => {
    const g = gpuMemGB();
    if (g != null) {
      peak = Math.max(peak, g);
      if (logFile) {
        fs.appendFileSync(logFile, `${new Date().toISOString()} ${g.toFixed(2)}\n`);
      }
    }
  }, 1000);
  return {
    stop() {
      clearInterval(t);
      return peak;
    },
  };
}

if (process.argv[1]?.endsWith('session.mjs')) {
  const [cmd, a] = process.argv.slice(2);
  try {
    if (cmd === 'restart') {
      console.log(JSON.stringify(await restart(a)));
      console.log('TM_ALIVE');
    } else if (cmd === 'quit') {
      await quit();
      console.log('TM_CLOSED');
    } else if (cmd === 'alive') {
      const ok = await alive();
      console.log(ok ? 'TM_ALIVE' : 'TM_DEAD');
      process.exit(ok ? 0 : 1);
    } else if (cmd === 'mem') {
      const n = Number(a || 10);
      for (let i = 0; i < n; i++) {
        const g = gpuMemGB();
        console.log(g == null ? 'n/a' : g.toFixed(2) + ' GB');
        await sleep(1000);
      }
    } else {
      console.log('usage: session.mjs restart <project.tm> | quit | alive | mem [seconds]');
      process.exit(cmd ? 1 : 0);
    }
  } catch (err) {
    console.error('ERROR ' + err.message);
    process.exit(2);
  }
}
