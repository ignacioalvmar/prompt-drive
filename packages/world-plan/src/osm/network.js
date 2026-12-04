// OSM road ways -> a road network of vertices and edges (worlds-plan.md §4.7,
// WP12).
//
// - A vertex is an OSM node used twice or more by the kept highway ways (a
//   junction), or the end of a way. Ways are split at vertices; piece k of way
//   W is edge `e<W>_<k>`, counted along the edge.
// - Where exactly two edges meet and their attributes agree once both run the
//   same way, the vertex goes and the edges merge. The merged edge keeps the
//   smaller id and that edge's direction, and lists every way it covers.
//   Restriction `via` nodes and roundabout vertices are never merged away.
// - `oneway=-1` ways are reversed at import, so a one-way edge always runs in
//   its travel direction. Lane counts and speed limits are stored relative to
//   the edge (`lanesF` along it, `lanesB` against it) and swap when a router
//   traverses a two-way edge backwards.
// - A closed roundabout (`junction=roundabout|circular`) whose area-equivalent
//   radius is under ROUNDABOUT_COLLAPSE_RADIUS collapses to one vertex at its
//   centroid, with a negative id (-smallest way id): approach roads end there
//   and the ring is kept as a record only. Larger roundabouts stay one-way edges.
// - Topology comes from node ids only: a bridge over a road without a shared
//   node is no junction. `layer`, `bridge`, `tunnel` are stored; the world is
//   flat in v1.
// - Turn restrictions are stored, not enforced. Signals, stop and give-way
//   signs and mini roundabouts on road nodes are kept as points.
//
// Coordinates are integer decimetres in the engine frame (x east, z south),
// from the `toDm(lat, lon)` the importer passes in.

import {
  osmRoadClass, osmOneway, osmRoutable, osmLanes, osmLaneWidth, osmMaxspeed,
  osmLayer, osmBridge, osmTunnel, osmPointKind,
} from './tags.js';
import { sortedIds } from './parse.js';
import { polyAreaUp2 } from '../geom/polygon.js';

/** Roundabouts with an area-equivalent radius below this (m) collapse to one vertex (§4.7). */
export const ROUNDABOUT_COLLAPSE_RADIUS = 25;

/** Edge fields that must agree for two edges to merge (after orienting both the same way). */
export const EDGE_ATTRS = Object.freeze([
  'cls', 'routable', 'noRoute', 'oneway', 'onewaySrc',
  'lanesF', 'lanesB', 'lanesSrc', 'lanesClamped',
  'laneW', 'laneWSrc', 'laneWClamped',
  'vmaxF', 'vmaxB', 'vmaxSrc',
  'name', 'ref', 'layer', 'bridge', 'tunnel', 'junction',
]);

/** [way, k] of an edge id `e<way>_<k>`. */
export function edgeKey(id) {
  const m = /^e(\d+)_(\d+)$/.exec(id);
  return m ? [Number(m[1]), Number(m[2])] : [Infinity, Infinity];
}

/** Order of edge ids: by way id, then piece. */
export function compareEdgeIds(a, b) {
  const ka = edgeKey(a);
  const kb = edgeKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1];
}

function reversePts(g) {
  const out = [];
  for (let k = g.length - 2; k >= 0; k -= 2) out.push(g[k], g[k + 1]);
  return out;
}

/** The same edge run the other way (attributes swapped to match). */
export function reverseEdge(e) {
  return Object.assign({}, e, {
    from: e.to,
    to: e.from,
    ways: e.ways.slice().reverse(),
    lanesF: e.lanesB,
    lanesB: e.lanesF,
    vmaxF: e.vmaxB,
    vmaxB: e.vmaxF,
    geom: reversePts(e.geom),
  });
}

function wayAttrs(tags, cls) {
  const ow = osmOneway(tags);
  const flipped = ow.dir === -1;
  const oneway = ow.dir !== 0;
  const lanes = osmLanes(tags, cls, oneway, flipped);
  const width = osmLaneWidth(tags, cls, lanes.total);
  const vmax = osmMaxspeed(tags, cls, flipped);
  const route = osmRoutable(tags, cls);
  const junction = tags.junction === 'roundabout' || tags.junction === 'circular' ? tags.junction : null;
  return {
    flipped,
    attrs: {
      cls,
      routable: route.routable,
      noRoute: route.reason,
      oneway,
      onewaySrc: ow.src,
      lanesF: lanes.f,
      lanesB: lanes.b,
      lanesSrc: lanes.src,
      lanesClamped: lanes.clamped,
      laneW: width.dm,
      laneWSrc: width.src,
      laneWClamped: width.clamped,
      vmaxF: vmax.f,
      vmaxB: vmax.b,
      vmaxSrc: vmax.src,
      name: typeof tags.name === 'string' ? tags.name : null,
      ref: typeof tags.ref === 'string' ? tags.ref : null,
      layer: osmLayer(tags),
      bridge: osmBridge(tags),
      tunnel: osmTunnel(tags),
      junction,
    },
  };
}

// Join node-id sequences into one closed ring; null if they do not close.
function chainRing(seqs) {
  const left = seqs.map((s) => s.slice());
  const ring = left.shift();
  while (left.length) {
    const end = ring[ring.length - 1];
    let k = left.findIndex((s) => s[0] === end);
    let seq;
    if (k >= 0) seq = left[k];
    else {
      k = left.findIndex((s) => s[s.length - 1] === end);
      if (k < 0) return null;
      seq = left[k].slice().reverse();
    }
    left.splice(k, 1);
    for (let i = 1; i < seq.length; i++) ring.push(seq[i]);
  }
  if (ring.length < 4 || ring[0] !== ring[ring.length - 1]) return null;
  ring.pop();
  return ring;
}

// Area centroid and twice the up-area of a ring of points [x, z, ...].
function ringCentroid(pts) {
  const n = pts.length >> 1;
  let a2 = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cross = pts[2 * i + 1] * pts[2 * j] - pts[2 * i] * pts[2 * j + 1];
    a2 += cross;
    cx += (pts[2 * i] + pts[2 * j]) * cross;
    cz += (pts[2 * i + 1] + pts[2 * j + 1]) * cross;
  }
  if (a2 === 0) return null;
  return { x: cx / (3 * a2), z: cz / (3 * a2), a2: polyAreaUp2(pts) };
}

function bump(obj, key) {
  obj[key] = (obj[key] || 0) + 1;
}

/**
 * Build the road network of a parsed response (osm/parse.js) with
 * `toDm(lat, lon) -> [x, z]` in integer decimetres. Returns
 * `{ network: { vertices, edges, roundabouts, restrictions, points }, report }`.
 */
export function buildNetwork(osm, toDm) {
  const report = {
    roadWays: 0,
    keptWays: 0,
    flippedWays: 0,
    dropped: {},
    vertices: 0,
    edges: 0,
    routableEdges: 0,
    onewayEdges: 0,
    merged: 0,
    loops: 0,
    zeroLength: 0,
    roundabouts: { collapsed: 0, kept: 0, open: 0 },
    restrictions: 0,
    points: 0,
    provenance: {
      lanes: { explicit: 0, derived: 0, heuristic: 0 },
      laneW: { explicit: 0, derived: 0, heuristic: 0 },
      vmax: { explicit: 0, derived: 0, heuristic: 0 },
      oneway: { explicit: 0, implied: 0, default: 0 },
      clamped: { lanes: 0, laneW: 0 },
    },
  };

  const posCache = new Map();
  const centres = new Map(); // collapsed roundabout vertex id -> [x, z]
  const pos = (id) => {
    if (id < 0) return centres.get(id);
    let p = posCache.get(id);
    if (!p) {
      const n = osm.nodes.get(id);
      p = toDm(n.lat, n.lon);
      posCache.set(id, p);
    }
    return p;
  };

  // 1. Road ways, travel-direction normalised.
  const roads = [];
  for (const id of sortedIds(osm.ways)) {
    const w = osm.ways.get(id);
    const cls = osmRoadClass(w.tags);
    if (!cls) continue;
    report.roadWays++;
    if (!w.nodes || w.nodes.length < 2) {
      bump(report.dropped, 'too_few_nodes');
      continue;
    }
    if (!w.nodes.every((n) => osm.nodes.has(n))) {
      bump(report.dropped, 'missing_nodes');
      continue;
    }
    const { flipped, attrs } = wayAttrs(w.tags, cls);
    if (flipped) report.flippedWays++;
    roads.push({ id, nodes: flipped ? w.nodes.slice().reverse() : w.nodes.slice(), attrs });
  }

  // 2. Roundabouts: group ring ways by shared nodes, collapse the small ones.
  const roundabouts = [];
  const ringMap = new Map(); // ring node -> collapsed vertex id
  const ringWays = roads.filter((r) => r.attrs.junction);
  const parent = new Map(ringWays.map((r) => [r.id, r.id]));
  const find = (x) => {
    while (parent.get(x) !== x) x = parent.get(x);
    return x;
  };
  const byNode = new Map();
  for (const r of ringWays) {
    for (const n of r.nodes) {
      const o = byNode.get(n);
      if (o == null) byNode.set(n, r.id);
      else {
        const a = find(o);
        const b = find(r.id);
        if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
      }
    }
  }
  const groups = new Map();
  for (const r of ringWays) {
    const g = find(r.id);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(r);
  }
  const removed = new Set();
  for (const g of Array.from(groups.keys()).sort((a, b) => a - b)) {
    const members = groups.get(g);
    const ring = chainRing(members.map((r) => r.nodes));
    const rec = { id: g, ways: members.map((r) => r.id), x: null, z: null, r: null, closed: !!ring, collapsed: false, vertex: null };
    if (ring) {
      const pts = [];
      for (const n of ring) pts.push(...pos(n));
      const c = ringCentroid(pts);
      if (c) {
        rec.x = Math.round(c.x) || 0;
        rec.z = Math.round(c.z) || 0;
        rec.r = Math.round(Math.sqrt(Math.abs(c.a2) / 2 / Math.PI));
        if (rec.r < ROUNDABOUT_COLLAPSE_RADIUS * 10) {
          rec.collapsed = true;
          rec.vertex = -g;
          centres.set(-g, [rec.x, rec.z]);
          for (const n of ring) ringMap.set(n, -g);
          for (const r of members) removed.add(r.id);
        }
      }
    }
    if (!ring) report.roundabouts.open++;
    else if (rec.collapsed) report.roundabouts.collapsed++;
    else report.roundabouts.kept++;
    roundabouts.push(rec);
  }
  const kept = [];
  for (const r of roads) {
    if (removed.has(r.id)) continue;
    const nodes = [];
    for (const n of r.nodes) {
      const m = ringMap.has(n) ? ringMap.get(n) : n;
      if (nodes[nodes.length - 1] !== m) nodes.push(m);
    }
    if (nodes.length < 2) {
      bump(report.dropped, 'inside_roundabout');
      continue;
    }
    kept.push({ id: r.id, nodes, attrs: r.attrs });
  }
  report.keptWays = kept.length;

  // 3. Restrictions (stored, not enforced) and their via nodes.
  const keptIds = new Set(kept.map((r) => r.id));
  const restrictions = [];
  const viaNodes = new Set();
  for (const id of sortedIds(osm.relations)) {
    const rel = osm.relations.get(id);
    if (rel.tags.type !== 'restriction') continue;
    const kind = rel.tags.restriction || rel.tags['restriction:motorcar'] || null;
    const from = rel.members.filter((m) => m.role === 'from' && m.type === 'way').map((m) => m.ref);
    const to = rel.members.filter((m) => m.role === 'to' && m.type === 'way').map((m) => m.ref);
    const viaN = rel.members.filter((m) => m.role === 'via' && m.type === 'node').map((m) => (ringMap.has(m.ref) ? ringMap.get(m.ref) : m.ref));
    const viaW = rel.members.filter((m) => m.role === 'via' && m.type === 'way').map((m) => m.ref);
    if (!kind || !from.length || !to.length || !(viaN.length || viaW.length)) continue;
    if (!from.every((w) => keptIds.has(w)) || !to.every((w) => keptIds.has(w))) continue;
    for (const n of viaN) viaNodes.add(n);
    restrictions.push({ id, type: kind, from, via: { nodes: viaN, ways: viaW }, to });
  }
  report.restrictions = restrictions.length;

  // 4. Vertices: junction nodes and way ends.
  const uses = new Map();
  for (const r of kept) for (const n of r.nodes) uses.set(n, (uses.get(n) || 0) + 1);
  const isVertex = new Set();
  for (const r of kept) {
    isVertex.add(r.nodes[0]);
    isVertex.add(r.nodes[r.nodes.length - 1]);
    for (const n of r.nodes) if (uses.get(n) >= 2) isVertex.add(n);
  }

  // Points on road nodes.
  const points = [];
  const pointKind = new Map();
  for (const n of Array.from(uses.keys()).filter((id) => id > 0).sort((a, b) => a - b)) {
    const kind = osmPointKind(osm.nodes.get(n).tags);
    if (!kind) continue;
    pointKind.set(n, kind);
    const [x, z] = pos(n);
    points.push({ node: n, x, z, kind });
  }
  report.points = points.length;

  // 5. Split ways at vertices.
  const edges = new Map();
  for (const r of kept) {
    let k = 0;
    let s = 0;
    for (let i = 1; i < r.nodes.length; i++) {
      if (i < r.nodes.length - 1 && !isVertex.has(r.nodes[i])) continue;
      const geom = [];
      for (let j = s; j <= i; j++) {
        const [x, z] = pos(r.nodes[j]);
        const m = geom.length;
        if (m && geom[m - 2] === x && geom[m - 1] === z) continue;
        geom.push(x, z);
      }
      if (geom.length === 2) {
        geom.push(geom[0], geom[1]);
        report.zeroLength++;
      }
      const id = 'e' + r.id + '_' + k;
      edges.set(id, Object.assign({ id, from: r.nodes[s], to: r.nodes[i], ways: [r.id] }, r.attrs, { geom }));
      k++;
      s = i;
    }
  }

  // 6. Merge pass-through vertices with equal attributes.
  const incident = new Map();
  const touch = (v, id) => {
    if (!incident.has(v)) incident.set(v, []);
    incident.get(v).push(id);
  };
  for (const id of Array.from(edges.keys()).sort(compareEdgeIds)) {
    const e = edges.get(id);
    touch(e.from, id);
    touch(e.to, id);
  }
  const orientEnd = (e, v) => (e.to === v ? { e, rev: false } : e.oneway ? null : { e: reverseEdge(e), rev: true });
  const orientStart = (e, v) => (e.from === v ? { e, rev: false } : e.oneway ? null : { e: reverseEdge(e), rev: true });
  for (const v of Array.from(incident.keys()).sort((a, b) => a - b)) {
    const inc = incident.get(v);
    if (!inc || inc.length !== 2 || inc[0] === inc[1]) continue;
    if (v < 0 || viaNodes.has(v) || pointKind.get(v) === 'mini_roundabout') continue;
    const e1 = edges.get(inc[0]);
    const e2 = edges.get(inc[1]);
    // Run in through one edge and out through the other; one-way edges fix the order.
    let first = e1;
    let second = e2;
    let a = orientEnd(first, v);
    let b = a && orientStart(second, v);
    if (!a || !b) {
      first = e2;
      second = e1;
      a = orientEnd(first, v);
      b = a && orientStart(second, v);
    }
    if (!a || !b) continue;
    if (!EDGE_ATTRS.every((k) => a.e[k] === b.e[k])) continue;
    const ways = a.e.ways.slice();
    for (const w of b.e.ways) if (ways[ways.length - 1] !== w) ways.push(w);
    let merged = Object.assign({}, a.e, { to: b.e.to, ways, geom: a.e.geom.concat(b.e.geom.slice(2)) });
    const keepFirst = compareEdgeIds(first.id, second.id) < 0;
    const survivor = keepFirst ? first : second;
    if ((keepFirst && a.rev) || (!keepFirst && b.rev)) merged = reverseEdge(merged);
    merged.id = survivor.id;
    edges.delete(e1.id);
    edges.delete(e2.id);
    edges.set(merged.id, merged);
    incident.delete(v);
    for (const u of [merged.from, merged.to]) {
      const list = incident.get(u);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) if (list[i] === e1.id || list[i] === e2.id) list[i] = merged.id;
    }
    report.merged++;
  }

  // 7. Output in a stable order.
  const edgeList = Array.from(edges.keys()).sort(compareEdgeIds).map((id) => edges.get(id));
  const vIds = new Set();
  for (const e of edgeList) {
    vIds.add(e.from);
    vIds.add(e.to);
    if (e.from === e.to) report.loops++;
    if (e.routable) report.routableEdges++;
    if (e.oneway) report.onewayEdges++;
    const p = report.provenance;
    p.lanes[e.lanesSrc]++;
    p.laneW[e.laneWSrc]++;
    p.vmax[e.vmaxSrc]++;
    p.oneway[e.onewaySrc]++;
    if (e.lanesClamped) p.clamped.lanes++;
    if (e.laneWClamped) p.clamped.laneW++;
  }
  const vertices = Array.from(vIds)
    .sort((a, b) => a - b)
    .map((id) => {
      const [x, z] = pos(id);
      return { id, x, z, kind: id < 0 ? 'roundabout' : pointKind.get(id) === 'mini_roundabout' ? 'mini_roundabout' : null };
    });
  report.vertices = vertices.length;
  report.edges = edgeList.length;
  return { network: { vertices, edges: edgeList, roundabouts, restrictions, points }, report };
}
