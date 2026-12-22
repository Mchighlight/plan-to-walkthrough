// Builds public/media/ from your source map (content/sources.json, or --sources <file>).
// Also writes public/manifest.webmanifest and app icons from site.config.json + the hero still.
// Every output gets a neutral file name; sharp drops EXIF/XMP/ICC by default
// (we never call withMetadata), ffmpeg is run with -map_metadata -1.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { ROOT, loadConfig, loadSources } from './lib.mjs';

const site_cfg = loadConfig();
const ROOMS = site_cfg.rooms;
const OUT = path.join(ROOT, 'public', 'media');
const cfg = loadSources(site_cfg);
const src = (p) => cfg.resolve(p);
const STILL_WIDTHS = [640, 1280, 1920, 3840];
const force = process.argv.includes('--force');

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function newer(out, input) {
  if (force || !(await exists(out))) {
    return true;
  }
  const [a, b] = await Promise.all([fs.stat(out), fs.stat(input)]);
  return b.mtimeMs > a.mtimeMs;
}

async function writeImage(input, out, opts) {
  if (!(await newer(out, input))) {
    return;
  }
  let img = sharp(input, { limitInputPixels: false });
  if (opts.resize) {
    img = img.resize(opts.resize);
  }
  if (opts.format === 'jpeg') {
    img = img.jpeg({ quality: opts.quality || 82, mozjpeg: true });
  } else if (opts.format === 'png') {
    img = img.png({ compressionLevel: 9 });
  } else {
    img = img.webp({ quality: opts.quality || 80, effort: 5 });
  }
  await img.toFile(out);
}

// ---------- stills ----------
async function stills() {
  const dir = path.join(OUT, 'stills');
  await fs.mkdir(dir, { recursive: true });
  const list = [];
  for (const s of cfg.stills) {
    const input = src(s.src);
    const meta = await sharp(input).metadata();
    const files = {};
    // Standard widths up to the source size, plus the source's own width when it falls
    // between them (e.g. a 2560 render), so big screens get full detail without upscaling.
    const widths = STILL_WIDTHS.filter((w) => w <= meta.width);
    if (meta.width < STILL_WIDTHS[STILL_WIDTHS.length - 1] && !widths.includes(meta.width)) {
      widths.push(meta.width);
    }
    for (const w of widths) {
      const name = `${s.id}-${w}.webp`;
      await writeImage(input, path.join(dir, name), { resize: { width: w }, quality: w >= 3840 ? 82 : 78 });
      files[w] = `media/stills/${name}`;
    }
    list.push({
      id: s.id,
      caption: s.caption,
      width: meta.width,
      height: meta.height,
      files,
      kind: s.kind || 'exterior',
      hero: !!s.hero,
    });
    if (s.hero) {
      await hero(input);
    }
  }
  if (list.length && !list.some((s) => s.hero)) {
    list[0].hero = true;
    await hero(src(cfg.stills[0].src));
  }
  return list;
}

async function hero(input) {
  const dir = path.join(OUT, 'share');
  await fs.mkdir(dir, { recursive: true });
  // Share preview (Open Graph wants JPEG/PNG, 1200x630).
  await writeImage(input, path.join(dir, 'preview.jpg'), { resize: { width: 1200, height: 630, fit: 'cover' }, format: 'jpeg', quality: 84 });
  // Tiny blurred placeholder for the landing page while the hero loads.
  await writeImage(input, path.join(dir, 'hero-blur.webp'), { resize: { width: 48 }, quality: 50 });
  // App icons: square crop around the house.
  const icons = path.join(ROOT, 'public', 'icons');
  await fs.mkdir(icons, { recursive: true });
  const meta = await sharp(input).metadata();
  const side = Math.round(meta.height * 0.78);
  const left = Math.round(meta.width * 0.5 - side * 0.52);
  const top = Math.round(meta.height * 0.06);
  const square = await sharp(input).extract({ left, top, width: side, height: side }).toBuffer();
  for (const sz of [180, 192, 512]) {
    await sharp(square).resize(sz, sz).png({ compressionLevel: 9 }).toFile(path.join(icons, `icon-${sz}.png`));
  }
  // Maskable: content inside the inner 80% safe zone.
  const inner = await sharp(square).resize(410, 410).toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 3, background: site_cfg.colors?.accent || '#cfe3f0' } })
    .composite([{ input: inner, left: 51, top: 51 }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(icons, 'icon-maskable-512.png'));
}

// ---------- 360 panoramas ----------
const INK = site_cfg.colors?.ink || '#1d3557';
function placeholderSvg(room, w, h) {
  const lines = [];
  for (let deg = 0; deg < 360; deg += 30) {
    const x = ((deg + 180) % 360) / 360 * w;
    lines.push(`<line x1="${x}" y1="${h * 0.12}" x2="${x}" y2="${h * 0.88}" stroke="#ffffff" stroke-opacity="0.18" stroke-width="${w / 2048}"/>`);
  }
  // Yaw 0/90/180/270 sit at 0.5/0.75/0(=1)/0.25 of the width; 180 is drawn on both edges.
  const labels = [0.5, 0.75, 0, 1, 0.25].map((f) => {
    const x = f * w;
    return `<text x="${x}" y="${h * 0.47}" font-size="${w / 48}" text-anchor="middle" fill="${INK}" font-family="Helvetica, Arial, sans-serif" font-weight="600">${room.name}</text>
      <text x="${x}" y="${h * 0.53}" font-size="${w / 110}" text-anchor="middle" fill="${INK}" fill-opacity="0.75" font-family="Helvetica, Arial, sans-serif">360 view coming soon</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#bfe3f0"/><stop offset="0.49" stop-color="#e9f5f3"/>
      <stop offset="0.51" stop-color="#d9cfbd"/><stop offset="1" stop-color="#a99a80"/>
    </linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <rect y="${h * 0.38}" width="${w}" height="${h * 0.24}" fill="#cfe9e6" fill-opacity="0.85"/>
    ${lines.join('\n')}
    ${labels.join('\n')}
  </svg>`;
}

function placeholderThumbSvg(room) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#bfe3f0"/><stop offset="0.55" stop-color="#e9f5f3"/>
      <stop offset="0.56" stop-color="#d9cfbd"/><stop offset="1" stop-color="#a99a80"/>
    </linearGradient></defs>
    <rect width="480" height="240" fill="url(#g)"/>
    <text x="240" y="128" font-size="44" text-anchor="middle" fill="${INK}" font-family="Helvetica, Arial, sans-serif" font-weight="600">${room.name}</text>
  </svg>`;
}

async function panos() {
  const dir = path.join(OUT, '360');
  await fs.mkdir(dir, { recursive: true });
  const byRoom = new Map((cfg.panos || []).map((p) => [p.room, p]));
  const rooms = [];
  for (const room of ROOMS) {
    const p = byRoom.get(room.id);
    const entry = {
      id: room.id,
      name: room.name,
      floor: room.floor,
      links: room.links.map(([to, yaw]) => ({ to, yaw })),
      startYaw: 0,
      ready: false,
    };
    // Every room keeps its placeholder files, even once its real 360 is in, so a page
    // that is still open from an older deploy never asks for a file that is gone.
    const placeholder = path.join(dir, `${room.id}-placeholder.webp`);
    if (force || !(await exists(placeholder))) {
      await sharp(Buffer.from(placeholderSvg(room, 4096, 2048))).webp({ quality: 70 }).toFile(placeholder);
      await sharp(Buffer.from(placeholderThumbSvg(room))).webp({ quality: 70 }).toFile(path.join(dir, `${room.id}-placeholder-thumb.webp`));
    }
    if (p) {
      const input = src(p.src);
      const meta = await sharp(input, { limitInputPixels: false }).metadata();
      const fullW = Math.min(8192, meta.width);
      await writeImage(input, path.join(dir, `${room.id}-full.webp`), { resize: { width: fullW, height: fullW / 2 }, quality: 80 });
      await writeImage(input, path.join(dir, `${room.id}-mobile.webp`), { resize: { width: 4096, height: 2048 }, quality: 78 });
      await writeImage(input, path.join(dir, `${room.id}-thumb.webp`), { resize: { width: 480, height: 240 }, quality: 70 });
      entry.ready = true;
      entry.startYaw = p.startYaw || 0;
      if (p.links) {
        entry.links = p.links;
      }
      entry.full = `media/360/${room.id}-full.webp`;
      entry.mobile = `media/360/${room.id}-mobile.webp`;
      entry.thumb = `media/360/${room.id}-thumb.webp`;
    } else {
      entry.full = `media/360/${room.id}-placeholder.webp`;
      entry.mobile = entry.full;
      entry.thumb = `media/360/${room.id}-placeholder-thumb.webp`;
    }
    rooms.push(entry);
  }
  return rooms;
}

// ---------- video ----------
function hasAudio(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file]).toString();
  return out.trim().length > 0;
}

async function video() {
  if (!cfg.video) {
    return null;
  }
  const input = src(cfg.video.src);
  const dir = path.join(OUT, 'video');
  await fs.mkdir(dir, { recursive: true });
  const audio = hasAudio(input);
  const variants = [
    { name: 'walkthrough-1080.mp4', h: 1080, crf: 23 },
    { name: 'walkthrough-720.mp4', h: 720, crf: 25 },
  ];
  for (const v of variants) {
    const out = path.join(dir, v.name);
    if (!(await newer(out, input))) {
      continue;
    }
    const args = ['-y', '-i', input, '-map_metadata', '-1', '-map_chapters', '-1', '-map', '0:v:0'];
    if (audio) {
      args.push('-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k');
    }
    args.push('-vf', `scale=-2:${v.h}`, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(v.crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', out);
    execFileSync('ffmpeg', args, { stdio: 'ignore' });
  }
  const poster = path.join(dir, 'poster.webp');
  if (await newer(poster, input)) {
    const jpg = path.join(dir, '.poster.jpg');
    execFileSync('ffmpeg', ['-y', '-ss', String(cfg.video.posterAt || 3), '-i', input, '-frames:v', '1', '-map_metadata', '-1', jpg], { stdio: 'ignore' });
    await sharp(jpg).resize({ width: 1280 }).webp({ quality: 76 }).toFile(poster);
    await fs.rm(jpg);
  }
  return {
    sources: [
      { src: 'media/video/walkthrough-720.mp4', media: '(max-width: 900px)' },
      { src: 'media/video/walkthrough-1080.mp4' },
    ],
    poster: 'media/video/poster.webp',
  };
}

// ---------- model ----------
async function model() {
  const out = path.join(OUT, 'model', 'house.glb');
  if (!(await exists(out))) {
    return null;
  }
  const st = await fs.stat(out);
  const mobile = path.join(OUT, 'model', 'house-mobile.glb');
  const hasMobile = await exists(mobile);
  return {
    url: 'media/model/house.glb',
    bytes: st.size,
    mobileUrl: hasMobile ? 'media/model/house-mobile.glb' : null,
    mobileBytes: hasMobile ? (await fs.stat(mobile)).size : null,
    spawn: cfg.model?.spawn || null,
  };
}

// ---------- web app manifest ----------
async function manifest() {
  const ink = site_cfg.colors?.ink || '#1d3557';
  const man = {
    name: site_cfg.title,
    short_name: site_cfg.shortName || site_cfg.title,
    description: site_cfg.description,
    start_url: './',
    scope: './',
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    orientation: 'any',
    background_color: ink,
    theme_color: ink,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  await fs.writeFile(path.join(ROOT, 'public', 'manifest.webmanifest'), JSON.stringify(man, null, 2) + '\n');
}

await fs.mkdir(OUT, { recursive: true });
await manifest();
const site = {
  title: site_cfg.title,
  floors: site_cfg.floors || {},
  stills: await stills(),
  rooms: await panos(),
  video: await video(),
  model: await model(),
};
await fs.writeFile(path.join(OUT, 'site.json'), JSON.stringify(site, null, 1));
const ready = site.rooms.filter((r) => r.ready).length;
console.log(`stills ${site.stills.length}, 360 ready ${ready}/${site.rooms.length}, video ${site.video ? 'yes' : 'no'}, model ${site.model ? 'yes' : 'no'}`);
