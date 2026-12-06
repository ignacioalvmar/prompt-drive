// Content files of an open world (worlds-plan.md WP25): the content layer's
// map of a whole pack, not of one route. Pure: works on a decoded world pack;
// cli/open-content.js and cli/check.js do the I/O. Node-side only (not
// bundled into world.js).
//
// maps/<pack id>-open/<version>/ holds two files:
//
//   road-graph.json  the network the places live on: one record per street
//                    edge a car may drive (id, length, one-way, whether the
//                    drive's core runs on it). A place is `<edge id>@<metres>`
//                    (open/places.js); a pack's POIs carry it as
//                    `location.road_node_id`, and pack validation checks it
//                    against this file. The header pins the pack (world).
//   slots.json       candidate POI positions beside the drive core's streets,
//                    in the slot format of chain/slots.js: every
//                    OC_SLOT_OPTIONS.spacingM metres along each core edge, on
//                    both sides, offsetM beyond the carriageway, keeping
//                    clearM from the edge's ends (its junctions); none where
//                    its sign (signReachM round it) would stand in a
//                    building, on another street, in water or outside the
//                    town; a zone type per slot (chain/content.js
//                    slotZoneType). Every slot is on the core, which is
//                    strongly connected: each is reachable from every other
//                    and from any core street.
//
// Bump OPEN_CONTENT_VERSION whenever these files change for the same pack.

import { polyContains } from '../geom/polygon.js';
import { routeZones, routeZoneAt, routeBuildingCounter } from '../corridor/route-corridor.js';
import { slotZoneType, SLOT_ZONE_TYPES, ROAD_GRAPH_FORMAT } from '../chain/content.js';
import { SLOTS_FORMAT, slotsText } from '../chain/slots.js';
import { owIndex, owInside } from './tiles.js';
import { odCreate } from './drive.js';
import { opId, opPointAt, OP_ID_SCHEME, OPEN_PLACES_VERSION } from './places.js';

/** Version of the open content export rules; recorded in both files. */
export const OPEN_CONTENT_VERSION = 1;

/** Content files of an open world, in the order they are written. */
export const OPEN_CONTENT_FILES = Object.freeze(['road-graph.json', 'slots.json']);

/** The content map id of a pack's open world. */
export function openContentMapId(packId) {
  return packId + '-open';
}

/**
 * Slot rules on an open world. Towns are dense: a slot stands just past the
 * sidewalk (offsetM beyond the carriageway), and needs signReachM of free
 * ground round it, as on a map world.
 */
export const OC_SLOT_OPTIONS = Object.freeze({ spacingM: 80, offsetM: 4, clearM: 15, signReachM: 2.5 });

const OC_BLOCK_REASONS = Object.freeze(['building', 'street', 'water', 'outside']);

const OC_ZONE_RULE =
  'street class motorway / trunk (and their links) -> highway; else the smallest land-use zone at the slot: ' +
  'residential -> residential, commercial or industrial -> commercial, farmland, forest, park or water -> rural; ' +
  'else residential with 3 or more buildings within 50 m, else rural';

const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;

function fail(code, message) {
  return { ok: false, code, message };
}

function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  return Math.hypot(ax + u * dx - x, az + u * dz - z);
}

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

/** A spatial bucket of boxed items (cell metres) for point queries. */
function bucketed(items, cell) {
  const grid = new Map();
  items.forEach((it, i) => {
    const b = it.box;
    for (let a = Math.floor(b[0] / cell); a <= Math.floor(b[2] / cell); a++) {
      for (let c = Math.floor(b[1] / cell); c <= Math.floor(b[3] / cell); c++) {
        const k = a + ',' + c;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    }
  });
  return (x, z) => grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || [];
}

/**
 * Content files of an open world. `input` = `{ world, packId, version }`
 * (`world` as decodeWorldPack returns it, with its manifest's sha256 as
 * `world.sha256` or `input.sha256`). Returns `{ ok: true, files, graph,
 * slots }` or a failure (`bad_request`).
 */
export function buildOpenContent(input) {
  const inp = input || {};
  const world = inp.world;
  if (!world || !world.network || !world.areas) return fail('bad_request', 'a world (network, areas) is required');
  const packId = inp.packId;
  const version = inp.version;
  const sha256 = inp.sha256 || world.sha256 || null;
  if (typeof packId !== 'string' || typeof version !== 'string' || typeof sha256 !== 'string') return fail('bad_request', 'packId, version and the pack sha256 are required');
  const hand = inp.hand === 'left' ? 'left' : 'right';
  const index = owIndex(world);
  const ctx = odCreate(index, world.network, hand === 'right' ? -1 : 1);
  const graph = ctx.graph;
  const mapId = openContentMapId(packId);
  const origin = world.projection && world.projection.origin ? world.projection.origin : null;

  // --- road-graph.json: the edges a car may drive.
  const edges = [];
  world.network.edges.forEach((e, i) => {
    const f = graph.arcs[2 * i];
    const b = graph.arcs[2 * i + 1];
    if (!f && !b) return;
    edges.push({ id: e.id, length_m: r2((f || b).len), oneway: !b, core: !!((f && ctx.core[2 * i]) || (b && ctx.core[2 * i + 1])) });
  });
  const roadGraph = {
    format: ROAD_GRAPH_FORMAT,
    coord_system: 'map_local',
    topology: 'network',
    directed: true,
    node_id_scheme: OP_ID_SCHEME,
    map_id: mapId,
    map_version: version,
    scene: { sceneName: 'Hills', world: 'open:' + packId + '@' + version },
    start_node: null,
    exported_by: '@hcis/world-plan openContent v' + OPEN_CONTENT_VERSION + ' (places v' + OPEN_PLACES_VERSION + ')',
    world: { id: packId, version, sha256 },
    hand,
    core: { arcs: ctx.stats.coreArcs, km: ctx.stats.coreKm, rule: 'the largest strongly connected set of through-street arcs inside the town (open/drive.js)' },
    georef: origin ? { datum: 'WGS84', origin: { lat: origin.lat, lon: origin.lon }, frame: 'ENU at origin (ECEF)', x: 'east', y: 'south', units: 'm' } : null,
    edges,
  };

  // --- slots.json.
  const O = OC_SLOT_OPTIONS;
  const R = O.signReachM;
  const zones = routeZones(world.areas);
  const buildingsNear = routeBuildingCounter(world.areas);
  const toM = (flat) => flat.map((v) => v / 10);
  const buildings = world.areas.buildings.map((b) => {
    const outer = toM(b.outer);
    return { outer, holes: (b.holes || []).map(toM), box: boxed(outer, R) };
  });
  const buildingsAt = bucketed(buildings, 50);
  const streets = index.streets.filter((s) => s && Array.isArray(s.pts) && s.hw > 0).map((s) => ({ s, box: boxed(s.pts, s.hw + R) }));
  const streetsAt = bucketed(streets, 50);

  const blockedAt = (x, z, own) => {
    if (!owInside(index, x, z)) return 'outside';
    for (const i of buildingsAt(x, z)) {
      const b = buildings[i];
      if (!inBox(b.box, x, z)) continue;
      if (polyContains(b.outer, x, z) && !b.holes.some((h) => polyContains(h, x, z))) return 'building';
      const r = b.outer;
      const n = r.length >> 1;
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        if (segDist(x, z, r[2 * k], r[2 * k + 1], r[2 * j], r[2 * j + 1]) < R) return 'building';
      }
    }
    for (const i of streetsAt(x, z)) {
      const it = streets[i];
      if (!inBox(it.box, x, z)) continue;
      const p = it.s.pts;
      // Its own street only counts as itself: the slot is offsetM past it.
      const need = it.s === own ? it.s.hw + Math.min(R, O.offsetM) - 0.01 : it.s.hw + R;
      for (let k = 0; k + 3 < p.length; k += 2) {
        if (segDist(x, z, p[k], p[k + 1], p[k + 2], p[k + 3]) < need) return 'street';
      }
    }
    const zn = routeZoneAt(zones, x, z);
    if (zn && zn.kind === 'water') return 'water';
    return null;
  };

  const slots = [];
  const blocked = {};
  for (const r of OC_BLOCK_REASONS) blocked[r] = 0;
  let clearance = 0;
  let short = 0;
  world.network.edges.forEach((e, i) => {
    const f = 2 * i;
    const b = 2 * i + 1;
    if (!((graph.arcs[f] && ctx.core[f]) || (graph.arcs[b] && ctx.core[b]))) return;
    const s = ctx.streetOf[graph.arcs[f] ? f : b];
    if (!s) return;
    const len = (graph.arcs[f] || graph.arcs[b]).len;
    if (s.bridge || s.tunnel) {
      clearance += 1;
      return;
    }
    if (len < 2 * O.clearM) {
      short += 1;
      return;
    }
    // Evenly from the middle of the free stretch, so a short edge gets one slot pair in its middle.
    const free = len - 2 * O.clearM;
    const count = Math.floor(free / O.spacingM) + 1;
    const first = O.clearM + (free - (count - 1) * O.spacingM) / 2;
    for (let k = 0; k < count; k++) {
      const along = Math.round(first + k * O.spacingM);
      const q = opPointAt(s.pts, along);
      const d = s.hw + O.offsetM;
      const id = opId(e.id, along);
      const heading = r4(Math.atan2(q.tx, q.tz));
      // Left of the edge's direction is (tz, -tx); right is (-tz, tx).
      for (const [side, sx, sz] of [['left', q.tz, -q.tx], ['right', -q.tz, q.tx]]) {
        const x = r2(q.x + sx * d);
        const y = r2(q.z + sz * d);
        const why = blockedAt(x, y, s);
        if (why) {
          blocked[why] += 1;
          continue;
        }
        const zn = routeZoneAt(zones, x, y);
        slots.push({
          slot_id: 's_' + id + '_' + (side === 'left' ? 'L' : 'R'),
          x,
          y,
          road_node_id: id,
          edge_id: e.id,
          along_m: along,
          side,
          heading,
          zone_type: slotZoneType(e.cls, zn ? zn.kind : null, buildingsNear(x, y)),
        });
      }
    }
  });
  const counts = {};
  for (const t of SLOT_ZONE_TYPES) counts[t] = 0;
  for (const sl of slots) if (sl.zone_type) counts[sl.zone_type] += 1;
  const slotsDoc = {
    format: SLOTS_FORMAT,
    map_id: mapId,
    map_version: version,
    coord_system: 'map_local',
    start_node: null,
    exported_by: '@hcis/world-plan openSlots v' + OPEN_CONTENT_VERSION,
    hand,
    world: { id: packId, version, sha256 },
    place_id_scheme: OP_ID_SCHEME,
    reachable: { rule: 'every slot stands beside the drive core, which is strongly connected: each is reachable from every core street' },
    options: { spacing_m: O.spacingM, offset_m: O.offsetM, clear_m: O.clearM, sign_reach_m: R },
    excluded: { clearance, short, blocked },
    zones: { rule: OC_ZONE_RULE, counts },
    slots,
  };
  return {
    ok: true,
    files: { 'road-graph.json': openGraphText(roadGraph), 'slots.json': slotsText(slotsDoc) },
    graph: roadGraph,
    slots: slotsDoc,
  };
}

/** road-graph.json text of an open world: header keys one per line, then one edge per line. */
export function openGraphText(graph) {
  const head = Object.assign({}, graph);
  delete head.edges;
  const lines = ['{'];
  for (const [k, v] of Object.entries(head)) lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(v) + ',');
  lines.push('  "edges": [');
  graph.edges.forEach((e, i) => lines.push('    ' + JSON.stringify(e) + (i < graph.edges.length - 1 ? ',' : '')));
  lines.push('  ]', '}');
  return lines.join('\n') + '\n';
}

/**
 * Rebuild an open world's content files and compare: `input` = `{ files,
 * world, packId, version, sha256 }`. Returns `{ ok: true }`, or `{ ok: false,
 * code: 'rebuild_failed' | 'mismatch', message, files? }`.
 */
export function checkOpenContent(input) {
  const f = (input && input.files) || {};
  const built = buildOpenContent(input);
  if (!built.ok) return { ok: false, code: 'rebuild_failed', message: built.code + ': ' + built.message };
  const differ = OPEN_CONTENT_FILES.filter((name) => f[name] !== built.files[name]);
  if (!differ.length) return { ok: true };
  return { ok: false, code: 'mismatch', message: differ.join(', ') + ' differ from a rebuild (npm run world:open-content)', files: differ };
}
