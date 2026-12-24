// Suburban collector (worlds-plan.md WP18): the layout rules, the checked
// curves and their self-avoidance over 100,000 nodes, and steer chunks.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { RL, STEP, STEER_QUANT, SELF_PROXIMITY } from '../src/constants.js';
import { runCorridor, wrapAngle } from '../src/recurrence.js';
import { createSynthRng } from '../src/synth/rng.js';
import { createCurvatureProfile } from '../src/synth/profile.js';
import {
  SUBURBAN_RULES,
  SUBURBAN_STREAM,
  SUBURBAN_VERSION,
  SUBURBAN_LANES,
  SUBURBAN_DECO,
  suburbanTransition,
  suburbanFeatureSource,
} from '../src/synth/suburban.js';
import { SYNTH_KINDS, createSynthCorridor } from '../src/synth/build.js';
import { createSteerCorridor } from '../src/corridor/steer.js';
import { checkSelfProximity } from '../src/corridor/proximity.js';
import { checkLaneSegments } from '../src/stamps.js';
import { checkDecoSegments } from '../src/deco.js';

const N = 100000;
const SEEDS = ['3b2f86cd', 'b4e6eba7', 'prompt drive'];
const ORIGIN = { x: 0, z: 0, a: Math.PI / 2 };
const DEG = Math.PI / 180;

function sha(chunks) {
  const h = crypto.createHash('sha256');
  for (const c of chunks) h.update(Buffer.from(c.buffer, c.byteOffset, c.byteLength));
  return h.digest('hex');
}

// Pairs of nodes `lo` to `hi` apart closer than d (a grid of d-metre cells).
function closePairs(nodes, lo, hi, d) {
  const grid = new Map();
  const key = (i, j) => i * 1000003 + j;
  nodes.forEach((p, n) => {
    const k = key(Math.floor(p.x / d), Math.floor(p.z / d));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(n);
  });
  let count = 0;
  let min = Infinity;
  for (let m = 0; m < nodes.length; m++) {
    const p = nodes[m];
    const cx = Math.floor(p.x / d);
    const cz = Math.floor(p.z / d);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const n of grid.get(key(i, j)) || []) {
          if (m - n < lo || m - n > hi) continue;
          const e = Math.hypot(p.x - nodes[n].x, p.z - nodes[n].z);
          if (e < min) min = e;
          if (e < d) count += 1;
        }
      }
    }
  }
  return { count: count, min: min };
}

// One 100k-node run per seed, shared by the tests below.
const runs = new Map();
function run(seed) {
  if (!runs.has(seed)) {
    const s = createSynthCorridor('suburban', seed);
    runs.set(seed, Object.assign(s, { nodes: runCorridor(ORIGIN, s.corridor.steerAt, N) }));
  }
  return runs.get(seed);
}

test('suburban is a synthetic kind with its own stream', () => {
  assert.deepEqual(SYNTH_KINDS, ['highway', 'suburban', 'urban']);
  assert.equal(SUBURBAN_VERSION, 1);
  assert.equal(SUBURBAN_STREAM, 'suburban/layout/v1');
  assert.throws(() => createSynthCorridor('rural', 'x'), /unknown synthetic kind/);
  assert.throws(() => createSynthCorridor('toString', 'x'), /unknown synthetic kind/);
  // Transitions: R / 3 in 10 m steps within [20, 60], at most half the turn.
  assert.equal(suburbanTransition(40, Math.PI / 2), 20);
  assert.equal(suburbanTransition(120, Math.PI / 2), 40);
  assert.equal(suburbanTransition(200, Math.PI / 2), 60);
  assert.equal(suburbanTransition(40, 15 * DEG), (15 * DEG * 40) / 2);
});

test('the suburban collector keeps to its rules over 100,000 nodes', () => {
  const R = SUBURBAN_RULES;
  for (const seed of SEEDS) {
    const { profile, corridor, source } = run(seed);
    const feats = profile.features(0, N * STEP);
    assert.equal(feats[0].kind, 'straight');
    let curves = 0;
    let tight = 0;
    for (let i = 0; i < feats.length; i++) {
      const f = feats[i];
      assert.ok(Math.abs(f.th0) <= R.drift + 1e-12, `${seed}: offset ${f.th0 / DEG}° at s = ${f.s0}`);
      if (f.kind === 'straight') {
        assert.ok(f.len >= R.straight.min && f.len < R.straight.max, `${seed}: straight ${f.len}`);
        assert.equal(f.k0, 0);
        assert.equal(f.k1, 0);
      } else if (f.kind === 'arc') {
        const radius = 1 / Math.abs(f.k0);
        assert.ok(radius >= R.radius.min - 1e-9 && radius <= R.radius.max + 1e-9, `${seed}: radius ${radius}`);
        if (radius < 80) tight += 1;
        const tin = feats[i - 1];
        assert.equal(tin.kind, 'transition');
        if (i + 1 < feats.length) {
          const tout = feats[i + 1];
          assert.equal(tout.kind, 'transition');
          assert.equal(tout.len, tin.len);
          const turn = Math.abs(tout.th0 + (f.k0 * tout.len) / 2 - tin.th0);
          assert.ok(turn >= R.turn.min - 1e-9 && turn <= R.turn.max + 1e-9, `${seed}: turn ${turn / DEG}°`);
          assert.ok(Math.abs(tin.len - suburbanTransition(radius, turn)) < 1e-9, `${seed}: transition ${tin.len}`);
          curves += 1;
        }
      }
    }
    // About one curve every 330 m, some of them tight.
    assert.ok(curves > 2500, `${seed}: ${curves} curves`);
    assert.ok(tight > 300, `${seed}: ${tight} arcs under 80 m`);
    // Steers within the curvature of R = 40 m; nothing clamped.
    const maxSteer = STEP / R.radius.min / RL;
    for (let k = 0; k < N; k++) {
      const q = corridor.quantAt(k);
      if (k < 8) assert.equal(q, 0, `${seed}: steer ${k} must be 0`);
      assert.ok(Math.abs(q) / STEER_QUANT <= maxSteer + 1e-4, `${seed}: steer ${q} at ${k}`);
    }
    assert.equal(corridor.stats().clamped, 0);
    const st = source.stats();
    assert.equal(st.forced, 0, `${seed}: ${JSON.stringify(st)}`);
    assert.equal(st.fallbacks, 0, `${seed}: ${JSON.stringify(st)}`);
  }
});

test('the engine heading follows the profile to within one quantum', () => {
  const tol = (0.5 / STEER_QUANT) * RL + 1e-9;
  for (const seed of SEEDS) {
    const { nodes, corridor } = run(seed);
    let worst = 0;
    for (let k = 0; k <= N; k += 1) {
      const off = wrapAngle(ORIGIN.a - nodes[k].a);
      worst = Math.max(worst, Math.abs(wrapAngle(off - corridor.profileOffsetAt(k))));
      assert.ok(Math.abs(off - corridor.headingOffsetAt(k)) < 1e-9, `${seed}: node ${k} off its quantised heading`);
    }
    assert.ok(worst <= tol, `${seed}: heading off the profile by ${worst} rad`);
  }
});

test('100,000 suburban nodes keep away from themselves', () => {
  const R = SUBURBAN_RULES;
  for (const seed of SEEDS) {
    const { nodes } = run(seed);
    // The engine's rules, turn-aware: the collector turns up to 90° at
    // R = 40 m, so a corner's legs are close but never a return.
    for (const name of ['hard', 'cosmetic']) {
      const res = checkSelfProximity(nodes, SELF_PROXIMITY[name], { excursion: true });
      assert.equal(res.ok, true, `${seed} ${name}: ${JSON.stringify(res.sample)}`);
    }
    // The near rule itself.
    const near = checkSelfProximity(nodes, { distance: R.near.distance, minNodes: R.near.nodes + 1, localNodes: Math.ceil(40 / STEP) }, { excursion: true });
    assert.equal(near.ok, true, `${seed} near: ${JSON.stringify(near.sample)}`);
    // The far rule: passes 65 to 1,000 nodes apart stay 240 m apart.
    assert.equal(R.far.nodes, 1000);
    const far = closePairs(nodes, R.near.nodes + 1, R.far.nodes, R.far.distance);
    assert.equal(far.count, 0, `${seed}: far rule, closest ${far.min} m`);
    // The road makes progress.
    const end = nodes[N];
    assert.ok(Math.hypot(end.x, end.z) > 0.3 * N * STEP, `${seed}: ends ${Math.hypot(end.x, end.z)} m out`);
  }
});

test('the source replays the engine bit for bit', () => {
  for (const seed of SEEDS) {
    const { nodes, source } = run(seed);
    const f = source.stats().frontier;
    assert.ok(f.i >= N, 'the source ran ahead of node ' + N);
    const all = f.i === N ? nodes : runCorridor(ORIGIN, run(seed).corridor.steerAt, f.i);
    assert.deepEqual([f.x, f.z, f.a], [all[f.i].x, all[f.i].z, all[f.i].a], seed);
  }
});

test('a curve that breaks the rules is drawn again', () => {
  // A far rule of 500 m rejects some curves; the road still keeps it.
  const rules = Object.assign({}, SUBURBAN_RULES, { far: Object.freeze({ distance: 500, nodes: 1000 }) });
  const src = suburbanFeatureSource(createSynthRng(SEEDS[0], SUBURBAN_STREAM), rules);
  const corridor = createSteerCorridor(createCurvatureProfile(src));
  const nodes = runCorridor(ORIGIN, corridor.steerAt, 20000);
  const st = src.stats();
  assert.ok(st.rejected > 10, JSON.stringify(st));
  assert.equal(st.forced, 0);
  assert.equal(closePairs(nodes, 65, 1000, 500).count, 0);
  // Its draws differ from the plain road's after the first rejection.
  assert.notDeepEqual(corridor.chunk(19), run(SEEDS[0]).corridor.chunk(19));
  // Impossible rules fall back, then force, and count it.
  const hard = Object.assign({}, SUBURBAN_RULES, { far: Object.freeze({ distance: 2000, nodes: 1000 }) });
  const src2 = suburbanFeatureSource(createSynthRng(SEEDS[0], SUBURBAN_STREAM), hard);
  createSteerCorridor(createCurvatureProfile(src2)).chunk(4);
  const st2 = src2.stats();
  assert.ok(st2.fallbacks > 0 && st2.forced > 0, JSON.stringify(st2));
  assert.ok(st2.attempts >= st2.fallbacks * SUBURBAN_RULES.attempts);
});

test('suburban steer chunks are deterministic and index-addressable', () => {
  const seed = SEEDS[0];
  const seq = createSynthCorridor('suburban', seed).corridor;
  const sequential = [];
  for (let c = 0; c < 40; c++) sequential.push(seq.chunk(c));
  // Golden: the first four chunks of seed 3b2f86cd (SUBURBAN_VERSION 1).
  assert.equal(sha(sequential.slice(0, 4)), 'bbfb2128693f9689088e129a7c348f157c4e49719c24c81aeffc53f1b36fa697');
  // A fresh corridor asked for the last chunk first, then backwards.
  const fresh = createSynthCorridor('suburban', seed).corridor;
  for (let c = 39; c >= 0; c--) assert.deepEqual(fresh.chunk(c), sequential[c], 'chunk ' + c);
  const tiny = createSynthCorridor('suburban', seed, { cacheChunks: 1 }).corridor;
  for (const c of [3, 30, 3, 39, 0]) assert.deepEqual(tiny.chunk(c), sequential[c]);
  assert.notEqual(sha([createSynthCorridor('suburban', SEEDS[1]).corridor.chunk(1)]), sha([sequential[1]]));
  // Not the highway of the same seed.
  assert.notEqual(sha([createSynthCorridor('highway', seed).corridor.chunk(1)]), sha([sequential[1]]));
});

test('the suburban cross-section is a valid lane and decoration table', () => {
  const lanes = checkLaneSegments(SUBURBAN_LANES);
  assert.equal(lanes.ok, true);
  assert.deepEqual(lanes.value, [[1, { forward: 1, backward: 1, width: 3.25, vmax: 13.9 }]]);
  assert.equal(Math.round(13.9 * 3.6), 50);
  assert.deepEqual(checkDecoSegments(SUBURBAN_DECO).value, [[1, 'suburban']]);
  // Four numbers per attempt, whatever the outcome.
  const rng = createSynthRng('x', SUBURBAN_STREAM);
  const next = suburbanFeatureSource(rng);
  const kinds = [];
  for (let i = 0; i < 4; i++) kinds.push(next({ s: 0, theta: 0 }).kind);
  assert.deepEqual(kinds, ['straight', 'transition', 'arc', 'transition']);
  assert.equal(next.stats().groups, 1);
  assert.equal(rng.draws(), 4 * next.stats().attempts);
});
