// Makes demo content from scratch (no photos, no downloads): procedural stills,
// equirectangular 360s for every room in site.config.json, a short video (ffmpeg)
// and a small GLB model. Writes demo-content/ and demo-content/sources.json.
// Usage: node scripts/make-demo.mjs [--with-model]
//   --with-model  also lists the demo GLB in sources.json (walk mode then uses it
//                 instead of the built-in preview house).
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core';
import { ROOT, loadConfig } from './lib.mjs';

const cfg = loadConfig();
const OUT = path.join(ROOT, 'demo-content');
const withModel = process.argv.includes('--with-model');

// Small deterministic random so every run makes the same files.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function hash(str) {
  let h = 2166136261;
  for (const c of str) {
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}

const WALL_COLORS = [[236, 231, 220], [222, 230, 226], [232, 226, 214], [226, 232, 238], [240, 236, 228], [230, 222, 222]];
const FLOOR_COLORS = [[168, 132, 96], [190, 160, 120], [150, 118, 88], [205, 200, 190]];

// ---------- 360: ray-cast a simple box room ----------
async function pano(room, file, w = 2048) {
  const h = w / 2;
  const r = rng(hash(room.id));
  const W = 4 + r() * 3; // room width (x), metres
  const D = 4 + r() * 3; // room depth (z)
  const H = 2.7;
  const eye = [0, 1.6, 0];
  const wall = WALL_COLORS[Math.floor(r() * WALL_COLORS.length)];
  const floor = FLOOR_COLORS[Math.floor(r() * FLOOR_COLORS.length)];
  // Doors sit where the hotspots are, so the demo arrows point at openings.
  const doors = (room.links || []).map(([, yaw]) => yaw);
  // The window goes where it is farthest from every door.
  let winYaw = 0;
  let best = -1;
  for (let a = -165; a <= 180; a += 15) {
    const gap = Math.min(360, ...doors.map((d) => Math.abs(((a - d + 540) % 360) - 180)));
    if (gap > best + 1e-9 || (Math.abs(gap - best) < 1e-9 && r() < 0.3)) {
      best = gap;
      winYaw = a;
    }
  }
  const buf = Buffer.alloc(w * h * 3);
  const angDiff = (a, b) => {
    let d = ((a - b + 540) % 360) - 180;
    return Math.abs(d);
  };
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - (y + 0.5) / h) * Math.PI; // +up
    for (let x = 0; x < w; x++) {
      // Photo Sphere Viewer: yaw 0 at the image centre, positive to the right.
      const yawDeg = ((x + 0.5) / w) * 360 - 180;
      const lon = (yawDeg * Math.PI) / 180;
      const dx = Math.cos(lat) * Math.sin(lon);
      const dy = Math.sin(lat);
      const dz = -Math.cos(lat) * Math.cos(lon);
      // Distance to each box plane.
      const tx = dx > 0 ? (W / 2 - eye[0]) / dx : dx < 0 ? (-W / 2 - eye[0]) / dx : Infinity;
      const tz = dz > 0 ? (D / 2 - eye[2]) / dz : dz < 0 ? (-D / 2 - eye[2]) / dz : Infinity;
      const ty = dy > 0 ? (H - eye[1]) / dy : dy < 0 ? -eye[1] / dy : Infinity;
      const t = Math.min(tx, tz, ty);
      const py = eye[1] + dy * t;
      let c;
      if (t === ty && dy < 0) {
        // Floor: planks along x.
        const pz = eye[2] + dz * t;
        const plank = Math.floor((pz + 10) / 0.18) % 2 ? 0.94 : 1.0;
        c = floor.map((v) => v * plank);
      } else if (t === ty) {
        c = [246, 246, 243];
      } else {
        c = wall;
        const yd = yawDeg;
        if (angDiff(yd, winYaw) < 14 && py > 0.9 && py < 2.2) {
          // Window: sky above a green band.
          c = py > 1.35 ? [150 + (py - 1.35) * 60, 195, 235] : [120, 160, 110];
          if (Math.abs(angDiff(yd, winYaw) - 7) < 0.4 || Math.abs(py - 1.55) < 0.015) {
            c = [250, 250, 250];
          }
        }
        for (const dyaw of doors) {
          if (angDiff(yd, dyaw) < 8 && py < 2.05) {
            c = [92, 86, 80];
          }
        }
        if (py < 0.1) {
          c = [250, 250, 248]; // baseboard
        }
      }
      // Soft shading: farther and lower is a little darker.
      const shade = Math.max(0.72, 1.06 - t * 0.04) * (0.92 + 0.08 * (py / H));
      const i = (y * w + x) * 3;
      buf[i] = Math.min(255, c[0] * shade);
      buf[i + 1] = Math.min(255, c[1] * shade);
      buf[i + 2] = Math.min(255, c[2] * shade);
    }
  }
  await sharp(buf, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 88 }).toFile(file);
}

// ---------- stills: flat SVG illustrations ----------
function exteriorSvg(w, h) {
  const ink = cfg.colors?.ink || '#1d3557';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1600 900">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ec5e8"/><stop offset="1" stop-color="#e6f2f8"/></linearGradient>
    <linearGradient id="lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fae62"/><stop offset="1" stop-color="#4f7f3d"/></linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <circle cx="1350" cy="150" r="60" fill="#fff6d0"/>
  <rect y="620" width="1600" height="280" fill="url(#lawn)"/>
  <polygon points="700,900 900,900 840,640 760,640" fill="#d8d2c4"/>
  <rect x="420" y="330" width="760" height="310" fill="#eef0ec"/>
  <polygon points="390,340 800,140 1210,340" fill="#5d6b78"/>
  <rect x="760" y="470" width="80" height="170" fill="${ink}"/>
  <circle cx="825" cy="560" r="5" fill="#d9b45a"/>
  ${[480, 600, 920, 1040].map((x) => `<rect x="${x}" y="420" width="90" height="120" fill="#a9cbe0" stroke="#ffffff" stroke-width="10"/>`).join('')}
  ${[560, 960].map((x) => `<rect x="${x}" y="230" width="80" height="80" fill="#a9cbe0" stroke="#ffffff" stroke-width="8"/>`).join('')}
  <rect x="700" y="450" width="200" height="14" fill="#ffffff"/>
  <ellipse cx="260" cy="600" rx="120" ry="150" fill="#3f6b35"/><rect x="250" y="600" width="20" height="60" fill="#5b4632"/>
  <ellipse cx="1380" cy="590" rx="140" ry="170" fill="#46753a"/><rect x="1370" y="600" width="20" height="60" fill="#5b4632"/>
  <text x="40" y="870" font-family="Helvetica, Arial, sans-serif" font-size="26" fill="#ffffff" fill-opacity="0.85">Demo image (procedural)</text>
</svg>`;
}

function interiorSvg(room, w, h) {
  const r = rng(hash(room.id + 'still'));
  const wall = WALL_COLORS[Math.floor(r() * WALL_COLORS.length)];
  const floor = FLOOR_COLORS[Math.floor(r() * FLOOR_COLORS.length)];
  const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join(',')})`;
  // One-point perspective box room.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1600 900">
  <polygon points="0,0 1600,0 1100,250 500,250" fill="#f7f7f4"/>
  <polygon points="0,0 500,250 500,620 0,900" fill="${rgb(wall, 0.9)}"/>
  <polygon points="1600,0 1100,250 1100,620 1600,900" fill="${rgb(wall, 0.95)}"/>
  <rect x="500" y="250" width="600" height="370" fill="${rgb(wall)}"/>
  <polygon points="0,900 500,620 1100,620 1600,900" fill="${rgb(floor)}"/>
  ${Array.from({ length: 9 }, (_, i) => `<line x1="${500 + i * 75}" y1="620" x2="${-200 + i * 250}" y2="900" stroke="${rgb(floor, 0.85)}" stroke-width="3"/>`).join('')}
  <rect x="680" y="300" width="240" height="180" fill="#bcd9ea" stroke="#ffffff" stroke-width="10"/>
  <rect x="610" y="520" width="380" height="90" rx="18" fill="${rgb([120 + r() * 80, 120 + r() * 60, 110 + r() * 60])}"/>
  <rect x="1180" y="420" width="70" height="200" fill="#7c9a6a"/>
  <rect x="200" y="380" width="160" height="110" fill="#ffffff" stroke="#c9b48a" stroke-width="8"/>
  <text x="40" y="870" font-family="Helvetica, Arial, sans-serif" font-size="26" fill="#333" fill-opacity="0.7">Demo image (procedural): ${room.name}</text>
</svg>`;
}

// ---------- model: a few boxes as a tiny house ----------
async function model(file) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('demo');
  const mats = {
    wall: doc.createMaterial('wall_white').setBaseColorFactor([0.92, 0.92, 0.9, 1]).setRoughnessFactor(0.9),
    floor: doc.createMaterial('floor_oak').setBaseColorFactor([0.6, 0.45, 0.32, 1]).setRoughnessFactor(0.8),
    roof: doc.createMaterial('roof_grey').setBaseColorFactor([0.35, 0.4, 0.45, 1]).setRoughnessFactor(0.9),
    ground: doc.createMaterial('ground_grass').setBaseColorFactor([0.35, 0.55, 0.3, 1]).setRoughnessFactor(1),
  };
  function box(name, [x0, y0, z0], [x1, y1, z1], mat) {
    const v = [];
    const n = [];
    const idx = [];
    const faces = [
      [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]],
      [[-1, 0, 0], [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]]],
      [[0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]],
      [[0, -1, 0], [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]]],
      [[0, 0, 1], [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1]]],
      [[0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]],
    ];
    for (const [nn, quad] of faces) {
      const b = v.length / 3;
      for (const p of quad) {
        v.push(...p);
        n.push(...nn);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(v)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(n)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer))
      .setMaterial(mat);
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  box('ground', [-20, -0.05, -20], [30, 0, 30], mats.ground);
  box('floor_1', [0, 0, 0], [10, 0.05, 8], mats.floor);
  box('wall_north', [0, 0, 0], [10, 2.7, 0.15], mats.wall);
  box('wall_west', [0, 0, 0], [0.15, 2.7, 8], mats.wall);
  box('wall_east', [9.85, 0, 0], [10, 2.7, 8], mats.wall);
  box('wall_south_left', [0, 0, 7.85], [4.5, 2.7, 8], mats.wall);
  box('wall_south_right', [5.5, 0, 7.85], [10, 2.7, 8], mats.wall);
  box('wall_south_header', [4.5, 2.1, 7.85], [5.5, 2.7, 8], mats.wall);
  box('roof', [-0.3, 2.7, -0.3], [10.3, 2.9, 8.3], mats.roof);
  await new NodeIO().write(file, doc);
}

// ---------- run ----------
await fs.rm(OUT, { recursive: true, force: true });
for (const d of ['stills', '360', 'video', 'model']) {
  await fs.mkdir(path.join(OUT, d), { recursive: true });
}

const stills = [];
await sharp(Buffer.from(exteriorSvg(2560, 1440))).png().toFile(path.join(OUT, 'stills', 'exterior-front.png'));
stills.push({ src: 'stills/exterior-front.png', id: 'exterior-front', caption: 'Front of the house (demo)', kind: 'exterior', hero: true });
const interiorRooms = cfg.rooms.filter((r) => !/porch|stairs|hall/.test(r.id)).slice(0, 5);
for (const room of interiorRooms) {
  const f = `stills/${room.id}.png`;
  await sharp(Buffer.from(interiorSvg(room, 2560, 1440))).png().toFile(path.join(OUT, f));
  stills.push({ src: f, id: room.id, caption: `${room.name} (demo)`, kind: 'interior' });
}

const panos = [];
for (const room of cfg.rooms) {
  const f = `360/${room.id}.jpg`;
  await pano(room, path.join(OUT, f));
  panos.push({ src: f, room: room.id, startYaw: 0 });
}

let video = null;
try {
  // A slow push-in over the exterior, then a cross-fade to the first interior: 8 s at 1280x720.
  const a = path.join(OUT, stills[0].src);
  const b = path.join(OUT, stills[1].src);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    // One frame per input; zoompan turns each into 150 frames (5 s at 30 fps).
    '-i', a,
    '-i', b,
    '-filter_complex',
    "[0]scale=1280:720,zoompan=z='min(zoom+0.0012,1.15)':d=150:s=1280x720:fps=30[v0];[1]scale=1280:720,zoompan=z='min(zoom+0.0012,1.15)':d=150:s=1280x720:fps=30[v1];[v0][v1]xfade=transition=fade:duration=1:offset=4,format=yuv420p[v]",
    '-map', '[v]', '-c:v', 'libx264', '-crf', '26', '-map_metadata', '-1', path.join(OUT, 'video', 'walkthrough.mp4'),
  ], { timeout: 120000 });
  video = { src: 'video/walkthrough.mp4', posterAt: 1 };
} catch (err) {
  console.warn('ffmpeg not found or failed: the demo has no video (install ffmpeg to add one).');
}

await model(path.join(OUT, 'model', 'demo-house.glb'));

const sources = {
  $comment: 'Generated by scripts/make-demo.mjs. Your own map goes in content/sources.json.',
  renderRoot: '.',
  stills,
  panos,
  video,
};
if (withModel) {
  sources.model = { src: 'model/demo-house.glb', spawn: { x: 5, y: 0, z: 14, yaw: 0 } };
}
await fs.writeFile(path.join(OUT, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');
console.log(`demo content: ${stills.length} stills, ${panos.length} panoramas, video ${video ? 'yes' : 'no'}, model file yes (${withModel ? 'used' : 'not used'})`);
