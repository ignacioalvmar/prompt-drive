// Content files of a map chain (worlds-plan.md WP17): road-graph.json and
// slots.json beside route.json and corridor.json in maps/<mapId>/<version>/.
// Pure: works on the corridor's text and a world object; the CLIs do the I/O.
//
// The content layer pins a map by its road graph (src/content/maps.js). On the
// rural road the graph is captured from the sim; a map world's road is the
// corridor's steer table run through the recurrence from its start pose
// (WP15 matched 2,001 live nodes exactly), so its graph is computed here,
// offline and exact, in the format the sim exports (RoadGraph.exportGraph):
//
//   nodes   n_0 .. n_<routeEndNode>: position (map_local x = east, y = south),
//           heading, half_width (the corridor's lane stamps), normal (the
//           driver's right), arc_m; chain edges with their lengths
//   header  map_id, map_version, scene (how to load it: Hills and the map
//           world), start_node (the spawn node), and, added for map worlds and
//           all top-level: world (the pack pin), corridor_sha256, hand,
//           route_end_node and georef (origin of the local frame)
//
// The run-out past routeEndNode is left out: it runs straight off the map, and
// the content layer appends live nodes past the graph as the car drives on.
//
// Slots follow the exporter's rules (chain/slots.js) with a map context:
// junction clearance from the corridor's real junctions (clearanceM, along the
// road), no slot where its sign (signReachM round the slot) would stand in a
// building, on another street (its carriageway) or on the road itself, and a
// zone type per slot (slotZoneType). Sides stay geometric: `left` is -normal
// in either traffic hand; the header names the hand.
//
// Bump MAP_CONTENT_VERSION whenever these files change for the same chain.

import { pkSha256Hex } from '../pack/hash.js';
import { runCorridor } from '../recurrence.js';
import { checkLaneSegments, compileStamps, stampAt } from '../stamps.js';
import { TERRAIN_PROFILES } from '../terrain.js';
import { polyContains } from '../geom/polygon.js';
import { routeZones, routeZoneAt, routeBuildingCounter, ROUTE_MOTORWAY_CLASSES, DECO_BUILDING_COUNT } from '../corridor/route-corridor.js';
import { exportSlots, slotsText } from './slots.js';

/** Version of the content export rules; recorded in both files. */
export const MAP_CONTENT_VERSION = 1;

export const ROAD_GRAPH_FORMAT = 'promptdrive-road-graph/1';

/** Content files of a map chain, in the order they are written. */
export const MAP_CONTENT_FILES = Object.freeze(['road-graph.json', 'slots.json']);

/**
 * Slot rules on a map world. Spacing, offset, bend rule and the free start are
 * the synthetic maps' (SLOT_DEFAULTS); junctions are real and frequent in a
 * town, so the clearance along the road is 15 m instead of 40 m, and a slot
 * also needs `signReachM` of free ground round it (a POI sign is a 4.2 m board
 * turned 0.44 rad from the road: it reaches 1.9 m across and 0.9 m along).
 */
export const MAP_SLOT_OPTIONS = Object.freeze({ spacingNodes: 5, offsetM: 9, clearanceM: 15, maxTurnRad: 0.6, skipStartM: 300, signReachM: 2.5 });

/** Zone types of the content contract (WorlDrive places POIs per zone type). */
export const SLOT_ZONE_TYPES = Object.freeze(['residential', 'commercial', 'highway', 'rural']);

/** World-pack zone kind (osm/areas.js) -> slot zone type; `other` has none. */
export const SLOT_ZONE_OF_KIND = Object.freeze({
  residential: 'residential',
  commercial: 'commercial',
  industrial: 'commercial',
  rural: 'rural',
  forest: 'rural',
  green: 'rural',
  water: 'rural',
});

const SLOT_ZONE_RULE =
  'route class motorway / trunk (and their links) -> highway; else the smallest land-use zone at the slot: ' +
  'residential -> residential, commercial or industrial -> commercial, farmland, forest, park or water -> rural; ' +
  'else residential with ' + DECO_BUILDING_COUNT + ' or more buildings within 50 m, else rural';

const SLOT_BLOCK_REASONS = Object.freeze(['building', 'street', 'road']);

const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function fail(code, message) {
  return { ok: false, code, message };
}

/**
 * Zone type of a slot: the road class at its node, then the land use under
 * it (`zoneKind`, a pack zone kind or null), then the buildings round it.
 */
export function slotZoneType(cls, zoneKind, buildingsNear) {
  if (ROUTE_MOTORWAY_CLASSES.indexOf(cls) >= 0) return 'highway';
  if (zoneKind && hasOwn(SLOT_ZONE_OF_KIND, zoneKind)) return SLOT_ZONE_OF_KIND[zoneKind];
  return buildingsNear >= DECO_BUILDING_COUNT ? 'residential' : 'rural';
}

// The parts of corridor.json the content files need, checked.
function readCorridor(c) {
  if (!c || c.format !== 'prompt-drive/corridor' || !c.map || !c.world || !c.origin || !c.pose0) return fail('bad_corridor', 'not a prompt-drive/corridor file');
  const steer = c.steer;
  if (!steer || !Array.isArray(steer.runs) || !(steer.quant > 0)) return fail('bad_corridor', 'steer must be { quant, runs }');
  const table = [];
  for (const run of steer.runs) {
    if (!Array.isArray(run) || run.length !== 2 || !Number.isInteger(run[0]) || run[0] < 1 || !Number.isInteger(run[1])) return fail('bad_corridor', 'steer runs must be [count, quantised steer]');
    for (let n = 0; n < run[0]; n++) table.push(run[1] / steer.quant);
  }
  const lanes = checkLaneSegments(c.lanes);
  if (!lanes.ok) return fail('bad_corridor', 'lanes: ' + lanes.message);
  for (const key of ['spawnNode', 'routeEndNode']) {
    if (!Number.isInteger(c[key]) || c[key] < 0) return fail('bad_corridor', key + ' must be a node index');
  }
  if (c.routeEndNode <= c.spawnNode) return fail('bad_corridor', 'the route ends before the spawn node');
  const ed = c.edges;
  if (!ed || !Array.isArray(ed.list) || !Array.isArray(ed.runs)) return fail('bad_corridor', 'edges must be { list, runs }');
  const edgeCls = [];
  for (const [count, idx] of ed.runs) {
    const e = ed.list[idx];
    if (!e) return fail('bad_corridor', 'edge run names no edge');
    for (let n = 0; n < count; n++) edgeCls.push(e[4]);
  }
  if (!Array.isArray(c.junctions)) return fail('bad_corridor', 'junctions must be a list');
  return { ok: true, table, lanes: lanes.value, edgeCls, routeEdges: new Set(ed.list.map((e) => e[0])) };
}

/**
 * Road graph of a map chain from its corridor (parsed) and the corridor's
 * SHA-256 (of its LF text). Returns `{ ok: true, graph }` or `{ ok: false,
 * code: 'bad_corridor', message }`.
 */
export function mapRoadGraph(corridor, corridorSha256) {
  const c = corridor;
  const rc = readCorridor(c);
  if (!rc.ok) return rc;
  // The width a lane segment without one takes: the flat terrain's, as the loader.
  const stamps = compileStamps(rc.lanes, TERRAIN_PROFILES.flat.roadWidth);
  const last = c.routeEndNode;
  const poses = runCorridor(c.pose0, (k) => (k < rc.table.length ? rc.table[k] : 0), last);
  const nodes = [];
  const edges = [];
  let arc = 0;
  for (let i = 0; i <= last; i++) {
    const p = poses[i];
    if (i > 0) {
      const q = poses[i - 1];
      const len = Math.hypot(p.x - q.x, p.z - q.z);
      arc += len;
      edges.push({ from: 'n_' + (i - 1), to: 'n_' + i, length_m: r2(len) });
    }
    const s = stampAt(stamps, i);
    nodes.push({
      id: 'n_' + i,
      i,
      x: r2(p.x),
      y: r2(p.z),
      heading: r4(p.a),
      half_width: r2(s ? s.w : TERRAIN_PROFILES.flat.roadWidth),
      normal: [r4(-Math.sin(p.a)), r4(Math.cos(p.a))],
      arc_m: r2(arc),
    });
  }
  const graph = {
    format: ROAD_GRAPH_FORMAT,
    coord_system: 'map_local',
    topology: 'chain',
    directed: false,
    node_id_scheme: 'n_<midline index>',
    map_id: c.map.id,
    map_version: c.map.version,
    scene: { sceneName: 'Hills', world: 'map:' + c.map.id + '@' + c.map.version },
    start_node: 'n_' + c.spawnNode,
    exported_by: '@hcis/world-plan mapRoadGraph v' + MAP_CONTENT_VERSION + ' (corridor replay)',
    world: { id: c.world.id, version: c.world.version, sha256: c.world.sha256 },
    corridor_sha256: corridorSha256,
    hand: c.hand,
    route_end_node: 'n_' + last,
    georef: { datum: 'WGS84', origin: { lat: c.origin.lat, lon: c.origin.lon }, frame: 'ENU at origin (ECEF)', x: 'east', y: 'south', units: 'm' },
    nodes,
    edges,
  };
  return { ok: true, graph };
}

/** road-graph.json text, laid out as the committed rural graphs: one node or edge per line. */
export function roadGraphText(graph) {
  const head = Object.assign({}, graph);
  delete head.nodes;
  delete head.edges;
  const lines = ['{'];
  for (const [k, v] of Object.entries(head)) lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(v) + ',');
  lines.push('  "nodes": [');
  graph.nodes.forEach((n, i) => lines.push('    ' + JSON.stringify(n) + (i < graph.nodes.length - 1 ? ',' : '')));
  lines.push('  ],', '  "edges": [');
  graph.edges.forEach((e, i) => lines.push('    ' + JSON.stringify(e) + (i < graph.edges.length - 1 ? ',' : '')));
  lines.push('  ]', '}');
  return lines.join('\n') + '\n';
}

// Distance from (x, z) to the segment a-b.
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  return Math.hypot(ax + u * dx - x, az + u * dz - z);
}

// Polylines (flat [x0, z0, x1, z1, ...] in metres) with bounding boxes grown by `pad`.
function boxed(pts, pad) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let k = 0; k + 1 < pts.length; k += 2) {
    if (pts[k] < x0) x0 = pts[k];
    if (pts[k] > x1) x1 = pts[k];
    if (pts[k + 1] < z0) z0 = pts[k + 1];
    if (pts[k + 1] > z1) z1 = pts[k + 1];
  }
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
}

const inBox = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];

/** Half-width of a side street as the map scenery draws it (mapkit/plan.js). */
function streetHalfWidth(e) {
  const lanes = Math.max(1, (e.lanesF || 0) + (e.lanesB || 0));
  const laneW = Number.isInteger(e.laneW) && e.laneW > 0 ? e.laneW / 10 : 3;
  let hw = (lanes * laneW) / 2;
  if (e.cls === 'service') hw = Math.min(hw, 2.5);
  return Math.max(1.5, Math.min(9, hw));
}

/**
 * The slot context of a map chain (chain/slots.js `ctx`): `world` as
 * decodeWorldPack returns it, the corridor (parsed) and its road graph.
 * Returns `{ ok: true, ctx, options }` or a failure.
 */
export function mapSlotContext(world, corridor, graph) {
  const rc = readCorridor(corridor);
  if (!rc.ok) return rc;
  if (!world || !world.areas || !world.network) return fail('bad_request', 'a world (network, areas) is required');
  const R = MAP_SLOT_OPTIONS.signReachM;
  const zones = routeZones(world.areas);
  const buildingsNear = routeBuildingCounter(world.areas);
  const toM = (flat) => flat.map((v) => v / 10);
  const buildings = world.areas.buildings.map((b) => {
    const outer = toM(b.outer);
    return { outer, holes: (b.holes || []).map(toM), box: boxed(outer, R) };
  });
  const streets = [];
  for (const e of world.network.edges) {
    if (rc.routeEdges.has(e.id) || !Array.isArray(e.geom) || e.geom.length < 4) continue;
    const pts = toM(e.geom);
    const hw = streetHalfWidth(e);
    streets.push({ pts, hw, box: boxed(pts, hw + R) });
  }
  const road = graph.nodes;
  const byI = new Map(road.map((n) => [n.i, n]));

  const blockedAt = (x, z) => {
    for (const b of buildings) {
      if (!inBox(b.box, x, z)) continue;
      if (polyContains(b.outer, x, z) && !b.holes.some((h) => polyContains(h, x, z))) return 'building';
      const r = b.outer;
      const n = r.length >> 1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (segDist(x, z, r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]) < R) return 'building';
      }
    }
    for (const s of streets) {
      if (!inBox(s.box, x, z)) continue;
      for (let k = 0; k + 3 < s.pts.length; k += 2) {
        if (segDist(x, z, s.pts[k], s.pts[k + 1], s.pts[k + 2], s.pts[k + 3]) < s.hw + R) return 'street';
      }
    }
    // The road itself, any pass of it (the slot's own node is half_width + offsetM away).
    for (let k = 0; k + 1 < road.length; k++) {
      const a = road[k];
      const b = road[k + 1];
      const w = Math.max(a.half_width, b.half_width);
      if (Math.abs(a.x - x) > 40 + w || Math.abs(a.y - z) > 40 + w) continue;
      if (segDist(x, z, a.x, a.y, b.x, b.y) < w + R) return 'road';
    }
    return null;
  };

  const zoneAt = (x, z, node) => {
    const zn = routeZoneAt(zones, x, z);
    return slotZoneType(rc.edgeCls[node.i] || null, zn ? zn.kind : null, buildingsNear(x, z));
  };

  // The junctions the road crosses, as features along it.
  const features = [];
  const seen = new Set();
  for (const [k] of corridor.junctions) {
    if (seen.has(k) || !byI.has(k)) continue;
    seen.add(k);
    features.push(byI.get(k).arc_m);
  }

  const ctx = {
    header: {
      exported_by: '@hcis/world-plan mapSlots v' + MAP_CONTENT_VERSION,
      hand: corridor.hand,
      world: { id: corridor.world.id, version: corridor.world.version, sha256: corridor.world.sha256 },
    },
    features,
    reasons: SLOT_BLOCK_REASONS.slice(),
    blockedAt,
    zoneAt,
    options: { sign_reach_m: R },
    summary: ({ slots }) => {
      const counts = {};
      for (const t of SLOT_ZONE_TYPES) counts[t] = 0;
      for (const s of slots) if (s.zone_type) counts[s.zone_type] = (counts[s.zone_type] || 0) + 1;
      return { zones: { rule: SLOT_ZONE_RULE, counts } };
    },
  };
  const o = MAP_SLOT_OPTIONS;
  const options = { spacingNodes: o.spacingNodes, offsetM: o.offsetM, clearanceM: o.clearanceM, maxTurnRad: o.maxTurnRad, skipStartM: o.skipStartM };
  return { ok: true, ctx, options };
}

/**
 * Content files of a map chain. `input` = `{ world, corridorText }` (`world`
 * as decodeWorldPack or importOsm return it). Returns `{ ok: true, files:
 * { 'road-graph.json', 'slots.json' }, graph, slots }` or a failure
 * (`bad_corridor`, `bad_request`).
 */
export function buildMapContent(input) {
  const inp = input || {};
  if (typeof inp.corridorText !== 'string') return fail('bad_request', 'corridorText (corridor.json as text) is required');
  let corridor;
  try {
    corridor = JSON.parse(inp.corridorText);
  } catch (e) {
    return fail('bad_corridor', 'corridor.json: ' + e.message);
  }
  const g = mapRoadGraph(corridor, pkSha256Hex(inp.corridorText.replace(/\r\n/g, '\n')));
  if (!g.ok) return g;
  const m = mapSlotContext(inp.world, corridor, g.graph);
  if (!m.ok) return m;
  const slots = exportSlots(g.graph, m.options, m.ctx);
  return {
    ok: true,
    files: { 'road-graph.json': roadGraphText(g.graph), 'slots.json': slotsText(slots) },
    graph: g.graph,
    slots,
  };
}

/**
 * Rebuild a chain's content files and compare. `input` = `{ files, world }`
 * with `files` holding at least corridor.json (and the content files to
 * check). Returns `{ ok: true }` when road-graph.json and slots.json come out
 * byte for byte the same, else `{ ok: false, code, message, files? }` with
 * code `rebuild_failed` or `mismatch` (a missing file is a mismatch).
 */
export function checkMapContent(input) {
  const f = (input && input.files) || {};
  const built = buildMapContent({ world: input && input.world, corridorText: f['corridor.json'] });
  if (!built.ok) return { ok: false, code: 'rebuild_failed', message: built.code + ': ' + built.message };
  const missing = MAP_CONTENT_FILES.filter((name) => typeof f[name] !== 'string');
  const differ = MAP_CONTENT_FILES.filter((name) => f[name] !== built.files[name]);
  if (!differ.length) return { ok: true };
  const message = missing.length === differ.length
    ? differ.join(', ') + ' missing: run world:route again to write them'
    : differ.join(', ') + ' differ from a rebuild';
  return { ok: false, code: 'mismatch', message, files: differ };
}
