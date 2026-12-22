// The render queue: one row per shot in work/QUEUE.md, so work resumes from the file after
// any crash, never from memory. States: pending, rendering, landed, done, failed, parked.
// Usage:
//   node scripts/queue.mjs init                       create work/QUEUE.md from templates/QUEUE.md
//   node scripts/queue.mjs add <shot> [note]          add a pending row
//   node scripts/queue.mjs set <shot> <state> [output] [note]
//   node scripts/queue.mjs next                       print the first pending shot (exit 1 if none)
//   node scripts/queue.mjs list
// QUEUE env var points at another file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.resolve(process.env.QUEUE || path.join(ROOT, 'work', 'QUEUE.md'));
const STATES = ['pending', 'rendering', 'landed', 'done', 'failed', 'parked', 'cancelled'];
const HEAD = '| shot | state | output | updated | mem free | note |';

function memFree() {
  try {
    if (process.platform === 'darwin') {
      const out = execFileSync('memory_pressure', { encoding: 'utf8' });
      const m = out.match(/free percentage:\s*(\d+)%/);
      return m ? m[1] + '%' : '';
    }
  } catch {
    // fall through
  }
  return Math.round((os.freemem() / os.totalmem()) * 100) + '%';
}
function now() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function read() {
  if (!fs.existsSync(FILE)) {
    console.error(`No queue at ${FILE}. Run: node scripts/queue.mjs init`);
    process.exit(2);
  }
  return fs.readFileSync(FILE, 'utf8').split('\n');
}
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
function rows(lines) {
  const start = lines.indexOf(HEAD);
  const out = [];
  for (let i = start + 2; start >= 0 && i < lines.length && lines[i].startsWith('|'); i++) {
    const c = lines[i].split('|').slice(1, -1).map((x) => x.trim());
    out.push({ i, shot: c[0], state: c[1], output: c[2], updated: c[3], mem: c[4], note: c[5] });
  }
  return { start, out };
}
const fmt = (r) => `| ${cell(r.shot)} | ${cell(r.state)} | ${cell(r.output)} | ${cell(r.updated)} | ${cell(r.mem)} | ${cell(r.note)} |`;

const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'init') {
  if (fs.existsSync(FILE)) {
    console.log(`${FILE} already exists; left as is.`);
    process.exit(0);
  }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'templates', 'QUEUE.md'), FILE);
  console.log(`created ${FILE}`);
} else if (cmd === 'add') {
  const lines = read();
  const { start, out } = rows(lines);
  if (out.some((r) => r.shot === a[0])) {
    console.error(`shot ${a[0]} is already in the queue`);
    process.exit(1);
  }
  const at = out.length ? out[out.length - 1].i + 1 : start + 2;
  lines.splice(at, 0, fmt({ shot: a[0], state: 'pending', output: '', updated: now(), mem: memFree(), note: a.slice(1).join(' ') }));
  fs.writeFileSync(FILE, lines.join('\n'));
} else if (cmd === 'set') {
  const [shot, state, output, ...note] = a;
  if (!STATES.includes(state)) {
    console.error(`state must be one of: ${STATES.join(', ')}`);
    process.exit(1);
  }
  const lines = read();
  const r = rows(lines).out.find((x) => x.shot === shot);
  if (!r) {
    console.error(`no shot ${shot} in the queue`);
    process.exit(1);
  }
  Object.assign(r, { state, updated: now(), mem: memFree() });
  if (output) {
    r.output = output;
  }
  if (note.length) {
    r.note = note.join(' ');
  }
  lines[r.i] = fmt(r);
  fs.writeFileSync(FILE, lines.join('\n'));
} else if (cmd === 'next') {
  const r = rows(read()).out.find((x) => x.state === 'pending');
  if (!r) {
    process.exit(1);
  }
  console.log(r.shot);
} else if (cmd === 'list') {
  for (const r of rows(read()).out) {
    console.log(`${r.state.padEnd(10)} ${r.shot}${r.output ? '  -> ' + r.output : ''}`);
  }
} else {
  console.log('usage: queue.mjs init | add <shot> [note] | set <shot> <state> [output] [note] | next | list');
  process.exit(cmd ? 1 : 0);
}
