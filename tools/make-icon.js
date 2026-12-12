'use strict';
// Draws the app icon (dark rounded square with a reticle) and writes the PNG/ICO files.
// Run: node tools/make-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const BG = [25, 25, 26];
const EDGE = [51, 50, 52];
const ACCENT = [217, 185, 135];
const LIGHT = [242, 242, 242];

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distances in a unit square (0..1).
function sdRoundRect(x, y, half, r) {
  const qx = Math.abs(x - 0.5) - half + r;
  const qy = Math.abs(y - 0.5) - half + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdBox(x, y, cx, cy, hw, hh) {
  const qx = Math.abs(x - cx) - hw;
  const qy = Math.abs(y - cy) - hh;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
}

// Layers top to bottom; each returns a colour when (x, y) is inside it.
function shade(x, y, small) {
  const ring = small ? 0.075 : 0.05;
  const tick = small ? 0.075 : 0.05;
  const R = 0.25;
  const d = Math.hypot(x - 0.5, y - 0.5);
  if (d < (small ? 0.07 : 0.05)) return ACCENT;
  if (Math.abs(d - R) < ring / 2) return ACCENT;
  const arms = [
    sdBox(x, y, 0.5, 0.2, tick / 2, 0.075), sdBox(x, y, 0.5, 0.8, tick / 2, 0.075),
    sdBox(x, y, 0.2, 0.5, 0.075, tick / 2), sdBox(x, y, 0.8, 0.5, 0.075, tick / 2),
  ];
  if (arms.some((a) => a < 0)) return LIGHT;
  const bg = sdRoundRect(x, y, 0.47, small ? 0.16 : 0.2);
  if (bg < -(small ? 0 : 0.012)) return BG;
  if (bg < 0) return EDGE;
  return null;
}

function draw(size) {
  const ss = 8;
  const small = size <= 32;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, small);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a++;
        }
      }
      const i = (py * size + px) * 4;
      if (a) {
        out[i] = Math.round(r / a);
        out[i + 1] = Math.round(g / a);
        out[i + 2] = Math.round(b / a);
        out[i + 3] = Math.round((a / (ss * ss)) * 255);
      }
    }
  }
  return png(size, out);
}

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size;
    dir[o + 1] = size >= 256 ? 0 : size;
    dir[o + 2] = 0; dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...images.map((x) => x.data)]);
}

const assets = path.join(ROOT, 'assets');
fs.mkdirSync(assets, { recursive: true });
const big = draw(256);
fs.writeFileSync(path.join(assets, 'icon.png'), big);
fs.writeFileSync(path.join(ROOT, 'ui', 'icon.png'), draw(64));
for (const [name, size] of [['tray.png', 16], ['tray@1.25x.png', 20], ['tray@1.5x.png', 24], ['tray@2x.png', 32]]) {
  fs.writeFileSync(path.join(assets, name), draw(size));
}
fs.writeFileSync(path.join(assets, 'icon.ico'), ico([16, 24, 32, 48, 64, 256].map((size) => ({ size, data: size === 256 ? big : draw(size) }))));
console.log('icons written to', assets);
