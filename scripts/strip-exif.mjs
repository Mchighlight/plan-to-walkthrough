// Re-encodes images without any metadata (EXIF, GPS, XMP, IPTC, ICC, PNG text chunks).
// Use on every photo or render before it leaves your computer.
// Usage: node scripts/strip-exif.mjs <file-or-folder>... [--check]
//   --check  only report files that still carry metadata (exit 1 if any)
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const IMG = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tif', '.tiff']);
const args = process.argv.slice(2);
const check = args.includes('--check');
const targets = args.filter((a) => a !== '--check');
if (!targets.length) {
  console.log('usage: node scripts/strip-exif.mjs <file-or-folder>... [--check]');
  process.exit(1);
}

async function* walk(p) {
  const st = await fs.stat(p);
  if (st.isDirectory()) {
    for (const e of await fs.readdir(p)) {
      if (e !== 'node_modules' && !e.startsWith('.')) {
        yield* walk(path.join(p, e));
      }
    }
  } else if (IMG.has(path.extname(p).toLowerCase())) {
    yield p;
  }
}

export async function metadataKinds(file) {
  const m = await sharp(file).metadata();
  const kinds = ['exif', 'xmp', 'iptc', 'icc', 'tifftagPhotoshop'].filter((k) => m[k]);
  if (path.extname(file).toLowerCase() === '.png') {
    const buf = await fs.readFile(file);
    for (const chunk of ['tEXt', 'iTXt', 'zTXt', 'eXIf']) {
      if (buf.includes(Buffer.from(chunk))) {
        kinds.push('png:' + chunk);
      }
    }
  }
  return kinds;
}

let dirty = 0;
let n = 0;
for (const t of targets) {
  for await (const f of walk(t)) {
    n++;
    const kinds = await metadataKinds(f);
    if (!kinds.length) {
      continue;
    }
    if (check) {
      dirty++;
      console.log(`metadata: ${f} (${kinds.join(', ')})`);
      continue;
    }
    // rotate() applies the EXIF orientation before the tag is dropped, so photos stay upright.
    const ext = path.extname(f).toLowerCase();
    let img = sharp(f).rotate();
    img = ext === '.png' ? img.png({ compressionLevel: 9 }) : ext === '.webp' ? img.webp({ quality: 90 }) : ext === '.avif' ? img.avif({ quality: 60 }) : ext.startsWith('.tif') ? img.tiff() : img.jpeg({ quality: 92, mozjpeg: true });
    const buf = await img.toBuffer();
    await fs.writeFile(f, buf);
    console.log(`stripped: ${f} (${kinds.join(', ')})`);
  }
}
console.log(check ? `${n} images checked, ${dirty} with metadata` : `${n} images checked`);
process.exit(check && dirty ? 1 : 0);
