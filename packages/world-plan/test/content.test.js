// Content files of map chains (worlds-plan.md WP17): the shared slot rules
// (chain/slots.js) still write the rural map's slots.json byte for byte, and a
// map chain's road-graph.json and slots.json (chain/content.js) are the
// corridor replayed and slots clear of junctions, buildings and streets, with
// zone types from the land use, rebuilt byte for byte from the committed chain.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { exportSlots, slotsText, SLOT_DEFAULTS, slotReachableRange } from '../src/chain/slots.js';
import {
  buildMapContent, checkMapContent, mapRoadGraph, roadGraphText, slotZoneType,
  MAP_CONTENT_FILES, MAP_SLOT_OPTIONS, SLOT_ZONE_TYPES, SLOT_ZONE_OF_KIND, MAP_CONTENT_VERSION,
} from '../src/chain/content.js';
import { pkSha256Hex } from '../src/pack/hash.js';
import { runCorridor } from '../src/recurrence.js';
import { compileStamps, stampAt } from '../src/stamps.js';
import { polyContains, polyAreaUp2 } from '../src/geom/polygon.js';
import { loadWorldDir } from '../cli/io.js';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.join(PKG, '..', '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);

const MAPS = {
  'ingolstadt-01': { dir: 'maps/ingolstadt-01/2026.12/', world: 'worlds/ingolstadt-01/2026.12' },
  'fixture-town-01': { dir: 'maps/fixture-town-01/2026.12/', world: 'worlds/fixture-town/2026.12' },
};
const packs = new Map();
function chainOf(id) {
  const m = MAPS[id];
  if (!packs.has(m.world)) packs.set(m.world, loadWorldDir(path.join(REPO, m.world)));
  const pack = packs.get(m.world);
  assert.ok(pack.ok, pack.message);
  const corridorText = read(m.dir + 'corridor.json');
  return { pack, corridorText, corridor: JSON.parse(corridorText), files: Object.fromEntries(MAP_CONTENT_FILES.map((n) => [n, read(m.dir + n)])) };
}

// --- the shared slot rules ---------------------------------------------------------

test('the shared slot rules write the rural map\'s slots.json byte for byte', () => {
  const graph = JSON.parse(read('maps/synth-town-01/2026.11/road-graph.json'));
  const out = exportSlots(graph, SLOT_DEFAULTS);
  assert.equal(slotsText(out), read('maps/synth-town-01/2026.11/slots.json'));
  assert.equal(out.slots.length, 284);
  assert.deepEqual(out.excluded, { unreachable: 2, clearance: 296 }, 'no blocked counts without a context');
  assert.ok(out.slots.every((s) => s.zone_type === null), 'the synthetic map has no zones');
  assert.deepEqual(slotReachableRange(graph), { start: 5, last: 1485 });
  // Defaults fill in missing options; a context adds header keys, features, blocks and zones.
  assert.equal(slotsText(exportSlots(graph, {})), slotsText(out));
  const nodeOf = (s) => Number(s.road_node_id.slice(2));
  const pick = nodeOf(out.slots.find((s) => nodeOf(s) > 700));
  const ctx = {
    header: { hand: 'left' },
    features: [graph.nodes[600].arc_m],
    reasons: ['tree'],
    blockedAt: (x, y, n, side) => (n.i === pick && side === 'left' ? 'tree' : null),
    zoneAt: () => 'rural',
    options: { extra: 1 },
    summary: ({ slots }) => ({ zones: { counts: { rural: slots.length } } }),
  };
  const c = exportSlots(graph, SLOT_DEFAULTS, ctx);
  assert.deepEqual(Object.keys(c), ['format', 'map_id', 'map_version', 'coord_system', 'start_node', 'hand', 'reachable', 'options', 'excluded', 'zones', 'slots']);
  assert.ok(!c.slots.some((s) => s.slot_id === 's_' + pick + '_L'), 'blocked on the left');
  assert.ok(c.slots.some((s) => s.slot_id === 's_' + pick + '_R'), 'kept on the right');
  assert.equal(c.excluded.blocked.tree, 1);
  assert.ok(!c.slots.some((s) => Math.abs(graph.nodes[Number(s.slot_id.split('_')[1])].arc_m - graph.nodes[600].arc_m) < 40), 'clear of the added feature');
  assert.ok(c.slots.every((s) => s.zone_type === 'rural'));
  assert.equal(c.options.extra, 1);
  assert.equal(c.zones.counts.rural, c.slots.length);
});

// --- zone types ----------------------------------------------------------------------

test('slot zone types: road class, then land use, then buildings', () => {
  assert.deepEqual(SLOT_ZONE_TYPES, ['residential', 'commercial', 'highway', 'rural']);
  assert.equal(slotZoneType('motorway', 'residential', 10), 'highway');
  assert.equal(slotZoneType('trunk_link', null, 0), 'highway');
  assert.equal(slotZoneType('primary', 'residential', 0), 'residential');
  assert.equal(slotZoneType('primary', 'commercial', 0), 'commercial');
  assert.equal(slotZoneType('secondary', 'industrial', 0), 'commercial');
  for (const k of ['rural', 'forest', 'green', 'water']) assert.equal(slotZoneType('tertiary', k, 20), 'rural', k);
  assert.equal(slotZoneType('residential', 'other', 3), 'residential', 'unzoned with buildings round it');
  assert.equal(slotZoneType('residential', null, 2), 'rural');
  for (const t of Object.values(SLOT_ZONE_OF_KIND)) assert.ok(SLOT_ZONE_TYPES.includes(t));
});

// --- the road graph ------------------------------------------------------------------

test('a map road graph is the corridor replayed, in the sim\'s export format', () => {
  const { corridor: C, corridorText } = chainOf('ingolstadt-01');
  const res = mapRoadGraph(C, pkSha256Hex(corridorText));
  assert.ok(res.ok, res.message);
  const g = res.graph;
  assert.deepEqual(Object.keys(g), [
    'format', 'coord_system', 'topology', 'directed', 'node_id_scheme', 'map_id', 'map_version', 'scene', 'start_node', 'exported_by',
    'world', 'corridor_sha256', 'hand', 'route_end_node', 'georef', 'nodes', 'edges',
  ]);
  assert.equal(g.format, 'promptdrive-road-graph/1');
  assert.deepEqual(g.scene, { sceneName: 'Hills', world: 'map:ingolstadt-01@2026.12' });
  assert.equal(g.exported_by, '@hcis/world-plan mapRoadGraph v' + MAP_CONTENT_VERSION + ' (corridor replay)');
  assert.deepEqual(g.world, C.world);
  assert.equal(g.corridor_sha256, '99072e1afd3fbd192082263432b1af6c2e57a13a1dbf035b263299750101b5d2');
  assert.deepEqual(g.georef.origin, C.origin);
  assert.equal(g.nodes.length, C.routeEndNode + 1);
  assert.equal(g.edges.length, C.routeEndNode);
  const table = [];
  for (const [n, q] of C.steer.runs) for (let i = 0; i < n; i++) table.push(q / C.steer.quant);
  const ref = runCorridor(C.pose0, (k) => (k < table.length ? table[k] : 0), C.routeEndNode);
  const stamps = compileStamps(C.lanes, 3);
  let arc = 0;
  for (let i = 0; i <= C.routeEndNode; i++) {
    const n = g.nodes[i];
    const p = ref[i];
    if (i > 0) arc += Math.hypot(p.x - ref[i - 1].x, p.z - ref[i - 1].z);
    assert.equal(n.id, 'n_' + i);
    close(n.x, p.x, 0.005, 'x ' + i);
    close(n.y, p.z, 0.005, 'y ' + i);
    close(n.heading, p.a, 5e-5, 'heading ' + i);
    close(n.normal[0], -Math.sin(p.a), 5e-5, 'normal x ' + i);
    close(n.normal[1], Math.cos(p.a), 5e-5, 'normal z ' + i);
    close(n.half_width, stampAt(stamps, i).w, 0.005, 'half_width ' + i);
    close(n.arc_m, arc, 0.005, 'arc ' + i);
    if (i > 0) close(g.edges[i - 1].length_m, Math.hypot(p.x - ref[i - 1].x, p.z - ref[i - 1].z), 0.005, 'edge ' + i);
  }
  assert.equal(roadGraphText(g), read(MAPS['ingolstadt-01'].dir + 'road-graph.json'));
  // A broken corridor is refused.
  assert.equal(mapRoadGraph(Object.assign({}, C, { steer: null }), 'x').code, 'bad_corridor');
  assert.equal(mapRoadGraph(Object.assign({}, C, { routeEndNode: 2 }), 'x').code, 'bad_corridor');
  assert.equal(buildMapContent({ world: chainOf('ingolstadt-01').pack.world, corridorText: '{' }).code, 'bad_corridor');
});

// --- the slots -----------------------------------------------------------------------

/** Distance from (x, z) to the polyline pts (flat, metres). */
function lineDist(pts, x, z, closed) {
  let best = Infinity;
  const n = pts.length >> 1;
  for (let i = 0; i < n - (closed ? 0 : 1); i++) {
    const j = (i + 1) % n;
    const ax = pts[2 * i];
    const az = pts[2 * i + 1];
    const dx = pts[2 * j] - ax;
    const dz = pts[2 * j + 1] - az;
    const l2 = dx * dx + dz * dz;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + u * dx - x, az + u * dz - z));
  }
  return best;
}

test('map slots stand beside the road, clear of junctions, buildings and streets, with zone types', () => {
  const { pack, corridor: C } = chainOf('ingolstadt-01');
  const built = buildMapContent({ world: pack.world, corridorText: read(MAPS['ingolstadt-01'].dir + 'corridor.json') });
  assert.ok(built.ok, built.message);
  const S = built.slots;
  const g = built.graph;
  const R = MAP_SLOT_OPTIONS.signReachM;
  // Pinned counts: bump MAP_CONTENT_VERSION and update them when the rules change.
  assert.equal(S.slots.length, 51);
  assert.deepEqual(S.excluded, { unreachable: 2, clearance: 34, blocked: { building: 10, street: 15, road: 0 } });
  assert.deepEqual(S.zones.counts, { residential: 18, commercial: 1, highway: 0, rural: 32 });
  assert.equal(S.hand, 'right');
  assert.deepEqual(S.world, C.world);
  assert.deepEqual(S.reachable, { from: 'n_5', to: 'n_311', rule: 'forward along the chain from start_node' });
  assert.deepEqual(S.options, { spacing_nodes: 5, offset_m: 9, clearance_m: 15, max_turn_rad: 0.6, skip_start_m: 300, sign_reach_m: 2.5 });

  const W = pack.world;
  const route = new Set(C.edges.list.map((e) => e[0]));
  const toM = (a) => a.map((v) => v / 10);
  const buildings = W.areas.buildings.map((b) => ({ outer: toM(b.outer), holes: (b.holes || []).map(toM) }));
  const streets = W.network.edges.filter((e) => !route.has(e.id)).map((e) => {
    const lanes = Math.max(1, e.lanesF + e.lanesB);
    let hw = (lanes * (e.laneW > 0 ? e.laneW / 10 : 3)) / 2;
    if (e.cls === 'service') hw = Math.min(hw, 2.5);
    return { pts: toM(e.geom), hw: Math.max(1.5, Math.min(9, hw)) };
  });
  const zones = W.areas.zones.map((z) => ({ kind: z.kind, outer: toM(z.outer), holes: z.holes.map(toM), area: Math.abs(polyAreaUp2(z.outer)) }));
  const junctionArcs = C.junctions.map(([k]) => g.nodes[k].arc_m);
  const startArc = g.nodes[C.spawnNode].arc_m;
  const roadPts = g.nodes.flatMap((n) => [n.x, n.y]);
  for (const s of S.slots) {
    const n = g.nodes.find((x) => x.id === s.road_node_id);
    assert.ok(n, s.slot_id + ': its node exists');
    assert.equal(s.slot_id, 's_' + n.i + '_' + (s.side === 'left' ? 'L' : 'R'));
    const sgn = s.side === 'left' ? -1 : 1;
    const d = n.half_width + 9;
    close(s.x, n.x + sgn * n.normal[0] * d, 0.006, s.slot_id + ' x');
    close(s.y, n.y + sgn * n.normal[1] * d, 0.006, s.slot_id + ' y');
    assert.equal(s.heading, n.heading);
    assert.ok(s.arc_m >= 300 && Math.abs(s.arc_m - (n.arc_m - startArc)) < 0.006, s.slot_id + ' arc');
    assert.ok(junctionArcs.every((a) => Math.abs(a - n.arc_m) >= 15), s.slot_id + ': 15 m from every junction');
    // Its sign stands on free ground: no building, street or road within reach.
    for (const b of buildings) {
      assert.ok(!(polyContains(b.outer, s.x, s.y) && !b.holes.some((h) => polyContains(h, s.x, s.y))), s.slot_id + ' in a building');
      assert.ok(lineDist(b.outer, s.x, s.y, true) >= R, s.slot_id + ' too near a building');
    }
    for (const st of streets) assert.ok(lineDist(st.pts, s.x, s.y, false) >= st.hw + R, s.slot_id + ' on a street');
    assert.ok(lineDist(roadPts, s.x, s.y, false) >= 9 + n.half_width - 1, s.slot_id + ' near the road');
    // Zone type: the smallest zone under it, else buildings round it (no motorway on this route).
    const under = zones.filter((z) => polyContains(z.outer, s.x, s.y) && !z.holes.some((h) => polyContains(h, s.x, s.y))).sort((a, b) => a.area - b.area)[0];
    const kind = under ? under.kind : null;
    if (kind && SLOT_ZONE_OF_KIND[kind]) assert.equal(s.zone_type, SLOT_ZONE_OF_KIND[kind], s.slot_id + ' zone ' + kind);
    else assert.ok(s.zone_type === 'residential' || s.zone_type === 'rural', s.slot_id + ' unzoned');
  }
});

test('map content rebuilds byte for byte and catches tampering', () => {
  for (const id of Object.keys(MAPS)) {
    const { pack, corridorText, files } = chainOf(id);
    const built = buildMapContent({ world: pack.world, corridorText });
    assert.ok(built.ok, built.message);
    for (const n of MAP_CONTENT_FILES) assert.equal(built.files[n], files[n], id + ' ' + n + ' as committed');
    assert.deepEqual(checkMapContent({ world: pack.world, files: Object.assign({ 'corridor.json': corridorText }, files) }), { ok: true });
  }
  const fx = chainOf('fixture-town-01');
  const fxSlots = JSON.parse(fx.files['slots.json']);
  assert.equal(fxSlots.slots.length, 62);
  assert.deepEqual(fxSlots.zones.counts, { residential: 9, commercial: 38, highway: 0, rural: 15 });

  const { pack, corridorText, files } = chainOf('ingolstadt-01');
  const base = Object.assign({ 'corridor.json': corridorText }, files);
  const moved = files['slots.json'].replace(/"x":(-?[\d.]+)/, (m, v) => '"x":' + (Number(v) + 1));
  let r = checkMapContent({ world: pack.world, files: Object.assign({}, base, { 'slots.json': moved }) });
  assert.equal(r.code, 'mismatch');
  assert.deepEqual(r.files, ['slots.json']);
  r = checkMapContent({ world: pack.world, files: { 'corridor.json': corridorText } });
  assert.equal(r.code, 'mismatch');
  assert.match(r.message, /road-graph\.json, slots\.json missing: run world:route/);
  // A changed corridor changes the graph: the committed files no longer match.
  const cor = JSON.parse(corridorText);
  cor.steer.runs[3][1] += 1;
  r = checkMapContent({ world: pack.world, files: Object.assign({}, base, { 'corridor.json': JSON.stringify(cor) }) });
  assert.equal(r.code, 'mismatch');
  assert.ok(r.files.includes('road-graph.json'));
  assert.equal(checkMapContent({ world: pack.world, files: {} }).code, 'rebuild_failed');
});

test('export-slots.js checks both kinds of graph and refuses rule flags on a map graph', () => {
  const cli = path.join(REPO, 'scripts', 'content', 'export-slots.js');
  const run = (args) => spawnSync(process.execPath, [cli].concat(args), { encoding: 'utf8', cwd: REPO });
  let r = run(['maps/synth-town-01/2026.11/road-graph.json', '--check']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /slots up to date: .*\(284 slots\)/);
  r = run(['maps/ingolstadt-01/2026.12/road-graph.json', '--check']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\(51 slots\)/);
  r = run(['maps/ingolstadt-01/2026.12/road-graph.json', '--offset-m', '5']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /slot rules are fixed/);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slots-'));
  try {
    const out = path.join(tmp, 'slots.json');
    fs.writeFileSync(out, 'stale\n');
    r = run(['maps/ingolstadt-01/2026.12/road-graph.json', '--out', out, '--check']);
    assert.equal(r.status, 1);
    r = run(['maps/ingolstadt-01/2026.12/road-graph.json', '--out', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(out, 'utf8'), read('maps/ingolstadt-01/2026.12/slots.json'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
