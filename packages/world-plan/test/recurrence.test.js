// The recurrence module must reproduce the live engine's road geometry.
// Golden data: the pinned synth-town-01 road graph, exported from the engine.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { RL, STEP, LEG, BT_MAX } from '../src/constants.js';
import { stepNode, runCorridor, steerBetween, normalAt, wrapAngle, expandSegments } from '../src/recurrence.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const graph = JSON.parse(
  fs.readFileSync(path.join(root, 'maps', 'synth-town-01', '2026.11', 'road-graph.json'), 'utf8'),
);
const nodes = graph.nodes.map((n) => ({ i: n.i, x: n.x, z: n.y, a: n.heading, normal: n.normal, arc: n.arc_m }));

test('constants match the engine source', () => {
  const engine = fs.readFileSync(path.join(root, 'src-extracted', 'deobfuscated.js'), 'utf8');
  assert.ok(engine.includes(`const rl = ${RL};`), 'engine rl drifted from RL');
  assert.ok(engine.includes(`const hl = ${STEP};`), 'engine hl drifted from STEP');
  assert.ok(engine.includes('cl.bDir = si.tail.a - cl.bT * rl;'), 'engine heading update changed');
  assert.ok(engine.includes('pl.cDist = hl * 0.5;'), 'engine leg length changed');
  assert.equal(LEG, STEP / 2);
});

test('single steps reproduce every node of the pinned graph', () => {
  // The graph rounds x/y to 1 cm and heading to 1e-4 rad, so allow that much.
  let worst = 0;
  for (let k = 0; k + 1 < nodes.length; k++) {
    const next = stepNode(nodes[k], steerBetween(nodes[k].a, nodes[k + 1].a));
    const err = Math.hypot(next.x - nodes[k + 1].x, next.z - nodes[k + 1].z);
    if (err > worst) worst = err;
  }
  assert.ok(worst <= 0.02, `worst single-step error ${worst} m`);
});

test('an open-loop replay from node 0 stays on the pinned road', () => {
  const steer = [];
  for (let k = 0; k + 1 < nodes.length; k++) steer.push(steerBetween(nodes[k].a, nodes[k + 1].a));
  const replay = runCorridor(nodes[0], (k) => steer[k], nodes.length - 1);
  assert.equal(replay.length, nodes.length);
  let worst = 0;
  for (let k = 0; k < nodes.length; k++) {
    const err = Math.hypot(replay[k].x - nodes[k].x, replay[k].z - nodes[k].z);
    if (err > worst) worst = err;
  }
  assert.ok(worst <= 0.05, `worst open-loop error ${worst} m over ${nodes.length} nodes`);
});

test('the native generator stays within BT_MAX', () => {
  let peak = 0;
  for (let k = 0; k + 1 < nodes.length; k++) {
    peak = Math.max(peak, Math.abs(steerBetween(nodes[k].a, nodes[k + 1].a)));
  }
  assert.ok(peak <= BT_MAX + 1e-3, `peak |bT| ${peak}`);
});

test('the lateral normal is the heading rotated to the driver\'s right', () => {
  for (const n of nodes) {
    const expect = normalAt(n.a);
    assert.ok(Math.abs(expect.x - n.normal[0]) <= 2e-4 && Math.abs(expect.z - n.normal[1]) <= 2e-4, `node ${n.i}`);
  }
});

test('arc length equals the chord sum', () => {
  let arc = 0;
  let worst = 0;
  for (let k = 1; k < nodes.length; k++) {
    arc += Math.hypot(nodes[k].x - nodes[k - 1].x, nodes[k].z - nodes[k - 1].z);
    worst = Math.max(worst, Math.abs(arc - nodes[k].arc));
  }
  assert.ok(worst <= 0.5, `arc drift ${worst} m`);
});

test('positive steer turns left and a straight steer keeps the heading', () => {
  const start = { i: 0, x: 0, z: 0, a: 0 }; // heading +x; the driver's left is -z
  const straight = stepNode(start, 0);
  assert.equal(straight.a, 0);
  assert.ok(Math.abs(straight.x - STEP) < 1e-12 && Math.abs(straight.z) < 1e-12);
  const left = stepNode(start, 1);
  assert.ok(left.z < 0, 'bT > 0 must move toward -z (left of +x)');
  assert.ok(Math.abs(left.a + RL) < 1e-12);
});

test('wrapAngle matches the engine\'s single wrap', () => {
  assert.equal(wrapAngle(0.5), 0.5);
  assert.ok(Math.abs(wrapAngle(Math.PI + 0.1) - (-Math.PI + 0.1)) < 1e-12);
  assert.ok(Math.abs(wrapAngle(-Math.PI - 0.1) - (Math.PI - 0.1)) < 1e-12);
});

test('expandSegments and runCorridor are deterministic', () => {
  const table = expandSegments([[3, 0], [2, 0.5], [1, -1]]);
  assert.deepEqual(table, [0, 0, 0, 0.5, 0.5, -1]);
  const a = runCorridor({ x: 10, z: -4, a: 1 }, (k) => table[k], 20);
  const b = runCorridor({ x: 10, z: -4, a: 1 }, (k) => table[k], 20);
  assert.deepEqual(a, b);
  assert.equal(a[20].i, 20);
});
