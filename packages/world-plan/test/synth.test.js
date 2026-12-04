// Synthetic framework and highway corridor (worlds-plan.md WP9): seeded
// numbers, curvature profiles, the highway rules, steer chunks and the
// self-proximity rule over 100,000 nodes.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { RL, STEP, BT_MAX, STEER_QUANT, SELF_PROXIMITY } from '../src/constants.js';
import { runCorridor, wrapAngle, expandSegments } from '../src/recurrence.js';
import { synthHash, createSynthRng } from '../src/synth/rng.js';
import { createCurvatureProfile } from '../src/synth/profile.js';
import { HIGHWAY_RULES, HIGHWAY_STREAM, HIGHWAY_LANES, HIGHWAY_DECO, highwayTransition, highwayFeatureSource } from '../src/synth/highway.js';
import { createSynthCorridor } from '../src/synth/build.js';
import { CORRIDOR_CONSTANTS, CORRIDOR_CHUNK_NODES, createSteerCorridor } from '../src/corridor/steer.js';
import { createPoseCache } from '../src/corridor/poses.js';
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

// One 100k-node run per seed, shared by the tests below.
const runs = new Map();
function run(seed) {
  if (!runs.has(seed)) {
    const s = createSynthCorridor('highway', seed);
    runs.set(seed, Object.assign(s, { nodes: runCorridor(ORIGIN, s.corridor.steerAt, N) }));
  }
  return runs.get(seed);
}

test('the bundled corridor repeats the engine constants', () => {
  assert.equal(CORRIDOR_CONSTANTS.rl, RL);
  assert.equal(CORRIDOR_CONSTANTS.step, STEP);
  assert.equal(CORRIDOR_CONSTANTS.btMax, BT_MAX);
  assert.equal(CORRIDOR_CONSTANTS.quant, STEER_QUANT);
  assert.equal(CORRIDOR_CHUNK_NODES, 1024);
});

test('seeded numbers are integer-only and stable', () => {
  assert.deepEqual(synthHash(''), synthHash(''));
  assert.notDeepEqual(synthHash('a'), synthHash('b'));
  const a = createSynthRng('abc', 's');
  // Golden: a change here changes every synthetic world.
  assert.deepEqual([a.uint32(), a.uint32(), a.uint32()], [1309870974, 891499333, 4139305164]);
  const b = createSynthRng('abc', 's');
  const c = createSynthRng('abc', 't');
  const xs = [];
  for (let i = 0; i < 1000; i++) xs.push(b.next());
  const ys = [];
  for (let i = 0; i < 1000; i++) ys.push(c.next());
  assert.notDeepEqual(xs.slice(0, 10), ys.slice(0, 10), 'streams are independent');
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(Math.abs(mean - 0.5) < 0.05, 'mean ' + mean);
  assert.equal(b.draws(), 1000);
  const r = createSynthRng(7, null);
  for (let i = 0; i < 100; i++) {
    const v = r.range(-3, 5);
    assert.ok(v >= -3 && v < 5);
  }
});

test('a curvature profile turns exactly as its features say', () => {
  const feats = [
    { len: 100, k0: 0, k1: 0, kind: 'straight' },
    { len: 50, k0: 0, k1: 0.01, kind: 'transition' },
    { len: 200, k0: 0.01, k1: 0.01, kind: 'arc' },
    { len: 50, k0: 0.01, k1: 0, kind: 'transition' },
  ];
  let i = 0;
  const p = createCurvatureProfile(() => feats[i++ % feats.length]);
  assert.equal(p.thetaAt(-5), 0);
  assert.equal(p.thetaAt(0), 0);
  assert.equal(p.thetaAt(100), 0);
  assert.ok(Math.abs(p.thetaAt(150) - 0.25) < 1e-12, 'a transition turns k * L / 2');
  assert.ok(Math.abs(p.thetaAt(125) - 0.0625) < 1e-12, 'quadratic inside a transition');
  assert.ok(Math.abs(p.thetaAt(350) - 2.25) < 1e-12);
  assert.ok(Math.abs(p.thetaAt(400) - 2.5) < 1e-12);
  assert.ok(Math.abs(p.thetaAt(450) - 2.5) < 1e-12, 'the next straight');
  assert.equal(p.kappaAt(125), 0.005);
  assert.equal(p.kappaAt(200), 0.01);
  // Continuous at every boundary.
  for (const s of [100, 150, 350, 400, 800]) {
    assert.ok(Math.abs(p.thetaAt(s - 1e-9) - p.thetaAt(s)) < 1e-8, 'continuous at ' + s);
  }
  const f = p.features(120, 360);
  assert.deepEqual(f.map((x) => [x.kind, x.s0]), [['transition', 100], ['arc', 150], ['transition', 350]]);
  // Out-of-order lookups, on a fresh profile, agree with in-order ones.
  const fwd = [];
  for (let s = 0; s < 2000; s += 7) fwd.push(p.thetaAt(s));
  let j = 0;
  const q = createCurvatureProfile(() => feats[j++ % feats.length]);
  const back = [];
  for (let s = 1995; s >= 0; s -= 7) back.unshift(q.thetaAt(s));
  assert.deepEqual(back, fwd);
  for (let s = 0, n = 0; s < 2000; s += 7, n++) assert.equal(p.thetaAt(s), fwd[n]);
  assert.throws(() => createCurvatureProfile(() => ({ len: 0, k0: 0, k1: 0 })).thetaAt(5), /unusable feature/);
  const capped = createCurvatureProfile(() => ({ len: 10, k0: 0.001, k1: 0.001 }), { maxLength: 100 });
  assert.ok(Math.abs(capped.thetaAt(500) - 0.1) < 1e-12, 'held beyond maxLength');
});

test('the highway keeps to its rules over 100,000 nodes', () => {
  const R = HIGHWAY_RULES;
  for (const seed of SEEDS) {
    const { profile, corridor } = run(seed);
    const feats = profile.features(0, N * STEP);
    assert.equal(feats[0].kind, 'straight');
    let curves = 0;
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
        const tin = feats[i - 1];
        assert.equal(tin.kind, 'transition');
        assert.equal(tin.len, highwayTransition(radius));
        assert.ok(tin.len >= R.transition.min && tin.len <= R.transition.max);
        if (i + 1 < feats.length) {
          const tout = feats[i + 1];
          assert.equal(tout.kind, 'transition');
          const turn = Math.abs(tout.th0 + (f.k0 * tout.len) / 2 - tin.th0);
          assert.ok(turn >= R.turn.min - 1e-9 && turn <= R.turn.max + 1e-9, `${seed}: turn ${turn / DEG}°`);
          curves += 1;
        }
      }
    }
    assert.ok(curves > 300, `${seed}: ${curves} curves`);
    // Steers: straight start, within the curvature of R = 600 m, smooth.
    const maxSteer = STEP / R.radius.min / RL;
    let prev = 0;
    let maxJump = 0;
    for (let k = 0; k < N; k++) {
      const q = corridor.quantAt(k);
      if (k < 50) assert.equal(q, 0, `${seed}: steer ${k} must be 0`);
      assert.ok(Math.abs(q) / STEER_QUANT <= maxSteer + 1e-4, `${seed}: steer ${q} at ${k}`);
      maxJump = Math.max(maxJump, Math.abs(q - prev));
      prev = q;
    }
    // A transition of 80 m at R = 600 m ramps the steer in 8 steps of 45 quanta.
    assert.ok(maxJump <= 60, `${seed}: steer jumps by ${maxJump} quanta`);
    assert.equal(corridor.stats().clamped, 0);
  }
});

test('the engine heading follows the profile to within one quantum, for ever', () => {
  const tol = (0.5 / STEER_QUANT) * RL + 1e-9;
  for (const seed of SEEDS) {
    const { nodes, corridor } = run(seed);
    let worst = 0;
    let maxOff = 0;
    for (let k = 0; k <= N; k += 1) {
      const off = wrapAngle(ORIGIN.a - nodes[k].a);
      maxOff = Math.max(maxOff, Math.abs(off));
      const err = Math.abs(wrapAngle(off - corridor.profileOffsetAt(k)));
      if (err > worst) worst = err;
      assert.ok(Math.abs(off - corridor.headingOffsetAt(k)) < 1e-9, `${seed}: node ${k} off its quantised heading`);
    }
    assert.ok(worst <= tol, `${seed}: heading off the profile by ${worst} rad`);
    assert.ok(maxOff <= HIGHWAY_RULES.drift + tol, `${seed}: ${maxOff / DEG}° from the drift direction`);
  }
});

test('100,000 highway nodes satisfy both self-proximity rules', () => {
  for (const seed of SEEDS) {
    const { nodes } = run(seed);
    for (const name of ['hard', 'cosmetic']) {
      const res = checkSelfProximity(nodes, SELF_PROXIMITY[name]);
      assert.equal(res.ok, true, `${seed} ${name}: ${JSON.stringify(res.sample)}`);
      assert.equal(res.violations, 0);
    }
    // The road always makes progress: the far end is most of the way out.
    const end = nodes[N];
    assert.ok(Math.hypot(end.x, end.z) > 0.5 * N * STEP, `${seed}: ends ${Math.hypot(end.x, end.z)} m out`);
  }
});

test('the self-proximity check catches a road that comes back', () => {
  const nodesOf = (segments, count) => {
    const t = expandSegments(segments);
    return runCorridor(ORIGIN, (k) => (k < t.length ? t[k] : 0), count);
  };
  // The WP0 loop crosses itself 64 nodes later (Appendix E.8): fine at LOD 2,
  // but inside the rule's 120 nodes.
  const loop = checkSelfProximity(nodesOf([[40, 0], [45, 0.2262]], 200), SELF_PROXIMITY.hard);
  assert.equal(loop.ok, false);
  assert.ok(loop.worst.d < 10, 'the crossing, between two 10 m nodes: ' + loop.worst.d);
  assert.ok(loop.worst.j - loop.worst.i < 120);
  // The hairpin's legs about 36 m apart, a few nodes after the turn.
  const pin = checkSelfProximity(nodesOf([[20, 0], [6, 1.13], [30, 0]], 80), SELF_PROXIMITY.hard);
  assert.equal(pin.ok, false);
  assert.ok(pin.worst.d > 35 && pin.worst.d < 40, 'legs ' + pin.worst.d + ' m apart');
  // A straight road is never a return.
  const straight = checkSelfProximity(nodesOf([[1, 0]], 2000), SELF_PROXIMITY.cosmetic);
  assert.equal(straight.ok, true);
  assert.equal(straight.checked, 0);
  // Coming back after the minimum is allowed but still the nearest pair.
  const late = checkSelfProximity(nodesOf([[40, 0], [45, 0.2262]], 200), { distance: 40, minNodes: 30 });
  assert.equal(late.ok, true);
  assert.ok(late.nearest.d < 10);
});

test('steer chunks are deterministic and index-addressable', () => {
  const seed = SEEDS[0];
  const seq = createSynthCorridor('highway', seed).corridor;
  const sequential = [];
  for (let c = 0; c < 60; c++) sequential.push(seq.chunk(c));
  // Golden: the first four chunks of seed 3b2f86cd (HIGHWAY_VERSION 1).
  assert.equal(sha(sequential.slice(0, 4)), '454332c55883e25db5aaba11457316b4fcc2fdd80d0ed4951a316c9b87803cdf');
  // A fresh corridor asked for chunk 57 first, then backwards.
  const fresh = createSynthCorridor('highway', seed).corridor;
  for (let c = 59; c >= 0; c--) assert.deepEqual(fresh.chunk(c), sequential[c], 'chunk ' + c);
  // A cache of one chunk recomputes every time, with the same result.
  const tiny = createSynthCorridor('highway', seed, { cacheChunks: 1 }).corridor;
  for (const c of [3, 40, 3, 59, 0, 40]) assert.deepEqual(tiny.chunk(c), sequential[c]);
  assert.ok(tiny.stats().computed >= 6);
  // Random access by node index matches the chunks.
  const probe = createSynthCorridor('highway', seed).corridor;
  for (let n = 0; n < 2000; n++) {
    const k = Math.floor((Math.sin(n * 12.9898) * 43758.5453 % 1 + 1) % 1 * 60 * 1024);
    const c = Math.floor(k / 1024);
    assert.equal(probe.quantAt(k), sequential[c][k - c * 1024]);
    assert.equal(probe.steerAt(k), sequential[c][k - c * 1024] / STEER_QUANT);
  }
  assert.equal(probe.steerAt(-1), 0);
  assert.equal(probe.steerAt(NaN), 0);
  // Other seeds, other roads; the same seed, the same road.
  assert.notEqual(sha([createSynthCorridor('highway', SEEDS[1]).corridor.chunk(1)]), sha([sequential[1]]));
  assert.equal(sha([createSynthCorridor('highway', seed).corridor.chunk(9)]), sha([sequential[9]]));
  assert.throws(() => createSynthCorridor('suburban', seed), /unknown synthetic kind/);
});

test('pose chunks are deterministic in any order', () => {
  const { corridor } = createSynthCorridor('highway', SEEDS[1]);
  const all = runCorridor(ORIGIN, corridor.steerAt, 8 * 1024);
  const a = createPoseCache({ steerAt: corridor.steerAt, origin: ORIGIN });
  const b = createPoseCache({ steerAt: corridor.steerAt, origin: ORIGIN });
  const fwd = [];
  for (let c = 0; c < 8; c++) fwd.push(a.chunk(c));
  for (let c = 7; c >= 0; c--) assert.deepEqual(b.chunk(c), fwd[c], 'chunk ' + c);
  for (const k of [0, 1, 1023, 1024, 5000, 8191]) {
    const p = a.poseAt(k);
    assert.deepEqual([p.x, p.z, p.a], [all[k].x, all[k].z, all[k].a], 'node ' + k);
    const c = Math.floor(k / 1024);
    const j = k - c * 1024;
    assert.deepEqual([fwd[c][3 * j], fwd[c][3 * j + 1], fwd[c][3 * j + 2]], [all[k].x, all[k].z, all[k].a]);
  }
});

test('the highway cross-section is a valid lane and decoration table', () => {
  const lanes = checkLaneSegments(HIGHWAY_LANES);
  assert.equal(lanes.ok, true);
  assert.deepEqual(lanes.value, [[1, { forward: 2, backward: 2, width: 3.5, vmax: 36.1 }]]);
  assert.equal(Math.round(36.1 * 3.6), 130);
  assert.deepEqual(checkDecoSegments(HIGHWAY_DECO).value, [[1, 'motorway']]);
  assert.equal(HIGHWAY_STREAM, 'highway/layout/v1');
  // The feature source alone, without a profile: four numbers per curve.
  const rng = createSynthRng('x', HIGHWAY_STREAM);
  const next = highwayFeatureSource(rng);
  const kinds = [];
  for (let i = 0; i < 8; i++) kinds.push(next({ theta: 0 }).kind);
  assert.deepEqual(kinds, ['straight', 'transition', 'arc', 'transition', 'straight', 'transition', 'arc', 'transition']);
  assert.equal(rng.draws(), 8);
  // At the drift limit every curve turns back.
  const back = highwayFeatureSource(createSynthRng('y', HIGHWAY_STREAM));
  for (let i = 0; i < 50; i++) {
    back({ theta: HIGHWAY_RULES.drift });
    const t = back({ theta: HIGHWAY_RULES.drift });
    assert.ok(t.k1 < 0, 'turns right, back toward the drift direction');
    back();
    back();
  }
});

test('createSteerCorridor clamps and counts a profile that turns too hard', () => {
  const p = createCurvatureProfile(() => ({ len: 100, k0: 0.1, k1: 0.1 }));
  const c = createSteerCorridor(p, { chunkNodes: 16 });
  assert.equal(c.quantAt(3), Math.round(BT_MAX * STEER_QUANT));
  assert.ok(c.stats().clamped > 0);
  const capped = createSteerCorridor(createCurvatureProfile(() => ({ len: 10, k0: 0.001, k1: 0.001 })), { maxNodes: 100 });
  assert.notEqual(capped.quantAt(50), 0);
  assert.equal(capped.quantAt(150), 0, 'straight beyond maxNodes');
});
