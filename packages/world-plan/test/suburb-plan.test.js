// Suburb plan (worlds-plan.md WP18): the detached houses and cul-de-sacs
// beside a suburban collector, chunk by chunk from the seed. Checked against
// a full corridor of the same road, in any order, and pinned by chunk hashes.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createSynthCorridor } from '../src/synth/build.js';
import { createSuburbPlan, SUBURB_PLAN_VERSION, SUBURB_CHUNK, SUBURB_RULES } from '../src/suburb/plan.js';
import { mkCorridor, mkClearance, mkNearest } from '../src/mapkit/plan.js';
import { mkArrays, mkRoadArrays, mkBuildingArrays, mkStreetArrays, mkWalkArrays } from '../src/mapkit/mesh.js';
import { runCorridor } from '../src/recurrence.js';

const SEEDS = ['3b2f86cd', 'b4e6eba7', 'prompt drive'];
const CHUNKS = 120;
const W = 3.25;
const OUTER = 2.75;
const ORIGIN = { x: 0, z: 0, a: Math.PI / 2 };

function planOf(seed, opts) {
  const corridor = createSynthCorridor('suburban', seed).corridor;
  return createSuburbPlan(Object.assign({ seed, steerAt: corridor.steerAt, widthAt: () => W, outerAt: () => OUTER }, opts || {}));
}

// One plan of CHUNKS chunks per seed, with a full corridor of its road.
const runs = new Map();
function run(seed) {
  if (!runs.has(seed)) {
    const plan = planOf(seed);
    const chunks = [];
    for (let c = 0; c < CHUNKS; c++) chunks.push(plan.chunk(c));
    const steerAt = createSynthCorridor('suburban', seed).corridor.steerAt;
    const full = mkCorridor({ pose0: ORIGIN, steerAt, widthAt: () => W, outerAt: () => OUTER, nodes: CHUNKS * SUBURB_CHUNK + 120 });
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

/** Gap between two convex rings (the largest separating-axis gap), or -1 when they overlap. */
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
  return best >= 0 ? best : -1;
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

const owner = (id) => id.split(':g')[0];

test('the suburb plan is versioned and laid out in 16-node chunks', () => {
  assert.equal(SUBURB_PLAN_VERSION, 2);
  assert.equal(SUBURB_CHUNK, 16);
  assert.ok(Object.isFrozen(SUBURB_RULES));
  const plan = planOf('3b2f86cd');
  assert.equal(plan.chunkNodes, 16);
  assert.equal(plan.chunk(-1), null);
  assert.equal(plan.chunk(1.5), null);
  assert.equal(plan.hash(-1), null);
  const ch = plan.chunk(7);
  assert.equal(ch.c, 7);
  assert.equal(ch.k0, 7 * 16);
  assert.ok(ch.k1 >= 8 * 16);
  // The plan's frame is the engine's: node 0 at the origin heading +z.
  const nodes = runCorridor(ORIGIN, createSynthCorridor('suburban', '3b2f86cd').corridor.steerAt, 1000);
  for (const k of [0, 1, 63, 64, 65, 999]) {
    const p = plan.poseAt(k);
    assert.deepEqual([p.i, p.x, p.z, p.a], [k, nodes[k].x, nodes[k].z, nodes[k].a], 'node ' + k);
  }
});

test('chunk hashes are pinned and independent of the order chunks are asked for', () => {
  const seed = '3b2f86cd';
  const a = planOf(seed);
  // Golden: the first four chunks of seed 3b2f86cd (SUBURB_PLAN_VERSION 2).
  assert.deepEqual([0, 1, 2, 3].map((c) => a.hash(c)), [
    '09ad4cc56718aa7190e101b73dd89cbf8652de5d3abffe979bd71a5db7649f50',
    'ac0dcc56846f9f5daef576cfad5b19b13c373e8ca1299b173929bbeef53305d2',
    '7e3acda78d1e6033d9c3ecfcc14a3c8b99fc381095a85e16f3489ec5a6c8acec',
    'c9bc7dfc34babd599dd3c3b4bf0ea046f3f7d48c452e10c089a134b7a9c8d6bf',
  ]);
  const forward = [];
  for (let c = 0; c < 80; c++) forward.push(a.hash(c));
  // A fresh plan asked backwards, and one asked in a scattered order: the same chunks.
  const b = planOf(seed);
  for (let c = 79; c >= 0; c--) assert.equal(b.hash(c), forward[c], 'backwards, chunk ' + c);
  const c3 = planOf(seed);
  for (const c of [61, 3, 77, 40, 0, 79, 12, 55, 25, 70]) assert.equal(c3.hash(c), forward[c], 'scattered, chunk ' + c);
  // Chunks evicted from the cache are planned again the same.
  assert.equal(a.hash(0), forward[0]);
  // Another seed, another suburb.
  assert.notEqual(planOf('b4e6eba7').hash(5), forward[5]);
});

test('every house and garage clears the collector, its kerb and its sidewalk', () => {
  for (const seed of SEEDS) {
    const { chunks, full } = run(seed);
    let worst = Infinity;
    for (const ch of chunks) {
      assert.equal(ch.stats.violations, 0, `${seed}: chunk ${ch.c}`);
      for (const b of ch.buildings) worst = Math.min(worst, mkClearance(full, b.outer).margin);
    }
    // Checked against the whole road, not the chunk's window: the curves
    // that come back past an earlier chunk are in it too.
    assert.ok(worst >= -1e-3, `${seed}: a footprint ${-worst} m into the road`);
  }
});

test('houses keep apart, each garage beside its own house', () => {
  for (const seed of SEEDS) {
    const all = run(seed).chunks.flatMap((ch) => ch.buildings);
    const ids = new Set(all.map((b) => b.id));
    assert.equal(ids.size, all.length, `${seed}: ids are unique`);
    let overlaps = 0;
    let close = 0;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i].outer;
        const b = all[j].outer;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 45) continue;
        const g = gap(a, b);
        if (g < 0) overlaps += 1;
        else if (g < SUBURB_RULES.margin.house - 0.1 && owner(all[i].id) !== owner(all[j].id)) close += 1;
      }
    }
    assert.equal(overlaps, 0, `${seed}: overlapping footprints`);
    assert.equal(close, 0, `${seed}: houses closer than ${SUBURB_RULES.margin.house} m`);
    for (const b of all) {
      if (b.kind !== 'garage') continue;
      assert.ok(ids.has(owner(b.id)), `${seed}: garage ${b.id} without its house`);
    }
  }
});

test('nothing stands on a cul-de-sac, and no cul-de-sac sidewalk runs on the collector', () => {
  for (const seed of SEEDS) {
    const { chunks, full } = run(seed);
    // Paving triangles in 40 m cells.
    const CELL = 40;
    const grid = new Map();
    const cell = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
    let triangles = 0;
    for (const ch of chunks) {
      for (const st of ch.streets) {
        const tris = [];
        for (const p of st.pieces) tris.push(...strip(p.left, p.right));
        for (const w of st.walks) tris.push(...strip(w.left, w.right));
        for (const tr of tris) {
          triangles += 1;
          // Every cell its bounding box touches.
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
    assert.ok(triangles > 0);
    let onStreet = 0;
    for (const ch of chunks) {
      for (const b of ch.buildings) {
        const r = b.outer;
        const probe = [];
        for (let i = 0; i < r.length; i += 2) {
          const j = (i + 2) % r.length;
          for (let t = 0; t < 1; t += 0.1) probe.push([r[i] + t * (r[j] - r[i]), r[i + 1] + t * (r[j + 1] - r[i + 1])]);
        }
        probe.push([(r[0] + r[4]) / 2, (r[1] + r[5]) / 2]);
        const near = new Set();
        for (const p of probe) for (const tr of grid.get(cell(p[0], p[1])) || []) near.add(tr);
        for (const tr of near) {
          if (probe.some((p) => inTri(p, tr[0], tr[1], tr[2]))) {
            onStreet += 1;
            break;
          }
        }
      }
    }
    assert.equal(onStreet, 0, `${seed}: buildings on a cul-de-sac`);
    // A cul-de-sac's sidewalks start where its kerb returns end and leave the
    // collector; the paved corners take the kit's place in its gap, up to
    // the carriageway's edge.
    let onRoad = 0;
    let cornerOnRoad = 0;
    for (const ch of chunks) {
      for (const st of ch.streets) {
        for (const wk of st.walks) {
          for (const e of [wk.left, wk.right]) {
            for (let i = 0; i < e.length; i += 3) {
              if (wk.corner) {
                const n = mkNearest(full, e[i], e[i + 1]);
                if (n && n.d - n.w < -0.01) cornerOnRoad += 1;
              } else if (mkClearance(full, [e[i], e[i + 1], e[i] + 0.01, e[i + 1]]).margin < -0.35) onRoad += 1;
            }
          }
        }
      }
    }
    assert.equal(onRoad, 0, `${seed}: cul-de-sac sidewalk points on the collector`);
    assert.equal(cornerOnRoad, 0, `${seed}: corner paving on the collector`);
  }
});

test('cul-de-sacs: one at most per chunk, in range, with a mouth in the kerb', () => {
  const S = SUBURB_RULES.stubs;
  for (const seed of SEEDS) {
    const { plan, chunks } = run(seed);
    let stubs = 0;
    for (const ch of chunks) {
      const s = ch.stats.stub;
      assert.ok(ch.streets.length <= 1);
      if (!s) {
        assert.equal(ch.axis, null);
        assert.deepEqual(ch.gaps, { left: [], right: [] });
        continue;
      }
      stubs += 1;
      assert.ok(ch.c >= S.firstChunk, `${seed}: a stub in chunk ${ch.c}`);
      assert.ok(s.k >= ch.k0 && s.k < ch.k0 + SUBURB_CHUNK, `${seed}: stub node ${s.k} outside chunk ${ch.c}`);
      assert.ok(s.side === -1 || s.side === 1);
      assert.ok(s.length >= S.minLength - 0.05 && s.length <= S.length[1] + 0.05, `${seed}: stub length ${s.length}`);
      assert.equal(ch.streets[0].cls, 'residential');
      // A sidewalk each side of the street and one round the turning circle,
      // and a kerb return at both corners of the mouth: a fill and a paved
      // corner each.
      const st = ch.streets[0];
      assert.equal(st.walks.filter((w) => !w.corner).length, 3);
      assert.equal(st.walks.filter((w) => w.corner).length, 2);
      assert.equal(st.pieces.filter((p) => p.corner).length, 2);
      assert.equal(st.pieces.length, 4, 'the street, its turning circle and two corners');
      assert.ok(ch.axis && isFinite(ch.axis.bx) && isFinite(ch.axis.bz));
      // The kerb opens on the stub's side, round its node, and not on the other side.
      const mine = s.side < 0 ? ch.gaps.left : ch.gaps.right;
      const other = s.side < 0 ? ch.gaps.right : ch.gaps.left;
      assert.equal(other.length, 0);
      assert.ok(mine.some((iv) => iv[0] <= s.k && s.k <= iv[1]), `${seed}: no mouth at node ${s.k}`);
      assert.equal(plan.gapAt(s.side, s.k), true);
      for (const iv of mine) assert.ok(iv[1] - iv[0] < 4, `${seed}: mouth ${iv}`);
    }
    // About half the chunks from the third on.
    const share = stubs / (CHUNKS - S.firstChunk);
    assert.ok(share > 0.35 && share < 0.7, `${seed}: stubs in ${share} of chunks`);
    assert.equal(plan.gapAt(-1, -5), false);
  }
});

test('detached houses: gabled or hipped, one or two storeys, some with a garage', () => {
  for (const seed of SEEDS) {
    const all = run(seed).chunks.flatMap((ch) => ch.buildings);
    const houses = all.filter((b) => b.kind === 'house');
    const garages = all.filter((b) => b.kind === 'garage');
    assert.equal(houses.length + garages.length, all.length);
    // Eight lots a side per chunk, some empty, some behind a cul-de-sac.
    assert.ok(houses.length / CHUNKS > 12 && houses.length / CHUNKS < 22, `${seed}: ${houses.length / CHUNKS} houses per chunk`);
    const gabled = houses.filter((b) => b.form.roof === 'gabled').length / houses.length;
    const two = houses.filter((b) => b.form.storeys === 2).length / houses.length;
    const withGarage = garages.length / houses.length;
    assert.ok(Math.abs(gabled - (1 - SUBURB_RULES.lots.hipped)) < 0.06, `${seed}: ${gabled} gabled`);
    assert.ok(Math.abs(two - SUBURB_RULES.lots.twoStorey) < 0.06, `${seed}: ${two} two-storey`);
    // A garage is drawn for 45 % of the lots and kept where the lot has room for it.
    assert.ok(withGarage > 0.15 && withGarage <= SUBURB_RULES.lots.garage + 0.03, `${seed}: ${withGarage} with a garage`);
    for (const b of houses) {
      assert.equal(b.cls, 'house');
      assert.ok(b.form.roof === 'gabled' || b.form.roof === 'hipped');
      assert.equal(b.form.height, b.form.storeys * 3 + 0.5);
      assert.equal(b.form.source, 'synthetic');
      assert.equal(b.profile, 'suburban');
      assert.equal(b.outer.length, 8, 'a rectangle');
      assert.equal(b.tris.length, 12, 'two triangles of x, z points');
      assert.ok(b.area >= 8 * 8 - 1e-9 && b.area <= 14 * 13 + 1e-9, `${seed}: area ${b.area}`);
      assert.ok(b.k0 <= b.k && b.k <= b.k1);
    }
    for (const b of garages) {
      assert.equal(b.cls, 'small');
      assert.equal(b.form.roof, 'flat');
      assert.equal(b.form.height, 2.8);
    }
  }
});

test('the mesh builder takes every house and cul-de-sac', () => {
  const { chunks } = run('3b2f86cd');
  const flat = () => 0;
  let roofs = 0;
  for (const ch of chunks.slice(0, 30)) {
    for (const b of ch.buildings) {
      const arr = mkArrays();
      const tris = mkBuildingArrays(arr, b, { base: 0, low: 0 });
      assert.ok(tris > 0 && arr.positions.every(Number.isFinite), b.id);
      // A pitched roof's ridge stands above the eaves.
      let top = -Infinity;
      for (let i = 1; i < arr.positions.length; i += 3) top = Math.max(top, arr.positions[i]);
      if (b.form.roof === 'flat') {
        assert.ok(Math.abs(top - b.form.height) < 1e-9, b.id);
      } else {
        roofs += 1;
        assert.ok(top > b.form.height + 1, `${b.id}: ridge at ${top} m`);
      }
    }
    for (const st of ch.streets) {
      const road = mkRoadArrays();
      const walk = mkArrays();
      assert.ok(mkStreetArrays(road, st, flat) > 0);
      assert.ok(mkWalkArrays(walk, st, flat) > 0);
      assert.ok(road.positions.every(Number.isFinite) && walk.positions.every(Number.isFinite));
    }
  }
  assert.ok(roofs > 300);
});

test('a chunk is planned in a few milliseconds', () => {
  const plan = planOf('prompt drive');
  const t0 = performance.now();
  for (let c = 0; c < 60; c++) plan.chunk(c);
  const ms = (performance.now() - t0) / 60;
  // About 3 ms in Node on a laptop; the runtime plans one chunk per 16 nodes created.
  assert.ok(ms < 25, `${ms} ms per chunk`);
  assert.equal(plan.stats().chunks, 60);
});
