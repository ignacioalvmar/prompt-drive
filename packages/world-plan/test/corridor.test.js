// Corridor builder (worlds-plan.md WP13, §4.6): reference line, march,
// tracking bound, infeasible turns, self-proximity with the excursion rule,
// and the stamps of a route corridor.

import test from 'node:test';
import assert from 'node:assert/strict';

import { buildFixture, buildWith, FIXTURE_ORIGIN } from './fixtures/make-fixtures.js';
import { BT_MAX, TRACK_BOUND, R_FILLET, R_FILLET_MIN, STEER_QUANT } from '../src/constants.js';
import { runCorridor } from '../src/recurrence.js';
import { importOsm } from '../src/osm/import.js';
import { createRouteGraph } from '../src/route/graph.js';
import { planRoute } from '../src/route/router.js';
import { buildReference, cleanPolyline, CORRIDOR_LEAD, JOG_TOL } from '../src/corridor/reference.js';
import { marchReference, trackRoad, CORRIDOR_STRAIGHT_START } from '../src/corridor/march.js';
import { checkSelfProximity } from '../src/corridor/proximity.js';
import { buildRouteCorridor, decoProfileFor } from '../src/corridor/route-corridor.js';

const D = Math.PI / 180;

// Reference + march + tracking of a polyline; null fields on a rejected line.
function corridorOf(pts) {
  const ref = buildReference(pts);
  if (!ref.ok) return { ref };
  const march = marchReference(ref, ref.pose0);
  return { ref, march, track: trackRoad(ref, march, 0, march.nodes.length - 1) };
}

test('cleanPolyline drops repeats and straight-through points', () => {
  assert.deepEqual(cleanPolyline([[0, 0], [0, 0.001], [10, 0], [20, 0], [20, 10]]), [[0, 0], [20, 0], [20, 10]]);
});

test('a straight route marches with zero steers', () => {
  const { ref, march, track } = corridorOf([[0, 0], [500, 0]]);
  assert.ok(ref.ok);
  assert.deepEqual(ref.pose0, { x: -CORRIDOR_LEAD, z: 0, a: 0 });
  assert.ok(march.q.every((q) => q === 0));
  assert.ok(track.max < 1e-9);
});

test('a slanted straight holds its heading instead of chattering', () => {
  // After a corner the road's heading lies between two quantised ones and
  // generally not on the straight's: the march corrects it now and then
  // (a pair of steers every 90 nodes or so), never every node.
  for (const a of [0.3, 1.234, -0.5, 0.05]) {
    const { march, ref } = corridorOf([[0, 0], [100, 0], [100 + 2000 * Math.cos(a), 2000 * Math.sin(a)]]);
    const after = march.q.slice(30).filter((q) => q !== 0).length;
    assert.ok(after <= 6, a + ': ' + after + ' non-zero steers over 2 km of straight');
    const track = trackRoad(ref, march, 30, march.nodes.length - 1);
    assert.ok(track.max < 0.05, a + ': ' + track.max);
  }
});

test('deflection x phase: one corner stays within the tracking bound with |bT| <= BT_MAX', () => {
  // Every corner from 1 to 105 degrees, both hands, the corner at 40 phases
  // of the 10 m node spacing.
  let worst = { raw: 0, dev: 0 };
  let n = 0;
  for (let th = 1; th <= 105; th += th < 10 ? 1 : 5) {
    for (const sg of [1, -1]) {
      for (let ph = 0; ph < 10; ph += 0.25) {
        const a = sg * th * D;
        const L1 = 100 + ph;
        const { ref, march, track } = corridorOf([[0, 0], [L1, 0], [L1 + 150 * Math.cos(a), 150 * Math.sin(a)]]);
        n++;
        const at = th * sg + ' deg, phase ' + ph;
        assert.ok(ref.ok, at + ': ' + ref.message);
        assert.equal(march.clamped, 0, at);
        assert.ok(march.rawMax <= BT_MAX, at + ': |bT| ' + march.rawMax);
        assert.ok(track.max <= TRACK_BOUND, at + ': ' + track.max + ' m');
        assert.equal(march.leadMax, 0, at);
        assert.ok(march.q.slice(0, CORRIDOR_STRAIGHT_START).every((q) => q === 0), at);
        if (march.rawMax > worst.raw) worst.raw = march.rawMax;
        if (track.max > worst.dev) worst.dev = track.max;
      }
    }
  }
  assert.equal(n, 2320);
  // The worst corner is the R_FILLET sagitta plus a little.
  assert.ok(worst.dev < 0.7, String(worst.dev));
  assert.ok(worst.raw < 1.1, String(worst.raw));
});

test('deflection x phase: two corners are tracked or rejected with a reason', () => {
  const counts = { ok: 0, turn_too_tight: 0, turn_too_sharp: 0 };
  for (const th1 of [5, 15, 30, 45, 60, 90]) {
    for (const th2 of [5, 15, 30, 45, 60, 90]) {
      for (const sg of [1, -1]) {
        for (const L of [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 60]) {
          for (let ph = 0; ph < 10; ph += 2.5) {
            const a1 = th1 * D;
            const a2 = a1 + sg * th2 * D;
            const p1 = [100 + ph, 0];
            const p2 = [p1[0] + L * Math.cos(a1), L * Math.sin(a1)];
            const { ref, march, track } = corridorOf([[0, 0], p1, p2, [p2[0] + 150 * Math.cos(a2), p2[1] + 150 * Math.sin(a2)]]);
            const at = [th1, sg * th2, L, ph].join(' / ');
            if (!ref.ok) {
              assert.ok(ref.code in counts, at + ': ' + ref.code);
              assert.match(ref.message, /^the route turns /);
              counts[ref.code]++;
              continue;
            }
            counts.ok++;
            assert.equal(march.clamped, 0, at);
            assert.ok(march.rawMax <= BT_MAX, at + ': |bT| ' + march.rawMax);
            assert.ok(track.max <= TRACK_BOUND, at + ': ' + track.max + ' m');
          }
        }
      }
    }
  }
  assert.ok(counts.ok > 2500 && counts.turn_too_tight > 0 && counts.turn_too_sharp > 0, JSON.stringify(counts));
});

test('infeasible turns are rejected with clear messages', () => {
  const sharp = buildReference([[0, 0], [100, 0], [100 + 100 * Math.cos(120 * D), 100 * Math.sin(120 * D)]]);
  assert.equal(sharp.code, 'turn_too_sharp');
  assert.match(sharp.message, /^the route turns 120 degrees right at \(100\.0, 0\.0\); the engine road takes at most 105 degrees in one corner$/);
  assert.deepEqual([sharp.where.x, sharp.where.z], [100, 0]);
  // Two 60-degree right kinks 5 m apart merge into one 120-degree corner.
  const merged = buildReference([[0, 0], [100, 0], [100 + 5 * Math.cos(60 * D), 5 * Math.sin(60 * D)], [0, 200]]);
  assert.equal(merged.code, 'turn_too_sharp');
  assert.match(merged.message, /within 5\.0 m/);
  // An offset crossing: 45 degrees left, 45 right, 8 m apart: a 5.7 m jog.
  const jog = buildReference([[0, 0], [100, 0], [100 + 8 * Math.cos(-45 * D), 8 * Math.sin(-45 * D)], [300, 8 * Math.sin(-45 * D)]]);
  assert.equal(jog.code, 'turn_too_tight');
  assert.match(jog.message, /turns 45 degrees left and 45 degrees right only 8\.0 m apart .* needs 12\.4 m between them \(radius 15 m\), and smoothing the jog would move it /);
  // A jog within JOG_TOL is smoothed away.
  const small = buildReference([[0, 0], [100, 0], [101, -1], [300, -1]]);
  assert.ok(small.ok, small.message);
  assert.ok(JOG_TOL >= 1);
  assert.equal(buildReference([[0, 0], [10, 0]]).code, 'route_too_short');
});

test('fillets use R_FILLET where the legs have room and never go below R_FILLET_MIN', () => {
  const wide = buildReference([[0, 0], [100, 0], [100, 100], [0, 100]]);
  assert.ok(wide.ok);
  assert.deepEqual(wide.corners.map((c) => Math.round(c.r * 100) / 100), [R_FILLET, R_FILLET]);
  // Two 90-degree corners 32 m apart: R 16 each.
  const tight = buildReference([[0, 0], [100, 0], [100, 32], [0, 32]]);
  assert.ok(tight.ok);
  for (const c of tight.corners) assert.ok(c.r >= R_FILLET_MIN && c.r < R_FILLET, String(c.r));
});

test('the excursion rule tells a corner from a return', () => {
  // Nodes every 10 m along a polyline.
  const along = (pts) => {
    const out = [];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const l = Math.hypot(bx - ax, bz - az);
      let s = carry;
      for (; s < l; s += 10) out.push({ x: ax + ((bx - ax) * s) / l, z: az + ((bz - az) * s) / l });
      carry = s - l;
    }
    return out;
  };
  const rule = { distance: 40, minNodes: 120 };
  // A 105-degree corner: its legs come close but the road never comes back.
  const corner = along([[0, 0], [200, 0], [200 + 200 * Math.cos(105 * D), 200 * Math.sin(105 * D)]]);
  assert.ok(checkSelfProximity(corner, rule).violations > 0, 'the plain rule calls it a return');
  assert.ok(checkSelfProximity(corner, rule, { excursion: true }).ok, 'the excursion rule does not');
  // A hairpin 30 m wide: a return.
  const hairpin = along([[0, 0], [200, 0], [200, 30], [0, 30]]);
  const h = checkSelfProximity(hairpin, rule, { excursion: true });
  assert.ok(!h.ok && h.worst.d <= 30 + 1e-9);
  // Pairs 120 nodes apart or more are allowed.
  const far = along([[0, 0], [0, 600], [600, 600], [600, 0], [10, 0], [10, -300]]);
  assert.ok(checkSelfProximity(far, rule, { excursion: true }).ok);
});

// A town block: the route goes round it and crosses its own start.
function blockWorld(side) {
  return importOsm(
    buildWith((f) => {
      f.pt(1, -200, 0);
      f.pt(2, 0, 0);
      f.pt(3, side, 0);
      f.pt(4, side, -side);
      f.pt(5, 0, -side);
      f.pt(6, 0, 200);
      // Each side has its own name, so the corners stay vertices.
      const res = (name) => ({ highway: 'residential', name });
      f.road(1, [1, 2], res('W'));
      f.road(2, [2, 3], res('A'));
      f.road(3, [3, 4], res('B'));
      f.road(4, [4, 5], res('C'));
      f.road(5, [5, 2], res('D'));
      f.road(6, [2, 6], res('N'));
    }),
    { id: 'block', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN },
  ).world;
}

function corridorOfRoute(world, waypoints) {
  const graph = createRouteGraph(world.network);
  const route = planRoute(graph, { waypoints: waypoints.map((vertex) => ({ vertex })) });
  assert.ok(route.ok, route.message);
  return buildRouteCorridor(world, graph, route, { hand: 'right' });
}

test('a route round a small block is rejected for self-proximity', () => {
  const r = corridorOfRoute(blockWorld(150), [1, 3, 4, 5, 6]);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'self_proximity');
  assert.match(r.message, /^the road comes back within \d+\.\d m of itself after \d+ nodes: node \d+ near .* on edge e\d+_\d+ and node \d+ near .*Within 40 m it may only return 120 nodes \(1\.2 km\) later; otherwise the terrain covers the road$/);
  assert.ok(r.where.node2 - r.where.node < 120);
});

test('a route round a large block passes with a cosmetic warning', () => {
  const r = corridorOfRoute(blockWorld(600), [1, 3, 4, 5, 6]);
  assert.ok(r.ok, r.message);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].code, 'self_proximity_cosmetic');
  assert.equal(r.corridor.report.selfProximity.hard.violations, 0);
  assert.ok(r.corridor.report.selfProximity.cosmetic.violations > 0);
});

test('a town route: steers replay, stamps follow the edges', () => {
  const world = importOsm(buildFixture('town'), { id: 'fixture-town', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN }).world;
  const r = corridorOfRoute(world, [11001, 11020, 11031, 11012, 11010]);
  assert.ok(r.ok, r.message);
  const c = r.corridor;
  // The steer table, replayed through the recurrence, is the road that was checked.
  const q = [];
  for (const [n, v] of c.steer.runs) for (let k = 0; k < n; k++) q.push(v);
  assert.equal(q.length, c.nodes);
  assert.ok(q.slice(0, CORRIDOR_STRAIGHT_START).every((v) => v === 0));
  assert.ok(q.every((v) => Number.isInteger(v) && Math.abs(v) <= BT_MAX * STEER_QUANT));
  const replay = runCorridor(c.pose0, (k) => (k < q.length ? q[k] / STEER_QUANT : 0), c.routeEndNode + 50);
  for (let k = 0; k < replay.length; k++) {
    assert.ok(Math.abs(replay[k].x - r.nodes[k].x) < 1e-9 && Math.abs(replay[k].z - r.nodes[k].z) < 1e-9, 'node ' + k);
  }
  assert.ok(c.report.tracking.max <= TRACK_BOUND);
  assert.equal(c.report.corners, 4);
  // Westring (lanes=4: 2 + 2, 50 km/h) first; Oststraße and Nordweg at 30 km/h; Bogenstraße at 70.
  assert.deepEqual(c.lanes[0][1], { forward: 2, backward: 2, width: c.lanes[0][1].width, vmax: 13.89 });
  assert.ok(c.lanes.some(([, s]) => s.vmax === 8.33));
  assert.ok(c.lanes.some(([, s]) => s.vmax === 19.44), 'Bogenstraße, 70 km/h');
  // Residential zone, commercial zone (Marktstraße), between zones, industrial zone, Nordweg.
  assert.deepEqual(c.deco.map(([, p]) => p), ['suburban', 'urban', 'rural', 'industrial', 'rural']);
  assert.deepEqual(c.junctions.map(([, v]) => v), [11003, 11020, 11021, 11022, 11023, 11031, 11011]);
  assert.ok(c.junctions.every(([k], i, a) => i === 0 || k > a[i - 1][0]));
  assert.equal(c.edges.list.length, 9);
  assert.equal(c.hand, 'right');
});

test('a lane width clamped to 3.75 m (3.8 in pack decimetres) stamps as 3.75 m', () => {
  const world = importOsm(
    buildWith((f) => {
      f.pt(1, 0, 0);
      f.pt(2, 400, 0);
      f.road(1, [1, 2], { highway: 'primary', lanes: '2', width: '20' });
    }),
    { id: 'wide', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN },
  ).world;
  assert.equal(world.network.edges[0].laneW, 38);
  const r = corridorOfRoute(world, [1, 2]);
  assert.ok(r.ok, r.message);
  assert.equal(r.corridor.lanes[0][1].width, 3.75);
});

test('decoration profiles: class, zone, then buildings', () => {
  assert.equal(decoProfileFor('motorway', 'residential', 9), 'motorway');
  assert.equal(decoProfileFor('trunk_link', null, 0), 'motorway');
  assert.equal(decoProfileFor('residential', 'industrial', 0), 'industrial');
  assert.equal(decoProfileFor('secondary', 'commercial', 0), 'urban');
  assert.equal(decoProfileFor('tertiary', 'residential', 0), 'suburban');
  assert.equal(decoProfileFor('tertiary', null, 3), 'urban');
  assert.equal(decoProfileFor('tertiary', null, 2), 'rural');
});
