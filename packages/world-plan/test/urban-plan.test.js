// Urban plan (worlds-plan.md WP19): the street wall, corners, cross streets
// and facade paving beside an urban road, chunk by chunk from the seed.
// Checked against a full corridor of the same road, in any order, and pinned
// by chunk hashes.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createSynthCorridor } from '../src/synth/build.js';
import { createUrbanPlan, URBAN_PLAN_VERSION, URBAN_CHUNK, URBAN_PLAN_RULES } from '../src/urban/plan.js';
import { mkCorridor, mkClearance, mkNearest } from '../src/mapkit/plan.js';
import { mkArrays, mkRoadArrays, mkBuildingArrays, mkStreetArrays, mkWalkArrays } from '../src/mapkit/mesh.js';
import { runCorridor } from '../src/recurrence.js';

const SEEDS = ['3b2f86cd', 'b4e6eba7', 'prompt drive'];
const CHUNKS = 120;
const W = 3.25;
// The urban street kit's pavement beyond the carriageway (kitOuter).
const OUTER = 2.35;
const ORIGIN = { x: 0, z: 0, a: Math.PI / 2 };

function planOf(seed, opts) {
  const corridor = createSynthCorridor('urban', seed).corridor;
  return createUrbanPlan(Object.assign({ seed, steerAt: corridor.steerAt, widthAt: () => W, outerAt: () => OUTER }, opts || {}));
}

// One plan of CHUNKS chunks per seed, with a full corridor of its road.
const runs = new Map();
function run(seed) {
  if (!runs.has(seed)) {
    const plan = planOf(seed);
    const chunks = [];
    for (let c = 0; c < CHUNKS; c++) chunks.push(plan.chunk(c));
    const steerAt = createSynthCorridor('urban', seed).corridor.steerAt;
    const full = mkCorridor({ pose0: ORIGIN, steerAt, widthAt: () => W, outerAt: () => OUTER, nodes: CHUNKS * URBAN_CHUNK + 160 });
    runs.set(seed, { plan, chunks, full, steerAt });
  }
  return runs.get(seed);
}

/** Pairs of [x, z] points of a flat ring. */
function pts(ring) {
  const out = [];
  for (let i = 0; i + 1 < ring.length; i += 2) out.push([ring[i], ring[i + 1]]);
  return out;
}

/** Gap between two convex rings (the largest separating-axis gap), negative when they overlap. */
function gap(a, b) {
  const pa = pts(a);
  const pb = pts(b);
  let best = -Infinity;
  for (const poly of [pa, pb]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const ax = -(q[1] - p[1]);
      const az = q[0] - p[0];
      const l = Math.hypot(ax, az);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const v of pa) { const s = (v[0] * ax + v[1] * az) / l; a0 = Math.min(a0, s); a1 = Math.max(a1, s); }
      for (const v of pb) { const s = (v[0] * ax + v[1] * az) / l; b0 = Math.min(b0, s); b1 = Math.max(b1, s); }
      best = Math.max(best, b0 - a1, a0 - b1);
    }
  }
  return best;
}

function inTri(P, a, b, c) {
  const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = s(a, b, P);
  const d2 = s(b, c, P);
  const d3 = s(c, a, P);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/** Triangles of a strip of [x, z, y] edges. */
function strip(left, right) {
  const out = [];
  const nl = left.length / 3;
  const nr = right.length / 3;
  const L = (i) => { const j = Math.min(i, nl - 1); return [left[3 * j], left[3 * j + 1]]; };
  const R = (i) => { const j = Math.min(i, nr - 1); return [right[3 * j], right[3 * j + 1]]; };
  for (let i = 0; i + 1 < Math.max(nl, nr); i++) out.push([L(i), R(i), R(i + 1)], [L(i), R(i + 1), L(i + 1)]);
  return out;
}

/** Points just inside a footprint: its centre and its edges inset 5 cm. */
function probes(r) {
  const n = r.length / 2;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) { cx += r[2 * i]; cz += r[2 * i + 1]; }
  cx /= n;
  cz /= n;
  const out = [[cx, cz]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let t = 0; t < 1; t += 0.1) {
      const px = r[2 * i] + t * (r[2 * j] - r[2 * i]);
      const pz = r[2 * i + 1] + t * (r[2 * j + 1] - r[2 * i + 1]);
      const l = Math.hypot(cx - px, cz - pz) || 1;
      out.push([px + ((cx - px) / l) * 0.05, pz + ((cz - pz) / l) * 0.05]);
    }
  }
  return out;
}

test('the urban plan is versioned and laid out in 16-node chunks', () => {
  assert.equal(URBAN_PLAN_VERSION, 1);
  assert.equal(URBAN_CHUNK, 16);
  assert.ok(Object.isFrozen(URBAN_PLAN_RULES));
  const plan = planOf('3b2f86cd');
  assert.equal(plan.chunkNodes, 16);
  assert.equal(plan.chunk(-1), null);
  assert.equal(plan.chunk(1.5), null);
  assert.equal(plan.hash(-1), null);
  const ch = plan.chunk(7);
  assert.equal(ch.c, 7);
  assert.equal(ch.k0, 7 * 16);
  assert.ok(ch.k1 >= 8 * 16 && ch.k1 - ch.k0 <= plan.reach, `k1 ${ch.k1}`);
  // The plan's frame is the engine's: node 0 at the origin heading +z.
  const nodes = runCorridor(ORIGIN, createSynthCorridor('urban', '3b2f86cd').corridor.steerAt, 3000);
  for (const k of [0, 1, 63, 64, 65, 999, 2999]) {
    const p = plan.poseAt(k);
    assert.deepEqual([p.i, p.x, p.z, p.a], [k, nodes[k].x, nodes[k].z, nodes[k].a], 'node ' + k);
    const q = plan.walk.idealAt(k);
    assert.deepEqual(plan.driftAt(k), [nodes[k].x - q.x, nodes[k].z - q.z]);
  }
});

test('chunk hashes are pinned and independent of the order chunks are asked for', () => {
  const seed = '3b2f86cd';
  const a = planOf(seed);
  // Golden: the first four chunks of seed 3b2f86cd (URBAN_PLAN_VERSION 1).
  assert.deepEqual([0, 1, 2, 3].map((c) => a.hash(c)), [
    '633bb7d182c872effeea4698149119bf315eb8e95f6140a192edeef1b3ae51b0',
    'c896c0307eae08790b84a7ba63312ab487b0ba7daf6cde46cb10391af22a1890',
    '164039a6f16a0190c5b6fea19949e2063bd14a96c54fbb309d06c5a2cfb3a4a8',
    'cf90d888b2c0cacd30644975ee8930d47db9e8a593d4096249c4b2912e01d847',
  ]);
  const forward = [];
  for (let c = 0; c < 80; c++) forward.push(a.hash(c));
  const b = planOf(seed);
  for (let c = 79; c >= 0; c--) assert.equal(b.hash(c), forward[c], 'backwards, chunk ' + c);
  const c3 = planOf(seed);
  for (const c of [61, 3, 77, 40, 0, 79, 12, 55, 25, 70]) assert.equal(c3.hash(c), forward[c], 'scattered, chunk ' + c);
  // A walk handed in (the runtime's, shared with the corridor) plans the same.
  const syn = createSynthCorridor('urban', seed);
  const d = createUrbanPlan({ seed, steerAt: syn.corridor.steerAt, widthAt: () => W, outerAt: () => OUTER, walk: syn.source.walk });
  for (const c of [5, 0, 33]) assert.equal(d.hash(c), forward[c], 'shared walk, chunk ' + c);
  assert.notEqual(planOf('b4e6eba7').hash(5), forward[5]);
});

test('every footprint clears the road, its kerb and its sidewalk', () => {
  for (const seed of SEEDS) {
    const { chunks, full } = run(seed);
    let worst = Infinity;
    for (const ch of chunks) {
      assert.equal(ch.stats.violations, 0, `${seed}: chunk ${ch.c}`);
      assert.equal(ch.stats.dropped, 0, `${seed}: chunk ${ch.c} dropped a building`);
      for (const b of ch.buildings) worst = Math.min(worst, mkClearance(full, b.outer).margin);
    }
    assert.ok(worst >= -1e-3, `${seed}: a footprint ${-worst} m into the road`);
    // The street wall stands at the facade line: 0.1 m beyond the clearance rule.
    assert.ok(worst < 0.2, `${seed}: the nearest facade is ${worst} m beyond the rule`);
  }
});

test('buildings abut but never overlap, each id once', () => {
  for (const seed of SEEDS) {
    const all = run(seed).chunks.flatMap((ch) => ch.buildings);
    const ids = new Set(all.map((b) => b.id));
    assert.equal(ids.size, all.length, `${seed}: ids are unique`);
    let overlaps = 0;
    let touching = 0;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i].outer;
        const b = all[j].outer;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 80) continue;
        const g = gap(a, b);
        if (g < -0.01) overlaps += 1;
        else if (g < 0.01) touching += 1;
      }
    }
    assert.equal(overlaps, 0, `${seed}: overlapping footprints`);
    // A street wall: most buildings share a party wall with a neighbour.
    assert.ok(touching > 0.7 * all.length, `${seed}: ${touching} party walls for ${all.length} buildings`);
  }
});

test('nothing stands on a cross street, a sidewalk or the facade paving', () => {
  for (const seed of SEEDS) {
    const { chunks, full } = run(seed);
    const CELL = 40;
    const grid = new Map();
    const cell = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    let triangles = 0;
    let paving = 0;
    for (const ch of chunks) {
      for (const st of ch.streets) {
        const tris = [];
        for (const p of st.pieces) tris.push(...strip(p.left, p.right));
        for (const w of st.walks) tris.push(...strip(w.left, w.right));
        if (st.cls === 'footway') paving += tris.length;
        for (const tr of tris) {
          triangles += 1;
          const xs = tr.map((v) => Math.floor(v[0] / CELL));
          const zs = tr.map((v) => Math.floor(v[1] / CELL));
          for (let i = Math.min(...xs); i <= Math.max(...xs); i++) {
            for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
              const k = i * 100003 + j;
              if (!grid.has(k)) grid.set(k, []);
              grid.get(k).push(tr);
            }
          }
        }
      }
    }
    assert.ok(triangles > 0 && paving > 0);
    let onPaving = 0;
    for (const ch of chunks) {
      for (const b of ch.buildings) {
        const probe = probes(b.outer);
        const near = new Set();
        for (const p of probe) for (const tr of grid.get(cell(p[0], p[1])) || []) near.add(tr);
        for (const tr of near) {
          if (probe.some((p) => inTri(p, tr[0], tr[1], tr[2]))) {
            onPaving += 1;
            break;
          }
        }
      }
    }
    assert.equal(onPaving, 0, `${seed}: buildings on paving`);
    // The facade paving starts at the kit's pavement, never on it or the road;
    // a cross street's sidewalks start where its kerb returns end. The paved
    // corners take the kit's place in its gap, up to the carriageway's edge.
    let inside = 0;
    let onRoad = 0;
    for (const ch of chunks) {
      for (const st of ch.streets) {
        for (const wk of st.walks) {
          for (const e of [wk.left, wk.right]) {
            for (let i = 0; i < e.length; i += 3) {
              const n = mkNearest(full, e[i], e[i + 1]);
              if (!n) continue;
              if (wk.corner) {
                if (n.d - n.w < -0.01) onRoad += 1;
              } else if (n.d - n.w - n.outer < -0.01) inside += 1;
            }
          }
        }
      }
    }
    assert.equal(inside, 0, `${seed}: paving points on the kit's pavement or the road`);
    assert.equal(onRoad, 0, `${seed}: corner paving on the road`);
  }
});

test('cross streets: a mouth in the kerb, one block long, joined or closed', () => {
  const C = URBAN_PLAN_RULES.cross;
  for (const seed of SEEDS) {
    const { plan, chunks } = run(seed);
    let through = 0;
    let dead = 0;
    for (const ch of chunks) {
      const streets = ch.streets.filter((st) => st.cls !== 'footway');
      const footways = ch.streets.filter((st) => st.cls === 'footway');
      assert.ok(footways.length <= 1);
      for (const f of footways) {
        assert.equal(f.id, 'up' + ch.c);
        assert.equal(f.kerb, URBAN_PLAN_RULES.paveKerb);
        assert.equal(f.pieces.length, 0);
      }
      assert.equal(ch.paves.length, streets.length, `${seed}: chunk ${ch.c} paves`);
      for (const pv of ch.paves) assert.equal(pv.r, C.halfWidth + C.walk);
      for (const st of streets) {
        assert.match(st.id, /^ux\d+[lr]$/);
        assert.equal(st.cls, 'residential');
        assert.equal(st.hw, C.halfWidth);
        const ribbons = st.pieces.filter((p) => !p.corner);
        const fills = st.pieces.filter((p) => p.corner);
        const walks = st.walks.filter((w) => !w.corner);
        const corners = st.walks.filter((w) => w.corner);
        assert.equal(ribbons.length, 1);
        const mouths = ribbons[0].mouths;
        const head = mouths[0];
        assert.equal(head.end, 'head');
        assert.ok(head.k0 >= ch.k0 - 1 && head.k1 < ch.k0 + URBAN_CHUNK + 1, `${seed}: ${st.id} mouth ${head.k0}`);
        // The kerb opens there, on the street's side.
        const kc = (head.k0 + head.k1) / 2;
        assert.equal(kc % 1, 0.5);
        const gaps = head.side < 0 ? ch.gaps.left : ch.gaps.right;
        assert.ok(gaps.some((iv) => Math.abs(iv[0] - head.k0) < 1e-9 && Math.abs(iv[1] - head.k1) < 1e-9), `${seed}: no gap for ${st.id}`);
        assert.equal(plan.gapAt(head.side, kc), true);
        // Every building of a cross street belongs to it.
        const own = ch.buildings.filter((b) => b.id.startsWith(st.id));
        assert.ok(own.length > 0, `${seed}: ${st.id} has no buildings`);
        if (mouths.length === 2) {
          through += 1;
          assert.equal(mouths[1].end, 'tail');
          const kB = (mouths[1].k0 + mouths[1].k1) / 2;
          assert.ok(Math.abs(kB - kc) <= C.reach, `${seed}: ${st.id} joins nodes ${kc} and ${kB}`);
          assert.equal(plan.gapAt(mouths[1].side, kB), true);
          // Through streets have two sidewalks.
          assert.equal(walks.length, 2);
        } else {
          dead += 1;
          // A dead end: a sidewalk across it and the closing buildings.
          assert.equal(walks.length, 3);
          assert.ok(own.some((b) => b.id.startsWith(st.id + 'z')), `${seed}: ${st.id} not closed`);
        }
        // A kerb return at both corners of every mouth: a fill and a paved
        // corner each, the kit stopping on the gap's bounds.
        assert.equal(fills.length, 2 * mouths.length, `${seed}: ${st.id} has ${fills.length} corners`);
        assert.equal(corners.length, fills.length);
        assert.equal(st.returnKs.length, fills.length);
        const bounds = mouths.flatMap((m) => [m.k0, m.k1]);
        for (const k of st.returnKs) assert.ok(bounds.some((b) => Math.abs(b - k) < 1e-6), `${seed}: ${st.id} kit ends at ${k}`);
        for (const m of mouths) {
          const g = (m.k1 - m.k0) / 2;
          assert.ok(Math.abs(g - (C.halfWidth + C.radius) / 10) < 1e-9, `${seed}: ${st.id} gap ${m.k0}..${m.k1}`);
        }
      }
      // Every gap of the chunk is a cross street's mouth, its own or a through
      // street's far end planned with an earlier crossing.
      for (const iv of ch.gaps.left.concat(ch.gaps.right)) assert.ok(iv[1] - iv[0] < 1.5, `${seed}: gap ${iv}`);
    }
    assert.ok(dead > 50, `${seed}: ${dead} dead ends`);
    assert.ok(through > 0, `${seed}: ${through} through streets`);
    const st = plan.stats();
    const e = st.edges;
    assert.ok(e.through >= through && e.dead >= dead, JSON.stringify(e));
    assert.equal(st.returnsFailed, 0, `${seed}: kerb returns that did not fit`);
    assert.ok(st.returns >= 2 * (2 * through + dead), `${seed}: ${st.returns} kerb returns`);
    assert.equal(plan.gapAt(-1, -5), false);
    assert.equal(plan.gapAt(1, 3), false);
  }
});

test('the street wall: blocks of 3 to 6 storeys, some offices, some pitched roofs', () => {
  const R = URBAN_PLAN_RULES.wall;
  for (const seed of SEEDS) {
    const { chunks } = run(seed);
    const all = chunks.flatMap((ch) => ch.buildings);
    // Both sides of every leg, about 33 buildings per chunk.
    assert.ok(all.length / CHUNKS > 25 && all.length / CHUNKS < 45, `${seed}: ${all.length / CHUNKS} per chunk`);
    const office = all.filter((b) => b.kind === 'office');
    const blocks = all.filter((b) => b.kind === 'apartments');
    assert.equal(office.length + blocks.length, all.length);
    assert.ok(Math.abs(office.length / all.length - R.office) < 0.04, `${seed}: ${office.length / all.length} offices`);
    const gabled = blocks.filter((b) => b.form.roof === 'gabled').length / blocks.length;
    assert.ok(Math.abs(gabled - R.gabled) < 0.05, `${seed}: ${gabled} gabled`);
    for (const b of all) {
      assert.equal(b.cls, b.kind === 'office' ? 'office' : 'block');
      assert.ok(b.form.roof === 'flat' || (b.form.roof === 'gabled' && b.kind === 'apartments'));
      assert.ok(b.form.storeys >= 3 && b.form.storeys <= 6, `${seed}: ${b.form.storeys} storeys`);
      assert.equal(b.form.height, b.form.storeys * 3 + 0.5);
      assert.equal(b.form.source, 'synthetic');
      assert.equal(b.profile, 'urban');
      assert.ok(b.outer.length === 8 || b.outer.length === 10, `${seed}: ${b.id} has ${b.outer.length / 2} corners`);
      assert.ok(b.k0 <= b.k && b.k <= b.k1);
    }
    // The inside of every corner: one chamfered building (five corners).
    const corners = all.filter((b) => /^uc\d+$/.test(b.id));
    assert.ok(corners.length > 0.5 * CHUNKS * 0.8, `${seed}: ${corners.length} corner buildings`);
    for (const b of corners) assert.equal(b.outer.length, 10, `${seed}: ${b.id}`);
  }
});

test('the mesh builder takes every building, street and paving; windows light at night', () => {
  const { chunks } = run('3b2f86cd');
  const flat = () => 0;
  const windows = { panes: 0, lit: 0 };
  for (const ch of chunks.slice(0, 40)) {
    for (const b of ch.buildings) {
      const arr = mkArrays();
      const before = windows.panes;
      const tris = mkBuildingArrays(arr, b, { base: 0, low: 0 }, { windows });
      assert.ok(tris > 0 && arr.positions.every(Number.isFinite), b.id);
      assert.ok(windows.panes > before, `${b.id} shows no windows`);
    }
    for (const st of ch.streets) {
      const walk = mkArrays();
      assert.ok(mkWalkArrays(walk, st, flat) > 0, st.id);
      assert.ok(walk.positions.every(Number.isFinite));
      if (!st.pieces.length) continue;
      const road = mkRoadArrays();
      assert.ok(mkStreetArrays(road, st, flat) > 0, st.id);
      assert.ok(road.positions.every(Number.isFinite));
    }
  }
  // WP19 acceptance: at least 30 % of the windows lit at night.
  const share = windows.lit / windows.panes;
  assert.ok(share >= 0.3 && share < 0.8, `${share} of ${windows.panes} panes lit`);
});

test('a chunk is planned in a few milliseconds', () => {
  const plan = planOf('prompt drive');
  const t0 = performance.now();
  for (let c = 0; c < 60; c++) plan.chunk(c);
  const ms = (performance.now() - t0) / 60;
  // About 5 ms in Node on a laptop; the runtime plans one chunk per 16 nodes created.
  assert.ok(ms < 30, `${ms} ms per chunk`);
  assert.equal(plan.stats().chunks, 60);
});
