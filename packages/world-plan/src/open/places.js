// Places on an open world's network (worlds-plan.md WP25): where content
// stands, and how far it is from the car by road.
//
// An open world (open/tiles.js) has no single road whose node index could
// name a place, so a place is a point on a street edge: `<edge id>@<metres>`,
// the metres measured along the edge's geometry from its first point (its
// `from` vertex). Content packs carry it as `location.road_node_id`, so a
// pack keeps its schema; `opParse` reads it, `opPlace` puts it on the map.
//
// Distances are network distances on the route graph (route/graph.js, as the
// autopilot's drive context `odCreate` builds it): the legal way a car drives
// from one place to another, one-ways, turn limits and restrictions obeyed,
// no U-turns. `opSearch` runs one Dijkstra from a position on an arc and
// answers the distance (`opDistance`) and the arcs (`opPath`) to every place
// at once.
//
// Frames are world metres (x east, z south; map_local x, y). Top-level names
// carry the OP_ / op prefix: world.js shares one scope.

import { odLocateArc } from './drive.js';
import { owNearest } from './tiles.js';

/** Bump when a place, a distance or a path changes for the same pack. */
export const OPEN_PLACES_VERSION = 1;

/** How a place id is written: `<edge id>@<metres>`, metres with at most one decimal. */
export const OP_ID_SCHEME = '<edge id>@<metres along the edge from its first point>';

/** `<edge id>@<metres>` -> { edge, along }, or null. */
export function opParse(id) {
  if (typeof id !== 'string') return null;
  const at = id.lastIndexOf('@');
  if (at <= 0 || at === id.length - 1) return null;
  const tail = id.slice(at + 1);
  if (!/^\d+(\.\d)?$/.test(tail)) return null;
  return { edge: id.slice(0, at), along: Number(tail) };
}

/** A place id for (edge, metres): metres rounded to 0.1. */
export function opId(edge, along) {
  const m = Math.round(along * 10) / 10;
  return edge + '@' + (Number.isInteger(m) ? String(m) : m.toFixed(1));
}

function opEdgeMap(ctx) {
  if (!ctx.opEdges) {
    const m = new Map();
    ctx.graph.network.edges.forEach((e, i) => m.set(e.id, i));
    ctx.opEdges = m;
  }
  return ctx.opEdges;
}

/** The street record (open/tiles.js) of edge index ei, or null. */
function opStreet(ctx, ei) {
  return ctx.streetOf[2 * ei] || ctx.streetOf[2 * ei + 1] || null;
}

/** Point and unit tangent at `along` metres on a flat polyline [x, z, ...]. */
export function opPointAt(pts, along) {
  let rest = Math.max(0, along);
  const n = pts.length;
  for (let k = 0; k + 3 < n; k += 2) {
    const dx = pts[k + 2] - pts[k];
    const dz = pts[k + 3] - pts[k + 1];
    const l = Math.hypot(dx, dz);
    if (!(l > 0)) continue;
    if (rest <= l || k + 4 >= n) {
      const f = Math.min(1, rest / l);
      return { x: pts[k] + dx * f, z: pts[k + 1] + dz * f, tx: dx / l, tz: dz / l };
    }
    rest -= l;
  }
  return { x: pts[0], z: pts[1], tx: 0, tz: 1 };
}

/**
 * Place `id` on the network of `ctx` (odCreate's). Returns { ok: true, id,
 * edge (id), ei (edge index), along, length, x, z, heading (rad, along the
 * edge), arcs: [forward arc or -1, backward arc or -1], core (a core arc
 * drives it), name, cls } or { ok: false, code, message } with code
 * `bad_place` (not `<edge>@<metres>`), `unknown_edge`, `not_routable` or
 * `off_edge` (past its end).
 */
export function opPlace(ctx, id) {
  const p = opParse(id);
  if (!p) return { ok: false, code: 'bad_place', message: 'a place is "' + OP_ID_SCHEME + '"' };
  const ei = opEdgeMap(ctx).get(p.edge);
  if (ei == null) return { ok: false, code: 'unknown_edge', message: 'no street edge ' + p.edge + ' in this pack' };
  const f = ctx.graph.arcs[2 * ei] ? 2 * ei : -1;
  const b = ctx.graph.arcs[2 * ei + 1] ? 2 * ei + 1 : -1;
  const s = opStreet(ctx, ei);
  if ((f < 0 && b < 0) || !s) return { ok: false, code: 'not_routable', message: 'street edge ' + p.edge + ' is not open to cars' };
  const len = ctx.graph.arcs[f >= 0 ? f : b].len;
  if (p.along > len + 0.05) return { ok: false, code: 'off_edge', message: 'street edge ' + p.edge + ' is ' + len.toFixed(1) + ' m long' };
  const q = opPointAt(s.pts, p.along);
  return {
    ok: true,
    id,
    edge: p.edge,
    ei,
    along: p.along,
    length: len,
    x: q.x,
    z: q.z,
    heading: Math.atan2(q.tx, q.tz),
    arcs: [f, b],
    core: !!((f >= 0 && ctx.core[f]) || (b >= 0 && ctx.core[b])),
    name: s.name,
    cls: s.cls,
  };
}

/** Metres from the start of arc a to a point `along` metres from its edge's first point. */
function opArcAlong(arc, along) {
  return arc.dir > 0 ? along : arc.len - along;
}

/**
 * Where a car at (x, z), heading h, is on the graph: { arc, along (m along the
 * arc from its start), x, z, d (m from the arc's centre line) } or null when
 * no street of the graph is near. `arc` (optional) names the arc to measure
 * on (the autopilot's).
 */
export function opCarAt(ctx, x, z, h, arc) {
  const given = arc != null && arc >= 0 && ctx.graph.arcs[arc];
  const a = given ? ctx.graph.arcs[arc] : odLocateArc(ctx, x, z, h);
  if (!a) return null;
  const s = ctx.streetOf[a.index];
  if (!s) return null;
  const n = given ? null : owNearest(ctx.index, x, z);
  let along = 0;
  let dist = 0;
  if (n && n.s === s) {
    along = n.along;
    dist = n.d;
  } else {
    // The nearest point of the arc's own street.
    let best = Infinity;
    let acc = 0;
    const p = s.pts;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const dx = p[k + 2] - p[k];
      const dz = p[k + 3] - p[k + 1];
      const l2 = dx * dx + dz * dz;
      const l = Math.sqrt(l2);
      let u = l2 > 0 ? ((x - p[k]) * dx + (z - p[k + 1]) * dz) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const d = Math.hypot(p[k] + u * dx - x, p[k + 1] + u * dz - z);
      if (d < best) {
        best = d;
        along = acc + u * l;
      }
      acc += l;
    }
    dist = best;
  }
  return { arc: a.index, along: opArcAlong(a, Math.min(a.len, Math.max(0, along))), x, z, d: dist };
}

/** A binary min-heap of [key, value] pairs. */
function opHeap() {
  const k = [];
  const v = [];
  return {
    size: () => k.length,
    push(key, val) {
      k.push(key);
      v.push(val);
      let i = k.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (k[p] <= k[i]) break;
        [k[p], k[i]] = [k[i], k[p]];
        [v[p], v[i]] = [v[i], v[p]];
        i = p;
      }
    },
    pop() {
      const top = v[0];
      const lk = k.pop();
      const lv = v.pop();
      if (k.length) {
        k[0] = lk;
        v[0] = lv;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < k.length && k[l] < k[m]) m = l;
          if (r < k.length && k[r] < k[m]) m = r;
          if (m === i) break;
          [k[m], k[i]] = [k[i], k[m]];
          [v[m], v[i]] = [v[i], v[m]];
          i = m;
        }
      }
      return top;
    },
  };
}

/**
 * Every place's network distance from a position `along` metres into arc
 * `arc`: one Dijkstra over the legal successors (ctx.succ). Returns { arc,
 * along, dist (metres from the position to the start of every arc, Infinity
 * where none leads), prev (the arc each is reached from, -1 for the first) }.
 */
export function opSearch(ctx, arc, along) {
  const N = ctx.graph.arcs.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const a0 = ctx.graph.arcs[arc];
  const heap = opHeap();
  // The arcs after the first are reached at its end.
  const rest = Math.max(0, a0.len - along);
  for (const j of ctx.succ[arc] || []) {
    if (rest < dist[j]) {
      dist[j] = rest;
      prev[j] = arc;
      heap.push(rest, j);
    }
  }
  while (heap.size()) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    const d = dist[i] + ctx.graph.arcs[i].len;
    for (const j of ctx.succ[i] || []) {
      if (d < dist[j]) {
        dist[j] = d;
        prev[j] = i;
        heap.push(d, j);
      }
    }
  }
  return { arc, along, dist, prev };
}

/**
 * Network distance (m) from the search's position to place `p` (opPlace's),
 * and the arc it is reached on: { d, arc } or null when no legal way leads
 * there. A place ahead on the search's own arc is reached directly.
 */
export function opReach(ctx, search, p) {
  let best = null;
  for (const ai of p.arcs) {
    if (ai < 0) continue;
    const a = ctx.graph.arcs[ai];
    const at = opArcAlong(a, p.along);
    let d = Infinity;
    if (ai === search.arc && at >= search.along) d = at - search.along;
    else if (search.dist[ai] < Infinity) d = search.dist[ai] + at;
    if (d < Infinity && (!best || d < best.d)) best = { d, arc: ai, at };
  }
  return best;
}

/** Network distance (m) from the search's position to place `p`, or null. */
export function opDistance(ctx, search, p) {
  const r = opReach(ctx, search, p);
  return r ? r.d : null;
}

/**
 * The arcs from the search's arc to place `p`, both included ([search.arc]
 * alone when the place is ahead on it), with the metres into the last arc
 * where the place is: { arcs, at, length } or null when none leads there.
 */
export function opPath(ctx, search, p) {
  const r = opReach(ctx, search, p);
  if (!r) return null;
  const arcs = [];
  if (r.arc === search.arc && r.at >= search.along && r.d === r.at - search.along) {
    arcs.push(search.arc);
  } else {
    let i = r.arc;
    let guard = ctx.graph.arcs.length + 1;
    while (i >= 0 && guard-- > 0) {
      arcs.push(i);
      if (i === search.arc && arcs.length > 1) break;
      i = search.prev[i];
    }
    arcs.reverse();
    if (arcs[0] !== search.arc) arcs.unshift(search.arc);
  }
  return { arcs, at: r.at, length: r.d };
}

/**
 * The centre line over `arcs` (opPath's), from `fromAlong` metres into the
 * first to `toAlong` into the last: flat [x, z, ...] in travel order.
 */
export function opLine(ctx, arcs, fromAlong, toAlong) {
  const out = [];
  arcs.forEach((ai, k) => {
    const a = ctx.graph.arcs[ai];
    const s = ctx.streetOf[ai];
    if (!a || !s) return;
    const p = s.pts;
    const n = p.length / 2;
    const lo = k === 0 ? fromAlong : 0;
    const hi = k === arcs.length - 1 ? toAlong : a.len;
    let acc = 0;
    let px = null;
    let pz = null;
    for (let q = 0; q < n; q++) {
      const j = a.dir > 0 ? q : n - 1 - q;
      const x = p[2 * j];
      const z = p[2 * j + 1];
      if (px != null) {
        const l = Math.hypot(x - px, z - pz);
        const a0 = acc;
        acc += l;
        if (acc >= lo && a0 <= hi && l > 0) {
          const f0 = Math.max(0, (lo - a0) / l);
          const f1 = Math.min(1, (hi - a0) / l);
          const sx = px + (x - px) * f0;
          const sz = pz + (z - pz) * f0;
          const m = out.length;
          if (!m || Math.hypot(sx - out[m - 2], sz - out[m - 1]) > 0.05) out.push(sx, sz);
          out.push(px + (x - px) * f1, pz + (z - pz) * f1);
        }
      }
      px = x;
      pz = z;
    }
  });
  return out;
}

/** Distance (m) from (x, z) to the flat polyline `pts`, Infinity when it has no segment. */
export function opLineDist(pts, x, z) {
  let best = Infinity;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const dx = pts[k + 2] - pts[k];
    const dz = pts[k + 3] - pts[k + 1];
    const l2 = dx * dx + dz * dz;
    let u = l2 > 0 ? ((x - pts[k]) * dx + (z - pts[k + 1]) * dz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const d = Math.hypot(pts[k] + u * dx - x, pts[k + 1] + u * dz - z);
    if (d < best) best = d;
  }
  return best;
}
