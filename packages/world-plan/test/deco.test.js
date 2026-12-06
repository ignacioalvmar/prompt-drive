// Roadside decoration (worlds-plan.md, WP6): profiles, tables and the clear
// raster that far terrain asks for trees and field walls.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DECO_PROFILES, DECO_LIMITS, checkDecoSegments, compileDeco, decoAt, isNativeDeco, createClearRaster,
} from '../src/deco.js';
import { runCorridor, normalAt, expandSegments } from '../src/recurrence.js';

test('profiles: rural removes nothing, the others clear walls, signs and a band', () => {
  assert.deepEqual(Object.keys(DECO_PROFILES), ['rural', 'motorway', 'suburban', 'urban', 'industrial']);
  assert.equal(isNativeDeco(DECO_PROFILES.rural), true);
  assert.equal(isNativeDeco(null), true);
  for (const name of ['motorway', 'suburban', 'urban', 'industrial']) {
    const p = DECO_PROFILES[name];
    assert.equal(isNativeDeco(p), false, name);
    assert.equal(p.walls, false, name);
    assert.equal(p.signs, false, name);
    assert.ok(p.grass > 0 && p.trees > p.grass, name);
    assert.equal(typeof p.label, 'string');
  }
  assert.ok(Object.isFrozen(DECO_PROFILES) && Object.isFrozen(DECO_PROFILES.urban));
  assert.equal(DECO_LIMITS.cell, 10);
});

test('checkDecoSegments returns a canonical copy or bad_deco', () => {
  const input = [[160, 'rural'], [220, 'urban']];
  const r = checkDecoSegments(input);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, input);
  assert.notEqual(r.value[0], input[0], 'a copy');
  const bad = [
    undefined, null, [], 'urban', [[10]], [[10, 'urban', 1]], [[0, 'urban']], [[-1, 'urban']], [[1.5, 'urban']],
    [['10', 'urban']], [[10, 'Urban']], [[10, 'city']], [[10, 'toString']], [[10, 7]], [[60000, 'rural'], [50000, 'urban']],
  ];
  for (const b of bad) {
    const e = checkDecoSegments(b);
    assert.equal(e.ok, false, JSON.stringify(b));
    assert.equal(e.code, 'bad_deco');
    assert.equal(typeof e.message, 'string');
  }
  assert.match(checkDecoSegments([[10, 'city']]).message, /known: rural, motorway, suburban, urban, industrial/);
  assert.equal(checkDecoSegments([[DECO_LIMITS.nodes, 'urban']]).ok, true);
});

test('decoAt serves each node its segment profile; the last runs on', () => {
  const c = compileDeco([[160, 'rural'], [220, 'urban'], [140, 'suburban'], [1, 'rural']]);
  assert.equal(c.nodes, 521);
  const at = (k) => decoAt(c, k) && decoAt(c, k).name;
  assert.equal(at(0), 'rural');
  assert.equal(at(159), 'rural');
  assert.equal(at(160), 'urban');
  assert.equal(at(379), 'urban');
  assert.equal(at(380), 'suburban');
  assert.equal(at(519), 'suburban');
  assert.equal(at(520), 'rural');
  assert.equal(at(1e7), 'rural');
  assert.equal(decoAt(c, -1), null);
  assert.equal(decoAt(c, 2.5), null);
  assert.equal(decoAt(c, NaN), null);
  assert.equal(decoAt(null, 3), null);
  // One shared frozen object per profile: the engine keeps it on every node.
  const u = decoAt(c, 200);
  assert.equal(decoAt(c, 300), u);
  assert.ok(Object.isFrozen(u));
  assert.deepEqual(u, { name: 'urban', walls: false, signs: false, grass: 25, trees: 120 });
  assert.equal(decoAt(compileDeco([[5, 'urban']]), 0), u, 'shared across tables');
});

// A straight road along +x: node normal (0, 1) is the driver's right (+z).
const nodeAt = (x, z) => ({ x, z, nx: 0, nz: 1 });

test('the raster clears a band of w + trees around a segment, conservatively', () => {
  const r = createClearRaster();
  assert.equal(r.cell, 10);
  assert.equal(r.clearedAt(0, 0), false);
  const n = r.add({ ax: 0, az: 0, bx: 100, bz: 0, w: 3, trees: 10, node: 7, start: null, end: null });
  assert.ok(n > 0);
  assert.equal(r.size(), n);
  // Every point within w + trees of the segment is cleared ...
  for (let x = -13; x <= 113; x += 0.5) {
    for (let z = -13; z <= 13; z += 0.5) {
      const dx = x < 0 ? x : x > 100 ? x - 100 : 0;
      if (Math.hypot(dx, z) <= 13) assert.equal(r.clearedAt(x, z), true, x + ',' + z);
    }
  }
  // ... and nothing farther than w + trees + a full cell diagonal.
  for (let x = -60; x <= 160; x += 1) {
    for (let z = -60; z <= 60; z += 1) {
      const dx = x < 0 ? x : x > 100 ? x - 100 : 0;
      if (Math.hypot(dx, z) > 13 + 10 * Math.SQRT2) assert.equal(r.clearedAt(x, z), false, x + ',' + z);
    }
  }
});

test('a segment clipped at its nodes keeps its band between their normal lines', () => {
  const r = createClearRaster();
  r.add({ ax: 0, az: 0, bx: 100, bz: 0, w: 3, trees: 40, node: 1, start: nodeAt(0, 0), end: nodeAt(100, 0) });
  assert.equal(r.clearedAt(50, 40), true);
  assert.equal(r.clearedAt(-5, 30), true, 'within half a diagonal behind the start line');
  assert.equal(r.clearedAt(105, -30), true, 'within half a diagonal past the end line');
  assert.equal(r.clearedAt(-15, 0), false, 'behind the start line');
  assert.equal(r.clearedAt(-25, 20), false);
  assert.equal(r.clearedAt(115, 0), false, 'past the end line');
  const open = createClearRaster();
  open.add({ ax: 0, az: 0, bx: 100, bz: 0, w: 3, trees: 40, node: 1, start: null, end: null });
  assert.equal(open.clearedAt(-15, 0), true, 'an unclipped end is a round cap');
  assert.equal(open.clearedAt(115, 0), true);
});

test('cells remember the newest node; prune forgets the old ones', () => {
  const r = createClearRaster();
  r.add({ ax: 0, az: 0, bx: 50, bz: 0, w: 3, trees: 20, node: 10, start: null, end: null });
  r.add({ ax: 50, az: 0, bx: 100, bz: 0, w: 3, trees: 20, node: 20, start: null, end: null });
  const both = r.size();
  assert.equal(r.clearedAt(5, 0), true);
  assert.equal(r.clearedAt(55, 0), true);
  assert.equal(r.prune(10), 0, 'nothing older than node 10');
  const removed = r.prune(15);
  assert.ok(removed > 0);
  assert.equal(r.size(), both - removed);
  assert.equal(r.clearedAt(5, 0), false, 'only node 10 cleared it');
  assert.equal(r.clearedAt(45, 0), true, 'node 20 cleared it too');
  assert.equal(r.clearedAt(95, 0), true);
  r.clear();
  assert.equal(r.size(), 0);
  assert.equal(r.clearedAt(95, 0), false);
});

test('a footprint ring clears every cell it touches, grown by its pad (WP16)', () => {
  const r = createClearRaster();
  // A 20 x 12 m L-shaped block (a notch cut from one corner), padded by 1 m.
  const ring = [100, 50, 120, 50, 120, 62, 110, 62, 110, 56, 100, 56];
  const n = r.addRing(ring, 7, 1);
  assert.ok(n > 0);
  assert.equal(r.size(), n);
  const inRing = (x, z) => {
    let inside = false;
    for (let i = 0, j = 5; i < 6; j = i++) {
      const [ax, az, bx, bz] = [ring[2 * j], ring[2 * j + 1], ring[2 * i], ring[2 * i + 1]];
      if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    }
    return inside;
  };
  const edgeDist = (x, z) => {
    let d = Infinity;
    for (let i = 0, j = 5; i < 6; j = i++) d = Math.min(d, segDist({ x: ring[2 * j], z: ring[2 * j + 1] }, { x: ring[2 * i], z: ring[2 * i + 1] }, x, z));
    return d;
  };
  for (let x = 90; x <= 130; x += 0.5) {
    for (let z = 40; z <= 72; z += 0.5) {
      const d = inRing(x, z) ? 0 : edgeDist(x, z);
      if (d <= 1) assert.equal(r.clearedAt(x, z), true, 'touched ' + x + ',' + z);
      if (d > 1 + 10 * Math.SQRT2) assert.equal(r.clearedAt(x, z), false, 'far ' + x + ',' + z);
    }
  }
  assert.equal(r.clearedAt(150, 55), false);
  // The newest node wins; prune forgets the footprint once the road is past it.
  assert.equal(r.prune(7), 0);
  assert.equal(r.prune(8), n);
  assert.equal(r.size(), 0);
  // Degenerate input marks nothing.
  assert.equal(r.addRing([0, 0, 1, 1], 1, 1), 0, 'two points');
  assert.equal(r.addRing([0, 0, NaN, 1, 2, 2], 1, 1), 0, 'non-finite');
  assert.equal(r.addRing(null, 1, 1), 0);
  assert.equal(r.size(), 0);
});

test('the raster ignores bands of zero and non-finite input; keys work far from the origin', () => {
  const r = createClearRaster();
  assert.equal(r.add(null), 0);
  assert.equal(r.add({ ax: 0, az: 0, bx: 5, bz: 0, w: 3, trees: 0, node: 1 }), 0);
  assert.equal(r.add({ ax: NaN, az: 0, bx: 5, bz: 0, w: 3, trees: 10, node: 1 }), 0);
  assert.equal(r.add({ ax: 0, az: 0, bx: 5, bz: 0, w: Infinity, trees: 10, node: 1 }), 0);
  assert.equal(r.size(), 0);
  for (const [x, z] of [[-123456.7, 98765.4], [4.2e6, -3.9e6], [-9.9e6, -9.9e6]]) {
    const s = createClearRaster();
    s.add({ ax: x, az: z, bx: x + 5, bz: z, w: 3, trees: 10, node: 1, start: null, end: null });
    assert.equal(s.clearedAt(x + 2, z + 12), true, x + ',' + z);
    assert.equal(s.clearedAt(x + 2, z + 40), false);
    assert.equal(s.clearedAt(x + 2 + 10, -z), false, 'no aliasing across the key space');
  }
  const coarse = createClearRaster(20);
  assert.equal(coarse.cell, 20);
});

// Engine-like road: the recurrence, node normals from their headings, each
// segment a -> b added with both nodes as clip lines (as WorldRoads does).
function roadFrom(segments) {
  const table = expandSegments(segments);
  const nodes = runCorridor({ x: 0, z: 0, a: 0 }, (k) => (k < table.length ? table[k] : 0), table.length + 20);
  for (const n of nodes) n.n = normalAt(n.a);
  return nodes;
}
const clipAt = (n) => ({ x: n.x, z: n.z, nx: n.n.x, nz: n.n.z });
const aheadOf = (n, x, z) => n.n.z * (x - n.x) - n.n.x * (z - n.z);
function segDist(a, b, x, z) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + t * dx - x, a.z + t * dz - z);
}

test('a zone band covers its slabs through an 80° turn and stops at the zone ends', () => {
  // Straight, an 80° left turn in 2 nodes, straight. Zone: suburban nodes 30-99.
  const nodes = roadFrom([[60, 0], [2, 1.5], [60, 0]]);
  const compiled = compileDeco([[30, 'rural'], [70, 'suburban'], [1, 'rural']]);
  const r = createClearRaster();
  const w = 3;
  const zone = [];
  for (let k = 1; k + 1 < nodes.length; k++) {
    const a = nodes[k - 1];
    const b = nodes[k];
    const d = decoAt(compiled, a.i);
    if (!(d.trees > 0)) continue;
    zone.push([a, b, d.trees]);
    r.add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, w, trees: d.trees, node: a.i, start: clipAt(a), end: clipAt(b) });
  }
  assert.equal(zone.length, 70);
  const hd = 5 * Math.SQRT2;
  let inside = 0;
  let cleared = 0;
  const xs = nodes.map((n) => n.x);
  const zs = nodes.map((n) => n.z);
  for (let x = Math.min(...xs) - 80; x <= Math.max(...xs) + 80; x += 2) {
    for (let z = Math.min(...zs) - 80; z <= Math.max(...zs) + 80; z += 2) {
      // Inside the footprint: in a zone segment's slab and within w + trees.
      const own = zone.some(([a, b, t]) => aheadOf(a, x, z) >= 0 && aheadOf(b, x, z) < 0 && segDist(a, b, x, z) <= w + t);
      const got = r.clearedAt(x, z);
      if (own) {
        inside++;
        assert.equal(got, true, 'uncleared footprint point ' + x + ',' + z);
      }
      if (got) {
        cleared++;
        // Cleared only near a zone slab: at most one cell diagonal outside.
        const near = zone.some(([a, b, t]) => aheadOf(a, x, z) >= -2 * hd && aheadOf(b, x, z) <= 2 * hd && segDist(a, b, x, z) <= w + t + 2 * hd);
        assert.equal(near, true, 'cleared outside the zone ' + x + ',' + z);
      }
    }
  }
  assert.ok(inside > 1000, 'the check saw the footprint (' + inside + ')');
  assert.ok(cleared >= inside);
  // Beside the rural road before the zone, 40 m out: native trees stay.
  assert.equal(r.clearedAt(nodes[20].x, nodes[20].z + 40), false);
  assert.equal(r.clearedAt(nodes[20].x, nodes[20].z - 40), false);
  assert.equal(r.clearedAt(nodes[40].x, nodes[40].z + 40), true);
});
