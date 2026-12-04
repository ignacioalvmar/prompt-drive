// Marching the engine road along a reference line (worlds-plan.md §4.6, WP13).
//
// The engine road is a quadratic B-spline whose control points are STEP
// apart: node k + 1's control point is node k's plus STEP * dir(a[k+1])
// (recurrence.js). The march puts every control point on the reference: from
// control point c[k] it finds the next point of the reference STEP metres away
// and steers towards it,
//
//   bT = -wrap(a_des - a[k]) / RL,  clamped to +-BT_MAX, quantised to 1e-4,
//
// then advances with the shared stepNode, exactly as the engine will. Each
// step aims from where the road really is, so quantisation never accumulates
// (a closed loop). On a straight piece of reference (the control point and
// the aim point on one segment) the steer instead turns the heading onto the
// straight, to within half a quantum, as long as the road is within
// MARCH_STRAIGHT_TOL of it: a straight generally lies between two quantised
// headings, and aiming every node would make the steer chatter +-1 quantum to
// hold the road within a millimetre. Aligned, the road drifts at most
// 0.23 mm per node, and one aimed correction brings it back after about
// 90 nodes. Nodes 0-6 stay straight (the engine spawns the car on node 5 and
// needs its first six steers to be 0); the reference's lead-in makes that free.
//
// trackRoad then measures how far the road (nodes and the spline between
// them) runs from the reference: that is the tracking error, bounded by
// TRACK_BOUND for a feasible corridor.

import { RL, LEG, STEP, BT_MAX, STEER_QUANT } from '../constants.js';
import { stepNode } from '../recurrence.js';
import { headingDiff } from '../route/graph.js';
import { refDistance } from './reference.js';

/** Steers 0..5 (creating nodes 1-6) are 0: the engine starts on a straight. */
export const CORRIDOR_STRAIGHT_START = 6;

/** How far (m) the road may drift from a straight piece of reference before the march aims back at it. */
export const MARCH_STRAIGHT_TOL = 0.02;

// The first point of the reference ahead of segment `seg` at distance STEP
// from (cx, cz): { x, z, seg, s } or null past the end.
function aim(ref, seg, cx, cz) {
  const R2 = STEP * STEP;
  const xs = ref.xs;
  const zs = ref.zs;
  for (let j = seg; j < xs.length - 1; j++) {
    const bx = xs[j + 1] - cx;
    const bz = zs[j + 1] - cz;
    if (bx * bx + bz * bz < R2) continue;
    const dx = xs[j + 1] - xs[j];
    const dz = zs[j + 1] - zs[j];
    const fx = xs[j] - cx;
    const fz = zs[j] - cz;
    const a = dx * dx + dz * dz;
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - R2;
    const disc = b * b - 4 * a * c;
    let t = disc >= 0 ? (-b + Math.sqrt(disc)) / (2 * a) : -b / (2 * a);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return { x: xs[j] + t * dx, z: zs[j] + t * dz, seg: j, s: ref.cum[j] + t * Math.sqrt(a) };
  }
  return null;
}

/**
 * March the engine road along `ref` (corridor/reference.js) from `pose0`
 * until its control points reach `stopAt` metres of the reference (default:
 * 20 m before its end). Returns `{ q, nodes, sc, rawMax, clamped, leadMax }`:
 * `q[k]` the steer creating node k + 1 in quanta (round(bT * 1e4)), `nodes`
 * the road (stepNode output, node 0 = pose0), `sc[k]` the reference arc length
 * at control point c[k], `rawMax` the largest |bT| asked for before clamping
 * (after the lead), `clamped` how many steps were clamped, `leadMax` the
 * largest |bT| the reference asked for on the forced-straight lead.
 */
export function marchReference(ref, pose0, opts) {
  const o = opts || {};
  const stopAt = o.stopAt == null ? ref.total - 20 : o.stopAt;
  const limit = BT_MAX;
  let node = { i: 0, x: pose0.x, z: pose0.z, a: pose0.a };
  const nodes = [node];
  const q = [];
  const sc = [];
  let seg = 0;
  let rawMax = 0;
  let leadMax = 0;
  let clamped = 0;
  for (let k = 0; ; k++) {
    const cx = Math.cos(node.a) * LEG + node.x;
    const cz = Math.sin(node.a) * LEG + node.z;
    if (k === 0) sc.push(LEG);
    const hit = aim(ref, seg, cx, cz);
    if (!hit) break;
    let aDes = Math.atan2(hit.z - cz, hit.x - cx);
    if (hit.seg === seg) {
      // A straight: hold its heading while the road stays close to it.
      const dx = ref.xs[seg + 1] - ref.xs[seg];
      const dz = ref.zs[seg + 1] - ref.zs[seg];
      const l = Math.sqrt(dx * dx + dz * dz);
      const off = Math.abs(dx * (cz - ref.zs[seg]) - dz * (cx - ref.xs[seg])) / l;
      if (off <= MARCH_STRAIGHT_TOL) aDes = Math.atan2(dz, dx);
    }
    const want = -headingDiff(node.a, aDes) / RL;
    let bT = want;
    if (k < CORRIDOR_STRAIGHT_START) {
      if (Math.abs(want) > leadMax) leadMax = Math.abs(want);
      bT = 0;
    } else {
      if (Math.abs(want) > rawMax) rawMax = Math.abs(want);
      if (bT > limit) {
        bT = limit;
        clamped++;
      } else if (bT < -limit) {
        bT = -limit;
        clamped++;
      }
    }
    const qk = Math.round(bT * STEER_QUANT) || 0;
    node = stepNode(node, qk / STEER_QUANT);
    nodes.push(node);
    q.push(qk);
    sc.push(hit.s);
    seg = hit.seg;
    if (hit.s >= stopAt) break;
  }
  return { q, nodes, sc, rawMax, clamped, leadMax };
}

/**
 * Largest distance of the road from the reference over nodes `from`..`to`
 * and the spline between them (sampled at quarter steps). Returns
 * `{ max, node, x, z }`.
 */
export function trackRoad(ref, march, from, to) {
  const nodes = march.nodes;
  const sc = march.sc;
  const last = Math.min(to, nodes.length - 1);
  let best = { max: 0, node: from, x: nodes[from].x, z: nodes[from].z };
  const look = (x, z, s, k) => {
    const d = refDistance(ref, x, z, s, 2 * STEP);
    if (d > best.max) best = { max: d, node: k, x, z };
  };
  for (let k = Math.max(from, 1); k <= last; k++) {
    const p = nodes[k];
    // Node k is the midpoint of control points c[k-1] and c[k].
    const sk = (sc[k - 1] + (k < sc.length ? sc[k] : sc[k - 1] + STEP)) / 2;
    look(p.x, p.z, sk, k);
    if (k + 1 > last) break;
    const n1 = nodes[k + 1];
    for (const t of [0.25, 0.5, 0.75]) {
      const u = 1 - t;
      const x = u * u * p.x + 2 * t * u * n1.cx + t * t * n1.x;
      const z = u * u * p.z + 2 * t * u * n1.cz + t * t * n1.z;
      look(x, z, sk + t * STEP, k);
    }
  }
  return best;
}

/** Reference arc length of node k (between its two control points). */
export function nodeArcLength(march, k) {
  const sc = march.sc;
  if (k <= 0) return 0;
  if (k < sc.length) return (sc[k - 1] + sc[k]) / 2;
  return sc[sc.length - 1] + (k - sc.length + 0.5) * STEP;
}
