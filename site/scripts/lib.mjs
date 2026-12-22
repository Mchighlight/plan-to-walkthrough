// Shared helpers: site config, render source map and the deny list.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export function loadConfig() {
  const file = process.env.SITE_CONFIG || path.join(ROOT, 'site.config.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// The source map says which render file becomes which still, 360, video or model.
// Order: --sources <file> argument, SOURCES env, then "sources" in site.config.json.
export function loadSources(cfg = loadConfig()) {
  const i = process.argv.indexOf('--sources');
  const rel = i > 0 ? process.argv[i + 1] : process.env.SOURCES || cfg.sources || 'content/sources.json';
  const file = path.resolve(ROOT, rel);
  if (!fs.existsSync(file)) {
    console.error(`No source map at ${path.relative(ROOT, file)}.`);
    console.error('Copy content/sources.example.json to content/sources.json and point it at your renders,');
    console.error('or run "npm run demo" to build demo content first.');
    process.exit(2);
  }
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  // renderRoot is relative to the source map file unless absolute.
  const base = path.resolve(path.dirname(file), map.renderRoot || '.');
  map.resolve = (p) => (path.isAbsolute(p) ? p : path.join(base, p));
  return map;
}

// Words that must never ship: built-in defaults plus your own list in .private/deny.txt
// (git-ignored). Put your street, town, family names, builder, plan name, etc. there.
export function loadDeny() {
  const terms = ['password', 'api_key', 'apikey', 'secret_key', 'BEGIN PRIVATE KEY', '/Users/', 'C:\\Users\\', '/home/'];
  const file = process.env.DENY_FILE || path.join(ROOT, '.private', 'deny.txt');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const t = line.trim();
      if (t && !t.startsWith('#')) {
        terms.push(t);
      }
    }
  }
  return terms.map((t) => t.toLowerCase());
}
