#!/usr/bin/env node
// Scene menu thumbnails for the world kinds (worlds plan, section B):
// static/media/loc_highway.png, loc_suburban.png and loc_urban.png, 280 x 60,
// drawn as line art in the style of the engine's own Hills thumbnail
// (loc_hills_lines.*.png: a faint yellow-green wash with paler strokes).
//
// Plain Node (zlib only), deterministic: rerun after changing a drawing.
//   node scripts/gen-scene-thumbs.js

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const W = 280;
const H = 60;
const SS = 4; // supersampling per axis
const WASH = [180, 240, 50, 44];
const INK = [212, 246, 146, 110];

function canvas() {
  return { cov: new Float32Array(W * SS * H * SS) };
}

// Stroke a segment with width w (pixels) into the coverage buffer.
function line(c, x0, y0, x1, y1, w = 1) {
  const r = (w * SS) / 2;
  const ax = x0 * SS, ay = y0 * SS, bx = x1 * SS, by = y1 * SS;
  const minX = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1));
  const maxX = Math.min(W * SS - 1, Math.ceil(Math.max(ax, bx) + r + 1));
  const minY = Math.max(0, Math.floor(Math.min(ay, by) - r - 1));
  const maxY = Math.min(H * SS - 1, Math.ceil(Math.max(ay, by) + r + 1));
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      let t = ((px - ax) * dx + (py - ay) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t - px, qy = ay + dy * t - py;
      if (qx * qx + qy * qy <= r * r) c.cov[y * W * SS + x] = 1;
    }
  }
}

function poly(c, pts, w, closed) {
  for (let i = 0; i + 1 < pts.length; i++) line(c, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w);
  if (closed && pts.length > 2) line(c, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], w);
}

function circle(c, cx, cy, rad, w) {
  const n = Math.max(12, Math.round(rad * 4));
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([cx + Math.cos((i / n) * Math.PI * 2) * rad, cy + Math.sin((i / n) * Math.PI * 2) * rad]);
  poly(c, pts, w, true);
}

// Deterministic PRNG for small variations.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hills(c, base, amp, seed, w = 0.8) {
  const r = rng(seed);
  const ph = [r() * 6, r() * 6, r() * 6];
  const pts = [];
  for (let x = 0; x <= W; x += 2) pts.push([x, base - amp * (0.5 + 0.3 * Math.sin(x / 37 + ph[0]) + 0.2 * Math.sin(x / 13 + ph[1]) + 0.1 * Math.sin(x / 5.3 + ph[2]))]);
  poly(c, pts, w, false);
}

function drawHighway(c) {
  hills(c, 22, 10, 7);
  hills(c, 26, 5, 11, 0.6);
  const vx = 150, vy = 24;
  line(c, 0, 25, W, 25, 0.7); // horizon
  // Two carriageways converging, a median and dashed lane lines.
  for (const bx of [-40, 60, 120, 180, 240, 320]) line(c, bx, H, vx + (bx - vx) * 0.04, vy + 1, 1);
  for (const bx of [10, 90, 210, 290]) {
    for (let t = 0.05; t < 1; t += 0.14) {
      const x0 = bx + (vx - bx) * t, y0 = H + (vy - H) * t;
      const x1 = bx + (vx - bx) * (t + 0.06), y1 = H + (vy - H) * (t + 0.06);
      line(c, x0, y0, x1, y1, 1);
    }
  }
  // Gantry over the road.
  poly(c, [[64, 50], [64, 30], [236, 30], [236, 50]], 1, false);
  poly(c, [[100, 31], [100, 37], [140, 37], [140, 31]], 0.8, false);
  poly(c, [[160, 31], [160, 37], [200, 37], [200, 31]], 0.8, false);
}

function drawSuburban(c) {
  hills(c, 18, 6, 21, 0.6);
  line(c, 0, 50, W, 50, 1); // kerb
  line(c, 0, 55, W, 55, 0.8);
  const r = rng(5);
  let x = 4;
  while (x < W - 30) {
    const w = 30 + Math.floor(r() * 14);
    const h = 12 + Math.floor(r() * 6);
    const top = 44 - h;
    // House: walls, gable roof, door, window.
    poly(c, [[x, 44], [x, top], [x + w, top], [x + w, 44]], 1, false);
    poly(c, [[x - 3, top], [x + w / 2, top - 9 - r() * 3], [x + w + 3, top]], 1, false);
    poly(c, [[x + w * 0.2, 44], [x + w * 0.2, 36], [x + w * 0.36, 36], [x + w * 0.36, 44]], 0.8, false);
    poly(c, [[x + w * 0.55, top + 4], [x + w * 0.8, top + 4], [x + w * 0.8, top + 9], [x + w * 0.55, top + 9]], 0.8, true);
    // Fence and a tree in the garden.
    for (let f = x; f < x + w + 10; f += 3) line(c, f, 47, f, 44.5, 0.6);
    line(c, x, 45.5, x + w + 10, 45.5, 0.6);
    const tx = x + w + 6;
    if (tx < W - 6) {
      circle(c, tx, 33, 5 + r() * 2, 0.8);
      line(c, tx, 39, tx, 44, 0.8);
    }
    x += w + 16;
  }
}

function drawUrban(c) {
  line(c, 0, 52, W, 52, 1); // street
  line(c, 0, 56, W, 56, 0.8);
  for (let x = 6; x < W; x += 18) line(c, x, 54, x + 8, 54, 0.8);
  const r = rng(9);
  let x = 0;
  while (x < W) {
    const w = 16 + Math.floor(r() * 22);
    const h = 18 + Math.floor(r() * 30);
    const top = 50 - h;
    poly(c, [[x + 1, 50], [x + 1, top], [x + w - 1, top], [x + w - 1, 50]], 1, false);
    // Window grid.
    for (let wy = top + 4; wy < 46; wy += 5) {
      for (let wx = x + 4; wx < x + w - 4; wx += 5) line(c, wx, wy, wx + 2, wy, 0.8);
    }
    if (r() < 0.35) line(c, x + w / 2, top, x + w / 2, top - 5, 0.8); // mast
    x += w;
  }
}

function toPng(c) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      let a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) a += c.cov[(y * SS + sy) * W * SS + x * SS + sx];
      a /= SS * SS;
      const o = y * (W * 4 + 1) + 1 + x * 4;
      for (let k = 0; k < 4; k++) raw[o + k] = Math.round(WASH[k] + (INK[k] - WASH[k]) * a);
    }
  }
  const crcTable = new Int32Array(256).map((_, n) => {
    let v = n;
    for (let k = 0; k < 8; k++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
    return v;
  });
  const crc = (buf) => {
    let v = -1;
    for (const b of buf) v = crcTable[(v ^ b) & 255] ^ (v >>> 8);
    return (v ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const cr = Buffer.alloc(4);
    cr.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, cr]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'static', 'media');
for (const [name, draw] of [['loc_highway.png', drawHighway], ['loc_suburban.png', drawSuburban], ['loc_urban.png', drawUrban]]) {
  const c = canvas();
  draw(c);
  fs.writeFileSync(path.join(out, name), toPng(c));
  console.log('Wrote static/media/' + name);
}
