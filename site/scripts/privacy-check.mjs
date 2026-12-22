// Scans the built site (dist/) before anything is shared:
// - file names and text/JSON/GLB contents against the deny list (.private/deny.txt + built-ins)
// - images must carry no EXIF / XMP / IPTC / ICC metadata
// - videos must carry no metadata tags beyond the encoder defaults
// Exit code 1 on any finding.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

import { ROOT, loadDeny, loadConfig } from './lib.mjs';

const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const deny = loadDeny();

const findings = [];
let files = 0;

async function walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walk(p);
    } else {
      files++;
      await checkFile(p);
    }
  }
}

function scanText(rel, text) {
  const low = text.toLowerCase();
  for (const term of deny) {
    const i = low.indexOf(term);
    if (i >= 0) {
      findings.push(`${rel}: contains "${term}" near "${text.slice(Math.max(0, i - 30), i + 40).replace(/\s+/g, ' ')}"`);
    }
  }
}

async function checkFile(p) {
  const rel = path.relative(DIST, p);
  scanText(`name ${rel}`, rel);
  const ext = path.extname(p).toLowerCase();
  if (['.html', '.js', '.css', '.json', '.webmanifest', '.txt', '.svg', '.map'].includes(ext)) {
    scanText(rel, await fs.readFile(p, 'utf8'));
  } else if (['.webp', '.jpg', '.jpeg', '.png', '.avif'].includes(ext)) {
    const m = await sharp(p).metadata();
    const has = ['exif', 'xmp', 'iptc', 'icc', 'tifftagPhotoshop'].filter((k) => m[k]);
    if (has.length) {
      findings.push(`${rel}: image metadata present (${has.join(', ')})`);
    }
    if (ext === '.png') {
      // PNG text chunks (tEXt/iTXt/zTXt) can hold software names or paths.
      const buf = await fs.readFile(p);
      for (const chunk of ['tEXt', 'iTXt', 'zTXt', 'eXIf']) {
        if (buf.includes(Buffer.from(chunk))) {
          findings.push(`${rel}: PNG ${chunk} chunk present`);
        }
      }
    }
  } else if (ext === '.mp4' || ext === '.webm') {
    const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', p]).toString();
    const tags = JSON.parse(out);
    const all = JSON.stringify(tags).toLowerCase();
    scanText(rel, all);
    const keys = new Set();
    for (const s of [tags.format, ...(tags.streams || [])]) {
      for (const k of Object.keys(s?.tags || {})) {
        keys.add(k.toLowerCase());
      }
    }
    const allowed = new Set(['major_brand', 'minor_version', 'compatible_brands', 'encoder', 'handler_name', 'vendor_id', 'language']);
    const extra = [...keys].filter((k) => !allowed.has(k));
    if (extra.length) {
      findings.push(`${rel}: video tags ${extra.join(', ')}`);
    }
  } else if (ext === '.glb') {
    const buf = await fs.readFile(p);
    const jsonLen = buf.readUInt32LE(12);
    const json = buf.subarray(20, 20 + jsonLen).toString('utf8');
    scanText(rel, json);
  }
}

await walk(DIST);

// Size gate: the 3D tour model must stay inside the budgets (site.config.json model.budgets).
try {
  const m = JSON.parse(await fs.readFile(path.join(DIST, 'media', 'model', 'model.json'), 'utf8'));
  const cfgB = loadConfig().model?.budgets || {};
  const caps = { desktop: cfgB.desktop?.capMB ?? 40, phone: cfgB.phone?.capMB ?? 15 };
  const desk = m.parts.reduce((a, p) => a + p.bytes, 0) / 1048576;
  const phone = m.parts.reduce((a, p) => a + (p.mobileBytes || p.bytes), 0) / 1048576;
  if (desk > caps.desktop) {
    findings.push(`model: desktop files ${desk.toFixed(1)} MB over the ${caps.desktop} MB cap`);
  }
  if (phone > caps.phone) {
    findings.push(`model: phone files ${phone.toFixed(1)} MB over the ${caps.phone} MB cap`);
  }
  console.log(`model size: desktop ${desk.toFixed(1)} MB (cap ${caps.desktop}), phone ${phone.toFixed(1)} MB (cap ${caps.phone})`);
} catch {
  // no model in this build
}
if (findings.length) {
  console.log(`PRIVACY CHECK FAILED (${findings.length}) in ${files} files:`);
  for (const f of findings) {
    console.log('  - ' + f);
  }
  process.exit(1);
}
console.log(`privacy check OK: ${files} files, ${deny.length} deny terms, no image/video metadata`);
