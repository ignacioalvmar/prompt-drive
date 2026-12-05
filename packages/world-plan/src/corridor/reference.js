// The reference line of a map corridor (worlds-plan.md §4.6, WP13).
//
// The engine road can turn at most BT_MAX * RL = 0.69 rad per 10 m node, so a
// route's centreline cannot be followed corner for corner. The reference is
// the line the corridor is marched along instead:
//
//   1. the route's polyline, with a straight lead-in of CORRIDOR_LEAD metres
//      before its start (nodes 0-6 of the engine road, which must be straight)
//      and a straight run-out of CORRIDOR_RUNOUT metres after its end;
//   2. kinks of the same hand that are too close to be filleted one by one at
//      R_FILLET_MIN merge into one corner where their outer legs meet, so a
//      chamfered junction corner or a tight curve drawn as many short pieces
//      becomes one corner. A merged corner sharper than THETA_MAX is an error;
//   3. kinks of opposite hands that are too close for two fillets at
//      R_FILLET_MIN are a jog: the kink whose removal moves the line least
//      goes, if that is at most JOG_TOL metres. A larger jog (an offset
//      crossing, say) is an error: the engine road cannot shift sideways that
//      fast;
//   4. every corner is filleted with a circular arc, at R_FILLET where both
//      legs have room and at a smaller radius, never below R_FILLET_MIN,
//      where they do not. A small kink (at most SMOOTH_KINK_MAX) is mostly a
//      curve drawn as a polyline: its fillet then also takes up to SMOOTH_T
//      metres of the room its legs have left, so a curve drawn every few
//      metres comes out with an even radius instead of short arcs between
//      straights.
//
// The result is a dense polyline (arcs in chords of at most REF_ARC_STEP m and
// 2 degrees) with its arc length, ready for the march (corridor/march.js).
// Positions are metres in the world frame (x east, z south).

import { R_FILLET, R_FILLET_MIN, THETA_MAX } from '../constants.js';
import { headingDiff } from '../route/graph.js';

/** Straight lead-in before the route start (m): nodes 0-6, the car spawns on node 5. */
export const CORRIDOR_LEAD = 60;

/** Straight run-out after the route end (m) that the march aims along. */
export const CORRIDOR_RUNOUT = 300;

/** Longest chord of a filleted arc in the reference (m); chords also turn 2 degrees at most. */
export const REF_ARC_STEP = 0.5;

/** Metres over which the start and end headings of a route are measured. */
export const REF_END_SPAN = 15;

/** Largest sideways move (m) of the line when a jog between opposite-hand kinks is smoothed away. */
export const JOG_TOL = 1.5;

/** Kinks up to this angle (radians, 20 degrees) may take a longer fillet, up to SMOOTH_T. */
export const SMOOTH_KINK_MAX = (20 * Math.PI) / 180;

/** Longest setback (m) a small kink's fillet takes from the room its legs have left. */
export const SMOOTH_T = 15;

// Angles a hair over a limit (atan2 rounding) still count as on it.
const ANGLE_EPS = 1e-9;

const ARC_ANGLE_STEP = (2 * Math.PI) / 180;
const degOf = (r) => Math.round((Math.abs(r) * 1800) / Math.PI) / 10;

function dist(ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Drop repeated points (closer than 1 cm) and points where the line does not turn. */
export function cleanPolyline(pts) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && dist(q[0], q[1], p[0], p[1]) < 0.01) continue;
    out.push([p[0], p[1]]);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = Math.atan2(out[i][1] - out[i - 1][1], out[i][0] - out[i - 1][0]);
    const b = Math.atan2(out[i + 1][1] - out[i][1], out[i + 1][0] - out[i][0]);
    if (Math.abs(headingDiff(a, b)) < 1e-9) out.splice(i, 1);
  }
  return out;
}

// Heading from the first point over `span` metres of the polyline.
function spanHeading(pts, span) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0 && acc + d >= span) {
      const t = (span - acc) / d;
      return Math.atan2(pts[i - 1][1] + t * dz - pts[0][1], pts[i - 1][0] + t * dx - pts[0][0]);
    }
    acc += d;
  }
  const n = pts.length - 1;
  return Math.atan2(pts[n][1] - pts[0][1], pts[n][0] - pts[0][0]);
}

function fail(code, message, where) {
  return { ok: false, code, message, where };
}

/**
 * Build the reference line of a route polyline `pts` ([[x, z], ...] metres,
 * start to end). Returns `{ ok: true, xs, zs, cum, total, pose0: { x, z, a },
 * sStart, sEnd, corners }` where `corners` lists each filleted corner
 * `{ x, z, theta, r, t, kinks, at: [x, z] }` (theta radians, + right; `at` the
 * first route kink it stands for), or `{ ok: false, code, message, where }`
 * with code `route_too_short`, `turn_too_sharp` or `turn_too_tight`.
 */
export function buildReference(pts) {
  const P = cleanPolyline(pts);
  let len = 0;
  for (let i = 1; i < P.length; i++) len += dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]);
  if (P.length < 2 || len < 20) return fail('route_too_short', 'the route is ' + len.toFixed(1) + ' m long; a map route needs at least 20 m');
  const a0 = spanHeading(P, REF_END_SPAN);
  const aE = spanHeading(P.slice().reverse(), REF_END_SPAN) + Math.PI;
  const S = P[0];
  const E = P[P.length - 1];
  const lead = [S[0] - CORRIDOR_LEAD * Math.cos(a0), S[1] - CORRIDOR_LEAD * Math.sin(a0)];
  const out = [E[0] + CORRIDOR_RUNOUT * Math.cos(aE), E[1] + CORRIDOR_RUNOUT * Math.sin(aE)];
  const line = cleanPolyline([lead].concat(P, [out]));

  // Vertices with their turn; `at` is where the corner was first seen.
  const V = line.map((p) => ({ x: p[0], z: p[1], th: 0, kinks: 0, at: [p[0], p[1]] }));
  const n = V.length;
  for (let i = 1; i < n - 1; i++) {
    const a = Math.atan2(V[i].z - V[i - 1].z, V[i].x - V[i - 1].x);
    const b = Math.atan2(V[i + 1].z - V[i].z, V[i + 1].x - V[i].x);
    V[i].th = headingDiff(a, b);
    V[i].kinks = 1;
  }
  const tanH = (th) => Math.tan(Math.abs(th) / 2);
  const sharp = (v, span) =>
    fail('turn_too_sharp', 'the route turns ' + degOf(v.th) + ' degrees ' + (v.th < 0 ? 'left' : 'right') +
      (span > 0 ? ' within ' + span.toFixed(1) + ' m' : '') + ' at (' + v.at[0].toFixed(1) + ', ' + v.at[1].toFixed(1) +
      '); the engine road takes at most ' + degOf(THETA_MAX) + ' degrees in one corner', { x: v.at[0], z: v.at[1], angle: v.th });

  const turnAt = (k) =>
    headingDiff(Math.atan2(V[k].z - V[k - 1].z, V[k].x - V[k - 1].x), Math.atan2(V[k + 1].z - V[k].z, V[k + 1].x - V[k].x));
  // Distance of V[k] from the line through its neighbours.
  const offLine = (k) => {
    const a = V[k - 1];
    const b = V[k + 1];
    const l = dist(a.x, a.z, b.x, b.z);
    return l > 0 ? Math.abs((b.x - a.x) * (V[k].z - a.z) - (b.z - a.z) * (V[k].x - a.x)) / l : dist(a.x, a.z, V[k].x, V[k].z);
  };

  // 2 and 3. Merge same-hand neighbours and smooth jogs that do not fit at R_FILLET_MIN.
  let i = 1;
  while (i < V.length - 2) {
    const A = V[i];
    const B = V[i + 1];
    const L = dist(A.x, A.z, B.x, B.z);
    if (A.th === 0 || B.th === 0 || L >= R_FILLET_MIN * (tanH(A.th) + tanH(B.th))) {
      i++;
      continue;
    }
    if ((A.th > 0) === (B.th > 0)) {
      const th = A.th + B.th;
      if (Math.abs(th) > THETA_MAX + ANGLE_EPS) return sharp({ th, at: A.at }, L);
      const P0 = V[i - 1];
      const din = Math.atan2(A.z - P0.z, A.x - P0.x);
      const u = (L * Math.sin(Math.abs(B.th))) / Math.sin(Math.abs(A.th) + Math.abs(B.th));
      V.splice(i, 2, { x: A.x + u * Math.cos(din), z: A.z + u * Math.sin(din), th, kinks: A.kinks + B.kinks, at: A.at });
    } else {
      const dA = offLine(i);
      const dB = offLine(i + 1);
      const drop = dA <= dB ? i : i + 1;
      if (Math.min(dA, dB) > JOG_TOL) {
        const need = R_FILLET_MIN * (tanH(A.th) + tanH(B.th));
        return fail('turn_too_tight', 'the route turns ' + degOf(A.th) + ' degrees ' + (A.th < 0 ? 'left' : 'right') + ' and ' +
          degOf(B.th) + ' degrees ' + (B.th < 0 ? 'left' : 'right') + ' only ' + L.toFixed(1) + ' m apart at (' +
          A.at[0].toFixed(1) + ', ' + A.at[1].toFixed(1) + '); the engine road needs ' + need.toFixed(1) +
          ' m between them (radius ' + R_FILLET_MIN + ' m), and smoothing the jog would move it ' + Math.min(dA, dB).toFixed(1) + ' m',
          { x: A.at[0], z: A.at[1], angle: A.th, angle2: B.th, length: L });
      }
      const keep = V[drop === i ? i + 1 : i];
      V.splice(drop, 1);
      keep.kinks += 1;
      for (const k of [drop - 1, drop]) if (k >= 1 && k < V.length - 1) V[k].th = turnAt(k);
    }
    // The turns of up to two vertices back may have changed: look at their pairs again.
    i = Math.max(1, i - 2);
  }
  for (let k = 1; k < V.length - 1; k++) if (Math.abs(V[k].th) > THETA_MAX + ANGLE_EPS) return sharp(V[k], 0);

  // 3. Setbacks: R_FILLET where both legs have room, else scaled down so the
  // two fillets of each leg meet at most.
  const m = V.length;
  const want = V.map((v, k) => (k === 0 || k === m - 1 ? 0 : R_FILLET * tanH(v.th)));
  const scale = V.map(() => 1);
  for (let j = 0; j < m - 1; j++) {
    const L = dist(V[j].x, V[j].z, V[j + 1].x, V[j + 1].z);
    const demand = want[j] + want[j + 1];
    if (demand > L) {
      const f = L / demand;
      if (f < scale[j]) scale[j] = f;
      if (f < scale[j + 1]) scale[j + 1] = f;
    }
  }

  const setback = want.map((w, k) => w * scale[k]);
  const segLen = [];
  for (let j = 0; j < m - 1; j++) segLen.push(dist(V[j].x, V[j].z, V[j + 1].x, V[j + 1].z));
  // Room each leg has left; a small kink takes up to half of it on both sides.
  const room = segLen.map((L, j) => Math.max(0, L - setback[j] - setback[j + 1]));
  const setbackFinal = setback.slice();
  for (let k = 1; k < m - 1; k++) {
    const th = Math.abs(V[k].th);
    if (th === 0 || th > SMOOTH_KINK_MAX) continue;
    const ext = Math.min(SMOOTH_T, setback[k] + Math.min(room[k - 1], room[k]) / 2);
    if (ext > setback[k]) setbackFinal[k] = ext;
  }

  // 5. Dense polyline.
  const xs = [V[0].x];
  const zs = [V[0].z];
  const push = (x, z) => {
    const k = xs.length - 1;
    if (dist(xs[k], zs[k], x, z) < 1e-9) return;
    xs.push(x);
    zs.push(z);
  };
  const corners = [];
  for (let k = 1; k < m - 1; k++) {
    const v = V[k];
    const t = setbackFinal[k];
    if (v.th === 0 || !(t > 0)) {
      push(v.x, v.z);
      continue;
    }
    const r = t / tanH(v.th);
    const hin = Math.atan2(v.z - V[k - 1].z, v.x - V[k - 1].x);
    const hout = Math.atan2(V[k + 1].z - v.z, V[k + 1].x - v.x);
    const t1x = v.x - t * Math.cos(hin);
    const t1z = v.z - t * Math.sin(hin);
    const sg = v.th > 0 ? 1 : -1;
    const cx = t1x - sg * r * Math.sin(hin);
    const cz = t1z + sg * r * Math.cos(hin);
    const ang = Math.abs(v.th);
    const steps = Math.max(1, Math.ceil(Math.max(ang / ARC_ANGLE_STEP, (r * ang) / REF_ARC_STEP)));
    push(t1x, t1z);
    for (let s = 1; s < steps; s++) {
      const h = hin + (sg * ang * s) / steps;
      push(cx + sg * r * Math.sin(h), cz - sg * r * Math.cos(h));
    }
    push(v.x + t * Math.cos(hout), v.z + t * Math.sin(hout));
    corners.push({ x: v.x, z: v.z, theta: v.th, r, t, kinks: v.kinks, at: v.at });
  }
  push(V[m - 1].x, V[m - 1].z);
  const cum = [0];
  for (let k = 1; k < xs.length; k++) cum.push(cum[k - 1] + dist(xs[k - 1], zs[k - 1], xs[k], zs[k]));
  const total = cum[cum.length - 1];
  return {
    ok: true,
    xs,
    zs,
    cum,
    total,
    pose0: { x: lead[0], z: lead[1], a: a0 },
    sStart: CORRIDOR_LEAD,
    sEnd: total - CORRIDOR_RUNOUT,
    corners,
  };
}

/** Index of the reference segment that holds arc length s (binary search). */
export function refSegmentAt(ref, s) {
  const c = ref.cum;
  let lo = 0;
  let hi = c.length - 2;
  if (s <= 0) return 0;
  if (s >= c[hi]) return hi;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (c[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Distance from (x, z) to the reference, searched within `win` metres of arc length around `s`. */
export function refDistance(ref, x, z, s, win) {
  const w = win == null ? 20 : win;
  let j = refSegmentAt(ref, s - w);
  const j1 = refSegmentAt(ref, s + w);
  let best = Infinity;
  for (; j <= j1; j++) {
    const ax = ref.xs[j];
    const az = ref.zs[j];
    const dx = ref.xs[j + 1] - ax;
    const dz = ref.zs[j + 1] - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = ax + t * dx - x;
    const ez = az + t * dz - z;
    const d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
