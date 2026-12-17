// Journey runtime (plan section D, stage T2): native rural legs joined to the
// plan. The engine's generator is stood in for by scripted tails here; the
// engine itself runs in test/world/journey-rural.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { RL } from '../src/constants.js';
import { stepNode, wrapAngle } from '../src/recurrence.js';
import { compileJourney } from '../src/journey/plan.js';
import { createJourneyRuntime, JOURNEY_RUNTIME_RULES, JOURNEY_RUNTIME_VERSION } from '../src/journey/runtime.js';
import * as pkg from '../index.js';

const AXIS = Math.PI / 2;
const SEED = '3b2f86cd';

// Drive a runtime: `nativeSteer(node)` stands for the engine's generator.
// Returns the nodes made, every gate answer and the runtime.
function drive(rt, count, nativeSteer, start) {
  let node = Object.assign({ i: 0, x: 0, z: 0, a: AXIS }, start || {});
  const nodes = [node];
  const answers = [];
  const back = (n) => nodes.slice(Math.max(0, nodes.length - n));
  for (let k = 0; k < count; k++) {
    const g = rt.gate(node.i, { x: node.x, z: node.z, a: node.a, bridging: false }, back);
    answers.push(g);
    const bT = g.native ? nativeSteer(node) : g.steer;
    node = stepNode(node, bT);
    nodes.push(node);
  }
  return { nodes, answers };
}

test('exports', () => {
  assert.equal(pkg.createJourneyRuntime, createJourneyRuntime);
  assert.equal(typeof JOURNEY_RUNTIME_VERSION, 'number');
  assert.ok(JOURNEY_RUNTIME_RULES.entry >= 20);
});

test('a rural first leg latches past its boundary, turns back to the axis and follows the plan', () => {
  const plan = compileJourney(SEED, 'journey:rural@2km>highway@3km>suburban');
  const rt = createJourneyRuntime(plan);
  // A native road that drifts left at a slight angle.
  const run = drive(rt, 700, () => -0.004);
  const segs = rt.segments();
  assert.deepEqual(segs.map((s) => s.mode), ['native', 'entry', 'guided']);
  const entry = segs[1];
  const guided = segs[2];
  // The latch: the first tail past u = U_0.
  const U0 = plan.legs[0].u1;
  assert.ok(run.nodes[entry.k0].z >= U0 && run.nodes[entry.k0 - 1].z < U0);
  assert.equal(guided.k0, entry.k0 + entry.nodes);
  assert.ok(entry.nodes >= JOURNEY_RUNTIME_RULES.entry);
  // The entry ends on the axis heading, with gentle steers.
  assert.ok(Math.abs(wrapAngle(run.nodes[guided.k0].a - AXIS)) < 1e-12, 'heading ' + run.nodes[guided.k0].a);
  for (let k = entry.k0; k < guided.k0; k++) assert.ok(Math.abs(run.answers[k].steer) <= JOURNEY_RUNTIME_RULES.entryBtMax + 1e-12);
  // Then the plan's steers from leg 1's first node on.
  const p0 = plan.legs[1].node0;
  for (let j = 0; j < 300; j++) {
    const a = run.answers[guided.k0 + j];
    assert.equal(a.native, false);
    assert.equal(a.steer, plan.corridor.steerAt(p0 + j));
  }
  assert.equal(rt.legStart(1), guided.k0);
  assert.equal(rt.legStart(2), guided.k0 + plan.legs[2].node0 - p0);
  // Live nodes map onto plan nodes: the rural leg held short of its entry,
  // the entry onto the placeholder's last nodes, the guided legs one to one.
  assert.deepEqual(rt.map(10), { leg: 0, p: 10, seg: 'native' });
  const held = rt.map(entry.k0);
  assert.equal(held.leg, 0);
  assert.ok(held.p <= plan.legs[0].node1 - JOURNEY_RUNTIME_RULES.entry - 1);
  assert.equal(rt.map(guided.k0).p, plan.legs[1].node0);
  assert.equal(rt.map(guided.k0).leg, 1);
  assert.equal(rt.map(guided.k0 - 1).leg, 0);
  assert.deepEqual(rt.map(guided.k0 + 40), { leg: 1, p: p0 + 40, seg: 'guided' });
  assert.equal(rt.steerOf(guided.k0 + 5), plan.corridor.steerAt(p0 + 5));
  assert.equal(rt.steerOf(entry.k0), run.answers[entry.k0].steer);
  assert.ok(Number.isNaN(rt.steerOf(5)));
  const st = rt.stats();
  assert.equal(st.latches, 1);
  assert.equal(st.forced, 0);
  // Nothing retracts after the latch: the floor is the road's start.
  assert.equal(rt.floor(), 0);
});

test('the latch waits for a heading near the axis, then takes any', () => {
  const plan = compileJourney(SEED, 'journey:rural@1500m>highway');
  const rt = createJourneyRuntime(plan);
  // Straight up the axis to the boundary, then a hard turn to 80 degrees off.
  const U0 = plan.legs[0].u1;
  const off = (80 * Math.PI) / 180;
  const run = drive(rt, 400, (n) => (n.z < U0 - 30 ? 0 : Math.max(-0.5, Math.min(0.5, wrapAngle(n.a - (AXIS - off)) / RL))), {});
  const entry = rt.segments()[1];
  assert.equal(entry.mode, 'entry');
  const cross = run.nodes.findIndex((n) => n.z >= U0);
  // Waited latchWait nodes (heading > latchMaxTurn is not reached at 80
  // degrees: it latched at once) -- check both branches with a tighter rule.
  assert.ok(entry.k0 >= cross);
  const rt2 = createJourneyRuntime(plan, { rules: { latchMaxTurn: 0.5 } });
  drive(rt2, 400, (n) => (n.z < U0 - 30 ? 0 : Math.max(-0.5, Math.min(0.5, wrapAngle(n.a - (AXIS - off)) / RL))));
  const e2 = rt2.segments()[1];
  assert.equal(e2.mode, 'entry');
  const crossed = rt2.segments()[0];
  assert.ok(e2.k0 - cross >= JOURNEY_RUNTIME_RULES.latchWait - 1, 'waited ' + (e2.k0 - cross));
  assert.equal(rt2.stats().waited, 1);
  assert.ok(crossed.mode === 'native');
});

test('a guided leg hands back to the generator on its last node; the floor holds there', () => {
  const plan = compileJourney(SEED, 'journey:highway@3km>rural@2km>urban');
  const rt = createJourneyRuntime(plan);
  const run = drive(rt, plan.legs[0].node1 + 20, () => 0.001);
  const segs = rt.segments();
  assert.deepEqual(segs.map((s) => s.mode), ['guided', 'native']);
  const k = plan.legs[0].node1;
  assert.equal(segs[1].k0, k);
  assert.equal(run.answers[k].native, true);
  assert.equal(run.answers[k].reseed, true);
  assert.equal(run.answers[k - 1].native, false);
  assert.equal(rt.floor(), k);
  assert.equal(rt.legStart(1), k);
  assert.equal(rt.map(k + 5).leg, 1);
  assert.equal(rt.map(k + 5).p, plan.legs[1].node0 + 5);
  assert.equal(rt.stats().handbacks, 1);
});

test('a stalled, floored or backtracking native stretch is steered back to the axis (bail-out)', () => {
  const plan = compileJourney(SEED, 'journey:highway@3km>rural@2km>urban');
  const rt = createJourneyRuntime(plan);
  const k = plan.legs[0].node1;
  const r = drive(rt, k + 5, () => 0);
  let tail = r.nodes[r.nodes.length - 1];
  // The generator keeps retracting to the floor: the same tail, call after call.
  let g = null;
  for (let c = 0; c <= JOURNEY_RUNTIME_RULES.stall + 1; c++) g = rt.gate(tail.i, { x: tail.x, z: tail.z, a: tail.a + 0.3, bridging: false });
  assert.equal(g.native, false);
  assert.equal(g.enter, true);
  assert.equal(rt.stats().bails.stall, 1);
  const segs = rt.segments();
  assert.deepEqual(segs.slice(-2).map((s) => s.mode), ['bail', 'native']);
  assert.equal(segs[segs.length - 2].nodes, JOURNEY_RUNTIME_RULES.bailNodes);
  // The bail-out steers toward the axis heading (a = axis + 0.3 -> positive steer).
  assert.ok(g.steer > 0 && g.steer <= JOURNEY_RUNTIME_RULES.bailBtMax);
  // After it, the generator again, its floor at the bail-out's end.
  let node = Object.assign({}, tail, { a: tail.a + 0.3 });
  for (let j = 0; j < JOURNEY_RUNTIME_RULES.bailNodes; j++) {
    const a = rt.gate(node.i, { x: node.x, z: node.z, a: node.a, bridging: false });
    assert.equal(a.native, false);
    node = stepNode(node, a.steer);
  }
  const after = rt.gate(node.i, { x: node.x, z: node.z, a: node.a, bridging: false });
  assert.equal(after.native, true);
  assert.equal(after.reseed, true);
  assert.equal(rt.floor(), tail.i + JOURNEY_RUNTIME_RULES.bailNodes);
  // A generator that keeps retracting to the floor bails out too.
  const rt3 = createJourneyRuntime(plan);
  const r3 = drive(rt3, k + 1, () => 0);
  const at = r3.nodes[k];
  let g3 = null;
  for (let c = 0; c <= JOURNEY_RUNTIME_RULES.floorHits; c++) {
    rt3.gate(k + 1, { x: at.x, z: at.z + 10, a: at.a, bridging: false });
    g3 = rt3.gate(k, { x: at.x, z: at.z, a: at.a - 0.2, bridging: false });
  }
  assert.equal(g3.native, false);
  assert.equal(g3.enter, true);
  assert.ok(g3.steer < 0);
  assert.equal(rt3.stats().bails.floor, 1);
  assert.equal(rt3.stats().bails.stall, 0);
  assert.equal(rt3.floor(), k + JOURNEY_RUNTIME_RULES.bailNodes);
  // A native node far behind the hand-back (in u) calls the fence.
  const rt2 = createJourneyRuntime(plan);
  const r2 = drive(rt2, k + 3, () => 0);
  tail = r2.nodes[r2.nodes.length - 1];
  const g2 = rt2.gate(tail.i, { x: tail.x, z: tail.z - 200, a: tail.a, bridging: false });
  assert.equal(g2.native, false);
  assert.equal(rt2.stats().bails.fence, 1);
});

test('retracted decisions are forgotten; reset starts over', () => {
  const plan = compileJourney(SEED, 'journey:rural@1500m>urban');
  const rt = createJourneyRuntime(plan);
  drive(rt, 300, () => 0);
  assert.equal(rt.segments().length, 3);
  const latch = rt.segments()[1].k0;
  // A gate call below the latch (a road that retracted): back to native.
  const g = rt.gate(latch - 10, { x: 0, z: 10 * (latch - 10), a: AXIS, bridging: false });
  assert.equal(g.native, true);
  assert.equal(rt.segments().length, 1);
  rt.reset({ x: 100, z: 50 });
  assert.equal(rt.segments().length, 1);
  assert.equal(rt.stats().latches, 0);
  // u is measured from the new origin.
  assert.equal(rt.uOf(100, 1050), 1000);
});

test('the latch avoids an entry that would come back near the road behind', () => {
  const plan = compileJourney(SEED, 'journey:rural@1500m>highway');
  const U0 = plan.legs[0].u1;
  const rt = createJourneyRuntime(plan);
  // The tail just past the boundary, heading up the axis. The road behind
  // it: an older pass across the axis 100 m ahead (as if the road had come
  // round), then 280 nodes straight up to the tail.
  const tail = { x: 0, z: U0 + 5, a: AXIS };
  const old = [];
  for (let j = 0; j < 41; j++) old.push({ x: -200 + 10 * j, z: U0 + 105 });
  const straight = [];
  for (let j = 279; j >= 0; j--) straight.push({ x: 0, z: tail.z - 10 * j });
  const crossed = (n) => old.concat(straight).slice(-n);
  const k = 600;
  const g = rt.gate(k, Object.assign({ bridging: false }, tail), crossed);
  assert.equal(g.native, true, 'waits: the entry would run into the older pass');
  assert.equal(rt.stats().checks, 1);
  // The same tail with only the straight road behind it latches.
  const rt2 = createJourneyRuntime(plan);
  const g2 = rt2.gate(k, Object.assign({ bridging: false }, tail), (n) => straight.slice(-n));
  assert.equal(g2.native, false);
  assert.equal(g2.latched, true);
});

test('a rural first leg stuck at the road start bails out (the engine alone would restart there)', () => {
  const plan = compileJourney(SEED, 'journey:rural@2km>urban');
  const rt = createJourneyRuntime(plan);
  const r = drive(rt, 40, () => 0);
  const start = r.nodes[JOURNEY_RUNTIME_RULES.startFloor];
  let g = null;
  for (let c = 0; c <= JOURNEY_RUNTIME_RULES.floorHits; c++) {
    rt.gate(40, { x: 0, z: 400, a: AXIS, bridging: false });
    g = rt.gate(JOURNEY_RUNTIME_RULES.startFloor, { x: start.x, z: start.z, a: AXIS + 0.4, bridging: false });
  }
  assert.equal(g.native, false);
  assert.equal(g.enter, true);
  assert.equal(rt.stats().bails.floor, 1);
  assert.deepEqual(rt.segments().map((s) => s.mode), ['native', 'bail', 'native']);
  // Retractions short of it are the engine's own business.
  const rt2 = createJourneyRuntime(plan);
  drive(rt2, 40, () => 0);
  for (let c = 0; c < 30; c++) {
    rt2.gate(40, { x: 0, z: 400, a: AXIS, bridging: false });
    rt2.gate(20, { x: 0, z: 200, a: AXIS, bridging: false });
  }
  assert.equal(rt2.stats().bails.floor, 0);
});
