// Routes over a world's road network (worlds-plan.md §4.6, WP13).
//
// planRoute(graph, request) finds the route through a list of waypoints with
// an A* search over directed arcs (route/graph.js). The state is the arc a
// route is on, not the vertex, so each turn can be judged:
//   - one-way edges are only run in their travel direction (they have no
//     backward arc);
//   - a route never turns back onto the edge it came in on (no U-turns);
//   - no turn is sharper than THETA_MAX (105 degrees);
//   - turn restrictions that fit the network are obeyed.
// The cost is length plus `turnPenalty` metres per 90 degrees of turning, so
// a route does not zig-zag through a grid for a metre's gain; the heuristic
// is the straight-line distance, which never overestimates. Every tie is
// broken by arc index, so the same request always gives the same route.
//
// A route is planned leg by leg; a leg starts on the arc the last one
// arrived on, so the turn at a via point is judged like any other.
//
// Waypoints are { vertex: id }, { lat, lon } or { x, z } (metres in the
// world frame); a position snaps to the nearest vertex that the route can
// use there, within `snapMax` metres.

import { THETA_MAX } from '../constants.js';
import { createProjection } from '../projection.js';

/** Router options and their defaults. */
export const ROUTE_DEFAULTS = Object.freeze({
  /** Extra cost of turning, in metres per 90 degrees. */
  turnPenalty: 20,
  /** How far a waypoint given as a position may be from its vertex (m). */
  snapMax: 100,
});

const deg = (r) => Math.round((r * 1800) / Math.PI) / 10;

function fail(code, message, extra) {
  return Object.assign({ ok: false, code, message }, extra || {});
}

// A binary min-heap of arc indices keyed by (f, index).
function createHeap() {
  const key = [];
  const val = [];
  const less = (i, j) => key[i] < key[j] || (key[i] === key[j] && val[i] < val[j]);
  const swap = (i, j) => {
    const k = key[i];
    key[i] = key[j];
    key[j] = k;
    const v = val[i];
    val[i] = val[j];
    val[j] = v;
  };
  return {
    get size() {
      return key.length;
    },
    push(k, v) {
      key.push(k);
      val.push(v);
      let i = key.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(i, p)) break;
        swap(i, p);
        i = p;
      }
    },
    pop() {
      const top = val[0];
      const lastK = key.pop();
      const lastV = val.pop();
      if (key.length) {
        key[0] = lastK;
        val[0] = lastV;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < key.length && less(l, m)) m = l;
          if (r < key.length && less(r, m)) m = r;
          if (m === i) break;
          swap(i, m);
          i = m;
        }
      }
      return top;
    },
  };
}

/** Normalised router options, or a message. */
export function checkRouteOptions(options) {
  const o = options == null ? {} : options;
  if (typeof o !== 'object' || Array.isArray(o)) return { error: 'options must be an object' };
  for (const k of Object.keys(o)) if (!(k in ROUTE_DEFAULTS)) return { error: 'unknown route option "' + k + '"' };
  const out = Object.assign({}, ROUTE_DEFAULTS, o);
  if (typeof out.turnPenalty !== 'number' || !(out.turnPenalty >= 0) || out.turnPenalty > 1000) return { error: 'turnPenalty must be 0-1000 m' };
  if (typeof out.snapMax !== 'number' || !(out.snapMax > 0) || out.snapMax > 1000) return { error: 'snapMax must be 0-1000 m' };
  return { value: out };
}

// Waypoint -> { vertex, distance } or { error }.
function resolveWaypoint(g, wp, role, proj, snapMax) {
  const usable = (v) => (role !== 'end' ? v.out.length > 0 : true) && (role !== 'start' ? v.in.length > 0 : true);
  const need = role === 'start' ? 'leave it' : role === 'end' ? 'reach it' : 'pass through it';
  if (!wp || typeof wp !== 'object' || Array.isArray(wp)) return { error: 'must be { vertex }, { lat, lon } or { x, z }' };
  const keys = Object.keys(wp).sort().join(',');
  let x;
  let z;
  if (keys === 'vertex') {
    const v = g.vertices.get(wp.vertex);
    if (!Number.isInteger(wp.vertex) || !v) return { error: 'vertex ' + JSON.stringify(wp.vertex) + ' is not in the world' };
    if (!usable(v)) return { error: 'vertex ' + wp.vertex + ' has no routable road to ' + need };
    return { vertex: v.id, distance: 0 };
  }
  if (keys === 'lat,lon') {
    if (!Number.isFinite(wp.lat) || !Number.isFinite(wp.lon)) return { error: 'lat and lon must be finite numbers' };
    const p = proj.toLocal(wp.lat, wp.lon);
    x = p.x;
    z = p.z;
  } else if (keys === 'x,z') {
    if (!Number.isFinite(wp.x) || !Number.isFinite(wp.z)) return { error: 'x and z must be finite numbers' };
    x = wp.x;
    z = wp.z;
  } else return { error: 'must be { vertex }, { lat, lon } or { x, z }' };
  let best = null;
  let bestD = Infinity;
  for (const v of g.vertices.values()) {
    if (!usable(v)) continue;
    const dx = v.x - x;
    const dz = v.z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD || (d === bestD && v.id < best.id)) {
      bestD = d;
      best = v;
    }
  }
  if (!best) return { error: 'the world has no routable vertex' };
  const d = Math.sqrt(bestD);
  if (d > snapMax) return { error: 'the nearest vertex a route can ' + need.replace(' it', '') + ' is ' + d.toFixed(1) + ' m away (snapMax ' + snapMax + ' m)' };
  return { vertex: best.id, distance: d };
}

// One leg by A*: from vertex `start` (or onward from arc `from`) to `goal`.
function searchLeg(g, start, from, goal, opt) {
  const N = g.arcs.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const gv = g.vertices.get(goal);
  const heap = createHeap();
  const h = (a) => {
    const v = g.vertices.get(a.to);
    const dx = v.x - gv.x;
    const dz = v.z - gv.z;
    return Math.sqrt(dx * dx + dz * dz);
  };
  const pen = (t) => (opt.turnPenalty * Math.abs(t)) / (Math.PI / 2);
  const relax = (b, d, p) => {
    if (d < dist[b.index]) {
      dist[b.index] = d;
      prev[b.index] = p;
      heap.push(d + h(b), b.index);
    }
  };
  // `parent` is the arc the step came from; seeds of the leg get -2.
  const expand = (a, base, parent) => {
    for (const b of g.vertices.get(a.to).out) {
      if (g.reverseOf(a, b)) continue;
      const t = g.turn(a, b);
      if (Math.abs(t) > THETA_MAX) continue;
      if (!g.allowed(a, b)) continue;
      relax(b, base + b.len + pen(t), parent);
    }
  };
  if (from) expand(from, 0, -2);
  else for (const b of g.vertices.get(start).out) relax(b, b.len, -2);
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    const a = g.arcs[i];
    if (a.to === goal) {
      const path = [];
      for (let k = i; k >= 0; k = prev[k]) path.push(g.arcs[k]);
      return path.reverse();
    }
    expand(a, dist[i], i);
  }
  return null;
}

// Why is there no route? Checks plain connectivity, then one-ways.
function diagnose(g, start, goal) {
  const reach = (directed) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const v = g.vertices.get(queue.shift());
      const next = directed ? v.out.map((a) => a.to) : v.out.map((a) => a.to).concat(v.in.map((a) => a.from));
      for (const u of next) {
        if (!seen.has(u)) {
          seen.add(u);
          queue.push(u);
        }
      }
    }
    return seen.has(goal);
  };
  if (!reach(false)) return 'they are not connected by routable roads';
  if (!reach(true)) return 'it can only be reached against a one-way street';
  return 'every way there needs a U-turn, a turn sharper than ' + deg(THETA_MAX) + ' degrees or a turn a restriction forbids';
}

/**
 * Plan a route. `graph` from createRouteGraph, `request` =
 * `{ waypoints: [start, ...via, end], options? }`, `origin` the world's
 * projection origin (for { lat, lon } waypoints). Returns `{ ok: true, arcs,
 * waypoints: [{ vertex, distance }], length, turns: [{ vertex, angle }],
 * options }` (angle in radians, + right) or `{ ok: false, code, message }`
 * with code `bad_request`, `bad_waypoint` or `no_route`.
 */
export function planRoute(graph, request, origin) {
  if (!request || typeof request !== 'object') return fail('bad_request', 'a route request must be { waypoints, options }');
  for (const k of Object.keys(request)) if (k !== 'waypoints' && k !== 'options') return fail('bad_request', 'unknown request field "' + k + '"');
  const wps = request.waypoints;
  if (!Array.isArray(wps) || wps.length < 2 || wps.length > 64) return fail('bad_request', 'waypoints must list 2-64 points: start, any via points, end');
  const oc = checkRouteOptions(request.options);
  if (oc.error) return fail('bad_request', oc.error);
  const opt = oc.value;
  let proj = null;
  if (wps.some((w) => w && w.lat !== undefined)) {
    if (!origin) return fail('bad_request', 'lat / lon waypoints need the world origin');
    proj = createProjection(origin);
  }
  const resolved = [];
  for (let i = 0; i < wps.length; i++) {
    const role = i === 0 ? 'start' : i === wps.length - 1 ? 'end' : 'via';
    const r = resolveWaypoint(graph, wps[i], role, proj, opt.snapMax);
    if (r.error) return fail('bad_waypoint', 'waypoint ' + i + ' (' + role + '): ' + r.error, { waypoint: i });
    if (i > 0 && r.vertex === resolved[i - 1].vertex) {
      return fail('bad_waypoint', 'waypoints ' + (i - 1) + ' and ' + i + ' are both vertex ' + r.vertex, { waypoint: i });
    }
    resolved.push(r);
  }
  const arcs = [];
  for (let i = 1; i < resolved.length; i++) {
    const from = arcs.length ? arcs[arcs.length - 1] : null;
    const leg = searchLeg(graph, resolved[i - 1].vertex, from, resolved[i].vertex, opt);
    if (!leg) {
      const a = resolved[i - 1].vertex;
      const b = resolved[i].vertex;
      return fail('no_route', 'no route from vertex ' + a + ' (waypoint ' + (i - 1) + ') to vertex ' + b + ' (waypoint ' + i + '): ' + diagnose(graph, a, b), { waypoint: i });
    }
    for (const a of leg) arcs.push(a);
  }
  let length = 0;
  const turns = [];
  for (let k = 0; k < arcs.length; k++) {
    length += arcs[k].len;
    if (k > 0) turns.push({ vertex: arcs[k].from, angle: graph.turn(arcs[k - 1], arcs[k]) });
  }
  return { ok: true, arcs, waypoints: resolved, length, turns, options: opt };
}

/**
 * Plan a route onward from arc `from` (a car already driving it, WP24)
 * through `waypoints` (1-64: any via points, then the end; as planRoute's).
 * The first leg leaves where `from` ends, by a turn `from` allows, so the
 * route never starts with a U-turn. Returns planRoute's result, with `arcs`
 * not including `from`.
 */
export function planRouteFrom(graph, from, waypoints, origin, options) {
  if (!from || graph.arcs[from.index] !== from) return fail('bad_request', 'the route must start on an arc of this graph');
  if (!Array.isArray(waypoints) || waypoints.length < 1 || waypoints.length > 64) return fail('bad_request', 'waypoints must list 1-64 points: any via points, then the end');
  const oc = checkRouteOptions(options);
  if (oc.error) return fail('bad_request', oc.error);
  const opt = oc.value;
  let proj = null;
  if (waypoints.some((w) => w && w.lat !== undefined)) {
    if (!origin) return fail('bad_request', 'lat / lon waypoints need the world origin');
    proj = createProjection(origin);
  }
  const resolved = [{ vertex: from.to, distance: 0 }];
  for (let i = 0; i < waypoints.length; i++) {
    const role = i === waypoints.length - 1 ? 'end' : 'via';
    const r = resolveWaypoint(graph, waypoints[i], role, proj, opt.snapMax);
    if (r.error) return fail('bad_waypoint', 'waypoint ' + i + ' (' + role + '): ' + r.error, { waypoint: i });
    resolved.push(r);
  }
  const arcs = [];
  let at = from;
  for (let i = 1; i < resolved.length; i++) {
    if (resolved[i].vertex === at.to) continue;
    const leg = searchLeg(graph, at.to, at, resolved[i].vertex, opt);
    if (!leg) {
      const a = at.to;
      const b = resolved[i].vertex;
      return fail('no_route', 'no route from vertex ' + a + ' to vertex ' + b + ' (waypoint ' + (i - 1) + '): ' + diagnose(graph, a, b), { waypoint: i - 1 });
    }
    for (const a of leg) arcs.push(a);
    at = leg[leg.length - 1];
  }
  if (!arcs.length) return fail('bad_waypoint', 'the route ends where it starts', { waypoint: waypoints.length - 1 });
  let length = 0;
  const turns = [];
  for (let k = 0; k < arcs.length; k++) {
    length += arcs[k].len;
    turns.push({ vertex: arcs[k].from, angle: graph.turn(k ? arcs[k - 1] : from, arcs[k]) });
  }
  return { ok: true, arcs, waypoints: resolved.slice(1), length, turns, options: opt };
}
