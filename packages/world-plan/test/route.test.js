// Router (worlds-plan.md WP13, §4.6): one-ways, turn restrictions and their
// direction, roundabouts, access, waypoint snapping, errors and determinism,
// on the importer's fixtures.

import test from 'node:test';
import assert from 'node:assert/strict';

import { buildFixture, buildWith, FIXTURE_ORIGIN } from './fixtures/make-fixtures.js';
import { importOsm } from '../src/osm/import.js';
import { createRouteGraph, headingDiff } from '../src/route/graph.js';
import { planRoute, checkRouteOptions, ROUTE_DEFAULTS } from '../src/route/router.js';

const cache = new Map();
function load(name) {
  if (!cache.has(name)) {
    const r = importOsm(buildFixture(name), { id: name, version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN });
    assert.ok(r.ok, name + ': ' + JSON.stringify(r));
    cache.set(name, { world: r.world, graph: createRouteGraph(r.world.network) });
  }
  return cache.get(name);
}
const plan = (name, waypoints, options) => {
  const { world, graph } = load(name);
  return planRoute(graph, { waypoints, options }, world.projection.origin);
};
const arcs = (r) => r.arcs.map((a) => a.id + (a.dir > 0 ? '+' : '-'));
const turnsDeg = (r) => r.turns.map((t) => [t.vertex, Math.round((t.angle * 180) / Math.PI)]);
const V = (vertex) => ({ vertex });

test('headingDiff wraps to (-pi, pi]', () => {
  assert.equal(headingDiff(0, Math.PI / 2), Math.PI / 2);
  assert.ok(Math.abs(headingDiff(3, -3) - (2 * Math.PI - 6)) < 1e-12);
  assert.equal(headingDiff(0, Math.PI), Math.PI);
  assert.equal(headingDiff(0, -Math.PI), Math.PI);
});

test('a restriction blocks only the turn it names', () => {
  // no_left_turn 204 -> 12 -> 202: from the south leg (23) east (13) is a left turn.
  const left = plan('four-way', [V(23), V(13)]);
  assert.equal(left.ok, false);
  assert.equal(left.code, 'no_route');
  assert.match(left.message, /restriction forbids/);
  // Way 202 continues through 12: the right turn onto it (west, to 10) stays open.
  const right = plan('four-way', [V(23), V(10)]);
  assert.ok(right.ok, right.message);
  assert.deepEqual(arcs(right), ['e205_0-', 'e204_0-', 'e202_0-', 'e201_0-']);
  assert.deepEqual(turnsDeg(right), [[22, 0], [12, 90], [11, 0]]);
  assert.equal(right.length, 400);
  // only_straight_on 201 -> 11 -> 202 leaves the straight run east open.
  const straight = plan('four-way', [V(10), V(13)]);
  assert.ok(straight.ok);
  assert.deepEqual(arcs(straight), ['e201_0+', 'e202_0+', 'e202_1+']);
  assert.equal(load('four-way').graph.warnings.length, 0);
});

test('one-way streets are driven only their way', () => {
  const fwd = plan('oneway-pair', [V(70), V(72)]);
  assert.ok(fwd.ok);
  assert.deepEqual(arcs(fwd), ['e501_0+', 'e501_1+', 'e501_2+']);
  const back = plan('oneway-pair', [V(72), V(70)]);
  assert.equal(back.code, 'bad_waypoint');
  assert.match(back.message, /waypoint 0 \(start\): vertex 72 has no routable road to leave it/);
  const cross = plan('oneway-pair', [V(76), V(75)]);
  assert.ok(cross.ok);
  assert.deepEqual(arcs(cross), ['e503_0+', 'e503_1+', 'e502_1+']);
  assert.deepEqual(turnsDeg(cross), [[71, 0], [74, -90]]);
  // 1 - 2 => 3 - 4, with 2 => 3 one-way: 4 reaches 1 only against it.
  const world = importOsm(
    buildWith((f) => {
      f.pt(1, -300, 0);
      f.pt(2, -100, 0);
      f.pt(3, 100, 0);
      f.pt(4, 300, 0);
      f.road(1, [1, 2], { highway: 'residential' });
      f.road(2, [2, 3], { highway: 'residential', oneway: 'yes' });
      f.road(3, [3, 4], { highway: 'residential' });
    }),
    { id: 'oneway-line', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN },
  ).world;
  const g = createRouteGraph(world.network);
  assert.ok(planRoute(g, { waypoints: [V(1), V(4)] }).ok);
  const against = planRoute(g, { waypoints: [V(4), V(1)] });
  assert.equal(against.code, 'no_route');
  assert.match(against.message, /against a one-way street/);
  const islands = importOsm(
    buildWith((f) => {
      f.pt(1, 0, 0);
      f.pt(2, 100, 0);
      f.pt(3, 0, 300);
      f.pt(4, 100, 300);
      f.road(1, [1, 2], { highway: 'residential' });
      f.road(2, [3, 4], { highway: 'residential' });
    }),
    { id: 'islands', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN },
  ).world;
  const apart = planRoute(createRouteGraph(islands.network), { waypoints: [V(1), V(4)] });
  assert.equal(apart.code, 'no_route');
  assert.match(apart.message, /not connected by routable roads/);
});

test('a collapsed roundabout and a mini roundabout are junctions', () => {
  const r = plan('roundabout-small', [V(39), V(42)]);
  assert.ok(r.ok);
  assert.deepEqual(arcs(r), ['e302_0+', 'e304_0+']);
  assert.deepEqual(turnsDeg(r), [[-301, -90]]);
  const mini = plan('roundabout-small', [V(39), V(45)]);
  assert.ok(mini.ok);
  assert.deepEqual(arcs(mini), ['e302_0+', 'e305_0+', 'e307_0+']);
});

test('roads closed to motor traffic are not routed', () => {
  const r = plan('private-access', [V(10001), V(10003)]);
  assert.equal(r.code, 'bad_waypoint');
  assert.match(r.message, /vertex 10003 has no routable road to reach it/);
});

test('positions snap to the nearest usable vertex within snapMax', () => {
  const r = plan('four-way', [{ x: -195, z: 3 }, { lat: FIXTURE_ORIGIN.lat, lon: FIXTURE_ORIGIN.lon + 0.0013 }]);
  assert.ok(r.ok, r.message);
  assert.deepEqual(r.waypoints.map((w) => w.vertex), [10, 13]);
  assert.ok(Math.abs(r.waypoints[0].distance - Math.hypot(5, 3)) < 0.2);
  const far = plan('four-way', [{ x: -195, z: 3 }, { x: 100, z: 60 }], { snapMax: 50 });
  assert.equal(far.code, 'bad_waypoint');
  assert.match(far.message, /waypoint 1 \(end\)/);
  const noOrigin = planRoute(load('four-way').graph, { waypoints: [{ lat: 48, lon: 11 }, V(13)] });
  assert.equal(noOrigin.code, 'bad_request');
});

test('requests are validated', () => {
  assert.equal(plan('four-way', [V(10)]).code, 'bad_request');
  assert.equal(plan('four-way', [V(10), V(10)]).code, 'bad_waypoint');
  assert.equal(plan('four-way', [V(10), V(999)]).code, 'bad_waypoint');
  assert.equal(plan('four-way', [V(10), { vertex: 13, x: 1 }]).code, 'bad_waypoint');
  assert.equal(plan('four-way', [V(10), V(13)], { speed: 1 }).code, 'bad_request');
  assert.deepEqual(checkRouteOptions(undefined).value, ROUTE_DEFAULTS);
  assert.ok(checkRouteOptions({ turnPenalty: -1 }).error);
  assert.ok(checkRouteOptions({ snapMax: 0 }).error);
  const g = load('four-way').graph;
  assert.equal(planRoute(g, { waypoints: [V(10), V(13)], extra: 1 }).code, 'bad_request');
});

test('via points chain legs without U-turns', () => {
  // 10 -> 13 -> 17 would need a U-turn at 13 (a dead end): no route.
  const r = plan('four-way', [V(10), V(13), V(17)]);
  assert.equal(r.code, 'no_route');
  const town = plan('town', [V(11001), V(11020), V(11031), V(11012), V(11010)]);
  assert.ok(town.ok, town.message);
  assert.equal(town.arcs.length, 9);
  assert.ok(Math.abs(town.length - 2414.06) < 0.01, String(town.length));
  // Legs chain at the via vertices: each arc starts where the last one ended.
  for (let k = 1; k < town.arcs.length; k++) assert.equal(town.arcs[k].from, town.arcs[k - 1].to);
  // Nothing sharper than 105 degrees.
  for (const t of town.turns) assert.ok(Math.abs(t.angle) <= (105 * Math.PI) / 180 + 1e-9);
});

test('turns sharper than 105 degrees are not routed', () => {
  // A 120-degree fork: from 1 via 2 the only way on to 4 is the sharp branch.
  const world = importOsm(
    buildWith((f) => {
      f.pt(1, -200, 0);
      f.pt(2, 0, 0);
      f.pt(3, 200, 0);
      f.pt(4, -200 * Math.cos(Math.PI / 3), 200 * Math.sin(Math.PI / 3));
      f.road(1, [1, 2, 3], { highway: 'residential' });
      f.road(2, [2, 4], { highway: 'residential' });
    }),
    { id: 'fork', version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN },
  ).world;
  const g = createRouteGraph(world.network);
  const sharp = planRoute(g, { waypoints: [V(1), V(4)] });
  assert.equal(sharp.code, 'no_route');
  assert.match(sharp.message, /sharper than 105 degrees/);
  assert.ok(planRoute(g, { waypoints: [V(3), V(4)] }).ok, 'the 60-degree turn from the other side is fine');
});

test('routing is deterministic', () => {
  const a = plan('town', [V(11001), V(11012)]);
  cache.clear();
  const b = plan('town', [V(11001), V(11012)]);
  assert.deepEqual(a, b);
});
