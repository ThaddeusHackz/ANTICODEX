#!/usr/bin/env node
// Generates desktop/icons/icon.ico from desktop/icons/icon.png - dependency-free,
// reusing the PNG reader/downscaler/writer from make-icns.mjs. The Windows
// packagers (desktop/package-win.mjs, ide/package-ide.mjs) stamp this into the
// .exe via rcedit; before this file existed both shipped the default Electron
// atom icon on Windows.
//
// Entries are PNG-compressed (Vista+), the same approach png2icons uses:
// 16, 24, 32, 48, 64, 128, 256. Pixels are box-averaged downscales of the ONE
// source logo - nothing is drawn or invented.
//
// Run standalone:  node desktop/make-ico.mjs [src.png] [dest.ico]
// Or import:       import { makeIco } from './make-ico.mjs'

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, resize, encodePng } from './make-icns.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

export function makeIco(srcPng, destIco) {
  const img = decodePng(fs.readFileSync(srcPng));
  const entries = ICO_SIZES.map((size) => {
    const png = encodePng(resize(img, size, size));
    const head = Buffer.alloc(16);
    head[0] = size === 256 ? 0 : size;   // 0 means 256 in the ICO directory
    head[1] = size === 256 ? 0 : size;
    head[2] = 0;                          // palette
    head[3] = 0;                          // reserved
    head.writeUInt16LE(1, 4);             // color planes
    head.writeUInt16LE(32, 6);            // bits per pixel
    head.writeUInt32LE(png.length, 8);
    head.writeUInt32LE(0, 12);            // offset, filled below
    return { head, png, size };
  });
  let offset = 6 + entries.length * 16;
  for (const e of entries) { e.head.writeUInt32LE(offset, 12); offset += e.png.length; }
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);             // reserved
  header.writeUInt16LE(1, 2);             // type: icon
  header.writeUInt16LE(entries.length, 4);
  const out = Buffer.concat([header, ...entries.flatMap((e) => [e.head, e.png])]);
  fs.mkdirSync(path.dirname(destIco), { recursive: true });
  fs.writeFileSync(destIco, out);
  return { bytes: out.length, sizes: ICO_SIZES };
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const src = process.argv[2] || path.join(__dirname, 'icons', 'icon.png');
  const dest = process.argv[3] || path.join(__dirname, 'icons', 'icon.ico');
  try {
    const r = makeIco(src, dest);
    console.log(`✓ ${dest} (${r.bytes} bytes; ${r.sizes.join(', ')}) from ${src}`);
  } catch (e) {
    console.error(`✗ ico generation failed: ${e.message || e}`);
    process.exit(1);
  }
}
