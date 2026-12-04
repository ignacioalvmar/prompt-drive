// Street kits (worlds-plan.md, WP8): the cross-section table, the apron, and
// the kerb and sidewalk geometry swept along engine-shaped road samples.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  KITS, KIT_KERB, KIT_LIMITS, KIT_OF_PROFILE, kitForProfile, kitOuter, kitApron, kitFaces, kitCaps, buildKerbArrays,
} from '../src/kits.js';
import { DECO_PROFILES, compileDeco, decoAt } from '../src/deco.js';
import { runCorridor, expandSegments } from '../src/recurrence.js';

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

/**
 * Road samples as the engine makes them (processCurve / stitchNormals):
 * 10 per node on the quadratic B-spline through node p, control point c and
 * the next node, normals by central differences, y = 0. Returns frames for
 * nodes [from, to) plus the closing sample of node `to`.
 */
function engineFrames(segments, from, to, w, kitAt) {
  const table = expandSegments(segments);
  const nodes = runCorridor({ x: 0, z: 0, a: 0 }, (k) => (k < table.length ? table[k] : 0), to + 2);
  const pts = [];
  for (let k = 0; k <= to; k++) {
    const p = nodes[k];
    const q = nodes[k + 1];
    for (let j = 0; j < 10; j++) {
      const t = j / 10;
      const ti = 1 - t;
      pts.push({
        k,
        x: ti * ti * p.x + 2 * ti * t * q.cx + t * t * q.x,
        z: ti * ti * p.z + 2 * ti * t * q.cz + t * t * q.z,
      });
    }
  }
  const frames = [];
  for (let m = from * 10; m <= to * 10; m++) {
    const a = pts[Math.max(0, m - 1)];
    const b = pts[m + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const kit = m === to * 10 ? kitAt(to) : kitAt(pts[m].k);
    frames.push({ x: pts[m].x, y: 0, z: pts[m].z, nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len, w, kit });
  }
  return frames;
}

function vec(arr, i) {
  return [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];
}

/** Every triangle's winding faces its vertex normal. */
function assertWinding(g) {
  for (let t = 0; t < g.indices.length; t += 3) {
    const [i0, i1, i2] = [g.indices[t], g.indices[t + 1], g.indices[t + 2]];
    const a = vec(g.positions, i0);
    const b = vec(g.positions, i1);
    const c = vec(g.positions, i2);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(cr[0], cr[1], cr[2]);
    if (len < 1e-9) continue;
    const nn = vec(g.normals, i0);
    const dot = (cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2]) / len;
    assert.ok(dot > 0.5, `triangle ${t / 3} faces away from its normal (${dot.toFixed(3)})`);
  }
}

test('kits: every decoration profile has a kit or none, and kerbed kits flatten a margin past the pavement', () => {
  assert.deepEqual(Object.keys(KIT_OF_PROFILE), Object.keys(DECO_PROFILES));
  assert.equal(kitForProfile('rural'), null);
  assert.equal(kitForProfile('nowhere'), null);
  assert.equal(kitForProfile(null), null);
  const urban = kitForProfile('urban');
  assert.equal(urban.name, 'street.urban');
  const nodeProfile = decoAt(compileDeco([[5, 'urban']]), 2);
  assert.equal(kitForProfile(nodeProfile), urban, 'a node profile resolves to the same kit');
  assert.equal(kitForProfile('urban'), urban, 'the same object each time');
  assert.ok(Object.isFrozen(urban) && Object.isFrozen(KITS));
  close(kitOuter(urban), 0.15 + 2.2, 1e-12, 'urban outer');
  close(urban.apron, 0.15 + 2.2 + KIT_LIMITS.apronMargin, 1e-9, 'urban apron');
  close(kitForProfile('suburban').apron, 0.15 + 1 + 1.6 + KIT_LIMITS.apronMargin, 1e-9, 'suburban apron');
  close(kitForProfile('industrial').apron, 0.15 + 2 + KIT_LIMITS.apronMargin, 1e-9, 'industrial apron');
  const motorway = kitForProfile('motorway');
  assert.equal(motorway.kerb, false);
  assert.equal(motorway.highway, true, 'the highway kit (hwkit.js)');
  assert.equal(urban.highway, false);
  assert.equal(motorway.apron, 0, 'its apron depends on the width: highwayKitApron');
  assert.deepEqual(kitFaces(motorway), []);
  assert.deepEqual(kitCaps(motorway), []);
  assert.equal(kitApron(null), 0);
});

test('kit faces: kerb face at the carriageway edge, kerb top, sidewalk top and a skirt into the ground', () => {
  const urban = kitForProfile('urban');
  const f = urban.faces;
  assert.deepEqual(f.map((x) => x.normal), ['in', 'up', 'up', 'out']);
  assert.deepEqual([f[0].a, f[0].b], [{ d: 0, y: -KIT_KERB.footing }, { d: 0, y: KIT_KERB.height }]);
  assert.deepEqual([f[2].a.d, f[2].b.d], [KIT_KERB.width, KIT_KERB.width + 2.2]);
  assert.equal(f[3].b.y, -KIT_LIMITS.skirt);
  // Suburban: a verge of engine ground between the kerb and the sidewalk.
  const sub = kitForProfile('suburban').faces;
  assert.deepEqual(sub.map((x) => x.normal), ['in', 'up', 'out', 'in', 'up', 'out']);
  assert.equal(sub[3].a.d, KIT_KERB.width + 1);
  // Every face is an edge of the section: up faces level, side faces vertical.
  for (const kit of [urban, kitForProfile('suburban'), kitForProfile('industrial')]) {
    for (const face of kit.faces) {
      if (face.normal === 'up') assert.equal(face.a.y, face.b.y);
      else assert.equal(face.a.d, face.b.d);
    }
  }
});

test('straight road: kerbs at the carriageway edge on both sides, one strip per face, sealed ends', () => {
  const urban = kitForProfile('urban');
  const frames = engineFrames([[20, 0]], 0, 8, 3.2, () => urban);
  assert.equal(frames.length, 81);
  const g = buildKerbArrays(frames, { originX: 0, originZ: 0 });
  assert.equal(g.runs.length, 1);
  const quads = 2 * urban.faces.length * 80;
  const caps = 2 * 2 * kitCaps(urban).length * 2; // 2 sides x 2 ends x caps x 2 triangles
  assert.equal(g.triangles, 2 * quads + caps);
  assert.equal(g.positions.length, g.normals.length);
  assert.equal(g.positions.length, g.colours.length);
  // Kerb face vertices (first face) sit at lateral +-w from the centreline.
  for (let i = 0; i < 2 * 81; i++) {
    const p = vec(g.positions, i);
    close(Math.abs(p[2]), 3.2, 1e-9, 'kerb face lateral');
  }
  assertWinding(g);
});

test('the 80° turn in 2 nodes: no folds on the inside, winding holds on both sides', () => {
  const urban = kitForProfile('urban');
  // test:deco's urban turn: nodes 241-242 at steer 1.5, 2+2 at 3.2 m (w = 6.4).
  const segs = [[30, 0], [2, 1.5], [30, 0]];
  const frames = engineFrames(segs, 24, 40, 6.4, () => urban);
  const g = buildKerbArrays(frames, {});
  assertWinding(g);
  // The outer sidewalk edge (face 2, the sidewalk top, point b) advances along
  // the road on both sides: consecutive points never step backwards.
  let minStep = Infinity;
  for (const strip of g.strips.filter((s) => s.face === 2)) {
    assert.equal(strip.count, 2 * frames.length);
    for (let k = 1; k < frames.length; k++) {
      const p0 = vec(g.positions, strip.base + 2 * (k - 1) + 1);
      const p1 = vec(g.positions, strip.base + 2 * k + 1);
      const f = frames[k];
      const fwd = [f.nz, -f.nx];
      const step = (p1[0] - p0[0]) * fwd[0] + (p1[2] - p0[2]) * fwd[1];
      minStep = Math.min(minStep, step);
      assert.ok(step > 0.05, `side ${strip.side} sample ${k} steps ${step.toFixed(3)} m`);
    }
  }
  assert.ok(minStep < 0.6, `the inside edge is shortened in the turn (min step ${minStep.toFixed(3)} m)`);
});

test('stretches joined at a shared frame meet exactly, and only real ends get caps', () => {
  const urban = kitForProfile('urban');
  const all = engineFrames([[10, 0], [2, -1.5], [20, 0]], 0, 16, 6.4, () => urban);
  const first = all.slice(0, 81);
  const second = all.slice(80);
  const g1 = buildKerbArrays(first, { capEnd: false });
  const g2 = buildKerbArrays(second, { capStart: false });
  const faces = urban.faces.length;
  assert.equal(g1.strips.length, 2 * faces);
  assert.equal(g2.strips.length, 2 * faces);
  // The last pair of each strip in g1 equals the first pair in g2.
  for (let s = 0; s < 2 * faces; s++) {
    const s1 = g1.strips[s];
    const s2 = g2.strips[s];
    assert.deepEqual([s1.side, s1.face], [s2.side, s2.face]);
    for (const e of [0, 1]) {
      const a = vec(g1.positions, s1.base + s1.count - 2 + e);
      const b = vec(g2.positions, s2.base + e);
      for (let c = 0; c < 3; c++) assert.equal(a[c], b[c]);
    }
  }
  const capTris = 2 * kitCaps(urban).length * 2; // two sides, one end
  assert.equal(g1.triangles, 2 * faces * 80 * 2 + capTris);
  assert.equal(g2.triangles, 2 * faces * 80 * 2 + capTris);
});

test('a side street mouth: a gap in one side, sealed on that side only (WP16)', () => {
  const urban = kitForProfile('urban');
  // Straight along +x, one sample per metre; the driver's right is +z.
  const frames = engineFrames([[20, 0]], 0, 8, 3.2, () => urban);
  for (let m = 30; m < 40; m++) frames[m].gapR = true;
  const g = buildKerbArrays(frames, {});
  assert.deepEqual(g.runs.map((r) => [r.s, r.e, r.gapL, r.gapR]), [[0, 30, false, false], [30, 40, false, true], [40, 80, false, false]]);
  for (let i = 0; i < g.positions.length / 3; i++) {
    const [x, , z] = vec(g.positions, i);
    if (z > 0) assert.ok(!(x > 30 + 1e-9 && x < 40 - 1e-9), `right-side vertex in the gap at x ${x}`);
  }
  // The left side runs on unbroken: vertices all along the gap.
  const leftXs = [];
  for (let i = 0; i < g.positions.length / 3; i++) if (vec(g.positions, i)[2] < 0) leftXs.push(vec(g.positions, i)[0]);
  for (let x = 31; x < 40; x++) assert.ok(leftXs.some((v) => Math.abs(v - x) < 1e-9), `left side at x ${x}`);
  // Quads: 80 samples a side, less the 10 of the gap; caps: both stretch ends
  // on each side, and the gap's two edges on the right.
  const faces = urban.faces.length;
  const capTris = kitCaps(urban).length * 2;
  assert.equal(g.triangles, 2 * faces * (80 + 70) + capTris * (2 + 4));
  assertWinding(g);
  // A gap on both sides makes no run there; on the left it mirrors the right.
  const both = engineFrames([[20, 0]], 0, 8, 3.2, () => urban);
  for (let m = 30; m < 40; m++) both[m].gapL = both[m].gapR = true;
  assert.deepEqual(buildKerbArrays(both, {}).runs.map((r) => [r.s, r.e]), [[0, 30], [40, 80]]);
  const left = engineFrames([[20, 0]], 0, 8, 3.2, () => urban);
  for (let m = 30; m < 40; m++) left[m].gapL = true;
  assert.equal(buildKerbArrays(left, {}).triangles, g.triangles);
});

test('stretch-end caps can be chosen per side', () => {
  const urban = kitForProfile('urban');
  const frames = engineFrames([[20, 0]], 0, 8, 3.2, () => urban);
  const capTris = kitCaps(urban).length * 2;
  const quads = 2 * urban.faces.length * 80 * 2;
  assert.equal(buildKerbArrays(frames, {}).triangles, quads + 4 * capTris);
  assert.equal(buildKerbArrays(frames, { capStart: false, capEnd: false }).triangles, quads);
  const g = buildKerbArrays(frames, { capStart: [false, true], capEnd: [true, false] });
  assert.equal(g.triangles, quads + 2 * capTris);
  // The right side's start cap and the left side's end cap: the vertices
  // outside the swept strips.
  const inStrip = new Set();
  for (const s of g.strips) for (let i = s.base; i < s.base + s.count; i++) inStrip.add(i);
  let capVerts = 0;
  for (let i = 0; i < g.positions.length / 3; i++) {
    if (inStrip.has(i)) continue;
    capVerts++;
    const [x, , z] = vec(g.positions, i);
    assert.ok((z > 0 && Math.abs(x) < 1e-9) || (z < 0 && Math.abs(x - 80) < 1e-9), `cap vertex at ${x}, ${z}`);
  }
  assert.ok(capVerts > 0);
  assertWinding(g);
});

test('a kit change mid-stretch makes two runs; a rural stretch makes nothing', () => {
  const urban = kitForProfile('urban');
  const sub = kitForProfile('suburban');
  const frames = engineFrames([[20, 0]], 0, 8, 3, (k) => (k < 4 ? urban : sub));
  const g = buildKerbArrays(frames, {});
  assert.equal(g.runs.length, 2);
  assert.deepEqual(g.runs.map((r) => [r.kit.name, r.s, r.e]), [['street.urban', 0, 40], ['street.suburban', 40, 80]]);
  assertWinding(g);
  const none = buildKerbArrays(engineFrames([[20, 0]], 0, 8, 3, () => null), {});
  assert.equal(none.triangles, 0);
  assert.equal(none.positions.length, 0);
  // Urban then rural: the kerb runs to the end of the last urban node.
  const ends = buildKerbArrays(engineFrames([[20, 0]], 0, 8, 3, (k) => (k < 3 ? urban : null)), {});
  assert.deepEqual(ends.runs.map((r) => [r.s, r.e]), [[0, 30]]);
});
