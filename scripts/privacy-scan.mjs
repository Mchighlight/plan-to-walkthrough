// Privacy scan before you commit, push or publish anything.
// - Every text file: your deny terms (street, town, family names, builder, plan name, site URL...)
//   from .private/deny.txt (git-ignored) or DENY_FILE, plus built-in patterns for keys and home paths.
// - Every image: no EXIF/GPS/XMP/IPTC/ICC metadata or PNG text chunks.
// Usage: node scripts/privacy-scan.mjs [folder]    (default: the files git tracks or would add)
// Exit 1 on any finding.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const target = process.argv[2] ? path.resolve(process.argv[2]) : null;
const denyFile = process.env.DENY_FILE || path.join(ROOT, '.private', 'deny.txt');
const terms = fs.existsSync(denyFile)
  ? fs.readFileSync(denyFile, 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))
  : [];
const PATTERNS = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Slack token', /\bxox[abpors]-[A-Za-z0-9-]{10,}/],
  ['API key assignment', /\b(api[_-]?key|secret|token|password)\b\s*[:=]\s*["'][^"'\s]{12,}["']/i],
  ['macOS home path', /\/Users\/(?!Shared\b|<|\$|you\b|name\b|USER\b)[A-Za-z0-9._-]+\//],
  ['Windows home path', /[A-Z]:\\Users\\(?!Public\b|<|%|you\b|name\b)[A-Za-z0-9._-]+\\/],
  ['Linux home path', /\/home\/(?!<|\$|you\b|user\b)[a-z0-9._-]+\//],
  ['email address', /\b[A-Za-z0-9._%+-]+@(?!example\.(com|org)\b|users\.noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
];
const TEXT = new Set(['.md', '.txt', '.json', '.yaml', '.yml', '.js', '.mjs', '.cjs', '.ts', '.html', '.css', '.svg', '.rb', '.sh', '.ps1', '.py', '.toml', '.webmanifest', '.csv', '']);
const IMG = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'test-output', '.private']);

function listFiles() {
  if (!target) {
    const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
    return out.split('\n').filter(Boolean).map((f) => path.join(ROOT, f));
  }
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) {
        continue;
      }
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        walk(p);
      } else {
        files.push(p);
      }
    }
  };
  walk(target);
  return files;
}

const findings = [];
const self = path.join(ROOT, 'scripts', 'privacy-scan.mjs');
const files = listFiles().filter((f) => fs.existsSync(f));
for (const f of files) {
  const rel = path.relative(ROOT, f);
  const ext = path.extname(f).toLowerCase();
  const low = rel.toLowerCase();
  for (const t of terms) {
    if (low.includes(t.toLowerCase())) {
      findings.push(`${rel}: file name contains a deny term`);
    }
  }
  if (TEXT.has(ext) && fs.statSync(f).size < 5_000_000) {
    const text = fs.readFileSync(f, 'utf8');
    const lowText = text.toLowerCase();
    for (const t of terms) {
      const i = lowText.indexOf(t.toLowerCase());
      if (i >= 0) {
        const line = text.slice(0, i).split('\n').length;
        findings.push(`${rel}:${line}: deny term #${terms.indexOf(t) + 1}`); // the term itself is not printed
      }
    }
    if (f !== self) {
      // A line marked "privacy-scan:allow" (test fixtures) is skipped for the patterns, not for deny terms.
      const lines = text.split('\n');
      lines.forEach((ln, i) => {
        if (ln.includes('privacy-scan:allow')) {
          return;
        }
        for (const [name, re] of PATTERNS) {
          if (re.test(ln)) {
            findings.push(`${rel}:${i + 1}: ${name}`);
          }
        }
      });
    }
  } else if (IMG.has(ext)) {
    const m = await sharp(f).metadata();
    const kinds = ['exif', 'xmp', 'iptc', 'icc'].filter((k) => m[k]);
    if (ext === '.png') {
      const buf = fs.readFileSync(f);
      for (const c of ['tEXt', 'iTXt', 'zTXt', 'eXIf']) {
        if (buf.includes(Buffer.from(c))) {
          kinds.push(c);
        }
      }
    }
    if (kinds.length) {
      findings.push(`${rel}: image metadata (${kinds.join(', ')}); run scripts/strip-exif.mjs`);
    }
  } else if (['.env', '.pem', '.key', '.p12', '.pfx'].includes(ext) || path.basename(f).startsWith('.env')) {
    findings.push(`${rel}: secret-type file should not be here`);
  }
}
if (findings.length) {
  console.log(`PRIVACY SCAN FAILED: ${findings.length} finding(s) in ${files.length} files`);
  for (const x of findings) {
    console.log('  - ' + x);
  }
  process.exit(1);
}
console.log(`privacy scan OK: ${files.length} files, ${terms.length} deny terms, ${PATTERNS.length} patterns`);
