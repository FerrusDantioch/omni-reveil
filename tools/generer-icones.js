#!/usr/bin/env node
/* Omni-Réveil — © 2026 Ferrus Dantioch
   Licence : Creative Commons BY-NC-ND 4.0 (texte complet dans le fichier LICENSE)
   https://creativecommons.org/licenses/by-nc-nd/4.0/ */

/* Génère les icônes PNG, ICO et SVG d'Omni-Réveil (zéro dépendance externe) :
   fond nuit #14111d, bordure #332c47, halo #a777ff / #d6c2ff,
   réveil géométrique à cloches jumelles, cadran lavande et aiguilles à 07:00. */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'icons');

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

const NUIT = hex('#14111d');
const SURFACE = hex('#1d1929');
const TRAIT = hex('#332c47');
const OMNI = hex('#a777ff');
const HALO = hex('#d6c2ff');
const OR = hex('#c9a24a');

function distSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

class Canvas {
  constructor(size) {
    this.size = size;
    this.px = new Float32Array(size * size * 4);
  }

  blend(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size || a <= 0) return;
    const i = (y * this.size + x) * 4;
    const p = this.px;
    const ia = 1 - a;
    p[i] = r * a + p[i] * ia;
    p[i + 1] = g * a + p[i + 1] * ia;
    p[i + 2] = b * a + p[i + 2] * ia;
    p[i + 3] = Math.min(255, p[i + 3] + a * 255);
  }

  fillRect(x0, y0, x1, y1, c, a = 1) {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.size, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.size, Math.ceil(x1)); x++) {
        this.blend(x, y, c[0], c[1], c[2], a);
      }
    }
  }

  fillCircle(cx, cy, r, c, a = 1) {
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(this.size, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(this.size, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= r) this.blend(x, y, c[0], c[1], c[2], a);
      }
    }
  }

  strokeCircle(cx, cy, r, w, c, a = 1) {
    for (let y = Math.max(0, Math.floor(cy - r - w)); y < Math.min(this.size, Math.ceil(cy + r + w)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r - w)); x < Math.min(this.size, Math.ceil(cx + r + w)); x++) {
        const d = Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r);
        if (d <= w / 2) this.blend(x, y, c[0], c[1], c[2], a);
      }
    }
  }

  fillRoundRect(x0, y0, x1, y1, rad, c, a = 1) {
    rad = Math.max(0, Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2));
    this.fillRect(x0, y0 + rad, x1, y1 - rad, c, a);
    this.fillRect(x0 + rad, y0, x1 - rad, y1, c, a);
    for (const [ccx, ccy] of [[x0 + rad, y0 + rad], [x1 - rad, y0 + rad], [x0 + rad, y1 - rad], [x1 - rad, y1 - rad]]) {
      this.fillCircle(ccx, ccy, rad, c, a);
    }
  }

  drawSegment(x1, y1, x2, y2, width, c, a = 1) {
    const pad = width / 2 + 1;
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
    const maxX = Math.min(this.size, Math.ceil(Math.max(x1, x2) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
    const maxY = Math.min(this.size, Math.ceil(Math.max(y1, y2) + pad));
    for (let y = minY; y < maxY; y++) {
      for (let x = minX; x < maxX; x++) {
        const d = distSegment(x + 0.5, y + 0.5, x1, y1, x2, y2);
        if (d <= width / 2) this.blend(x, y, c[0], c[1], c[2], a);
      }
    }
  }

  downsample(factor) {
    const n = Math.max(1, Math.round(this.size / factor));
    const out = Buffer.alloc(n * n * 4);
    const k = this.size / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let r = 0, g = 0, b = 0, a = 0, cnt = 0;
        const ys = Math.floor(y * k);
        const ye = Math.min(this.size, Math.ceil((y + 1) * k));
        const xs = Math.floor(x * k);
        const xe = Math.min(this.size, Math.ceil((x + 1) * k));
        for (let sy = ys; sy < ye; sy++) {
          for (let sx = xs; sx < xe; sx++) {
            const i = (sy * this.size + sx) * 4;
            r += this.px[i];
            g += this.px[i + 1];
            b += this.px[i + 2];
            a += this.px[i + 3];
            cnt++;
          }
        }
        const o = (y * n + x) * 4;
        out[o] = Math.round(r / cnt);
        out[o + 1] = Math.round(g / cnt);
        out[o + 2] = Math.round(b / cnt);
        out[o + 3] = Math.round(a / cnt);
      }
    }
    return { width: n, height: n, data: out };
  }
}

function drawAlarmIcon(size, contentScale, fullBleed) {
  const c = new Canvas(size);
  const u = size / 512;
  const sc = contentScale;
  const cx = size / 2;
  const cy = size / 2 + 16 * u * sc;

  if (fullBleed) c.fillRect(0, 0, size, size, NUIT, 1);
  else c.fillRoundRect(0, 0, size, size, 112 * u, NUIT, 1);

  // Halo doux Omni-Système
  for (let r = 240; r > 90; r -= 18) c.fillCircle(cx, cy, r * u * sc, OMNI, 0.018);
  for (let r = 135; r > 60; r -= 15) c.fillCircle(cx, cy, r * u * sc, HALO, 0.025);

  // Pieds du réveil
  c.drawSegment(cx - 82 * u * sc, cy + 106 * u * sc, cx - 116 * u * sc, cy + 152 * u * sc, 22 * u * sc, OMNI, 0.95);
  c.drawSegment(cx + 82 * u * sc, cy + 106 * u * sc, cx + 116 * u * sc, cy + 152 * u * sc, 22 * u * sc, OMNI, 0.95);

  // Cloches jumelles + marteau supérieur
  c.drawSegment(cx, cy - 132 * u * sc, cx, cy - 166 * u * sc, 18 * u * sc, HALO, 0.9);
  c.drawSegment(cx - 26 * u * sc, cy - 166 * u * sc, cx + 26 * u * sc, cy - 166 * u * sc, 16 * u * sc, OR, 0.95);

  c.fillCircle(cx - 102 * u * sc, cy - 108 * u * sc, 42 * u * sc, OMNI, 0.95);
  c.fillCircle(cx + 102 * u * sc, cy - 108 * u * sc, 42 * u * sc, OMNI, 0.95);
  c.fillCircle(cx - 106 * u * sc, cy - 112 * u * sc, 20 * u * sc, HALO, 0.45);
  c.fillCircle(cx + 98 * u * sc, cy - 112 * u * sc, 20 * u * sc, HALO, 0.45);

  // Cadran du réveil
  c.fillCircle(cx, cy, 134 * u * sc, SURFACE, 1);
  c.strokeCircle(cx, cy, 134 * u * sc, 20 * u * sc, OMNI, 1);
  c.strokeCircle(cx, cy, 114 * u * sc, 4 * u * sc, HALO, 0.45);

  // Repères 12, 3, 6, 9
  const ticks = [
    [0, -92, 0, -76],
    [92, 0, 76, 0],
    [0, 92, 0, 76],
    [-92, 0, -76, 0]
  ];
  for (const [x1, y1, x2, y2] of ticks) {
    c.drawSegment(cx + x1 * u * sc, cy + y1 * u * sc, cx + x2 * u * sc, cy + y2 * u * sc, 8 * u * sc, HALO, 0.75);
  }

  // Aiguilles à 07:00 (aiguille des heures vers 7h, grande aiguille vers 12h)
  c.drawSegment(cx, cy, cx, cy - 72 * u * sc, 13 * u * sc, HALO, 1);
  c.drawSegment(cx, cy, cx - 32 * u * sc, cy + 48 * u * sc, 15 * u * sc, OR, 1);
  c.fillCircle(cx, cy, 13 * u * sc, HALO, 1);

  return c;
}

function drawBorder(canvas) {
  const size = canvas.size;
  const u = size / 512;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x > 2 * u && y > 2 * u && x < size - 2 * u && y < size - 2 * u;
      const edge = x <= 2 * u || y <= 2 * u || x >= size - 2 * u || y >= size - 2 * u;
      if (edge && inside) canvas.blend(x, y, TRAIT[0], TRAIT[1], TRAIT[2], 0.9);
    }
  }
}

function encodeICO(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const parts = [header];
  for (const im of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(im.size >= 256 ? 0 : im.size, 0);
    e.writeUInt8(im.size >= 256 ? 0 : im.size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(im.png.length, 8);
    e.writeUInt32LE(offset, 12);
    parts.push(e);
    offset += im.png.length;
  }
  for (const im of images) parts.push(im.png);
  return Buffer.concat(parts);
}

fs.mkdirSync(OUT, { recursive: true });
const SUPERSAMPLE = 4;
const generes = {};

for (const [name, target, scale, full] of [
  ['icon-512.png', 512, 1, false],
  ['icon-192.png', 192, 1, false],
  ['icon-48.png', 48, 1, false],
  ['icon-32.png', 32, 1, false],
  ['icon-maskable-512.png', 512, 0.72, true],
  ['apple-touch-icon.png', 180, 0.92, true]
]) {
  const c = drawAlarmIcon(512 * SUPERSAMPLE, scale, full);
  if (!full) drawBorder(c);
  const img = c.downsample((512 * SUPERSAMPLE) / target);
  const png = encodePNG(img.width, img.height, img.data);
  if (name !== 'icon-48.png' && name !== 'icon-32.png') {
    fs.writeFileSync(path.join(OUT, name), png);
    console.log('écrit', name, img.width + 'x' + img.height);
  }
  generes[name] = png;
}

fs.writeFileSync(path.join(OUT, 'favicon.ico'), encodeICO([
  { size: 48, png: generes['icon-48.png'] },
  { size: 32, png: generes['icon-32.png'] }
]));
console.log('écrit favicon.ico (48+32)');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#14111d"/>
  <rect x="2" y="2" width="508" height="508" rx="110" fill="none" stroke="#332c47" stroke-width="3"/>
  <circle cx="256" cy="272" r="188" fill="#a777ff" opacity="0.12"/>
  <circle cx="256" cy="272" r="134" fill="#d6c2ff" opacity="0.08"/>
  <g stroke-linecap="round" stroke-linejoin="round">
    <line x1="174" y1="378" x2="140" y2="424" stroke="#a777ff" stroke-width="22"/>
    <line x1="338" y1="378" x2="372" y2="424" stroke="#a777ff" stroke-width="22"/>
    <line x1="256" y1="140" x2="256" y2="106" stroke="#d6c2ff" stroke-width="18"/>
    <line x1="230" y1="106" x2="282" y2="106" stroke="#c9a24a" stroke-width="16"/>
  </g>
  <circle cx="154" cy="164" r="42" fill="#a777ff"/>
  <circle cx="358" cy="164" r="42" fill="#a777ff"/>
  <circle cx="150" cy="160" r="18" fill="#d6c2ff" opacity="0.45"/>
  <circle cx="354" cy="160" r="18" fill="#d6c2ff" opacity="0.45"/>
  <circle cx="256" cy="272" r="134" fill="#1d1929" stroke="#a777ff" stroke-width="20"/>
  <circle cx="256" cy="272" r="114" fill="none" stroke="#d6c2ff" stroke-width="3.5" opacity="0.45"/>
  <g stroke="#d6c2ff" stroke-width="8" stroke-linecap="round" opacity="0.75">
    <line x1="256" y1="180" x2="256" y2="196"/>
    <line x1="348" y1="272" x2="332" y2="272"/>
    <line x1="256" y1="364" x2="256" y2="348"/>
    <line x1="164" y1="272" x2="180" y2="272"/>
  </g>
  <line x1="256" y1="272" x2="256" y2="200" stroke="#d6c2ff" stroke-width="13" stroke-linecap="round"/>
  <line x1="256" y1="272" x2="224" y2="320" stroke="#c9a24a" stroke-width="15" stroke-linecap="round"/>
  <circle cx="256" cy="272" r="13" fill="#d6c2ff"/>
</svg>
`;
fs.writeFileSync(path.join(OUT, 'icon.svg'), svg);
console.log('écrit icon.svg');
