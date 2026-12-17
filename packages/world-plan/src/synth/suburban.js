// Suburban layout rules (worlds-plan.md §4.10, WP18): an endless, curvy
// collector road drawn from a seed.
//
// The road alternates a straight (80-300 m) with a curve: a clothoid
// transition, an arc of radius 40-200 m and a transition back, turning 15-90°
// in all. The heading stays within ±100° of the heading at node 0 (the drift
// direction), and a curve prefers to turn back toward it the further the road
// has strayed.
//
// Unlike the highway's ±60°, ±100° alone does not keep the road off itself
// (two legs heading ±100° can meet). So every curve is checked before it is
// used, on the engine's own nodes: the source replays the recurrence over the
// quantised steers the corridor will serve (corridor/steer.js), from the
// curve's straight to SUBURBAN_RULES.lookahead metres of straight beyond it,
// and rejects it when
//
//   near  a node comes within `near.distance` of one fewer than `near.nodes`
//         nodes back after the road went away from it and came back (the
//         turn-aware self-proximity rule of corridor/proximity.js,
//         `excursion`); a corner's two legs are one pass
//   far   a node comes within `far.distance` of one `near.nodes` to
//         `far.nodes` nodes back
//
// `near` is the self-proximity rule itself (Appendix A). `far` keeps two
// passes of the road far enough apart that the scenery planned round one
// (houses and cul-de-sacs up to about 110 m out, suburb/plan.js) never reaches
// the other, and it rules out U-turns. It reaches 1,000 nodes back, as far as
// the engine builds its far terrain ahead, so the scenery plan of a chunk only
// needs the road 64 nodes either side of it.
//
// A rejected curve is drawn again, up to `attempts` times; then the road
// turns back to the drift direction on the widest arc. If even that is
// rejected (it never is in the tests) it is used anyway and counted
// (stats().forced).
//
// Each attempt draws four numbers, always in the same order: straight length,
// radius, turn and direction. suburbanFeatureSource(rng) is the `next` of a
// curvature profile (profile.js); rng is a createSynthRng (rng.js) on the
// SUBURBAN_STREAM of the seed. The profile asks for features in order, so the
// checks see the same history on every load and the road is a pure function
// of the seed.
//
// SUBURBAN_LANES and SUBURBAN_DECO are what the facade stamps on every node:
// one lane each way at 50 km/h, and the suburban street kit (kerb, verge,
// sidewalk) with its houses and cul-de-sacs (suburb/plan.js).
//
// This file is bundled into static/js/world.js as is: keep it free of imports.
// Top-level names other than the exports carry the SU_ / su prefix.

/** Bump when the layout a seed produces changes. */
export const SUBURBAN_VERSION = 1;

/** Random stream of the suburban layout. */
export const SUBURBAN_STREAM = 'suburban/layout/v1';

const SU_DEG = Math.PI / 180;

export const SUBURBAN_RULES = Object.freeze({
  // Metres of straight before each curve (and at the start).
  straight: Object.freeze({ min: 80, max: 300 }),
  // Metres of radius of each arc.
  radius: Object.freeze({ min: 40, max: 200 }),
  // Total turn of one curve, transitions included (rad).
  turn: Object.freeze({ min: 15 * SU_DEG, max: 90 * SU_DEG }),
  // Clothoid transition: R / 3, rounded to 10 m, within [min, max] metres, and
  // at most half the curve's length.
  transition: Object.freeze({ ratio: 1 / 3, min: 20, max: 60 }),
  // Largest heading offset from node 0's heading (rad).
  drift: 100 * SU_DEG,
  // Self-avoidance (see header): metres and nodes.
  near: Object.freeze({ distance: 70, nodes: 64 }),
  far: Object.freeze({ distance: 240, nodes: 1000 }),
  // Metres of straight beyond each curve checked with it.
  lookahead: 300,
  // Draws of a curve before it falls back to turning home.
  attempts: 12,
});

/**
 * Lanes of the suburban collector: one 3.25 m lane each way at 50 km/h
 * (13.9 m/s).
 */
export const SUBURBAN_LANES = Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3.25, vmax: 13.9 })]]);

/** Roadside of the suburban collector: the suburban profile (and street kit) everywhere. */
export const SUBURBAN_DECO = Object.freeze([[1, 'suburban']]);

/** Clothoid length (m) for an arc of radius r in a curve turning `turn` rad. */
export function suburbanTransition(r, turn) {
  const t = SUBURBAN_RULES.transition;
  const lt = Math.min(t.max, Math.max(t.min, Math.round((r * t.ratio) / 10) * 10));
  // Both transitions together turn k * lt: keep at least half the turn on the arc.
  return Math.min(lt, (turn * r) / 2);
}

// The engine recurrence and the corridor's quantisation, restated (this file
// has no imports): RL, node length, leg, steer quantum.
const SU_RL = 0.463;
const SU_STEP = 10;
const SU_LEG = 5;
const SU_QUANT = 1e4;
const SU_LIMIT = 15000;
// Grid cells of the node history (m), and the key of a cell.
const SU_KEY_OFFSET = 1048576;
const SU_KEY_SPAN = 2097152;

function suWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

function suKey(cx, cz) {
  return (cx + SU_KEY_OFFSET) * SU_KEY_SPAN + (cz + SU_KEY_OFFSET);
}

/**
 * Feature source of the suburban collector (see header). Each call returns
 * one feature { len, k0, k1, kind }; a curve is queued as four (straight,
 * transition, arc, transition) and handed out one at a time. `next.stats()`
 * counts groups, attempts, rejections, fallbacks and forced curves, and gives
 * the last fixed node { i, x, z, a } (`frontier`, with node 0 at x = z = 0,
 * a = π / 2). `rules` replaces SUBURBAN_RULES (tests only).
 */
export function suburbanFeatureSource(rng, rules) {
  const R = rules || SUBURBAN_RULES;
  const queue = [];
  const stats = { groups: 0, attempts: 0, rejected: 0, fallbacks: 0, forced: 0, nodes: 0 };
  // Fixed engine nodes: node i at hx[i - base], hz[i - base]. F is the last
  // node whose steer is known (its s is at or before the end of the features
  // handed out); pose and cumulative steer (quanta) of node F.
  let base = 0;
  let hx = [0];
  let hz = [0];
  let F = 0;
  let pose = { x: 0, z: 0, a: Math.PI / 2 };
  let target = 0;
  const cell = R.far.distance;
  let grid = new Map();
  // Candidate nodes F + 1 .. (scratch).
  let cx = [];
  let cz = [];
  let ca = [];
  let ct = [];
  const local = Math.ceil(40 / SU_STEP);

  function gridAdd(i, x, z) {
    const k = suKey(Math.floor(x / cell), Math.floor(z / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(i);
  }
  gridAdd(0, 0, 0);

  function trim() {
    // Keep the nodes the rules can still reach.
    const keep = F - R.far.nodes - 8;
    if (keep <= base + 1024) return;
    hx = hx.slice(keep - base);
    hz = hz.slice(keep - base);
    base = keep;
    grid = new Map();
    for (let i = base; i <= F; i++) gridAdd(i, hx[i - base], hz[i - base]);
  }

  // Heading offset at s of candidate features `fs` (each { s0, len, k0, k1,
  // th0 }, as profile.js stores them), `endTh` beyond them.
  function thetaOf(fs, end, endTh, s) {
    if (s >= end) return endTh;
    for (let i = fs.length - 1; i >= 0; i--) {
      const f = fs[i];
      if (f.s0 <= s) {
        const u = Math.min(s - f.s0, f.len);
        return f.th0 + f.k0 * u + ((f.k1 - f.k0) * u * u) / (2 * f.len);
      }
    }
    return fs.length ? fs[0].th0 : endTh;
  }

  /**
   * Replay the engine over candidate features from node F and check the
   * rules; true when the group may be used. Fills cx, cz, ca, ct with nodes
   * F + 1 .. the end of the lookahead (all of them only with `full`; without
   * it the replay stops at the first broken rule).
   */
  function check(fs, end, endTh, full) {
    let ok = true;
    const M = Math.floor((end + R.lookahead) / SU_STEP);
    cx = [];
    cz = [];
    ca = [];
    ct = [];
    let x = pose.x;
    let z = pose.z;
    let a = pose.a;
    let prev = target;
    const pos = (i) => (i <= F ? [hx[i - base], hz[i - base]] : [cx[i - F - 1], cz[i - F - 1]]);
    // Did the road between n and m go farther from n than d (plus tolerance)?
    const wentAway = (n, m, d) => {
      const p = pos(n);
      const r = d + 1 + 0.1 * d;
      const lim = r * r;
      for (let k = n + 1; k < m; k++) {
        const q = pos(k);
        const ex = q[0] - p[0];
        const ez = q[1] - p[1];
        if (ex * ex + ez * ez > lim) return true;
      }
      return false;
    };
    const near2 = R.near.distance * R.near.distance;
    const far2 = R.far.distance * R.far.distance;
    const bad = (n, m, px, pz) => {
      const q = pos(n);
      const ex = q[0] - px;
      const ez = q[1] - pz;
      const d2 = ex * ex + ez * ez;
      const gap = m - n;
      if (gap <= local) return false;
      if (gap <= R.near.nodes) return d2 < near2 && wentAway(n, m, Math.sqrt(d2));
      return d2 < far2;
    };
    for (let m = F + 1; m <= M; m++) {
      const t = Math.round((thetaOf(fs, end, endTh, SU_STEP * m) / SU_RL) * SU_QUANT);
      let d = t - prev;
      if (d > SU_LIMIT) d = SU_LIMIT;
      else if (d < -SU_LIMIT) d = -SU_LIMIT;
      prev = t;
      // stepNode, operation for operation.
      const bT = d / SU_QUANT;
      const na = suWrap(a - bT * SU_RL);
      const ccx = Math.cos(a) * SU_LEG + x;
      const ccz = Math.sin(a) * SU_LEG + z;
      x = Math.cos(na) * SU_LEG + ccx;
      z = Math.sin(na) * SU_LEG + ccz;
      a = na;
      cx.push(x);
      cz.push(z);
      ca.push(a);
      ct.push(t);
      if (!ok || suBroken(m, x, z)) {
        ok = false;
        if (!full) return false;
      }
    }
    return ok;

    // Does node m at (x, z) break a rule? Fixed nodes within reach (the
    // grid), then earlier candidates.
    function suBroken(m, x, z) {
      const gx = Math.floor(x / cell);
      const gz = Math.floor(z / cell);
      for (let i = gx - 1; i <= gx + 1; i++) {
        for (let j = gz - 1; j <= gz + 1; j++) {
          const list = grid.get(suKey(i, j));
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const n = list[q];
            if (n < base || m - n > R.far.nodes) continue;
            if (bad(n, m, x, z)) return true;
          }
        }
      }
      for (let n = Math.max(F + 1, m - R.far.nodes); n < m; n++) {
        if (bad(n, m, x, z)) return true;
      }
      return false;
    }
  }

  /** Make the checked candidate's nodes up to `end` fixed. */
  function commit(end) {
    const last = Math.floor(end / SU_STEP);
    for (let i = F + 1; i <= last; i++) {
      const j = i - F - 1;
      hx.push(cx[j]);
      hz.push(cz[j]);
      gridAdd(i, cx[j], cz[j]);
    }
    if (last > F) {
      const j = last - F - 1;
      pose = { x: cx[j], z: cz[j], a: ca[j] };
      target = ct[j];
      F = last;
    }
    stats.nodes = F;
    trim();
  }

  // Features of a curve group starting at s0 with heading offset th0, as the
  // profile will store them (s0 and th0 accumulated the same way).
  function group(s0, th0, straight, curve) {
    const raw = [{ len: straight, k0: 0, k1: 0, kind: 'straight' }];
    if (curve) {
      const k = curve.sign / curve.radius;
      const lt = suburbanTransition(curve.radius, curve.turn);
      raw.push(
        { len: lt, k0: 0, k1: k, kind: 'transition' },
        { len: curve.turn * curve.radius - lt, k0: k, k1: k, kind: 'arc' },
        { len: lt, k0: k, k1: 0, kind: 'transition' },
      );
    }
    const fs = [];
    let s = s0;
    let th = th0;
    for (const f of raw) {
      fs.push({ s0: s, len: f.len, k0: f.k0, k1: f.k1, th0: th, kind: f.kind });
      th += (f.k0 + f.k1) * 0.5 * f.len;
      s += f.len;
    }
    return { raw, fs, end: s, endTh: th };
  }

  function draw(h) {
    const straight = rng.range(R.straight.min, R.straight.max);
    const radius = rng.range(R.radius.min, R.radius.max);
    const want = rng.range(R.turn.min, R.turn.max);
    const u = rng.next();
    const strayed = Math.min(1, Math.abs(h) / R.drift);
    const back = h > 0 ? -1 : 1;
    let sign = u < 0.5 + 0.5 * strayed ? back : -back;
    let turn = want;
    if (sign !== back || h === 0) {
      // Turning away: fit the turn inside the drift limit, or turn back.
      const room = R.drift - Math.abs(h);
      if (room < R.turn.min) sign = back;
      else turn = Math.min(want, room);
    }
    return { straight, curve: { radius, turn, sign } };
  }

  function suburbanNext(state) {
    if (queue.length) return queue.shift();
    const s0 = state && typeof state.s === 'number' && isFinite(state.s) ? state.s : 0;
    const h = state && typeof state.theta === 'number' && isFinite(state.theta) ? state.theta : 0;
    stats.groups += 1;
    let chosen = null;
    for (let i = 0; i < R.attempts && !chosen; i++) {
      stats.attempts += 1;
      const c = draw(h);
      const g = group(s0, h, c.straight, c.curve);
      if (check(g.fs, g.end, g.endTh)) chosen = g;
      else stats.rejected += 1;
    }
    if (!chosen) {
      // Turn home: back to the drift direction on the widest arc.
      stats.fallbacks += 1;
      const home = Math.abs(h) >= R.turn.min ? { radius: R.radius.max, turn: Math.abs(h), sign: h > 0 ? -1 : 1 } : null;
      chosen = group(s0, h, home ? R.straight.min : R.straight.max, home);
      if (!check(chosen.fs, chosen.end, chosen.endTh, true)) stats.forced += 1;
    }
    commit(chosen.end);
    for (let i = 1; i < chosen.raw.length; i++) queue.push(chosen.raw[i]);
    return chosen.raw[0];
  }
  suburbanNext.stats = () => Object.assign({}, stats, { frontier: { i: F, x: pose.x, z: pose.z, a: pose.a } });
  return suburbanNext;
}
