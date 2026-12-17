// Urban walk (worlds-plan.md WP19): the lattice, the four-node corner, the
// engine road on the lattice's phase, its self-avoidance over 100,000 nodes,
// and steer chunks.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { RL, STEER_QUANT, SELF_PROXIMITY } from '../src/constants.js';
import { runCorridor, wrapAngle } from '../src/recurrence.js';
import { createSynthRng } from '../src/synth/rng.js';
import {
  URBAN_RULES,
  URBAN_STREAM,
  URBAN_VERSION,
  URBAN_CORNER,
  URBAN_LANES,
  URBAN_DECO,
  urbanTurnSign,
  createUrbanWalk,
  urbanFeatureSource,
} from '../src/synth/urban.js';
import { SYNTH_KINDS, createSynthCorridor } from '../src/synth/build.js';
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

const mod = (v, m) => ((v % m) + m) % m;

// One 100k-node run per seed, shared by the tests below.
const runs = new Map();
function run(seed) {
  if (!runs.has(seed)) {
    const s = createSynthCorridor('urban', seed);
    runs.set(seed, Object.assign(s, { nodes: runCorridor(ORIGIN, s.corridor.steerAt, N), walk: s.source.walk }));
  }
  return runs.get(seed);
}

test('urban is a synthetic kind with its own stream', () => {
  assert.deepEqual(SYNTH_KINDS, ['highway', 'suburban', 'urban']);
  assert.equal(URBAN_VERSION, 1);
  assert.equal(URBAN_STREAM, 'urban/layout/v1');
  assert.ok(Object.isFrozen(URBAN_RULES) && Object.isFrozen(URBAN_CORNER));
  // North to east is a left turn (the engine's positive steer).
  assert.equal(urbanTurnSign('N', 'E'), 1);
  assert.equal(urbanTurnSign('N', 'W'), -1);
  assert.equal(urbanTurnSign('E', 'N'), -1);
  assert.equal(urbanTurnSign('W', 'N'), 1);
});

test('the corner turns 90° in four nodes and moves exactly 25 m each way', () => {
  const C = URBAN_CORNER;
  assert.equal(C.nodes, 4);
  assert.equal(C.reach, 25);
  assert.ok(Math.abs(C.theta1 / DEG - 21.09) < 0.01, `θ1 = ${C.theta1 / DEG}°`);
  assert.ok(Math.abs(Math.cos(C.theta1) + Math.sin(C.theta1) - (2 - Math.SQRT2 / 2)) < 1e-15);
  assert.ok(Math.abs(C.deltas.reduce((a, b) => a + b, 0) - Math.PI / 2) < 1e-15);
  const end = C.points[4];
  assert.ok(Math.abs(end[0] - 25) < 1e-12 && Math.abs(end[1] - 25) < 1e-12, `ends at ${end}`);
  // Its steers, within the engine's limit.
  assert.deepEqual(C.deltas.map((d) => Math.round((d / RL) * 1000) / 1000), [0.795, 0.901, 0.901, 0.795]);
  // The engine's own nodes through a left corner: 25 m on and 25 m across.
  const steer = (k) => (k >= 10 && k < 14 ? C.deltas[k - 10] / RL : 0);
  const nodes = runCorridor(ORIGIN, steer, 20);
  assert.ok(Math.abs(nodes[14].x - 25) < 1e-9 && Math.abs(nodes[14].z - 125) < 1e-9, `${nodes[14].x}, ${nodes[14].z}`);
  assert.ok(Math.abs(nodes[14].a) < 1e-12, 'heading east');
});

test('the lattice: column and row spacing on the 10 m phase', () => {
  const R = URBAN_RULES;
  for (const seed of SEEDS) {
    const { walk } = run(seed);
    assert.equal(walk.colX(0), 0);
    assert.ok(Number.isNaN(walk.colX(0.5)) && Number.isNaN(walk.rowZ(-1)));
    for (let i = -20; i < 20; i++) {
      const g = walk.colX(i + 1) - walk.colX(i);
      assert.ok(g >= R.columns.min && g <= R.columns.max && g % 10 === 0, `${seed}: column gap ${g}`);
    }
    const z0 = walk.rowZ(0);
    assert.ok(z0 >= R.rows.first[0] && z0 <= R.rows.first[1] && mod(z0, 10) === 5, `${seed}: first row ${z0}`);
    for (let j = 0; j < 200; j++) {
      const g = walk.rowZ(j + 1) - walk.rowZ(j);
      assert.ok(g >= R.rows.min && g <= R.rows.max && g % 10 === 0, `${seed}: row gap ${g}`);
    }
  }
  // Looking the lattice up ahead of the walk never changes the walk.
  const a = createUrbanWalk(createSynthRng(SEEDS[0], URBAN_STREAM));
  const b = createUrbanWalk(createSynthRng(SEEDS[0], URBAN_STREAM));
  b.colX(-40);
  b.rowZ(500);
  a.ensureNode(5000);
  b.ensureNode(5000);
  assert.deepEqual(b.pieces().slice(0, a.pieces().length), a.pieces());
});

test('the walk: pieces end to end, never south, every leg node on the lattice', () => {
  for (const seed of SEEDS) {
    const { walk } = run(seed);
    walk.ensureNode(N);
    const list = walk.pieces();
    let k = 0;
    for (const p of list) {
      assert.equal(p.k0, k, `${seed}: piece ${p.n} starts at node ${p.k0}`);
      assert.ok(p.dir === 'N' || p.dir === 'E' || p.dir === 'W');
      assert.ok(p.turn === null || (p.dir === 'N' ? p.turn === 'E' || p.turn === 'W' : p.turn === 'N'), `${seed}: ${p.dir} turns ${p.turn}`);
      assert.equal(p.kEnd, p.turn ? p.k1 + 4 : p.k1);
      // The crossing or the turn's lattice point falls halfway between two nodes.
      assert.equal(mod(p.kc, 1), 0.5, `${seed}: kc ${p.kc}`);
      assert.ok(p.k1 > p.k0 || p.turn, `${seed}: empty piece ${p.n}`);
      k = p.kEnd;
    }
    // East and west legs only run between north legs.
    for (let i = 1; i < list.length; i++) {
      if (list[i].dir !== 'N' && list[i - 1].dir !== 'N') assert.equal(list[i].dir, list[i - 1].dir, `${seed}: ${list[i - 1].dir} then ${list[i].dir}`);
    }
    // Ideal nodes of the legs sit on the 10 m phase, headings on the lattice.
    for (let kk = 0; kk <= 20000; kk++) {
      const p = walk.pieceAt(kk);
      const q = walk.idealAt(kk);
      if (kk > p.k1 && kk < p.kEnd) continue;
      if (q.a === Math.PI / 2) assert.ok(Math.abs(mod(q.z, 10)) < 1e-9 || Math.abs(mod(q.z, 10) - 10) < 1e-9, `${seed}: node ${kk} z ${q.z}`);
      else assert.ok(Math.abs(mod(q.x + 5, 10)) < 1e-9 || Math.abs(mod(q.x + 5, 10) - 10) < 1e-9, `${seed}: node ${kk} x ${q.x}`);
    }
    // About half the decisions are turns; the walk keeps near column 0.
    const st = walk.stats();
    assert.ok(st.turns / st.pieces > 0.4 && st.turns / st.pieces < 0.6, `${seed}: ${JSON.stringify(st)}`);
    assert.ok(st.minColumn > -25 && st.maxColumn < 25, `${seed}: columns ${st.minColumn} to ${st.maxColumn}`);
  }
});

test('the engine follows the lattice to within its steer quanta', () => {
  const tol = (0.5 / STEER_QUANT) * RL + 1e-9;
  for (const seed of SEEDS) {
    const { nodes, walk, corridor } = run(seed);
    let heading = 0;
    let step = 0;
    let prev = null;
    for (let k = 0; k <= N; k++) {
      const q = walk.idealAt(k);
      heading = Math.max(heading, Math.abs(wrapAngle(nodes[k].a - q.a)));
      const D = [nodes[k].x - q.x, nodes[k].z - q.z];
      if (prev) step = Math.max(step, Math.hypot(D[0] - prev[0], D[1] - prev[1]));
      prev = D;
      // Drift: about 1e-5 m per metre at most (headings of ±90° are not whole quanta).
      assert.ok(Math.hypot(D[0], D[1]) <= 1.5e-5 * 10 * k + 1e-6, `${seed}: node ${k} ${Math.hypot(D[0], D[1])} m off`);
    }
    assert.ok(heading <= tol, `${seed}: heading off by ${heading} rad`);
    // Under a millimetre per node, so a building moves with its anchor node's drift.
    assert.ok(step < 1e-3, `${seed}: drift ${step} m per node`);
    // Steers within the corner's, nothing clamped, the first ones 0.
    for (let k = 0; k < N; k++) {
      const s = corridor.steerAt(k);
      if (k < 8) assert.equal(s, 0, `${seed}: steer ${k} must be 0`);
      assert.ok(Math.abs(s) <= 0.9013, `${seed}: steer ${s} at ${k}`);
    }
    assert.equal(corridor.stats().clamped, 0);
  }
});

test('100,000 urban nodes keep away from themselves', () => {
  for (const seed of SEEDS) {
    const { nodes } = run(seed);
    for (const name of ['hard', 'cosmetic']) {
      const res = checkSelfProximity(nodes, SELF_PROXIMITY[name], { excursion: true });
      assert.equal(res.ok, true, `${seed} ${name}: ${JSON.stringify(res.sample)}`);
    }
    // North all the way: every row is met once.
    const end = nodes[N];
    assert.ok(end.z > 0.4 * N * 10, `${seed}: ends ${end.z} m north`);
  }
});

test('urban steer chunks are deterministic and index-addressable', () => {
  const seed = SEEDS[0];
  const seq = createSynthCorridor('urban', seed).corridor;
  const sequential = [];
  for (let c = 0; c < 40; c++) sequential.push(seq.chunk(c));
  // Golden: the first four chunks of seed 3b2f86cd (URBAN_VERSION 1).
  assert.equal(sha(sequential.slice(0, 4)), '0b02ce2de696e147c90fd54e7f9f828c0a022e82eb2d1bc210010dce3dcb020c');
  const fresh = createSynthCorridor('urban', seed).corridor;
  for (let c = 39; c >= 0; c--) assert.deepEqual(fresh.chunk(c), sequential[c], 'chunk ' + c);
  const tiny = createSynthCorridor('urban', seed, { cacheChunks: 1 }).corridor;
  for (const c of [3, 30, 3, 39, 0]) assert.deepEqual(tiny.chunk(c), sequential[c]);
  assert.notEqual(sha([createSynthCorridor('urban', SEEDS[1]).corridor.chunk(1)]), sha([sequential[1]]));
  assert.notEqual(sha([createSynthCorridor('suburban', seed).corridor.chunk(1)]), sha([sequential[1]]));
});

test('the feature source: a straight, then the corner in four 10 m steps', () => {
  const next = urbanFeatureSource(createSynthRng('x', URBAN_STREAM));
  const walk = next.walk;
  const out = [];
  for (let i = 0; i < 40; i++) out.push(next({ s: 0, theta: 0 }));
  let i = 0;
  for (const p of walk.pieces()) {
    if (i >= out.length) break;
    assert.equal(out[i].kind, 'straight');
    assert.equal(out[i].len, 10 * (p.k1 - p.k0));
    i += 1;
    if (!p.turn) continue;
    const sign = urbanTurnSign(p.dir, p.turn);
    for (let j = 0; j < 4 && i < out.length; j++, i++) {
      assert.equal(out[i].kind, 'corner');
      assert.equal(out[i].len, 10);
      assert.equal(out[i].k0, (sign * URBAN_CORNER.deltas[j]) / 10);
    }
  }
  assert.deepEqual(next.stats(), walk.stats());
});

test('the urban cross-section is a valid lane and decoration table', () => {
  const lanes = checkLaneSegments(URBAN_LANES);
  assert.equal(lanes.ok, true);
  assert.deepEqual(lanes.value, [[1, { forward: 1, backward: 1, width: 3.25, vmax: 13.9 }]]);
  assert.deepEqual(checkDecoSegments(URBAN_DECO).value, [[1, 'urban']]);
});
