// Traffic on the open world's network (worlds-plan.md WP25, Appendix AD).
//
// Each traffic vehicle is a driver of the network autopilot (open/drive.js):
// it draws its own turns from a seeded generator, keeps to the drive's core
// and drives the line the autopilot would, in a lane of its own on a street
// with more than one (its lane preference, clamped to the arc's lanes). This
// module is the pure part: the vehicles' state, who follows whom, who yields
// at a junction, contacts, and where a new vehicle may appear. The traffic
// bundle (src/traffic/NetTrafficManager.js) draws them and applies contacts
// to the ego; the facade's autopilot drives no faster than sim.ego.cap.
//
// Following: a vehicle looks along its own line (sensor metres ahead) for
// any body (another vehicle, the ego) that lies on it, within the two
// half-widths and a slack, and holds a time headway behind it, as the rural
// traffic does along the road, never faster than it could stop behind it.
// Where two lanes or streets join, the one that reaches the shared point
// first goes first, decided once per pair.
//
// Junctions: a vertex where three or more street ends meet. A vehicle's
// movement there is its arc in and its arc out; two movements conflict when
// they merge onto one arc or their paths cross (the chords between their
// lane points round the vertex cross). Before its stop line a vehicle may
// go when no conflicting vehicle is in the junction and none with priority
// is near (OT_LIMITS.gapM) or due (gapS). Priority: the higher street class
// (OW_RANK); on equal classes a turn across the oncoming lanes yields to
// oncoming traffic, then the vehicle from the right has priority (from the
// left in left-hand traffic). No signals. A vehicle that has waited
// deadlockS with every vehicle it yields to standing too goes first if it
// has waited longest (a four-way stand-off). A vehicle queued behind one
// that waits at the stop line neither asks for the junction nor keeps a
// grant it has not used. A driven ego (no autopilot) always has priority:
// its turn is not known.
//
// Frames and headings are drive.js's: world metres, forward (sin h, cos h),
// the driver's right of travel (tx, tz) is (-tz, tx). A vehicle's (x, z) is
// its rear axle; its body's centre lies cOff ahead.
//
// Top-level names carry the OT_ / ot prefix: world.js shares one scope.

import { OD_LIMITS, odDriver, odPlace, odStep, odLocateArc } from './drive.js';
import { owLanes } from './tiles.js';
import { createSynthRng } from '../synth/rng.js';

/** Bump when the traffic (spawns, choices, following or yielding) changes for the same pack, seed and drive. */
export const OPEN_TRAFFIC_VERSION = 1;

export const OT_LIMITS = Object.freeze({
  // Following: sensor range (m), standstill gap (m), time headway (s),
  // lateral slack beyond the two half-widths (m), less against oncoming.
  sensor: 60,
  minGap: 2.5,
  headway: 1.5,
  latSlack: 0.3,
  latOncoming: -0.1,
  // Speed control (m/s²): toward a higher target, toward a lower one, and
  // the deceleration a stop line is approached with.
  accel: 3,
  brake: 7,
  stopDecel: 3,
  // Junctions: the stop line lies stopGap before the junction's pad (m); a
  // vehicle decides this far before it beyond its braking distance (m); a
  // vehicle with priority holds one that is nearer than gapM (m) or due
  // within gapS (s); one in the junction holds it until its rear is clear
  // metres past the pad; a four-way stand-off is broken after deadlockS.
  stopGap: 2,
  padMin: 3,
  decide: 8,
  gapM: 12,
  gapS: 4.5,
  clear: 2,
  deadlockS: 3,
  // A crashed vehicle drives on after this long (s).
  recoverS: 5,
  // Spawns: crow-flies distance from the ego (m), the gap to any vehicle
  // (m), the spacing of candidate points on core arcs (m), and the lane
  // preference shares (outer, second, third).
  spawnMin: 140,
  spawnMax: 340,
  spawnGap: 30,
  pointStep: 20,
  // A spawn point lies no nearer its arc's end than this (m): clear of the
  // junction's stop zone.
  spawnEnd: 40,
  laneShare: [0.6, 0.3, 0.1],
  // Vehicles farther than this from the ego are recycled (m).
  recycle: 450,
  // A vehicle's line is planned this far ahead (m).
  plan: 160,
});

/**
 * Traffic on the drive's context `ctx` (odCreate). `seed` names it: the same
 * seed draws the same lanes and turns.
 */
export function otCreate(ctx, seed) {
  const name = String(seed == null ? 'open-traffic' : seed);
  return {
    version: OPEN_TRAFFIC_VERSION,
    ctx,
    seed: name,
    rng: createSynthRng(name, 'open-traffic-v' + OPEN_TRAFFIC_VERSION),
    vehicles: [],
    nextId: 1,
    junctions: new Map(),
    points: null,
    t: 0,
    ego: { commits: new Set(), goT: 0, waitS: 0, waiting: false, waitKey: null, cap: null, lead: null, contact: new Set() },
    stats: { spawned: 0, recycled: 0, contacts: 0, egoContacts: 0, deadlocks: 0, yields: 0 },
  };
}

/** Points every OT_LIMITS.pointStep metres along the core arcs (centre lines, travel order): { arc, x, z, h }. */
function otPoints(sim) {
  if (sim.points) return sim.points;
  const ctx = sim.ctx;
  const out = [];
  for (let i = 0; i < ctx.graph.arcs.length; i++) {
    const a = ctx.graph.arcs[i];
    if (!a || !ctx.core[i] || a.len < OT_LIMITS.spawnEnd + 20) continue;
    const pts = otArcPts(ctx, i);
    let along = 0;
    let next = 10;
    for (let k = 2; k < pts.length; k += 2) {
      const dx = pts[k] - pts[k - 2];
      const dz = pts[k + 1] - pts[k - 1];
      const d = Math.hypot(dx, dz);
      while (d > 0 && next <= along + d && next < a.len - OT_LIMITS.spawnEnd) {
        const f = (next - along) / d;
        out.push({ arc: i, x: pts[k - 2] + dx * f, z: pts[k - 1] + dz * f, h: Math.atan2(dx, dz) });
        next += OT_LIMITS.pointStep;
      }
      along += d;
    }
  }
  sim.points = out;
  return out;
}

/** Arc i's centre line in its travel order: flat [x, z, ...]. */
function otArcPts(ctx, i) {
  const a = ctx.graph.arcs[i];
  const p = ctx.streetOf[i].pts;
  const n = p.length / 2;
  const out = [];
  for (let k = 0; k < n; k++) {
    const q = a.dir > 0 ? k : n - 1 - k;
    out.push(p[2 * q], p[2 * q + 1]);
  }
  return out;
}

/**
 * A new vehicle. `o`: { x, z, h } where it stands (it is placed on the
 * street there, in its lane), `lane` (0 the outer one), `cruise` (m/s),
 * `length`, `width`, `cOff` (its body: metres, the centre ahead of the rear
 * axle), `stopped` (an event vehicle that never moves: `fixed`, at exactly
 * (x, z, h)), `event`. Returns the vehicle or null when no street is near.
 */
export function otAdd(sim, o) {
  const id = sim.nextId++;
  const v = {
    id,
    x: o.x,
    z: o.z,
    h: o.h,
    v: 0,
    target: 0,
    cruise: Math.max(0, +o.cruise || 0),
    length: o.length > 0 ? o.length : 4.2,
    width: o.width > 0 ? o.width : 1.8,
    cOff: isFinite(o.cOff) ? o.cOff : 1.4,
    lane: o.lane > 0 ? Math.floor(o.lane) : 0,
    mode: o.stopped ? 'stopped' : 'driving',
    event: !!o.event,
    fixed: !!o.stopped,
    drv: null,
    s: 0,
    arc: -1,
    commits: new Set(),
    goT: 0,
    waitS: 0,
    crashS: 0,
    lead: null,
    mergeFor: null,
    stopAt: null,
    waiting: false,
    waitKey: null,
    contact: new Set(),
  };
  if (!v.fixed) {
    v.drv = odDriver(sim.ctx, sim.seed + ':' + id, v.lane);
    v.drv.ahead = OT_LIMITS.plan;
    if (!odPlace(v.drv, o.x, o.z, o.h)) {
      sim.nextId--;
      return null;
    }
    otProject(v);
    otPose(v);
    v.v = Math.max(0, +o.speed || 0);
  } else {
    const a = odLocateArc(sim.ctx, o.x, o.z, o.h);
    v.arc = a ? a.index : -1;
  }
  sim.vehicles.push(v);
  sim.stats.spawned += 1;
  return v;
}

/** Remove vehicle `id`; true when there was one. */
export function otRemove(sim, id) {
  const k = sim.vehicles.findIndex((v) => v.id === id);
  if (k < 0) return false;
  sim.vehicles.splice(k, 1);
  sim.stats.recycled += 1;
  return true;
}

/** The vehicle's position on its line (s, fractional sample) from its (x, z), near drv.at. */
function otProject(v) {
  const L = v.drv.line;
  if (!L || !L.n) return;
  const at = v.drv.at;
  let best = at;
  let bf = 0;
  let bd = Infinity;
  for (let k = Math.max(0, at - 2); k <= Math.min(L.n - 2, at + 2); k++) {
    const dx = L.x[k + 1] - L.x[k];
    const dz = L.z[k + 1] - L.z[k];
    const l2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((v.x - L.x[k]) * dx + (v.z - L.z[k]) * dz) / l2));
    const d = Math.hypot(L.x[k] + dx * f - v.x, L.z[k] + dz * f - v.z);
    if (d < bd) {
      bd = d;
      best = k;
      bf = f;
    }
  }
  v.s = best + bf;
}

/** (x, z, h) and the arc from the vehicle's line at s. */
function otPose(v) {
  const L = v.drv.line;
  const n = L.n;
  if (n < 2) return;
  const s = Math.max(0, Math.min(n - 1.001, v.s));
  const k = Math.floor(s);
  const f = s - k;
  v.x = L.x[k] + (L.x[k + 1] - L.x[k]) * f;
  v.z = L.z[k] + (L.z[k + 1] - L.z[k]) * f;
  // Heading over the body's wheelbase, so it turns smoothly through a fillet.
  const j = Math.min(n - 1, k + 2);
  const i = Math.max(0, j - 3);
  v.h = Math.atan2(L.x[j] - L.x[i], L.z[j] - L.z[i]);
  v.arc = v.drv.chain[L.e[k]];
}

/** First sample of every chain entry of a line (cached on it). */
function otStarts(line) {
  if (line.starts) return line.starts;
  const st = [];
  for (let k = 0; k < line.n; k++) if (st[line.e[k]] == null) st[line.e[k]] = k;
  line.starts = st;
  return st;
}

/** Junction record of vertex `vid`, or null where fewer than three street ends meet. */
function otJunction(sim, vid) {
  if (sim.junctions.has(vid)) return sim.junctions.get(vid);
  const ctx = sim.ctx;
  const g = ctx.graph;
  const vx = g.vertices.get(vid);
  let jn = null;
  if (vx && vx.degree >= 3) {
    // The pad's reach: the largest setback of the streets ending here.
    let R = OT_LIMITS.padMin;
    const ends = new Set();
    for (const a of vx.in.concat(vx.out)) {
      if (!ctx.streetOf[a.index]) continue;
      ends.add(a.id);
      R = Math.max(R, otCut(ctx, a.index, a.to === vid));
    }
    jn = { id: vid, x: vx.x, z: vx.z, R, ends: ends.size, pin: new Map(), pout: new Map(), stops: new Map(), conflicts: new Map() };
  }
  sim.junctions.set(vid, jn);
  return jn;
}

/** The setback of arc i's street at the arc's end (atEnd) or start (m). */
function otCut(ctx, i, atEnd) {
  const a = ctx.graph.arcs[i];
  const s = ctx.streetOf[i];
  const streetEnd = atEnd ? a.dir > 0 : a.dir < 0;
  const pad = streetEnd ? s.padEnd : s.padStart;
  return pad && pad.cut > 0 ? pad.cut : 0;
}

/** Unit travel direction of arc i at its end (atEnd) or start. */
function otDir(ctx, i, atEnd) {
  const p = otArcPts(ctx, i);
  const n = p.length;
  const dx = atEnd ? p[n - 2] - p[n - 4] : p[2] - p[0];
  const dz = atEnd ? p[n - 1] - p[n - 3] : p[3] - p[1];
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Lane point of arc i round junction jn: in (arriving) or out (leaving), and its angle about the vertex. */
function otLanePoint(sim, jn, i, arriving) {
  const m = arriving ? jn.pin : jn.pout;
  if (m.has(i)) return m.get(i);
  const ctx = sim.ctx;
  const t = otDir(ctx, i, arriving);
  const ln = owLanes(ctx.streetOf[i], ctx.graph.arcs[i].dir, ctx.hand);
  const c = ln.centres.length ? ln.centres[0] : 0;
  const r = jn.R;
  const sx = arriving ? -1 : 1;
  const x = jn.x + t[0] * r * sx - t[1] * c;
  const z = jn.z + t[1] * r * sx + t[0] * c;
  const p = { x, z, ang: Math.atan2(z - jn.z, x - jn.x), tx: t[0], tz: t[1] };
  m.set(i, p);
  return p;
}

/** Distance before the vertex at which arc a's traffic stops (m): its pad plus a gap, and clear of turns that cut into its lane. */
function otStopDist(sim, jn, a) {
  if (jn.stops.has(a)) return jn.stops.get(a);
  const ctx = sim.ctx;
  const g = ctx.graph;
  const L = OT_LIMITS;
  let d = Math.max(L.padMin, otCut(ctx, a, true)) + L.stopGap;
  // A turn into a's street (its reverse arc) cuts its corner, and sweeps near a's lane.
  const A = g.arcs[a];
  const rev = g.arcs[a ^ 1];
  if (rev && rev.from === A.to) {
    const vx = g.vertices.get(A.to);
    for (const c of vx.in) {
      if (c.index === a || !(ctx.succ[c.index] || []).includes(rev.index)) continue;
      const th = g.turn(c, rev);
      if (Math.abs(th) <= OD_LIMITS.straight) continue;
      const T = Math.min(OD_LIMITS.turnR * Math.tan(Math.abs(th) / 2), OD_LIMITS.filletShare * Math.min(c.len, rev.len));
      d = Math.max(d, Math.min(30, T + L.stopGap));
    }
  }
  jn.stops.set(a, d);
  return d;
}

/** Whether movements (a → b) and (c → d) at jn conflict; b or d -1 is any movement (the driven ego). */
function otConflict(sim, jn, a, b, c, d) {
  if (a === c) return false;
  if (b < 0 || d < 0) return true;
  if (b === d) return true;
  const key = a + ':' + b + ':' + c + ':' + d;
  if (jn.conflicts.has(key)) return jn.conflicts.get(key);
  const p1 = otLanePoint(sim, jn, a, true).ang;
  const q1 = otLanePoint(sim, jn, b, false).ang;
  const p2 = otLanePoint(sim, jn, c, true).ang;
  const q2 = otLanePoint(sim, jn, d, false).ang;
  // Chords (p1, q1) and (p2, q2) of the circle cross when exactly one end of
  // the second lies on the counter-clockwise arc from p1 to q1.
  const inArc = (x) => {
    const span = (q1 - p1 + 4 * Math.PI) % (2 * Math.PI);
    const off = (x - p1 + 4 * Math.PI) % (2 * Math.PI);
    return off > 1e-9 && off < span - 1e-9;
  };
  // A turn into the street the other arrives by sweeps past (across, cuts
  // through) the lane it is still in while it crosses the junction.
  const cut = d === (a ^ 1) || b === (c ^ 1);
  const res = cut || inArc(p2) !== inArc(q2);
  jn.conflicts.set(key, res);
  return res;
}

/** Whether movement a → b turns across the oncoming lanes (left in right-hand traffic). */
function otAcross(sim, a, b) {
  if (b < 0) return false;
  const g = sim.ctx.graph;
  return g.turn(g.arcs[a], g.arcs[b]) * sim.ctx.hand > OD_LIMITS.straight;
}

/** Whether participant q has priority over p at jn. */
function otPriority(sim, jn, q, p) {
  if (q.manual) return true;
  if (p.manual) return false;
  const ctx = sim.ctx;
  const rq = ctx.streetOf[q.a].rank || 0;
  const rp = ctx.streetOf[p.a].rank || 0;
  if (rq !== rp) return rq > rp;
  const tp = otLanePoint(sim, jn, p.a, true);
  const tq = otLanePoint(sim, jn, q.a, true);
  const oncoming = tp.tx * tq.tx + tp.tz * tq.tz < -0.7;
  if (oncoming) {
    const ap = otAcross(sim, p.a, p.b);
    const aq = otAcross(sim, q.a, q.b);
    if (ap && !aq) return true;
    if (aq && !ap) return false;
  }
  // Where q comes from, seen from p: + to p's right.
  const dx = tq.x - jn.x;
  const dz = tq.z - jn.z;
  const dl = Math.hypot(dx, dz) || 1;
  const right = (-tp.tz * dx + tp.tx * dz) / dl;
  if (Math.abs(right) < 0.2) return q.id < p.id;
  return ctx.hand < 0 ? right > 0 : right < 0;
}

/**
 * The movements of a vehicle on a line `line` (over `chain`) at sample `s`
 * (its rear axle), with its body reaching `front` metres ahead of it and
 * `back` behind: `ahead`, the junctions it reaches within `look` metres
 * (at most four, nearest first), and `held`, those its rear is still in.
 * Each: { jn, a, b, key, dStop (m from its front to the stop line, negative
 * past it), stopPos, exitPos (m along the line: the stop line, and where
 * the junction is clear behind it) }.
 */
function otMovements(sim, chain, line, s, front, back, look) {
  const out = { ahead: [], held: [] };
  if (!line || line.n < 2) return out;
  const k = Math.max(0, Math.min(line.n - 1, Math.floor(s)));
  const e = line.e[k];
  const starts = otStarts(line);
  const g = sim.ctx.graph;
  const step = OD_LIMITS.step;
  const at = (ent) => {
    if (ent < 1 || ent >= chain.length || starts[ent] == null) return null;
    const a = chain[ent - 1];
    const b = chain[ent];
    const jn = otJunction(sim, g.arcs[a].to);
    if (!jn) return null;
    // The sample nearest the vertex, round the joint.
    const j0 = starts[ent];
    let jc = j0;
    let bd = Infinity;
    for (let q = Math.max(0, j0 - 40); q <= Math.min(line.n - 1, j0 + 2); q++) {
      const d = (line.x[q] - jn.x) * (line.x[q] - jn.x) + (line.z[q] - jn.z) * (line.z[q] - jn.z);
      if (d < bd) {
        bd = d;
        jc = q;
      }
    }
    const stopPos = jc * step - otStopDist(sim, jn, a);
    const exitPos = jc * step + Math.max(OT_LIMITS.padMin, otCut(sim.ctx, b, false)) + OT_LIMITS.clear;
    return { jn, a, b, key: jn.id + ':' + a + ':' + b, dStop: stopPos - s * step - front, stopPos, exitPos, rear: s * step - back };
  };
  for (let ent = e + 1; ent < chain.length && out.ahead.length < 4; ent++) {
    if (starts[ent] != null && (starts[ent] - s) * OD_LIMITS.step > look + 40) break;
    const m = at(ent);
    if (!m) continue;
    if (m.dStop > look) break;
    out.ahead.push(m);
  }
  for (let ent = e; ent >= 1 && ent > e - 3; ent--) {
    const m = at(ent);
    if (m && m.rear < m.exitPos) out.held.push(m);
  }
  return out;
}

/** Whether participant `o` holds a grant at junction `jnId`. */
function otHolds(o, jnId) {
  if (!o.commits) return false;
  const pre = jnId + ':';
  for (const k of o.commits) if (k.startsWith(pre)) return true;
  return false;
}

/** Body points of a participant: its four corners, then the middles of its rear and front. */
function otBody(o) {
  const fx = Math.sin(o.h);
  const fz = Math.cos(o.h);
  const rx = -fz * (o.width / 2);
  const rz = fx * (o.width / 2);
  const r = o.cOff - o.length / 2;
  const f = o.cOff + o.length / 2;
  const bx = o.x + fx * r;
  const bz = o.z + fz * r;
  const ax = o.x + fx * f;
  const az = o.z + fz * f;
  return [bx + rx, bz + rz, bx - rx, bz - rz, ax + rx, az + rz, ax - rx, az - rz, bx, bz, ax, az];
}

/** Points along a participant's own way, `d` metres ahead of its rear axle (its line, else a ray). */
function otAhead(o, d) {
  const Ln = o.drv && o.drv.line;
  if (Ln && Ln.n > 1) {
    const s0 = o.isEgo ? o.drv.at : o.s;
    const k = Math.min(Ln.n - 1, Math.round(s0 + d / OD_LIMITS.step));
    return [Ln.x[k], Ln.z[k]];
  }
  return [o.x + Math.sin(o.h) * d, o.z + Math.cos(o.h) * d];
}

/**
 * The nearest body on a path (flat sample arrays X, Z from sample k0, step
 * metres apart, n samples), and the nearest vehicle that will be on it
 * first (a merge: a lane that ends, two streets that join): { gap (m, from
 * the subject's front), speed (m/s along the subject's way, negative
 * head-on), id, o, merge } or null.
 */
function otSense(subject, X, Z, k0, n, others, skip) {
  const L = OT_LIMITS;
  const step = OD_LIMITS.step;
  const front = subject.cOff + subject.length / 2;
  const fx = Math.sin(subject.h);
  const fz = Math.cos(subject.h);
  let best = null;
  const reach = L.sensor + front + 12;
  // Nearest sample of the path ahead of the subject's front to (px, pz) within thr, or -1.
  const onPath = (px, pz, thr) => {
    let kb = -1;
    let bd = thr * thr;
    for (let k = k0 + Math.max(0, Math.floor(front - 1)); k < n; k++) {
      const d = (X[k] - px) * (X[k] - px) + (Z[k] - pz) * (Z[k] - pz);
      if (d < bd) {
        bd = d;
        kb = k;
      }
    }
    return kb;
  };
  for (const o of others) {
    if (o === subject || (skip && skip(o))) continue;
    if (Math.abs(o.x - subject.x) > reach || Math.abs(o.z - subject.z) > reach) continue;
    const ox = Math.sin(o.h);
    const oz = Math.cos(o.h);
    const cos = fx * ox + fz * oz;
    const slack = cos < -0.7 ? L.latOncoming : L.latSlack;
    // A corner within the subject's half-width (and slack) of its path, or
    // the middle of an end within both half-widths, is on it.
    const thr = (subject.width + o.width) / 2 + slack;
    const thrC = subject.width / 2 + Math.max(0.05, slack);
    const pts = otBody(o);
    let found = false;
    for (let p = 0; p < 12; p += 2) {
      const kb = onPath(pts[p], pts[p + 1], p < 8 ? thrC : thr);
      if (kb < 0) continue;
      found = true;
      const gap = (kb - k0) * step - front;
      if (!best || gap < best.gap) best = { gap, speed: o.v * cos, id: o.id, o, merge: false };
    }
    // One waiting at a stop line is the junction's to release, not a merge.
    if (found || cos < 0 || o.fixed || o.waiting || o.mode !== 'driving' || Math.hypot(o.x - subject.x, o.z - subject.z) > 40) continue;
    // A vehicle beside or behind that joins the path ahead: whoever gets
    // to the shared point first goes first (ties: the one already yielding
    // to the other keeps yielding, then the lower id). One never yields to
    // a vehicle that already yields to it: two never wait for each other.
    const oFront = o.cOff + o.length / 2;
    for (const d of [6, 12, 18, 24]) {
      const q = otAhead(o, d + oFront);
      const kb = onPath(q[0], q[1], thr);
      if (kb < 0) continue;
      const mine = (kb - k0) * step - front;
      const tq = d / Math.max(o.v, 0.5);
      const tm = Math.max(0, mine) / Math.max(subject.v, 0.5);
      const first = o.mergeFor === subject.id ? false : tq < tm - 0.3 || (Math.abs(tq - tm) <= 0.3 && (subject.mergeFor === o.id || o.id < subject.id));
      if (first) {
        const gap = mine - d;
        if (!best || gap < best.gap) best = { gap, speed: o.v * cos, id: o.id, o, merge: true };
      }
      break;
    }
  }
  return best;
}

/** Follower target speed behind `lead` (otSense's) for a vehicle at speed v cruising at `cruise`. */
function otFollow(lead, v, cruise) {
  const L = OT_LIMITS;
  if (!lead || lead.gap > L.sensor) return cruise;
  const desired = L.minGap + v * L.headway;
  if (lead.gap < L.minGap) return 0;
  // Never faster than stops at stopDecel minGap behind the lead, were it to stop.
  const vs = Math.max(0, lead.speed);
  let t = Math.min(cruise, Math.sqrt(vs * vs + 2 * L.stopDecel * (lead.gap - L.minGap)));
  if (lead.gap < desired) t = Math.min(t, vs + (lead.gap - desired) * 0.5);
  return Math.max(0, t);
}

/** Speed that stops in d metres at OT_LIMITS.stopDecel. */
function otStopSpeed(d) {
  return d <= 0.5 ? 0 : Math.sqrt(2 * OT_LIMITS.stopDecel * (d - 0.5));
}

/**
 * One frame of traffic. `ego`: { x, z, h, v, length, width, cOff } (its
 * rear axle and body) and `drv` (the autopilot's driver while it drives,
 * else null). Moves every vehicle, sets sim.ego.cap ({ speed, why } or
 * null: what the autopilot may drive) and sim.ego.lead, and returns the
 * frame's new contacts: [{ a: id, b: id or 'ego', rel (m/s) }].
 */
export function otStep(sim, dt, ego) {
  const L = OT_LIMITS;
  const ctx = sim.ctx;
  sim.t += dt;
  const vehs = sim.vehicles;
  const SE = sim.ego;
  const E = ego
    ? Object.assign({ id: 0, isEgo: true, mode: 'driving', commits: SE.commits, goT: SE.goT, waitS: SE.waitS, waiting: SE.waiting, waitKey: SE.waitKey, mergeFor: SE.mergeFor, contact: SE.contact }, ego)
    : null;
  // Paths: a vehicle's line from its rear axle, the autopilot's from the
  // car's sample, else a straight ray ahead of the driven car.
  const pathOf = (o) => {
    if (o.isEgo) {
      const d = o.drv;
      if (d && d.line && d.line.n > 1) return { X: d.line.x, Z: d.line.z, k0: d.at, n: Math.min(d.line.n, d.at + L.sensor + 12), line: d.line, chain: d.chain, s: d.at };
      const n = L.sensor + 12;
      const X = new Float64Array(n);
      const Z = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        X[k] = o.x + Math.sin(o.h) * k * OD_LIMITS.step;
        Z[k] = o.z + Math.cos(o.h) * k * OD_LIMITS.step;
      }
      return { X, Z, k0: 0, n, line: null };
    }
    const Ln = o.drv.line;
    const k0 = Math.max(0, Math.min(Ln.n - 1, Math.round(o.s)));
    return { X: Ln.x, Z: Ln.z, k0, n: Math.min(Ln.n, k0 + L.sensor + 12), line: Ln, chain: o.drv.chain, s: o.s };
  };
  const all = E ? vehs.concat([E]) : vehs.slice();
  // --- Junction participants.
  const parts = new Map();
  const add = (jnId, p) => {
    let l = parts.get(jnId);
    if (!l) parts.set(jnId, (l = []));
    l.push(p);
  };
  const movers = [];
  const byId = new Map();
  for (const o of all) byId.set(o.id, o);
  for (const o of all) {
    o.stopAt = null;
    if (o.fixed || (!o.isEgo && !o.drv)) continue;
    const path = pathOf(o);
    o._path = path;
    if (path.line) {
      const look = (o.v * o.v) / (2 * L.stopDecel) + L.decide + 40;
      const mv = otMovements(sim, path.chain, path.line, path.s, o.cOff + o.length / 2, o.length / 2 - o.cOff, look);
      // A grant lasts while its junction is ahead or the vehicle is still in it.
      const live = new Set();
      for (const m of mv.held) live.add(m.key);
      for (const m of mv.ahead) live.add(m.key);
      for (const key of o.commits) if (!live.has(key)) o.commits.delete(key);
      for (const m of mv.held) add(m.jn.id, { o, id: o.id, a: m.a, b: m.b, committed: true, dStop: -1, eta: 0, v: o.v, manual: false });
      let first = -1;
      // The vehicle ahead (last frame's): behind one that waits before the
      // same junction's stop line, a vehicle queues. It neither asks for
      // that junction nor keeps a grant it has not used (from the back of
      // the queue it would hold the junction), and stops at the line.
      const ld = o.isEgo ? SE.lead : o.lead;
      const ldv = ld && !ld.merge ? byId.get(ld.id) : null;
      mv.ahead.forEach((m, k) => {
        if (ldv && m.dStop > 0 && ld.gap < m.dStop && !otHolds(ldv, m.jn.id)) {
          o.commits.delete(m.key);
          m.queued = true;
        }
        let committed = o.commits.has(m.key);
        if (!committed && m.dStop <= 0 && o.v > 1 && o.waitKey !== m.key) {
          // Past the stop line at speed, never asked to wait there: it is in.
          committed = true;
          o.commits.add(m.key);
          o.goT = sim.t;
        }
        const p = { o, id: o.id, a: m.a, b: m.b, committed, dStop: m.dStop, eta: m.dStop / Math.max(o.v, 1), v: o.v, manual: false };
        m.p = p;
        add(m.jn.id, p);
        if (!committed && first < 0) first = k;
      });
      if (first >= 0) {
        // The junctions with no room to wait between them go as one.
        const group = [mv.ahead[first]];
        for (let k = first + 1; k < mv.ahead.length; k++) {
          if (mv.ahead[k].stopPos - mv.ahead[k - 1].exitPos >= o.length + 1) break;
          group.push(mv.ahead[k]);
        }
        movers.push({ o, group });
      } else o.waitS = 0;
    } else if (o.isEgo) {
      // The driven ego: its arc, and the junction it nears or stands in.
      const a = odLocateArc(ctx, o.x, o.z, o.h);
      if (a) {
        for (const [vid, toward] of [[a.to, true], [a.from, false]]) {
          const jn = otJunction(sim, vid);
          if (!jn) continue;
          const d = Math.hypot(o.x - jn.x, o.z - jn.z);
          const inside = d < jn.R + 3;
          const near = toward && d < otStopDist(sim, jn, a.index) + 30 && o.v > 1;
          if (inside || near) add(jn.id, { o, id: 0, a: toward ? a.index : -2, b: -1, committed: inside, dStop: d, eta: d / Math.max(o.v, 1), v: o.v, manual: true });
        }
      }
    }
  }
  // --- Who may go: in id order, so a grant holds later vehicles this frame.
  movers.sort((m1, m2) => m1.o.id - m2.o.id);
  for (const { o, group } of movers) {
    const n = group[0];
    const decide = (o.v * o.v) / (2 * L.stopDecel) + L.decide;
    if (n.dStop > decide) {
      o.waitS = 0;
      continue;
    }
    if (n.queued) {
      o.waitS = 0;
      o.stopAt = n.dStop;
      continue;
    }
    const blockers = [];
    for (const m of group) {
      for (const q of parts.get(m.jn.id)) {
        if (q.o === o) continue;
        if (!otConflict(sim, m.jn, m.a, m.b, q.a, q.b)) continue;
        if (q.committed) blockers.push(q);
        else if (otPriority(sim, m.jn, q, m.p) && (q.dStop < L.gapM || q.eta < L.gapS)) blockers.push(q);
      }
    }
    // One already told to wait here is stopping, even a little past the line.
    const canStop = o.waitKey === n.key || n.dStop > (o.v * o.v) / (2 * L.brake);
    let go = !blockers.length || !canStop;
    if (!go && o.v < 0.5 && o.waitS > L.deadlockS && blockers.every((q) => !q.committed && !q.manual && q.v < 0.5 && (q.o.waitS || 0) <= o.waitS)) {
      go = true;
      sim.stats.deadlocks += 1;
    }
    if (go) {
      for (const m of group) {
        m.p.committed = true;
        o.commits.add(m.key);
      }
      o.goT = sim.t;
      o.waitS = 0;
      o.waitKey = null;
    } else {
      if (!o.waitS && !o.waiting) sim.stats.yields += 1;
      o.stopAt = n.dStop;
      o.waitKey = n.key;
      if (o.v < 0.5) o.waitS += dt;
    }
  }
  // --- Following, then the speed each vehicle drives.
  for (const o of all) {
    if (o.isEgo && !o.drv) {
      // The driven ego: only its lead, for telemetry.
      const path = o._path || pathOf(o);
      sim.ego.lead = otSense(o, path.X, path.Z, path.k0, path.n, vehs, null);
      sim.ego.cap = null;
      continue;
    }
    if (o.fixed) continue;
    const path = o._path;
    const waiting = o.stopAt != null;
    o.waiting = waiting;
    if (o.isEgo) {
      const lead = otSense(o, path.X, path.Z, path.k0, path.n, vehs, null);
      sim.ego.lead = lead;
      o.mergeFor = lead && lead.merge ? lead.id : null;
      sim.ego.mergeFor = o.mergeFor;
      // The autopilot does not see a stopped-vehicle event (as on the rural road).
      const seen = lead && lead.o.event ? otSense(o, path.X, path.Z, path.k0, path.n, vehs, (q) => q.event) : lead;
      let speed = otFollow(seen, o.v, Infinity);
      let why = seen && speed < Infinity ? 'follow' : null;
      if (waiting) {
        const st = otStopSpeed(o.stopAt);
        if (st < speed) {
          speed = st;
          why = 'yield';
        }
      }
      sim.ego.cap = why ? { speed, why, lead: seen ? seen.id : null } : null;
      sim.ego.goT = o.goT;
      sim.ego.waitS = o.waitS;
      sim.ego.waiting = waiting;
      sim.ego.waitKey = o.waitKey;
      continue;
    }
    if (o.mode === 'crashed') {
      o.crashS += dt;
      o.target = 0;
      if (o.crashS > L.recoverS) {
        o.mode = 'driving';
        o.crashS = 0;
      }
      continue;
    }
    const lead = otSense(o, path.X, path.Z, path.k0, path.n, all, (q) => {
      // Two vehicles that cross in one junction: the one that went later
      // waits for the earlier, which drives on.
      if (!o.commits.size || !q.commits || !q.commits.size || !(q.goT > o.goT) || Math.abs(Math.sin(o.h - q.h)) < 0.7) return false;
      for (const k of o.commits) {
        const vid = k.slice(0, k.indexOf(':') + 1);
        for (const k2 of q.commits) if (k2.startsWith(vid) && k2 !== k) return true;
      }
      return false;
    });
    o.lead = lead ? { gap: lead.gap, speed: lead.speed, id: lead.id, merge: lead.merge } : null;
    o.mergeFor = lead && lead.merge ? lead.id : null;
    const line = o.drv.line;
    const k = Math.max(0, Math.min(line.n - 1, Math.floor(o.s)));
    const vi = Math.min(line.n - 1, k + Math.max(1, Math.round(o.v * OD_LIMITS.speedLead)));
    const cruise = Math.min(o.cruise, line.v[k], line.v[vi]);
    let target = otFollow(lead, o.v, cruise);
    if (waiting) target = Math.min(target, otStopSpeed(o.stopAt));
    o.target = target;
  }
  // --- Move.
  for (const o of vehs) {
    if (o.fixed || o.mode === 'stopped') {
      o.v = 0;
      continue;
    }
    const rate = o.target > o.v ? L.accel : L.brake;
    o.v += Math.max(-rate * dt, Math.min(rate * dt, o.target - o.v));
    if (o.v < 0.02 && o.target === 0) o.v = 0;
    if (o.v > 0) {
      const line = o.drv.line;
      o.s += (o.v * dt) / OD_LIMITS.step;
      otPose(o);
      odStep(o.drv, o.x, o.z, o.h, o.v);
      if (o.drv.line !== line) {
        // The line was planned afresh: find the vehicle on it again.
        otProject(o);
        otPose(o);
      }
    }
  }
  // --- Contacts (oriented boxes).
  const fresh = [];
  for (let i = 0; i < all.length; i++) {
    const A = all[i];
    for (let j = i + 1; j < all.length; j++) {
      const B = all[j];
      const was = A.contact.has(B.id);
      if (Math.abs(A.x - B.x) > 12 || Math.abs(A.z - B.z) > 12 || !otOverlap(A, B)) {
        if (was) {
          A.contact.delete(B.id);
          B.contact.delete(A.id);
        }
        continue;
      }
      if (was) continue;
      A.contact.add(B.id);
      B.contact.add(A.id);
      const rel = Math.hypot(A.v * Math.sin(A.h) - B.v * Math.sin(B.h), A.v * Math.cos(A.h) - B.v * Math.cos(B.h));
      sim.stats.contacts += 1;
      if (A.isEgo || B.isEgo) {
        const npc = A.isEgo ? B : A;
        sim.stats.egoContacts += 1;
        if (npc.mode === 'driving') npc.mode = 'crashed';
        npc.crashS = 0;
        fresh.push({ a: npc.id, b: 'ego', rel });
        continue;
      }
      // The rear vehicle (the one whose front faces the other) takes the blame.
      const ahead = (P, Q) => Math.sin(P.h) * (Q.x - P.x) + Math.cos(P.h) * (Q.z - P.z);
      const rear = ahead(A, B) > ahead(B, A) ? A : B;
      if (rear.mode === 'driving') rear.mode = 'crashed';
      rear.crashS = 0;
      fresh.push({ a: rear.id, b: rear === A ? B.id : A.id, rel });
    }
  }
  return fresh;
}

/** Whether the bodies of two participants overlap (separating axes). */
function otOverlap(A, B) {
  const box = (o) => {
    const fx = Math.sin(o.h);
    const fz = Math.cos(o.h);
    return { cx: o.x + fx * o.cOff, cz: o.z + fz * o.cOff, fx, fz, rx: -fz, rz: fx, hl: o.length / 2, hw: o.width / 2 };
  };
  const a = box(A);
  const b = box(B);
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  for (const [ax, az] of [[a.fx, a.fz], [a.rx, a.rz], [b.fx, b.fz], [b.rx, b.rz]]) {
    const ra = a.hl * Math.abs(a.fx * ax + a.fz * az) + a.hw * Math.abs(a.rx * ax + a.rz * az);
    const rb = b.hl * Math.abs(b.fx * ax + b.fz * az) + b.hw * Math.abs(b.rx * ax + b.rz * az);
    if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
  }
  return true;
}

/**
 * Where a new vehicle may appear: a point on a core arc between
 * spawnMin and spawnMax from the ego (x, z, h), clear of every vehicle by
 * spawnGap, for which `hidden(x, z)` is true (out of the camera's view). With
 * `oncoming` false, only arcs heading within 90° of the ego. Draws from the
 * traffic's generator: { arc, x, z, h, lane } or null.
 */
export function otSpawnPoint(sim, ego, hidden, oncoming) {
  const L = OT_LIMITS;
  const pts = otPoints(sim);
  const cand = [];
  const fx = Math.sin(ego.h);
  const fz = Math.cos(ego.h);
  for (const p of pts) {
    const d = Math.hypot(p.x - ego.x, p.z - ego.z);
    if (d < L.spawnMin || d > L.spawnMax) continue;
    if (oncoming === false && Math.sin(p.h) * fx + Math.cos(p.h) * fz < 0) continue;
    cand.push(p);
  }
  const u = sim.rng.next();
  const w = sim.rng.next();
  if (!cand.length) return null;
  const p = cand[Math.min(cand.length - 1, Math.floor(u * cand.length))];
  for (const v of sim.vehicles) if (Math.hypot(v.x - p.x, v.z - p.z) < L.spawnGap) return null;
  if (Math.hypot(ego.x - p.x, ego.z - p.z) < L.spawnGap) return null;
  if (hidden && !hidden(p.x, p.z)) return null;
  let lane = 0;
  let acc = 0;
  for (let k = 0; k < L.laneShare.length; k++) {
    acc += L.laneShare[k];
    if (w < acc) {
      lane = k;
      break;
    }
  }
  return { arc: p.arc, x: p.x, z: p.z, h: p.h, lane };
}

/**
 * Where a stopped-vehicle event stands: `distance` metres along a line
 * (a driver's, from sample k0) in lane `lane`, as the rural road counts
 * them: 1 the line's own (outer) lane, 2, 3 … further in, -1, -2 … the
 * oncoming lanes from the outer one. Returns { ok, x, z, h, arc, k } or
 * { ok: false, error, message }.
 */
export function otEventPose(sim, line, chain, k0, distance, lane) {
  const ctx = sim.ctx;
  const k = Math.round(k0 + distance / OD_LIMITS.step);
  if (!line || k >= line.n - 1) return { ok: false, error: 'bad_value', message: 'road not planned that far ahead' };
  const arc = chain[line.e[k]];
  const A = ctx.graph.arcs[arc];
  const tx = line.x[k + 1] - line.x[k];
  const tz = line.z[k + 1] - line.z[k];
  const tl = Math.hypot(tx, tz) || 1;
  const fx = tx / tl;
  const fz = tz / tl;
  // The driver's right of travel.
  const rx = -fz;
  const rz = fx;
  const own = owLanes(ctx.streetOf[arc], A.dir, ctx.hand);
  const c0 = own.centres.length ? own.centres[0] : 0;
  let off = 0;
  let h = Math.atan2(fx, fz);
  let onArc = arc;
  if (lane > 0) {
    if (lane > own.centres.length) return { ok: false, error: 'bad_value', message: 'no such lane at target position' };
    off = own.centres[lane - 1] - c0;
  } else {
    const rev = ctx.graph.arcs[arc ^ 1];
    const back = rev ? owLanes(ctx.streetOf[arc], rev.dir, ctx.hand) : null;
    const s = ctx.streetOf[arc];
    if (!rev || !back || !(A.dir > 0 ? s.lanesB : s.lanesF) || -lane > back.centres.length) return { ok: false, error: 'bad_value', message: 'no such lane at target position' };
    // Seen from the line's way, an oncoming lane centre lies -centre to the right.
    off = -back.centres[-lane - 1] - c0;
    h += Math.PI;
    onArc = rev.index;
  }
  return { ok: true, x: line.x[k] + rx * off, z: line.z[k] + rz * off, h, arc: onArc, k };
}

/** The traffic's state for an API: per vehicle id, mode, lane, speed, edge, place. */
export function otState(sim) {
  const ctx = sim.ctx;
  return sim.vehicles.map((v) => ({
    id: v.id,
    mode: v.mode,
    lane: v.lane + 1,
    speed: Math.round(v.v * 10) / 10,
    edge: v.arc >= 0 ? ctx.graph.arcs[v.arc].id : null,
    x: Math.round(v.x * 10) / 10,
    z: Math.round(v.z * 10) / 10,
    h: Math.round(v.h * 1000) / 1000,
    event: v.event,
    waiting: !!v.waiting,
  }));
}
