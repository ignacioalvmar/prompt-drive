// The corridor of a planned route (worlds-plan.md §4.6, WP13): what the
// engine needs to drive a map world, computed offline.
//
//   1. The route's polyline (route arcs, joined at their vertices) becomes a
//      reference line with a lead-in, fillets and a run-out
//      (corridor/reference.js).
//   2. The engine road is marched along it (corridor/march.js): one steer per
//      node, quantised to 1e-4, nodes 0-6 straight. The table ends where the
//      steers stay 0 for good; the engine runs straight on after it.
//   3. Checks: the road stays within TRACK_BOUND of the reference, and it does
//      not come back near itself too soon (corridor/proximity.js with the
//      turn-aware `excursion` rule). The hard rule is an error, the cosmetic
//      one a warning. The run-out is checked too: the engine never stops.
//   4. Stamps per node, from the route edge each node lies on (nodes are
//      projected onto the route polyline in order): lanes in the travel
//      direction (a two-way edge run backwards swaps them), lane width, speed
//      limit (km/h -> m/s); decoration from the land-use zone under the node,
//      the road class and nearby buildings (provisional rules, WP16 refines
//      them); the edge each node is on and the junctions the route crosses.
//      Lane and decoration runs shorter than LANE_RAMP and DECO_MIN_RUN nodes
//      fold into the run before them, so short junction pieces do not make the
//      road flicker.
//
// Everything is deterministic: the same world and route give the same
// corridor, bit for bit.

import { STEP, SELF_PROXIMITY, TRACK_BOUND, STEER_QUANT, BT_MAX } from '../constants.js';
import { runCorridor } from '../recurrence.js';
import { checkLaneSegments, LANE_RAMP, STAMP_LIMITS } from '../stamps.js';
import { checkDecoSegments } from '../deco.js';
import { polyContains, polyAreaUp2 } from '../geom/polygon.js';
import { edgePoints } from '../route/graph.js';
import { buildReference } from './reference.js';
import { marchReference, trackRoad, nodeArcLength, CORRIDOR_STRAIGHT_START } from './march.js';
import { checkSelfProximity } from './proximity.js';

/** The node the engine spawns the car on. */
export const CORRIDOR_SPAWN_NODE = 5;

/** Run-out nodes after the table that the self-proximity check covers (the cosmetic window). */
export const CORRIDOR_CHECK_TAIL = SELF_PROXIMITY.cosmetic.minNodes;

/** Decoration runs shorter than this many nodes fold into the run before them. */
export const DECO_MIN_RUN = 8;

/** Radius (m) around a node in which buildings make an unzoned street urban. */
export const DECO_BUILDING_RADIUS = 50;

/** Buildings within DECO_BUILDING_RADIUS that make an unzoned street urban. */
export const DECO_BUILDING_COUNT = 3;

const MOTORWAY_CLASSES = ['motorway', 'motorway_link', 'trunk', 'trunk_link'];
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;

function fail(code, message, where) {
  return { ok: false, code, message, where };
}

// Route arcs -> one polyline (metres), with the arc length where each arc starts.
function routePolyline(graph, arcs) {
  const pts = [];
  const cum = [];
  const arcStart = [];
  let s = 0;
  for (const a of arcs) {
    let p = edgePoints(graph.network.edges[a.edge]);
    if (a.dir < 0) p = p.reverse();
    arcStart.push(s);
    for (let k = pts.length ? 1 : 0; k < p.length; k++) {
      if (pts.length) {
        const q = pts[pts.length - 1];
        const dx = p[k][0] - q[0];
        const dz = p[k][1] - q[1];
        s += Math.sqrt(dx * dx + dz * dz);
      }
      pts.push(p[k]);
      cum.push(s);
    }
  }
  return { pts, cum, arcStart, length: s };
}

// Projects points onto the route polyline in order (never jumping more than
// `ahead` metres forward): { s, d, seg }.
function createProjector(pl, ahead) {
  let j = 0;
  let last = 0;
  const n = pl.pts.length - 1;
  return (x, z) => {
    let best = { s: 0, d: Infinity, seg: j };
    const lim = last + ahead;
    for (let k = Math.max(0, j - 3); k < n && (k <= j || pl.cum[k] <= lim); k++) {
      const a = pl.pts[k];
      const b = pl.pts[k + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const ex = a[0] + t * dx - x;
      const ez = a[1] + t * dz - z;
      const d = Math.sqrt(ex * ex + ez * ez);
      if (d < best.d) best = { s: pl.cum[k] + t * (pl.cum[k + 1] - pl.cum[k]), d, seg: k };
    }
    j = best.seg;
    last = best.s;
    return best;
  };
}

// Index of the route arc at arc length s.
function arcAt(arcStart, s) {
  let lo = 0;
  let hi = arcStart.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (arcStart[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// Run-length [[count, value], ...] of values compared by `key`.
function runs(values, key) {
  const out = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && key(last[1]) === key(v)) last[0]++;
    else out.push([1, v]);
  }
  return out;
}

// Fold runs shorter than `min` into the run before them (the first one into
// the next), joining equal neighbours, until none is left.
function foldShortRuns(list, min, key) {
  const out = list.map((r) => [r[0], r[1]]);
  for (;;) {
    let k = -1;
    for (let i = 0; i < out.length && out.length > 1; i++) {
      if (out[i][0] < min) {
        k = i;
        break;
      }
    }
    if (k < 0) return out;
    const into = k > 0 ? k - 1 : 1;
    out[into][0] += out[k][0];
    out.splice(k, 1);
    for (let i = out.length - 1; i > 0; i--) {
      if (key(out[i][1]) === key(out[i - 1][1])) {
        out[i - 1][0] += out[i][0];
        out.splice(i, 1);
      }
    }
  }
}

// Zones in metres with bounding boxes, smallest first (the most specific wins).
function prepareZones(areas) {
  const toM = (ring) => ring.map((v) => v / 10);
  const zones = areas.zones.map((z) => {
    const outer = toM(z.outer);
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let k = 0; k < outer.length; k += 2) {
      if (outer[k] < x0) x0 = outer[k];
      if (outer[k] > x1) x1 = outer[k];
      if (outer[k + 1] < z0) z0 = outer[k + 1];
      if (outer[k + 1] > z1) z1 = outer[k + 1];
    }
    return { id: z.id, kind: z.kind, outer, holes: z.holes.map(toM), box: [x0, z0, x1, z1], area: Math.abs(polyAreaUp2(z.outer)) };
  });
  zones.sort((a, b) => a.area - b.area || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return zones;
}

function zoneAt(zones, x, z) {
  for (const zn of zones) {
    const b = zn.box;
    if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
    if (!polyContains(zn.outer, x, z)) continue;
    if (zn.holes.some((h) => polyContains(h, x, z))) continue;
    return zn;
  }
  return null;
}

// Building centroids in a grid of DECO_BUILDING_RADIUS cells.
function buildingGrid(areas) {
  const cell = DECO_BUILDING_RADIUS;
  const grid = new Map();
  for (const b of areas.buildings) {
    let sx = 0;
    let sz = 0;
    const n = b.outer.length >> 1;
    for (let k = 0; k < b.outer.length; k += 2) {
      sx += b.outer[k];
      sz += b.outer[k + 1];
    }
    const x = sx / n / 10;
    const z = sz / n / 10;
    const key = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push([x, z]);
  }
  return (x, z) => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    let count = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(cx + dx + ',' + (cz + dz));
        if (!list) continue;
        for (const p of list) {
          const ex = p[0] - x;
          const ez = p[1] - z;
          if (ex * ex + ez * ez <= cell * cell) count++;
        }
      }
    }
    return count;
  };
}

// The same lookups serve the content export (chain/content.js): a slot's zone
// type comes from the land use and buildings at the slot.
export { prepareZones as routeZones, zoneAt as routeZoneAt, buildingGrid as routeBuildingCounter, MOTORWAY_CLASSES as ROUTE_MOTORWAY_CLASSES };

/** Decoration profile of a node: road class, then land use, then buildings nearby. */
export function decoProfileFor(cls, zoneKind, buildings) {
  if (MOTORWAY_CLASSES.indexOf(cls) >= 0) return 'motorway';
  if (zoneKind === 'industrial') return 'industrial';
  if (zoneKind === 'commercial') return 'urban';
  if (zoneKind === 'residential') return 'suburban';
  return buildings >= DECO_BUILDING_COUNT ? 'urban' : 'rural';
}

/**
 * Build the corridor of a route. `world` (network, areas, projection),
 * `graph` (createRouteGraph of world.network), `route` (planRoute's result),
 * opts `{ hand = 'right' }`. Returns `{ ok: true, corridor, warnings }` or
 * `{ ok: false, code, message, where }` with code `route_too_short`,
 * `turn_too_sharp`, `turn_too_tight`, `self_proximity` or `too_long`.
 */
export function buildRouteCorridor(world, graph, route, opts) {
  const o = opts || {};
  const hand = o.hand == null ? 'right' : o.hand;
  if (hand !== 'left' && hand !== 'right') return fail('bad_request', 'hand must be "left" or "right"');
  const edges = graph.network.edges;
  const pl = routePolyline(graph, route.arcs);
  // Which route edge is nearest to a point (for messages).
  const edgeNear = (x, z) => {
    let best = Infinity;
    let at = 0;
    for (let k = 0; k < pl.pts.length - 1; k++) {
      const a = pl.pts[k];
      const b = pl.pts[k + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - a[0]) * dx + (z - a[1]) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = a[0] + t * dx - x;
      const ez = a[1] + t * dz - z;
      if (ex * ex + ez * ez < best) {
        best = ex * ex + ez * ez;
        at = pl.cum[k] + t * (pl.cum[k + 1] - pl.cum[k]);
      }
    }
    return route.arcs[arcAt(pl.arcStart, at)].id;
  };
  const near = (x, z) => ' near (' + x.toFixed(1) + ', ' + z.toFixed(1) + ') on edge ' + edgeNear(x, z);

  const ref = buildReference(pl.pts);
  if (!ref.ok) {
    if (ref.where) {
      ref.where.edge = edgeNear(ref.where.x, ref.where.z);
      ref.message += ' (edge ' + ref.where.edge + ')';
    }
    return ref;
  }
  const march = marchReference(ref, ref.pose0);
  let len = march.q.length;
  while (len > CORRIDOR_STRAIGHT_START && march.q[len - 1] === 0) len--;
  if (len > STAMP_LIMITS.nodes) return fail('too_long', 'the corridor needs ' + len + ' nodes; a map may have at most ' + STAMP_LIMITS.nodes);
  const q = march.q.slice(0, len);
  let routeEndNode = 1;
  while (routeEndNode < march.nodes.length - 1 && nodeArcLength(march, routeEndNode) < ref.sEnd) routeEndNode++;
  const tableEnd = Math.max(len, routeEndNode);

  const track = trackRoad(ref, march, 0, Math.min(march.nodes.length - 1, tableEnd + 2));
  if (track.max > TRACK_BOUND || march.clamped > 0) {
    return fail('turn_too_tight', 'the engine road runs ' + track.max.toFixed(2) + ' m off its reference at node ' + track.node +
      near(track.x, track.z) + ' (bound ' + TRACK_BOUND + ' m' + (march.clamped ? ', ' + march.clamped + ' steers over ' + BT_MAX : '') +
      '): the corners there are too tight or too close together', { node: track.node, x: track.x, z: track.z, edge: edgeNear(track.x, track.z) });
  }

  // The whole road the engine will build: the table, then straight on.
  const all = runCorridor(ref.pose0, (k) => (k < len ? q[k] / STEER_QUANT : 0), tableEnd + CORRIDOR_CHECK_TAIL);
  const warnings = [];
  const prox = {};
  for (const kind of ['hard', 'cosmetic']) {
    const res = checkSelfProximity(all, SELF_PROXIMITY[kind], { excursion: true });
    prox[kind] = res;
    if (res.ok) continue;
    const w = res.worst;
    const a = all[w.i];
    const b = all[w.j];
    const rule = SELF_PROXIMITY[kind];
    const msg = 'the road comes back within ' + w.d.toFixed(1) + ' m of itself after ' + (w.j - w.i) + ' nodes: node ' + w.i +
      near(a.x, a.z) + ' and node ' + w.j + near(b.x, b.z) + '. Within ' + rule.distance + ' m it may only return ' +
      rule.minNodes + ' nodes (' + (rule.minNodes * STEP) / 1000 + ' km) later' +
      (kind === 'hard' ? '; otherwise the terrain covers the road' : '; otherwise distant terrain may pop over it');
    if (kind === 'hard') {
      return fail('self_proximity', msg, { node: w.i, node2: w.j, distance: w.d, x: a.x, z: a.z, edge: edgeNear(a.x, a.z), edge2: edgeNear(b.x, b.z) });
    }
    warnings.push({ code: 'self_proximity_cosmetic', message: msg, node: w.i, node2: w.j, distance: r2(w.d), violations: res.violations });
  }

  // Stamps, per node 0 .. tableEnd.
  const project = createProjector(pl, 4 * STEP);
  const zones = prepareZones(world.areas);
  const nearBuildings = buildingGrid(world.areas);
  const arcOf = [];
  const sOf = [];
  let offset = { max: 0, node: 0 };
  for (let k = 0; k <= tableEnd; k++) {
    const p = all[k];
    const pr = project(p.x, p.z);
    sOf.push(pr.s);
    arcOf.push(arcAt(pl.arcStart, pr.s));
    // Node routeEndNode is past the route's end, so its distance would be along the road, not across it.
    if (k > CORRIDOR_STRAIGHT_START && k < routeEndNode && pr.d > offset.max) offset = { max: pr.d, node: k };
  }
  // Packs hold lane widths in decimetres, so a width clamped to 3.75 m reads
  // 3.8 m: clamp into the stamp limits again (and speeds, for safety).
  const clamp = (v, lim) => (v < lim.min ? lim.min : v > lim.max ? lim.max : v);
  const laneOf = (k) => {
    const a = route.arcs[arcOf[k]];
    const e = edges[a.edge];
    const kmh = a.dir > 0 ? e.vmaxF : e.vmaxB;
    return {
      forward: a.dir > 0 ? e.lanesF : e.lanesB,
      backward: a.dir > 0 ? e.lanesB : e.lanesF,
      width: clamp(e.laneW / 10, STAMP_LIMITS.width),
      vmax: kmh == null ? null : clamp(r2(kmh / 3.6), STAMP_LIMITS.vmax),
    };
  };
  const laneKey = (s) => s.forward + '|' + s.backward + '|' + s.width + '|' + s.vmax;
  const lanes = foldShortRuns(runs(arcOf.map((_, k) => laneOf(k)), laneKey), LANE_RAMP, laneKey);
  const lc = checkLaneSegments(lanes);
  if (!lc.ok) return fail('bad_stamps', lc.message);
  const decoOf = (k) => {
    const p = all[k];
    const zn = zoneAt(zones, p.x, p.z);
    return decoProfileFor(edges[route.arcs[arcOf[k]].edge].cls, zn ? zn.kind : null, nearBuildings(p.x, p.z));
  };
  const id = (v) => v;
  const deco = foldShortRuns(runs(arcOf.map((_, k) => decoOf(k)), id), DECO_MIN_RUN, id);
  const dc = checkDecoSegments(deco);
  if (!dc.ok) return fail('bad_stamps', dc.message);

  // Edges along the road and the junctions it crosses.
  const edgeList = route.arcs.map((a) => {
    const e = edges[a.edge];
    return [a.id, a.dir, e.name, e.ref, e.cls];
  });
  const edgeRuns = runs(arcOf, id);
  const junctions = [];
  for (let r = 1; r < route.arcs.length; r++) {
    const v = graph.vertices.get(route.arcs[r].from);
    if (v.degree < 3 && v.kind == null) continue;
    let k = 0;
    while (k < sOf.length - 1 && sOf[k] < pl.arcStart[r]) k++;
    junctions.push([k, v.id]);
  }

  let maxQ = 0;
  for (const v of q) if (Math.abs(v) > maxQ) maxQ = Math.abs(v);
  let minR = null;
  for (const c of ref.corners) if (Math.abs(c.theta) >= (10 * Math.PI) / 180 && (minR === null || c.r < minR)) minR = c.r;
  const corridor = {
    hand,
    pose0: { x: ref.pose0.x, z: ref.pose0.z, a: ref.pose0.a },
    spawnNode: CORRIDOR_SPAWN_NODE,
    startNode: CORRIDOR_STRAIGHT_START,
    routeEndNode,
    nodes: len,
    steer: { quant: STEER_QUANT, runs: runs(q, id) },
    lanes: lc.value,
    deco: dc.value,
    edges: { list: edgeList, runs: edgeRuns },
    junctions,
    report: {
      length: r2(route.length),
      corners: ref.corners.filter((c) => Math.abs(c.theta) >= (10 * Math.PI) / 180).length,
      minRadius: minR === null ? null : r2(minR),
      maxSteer: maxQ / STEER_QUANT,
      tracking: { max: r3(track.max), node: track.node },
      offset: { max: r2(offset.max), node: offset.node },
      selfProximity: {
        hard: { checked: prox.hard.checked, violations: prox.hard.violations },
        cosmetic: { checked: prox.cosmetic.checked, violations: prox.cosmetic.violations },
      },
      turns: route.turns.length,
      sharpestTurn: route.turns.reduce((m, t) => Math.max(m, r1((Math.abs(t.angle) * 180) / Math.PI)), 0),
    },
  };
  return { ok: true, corridor, warnings, ref, march, nodes: all };
}
