// Turns your house model export (GLB/glTF) into web-ready files for the 3D tour.
//
// If the model follows the web export spec (docs/web-tour.md), it is split into parts:
// "shell" (SHELL + MARKERS: walls, floors, stairs, roof and the ROOM_/SPAWN_ markers) loads
// first, then "f1", "f2", ... (F1, F2 ...: furniture per floor) and "exterior" (EXTERIOR + SITE).
// Without those groups it writes one part, "house".
//
// Each part gets a desktop file (<part>.glb, textures up to 2048) and a phone file
// (<part>-mobile.glb, textures up to 1024, geometry simplified toward the phone triangle budget).
// Geometry: dedup + prune + weld, then meshopt compression with quantization. Textures: WebP
// (KTX2 is an optional later step: docs/web-tour.md). Privacy: extras, generator and texture
// file names are removed, and any node/material name that matches the deny list is renamed.
//
// Budgets (site.config.json "model.budgets"; defaults below) are a gate: over a cap -> exit 1.
// Writes public/media/model/model.json, which ingest reads.
// Usage: node scripts/model.mjs [input.glb] [--no-gate]   (default input: model.src in your source map)
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, dedup, prune, weld, simplify, textureCompress, meshopt } from '@gltf-transform/functions';
import { ROOT, loadConfig, loadSources, loadDeny } from './lib.mjs';

const cfg = loadConfig();
const deny = loadDeny();
const DEFAULT_BUDGETS = {
  desktop: { targetMB: 25, capMB: 40, maxTris: 1000000, maxTexture: 2048 },
  phone: { targetMB: 10, capMB: 15, maxTris: 250000, maxTexture: 1024 },
};
const BUDGETS = {
  desktop: { ...DEFAULT_BUDGETS.desktop, ...(cfg.model?.budgets?.desktop || {}) },
  phone: { ...DEFAULT_BUDGETS.phone, ...(cfg.model?.budgets?.phone || {}) },
};
const PARTS = [
  { name: 'shell', groups: ['SHELL', 'MARKERS'] },
  { name: 'f1', groups: ['F1'] },
  { name: 'f2', groups: ['F2'] },
  { name: 'f3', groups: ['F3'] },
  { name: 'exterior', groups: ['EXTERIOR', 'SITE'] },
];
const gate = !process.argv.includes('--no-gate');

let input = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
if (!input) {
  const src = loadSources(cfg);
  if (!src.model?.src) {
    console.log('No model in the source map yet; the site will use the 360° room viewer.');
    process.exit(0);
  }
  input = src.resolve(src.model.src);
}
const outDir = path.resolve(ROOT, process.env.MODEL_OUT || 'public/media/model');
await fs.mkdir(outDir, { recursive: true });

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

function isPrivate(name) {
  const low = (name || '').toLowerCase();
  for (const t of deny) {
    if (low.includes(t)) {
      return true;
    }
  }
  return false;
}

function scrub(doc) {
  const root = doc.getRoot();
  root.getAsset().generator = 'walkthrough-site';
  delete root.getAsset().copyright;
  delete root.getAsset().extras;
  root.setExtras({});
  let renamed = 0;
  const lists = {
    node: root.listNodes(),
    mesh: root.listMeshes(),
    material: root.listMaterials(),
    scene: root.listScenes(),
    texture: root.listTextures(),
    animation: root.listAnimations(),
    camera: root.listCameras(),
  };
  for (const [kind, items] of Object.entries(lists)) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.setExtras({});
      if (kind === 'texture') {
        it.setName(`tex_${i}`);
        it.setURI('');
      } else if (isPrivate(it.getName())) {
        it.setName(`${kind}_${i}`);
        renamed = renamed + 1;
      }
    }
  }
  for (const mesh of lists.mesh) {
    for (const prim of mesh.listPrimitives()) {
      prim.setExtras({});
    }
  }
  return renamed;
}

// Triangles drawn (instances counted).
function triangles(doc) {
  let visible = 0;
  const walk = (node) => {
    const mesh = node.getMesh();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const idx = prim.getIndices();
        visible += (idx ? idx.getCount() : prim.getAttribute('POSITION')?.getCount() || 0) / 3;
      }
    }
    for (const c of node.listChildren()) {
      walk(c);
    }
  };
  for (const sc of doc.getRoot().listScenes()) {
    for (const n of sc.listChildren()) {
      walk(n);
    }
  }
  return { visible: Math.round(visible) };
}

const quiet = new Logger(Logger.Verbosity.WARN);
const source = await io.read(input);
source.setLogger(quiet);
const topNames = (source.getRoot().listScenes()[0]?.listChildren() || []).map((n) => n.getName());
const split = topNames.includes('SHELL');
const parts = split ? PARTS.filter((p) => p.groups.some((g) => topNames.includes(g))) : [{ name: 'house', groups: null }];
const known = new Set(PARTS.flatMap((p) => p.groups));
const stray = split ? topNames.filter((n) => !known.has(n)) : [];
if (stray.length) {
  console.log(`note: top-level nodes outside the spec groups go into "shell": ${stray.join(', ')}`);
}
const renamed = scrub(source);
const inSize = (await fs.stat(input)).size;
const t0 = triangles(source);
console.log(`input ${(inSize / 1048576).toFixed(1)} MB, ${t0.visible.toLocaleString()} triangles, ${renamed} names scrubbed, ${split ? 'split into ' + parts.map((p) => p.name).join(' + ') : 'one part'}`);

async function variant(kind) {
  const b = BUDGETS[kind];
  const doc = cloneDocument(source);
  doc.setLogger(quiet);
  await doc.transform(dedup(), prune({ keepLeaves: true }), weld());
  const tris = triangles(doc).visible;
  if (kind === 'phone' && tris > b.maxTris) {
    // Simplify toward the phone budget.
    const ratio = Math.max(0.05, (b.maxTris / tris) * 0.95);
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.01 }));
    console.log(`phone: simplified ${tris.toLocaleString()} -> ${triangles(doc).visible.toLocaleString()} triangles (ratio ${ratio.toFixed(2)})`);
  }
  const out = [];
  for (const part of parts) {
    const pd = cloneDocument(doc);
    pd.setLogger(quiet);
    if (part.groups) {
      const keep = new Set(part.name === 'shell' ? [...part.groups, ...stray] : part.groups);
      for (const sc of pd.getRoot().listScenes()) {
        for (const n of sc.listChildren()) {
          if (!keep.has(n.getName())) {
            n.dispose();
          }
        }
      }
    }
    await pd.transform(
      prune({ keepLeaves: true }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [b.maxTexture, b.maxTexture], quality: 80 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }), // includes quantization
    );
    const file = kind === 'phone' ? `${part.name}-mobile.glb` : `${part.name}.glb`;
    await io.write(path.join(outDir, file), pd);
    const bytes = (await fs.stat(path.join(outDir, file))).size;
    const t = triangles(pd);
    out.push({ name: part.name, file, bytes, tris: t.visible, textures: pd.getRoot().listTextures().length });
  }
  return out;
}

const desktop = await variant('desktop');
const phone = await variant('phone');
const manifest = {
  split,
  parts: desktop.map((d, i) => ({
    name: d.name,
    url: `media/model/${d.file}`,
    bytes: d.bytes,
    tris: d.tris,
    mobileUrl: `media/model/${phone[i].file}`,
    mobileBytes: phone[i].bytes,
    mobileTris: phone[i].tris,
  })),
};
await fs.writeFile(path.join(outDir, 'model.json'), JSON.stringify(manifest, null, 1));

let failed = 0;
const mb = (x) => (x / 1048576).toFixed(1);
for (const [kind, list] of [['desktop', desktop], ['phone', phone]]) {
  const b = BUDGETS[kind];
  const bytes = list.reduce((a, p) => a + p.bytes, 0);
  const tris = list.reduce((a, p) => a + p.tris, 0);
  for (const p of list) {
    console.log(`  ${kind.padEnd(7)} ${p.file.padEnd(22)} ${mb(p.bytes).padStart(6)} MB ${p.tris.toLocaleString().padStart(10)} tris ${p.textures} textures`);
  }
  let line = `${kind}: ${mb(bytes)} MB (target ${b.targetMB}, cap ${b.capMB}), ${tris.toLocaleString()} triangles (max ${b.maxTris.toLocaleString()})`;
  if (bytes > b.capMB * 1048576 || tris > b.maxTris) {
    line = 'OVER BUDGET ' + line;
    failed++;
  } else if (bytes > b.targetMB * 1048576) {
    line = 'over target ' + line;
  }
  console.log(line);
}
if (failed && gate) {
  console.log('Model is over budget: simplify it (docs/web-tour.md) or raise the budget in site.config.json on purpose.');
  process.exit(1);
}
