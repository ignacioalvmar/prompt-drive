// Urban layout rules (worlds-plan.md §4.10, WP19): an endless walk through a
// lattice of city blocks, drawn from a seed.
//
// The lattice: columns x = X(i) for every integer i, X(0) = 0, 60-150 m apart
// in steps of 10 m (so x ≡ 0 mod 10), and rows z = Z(j) for j >= 0, the first
// 85-145 m north of node 0 and then 80-150 m apart (z ≡ 5 mod 10). The road
// starts at node 0 on column 0 heading north (+z) and walks the lattice:
// heading north it meets each row and goes straight on or turns east or west;
// heading east or west it meets each column and goes straight on or turns
// north. It never heads south, so it meets every row once (crossing it, or
// running along it), and two legs on different rows are at least 80 m apart:
// the road never comes back near itself.
//
// Every turn is the same four-node corner, headings 0, θ1, 45°, 90° - θ1, 90°
// with cos θ1 + sin θ1 = 2 - √2 / 2 (θ1 = 21.09°; steers 0.795, 0.901,
// 0.901, 0.795). The engine moves a node 5 m along its old heading and 5 m
// along its new one (recurrence.js), so the corner advances exactly 25 m and
// moves exactly 25 m sideways: it starts 25 m before the crossing it turns at
// and ends 25 m past it, on the new line. Every node of a leg therefore lies
// on the lattice's 10 m phase (north legs at z ≡ 0, east and west legs at
// x ≡ 5 mod 10), and a crossing falls halfway between two nodes. The scenery
// plan (urban/plan.js) lays its blocks out on the lattice.
//
// The corridor quantises steers like any synthetic world's (corridor/steer.js),
// so the live road drifts off the lattice by about 2e-5 m per metre of east or
// west travel (a heading of ±90° is not a whole number of steer quanta) and by
// a fraction of a millimetre per corner. The plan follows the road, not the
// lattice, where that matters.
//
// Draws: the lattice's spacing comes from a hash of a key that is the first
// thing drawn, so looking a column or row up ahead of the walk never shifts
// the walk's own draws. After that the walk draws one number per decision
// (straight on or turn) and one more for the side of a turn off a north leg,
// always in that order. A turn off a north leg prefers the side back toward
// column 0, more so the farther the road has strayed.
//
// URBAN_LANES and URBAN_DECO are what the facade stamps on every node: one
// 3.25 m lane each way at 50 km/h, and the urban street kit (kerb, 2.2 m
// sidewalk) with the street wall and cross streets of urban/plan.js.
//
// This file is bundled into static/js/world.js (its import is stripped
// there): top-level names other than the exports carry the UR_ / ur prefix.

import { synthHash } from './rng.js';

/** Bump when the layout a seed produces changes. */
export const URBAN_VERSION = 1;

/** Random stream of the urban layout. */
export const URBAN_STREAM = 'urban/layout/v1';

export const URBAN_RULES = Object.freeze({
  // Metres between neighbouring columns (multiples of 10).
  columns: Object.freeze({ min: 60, max: 150 }),
  // Metres from node 0 to the first row (≡ 5 mod 10), then between rows (multiples of 10).
  rows: Object.freeze({ first: Object.freeze([85, 145]), min: 80, max: 150 }),
  // Heading north: chance to turn at a row. Heading east or west: chance to turn north at a column.
  turn: 0.55,
  north: 0.45,
  // Metres east or west of column 0 at which a turn off a north leg heads back 90 % of the time.
  drift: 500,
});

const UR_HALF_PI = Math.PI / 2;
const UR_THETA1 = Math.asin(Math.SQRT2 - 0.5) - Math.PI / 4;

/**
 * The corner: heading changes of its four steps (rad, before the sign of the
 * turn), the metres it runs before and after the crossing (`reach`), and its
 * five nodes in the frame of its first one ([along, sideways toward the turn]).
 */
export const URBAN_CORNER = Object.freeze({
  theta1: UR_THETA1,
  deltas: Object.freeze([UR_THETA1, Math.PI / 4 - UR_THETA1, Math.PI / 4 - UR_THETA1, UR_THETA1]),
  nodes: 4,
  reach: 25,
  points: Object.freeze(urCornerPoints()),
});

function urCornerPoints() {
  const h = [0, UR_THETA1, Math.PI / 4, UR_HALF_PI - UR_THETA1, UR_HALF_PI];
  const out = [Object.freeze([0, 0])];
  let a = 0;
  let b = 0;
  for (let i = 0; i < 4; i++) {
    a += 5 * Math.cos(h[i]) + 5 * Math.cos(h[i + 1]);
    b += 5 * Math.sin(h[i]) + 5 * Math.sin(h[i + 1]);
    out.push(Object.freeze([a, b]));
  }
  return out;
}

/**
 * Lanes of the urban street: one 3.25 m lane each way at 50 km/h (13.9 m/s).
 */
export const URBAN_LANES = Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3.25, vmax: 13.9 })]]);

/** Roadside of the urban street: the urban profile (and street kit) everywhere. */
export const URBAN_DECO = Object.freeze([[1, 'urban']]);

/** Unit vector of a heading ('N' +z, 'E' +x, 'W' -x). */
const UR_DIRS = Object.freeze({ N: Object.freeze([0, 1]), E: Object.freeze([1, 0]), W: Object.freeze([-1, 0]) });

/** Engine heading a of a direction (node 0 heads a = π / 2). */
const UR_HEADING = Object.freeze({ N: UR_HALF_PI, E: 0, W: Math.PI });

/**
 * Sign of a turn: +1 left (the engine's positive steer), -1 right. Seen from
 * above with +x east and +z north, the driver's right is the node normal
 * (-tz, tx), so north to east is a left turn.
 */
export function urbanTurnSign(from, to) {
  if (from === 'N') return to === 'E' ? 1 : -1;
  if (from === 'E') return -1;
  return 1;
}

/**
 * Walk through the lattice (see header) on a createSynthRng of the
 * URBAN_STREAM of the seed. It grows as far as it is asked for; everything it
 * returns is a pure function of the seed and the index asked for.
 *
 *   colX(i), rowZ(j)   lattice lines (m)
 *   ensureNode(k)      decide far enough to place node k
 *   ensureRow(j)       decide every row up to j (the road has left row j)
 *   pieces()           the decisions so far, in order (see piece below)
 *   pieceAt(k)         the piece holding node k (its last node shared with the next)
 *   site(i, j)         what the road does at lattice point (i, j): { n, kind:
 *                      'cross' | 'corner', axis: 'NS' | 'EW' (cross), from, to
 *                      (corner) } or null; only for rows already decided
 *   idealAt(k)         { x, z, a } of node k on the lattice (no quantisation)
 *   stats()            counts
 *
 * A piece: { n, dir, line, at, turn, k0, kc, k1, kEnd, from, x, z }: the
 * road heading `dir` along line `line` (a column index for 'N', a row index
 * for 'E' / 'W') from node k0 at along-coordinate `from` (z for 'N', x for
 * 'E' / 'W') meets lattice line `at` at the lattice point (x, z), level with
 * fractional node kc (halfway between two nodes). With `turn` null it goes
 * straight on and the piece ends 25 m past the point at node kEnd = k1. With
 * a turn ('E' or 'W' off a north leg, 'N' off the others) the corner's first
 * node k1 is 25 m before the point, and the corner ends at kEnd = k1 + 4,
 * 25 m past it on the new line.
 */
export function createUrbanWalk(rng, rules) {
  const R = rules || URBAN_RULES;
  const key = 'urban/' + rng.uint32() + '/' + rng.uint32();
  const gapOf = (tag, i, lo, hi) => lo + 10 * (synthHash(key + '/' + tag + '/' + i)[0] % ((hi - lo) / 10 + 1));
  const east = [0];
  const west = [0];
  const rows = [];

  function colX(i) {
    if (!Number.isInteger(i)) return NaN;
    if (i >= 0) {
      while (east.length <= i) east.push(east[east.length - 1] + gapOf('c', east.length - 1, R.columns.min, R.columns.max));
      return east[i];
    }
    // Column -m sits gap(-m) west of column -m + 1.
    while (west.length <= -i) west.push(west[west.length - 1] - gapOf('c', -west.length, R.columns.min, R.columns.max));
    return west[-i];
  }

  function rowZ(j) {
    if (!Number.isInteger(j) || j < 0) return NaN;
    if (!rows.length) rows.push(gapOf('r', 0, R.rows.first[0], R.rows.first[1]));
    while (rows.length <= j) rows.push(rows[rows.length - 1] + gapOf('r', rows.length, R.rows.min, R.rows.max));
    return rows[j];
  }

  const list = [];
  const sites = new Map();
  const siteKey = (i, j) => (i + 1048576) * 2097152 + j;
  const stats = { pieces: 0, turns: 0, crossings: 0, minColumn: 0, maxColumn: 0 };
  // Frontier: heading, line, the next lattice line it meets, node and along-coordinate.
  let st = { dir: 'N', line: 0, next: 0, k: 0, from: 0 };

  function decide() {
    const n = list.length;
    const d = st.dir;
    const north = d === 'N';
    // The lattice point met and its along-coordinate.
    const x = north ? colX(st.line) : colX(st.next);
    const z = north ? rowZ(st.next) : rowZ(st.line);
    const meet = north ? z : x;
    const sg = d === 'W' ? -1 : 1;
    const u = rng.next();
    let turn = null;
    if (north) {
      if (u < R.turn) {
        // Prefer the side back toward column 0.
        const lean = Math.max(-1, Math.min(1, x / R.drift));
        turn = rng.next() < 0.5 + 0.4 * lean ? 'W' : 'E';
      }
    } else if (u < R.north) {
      turn = 'N';
    }
    const p = { n, dir: d, line: st.line, at: st.next, turn, k0: st.k, from: st.from, x, z, k1: 0, kEnd: 0 };
    if (turn) {
      p.k1 = st.k + Math.round((sg * (meet - st.from) - 25) / 10);
      p.kEnd = p.k1 + 4;
      stats.turns += 1;
      if (north) {
        st = { dir: turn, line: st.next, next: st.line + (turn === 'E' ? 1 : -1), k: p.kEnd, from: x + (turn === 'E' ? 25 : -25) };
        sites.set(siteKey(p.line, p.at), { n, kind: 'corner', from: d, to: turn });
      } else {
        st = { dir: 'N', line: st.next, next: st.line + 1, k: p.kEnd, from: z + 25 };
        sites.set(siteKey(p.at, p.line), { n, kind: 'corner', from: d, to: 'N' });
      }
    } else {
      p.k1 = st.k + Math.round((sg * (meet - st.from) + 25) / 10);
      p.kEnd = p.k1;
      stats.crossings += 1;
      st = { dir: d, line: st.line, next: north ? st.next + 1 : st.next + sg, k: p.kEnd, from: meet + sg * 25 };
      if (north) sites.set(siteKey(p.line, p.at), { n, kind: 'cross', axis: 'NS' });
      else sites.set(siteKey(p.at, p.line), { n, kind: 'cross', axis: 'EW' });
    }
    // Fractional node of the crossing (straight on) or of the lattice point's
    // projection on the incoming leg (a turn): halfway between two nodes.
    p.kc = p.k0 + (sg * (meet - p.from)) / 10;
    const col = north ? p.line : p.at;
    if (col < stats.minColumn) stats.minColumn = col;
    if (col > stats.maxColumn) stats.maxColumn = col;
    list.push(Object.freeze(p));
    stats.pieces += 1;
    return p;
  }

  function ensureNode(k) {
    while (!list.length || list[list.length - 1].kEnd < k) decide();
  }

  /** The road has left row j: every lattice point of rows <= j is decided. */
  function ensureRow(j) {
    while (!(st.dir === 'N' ? st.next > j : st.line > j)) decide();
  }

  function pieceAt(k) {
    const kk = Math.max(0, k);
    ensureNode(kk);
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].kEnd < kk) lo = mid + 1;
      else hi = mid;
    }
    return list[lo];
  }

  function site(i, j) {
    return sites.get(siteKey(i, j)) || null;
  }

  function idealAt(k) {
    const p = pieceAt(k);
    const d = UR_DIRS[p.dir];
    const kk = Math.max(0, k);
    if (kk <= p.k1) {
      const s = p.from + (p.dir === 'W' ? -1 : 1) * 10 * (kk - p.k0);
      return p.dir === 'N' ? { x: p.x, z: s, a: UR_HEADING.N } : { x: s, z: p.z, a: UR_HEADING[p.dir] };
    }
    // In the corner: its points from the first node, sideways toward the turn.
    const t = UR_DIRS[p.turn];
    const sx = p.dir === 'N' ? p.x : p.x - 25 * d[0];
    const sz = p.dir === 'N' ? p.z - 25 : p.z;
    const m = Math.min(4, Math.max(0, kk - p.k1));
    const i = Math.floor(m);
    const f = m - i;
    const P = URBAN_CORNER.points;
    const q0 = P[i];
    const q1 = P[Math.min(4, i + 1)];
    const al = q0[0] + f * (q1[0] - q0[0]);
    const sd = q0[1] + f * (q1[1] - q0[1]);
    const sign = urbanTurnSign(p.dir, p.turn);
    let heading = UR_HEADING[p.dir];
    for (let s = 0; s < i; s++) heading -= sign * URBAN_CORNER.deltas[s];
    return { x: sx + al * d[0] + sd * t[0], z: sz + al * d[1] + sd * t[1], a: heading };
  }

  return {
    rules: R,
    colX,
    rowZ,
    ensureNode,
    ensureRow,
    pieces: () => list,
    pieceAt,
    site,
    idealAt,
    stats: () => Object.assign({}, stats, { nodes: list.length ? list[list.length - 1].kEnd : 0, rows: rows.length }),
  };
}

/**
 * Feature source of the urban walk: each call returns one feature { len, k0,
 * k1, kind } of a curvature profile (profile.js) in the walk's order, a
 * straight to the next corner (or past the next crossing) and the corner's
 * four 10 m steps of constant curvature, so the profile's heading at every
 * node is the corner's exactly. `next.walk` is the walk (createUrbanWalk on
 * the same rng); `next.stats()` its counts.
 */
export function urbanFeatureSource(rng, rules) {
  const walk = createUrbanWalk(rng, rules);
  const queue = [];
  let n = 0;
  function urbanNext() {
    if (queue.length) return queue.shift();
    walk.ensureNode(n === 0 ? 0 : walk.pieces()[n - 1].kEnd + 1);
    const p = walk.pieces()[n];
    n += 1;
    const straight = { len: 10 * (p.k1 - p.k0), k0: 0, k1: 0, kind: 'straight' };
    if (p.turn) {
      const sign = urbanTurnSign(p.dir, p.turn);
      for (const d of URBAN_CORNER.deltas) {
        const k = (sign * d) / 10;
        queue.push({ len: 10, k0: k, k1: k, kind: 'corner' });
      }
    }
    return straight;
  }
  urbanNext.walk = walk;
  urbanNext.stats = () => walk.stats();
  return urbanNext;
}
