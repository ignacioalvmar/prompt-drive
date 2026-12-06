// OSM importer (worlds-plan.md WP12, §4.7): the fixture suite, network and
// area invariants, determinism, tag rules and the query.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { FIXTURE_NAMES, FIXTURE_ORIGIN, FIXTURE_DIR, fixtureText, buildFixture } from './fixtures/make-fixtures.js';
import { importOsm } from '../src/osm/import.js';
import { readOverpass } from '../src/osm/parse.js';
import { overpassQuery, checkBbox, OSM_ROAD_CLASSES } from '../src/osm/query.js';
import { compareEdgeIds, ROUNDABOUT_COLLAPSE_RADIUS } from '../src/osm/network.js';
import {
  osmOneway, osmRoutable, osmLanes, osmLaneWidth, osmMaxspeed, osmParseLength, osmHeight, osmZone, osmLayer, osmRoadClass,
} from '../src/osm/tags.js';
import { polyAreaUp2, polyTriUp2 } from '../src/geom/polygon.js';
import { createSynthRng } from '../src/synth/rng.js';

const OPTS = (name) => ({ id: name, version: '2026.12', source: 'fixture', origin: FIXTURE_ORIGIN });
const cache = new Map();
function load(name) {
  if (!cache.has(name)) {
    const text = fs.readFileSync(path.join(FIXTURE_DIR, name + '.osm.json'), 'utf8');
    const r = importOsm(text, OPTS(name));
    assert.ok(r.ok, name + ': ' + JSON.stringify(r));
    cache.set(name, r.world);
  }
  return cache.get(name);
}
const edge = (w, id) => {
  const e = w.network.edges.find((x) => x.id === id);
  assert.ok(e, 'edge ' + id);
  return e;
};
const vertex = (w, id) => {
  const v = w.network.vertices.find((x) => x.id === id);
  assert.ok(v, 'vertex ' + id);
  return v;
};
const degree = (w, id) => w.network.edges.reduce((s, e) => s + (e.from === id) + (e.to === id), 0);
const ids = (list) => list.map((x) => x.id);

test('the committed fixtures match make-fixtures.js', () => {
  for (const name of FIXTURE_NAMES) {
    const file = fs.readFileSync(path.join(FIXTURE_DIR, name + '.osm.json'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(file, fixtureText(name), name + '.osm.json is stale: run node test/fixtures/make-fixtures.js');
  }
});

test('every fixture imports to a consistent network', () => {
  for (const name of FIXTURE_NAMES) {
    const w = load(name);
    const n = w.network;
    const vIds = ids(n.vertices);
    assert.deepEqual(vIds, vIds.slice().sort((a, b) => a - b), name + ': vertices sorted');
    assert.equal(new Set(vIds).size, vIds.length, name + ': vertex ids unique');
    const eIds = ids(n.edges);
    assert.deepEqual(eIds, eIds.slice().sort(compareEdgeIds), name + ': edges sorted');
    assert.equal(new Set(eIds).size, eIds.length, name + ': edge ids unique');
    const byId = new Map(n.vertices.map((v) => [v.id, v]));
    for (const v of n.vertices) {
      assert.ok(Number.isInteger(v.x) && Number.isInteger(v.z), name + ': vertex ' + v.id);
      assert.ok(degree(w, v.id) > 0, name + ': vertex ' + v.id + ' has an edge');
    }
    for (const e of n.edges) {
      const where = name + ' ' + e.id;
      assert.match(e.id, /^e\d+_\d+$/);
      assert.ok(e.geom.length >= 4 && e.geom.length % 2 === 0 && e.geom.every(Number.isInteger), where + ': geometry');
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      assert.deepEqual(e.geom.slice(0, 2), [a.x, a.z], where + ': starts at its vertex');
      assert.deepEqual(e.geom.slice(-2), [b.x, b.z], where + ': ends at its vertex');
      assert.ok(e.oneway ? e.lanesB === 0 : e.lanesB >= 1, where + ': lanes agree with oneway');
      assert.ok(e.lanesF >= 1 && e.lanesF <= 5 && e.laneW >= 24 && e.laneW <= 38, where + ': engine limits');
      assert.ok(e.ways.length >= 1 && e.ways.includes(Number(/^e(\d+)_/.exec(e.id)[1])), where + ': keeps its own way');
    }
    const p = w.report.network.provenance;
    for (const k of ['lanes', 'laneW', 'vmax', 'oneway']) {
      assert.equal(Object.values(p[k]).reduce((s, x) => s + x, 0), n.edges.length, name + ': provenance ' + k);
    }
    assert.equal(w.report.network.edges, n.edges.length);
    assert.equal(w.report.network.vertices, n.vertices.length);
  }
});

test('every footprint is up-facing, triangulated, and its triangles cover it exactly', () => {
  for (const name of FIXTURE_NAMES) {
    const w = load(name);
    for (const b of w.areas.buildings) {
      assert.ok(polyAreaUp2(b.outer) > 0, name + ' ' + b.id + ': outer counter-clockwise');
      for (const h of b.holes) assert.ok(polyAreaUp2(h) < 0, name + ' ' + b.id + ': hole clockwise');
      const pts = b.outer.concat(...b.holes);
      let sum = 0;
      for (let k = 0; k < b.tri.length; k += 3) {
        const [i, j, l] = b.tri.slice(k, k + 3);
        const s = polyTriUp2(pts[2 * i], pts[2 * i + 1], pts[2 * j], pts[2 * j + 1], pts[2 * l], pts[2 * l + 1]);
        assert.ok(s > 0, name + ' ' + b.id + ': triangle faces up');
        sum += s;
      }
      assert.equal(sum, polyAreaUp2(b.outer) + b.holes.reduce((s, h) => s + polyAreaUp2(h), 0), name + ' ' + b.id + ': area');
    }
    for (const z of w.areas.zones) assert.ok(polyAreaUp2(z.outer) > 0, name + ' ' + z.id + ': zone outer counter-clockwise');
  }
});

test('the import does not depend on element order', () => {
  const rng = createSynthRng('osm-shuffle');
  for (const name of FIXTURE_NAMES) {
    const json = buildFixture(name);
    const els = json.elements.slice();
    for (let k = els.length - 1; k > 0; k--) {
      const j = Math.floor(rng.next() * (k + 1));
      [els[k], els[j]] = [els[j], els[k]];
    }
    const r = importOsm(Object.assign({}, json, { elements: els }), OPTS(name));
    assert.ok(r.ok);
    assert.deepEqual(r.world, load(name), name);
  }
});

test('T-junction: three edges meet at one vertex', () => {
  const w = load('t-junction');
  assert.deepEqual(ids(w.network.vertices), [1, 2, 3, 5]);
  assert.deepEqual(ids(w.network.edges), ['e101_0', 'e101_1', 'e102_0']);
  assert.equal(degree(w, 2), 3);
  assert.deepEqual(vertex(w, 2), { id: 2, x: 0, z: 0, kind: null });
  assert.deepEqual(vertex(w, 1), { id: 1, x: -1000, z: 0, kind: null }, 'east is +x, 100 m = 1000 dm');
  const main = edge(w, 'e101_0');
  assert.equal(main.name, 'Hauptstraße');
  assert.deepEqual([main.lanesF, main.lanesB, main.lanesSrc], [1, 1, 'derived'], 'lanes=2 on a two-way road is 1 + 1');
  assert.deepEqual([main.vmaxF, main.vmaxB, main.vmaxSrc], [50, 50, 'explicit']);
  assert.deepEqual([main.laneW, main.laneWSrc], [33, 'heuristic']);
  const side = edge(w, 'e102_0');
  assert.deepEqual(side.geom, [0, 0, 0, 300, 0, 600], 'south is +z; the inner node stays in the geometry');
  assert.deepEqual([side.cls, side.lanesSrc, side.vmaxSrc, side.onewaySrc], ['residential', 'heuristic', 'heuristic', 'default']);
});

test('4-way: signals, restrictions, merges at plain nodes only', () => {
  const w = load('four-way');
  assert.equal(degree(w, 12), 4);
  assert.deepEqual(w.network.points, [{ node: 12, x: 0, z: 0, kind: 'traffic_signals' }]);
  // 203 + 206 merge at 14 (same tags); 11 is a restriction via node; 22 joins different limits.
  const merged = edge(w, 'e203_0');
  assert.deepEqual([merged.from, merged.to, merged.ways], [12, 17, [203, 206]]);
  assert.deepEqual(merged.geom, [0, 0, 0, 1000, 0, 2000]);
  assert.ok(w.network.vertices.some((v) => v.id === 11), 'via node 11 kept');
  assert.ok(w.network.vertices.some((v) => v.id === 22), 'node 22 kept (30 vs 50 km/h)');
  assert.ok(!w.network.vertices.some((v) => v.id === 14), 'node 14 merged away');
  assert.deepEqual([edge(w, 'e205_0').vmaxF, edge(w, 'e205_0').vmaxSrc], [30, 'explicit']);
  assert.equal(w.report.network.merged, 1);
  assert.deepEqual(w.network.restrictions, [
    { id: 2001, type: 'no_left_turn', from: [204], via: { nodes: [12], ways: [] }, to: [202] },
    { id: 2002, type: 'only_straight_on', from: [201], via: { nodes: [11], ways: [] }, to: [202] },
  ]);
});

test('small roundabout collapses to one vertex; a mini roundabout stays a vertex', () => {
  const w = load('roundabout-small');
  const c = vertex(w, -301);
  assert.deepEqual(c, { id: -301, x: 0, z: 0, kind: 'roundabout' });
  assert.equal(degree(w, -301), 4);
  assert.deepEqual(w.network.roundabouts, [{ id: 301, ways: [301], x: 0, z: 0, r: 114, closed: true, collapsed: true, vertex: -301 }]);
  assert.ok(w.network.roundabouts[0].r < ROUNDABOUT_COLLAPSE_RADIUS * 10);
  assert.ok(!w.network.edges.some((e) => e.ways.includes(301)), 'no ring edges');
  for (const id of ['e302_0', 'e303_0', 'e304_0', 'e305_0']) {
    const e = edge(w, id);
    assert.ok(e.from === -301 || e.to === -301, id + ' ends at the centre');
  }
  // 305 + 306 merge at 43; 44 is a mini roundabout and stays.
  assert.deepEqual(edge(w, 'e305_0').ways, [305, 306]);
  assert.deepEqual(vertex(w, 44).kind, 'mini_roundabout');
  assert.equal(degree(w, 44), 2);
  assert.deepEqual(w.report.network.roundabouts, { collapsed: 1, kept: 0, open: 0 });
});

test('large roundabout stays as one-way ring edges between its approaches', () => {
  const w = load('roundabout-large');
  const ring = w.network.edges.filter((e) => e.junction === 'roundabout');
  assert.deepEqual(ids(ring), ['e401_0', 'e401_1', 'e401_2']);
  for (const e of ring) assert.deepEqual([e.oneway, e.onewaySrc, e.lanesF, e.lanesB], [true, 'implied', 1, 0]);
  // Joined across both way seams (nodes 51 and 59), keeping travel order.
  assert.deepEqual([edge(w, 'e401_0').from, edge(w, 'e401_0').to, edge(w, 'e401_0').ways], [63, 53, [402, 401]]);
  assert.deepEqual([edge(w, 'e401_2').from, edge(w, 'e401_2').to, edge(w, 'e401_2').ways], [57, 63, [401, 402]]);
  // Counter-clockwise seen from above: the ring's polygon has positive up-area.
  const pts = [];
  for (const id of ['e401_1', 'e401_2', 'e401_0']) pts.push(...edge(w, id).geom.slice(0, -2));
  assert.ok(polyAreaUp2(pts) > 0);
  for (const v of [53, 57, 63]) assert.equal(degree(w, v), 3);
  const rec = w.network.roundabouts[0];
  assert.deepEqual([rec.id, rec.ways, rec.closed, rec.collapsed, rec.vertex], [401, [401, 402], true, false, null]);
  assert.ok(rec.r > ROUNDABOUT_COLLAPSE_RADIUS * 10 && Math.abs(rec.r - 400) < 10, 'radius ' + rec.r);
});

test('one-way pair: each carriageway runs its own way', () => {
  const w = load('oneway-pair');
  const east = w.network.edges.filter((e) => e.ways[0] === 501);
  const west = w.network.edges.filter((e) => e.ways[0] === 502);
  assert.equal(east.length, 3);
  assert.equal(west.length, 2);
  for (const e of east) assert.ok(e.oneway && e.geom[e.geom.length - 2] > e.geom[0], e.id + ' runs east');
  for (const e of west) assert.ok(e.oneway && e.geom[e.geom.length - 2] < e.geom[0], e.id + ' runs west');
  for (const e of east.concat(west)) assert.deepEqual([e.lanesF, e.lanesB, e.lanesSrc, e.onewaySrc], [2, 0, 'explicit', 'explicit']);
  assert.deepEqual([vertex(w, 71).z, vertex(w, 74).z], [60, -60], 'eastbound on the south side');
  const cross = edge(w, 'e503_1');
  assert.deepEqual([cross.from, cross.to, cross.oneway], [71, 74, false]);
  assert.deepEqual([edge(w, 'e504_0').oneway, edge(w, 'e504_0').lanesF, edge(w, 'e504_0').lanesSrc], [true, 1, 'heuristic']);
  assert.equal(w.report.network.onewayEdges, 6);
});

test('asymmetric lanes: forward / backward follow the edge; clamps are flagged', () => {
  const w = load('asymmetric-lanes');
  // 601 runs east, 602 is drawn west: its lanes:forward=1 / backward=2 is 2 / 1 eastwards.
  const e = edge(w, 'e601_0');
  assert.deepEqual([e.from, e.to, e.ways], [81, 83, [601, 602]]);
  assert.deepEqual([e.lanesF, e.lanesB, e.lanesSrc], [2, 1, 'explicit']);
  assert.deepEqual([e.laneW, e.laneWSrc], [32, 'explicit'], 'width 9.6 over 3 lanes');
  assert.deepEqual(e.geom, [-2000, 0, 0, 0, 2000, 0]);
  assert.deepEqual([edge(w, 'e603_0').lanesF, edge(w, 'e603_0').lanesB, edge(w, 'e603_0').lanesSrc], [2, 1, 'derived']);
  const six = edge(w, 'e604_0');
  assert.deepEqual([six.lanesF, six.lanesB, six.lanesClamped], [5, 1, true]);
  assert.deepEqual([edge(w, 'e605_0').laneW, edge(w, 'e605_0').laneWClamped], [25, false], 'width 5 over 2 lanes');
  assert.deepEqual([edge(w, 'e606_0').laneW, edge(w, 'e606_0').laneWClamped], [24, true], '2.0 m clamps to 2.4 m');
  assert.deepEqual(w.report.network.provenance.clamped, { lanes: 1, laneW: 1 });
});

test('oneway=-1 is reversed at import and its backward tags become forward', () => {
  const w = load('oneway-reverse');
  const e = edge(w, 'e701_0');
  assert.deepEqual([e.from, e.to, e.geom], [93, 92, [0, 0, -1000, 0]], 'runs west');
  assert.deepEqual([e.oneway, e.onewaySrc, e.lanesF, e.lanesB, e.lanesSrc], [true, 'explicit', 2, 0, 'explicit']);
  assert.deepEqual([e.vmaxF, e.vmaxB, e.vmaxSrc], [30, 50, 'explicit']);
  assert.equal(degree(w, 93), 2, 'one-way meets two-way: no merge');
  assert.equal(w.report.network.flippedWays, 1);
});

test('courtyard: multipolygon outer joined, hole kept, heights and drops reported', () => {
  const w = load('courtyard');
  const by = new Map(w.areas.buildings.map((b) => [b.id, b]));
  assert.deepEqual(Array.from(by.keys()), ['w802', 'w803', 'w804', 'r801']);
  const c = by.get('r801');
  assert.deepEqual([c.kind, c.h, c.hSrc, c.levels, c.roof], ['apartments', 120, 'derived', 4, 'flat']);
  assert.deepEqual(c.outer, [-200, 200, 200, 200, 200, -200, -200, -200]);
  assert.deepEqual(c.holes, [[-80, 80, -80, -80, 80, -80, 80, 80]]);
  assert.equal(c.tri.length / 3, 8);
  assert.equal(polyAreaUp2(c.outer) + polyAreaUp2(c.holes[0]), 2 * (160000 - 25600), '1,344 m2');
  const cw = by.get('w802');
  assert.deepEqual([cw.h, cw.hSrc, cw.levels], [95, 'explicit', null]);
  assert.deepEqual(cw.outer, [400, 100, 600, 100, 600, -100, 400, -100], 'drawn clockwise, stored counter-clockwise');
  assert.equal(by.get('w803').outer.length / 2, 6);
  assert.equal(by.get('w803').tri.length / 3, 4);
  assert.deepEqual(by.get('w804').outer, [300, -400, 400, -400, 400, -500, 300, -500], 'repeat and midpoint dropped');
  assert.deepEqual(w.report.areas.dropped, { open_ring: 2, small_building: 1 });
  assert.deepEqual(w.report.areas.height, { explicit: 1, derived: 1, none: 2 });
  assert.deepEqual(w.areas.zones.map((z) => [z.id, z.kind, z.tag]), [
    ['w806', 'green', 'leisure=park'],
    ['w807', 'water', 'natural=water'],
    ['r805', 'residential', 'landuse=residential'],
  ]);
});

test('layer crossing: a bridge and a tunnel over a street make no junction', () => {
  const w = load('layer-crossing');
  assert.equal(w.network.edges.length, 3);
  assert.equal(w.network.vertices.length, 6);
  for (const v of w.network.vertices) assert.equal(degree(w, v.id), 1);
  assert.deepEqual([edge(w, 'e901_0').bridge, edge(w, 'e901_0').layer], [true, 1]);
  assert.deepEqual([edge(w, 'e903_0').tunnel, edge(w, 'e903_0').layer], [true, -1]);
  assert.deepEqual(edge(w, 'e902_0').geom, [0, 1000, 0, -1000]);
});

test('private access: the most specific motor-vehicle tag decides', () => {
  const w = load('private-access');
  const route = (id) => [edge(w, id).routable, edge(w, id).noRoute];
  assert.deepEqual(route('e1001_0'), [true, null]);
  assert.deepEqual(route('e1002_0'), [false, 'access'], 'access=private');
  assert.deepEqual(route('e1003_0'), [false, 'class'], 'service roads are scenery');
  assert.deepEqual(route('e1004_0'), [true, null], 'access=no but motor_vehicle=yes');
  assert.deepEqual(route('e1005_0'), [false, 'access'], 'motor_vehicle=private');
  assert.deepEqual(route('e1006_0'), [true, null], 'access=destination');
  assert.equal(degree(w, 10005), 2, 'routable and private edges do not merge');
  assert.equal(w.report.network.routableEdges, 3);
});

test('tag rules', () => {
  assert.equal(osmParseLength('12'), 12);
  assert.equal(osmParseLength('12.5 m'), 12.5);
  assert.equal(osmParseLength('7,5'), 7.5);
  assert.ok(Math.abs(osmParseLength('40 ft') - 12.192) < 1e-9);
  assert.ok(Math.abs(osmParseLength("12'6\"") - 3.81) < 1e-9);
  assert.equal(osmParseLength('wide'), null);
  assert.deepEqual(osmOneway({ oneway: 'yes' }), { dir: 1, src: 'explicit' });
  assert.deepEqual(osmOneway({ oneway: '-1' }), { dir: -1, src: 'explicit' });
  assert.deepEqual(osmOneway({ oneway: 'reversible' }), { dir: 0, src: 'explicit' });
  assert.deepEqual(osmOneway({ highway: 'motorway' }), { dir: 1, src: 'implied' });
  assert.deepEqual(osmOneway({ highway: 'motorway', oneway: 'no' }), { dir: 0, src: 'explicit' });
  assert.deepEqual(osmOneway({ junction: 'circular' }), { dir: 1, src: 'implied' });
  assert.deepEqual(osmRoutable({ vehicle: 'no', motorcar: 'yes' }, 'residential'), { routable: true, reason: null });
  assert.deepEqual(osmRoutable({ motor_vehicle: 'agricultural' }, 'tertiary'), { routable: false, reason: 'access' });
  assert.deepEqual(osmMaxspeed({ maxspeed: 'DE:urban' }, 'primary', false), { f: 50, b: 50, src: 'derived' });
  assert.deepEqual(osmMaxspeed({ maxspeed: '30 mph' }, 'primary', false), { f: 48, b: 48, src: 'explicit' });
  assert.deepEqual(osmMaxspeed({ maxspeed: 'none' }, 'motorway', false), { f: null, b: null, src: 'explicit' });
  assert.deepEqual(osmMaxspeed({ 'maxspeed:type': 'DE:zone30' }, 'residential', false), { f: 30, b: 30, src: 'derived' });
  assert.deepEqual(osmMaxspeed({ maxspeed: 'walk' }, 'residential', false), { f: 7, b: 7, src: 'derived' });
  assert.deepEqual(osmMaxspeed({}, 'motorway', false), { f: null, b: null, src: 'heuristic' });
  assert.deepEqual(osmLanes({ lanes: '4' }, 'primary', 0, false), { f: 2, b: 2, src: 'derived', clamped: false, total: 4 });
  assert.deepEqual(osmLanes({ lanes: '3', 'lanes:both_ways': '1' }, 'primary', 0, false), { f: 1, b: 1, src: 'derived', clamped: false, total: 2 });
  assert.deepEqual(osmLanes({}, 'motorway', 1, false), { f: 2, b: 0, src: 'heuristic', clamped: false, total: 2 });
  assert.deepEqual(osmLaneWidth({ est_width: '6' }, 'residential', 2), { dm: 30, src: 'derived', clamped: false });
  assert.deepEqual(osmHeight({ height: '30 ft', 'building:levels': '3' }), { dm: 91, src: 'explicit', levels: 3 });
  assert.deepEqual(osmHeight({ 'building:levels': '2.5' }), { dm: 75, src: 'derived', levels: 2.5 });
  assert.deepEqual(osmHeight({}), { dm: null, src: null, levels: null });
  assert.deepEqual(osmZone({ landuse: 'retail' }), { kind: 'commercial', tag: 'landuse=retail' });
  assert.deepEqual(osmZone({ natural: 'wood' }), { kind: 'forest', tag: 'natural=wood' });
  assert.equal(osmZone({ amenity: 'school' }), null);
  assert.equal(osmLayer({ layer: '7' }), 5);
  assert.equal(osmLayer({ layer: 'x' }), 0);
  assert.equal(osmRoadClass({ highway: 'residential', area: 'yes' }), null);
  assert.equal(osmRoadClass({ highway: 'footway' }), null);
});

test('the Overpass query asks for exactly what the importer reads', () => {
  const bbox = { south: 48.75, west: 11.41, north: 48.78, east: 11.44 };
  assert.equal(checkBbox(bbox), null);
  const q = overpassQuery(bbox);
  assert.match(q, /^\[out:json\]\[timeout:\d+\]\[bbox:48\.75,11\.41,48\.78,11\.44\];/);
  for (const cls of OSM_ROAD_CLASSES) assert.ok(q.includes(cls), cls);
  assert.match(q, /\.roads >;/);
  assert.match(q, /rel\(bw\.roads\)\["type"="restriction"\]/);
  assert.match(q, /out geom/);
  assert.equal(overpassQuery(bbox), q, 'deterministic');
  assert.match(checkBbox({ south: 48, west: 11, north: 48.5, east: 11.1 }), /at most/);
  assert.match(checkBbox({ south: 48.8, west: 11, north: 48.7, east: 11.1 }), /north > south/);
  assert.match(checkBbox({ south: 'a', west: 11, north: 48.7, east: 11.1 }), /finite/);
});

test('import options and bad input fail closed', () => {
  const text = fs.readFileSync(path.join(FIXTURE_DIR, 't-junction.osm.json'), 'utf8');
  assert.equal(importOsm(text, { id: 'Bad Id', version: '2026.12' }).code, 'bad_options');
  assert.equal(importOsm(text, { id: 'x', version: '26.1' }).code, 'bad_options');
  assert.equal(importOsm(text, { id: 'x', version: '2026.12', source: 'web' }).code, 'bad_options');
  assert.equal(importOsm(text, { id: 'x', version: '2026.12', bbox: { south: 1, west: 1, north: 0, east: 2 } }).code, 'bad_options');
  assert.equal(importOsm('{', { id: 'x', version: '2026.12' }).code, 'bad_osm');
  assert.equal(importOsm({ elements: [{ type: 'node', id: 1 }] }, { id: 'x', version: '2026.12' }).code, 'bad_osm');
  assert.equal(importOsm({ elements: [{ type: 'way', id: 1, nodes: [0] }] }, { id: 'x', version: '2026.12' }).code, 'bad_osm');
  assert.equal(importOsm({ elements: [] }, { id: 'x', version: '2026.12' }).code, 'empty');
  // Defaults: the data's extent as box, its centre as origin; the manifest fields are filled.
  const r = importOsm(text, { id: 'x', version: '2026.12' });
  assert.ok(r.ok);
  assert.equal(r.world.source.kind, 'overpass');
  assert.equal(r.world.source.osmBase, '2026-01-01T00:00:00Z');
  const b = r.world.source.bbox;
  assert.ok(b.south < b.north && b.west < b.east);
  assert.ok(Math.abs(r.world.projection.origin.lat - (b.south + b.north) / 2) < 1e-6);
});

test('duplicate elements merge field by field', () => {
  const r = readOverpass({
    elements: [
      { type: 'node', id: 1, lat: 48, lon: 11 },
      { type: 'node', id: 1, tags: { highway: 'stop' } },
      { type: 'way', id: 5, nodes: [1, 1], tags: { highway: 'service' } },
      { type: 'way', id: 5, geometry: [{ lat: 48, lon: 11 }], tags: { name: 'x' } },
    ],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.osm.nodes.get(1), { id: 1, lat: 48, lon: 11, tags: { highway: 'stop' } });
  assert.deepEqual(r.osm.ways.get(5).nodes, [1, 1]);
  assert.deepEqual(r.osm.ways.get(5).tags, { highway: 'service', name: 'x' });
  assert.ok(r.osm.ways.get(5).geometry);
});
