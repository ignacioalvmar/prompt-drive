// The open world's autopilot planner (worlds-plan.md WP24, Appendix AB).
//
// An open world (open/tiles.js) has no engine road to follow, so its
// autopilot drives the pack's network itself. This module is the pure part:
// it picks the streets, lays the line the car follows and the speed it may
// drive there. The engine's autopilot (the `WorldRoads open autopilot` seam in
// build-main.js) steers to the target point it gives, as it steers to its own
// road.
//
// The network is the route graph (route/graph.js): directed arcs, one-ways
// run only their way, no U-turns, no turn sharper than THETA_MAX, turn
// restrictions obeyed. The drive keeps to the network's core: the arcs of
// the street classes a car drives through (OD_CORE), inside the town, that
// form the largest strongly connected set. From every core arc every other
// can be reached, so the car never meets a dead end and never leaves the
// town. A car that starts off the core takes the shortest way onto it.
//
// At a junction the next arc is drawn from the legal ones, weighted toward
// going straight on and toward staying on the same street (OD_LIMITS.wStraight,
// wSameName), from a seeded generator: the same seed and start give the same
// drive. A planned route (planRouteFrom) replaces the draws until it ends,
// where the car stops.
//
// The line is each arc's centre line offset to its outer lane (owLanes, in
// the world's traffic hand), joined at the junction vertices, with every
// corner filleted to OD_LIMITS.turnR (less where the segments are short) and
// resampled every OD_LIMITS.step metres. The speed at each sample is the
// street's limit, no more than lets the curvature there stay under
// OD_LIMITS.latAcc, braked back from every slower stretch ahead at
// OD_LIMITS.decel.
//
// Frames are world metres; headings h are the engine's (forward = (sin h,
// cos h)); the driver's right of travel (tx, tz) is (-tz, tx).
//
// Top-level names carry the OD_ / od prefix: world.js shares one scope.

import { createRouteGraph } from '../route/graph.js';
import { planRouteFrom } from '../route/router.js';
import { THETA_MAX } from '../constants.js';
import { createSynthRng } from '../synth/rng.js';
import { owLanes, owInside, owNearest, owWall } from './tiles.js';

/** Bump when the drive (core, choices, line or speeds) changes for the same pack, seed and start. */
export const OPEN_DRIVE_VERSION = 3;

export const OD_LIMITS = Object.freeze({
  // Planned lateral acceleration in a curve (m/s²); the acceptance bound is 3.
  latAcc: 2.4,
  // Planned braking ahead of a slower stretch (m/s²).
  decel: 2.0,
  // Speed where a street has no limit (km/h), and the most the drive takes (km/h).
  vmaxDefault: 50,
  vmaxCap: 70,
  // Fillet radius of a corner (m), and the share of each segment a fillet may use.
  turnR: 9,
  filletShare: 0.5,
  // Corners smaller than this are left as they are (rad).
  minCorner: 0.005,
  // At a joint the line eases to the smaller lane offset of the two arcs, and
  // on a turn toward the kerb to this share of it, over this many metres
  // either side of the junction.
  kerbTurn: 0.4,
  kerbTaper: 15,
  // Resampling step of the line (m).
  step: 1,
  // Curvature is taken over this many samples either side, and its peak over this many.
  curveSpan: 3,
  curvePeak: 2,
  // The line is planned this far ahead of the car (m) and kept this far behind it.
  ahead: 400,
  behind: 40,
  // A turn this small is going straight on (rad).
  straight: (30 * Math.PI) / 180,
  // Weights of a successor: straight on, the same street name.
  wStraight: 4,
  wSameName: 2,
  // Pure pursuit: lookahead = clamp(lookBase + lookGain · speed, lookMin, lookMax) (m, s).
  lookBase: 1.5,
  lookGain: 0.6,
  lookMin: 3,
  lookMax: 20,
  // Target speed is read this far ahead (s, at least 1 m).
  speedLead: 0.4,
  // A planned route ends this far before its last vertex (m), in its lane.
  stopBack: 6,
  // Searching the car on the line: a window round the last sample, then all of it.
  window: 80,
  // Farther than this from the line (m), the car is placed on the network afresh.
  lost: 30,
  // Smallest half-width of a core street (m).
  coreHw: 2.25,
  // Walls (owWall: a building, a parapet, a quay or the town edge) the line
  // keeps clear of: the body's half-width (m), the clearance beyond it (m),
  // the body's reach behind and ahead of the rear axle (m), the most the line
  // moves aside (m) and how fast it moves aside and back (m per m).
  bodyHalf: 0.95,
  wallClear: 0.35,
  bodyBack: 1,
  bodyFront: 4,
  wallShiftMax: 1.4,
  wallRamp: 0.12,
  // On a two-way street the line (a joint's easing, a wall's push) comes
  // only so near the divider between the two directions that the body
  // stays this far on its own side (m): oncoming traffic keeps its lane
  // (WP25, Appendix AD).
  centreClear: 0.05,
});

/** Street classes the drive goes through. */
const OD_CORE = Object.freeze({
  primary: true,
  primary_link: true,
  secondary: true,
  secondary_link: true,
  tertiary: true,
  tertiary_link: true,
  unclassified: true,
  residential: true,
});

/**
 * The drive's view of an indexed pack: `index` from owIndex, `network` the
 * pack's network (as decodeWorldPack gives it), `hand` 1 (left) or -1 (right).
 * Returns { version, graph, index, hand, streetOf, succ, core, toCore, stats }.
 */
export function odCreate(index, network, hand) {
  const graph = createRouteGraph(network);
  const byId = new Map();
  for (const s of index.streets) byId.set(s.id, s);
  const N = graph.arcs.length;
  const streetOf = new Array(N);
  for (let i = 0; i < N; i++) if (graph.arcs[i]) streetOf[i] = byId.get(graph.arcs[i].id) || null;
  // Legal successors of every arc.
  const succ = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = graph.arcs[i];
    if (!a) continue;
    const out = [];
    for (const b of graph.vertices.get(a.to).out) {
      if (graph.reverseOf(a, b)) continue;
      if (Math.abs(graph.turn(a, b)) > THETA_MAX) continue;
      if (!graph.allowed(a, b)) continue;
      if (!streetOf[b.index]) continue;
      out.push(b.index);
    }
    succ[i] = out;
  }
  // Candidate arcs: a core class, wide enough, both ends inside the town.
  const cand = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const a = graph.arcs[i];
    const s = streetOf[i];
    if (!a || !s || !OD_CORE[s.cls] || s.hw < OD_LIMITS.coreHw) continue;
    const v0 = graph.vertices.get(a.from);
    const v1 = graph.vertices.get(a.to);
    if (owInside(index, v0.x, v0.z) && owInside(index, v1.x, v1.z)) cand[i] = 1;
  }
  const core = odLargestScc(N, succ, cand);
  // Metres from every arc's end onto the core (Infinity where none leads there).
  const pred = new Array(N);
  for (let i = 0; i < N; i++) pred[i] = [];
  for (let i = 0; i < N; i++) if (succ[i]) for (const j of succ[i]) pred[j].push(i);
  const toCore = new Float64Array(N).fill(Infinity);
  // Dijkstra with a binary heap of [distance, arc] (stale entries skipped;
  // WP26: a linear frontier took half a second on a 10 x 10 km pack).
  const heap = [];
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= d) break;
      heap[k] = heap[p];
      k = p;
    }
    heap[k] = [d, i];
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1;
        if (a >= heap.length) break;
        const b = a + 1 < heap.length && heap[a + 1][0] < heap[a][0] ? a + 1 : a;
        if (heap[b][0] >= last[0]) break;
        heap[k] = heap[b];
        k = b;
      }
      heap[k] = last;
    }
    return top;
  };
  for (let i = 0; i < N; i++) {
    if (core[i]) {
      toCore[i] = 0;
      push(0, i);
    }
  }
  while (heap.length) {
    const [dj, j] = pop();
    if (dj > toCore[j]) continue;
    for (const i of pred[j]) {
      if (core[i]) continue;
      const d = toCore[j] + (core[j] ? 0 : graph.arcs[j].len);
      if (d < toCore[i]) {
        toCore[i] = d;
        push(d, i);
      }
    }
  }
  let arcs = 0;
  let coreArcs = 0;
  let coreM = 0;
  for (let i = 0; i < N; i++) {
    if (!graph.arcs[i]) continue;
    arcs += 1;
    if (core[i]) {
      coreArcs += 1;
      coreM += graph.arcs[i].len;
    }
  }
  return {
    version: OPEN_DRIVE_VERSION,
    graph,
    index,
    hand: hand < 0 ? -1 : 1,
    streetOf,
    succ,
    core,
    toCore,
    stats: { arcs, coreArcs, coreKm: Math.round(coreM / 100) / 10 },
  };
}

/** The largest strongly connected set of the arcs marked in `cand` (Tarjan, iterative), as a Uint8Array mask. */
function odLargestScc(N, succ, cand) {
  const idx = new Int32Array(N).fill(-1);
  const low = new Int32Array(N);
  const on = new Uint8Array(N);
  const stack = [];
  let counter = 0;
  let best = [];
  for (let r = 0; r < N; r++) {
    if (!cand[r] || idx[r] >= 0) continue;
    const work = [[r, 0]];
    idx[r] = low[r] = counter++;
    stack.push(r);
    on[r] = 1;
    while (work.length) {
      const top = work[work.length - 1];
      const v = top[0];
      const list = succ[v];
      if (top[1] < list.length) {
        const w = list[top[1]++];
        if (!cand[w]) continue;
        if (idx[w] < 0) {
          idx[w] = low[w] = counter++;
          stack.push(w);
          on[w] = 1;
          work.push([w, 0]);
        } else if (on[w]) low[v] = Math.min(low[v], idx[w]);
        continue;
      }
      work.pop();
      if (work.length) {
        const u = work[work.length - 1][0];
        low[u] = Math.min(low[u], low[v]);
      }
      if (low[v] === idx[v]) {
        const comp = [];
        let w;
        do {
          w = stack.pop();
          on[w] = 0;
          comp.push(w);
        } while (w !== v);
        if (comp.length > best.length) best = comp;
      }
    }
  }
  const mask = new Uint8Array(N);
  for (const i of best) mask[i] = 1;
  return mask;
}

/** Street limit of arc i in m/s. */
function odVmax(ctx, i) {
  const s = ctx.streetOf[i];
  const a = ctx.graph.arcs[i];
  const v = a.dir > 0 ? s.vmaxF : s.vmaxB;
  const kmh = typeof v === 'number' && v > 0 ? v : OD_LIMITS.vmaxDefault;
  return Math.min(kmh, OD_LIMITS.vmaxCap) / 3.6;
}

/**
 * A driver on `ctx`: its seeded draws, the arcs it has planned (`chain`) and
 * the line over them. `seed` names the drive (any string).
 */
export function odDriver(ctx, seed, lane) {
  return {
    ctx,
    // The lane the driver keeps (0 the outer one, at most the arc's last).
    lane: lane > 0 ? Math.floor(lane) : 0,
    // Metres planned ahead (0: OD_LIMITS.ahead).
    ahead: 0,
    seed: String(seed == null ? 'open-drive' : seed),
    rng: createSynthRng(String(seed == null ? 'open-drive' : seed), 'open-drive-v' + OPEN_DRIVE_VERSION),
    chain: [],
    line: null,
    at: 0,
    route: null,
    draws: 0,
  };
}

/**
 * The arc a car at (x, z), heading h, drives: the nearest street within
 * reach, the way the car faces (its legal way on a one-way street). Null when
 * no street of the graph is near.
 */
export function odLocateArc(ctx, x, z, h) {
  const n = owNearest(ctx.index, x, z);
  if (!n) return null;
  const s = n.s;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const dir = fx * n.tx + fz * n.tz >= 0 ? 1 : -1;
  const ei = ctx.edgeIndex ? ctx.edgeIndex.get(s.id) : odEdgeIndex(ctx).get(s.id);
  if (ei == null) return null;
  const want = dir > 0 ? 2 * ei : 2 * ei + 1;
  if (ctx.graph.arcs[want]) return ctx.graph.arcs[want];
  const other = dir > 0 ? 2 * ei + 1 : 2 * ei;
  return ctx.graph.arcs[other] || null;
}

function odEdgeIndex(ctx) {
  if (!ctx.edgeIndex) {
    const m = new Map();
    ctx.graph.network.edges.forEach((e, i) => m.set(e.id, i));
    ctx.edgeIndex = m;
  }
  return ctx.edgeIndex;
}

/** The next arc after arc i: the route's, else a weighted draw over the legal successors. */
function odNextArc(drv, i) {
  const ctx = drv.ctx;
  if (drv.route) {
    const r = drv.route;
    if (r.next < r.arcs.length) return r.arcs[r.next++];
    return -1;
  }
  const list = ctx.succ[i] || [];
  if (!list.length) return -1;
  if (!ctx.core[i]) {
    // Off the core: the shortest way onto it (ties by arc index).
    let best = -1;
    for (const j of list) {
      const d = ctx.core[j] ? 0 : ctx.toCore[j] + ctx.graph.arcs[j].len;
      if (best < 0 || d < (ctx.core[best] ? 0 : ctx.toCore[best] + ctx.graph.arcs[best].len)) best = j;
    }
    return best;
  }
  const a = ctx.graph.arcs[i];
  const name = ctx.streetOf[i].name;
  let total = 0;
  const w = [];
  const opts = [];
  for (const j of list) {
    if (!ctx.core[j]) continue;
    const t = Math.abs(ctx.graph.turn(a, ctx.graph.arcs[j]));
    let wt = t < OD_LIMITS.straight ? OD_LIMITS.wStraight : 1;
    if (name && ctx.streetOf[j].name === name) wt *= OD_LIMITS.wSameName;
    opts.push(j);
    w.push(wt);
    total += wt;
  }
  if (!opts.length) return -1;
  drv.draws += 1;
  let u = drv.rng.next() * total;
  for (let k = 0; k < opts.length; k++) {
    u -= w[k];
    if (u < 0) return opts[k];
  }
  return opts[opts.length - 1];
}

/** Arc i's offset of lane `lane` (0 the outer one, clamped to its lanes; m, + to the driver's right of its centre line). */
function odLaneC(ctx, i, lane) {
  const ln = owLanes(ctx.streetOf[i], ctx.graph.arcs[i].dir, ctx.hand);
  if (!ln.centres.length) return 0;
  return ln.centres[Math.min(ln.centres.length - 1, lane > 0 ? lane : 0)];
}

/** Whether arc i's street carries traffic both ways (its reverse is a lane too). */
function odTwoWay(ctx, i) {
  const s = ctx.streetOf[i];
  return !!s && s.lanesF > 0 && s.lanesB > 0;
}

/**
 * On a two-way street, the least offset the line may take on arc i so the
 * body stays OD_LIMITS.centreClear on its own side of the divider (the
 * line between the two directions' lanes, which lies off the centre line
 * where the street has more lanes one way): measured toward the driver's
 * right in right-hand traffic, toward the left in left-hand traffic (the
 * side lane offsets take), never more than lane `lane`'s own offset. Null
 * on a one-way street.
 */
function odLaneFloor(ctx, i, lane) {
  if (!odTwoWay(ctx, i)) return null;
  const s = ctx.streetOf[i];
  const ln = owLanes(s, ctx.graph.arcs[i].dir, ctx.hand);
  const side = ctx.hand < 0 ? 1 : -1;
  const div = s.hw - ln.width * ln.mine;
  const own = odLaneC(ctx, i, lane) * side;
  return Math.min(own, div + OD_LIMITS.bodyHalf + OD_LIMITS.centreClear);
}

/**
 * Arc i's centre line in its travel order, offset to its outer lane: flat
 * [x, z, ...]. `cIn` / `cOut` (or null) are the offsets the line takes at its
 * start / end, eased in from the lane's own over the OD_LIMITS.kerbTaper
 * metres next to that junction (where both apply, the smaller wins).
 */
function odArcLine(ctx, i, cIn, cOut, lane) {
  const a = ctx.graph.arcs[i];
  const s = ctx.streetOf[i];
  const p = s.pts;
  const pts = [];
  const n = p.length / 2;
  for (let k = 0; k < n; k++) {
    const q = a.dir > 0 ? k : n - 1 - k;
    const x = p[2 * q];
    const z = p[2 * q + 1];
    const m = pts.length;
    if (m && Math.hypot(x - pts[m - 2], z - pts[m - 1]) < 0.05) continue;
    pts.push(x, z);
  }
  const c = odLaneC(ctx, i, lane);
  const m = pts.length / 2;
  const cs = new Float64Array(m).fill(c);
  if (cIn != null || cOut != null) {
    const T = OD_LIMITS.kerbTaper;
    const along = new Float64Array(m);
    for (let k = 1; k < m; k++) along[k] = along[k - 1] + Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
    const len = along[m - 1];
    for (let k = 0; k < m; k++) {
      let v = c;
      if (cIn != null) {
        const w = cIn + (c - cIn) * Math.min(1, along[k] / T);
        if (Math.abs(w) < Math.abs(v)) v = w;
      }
      if (cOut != null) {
        const w = cOut + (c - cOut) * Math.min(1, (len - along[k]) / T);
        if (Math.abs(w) < Math.abs(v)) v = w;
      }
      cs[k] = v;
    }
    // Never toward the oncoming lanes past the divider's clearance.
    const lo = odLaneFloor(ctx, i, lane);
    if (lo != null) {
      const side = ctx.hand < 0 ? 1 : -1;
      for (let k = 0; k < m; k++) if (cs[k] * side < lo) cs[k] = lo * side;
    }
  }
  return odOffset(pts, cs);
}

/** Polyline (flat) offset by cs[k] at point k to the right of travel, mitred (at most 3·|c| at a corner). */
function odOffset(pts, cs) {
  const n = pts.length / 2;
  if (n < 2) return pts.slice();
  const out = [];
  for (let k = 0; k < n; k++) {
    const c = cs[k];
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    let n1x = 0;
    let n1z = 0;
    let n2x = 0;
    let n2z = 0;
    if (k > 0) {
      const dx = pts[2 * k] - pts[2 * a];
      const dz = pts[2 * k + 1] - pts[2 * a + 1];
      const l = Math.hypot(dx, dz) || 1;
      n1x = -dz / l;
      n1z = dx / l;
    }
    if (k < n - 1) {
      const dx = pts[2 * b] - pts[2 * k];
      const dz = pts[2 * b + 1] - pts[2 * k + 1];
      const l = Math.hypot(dx, dz) || 1;
      n2x = -dz / l;
      n2z = dx / l;
    }
    if (k === 0) {
      n1x = n2x;
      n1z = n2z;
    }
    if (k === n - 1) {
      n2x = n1x;
      n2z = n1z;
    }
    let mx = n1x + n2x;
    let mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 0.1) {
      mx = n1x;
      mz = n1z;
    } else {
      mx /= ml;
      mz /= ml;
    }
    const cosHalf = mx * n1x + mz * n1z;
    const f = Math.min(3, 1 / Math.max(1 / 3, cosHalf));
    out.push(pts[2 * k] + mx * c * f, pts[2 * k + 1] + mz * c * f);
  }
  return out;
}

/** Where lines (a0 + t·da) and (b0 + u·db) cross, or null when nearly parallel. */
function odCross(ax, az, dax, daz, bx, bz, dbx, dbz) {
  const den = dax * dbz - daz * dbx;
  const la = Math.hypot(dax, daz);
  const lb = Math.hypot(dbx, dbz);
  if (!(la > 0 && lb > 0) || Math.abs(den) < Math.sin((3 * Math.PI) / 180) * la * lb) return null;
  const t = ((bx - ax) * dbz - (bz - az) * dbx) / den;
  return [ax + t * dax, az + t * daz];
}

/**
 * The line over drv.chain: arc lines joined at their shared vertices
 * (where their last and first segments cross, within reach of the vertex,
 * else half way), filleted, resampled; with the speed at every sample.
 * `stop` ends the line in a stop, OD_LIMITS.stopBack before its end.
 */
function odBuildLine(drv, stop) {
  const ctx = drv.ctx;
  const L = OD_LIMITS;
  // Joined raw polyline; ent[k] is the chain entry of the segment from point k.
  const X = [];
  const Z = [];
  const E = [];
  // The offset at each joint: the smaller of the two lanes' (a street that
  // narrows or splits into carriageways), less on a turn toward the kerb
  // (right in right-hand traffic, left in left-hand; graph.turn is + right).
  const joint = (a, b) => {
    const ca = odLaneC(ctx, a, drv.lane);
    const cb = odLaneC(ctx, b, drv.lane);
    let c = Math.abs(ca) < Math.abs(cb) ? ca : cb;
    if (ctx.graph.turn(ctx.graph.arcs[a], ctx.graph.arcs[b]) * -ctx.hand > L.straight) c *= L.kerbTurn;
    return c;
  };
  drv.chain.forEach((i, k) => {
    const cin = k > 0 ? joint(drv.chain[k - 1], i) : null;
    const cout = k + 1 < drv.chain.length ? joint(i, drv.chain[k + 1]) : null;
    const p = odArcLine(ctx, i, cin, cout, drv.lane);
    let start = 0;
    if (X.length && p.length >= 4) {
      const m = X.length;
      const v = ctx.graph.vertices.get(ctx.graph.arcs[i].from);
      const q = m >= 2 ? odCross(X[m - 2], Z[m - 2], X[m - 1] - X[m - 2], Z[m - 1] - Z[m - 2], p[0], p[1], p[2] - p[0], p[3] - p[1]) : null;
      // The crossing joins them only if it lies ahead of the incoming
      // segment's start and before the outgoing one's end; else the line
      // would fold back on itself there.
      const fwd = (q0, q1, ax, az, bx, bz) => (q0 - ax) * (bx - ax) + (q1 - az) * (bz - az) > 0;
      if (q && Math.hypot(q[0] - v.x, q[1] - v.z) < 25 && fwd(q[0], q[1], X[m - 2], Z[m - 2], X[m - 1], Z[m - 1]) && fwd(q[0], q[1], p[2], p[3], p[0], p[1])) {
        X[m - 1] = q[0];
        Z[m - 1] = q[1];
      } else {
        X[m - 1] = (X[m - 1] + p[0]) / 2;
        Z[m - 1] = (Z[m - 1] + p[1]) / 2;
      }
      // The joint starts this arc's first segment.
      E[m - 1] = k;
      start = 2;
    }
    for (let j = start; j < p.length; j += 2) {
      const m = X.length;
      if (m && Math.hypot(p[j] - X[m - 1], p[j + 1] - Z[m - 1]) < 0.05) continue;
      X.push(p[j]);
      Z.push(p[j + 1]);
      E.push(k);
    }
  });
  // Fillets: each corner takes at most filletShare of either segment.
  const FX = [];
  const FZ = [];
  const FE = [];
  const n = X.length;
  for (let k = 0; k < n; k++) {
    if (k === 0 || k === n - 1) {
      FX.push(X[k]);
      FZ.push(Z[k]);
      FE.push(E[k]);
      continue;
    }
    const ux = X[k] - X[k - 1];
    const uz = Z[k] - Z[k - 1];
    const vx = X[k + 1] - X[k];
    const vz = Z[k + 1] - Z[k];
    const l1 = Math.hypot(ux, uz);
    const l2 = Math.hypot(vx, vz);
    const u1x = ux / l1;
    const u1z = uz / l1;
    const u2x = vx / l2;
    const u2z = vz / l2;
    const cr = u1x * u2z - u1z * u2x;
    const dt = u1x * u2x + u1z * u2z;
    const th = Math.atan2(cr, dt);
    const ath = Math.abs(th);
    if (ath < L.minCorner || ath > Math.PI - 0.05) {
      // Point k starts segment k: its entry (an arc that runs on straight from a joint starts there).
      FX.push(X[k]);
      FZ.push(Z[k]);
      FE.push(E[k]);
      continue;
    }
    const tanH = Math.tan(ath / 2);
    const T = Math.min(L.turnR * tanH, L.filletShare * l1, L.filletShare * l2);
    const r = T / tanH;
    const ax = X[k] - u1x * T;
    const az = Z[k] - u1z * T;
    // The centre lies a radius off the incoming line, on the side the line
    // turns to: (-u1z, u1x) is u1 turned a quarter in the sense of th > 0.
    const side = th > 0 ? 1 : -1;
    const cx = ax - u1z * r * side;
    const cz = az + u1x * r * side;
    // Rotating (a - c) by th sweeps the arc (x toward z is positive).
    const rx = ax - cx;
    const rz = az - cz;
    const steps = Math.max(2, Math.ceil((r * ath) / L.step));
    for (let q = 0; q <= steps; q++) {
      const f = (th * q) / steps;
      const cs = Math.cos(f);
      const sn = Math.sin(f);
      FX.push(cx + rx * cs - rz * sn);
      FZ.push(cz + rx * sn + rz * cs);
      FE.push(q < steps ? E[k - 1] : E[k]);
    }
  }
  // Resample every step metres.
  const RX = [FX[0]];
  const RZ = [FZ[0]];
  const RE = [FE[0]];
  let dist = 0;
  let next = L.step;
  for (let k = 1; k < FX.length; k++) {
    const dx = FX[k] - FX[k - 1];
    const dz = FZ[k] - FZ[k - 1];
    const d = Math.hypot(dx, dz);
    if (!(d > 0)) continue;
    while (next <= dist + d) {
      const f = (next - dist) / d;
      RX.push(FX[k - 1] + dx * f);
      RZ.push(FZ[k - 1] + dz * f);
      RE.push(FE[k - 1]);
      next += L.step;
    }
    dist += d;
  }
  const m = RX.length;
  // How far each sample may move toward a two-way street's divider.
  const cap = new Float64Array(m).fill(Infinity);
  const side = ctx.hand < 0 ? 1 : -1;
  for (let k = 0; k < m; k++) {
    const i = drv.chain[RE[k]];
    const lo = odLaneFloor(ctx, i, drv.lane);
    if (lo != null) cap[k] = Math.max(0, odLaneC(ctx, i, drv.lane) * side - lo);
  }
  odWallShift(ctx.index, RX, RZ, cap, ctx.hand);
  // Curvature over ±curveSpan samples, peaked over ±curvePeak.
  const K = new Float64Array(m);
  const sp = L.curveSpan;
  for (let k = 0; k < m; k++) {
    const a = Math.max(0, k - sp);
    const b = Math.min(m - 1, k + sp);
    if (b - a < 2) continue;
    const abx = RX[k] - RX[a];
    const abz = RZ[k] - RZ[a];
    const bcx = RX[b] - RX[k];
    const bcz = RZ[b] - RZ[k];
    const acx = RX[b] - RX[a];
    const acz = RZ[b] - RZ[a];
    const den = Math.hypot(abx, abz) * Math.hypot(bcx, bcz) * Math.hypot(acx, acz);
    K[k] = den > 0 ? (2 * Math.abs(abx * bcz - abz * bcx)) / den : 0;
  }
  // The curvature pure pursuit drives here: 2·sin(α)/l, α the angle between
  // the line's heading and the chord to the sample lookMin ahead (on a circle
  // of radius r it is 1/r; at a corner tighter than the car follows, more).
  const nl = Math.max(1, Math.round(L.lookMin / L.step));
  for (let k = 0; k + 1 < m; k++) {
    const j = Math.min(m - 1, k + nl);
    const hx = RX[k + 1] - RX[k];
    const hz = RZ[k + 1] - RZ[k];
    const cx = RX[j] - RX[k];
    const cz = RZ[j] - RZ[k];
    const lc = Math.hypot(cx, cz);
    const lh = Math.hypot(hx, hz);
    if (!(lc > 0.5 && lh > 0)) continue;
    const sa = Math.abs(hx * cz - hz * cx) / (lh * lc);
    K[k] = Math.max(K[k], (2 * sa) / lc);
  }
  const V = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    let kp = 0;
    for (let q = Math.max(0, k - L.curvePeak); q <= Math.min(m - 1, k + L.curvePeak); q++) kp = Math.max(kp, K[q]);
    const vl = odVmax(ctx, drv.chain[RE[k]]);
    V[k] = kp > 0 ? Math.min(vl, Math.sqrt(L.latAcc / kp)) : vl;
  }
  let stopAt = -1;
  if (stop) {
    stopAt = Math.max(0, m - 1 - Math.round(L.stopBack / L.step));
    // A route to a place (odFollow) stops at the place, `endAt` metres into its last arc.
    const r = drv.route;
    if (r && r.endAt != null) {
      const lastEntry = drv.chain.length - 1;
      let f = -1;
      for (let k = 0; k < m; k++) {
        if (RE[k] === lastEntry) {
          f = k;
          break;
        }
      }
      if (f >= 0) stopAt = Math.max(0, Math.min(m - 1, f + Math.round(r.endAt / L.step)));
    }
    for (let k = stopAt; k < m; k++) V[k] = 0;
  }
  for (let k = m - 2; k >= 0; k--) V[k] = Math.min(V[k], Math.sqrt(V[k + 1] * V[k + 1] + 2 * L.decel * L.step));
  drv.line = { x: RX, z: RZ, e: RE, v: V, k: K, n: m, stopAt };
  drv.at = 0;
}

/**
 * Moves the resampled line (RX, RZ, in place) aside where a wall of the
 * pack `index` comes within OD_LIMITS.wallClear of the body: a building
 * corner on the carriageway's edge, a parapet, a quay or the town edge.
 * Each sample probes
 * owWall at the body's sides; the push it needs is spread over the samples
 * whose body reaches it (bodyBack behind, bodyFront ahead) and eased in and
 * out at wallRamp, at most wallShiftMax either way, and at most cap[k]
 * toward the oncoming lanes, which lie to the driver's left in right-hand
 * traffic (hand -1) and to the right in left-hand traffic.
 */
function odWallShift(index, RX, RZ, cap, hand) {
  const L = OD_LIMITS;
  const m = RX.length;
  if (m < 2 || !index) return;
  const side = L.bodyHalf + L.wallClear;
  const rx = new Float64Array(m);
  const rz = new Float64Array(m);
  const push = new Float64Array(m);
  let any = false;
  for (let k = 0; k < m; k++) {
    const a = Math.max(0, k - 1);
    const b = Math.min(m - 1, k + 1);
    const tx = RX[b] - RX[a];
    const tz = RZ[b] - RZ[a];
    const l = Math.hypot(tx, tz) || 1;
    rx[k] = -tz / l;
    rz[k] = tx / l;
    let left = 0;
    let right = 0;
    for (const sg of [1, -1]) {
      const w = owWall(index, RX[k] + rx[k] * side * sg, RZ[k] + rz[k] * side * sg);
      if (!w || !(w.d < L.wallClear)) continue;
      // How far the wall's face reaches past the clearance, toward the line.
      const need = Math.min(L.wallShiftMax, L.wallClear - w.d);
      if (sg > 0) right = Math.max(right, need);
      else left = Math.max(left, need);
    }
    // A wall on the right pushes left (−), one on the left right (+); both: the middle.
    push[k] = (left - right) / (left > 0 && right > 0 ? 2 : 1);
    if (push[k] !== 0) any = true;
  }
  if (!any) return;
  // Spread each push over the samples whose body covers it, then ease it.
  const back = Math.round(L.bodyBack / L.step);
  const front = Math.round(L.bodyFront / L.step);
  const pos = new Float64Array(m);
  const neg = new Float64Array(m);
  for (let j = 0; j < m; j++) {
    if (push[j] === 0) continue;
    const v = Math.abs(push[j]);
    const arr = push[j] > 0 ? pos : neg;
    const reach = Math.ceil(v / (L.wallRamp * L.step));
    for (let k = Math.max(0, j - front - reach); k <= Math.min(m - 1, j + back + reach); k++) {
      const off = k < j - front ? j - front - k : k > j + back ? k - j - back : 0;
      const e = v - off * L.wallRamp * L.step;
      if (e > arr[k]) arr[k] = e;
    }
  }
  for (let k = 0; k < m; k++) {
    let sh = Math.max(-L.wallShiftMax, Math.min(L.wallShiftMax, pos[k] - neg[k]));
    // + moves right: toward the centre line in left-hand traffic.
    if (cap && sh * (hand < 0 ? -1 : 1) > cap[k]) sh = cap[k] * (hand < 0 ? -1 : 1);
    if (sh === 0) continue;
    RX[k] += rx[k] * sh;
    RZ[k] += rz[k] * sh;
  }
}

/** Nearest sample of the line to (x, z), searched round `from` (or all of it): [index, distance]. */
function odNearestSample(line, x, z, from) {
  let lo = 0;
  let hi = line.n - 1;
  if (from >= 0) {
    lo = Math.max(0, from - 10);
    hi = Math.min(line.n - 1, from + OD_LIMITS.window);
  }
  let best = lo;
  let bd = Infinity;
  for (let k = lo; k <= hi; k++) {
    const d = (line.x[k] - x) * (line.x[k] - x) + (line.z[k] - z) * (line.z[k] - z);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return [best, Math.sqrt(bd)];
}

/** Plan arcs until the line reaches OD_LIMITS.ahead past sample `at`, dropping those far behind. Rebuilds the line. */
function odExtend(drv, x, z) {
  const ctx = drv.ctx;
  const L = OD_LIMITS;
  let changed = false;
  const line = drv.line;
  // Drop the chain entries wholly behind the car.
  let cur = 0;
  if (line) {
    cur = line.e[drv.at];
    const keep = line.e[Math.max(0, drv.at - Math.round(L.behind / L.step))];
    if (keep > 0) {
      drv.chain.splice(0, keep);
      cur -= keep;
      changed = true;
    }
  }
  let ahead = 0;
  if (line && !changed) ahead = (line.n - 1 - drv.at) * L.step;
  else for (let k = cur; k < drv.chain.length; k++) ahead += ctx.graph.arcs[drv.chain[k]].len;
  let ended = drv.route ? drv.route.next >= drv.route.arcs.length : false;
  while (ahead < (drv.ahead > 0 ? drv.ahead : L.ahead) && !ended) {
    const last = drv.chain[drv.chain.length - 1];
    const nx = odNextArc(drv, last);
    if (nx < 0) {
      ended = true;
      break;
    }
    drv.chain.push(nx);
    ahead += ctx.graph.arcs[nx].len;
    changed = true;
  }
  if (drv.route && drv.route.next >= drv.route.arcs.length) ended = true;
  if (changed || !drv.line || drv.line.ended !== ended) {
    odBuildLine(drv, ended);
    drv.line.ended = ended;
    const nn = odNearestSample(drv.line, x, z, -1);
    drv.at = nn[0];
  }
}

/** Place the driver afresh at (x, z), heading h. False when no street is near. */
export function odPlace(drv, x, z, h) {
  const a = odLocateArc(drv.ctx, x, z, h);
  drv.chain = [];
  drv.line = null;
  drv.at = 0;
  if (!a) return false;
  drv.chain.push(a.index);
  if (drv.route) {
    // A route restarts from the arc the car is put on: replan it from there.
    drv.route = null;
  }
  odExtend(drv, x, z);
  return true;
}

/** The chain arc under the car (index into graph.arcs), or -1. */
export function odCurrentArc(drv) {
  if (!drv.line || !drv.line.n) return -1;
  return drv.chain[drv.line.e[drv.at]];
}

/**
 * Follow a planned route from the arc the car is on through `waypoints`
 * (planRouteFrom's), or drop the route (`waypoints` null): the drive goes on
 * by its own choices. Returns planRouteFrom's result (or { ok: true } when dropped).
 */
export function odRoute(drv, waypoints, origin, options) {
  const cur = odCurrentArc(drv);
  if (waypoints == null) {
    drv.route = null;
  } else {
    if (cur < 0) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
    const res = planRouteFrom(drv.ctx.graph, drv.ctx.graph.arcs[cur], waypoints, origin, options);
    if (!res.ok) return res;
    drv.route = { arcs: res.arcs.map((a) => a.index), next: 0, length: res.length, turns: res.turns.length, waypoints: res.waypoints };
  }
  if (cur >= 0 && drv.line) {
    // Keep the arcs up to the car's, plan the rest afresh.
    const ent = drv.line.e[drv.at];
    drv.chain.length = ent + 1;
    const x = drv.line.x[drv.at];
    const z = drv.line.z[drv.at];
    drv.line = null;
    odExtend(drv, x, z);
  }
  return waypoints == null ? { ok: true } : { ok: true, length: drv.route.length, arcs: drv.route.arcs.length, turns: drv.route.turns, waypoints: drv.route.waypoints };
}

/**
 * Follow `arcs` (indices into graph.arcs, the first the arc the car is on, as
 * places.js opPath gives them) and stop `endAt` metres into the last one: a
 * route to a place in the middle of a street. `length` (m) is reported as the
 * route's. Returns { ok: true } or { ok: false, code, message }.
 */
export function odFollow(drv, arcs, endAt, length) {
  const cur = odCurrentArc(drv);
  if (cur < 0) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
  if (!Array.isArray(arcs) || !arcs.length || arcs[0] !== cur) return { ok: false, code: 'bad_request', message: 'a route to follow starts on the arc the car is on' };
  for (let k = 1; k < arcs.length; k++) {
    if ((drv.ctx.succ[arcs[k - 1]] || []).indexOf(arcs[k]) < 0) return { ok: false, code: 'bad_request', message: 'arc ' + arcs[k] + ' does not follow arc ' + arcs[k - 1] };
  }
  drv.route = { arcs: arcs.slice(1), next: 0, length: Math.max(0, +length || 0), turns: 0, waypoints: [], endAt: Math.max(0, +endAt || 0) };
  const ent = drv.line.e[drv.at];
  drv.chain.length = ent + 1;
  const x = drv.line.x[drv.at];
  const z = drv.line.z[drv.at];
  drv.line = null;
  odExtend(drv, x, z);
  return { ok: true };
}

/**
 * One autopilot step for a car at (x, z), heading h, speed v (m/s): where to
 * steer and how fast to go. Returns { x, z, look, speed, d, s, left, done,
 * arc } (the target point, its distance along the line, the target speed,
 * the car's distance from the line, the line's metres behind it, the metres
 * left on a planned route, whether that route is done, the car's arc), or
 * null when the car is on no street.
 */
export function odStep(drv, x, z, h, v) {
  const L = OD_LIMITS;
  if (!drv.line || !drv.line.n) {
    if (!odPlace(drv, x, z, h)) return null;
  }
  let nn = odNearestSample(drv.line, x, z, drv.at);
  if (nn[1] > L.lost / 2) nn = odNearestSample(drv.line, x, z, -1);
  if (nn[1] > L.lost) {
    if (!odPlace(drv, x, z, h)) return null;
    nn = odNearestSample(drv.line, x, z, -1);
  }
  drv.at = nn[0];
  odExtend(drv, x, z);
  const line = drv.line;
  const at = drv.at;
  const sp = Math.max(0, v);
  const look = Math.min(L.lookMax, Math.max(L.lookMin, L.lookBase + L.lookGain * sp));
  const ti = Math.min(line.n - 1, at + Math.round(look / L.step));
  const vi = Math.min(line.n - 1, at + Math.max(1, Math.round((sp * L.speedLead) / L.step)));
  // The speed here and just ahead: never more than the line allows at either.
  const speed = Math.min(line.v[at], line.v[vi]);
  let left = null;
  let done = false;
  if (line.stopAt >= 0) {
    left = Math.max(0, (line.stopAt - at) * L.step);
    done = left < 2 && sp < 0.5;
  }
  const d = Math.hypot(line.x[at] - x, line.z[at] - z);
  return {
    x: line.x[ti],
    z: line.z[ti],
    look,
    speed,
    d,
    at,
    left,
    done,
    arc: drv.chain[line.e[at]],
    curvature: line.k[at],
  };
}
