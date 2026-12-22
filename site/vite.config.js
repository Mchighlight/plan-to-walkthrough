import { defineConfig } from 'vite';
import fs from 'node:fs';

// Everything visitor-facing comes from site.config.json and public/media/site.json
// (written by "npm run ingest"). SITE_URL (with trailing slash) is set at deploy
// time so share previews get absolute URLs.
const cfg = JSON.parse(fs.readFileSync(new URL('./site.config.json', import.meta.url), 'utf8'));
const siteUrl = process.env.SITE_URL || '';
const port = Number(process.env.PORT || cfg.port || 18790);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function heroValues() {
  const file = new URL('./public/media/site.json', import.meta.url);
  if (!fs.existsSync(file)) {
    throw new Error('public/media/site.json is missing: run "npm run ingest" (or "npm run demo") first.');
  }
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const hero = site.stills.find((s) => s.hero) || site.stills[0];
  if (!hero) {
    throw new Error('No stills in public/media/site.json: add at least one still to your source map.');
  }
  const widths = Object.keys(hero.files).map(Number).sort((a, b) => a - b);
  const pick = widths.find((w) => w >= 1280) || widths[widths.length - 1];
  const set = (list) => list.map((w) => `${hero.files[w]} ${w}w`).join(', ');
  return {
    HERO_1280: hero.files[pick],
    HERO_SRCSET: set(widths),
    HERO_SRCSET_SMALL: set(widths.filter((w) => w <= 1920)),
  };
}

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'site-config',
      transformIndexHtml(html) {
        const values = {
          TITLE: esc(cfg.title),
          SHORT_NAME: esc(cfg.shortName || cfg.title),
          DESCRIPTION: esc(cfg.description),
          EYEBROW: esc(cfg.eyebrow),
          HEADLINE: esc(cfg.headline),
          LEDE: esc(cfg.lede),
          HERO_ALT: esc(cfg.heroAlt || 'The house'),
          INK: esc(cfg.colors?.ink || '#1d3557'),
          ACCENT: esc(cfg.colors?.accent || '#cfe3f0'),
          PAPER: esc(cfg.colors?.paper || '#f6f2ea'),
          ROBOTS: cfg.noindex === false ? '' : '<meta name="robots" content="noindex">',
          SITE_URL: esc(siteUrl),
          ...heroValues(),
        };
        return html.replace(/%([A-Z_0-9]+)%/g, (m, k) => (k in values ? values[k] : m));
      },
    },
  ],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  server: { port, strictPort: true, host: '127.0.0.1' },
  preview: { port, strictPort: true, host: '127.0.0.1' },
});
