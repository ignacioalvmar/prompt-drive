// Highway kit (worlds-plan.md, WP10): the cross-section, the seeded layout of
// overpasses, gantries and noise walls, and the geometry swept along
// engine-shaped road samples.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HIGHWAY_KIT, HIGHWAY_KIT_STREAM, HIGHWAY_KIT_VERSION, HIGHWAY_FEATURE_RULES,
  highwayKitOffsets, highwayKitApron, highwayKitWalls, createHighwayFeatures, buildHighwayArrays,
} from '../src/hwkit.js';
import { kitForProfile } from '../src/kits.js';
import { DECO_PROFILES } from '../src/deco.js';
import { createSynthRng } from '../src/synth/rng.js';
import { runCorridor, expandSegments } from '../src/recurrence.js';

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const KIT = kitForProfile('motorway');

/**
 * Road samples as the engine makes them (see kits.test.js): 10 per node on
 * the quadratic B-spline, normals by central differences, rising 1 cm per
 * sample. Frames for nodes [from, to] with k, lanes and the motorway kit.
 */
function engineFrames(segments, from, to, w) {
  const table = expandSegments(segments);
  const nodes = runCorridor({ x: 0, z: 0, a: 0 }, (k) => (k < table.length ? table[k] : 0), to + 2);
  const pts = [];
  for (let k = 0; k <= to; k++) {
    const p = nodes[k];
    const q = nodes[k + 1];
    for (let j = 0; j < 10; j++) {
      const t = j / 10;
      const ti = 1 - t;
      pts.push({ k: k + j / 10, x: ti * ti * p.x + 2 * ti * t * q.cx + t * t * q.x, z: ti * ti * p.z + 2 * ti * t * q.cz + t * t * q.z });
    }
  }
  const frames = [];
  for (let m = from * 10; m <= to * 10; m++) {
    const a = pts[Math.max(0, m - 1)];
    const b = pts[m + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    frames.push({ x: pts[m].x, y: 3 + 0.01 * m, z: pts[m].z, nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len, w, lanes: 3, k: pts[m].k, kit: KIT });
  }
  return frames;
}

function vec(arr, i) {
  return [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];
}

/** Every triangle's winding faces its vertex normal; no NaN anywhere. */
function assertMesh(g, label) {
  for (const key of ['positions', 'normals', 'colours', 'uvs', 'lanes']) {
    if (g[key]) assert.ok(g[key].every(Number.isFinite), `${label}: ${key} finite`);
  }
  for (let t = 0; t < g.indices.length; t += 3) {
    const [i0, i1, i2] = [g.indices[t], g.indices[t + 1], g.indices[t + 2]];
    const a = vec(g.positions, i0);
    const b = vec(g.positions, i1);
    const c = vec(g.positions, i2);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(cr[0], cr[1], cr[2]);
    assert.ok(len > 1e-9, `${label}: triangle ${t / 3} is degenerate`);
    const nn = vec(g.normals, i0);
    const dot = (cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2]) / len;
    assert.ok(dot > 0.2, `${label}: triangle ${t / 3} faces away from its normal (${dot.toFixed(3)})`);
  }
}

test('cross-section: shoulders, median, mirrored carriageway, rails and walls from the carriageway edge', () => {
  assert.equal(HIGHWAY_KIT_VERSION, 1);
  assert.equal(HIGHWAY_KIT_STREAM, 'highway/kit/v1');
  const o = highwayKitOffsets(5.25);
  assert.deepEqual(o.left, { shoulder: 7.75, rail: 8.25, wall: 9.75, outer: 10 });
  // The mirrored carriageway is as wide as the engine's (2w) and starts 4 m
  // past its edge, the median barrier centred in between.
  close(o.right.farEnd - o.right.far, 10.5, 1e-12, 'far carriageway width');
  close(o.right.barrier, (5.25 + o.right.far) / 2, 1e-12, 'barrier centred in the median');
  assert.ok(o.right.shoulder < o.right.barrier - HIGHWAY_KIT.barrier[0][0], 'inner shoulder clear of the barrier');
  assert.ok(o.right.farEnd < o.right.farShoulder && o.right.farShoulder < o.right.rail && o.right.rail < o.right.wall);
  // Collision: the guardrail face, the foot of the barrier.
  assert.deepEqual(highwayKitWalls(5.25), { left: 8.25, right: 5.25 + 2 - 0.32 });
  // The apron holds the ground flat past the far noise wall.
  assert.equal(highwayKitApron(5.25), 19.85);
  for (const w of [3.5, 5.25, 5.875]) {
    const off = highwayKitOffsets(w);
    assert.ok(highwayKitApron(w) >= off.right.outer - w + 0.5, 'apron covers the far wall at w ' + w);
    // The motorway profile keeps grass and trees off the kit up to 3 lanes.
    assert.ok(DECO_PROFILES.motorway.grass >= off.right.outer - w, 'grass clear at w ' + w);
    assert.ok(DECO_PROFILES.motorway.trees > DECO_PROFILES.motorway.grass);
  }
  assert.ok(highwayKitApron(5.25) <= 20, 'within the engine patch cap');
});

test('features: an overpass every 1.2-2.5 km, gantries clear of them, walls inside their block', () => {
  const R = HIGHWAY_FEATURE_RULES;
  for (const seed of ['3b2f86cd', 'b4e6eba7', 'highway']) {
    const rng = createSynthRng(seed, HIGHWAY_KIT_STREAM);
    const f = createHighwayFeatures(rng);
    const all = f.inRange(0, 100000);
    const op = all.overpasses;
    assert.ok(op[0] >= R.firstOverpass.min && op[0] <= R.firstOverpass.max, seed + ' first overpass ' + op[0]);
    for (let i = 1; i < op.length; i++) {
      const gap = op[i] - op[i - 1];
      assert.ok(gap >= 120 && gap <= 250, `${seed}: overpass gap ${gap} nodes`);
    }
    // 11 numbers per block, whatever the block holds.
    assert.equal(rng.draws(), 11 * f.stats().overpasses);
    // Blocks closed by an overpass in range.
    const lastOp = op[op.length - 1];
    for (const g of all.gantries.filter((x) => x.node < lastOp)) {
      const before = op.filter((k) => k < g.node).pop() || 0;
      const after = op.find((k) => k > g.node);
      assert.ok(g.node - before >= R.clear && after - g.node >= R.clear, `${seed}: gantry ${g.node} clear of overpasses`);
    }
    for (let i = 1; i < all.gantries.length; i++) assert.ok(all.gantries[i].node >= all.gantries[i - 1].node, 'gantries in order');
    for (const w of all.walls.filter((x) => x.from < lastOp)) {
      const len = w.to - w.from;
      const before = op.filter((k) => k <= w.from).pop() || 0;
      const after = op.find((k) => k > w.from);
      assert.ok(len >= R.wallLength.min && len <= R.wallLength.max, 'wall length ' + len);
      assert.ok(w.from >= before && w.to <= after, 'wall inside its block');
      assert.ok(w.side === -1 || w.side === 1);
    }
    // Shares near the rules over ~500 blocks.
    const blocks = op.length;
    assert.ok(Math.abs(all.gantries.filter((g) => !g.far).length / blocks - R.gantry) < 0.1);
    assert.ok(Math.abs(all.walls.length / (2 * blocks) - R.wall) < 0.1);
  }
});

test('features: a pure function of the seed, in any order of asking', () => {
  const mk = () => createHighwayFeatures(createSynthRng('b4e6eba7', HIGHWAY_KIT_STREAM));
  const a = mk();
  const whole = JSON.stringify(a.inRange(0, 20000));
  const b = mk();
  b.inRange(15000, 15100);
  b.inRange(3, 7);
  assert.equal(JSON.stringify(b.inRange(0, 20000)), whole);
  const other = createHighwayFeatures(createSynthRng('3b2f86cd', HIGHWAY_KIT_STREAM)).inRange(0, 20000);
  assert.notEqual(JSON.stringify(other), whole, 'another seed, another layout');
  // inRange is inclusive and returns walls that touch the range.
  const one = a.inRange(a.inRange(0, 1000).overpasses[2], a.inRange(0, 1000).overpasses[2]);
  assert.equal(one.overpasses.length, 1);
});

test('geometry: finite, wound to face its normals, paving 1 cm above the samples', () => {
  // A straight, a 90 m radius-ish bend and a straight.
  const frames = engineFrames([[30, 0], [20, 0.12], [30, 0]], 10, 50, 5.25);
  const out = buildHighwayArrays(frames, {
    objects: [{ type: 'overpass', node: 20 }, { type: 'gantry', node: 30 }, { type: 'gantry', node: 34, far: true }],
    walls: [{ side: -1, from: 12, to: 40 }, { side: 1, from: 30, to: 60 }],
    groundAt: () => 1,
  });
  assert.equal(out.runs.length, 1);
  assertMesh(out.kit, 'kit');
  assertMesh(out.road, 'road');
  // Paving: four strips, two vertices per frame each, at the sample's y + 0.01.
  assert.equal(out.road.positions.length / 3, 4 * 2 * frames.length);
  for (let s = 0; s < 4; s++) {
    for (const m of [0, 137, frames.length - 1]) {
      const v = vec(out.road.positions, s * 2 * frames.length + 2 * m);
      close(v[1], frames[m].y + 0.01, 1e-9, `strip ${s} frame ${m} height`);
    }
  }
  // The mirrored carriageway carries the engine's lane parameters, one-way.
  const far = 2 * 2 * frames.length;
  assert.deepEqual(out.road.lanes.slice(3 * far, 3 * far + 3), [5.25, 3, -1]);
  assert.deepEqual(out.road.uvs.slice(2 * far, 2 * far + 4).filter((_, i) => i % 2 === 0), [0, 1]);
  // Unmarked strips: a half-width the marking lines never reach.
  assert.equal(out.road.lanes[0], 100);
  assert.equal(out.triangles, (out.kit.indices.length + out.road.indices.length) / 3);
});

test('geometry: two chunks meet with no seam: same triangles, no caps, dashes in phase', () => {
  const frames = engineFrames([[40, 0], [30, -0.08], [40, 0]], 0, 64, 5.25);
  const opts = { objects: [{ type: 'overpass', node: 31 }, { type: 'gantry', node: 12 }], walls: [{ side: -1, from: 20, to: 45 }], groundAt: () => 0 };
  const whole = buildHighwayArrays(frames, opts);
  // Chunk boundary at node 32 (frame 320), shared by both halves.
  const a = buildHighwayArrays(frames.slice(0, 321), Object.assign({}, opts, { capEnd: false }));
  const b = buildHighwayArrays(frames.slice(320), Object.assign({}, opts, { capStart: false }));
  assert.equal(a.kit.indices.length + b.kit.indices.length, whole.kit.indices.length, 'kit triangles');
  assert.equal(a.road.indices.length + b.road.indices.length, whole.road.indices.length, 'paving triangles');
  // The boundary frame: the same paving vertices, the dash pattern in phase.
  for (let s = 0; s < 4; s++) {
    const ia = s * 2 * 321 + 2 * 320;
    const ib = s * 2 * (frames.length - 320);
    assert.deepEqual(vec(a.road.positions, ia), vec(b.road.positions, ib));
    const fa = (a.road.uvs[2 * ia + 1] * 0.5) % 1;
    const fb = (b.road.uvs[2 * ib + 1] * 0.5) % 1;
    close(fa, fb, 1e-9, 'dash phase of strip ' + s);
  }
  // An object on the boundary node belongs to the chunk it starts.
  const on = { objects: [{ type: 'gantry', node: 32 }], walls: [] };
  const ta = buildHighwayArrays(frames.slice(0, 321), Object.assign({}, on, { capEnd: false }));
  const tb = buildHighwayArrays(frames.slice(320), Object.assign({}, on, { capStart: false }));
  const plain = buildHighwayArrays(frames.slice(0, 321), { capEnd: false });
  assert.equal(ta.kit.indices.length, plain.kit.indices.length, 'not in the chunk it closes');
  assert.ok(tb.kit.indices.length > buildHighwayArrays(frames.slice(320), { capStart: false }).kit.indices.length);
});

test('overpass: 5.3 m clear over the road, from beyond one wall to beyond the other, ramps to the ground', () => {
  const frames = engineFrames([[60, 0]], 0, 40, 5.25);
  const base = buildHighwayArrays(frames, {}).kit.positions.length / 3;
  const out = buildHighwayArrays(frames, { objects: [{ type: 'overpass', node: 20 }], groundAt: () => -2 });
  const P = [];
  for (let i = base; i < out.kit.positions.length / 3; i++) P.push(vec(out.kit.positions, i));
  // The straight runs along +x (a = 0): n = (0, 1), the road at z = 0.
  const f = frames[200];
  const top = Math.max(...frames.filter((g) => Math.abs(g.k - 20) <= 0.8).map((g) => g.y + 0.01));
  const o = highwayKitOffsets(5.25);
  // The deck's underside (its dark face) is 5.3 m over the highest road
  // sample and spans the whole road, wall to wall.
  const under = [];
  for (let i = base; i < out.kit.positions.length / 3; i++) {
    const c = vec(out.kit.colours, i);
    if (Math.abs(c[0] - 0.36) < 1e-9 && Math.abs(c[2] - 0.34) < 1e-9) under.push(vec(out.kit.positions, i));
  }
  assert.equal(under.length, 4);
  for (const p of under) close(p[1], top + HIGHWAY_KIT.overpass.clearance, 1e-9, 'deck underside');
  assert.ok(Math.min(...under.map((p) => p[2])) < -o.left.outer && Math.max(...under.map((p) => p[2])) > o.right.outer);
  assert.ok(Math.min(...under.map((p) => p[0])) <= f.x - 5.99 && Math.max(...under.map((p) => p[0])) >= f.x + 5.99);
  // Nothing of the overpass stands on the road: its lowest parts between the
  // walls are the deck.
  for (const p of P) {
    if (p[2] > -o.left.outer && p[2] < o.right.outer) assert.ok(p[1] >= top + HIGHWAY_KIT.overpass.clearance - 1e-9, `vertex at ${p} over the road`);
  }
  // The deck reaches past both noise walls, and the ramps reach the ground.
  assert.ok(Math.min(...P.map((p) => p[2])) < -(o.left.outer + 60));
  assert.ok(Math.max(...P.map((p) => p[2])) > o.right.outer + 60);
  assert.ok(Math.min(...P.map((p) => p[1])) <= -2 - 1, 'buried below the ground');
});

test('gantries face their traffic; noise walls face the road', () => {
  const frames = engineFrames([[60, 0]], 0, 40, 5.25);
  const blue = (out) => {
    const n = [];
    for (let i = 0; i < out.kit.colours.length / 3; i++) {
      const c = vec(out.kit.colours, i);
      if (c[2] > 0.4 && c[0] < 0.1) n.push(vec(out.kit.normals, i));
    }
    return n;
  };
  // The road runs along +x: the ego carriageway's signs face -x, the far one's +x.
  const near = blue(buildHighwayArrays(frames, { objects: [{ type: 'gantry', node: 20 }] }));
  assert.ok(near.length >= 8 && near.every((n) => n[0] < -0.99));
  const far = blue(buildHighwayArrays(frames, { objects: [{ type: 'gantry', node: 20, far: true }] }));
  assert.ok(far.length >= 8 && far.every((n) => n[0] > 0.99));
  // Noise wall panels (their colour) on the left face +z... the road is at z = 0, the left wall at z < 0: they face +z.
  const out = buildHighwayArrays(frames, { walls: [{ side: -1, from: 5, to: 30 }, { side: 1, from: 5, to: 30 }] });
  let left = 0;
  let right = 0;
  for (let i = 0; i < out.kit.colours.length / 3; i++) {
    const c = vec(out.kit.colours, i);
    if (Math.abs(c[0] - 0.44) < 1e-9 && Math.abs(c[1] - 0.52) < 1e-9) {
      const p = vec(out.kit.positions, i);
      const n = vec(out.kit.normals, i);
      if (p[2] < 0) { left++; assert.ok(n[2] > 0.99, 'left panel faces the road'); }
      else { right++; assert.ok(n[2] < -0.99, 'right panel faces the road'); }
    }
  }
  assert.ok(left > 0 && right > 0);
});

test('right-hand traffic: the kit is the left-hand one reflected about the centre line', () => {
  // A straight along +x at z = 0 (n = +z), so the reflection is z -> -z.
  const frames = engineFrames([[60, 0]], 0, 40, 5.25);
  const opts = {
    objects: [{ type: 'overpass', node: 12 }, { type: 'gantry', node: 25 }, { type: 'gantry', node: 28, far: true }],
    walls: [{ side: -1, from: 5, to: 30 }, { side: 1, from: 18, to: 38 }],
    groundAt: () => -1,
  };
  const lh = buildHighwayArrays(frames, opts);
  for (const hand of [-1, 'right']) {
    const rh = buildHighwayArrays(frames, Object.assign({}, opts, { hand }));
    for (const part of ['kit', 'road']) {
      const a = lh[part];
      const b = rh[part];
      assert.equal(b.positions.length, a.positions.length, part + ' vertex count');
      assert.equal(b.indices.length, a.indices.length, part + ' triangle count');
      for (let i = 0; i < a.positions.length; i += 3) {
        close(b.positions[i], a.positions[i], 1e-9, `${part} x ${i / 3}`);
        close(b.positions[i + 1], a.positions[i + 1], 1e-9, `${part} y ${i / 3}`);
        close(b.positions[i + 2], -a.positions[i + 2], 1e-9, `${part} z ${i / 3}`);
        close(b.normals[i], a.normals[i], 1e-9, `${part} normal x ${i / 3}`);
        close(b.normals[i + 2], -a.normals[i + 2], 1e-9, `${part} normal z ${i / 3}`);
      }
      // Same colours, uvs and lane parameters; every triangle still faces out.
      for (const key of ['colours', 'uvs', 'lanes']) if (a[key]) assert.deepEqual(b[key], a[key], part + ' ' + key);
      assertMesh(b, part + ' (right-hand)');
    }
  }
  // 1 and 'left' are the default.
  assert.deepEqual(buildHighwayArrays(frames, Object.assign({}, opts, { hand: 'left' })).kit.positions, lh.kit.positions);
  assert.deepEqual(buildHighwayArrays(frames, Object.assign({}, opts, { hand: 1 })).kit.indices, lh.kit.indices);
  // On a bend the reflection is node by node: still finite and wound outward.
  const bend = engineFrames([[30, 0], [20, 0.12], [30, 0]], 10, 50, 5.25);
  const rb = buildHighwayArrays(bend, Object.assign({}, opts, { hand: -1, objects: [{ type: 'overpass', node: 20 }, { type: 'gantry', node: 30 }] }));
  assertMesh(rb.kit, 'bend kit (right-hand)');
  assertMesh(rb.road, 'bend road (right-hand)');
  // Collision walls: the guardrail on the right, the median barrier on the left.
  assert.deepEqual(highwayKitWalls(5.25, -1), { left: 5.25 + 2 - 0.32, right: 8.25 });
  assert.deepEqual(highwayKitWalls(5.25, 'right'), highwayKitWalls(5.25, -1));
  assert.deepEqual(highwayKitWalls(5.25, 'left'), highwayKitWalls(5.25));
});

test('right-hand traffic: gantry signs still face their own traffic', () => {
  const frames = engineFrames([[60, 0]], 0, 40, 5.25);
  for (const far of [false, true]) {
    const out = buildHighwayArrays(frames, { hand: -1, objects: [{ type: 'gantry', node: 20, far }] });
    let n = 0;
    for (let i = 0; i < out.kit.colours.length / 3; i++) {
      const c = vec(out.kit.colours, i);
      if (!(c[2] > 0.4 && c[0] < 0.1)) continue;
      n++;
      const nn = vec(out.kit.normals, i);
      assert.ok(far ? nn[0] > 0.99 : nn[0] < -0.99, 'sign faces ' + (far ? '+x' : '-x'));
      // Over the ego carriageway (z in [-w, w]) or the far one (z < -w - 4).
      const p = vec(out.kit.positions, i);
      assert.ok(far ? p[2] < -5.25 - 4 + 1e-9 : Math.abs(p[2]) <= 5.25 + 1e-9, 'sign over its carriageway: z ' + p[2]);
    }
    assert.ok(n >= 8);
  }
});

test('only frames of a highway kit get it; a kit change closes the run with caps', () => {
  const frames = engineFrames([[60, 0]], 0, 30, 5.25);
  for (const f of frames) if (f.k >= 20) f.kit = null;
  const out = buildHighwayArrays(frames, {});
  assert.equal(out.runs.length, 1);
  assert.equal(out.runs[0].e, 200);
  const none = buildHighwayArrays(frames.map((f) => Object.assign({}, f, { kit: kitForProfile('urban') })), {});
  assert.equal(none.triangles, 0);
  assert.equal(buildHighwayArrays([], {}).triangles, 0);
});
