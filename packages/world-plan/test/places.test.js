// Places on an open world's network (worlds-plan.md WP25): `<edge id>@<metres>`
// ids (open/places.js), network distances and paths over the route graph's
// legal successors, the autopilot stopping at a place (odFollow), and the
// committed open content map (open/content.js), on the Ingolstadt pack.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { odCreate, odDriver, odPlace, odStep, odCurrentArc, odFollow } from '../src/open/drive.js';
import { owIndex, owStartPose } from '../src/open/tiles.js';
import { OPEN_PLACES_VERSION, opParse, opId, opPlace, opCarAt, opSearch, opDistance, opPath, opLine, opLineDist } from '../src/open/places.js';
import { OPEN_CONTENT_VERSION, buildOpenContent, checkOpenContent, openContentMapId } from '../src/open/content.js';
import { decodeWorldPack } from '../src/pack/pack.js';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RIGHT = -1;
const PACK_DIR = 'worlds/ingolstadt-01/2026.12';
const MAP_DIR = 'maps/ingolstadt-01-open/2026.12';

function loadPack(dir) {
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = fs.readFileSync(path.join(REPO, dir, f), 'utf8');
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, res.message);
  return res;
}

const PACK = loadPack(PACK_DIR);
const WORLD = PACK.world;
const IX = owIndex(WORLD);
const CTX = odCreate(IX, WORLD.network, RIGHT);
const GRAPH = JSON.parse(fs.readFileSync(path.join(REPO, MAP_DIR, 'road-graph.json'), 'utf8'));
const SLOTS = JSON.parse(fs.readFileSync(path.join(REPO, MAP_DIR, 'slots.json'), 'utf8'));

// A core arc's place `along` metres from its edge's first point.
function corePlace(k, frac) {
  let seen = 0;
  for (let a = 0; a < CTX.core.length; a += 2) {
    if (!CTX.core[a]) continue;
    if (seen++ < k) continue;
    const arc = CTX.graph.arcs[a];
    return opPlace(CTX, opId(arc.id, arc.len * frac));
  }
  throw new Error('no core arc ' + k);
}

test('place ids parse and round to a decimetre', () => {
  assert.equal(OPEN_PLACES_VERSION, 1);
  assert.deepEqual(opParse('e123_0@45.5'), { edge: 'e123_0', along: 45.5 });
  assert.deepEqual(opParse('w@x@12'), { edge: 'w@x', along: 12 });
  for (const bad of ['', 'e1', 'e1@', '@3', 'e1@-2', 'e1@1.25', 'e1@abc', 12, null]) assert.equal(opParse(bad), null, String(bad));
  assert.equal(opId('e1_0', 12.345), 'e1_0@12.3');
  assert.equal(opId('e1_0', 12), 'e1_0@12');
});

test('a place resolves to its street point, and fails closed off the network', () => {
  const p = corePlace(10, 0.5);
  assert.equal(p.ok, true, p.message);
  assert.equal(p.core, true);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.heading));
  assert.ok(p.along <= p.length);
  assert.equal(opPlace(CTX, 'nope').code, 'bad_place');
  assert.equal(opPlace(CTX, 'e0_missing@1').code, 'unknown_edge');
  assert.equal(opPlace(CTX, p.edge + '@' + Math.ceil(p.length + 5)).code, 'off_edge');
  // The car standing on the place finds it on the same street.
  const car = opCarAt(CTX, p.x, p.z, p.heading);
  assert.ok(car);
  assert.equal(CTX.graph.arcs[car.arc].id, p.edge);
});

test('network distances follow the legal way, never shorter than the crow flies', () => {
  const a = corePlace(5, 0.3);
  const b = corePlace(400, 0.6);
  const from = opCarAt(CTX, a.x, a.z, a.heading);
  const s = opSearch(CTX, from.arc, from.along);
  const d = opDistance(CTX, s, b);
  assert.ok(d != null, 'a core place is reachable from a core place');
  assert.ok(d >= Math.hypot(b.x - a.x, b.z - a.z) - 1, 'network ' + d + ' m');
  // Every core place is reachable (the core is strongly connected).
  for (let k = 0; k < 600; k += 37) assert.ok(opDistance(CTX, s, corePlace(k, 0.5)) != null, 'core place ' + k);
  // A place ahead on the car's own arc is just the metres between.
  const arc = CTX.graph.arcs[from.arc];
  const aheadAlong = arc.dir > 0 ? Math.min(arc.len, a.along + 5) : Math.max(0, a.along - 5);
  const ahead = opPlace(CTX, opId(arc.id, aheadAlong));
  const dd = opDistance(CTX, s, ahead);
  assert.ok(Math.abs(dd - Math.abs(aheadAlong - a.along)) < 0.2, 'ahead ' + dd);
});

test('a path is a legal chain of arcs, and its line ends at the place', () => {
  const a = corePlace(5, 0.3);
  const b = corePlace(400, 0.6);
  const from = opCarAt(CTX, a.x, a.z, a.heading);
  const s = opSearch(CTX, from.arc, from.along);
  const p = opPath(CTX, s, b);
  assert.ok(p && p.arcs.length > 1);
  assert.equal(p.arcs[0], from.arc);
  for (let k = 1; k < p.arcs.length; k++) assert.ok(CTX.succ[p.arcs[k - 1]].includes(p.arcs[k]), 'arc ' + k);
  const line = opLine(CTX, p.arcs, from.along, p.at);
  const n = line.length;
  assert.ok(n >= 4);
  assert.ok(Math.hypot(line[n - 2] - b.x, line[n - 1] - b.z) < 0.5, 'line ends at the place');
  assert.ok(Math.hypot(line[0] - a.x, line[1] - a.z) < 0.5, 'line starts at the car');
  assert.ok(opLineDist(line, b.x, b.z) < 0.5);
  let len = 0;
  for (let k = 0; k + 3 < n; k += 2) len += Math.hypot(line[k + 2] - line[k], line[k + 3] - line[k + 1]);
  assert.ok(Math.abs(len - p.length) < 2, 'line ' + len.toFixed(1) + ' m, path ' + p.length.toFixed(1) + ' m');
});

test('the autopilot follows a path and stops at the place', () => {
  const pose = owStartPose(IX, RIGHT);
  const drv = odDriver(CTX, 'place');
  assert.ok(odPlace(drv, pose.x, pose.z, pose.h));
  const cur = odCurrentArc(drv);
  const car = opCarAt(CTX, pose.x, pose.z, pose.h, cur);
  const s = opSearch(CTX, car.arc, car.along);
  const target = corePlace(300, 0.5);
  const p = opPath(CTX, s, target);
  assert.ok(p, 'a way to the place');
  assert.equal(odFollow(drv, p.arcs.slice(1), p.at, p.length).ok, false, 'a route starts on the car\'s arc');
  assert.equal(odFollow(drv, p.arcs, p.at, p.length).ok, true);
  // A kinematic bicycle on odStep's target, as drive.test.js drives it.
  let { x, z, h } = pose;
  let v = 0;
  let steer = 0;
  let done = false;
  const L = 2.7;
  const dt = 1 / 60;
  for (let f = 0; f < 60 * 900 && !done; f++) {
    const t = odStep(drv, x, z, h, v);
    assert.ok(t, 'lost at frame ' + f);
    if (t.done && v < 0.3) done = true;
    const dist = Math.max(0.5, Math.hypot(t.x - x, t.z - z));
    let ang = h - Math.atan2(t.x - x, t.z - z);
    while (ang > Math.PI) ang -= 2 * Math.PI;
    while (ang < -Math.PI) ang += 2 * Math.PI;
    let sv = Math.atan(L / (dist / 2 / Math.sin(Math.abs(ang))));
    if (!isFinite(sv)) sv = 0;
    if (ang > 0) sv = -sv;
    steer = steer * 0.5 + Math.max(-0.6, Math.min(0.6, sv)) * 0.5;
    v = v < t.speed ? Math.min(t.speed, v + 2.5 * dt) : Math.max(t.speed, v - 6 * dt);
    h += (v / L) * Math.tan(steer) * dt;
    x += Math.sin(h) * v * dt;
    z += Math.cos(h) * v * dt;
  }
  assert.ok(done, 'the drive ends');
  const miss = Math.hypot(x - target.x, z - target.z);
  assert.ok(miss < 25, 'stopped ' + miss.toFixed(1) + ' m from the place');
});

test('the committed open content map rebuilds byte for byte from the pack', () => {
  assert.equal(OPEN_CONTENT_VERSION, 1);
  assert.equal(openContentMapId('ingolstadt-01'), 'ingolstadt-01-open');
  const files = {};
  for (const f of ['road-graph.json', 'slots.json']) files[f] = fs.readFileSync(path.join(REPO, MAP_DIR, f), 'utf8');
  const input = { files, world: WORLD, packId: 'ingolstadt-01', version: '2026.12', sha256: GRAPH.world.sha256, hand: 'right' };
  const r = checkOpenContent(input);
  assert.equal(r.ok, true, r.message);
  // A slot on an edge the graph lacks, or a different pack, does not rebuild equal.
  assert.equal(checkOpenContent(Object.assign({}, input, { sha256: '0'.repeat(64) })).ok, false);
  assert.equal(buildOpenContent({}).ok, false);
});

test('every slot names a core place beside it, and the graph lists every routable edge', () => {
  assert.equal(GRAPH.topology, 'network');
  assert.equal(GRAPH.world.sha256, SLOTS.world.sha256);
  const edges = new Map(GRAPH.edges.map((e) => [e.id, e]));
  assert.ok(SLOTS.slots.length > 500, 'slots ' + SLOTS.slots.length);
  for (const sl of SLOTS.slots) {
    const p = opPlace(CTX, sl.road_node_id);
    assert.equal(p.ok, true, sl.slot_id + ': ' + p.message);
    assert.equal(p.core, true, sl.slot_id);
    assert.ok(edges.get(p.edge) && edges.get(p.edge).core, sl.slot_id);
    const off = Math.hypot(sl.x - p.x, sl.y - p.z);
    assert.ok(off > 2 && off < 20, sl.slot_id + ' stands ' + off.toFixed(1) + ' m from its place');
  }
  for (let a = 0; a < CTX.graph.arcs.length; a++) {
    const arc = CTX.graph.arcs[a];
    if (arc) assert.ok(edges.has(arc.id), 'edge ' + arc.id + ' missing');
  }
});
