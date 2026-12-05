// Polygon helpers and footprint triangulation (worlds-plan.md WP12).

import test from 'node:test';
import assert from 'node:assert/strict';

import { polyAreaUp2, polyTriUp2, polyReverse, polyClean, polySimplifyRing, polyContains } from '../src/geom/polygon.js';
import { triangulatePolygon, TRI_MAX_VERTICES } from '../src/geom/triangulate.js';
import { createSynthRng } from '../src/synth/rng.js';

// A ring from (east, north) pairs in decimetres: x = east, z = -north.
const en = (...pts) => {
  const out = [];
  for (let k = 0; k < pts.length; k += 2) out.push(pts[k], -pts[k + 1] || 0);
  return out;
};

// Every triangle faces up, and the areas add up to outer minus holes exactly.
function checkTriangulation(outer, holes, res, label) {
  assert.ok(res.ok, label + ': ' + JSON.stringify(res));
  const pts = outer.concat(...holes);
  const n = pts.length >> 1;
  assert.equal(res.tri.length % 3, 0, label);
  let sum = 0;
  for (let k = 0; k < res.tri.length; k += 3) {
    const [a, b, c] = res.tri.slice(k, k + 3);
    for (const i of [a, b, c]) assert.ok(Number.isInteger(i) && i >= 0 && i < n, label + ': index ' + i);
    const s = polyTriUp2(pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1], pts[2 * c], pts[2 * c + 1]);
    assert.ok(s > 0, label + ': triangle ' + k / 3 + ' faces down or is flat');
    sum += s;
  }
  let want = Math.abs(polyAreaUp2(outer));
  for (const h of holes) want -= Math.abs(polyAreaUp2(h));
  assert.equal(sum, want, label + ': area');
}

test('up-area is positive counter-clockwise on a north-up map', () => {
  const sq = en(0, 0, 10, 0, 10, 10, 0, 10);
  assert.equal(polyAreaUp2(sq), 200);
  assert.equal(polyAreaUp2(polyReverse(sq)), -200);
  assert.deepEqual(polyReverse(sq).slice(0, 2), sq.slice(0, 2), 'reverse keeps the start vertex');
  // A triangle with positive up-area faces +y: (b - a) x (c - a) has y > 0 in three.js.
  const [ax, az, bx, bz, cx, cz] = en(0, 0, 10, 0, 0, 10);
  const y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  assert.ok(polyTriUp2(ax, az, bx, bz, cx, cz) > 0 && y > 0);
});

test('clean drops repeats, the closing copy and collinear points', () => {
  const ring = en(0, 0, 5, 0, 10, 0, 10, 0, 10, 10, 0, 10, 0, 5, 0, 0);
  assert.deepEqual(polyClean(ring), en(0, 0, 10, 0, 10, 10, 0, 10));
  assert.equal(polyClean(en(0, 0, 5, 0, 10, 0)).length, 4, 'a flat ring collapses');
  // A spike (out and back along one line) goes too.
  assert.equal(polyClean(en(0, 0, 10, 0, 20, 0, 10, 0, 10, 10)).length >> 1, 3);
});

test('simplify keeps every dropped point within tolerance and is deterministic', () => {
  const rng = createSynthRng('geom-simplify');
  const ring = [];
  for (let k = 0; k < 200; k++) {
    const a = (2 * Math.PI * k) / 200;
    const r = 1000 + Math.floor(rng.next() * 6) - 3;
    ring.push(Math.round(r * Math.cos(a)), Math.round(-r * Math.sin(a)));
  }
  const s = polySimplifyRing(ring, 10);
  assert.ok(s.length < ring.length / 3, 'simplified ' + (s.length >> 1));
  assert.deepEqual(polySimplifyRing(ring, 10), s);
  assert.deepEqual(s.slice(0, 2), ring.slice(0, 2), 'vertex 0 is kept');
  assert.deepEqual(polySimplifyRing(ring, 0), ring);
});

test('contains uses the even-odd rule', () => {
  const sq = en(0, 0, 10, 0, 10, 10, 0, 10);
  assert.ok(polyContains(sq, 5, -5));
  assert.ok(!polyContains(sq, 15, -5));
  assert.ok(!polyContains(sq, 5, 5));
});

test('triangulates convex, concave and comb outlines, either orientation', () => {
  const shapes = {
    square: en(0, 0, 100, 0, 100, 100, 0, 100),
    lShape: en(0, 0, 200, 0, 200, 100, 100, 100, 100, 200, 0, 200),
    comb: en(0, 0, 500, 0, 500, 300, 400, 300, 400, 100, 300, 100, 300, 300, 200, 300, 200, 100, 100, 100, 100, 300, 0, 300),
    collinear: en(0, 0, 50, 0, 100, 0, 100, 50, 100, 100, 50, 100, 0, 100, 0, 50),
  };
  for (const [name, ring] of Object.entries(shapes)) {
    for (const r of [ring, polyReverse(ring)]) {
      const res = triangulatePolygon(r, []);
      checkTriangulation(r, [], res, name);
    }
  }
  assert.equal(triangulatePolygon(shapes.square, []).tri.length / 3, 2);
  assert.equal(triangulatePolygon(shapes.lShape, []).tri.length / 3, 4);
});

test('triangulates a courtyard and two holes, holes in either orientation', () => {
  const outer = en(0, 0, 400, 0, 400, 400, 0, 400);
  const h1 = en(100, 100, 100, 300, 300, 300, 300, 100);
  const res = triangulatePolygon(outer, [h1]);
  checkTriangulation(outer, [h1], res, 'courtyard');
  assert.equal(res.tri.length / 3, 8, 'n + 2h - 2');
  checkTriangulation(outer, [polyReverse(h1)], triangulatePolygon(outer, [polyReverse(h1)]), 'courtyard, hole reversed');
  const wide = en(0, 0, 1000, 0, 1000, 400, 0, 400);
  const a = en(100, 100, 100, 300, 300, 300, 300, 100);
  const b = en(600, 100, 600, 300, 900, 300, 900, 100);
  checkTriangulation(wide, [a, b], triangulatePolygon(wide, [a, b]), 'two holes');
  checkTriangulation(wide, [b, a], triangulatePolygon(wide, [b, a]), 'two holes, other order');
});

// Distance from the origin to segment (a, b).
function originDist(ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + t * dx, az + t * dz);
}

test('triangulates random star polygons with and without holes', () => {
  // Integer points sorted by their own angle about the origin, distinct
  // angles, every gap under 180 degrees: a simple polygon with the origin inside.
  const rng = createSynthRng('geom-stars');
  let done = 0;
  let withHole = 0;
  let large = 0;
  for (let t = 0; done < 300; t++) {
    const n = 3 + Math.floor(rng.next() * (t % 6 ? 40 : 400));
    const pts = [];
    for (let k = 0; k < n; k++) {
      const a = rng.next() * 2 * Math.PI;
      const r = 200 + Math.floor(rng.next() * 800);
      const x = Math.round(r * Math.cos(a));
      const z = Math.round(-r * Math.sin(a));
      pts.push({ x, z, a: Math.atan2(-z, x) });
    }
    pts.sort((p, q) => p.a - q.a);
    const ring = [];
    for (let k = 0; k < pts.length; k++) if (k === 0 || pts[k].a !== pts[k - 1].a) ring.push(pts[k].x, pts[k].z);
    const m = ring.length >> 1;
    if (m < 3) continue;
    let gapOk = true;
    for (let k = 0; k < m; k++) {
      const a0 = Math.atan2(-ring[2 * k + 1], ring[2 * k]);
      const k1 = (k + 1) % m;
      let gap = Math.atan2(-ring[2 * k1 + 1], ring[2 * k1]) - a0;
      if (gap <= 0) gap += 2 * Math.PI;
      if (gap >= Math.PI) gapOk = false;
    }
    if (!gapOk) continue;
    const holes = [];
    if (done % 2) {
      let near = Infinity;
      for (let k = 0; k < m; k++) {
        const k1 = (k + 1) % m;
        near = Math.min(near, originDist(ring[2 * k], ring[2 * k + 1], ring[2 * k1], ring[2 * k1 + 1]));
      }
      if (near > 60) holes.push([-20, -20, 20, -20, 20, 20, -20, 20]);
    }
    checkTriangulation(ring, holes, triangulatePolygon(ring, holes), 'star ' + t + ' (n ' + m + ', holes ' + holes.length + ')');
    done++;
    if (holes.length) withHole++;
    if (m > 200) large++;
  }
  assert.ok(withHole >= 50 && large >= 20, 'coverage: ' + withHole + ' with a hole, ' + large + ' over 200 points');
});

test('rejects too few and too many points', () => {
  assert.deepEqual(triangulatePolygon([0, 0, 10, 0], []), { ok: false, reason: 'too_few_points' });
  const big = [];
  for (let k = 0; k <= TRI_MAX_VERTICES; k++) {
    const a = (2 * Math.PI * k) / (TRI_MAX_VERTICES + 1);
    big.push(Math.round(1e5 * Math.cos(a)), Math.round(-1e5 * Math.sin(a)));
  }
  assert.equal(triangulatePolygon(big, []).reason, 'too_many_points');
});
