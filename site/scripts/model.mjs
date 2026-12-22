// Turns the house model export (GLB/glTF) into web-ready files:
//   public/media/model/house.glb         textures up to 2048, desktop
//   public/media/model/house-mobile.glb  textures up to 1024, phones
// Geometry: dedup + prune + weld + meshopt compression. Textures: WebP.
// Privacy: removes extras/generator/texture file names and renames any
// node/material name that matches the deny list (.private/deny.txt + built-ins).
// Usage: node scripts/model.mjs [input.glb]   (default: model.src in your source map)
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, textureCompress, meshopt, getSceneVertexCount, VertexCountMethod } from '@gltf-transform/functions';

import { ROOT, loadSources, loadDeny } from './lib.mjs';

const deny = loadDeny();
let input = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
if (!input) {
  const cfg = loadSources();
  if (!cfg.model?.src) {
    console.log('No model in the source map yet; walk mode will show the preview house.');
    process.exit(0);
  }
  input = cfg.resolve(cfg.model.src);
}
const outDir = path.resolve(ROOT, process.env.MODEL_OUT || 'public/media/model');
await fs.mkdir(outDir, { recursive: true });

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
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

async function build(maxTex, outName) {
  const doc = await io.read(input);
  const renamed = scrub(doc);
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [maxTex, maxTex], quality: 80 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const out = path.join(outDir, outName);
  await io.write(out, doc);
  const st = await fs.stat(out);
  const scene = doc.getRoot().listScenes()[0];
  const verts = scene ? getSceneVertexCount(scene, VertexCountMethod.UPLOAD) : 0;
  console.log(`${outName}: ${(st.size / 1048576).toFixed(1)} MB, ${verts.toLocaleString()} vertices, ${doc.getRoot().listTextures().length} textures, ${renamed} names scrubbed`);
}

const inSize = (await fs.stat(input)).size;
console.log(`input ${(inSize / 1048576).toFixed(1)} MB`);
await build(2048, 'house.glb');
await build(1024, 'house-mobile.glb');
