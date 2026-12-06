// Lane stamps (worlds-plan.md, WP5). The reference is a direct port of the
// engine's own code: `laneSync` (layout -> lane fields) and `laneRestampAhead`
// (the taper written onto the road ahead), src-extracted/deobfuscated.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { LANE_RAMP, STAMP_LIMITS, checkLaneSegments, laneTarget, compileStamps, stampAt } from '../src/stamps.js';

/** Engine `laneSync` for a non-default layout (no traffic, explicit width). */
function engineResolve(fwd, bwd, laneWidth) {
  const total = Math.max(1, fwd + bwd);
  const halfWidth = total * laneWidth / 2;
  const dividerOffset = (bwd - fwd) * laneWidth / 2;
  const dividerRatio = (bwd - fwd) / total;
  const egoCenterSigned = dividerOffset + laneWidth / 2;
  const egoRatio = dividerRatio + 1 / total;
  return { halfWidth, laneWidth, total, dividerRatio, egoRatio, egoCenterSigned, isDefault: false };
}

/**
 * Build `n` nodes the way the engine would if the lane config changed to each
 * segment's layout exactly when the car's restamp point reached the segment
 * start: stamp every node with the first layout, then run the engine's
 * `laneRestampAhead` loop from each later segment's first node to the tail.
 */
function engineNodes(segments, defaultWidth, n) {
  const nodes = [];
  for (let i = 0; i < n; i++) {
    const node = { i, prev: nodes[i - 1] || null, next: null };
    if (node.prev) node.prev.next = node;
    nodes.push(node);
  }
  const res = (st) => engineResolve(st.forward, st.backward, st.width == null ? defaultWidth : st.width);
  const first = res(segments[0][1]);
  for (const node of nodes) {
    node.laneTotal = first.total;
    node.laneDivRatio = first.dividerRatio;
    node.laneEgoRatio = first.egoRatio;
    node.laneWidth = first.laneWidth;
    node.laneIsDefault = first.isDefault;
    node.w = first.halfWidth;
  }
  let start = segments[0][0];
  for (let s = 1; s < segments.length && start < n; s++) {
    const laneResolved = res(segments[s][1]);
    // --- engine laneRestampAhead, from `node` = the segment's first node ---
    let node = nodes[start];
    const from = node.prev || node;
    const t0 = from.laneTotal;
    const d0 = from.laneDivRatio;
    const e0 = from.laneEgoRatio;
    const w0 = from.laneWidth;
    let step = 0;
    while (node) {
      step++;
      const a = step >= LANE_RAMP ? 1 : (step / LANE_RAMP);
      const sm = a * a * (3 - 2 * a);
      node.laneTotal = t0 + (laneResolved.total - t0) * sm;
      node.laneDivRatio = d0 + (laneResolved.dividerRatio - d0) * sm;
      node.laneEgoRatio = e0 + (laneResolved.egoRatio - e0) * sm;
      node.laneWidth = w0 + (laneResolved.laneWidth - w0) * sm;
      node.laneIsDefault = sm >= 1 ? laneResolved.isDefault : false;
      node.w = node.laneTotal * node.laneWidth / 2;
      node = node.next;
    }
    start += segments[s][0];
  }
  return nodes;
}

const FIELDS = ['laneTotal', 'laneDivRatio', 'laneEgoRatio', 'laneWidth', 'laneIsDefault', 'w'];

function assertMatchesEngine(segments, defaultWidth, n) {
  const checked = checkLaneSegments(segments);
  assert.ok(checked.ok, checked.message);
  const compiled = compileStamps(checked.value, defaultWidth);
  const nodes = engineNodes(checked.value, defaultWidth, n);
  for (const node of nodes) {
    const st = stampAt(compiled, node.i);
    for (const f of FIELDS) {
      // Bit-exact: Object.is also separates 0 from -0.
      assert.ok(Object.is(st[f], node[f]), 'node ' + node.i + ' ' + f + ': ' + st[f] + ' vs engine ' + node[f]);
    }
  }
}

test('laneTarget resolves a layout exactly as the engine laneSync does', () => {
  for (const [f, b, w] of [[1, 1, 3], [2, 2, 3.2], [3, 2, 3.2], [3, 0, 3.2], [1, 0, 2.4], [5, 5, 3.75], [2, 1, 3.5]]) {
    const t = laneTarget(f, b, w);
    const e = engineResolve(f, b, w);
    assert.equal(t.laneTotal, e.total);
    assert.ok(Object.is(t.laneDivRatio, e.dividerRatio));
    assert.ok(Object.is(t.laneEgoRatio, e.egoRatio));
    assert.equal(t.laneWidth, w);
    // The ego drives the innermost forward lane.
    assert.ok(Math.abs(t.laneEgoRatio * t.laneTotal * w / 2 - e.egoCenterSigned) < 1e-12);
  }
});

test('a 2-to-4-lane taper equals the engine restamp bit for bit', () => {
  assertMatchesEngine([[60, { forward: 1, backward: 1 }], [120, { forward: 2, backward: 2, width: 3.2 }]], 3, 200);
});

test('chained short segments taper from where the previous taper stopped', () => {
  assertMatchesEngine([
    [12, { forward: 1, backward: 1 }],
    [4, { forward: 2, backward: 2, width: 3.2 }], // shorter than LANE_RAMP
    [3, { forward: 3, backward: 0, width: 3.5 }],
    [20, { forward: 1, backward: 0, width: 2.4 }],
    [1, { forward: 2, backward: 1, width: 3.5 }],
  ], 3, 80);
});

test('the first segment holds its layout from the head; the last runs on', () => {
  const c = compileStamps(checkLaneSegments([[5, { forward: 2, backward: 1, width: 3.5 }], [10, { forward: 1, backward: 1, vmax: 13.9 }]]).value, 3);
  const head = stampAt(c, 0);
  assert.deepEqual(head, { laneTotal: 3, laneDivRatio: -1 / 3, laneEgoRatio: -1 / 3 + 1 / 3, laneWidth: 3.5, laneIsDefault: false, w: 5.25, vmax: null });
  assert.deepEqual(stampAt(c, 4), head);
  // Past the table: the last layout, fully tapered, with its limit.
  const far = stampAt(c, 100000);
  assert.equal(far.laneTotal, 2);
  assert.equal(far.laneWidth, 3);
  assert.equal(far.w, 3);
  assert.equal(far.vmax, 13.9);
  assert.equal(c.nodes, 15);
});

test('the taper spans LANE_RAMP nodes and w always equals laneTotal * laneWidth / 2', () => {
  const c = compileStamps(checkLaneSegments([[60, { forward: 1, backward: 1 }], [40, { forward: 2, backward: 2, width: 3.2 }]]).value, 3);
  const w = [];
  for (let k = 58; k <= 70; k++) {
    const s = stampAt(c, k);
    assert.equal(s.w, s.laneTotal * s.laneWidth / 2);
    w.push(s.w);
  }
  assert.equal(w[0], 3); // node 58
  assert.equal(w[1], 3); // node 59, last of the 1+1 segment
  assert.ok(w[2] > 3 && w[2] < 6.4, 'node 60 starts the taper');
  for (let i = 2; i < w.length - 1; i++) assert.ok(w[i + 1] >= w[i], 'widens monotonically');
  assert.equal(w[1 + LANE_RAMP], 6.4, 'node 68 reaches the 2+2 width');
  assert.equal(w[w.length - 1], 6.4);
});

test('the speed limit steps at the segment start and does not taper', () => {
  const c = compileStamps(checkLaneSegments([[10, { forward: 2, backward: 2, width: 3.2, vmax: 25 }], [10, { forward: 2, backward: 2, width: 3.2, vmax: 13.9 }], [1, { forward: 2, backward: 2, width: 3.2 }]]).value, 3);
  assert.equal(stampAt(c, 9).vmax, 25);
  assert.equal(stampAt(c, 10).vmax, 13.9);
  assert.equal(stampAt(c, 19).vmax, 13.9);
  assert.equal(stampAt(c, 20).vmax, null);
  // Same layout on both sides of a limit change: the lane fields do not move.
  for (let k = 0; k < 25; k++) assert.equal(stampAt(c, k).w, 6.4);
});

test('lookups outside the road return null', () => {
  const c = compileStamps(checkLaneSegments([[1, { forward: 1, backward: 1 }]]).value, 3);
  assert.equal(stampAt(c, -1), null);
  assert.equal(stampAt(c, 1.5), null);
  assert.equal(stampAt(null, 0), null);
});

test('invalid tables are refused with bad_lanes', () => {
  const bad = [
    null,
    [],
    [[0, { forward: 1, backward: 1 }]],
    [[1.5, { forward: 1, backward: 1 }]],
    [[10, { forward: 0, backward: 1 }]],
    [[10, { forward: 6, backward: 1 }]],
    [[10, { forward: 1, backward: -1 }]],
    [[10, { forward: 1, backward: 1.5 }]],
    [[10, { forward: 1, backward: 1, width: 2 }]],
    [[10, { forward: 1, backward: 1, width: NaN }]],
    [[10, { forward: 1, backward: 1, vmax: 0 }]],
    [[10, { forward: 1, backward: 1, vmax: '50' }]],
    [[10, { forward: 1, backward: 1, speed: 13 }]],
    [[10, [1, 1]]],
    [[10]],
    [[STAMP_LIMITS.nodes, { forward: 1, backward: 1 }], [1, { forward: 1, backward: 1 }]],
  ];
  for (const t of bad) {
    const r = checkLaneSegments(t);
    assert.equal(r.ok, false, JSON.stringify(t));
    assert.equal(r.code, 'bad_lanes');
  }
  const ok = checkLaneSegments([[10, { forward: 1, backward: 0, width: undefined, vmax: undefined }]]);
  assert.deepEqual(ok.value, [[10, { forward: 1, backward: 0, width: null, vmax: null }]]);
});
