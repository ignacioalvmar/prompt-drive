// Urban plan (worlds-plan.md §4.10, WP19): the street wall, cross streets and
// corner plazas of an urban world, chunk by chunk, as a pure function of the
// seed.
//
// The road (synth/urban.js) walks a lattice of blocks, and its four-node
// corners land it back on the lattice, so the plan lays everything out on the
// lattice and then moves each piece by the live road's drift off the lattice
// at the piece's anchor node (D, under a millimetre per node and about a metre
// per 100 km, all of it from quantised steers). Everything is axis-aligned
// except the corners. What lines the road:
//
//   street wall   on both sides of every leg, buildings 10-24 m wide, 12-18 m
//                 deep and 3-6 storeys, abutting, their fronts F = w + kit
//                 outer + 0.4 m from the centre line (the clearance rule asks
//                 for w + outer + 0.3). A leg's wall runs from corner to corner
//                 and stops 5 m (a cross street's half-width and sidewalk)
//                 either side of a cross street's axis; the buildings beside a
//                 cross street are 18 m deep, so its own wall starts behind
//                 them.
//   corners       the inside of a turn gets one building 24 m deep with its
//                 street corner chamfered (u - v <= 31 m in the corner's
//                 frame: u toward the turn, v along the incoming leg, origin
//                 the lattice point) to clear the corner's fillet; on the
//                 outside the incoming leg's wall runs on, its last building
//                 18 m deep, to meet the outgoing leg's
//   paving        between the street kit's pavement (w + outer) and the
//                 facades, both sides, except at cross streets: a 0.4 m strip
//                 along the legs, and the corner plazas the fillet leaves
//   cross streets where the road goes straight over a lattice line, a 6 m
//                 street with 2 m sidewalks one block long to each side, cut
//                 into the kit's kerb (gapAt) like a map world's side street.
//                 Its corners are kerb returns of 4 m radius (mkKerbReturn):
//                 the kerb turns the corner on an arc, asphalt fills the old
//                 square corner and a paved corner joins the road's pavement
//                 to the street's sidewalk; the kit's gap runs 7 m either
//                 side of the street's axis, which lands on road samples.
//                 Each lattice edge is drawn once, by the earlier crossing. An
//                 edge whose far end is another straight crossing joins the
//                 two; one whose far end is a corner of the road is not drawn;
//                 any other ends at a sidewalk across it and a closing
//                 building (a dead end, claimed by the first edge to reach
//                 it). A cross street's own wall lines both its sides.
//
// The lattice's spacing keeps all of this apart by construction: columns are
// at least 60 m apart and rows 80 m, and nothing reaches more than 24 m from
// the axis of the street it lines (tests check it over long roads). Every
// footprint is also checked against the live road by the clearance rule
// (mkClearance; stats.violations).
//
// Chunks: a building belongs to the chunk of its anchor node (the road node
// level with it; a cross street's items to its crossing), and a chunk's
// paving to its own nodes. Which cross streets exist is decided crossing by
// crossing in the road's order, once, so chunk c is the same whichever chunk
// is asked for first, on every load; hash(c) is the acceptance check.
//
// Frame: node 0 at x = z = 0 heading +z (the corridor's own frame; the
// runtime moves the chunks onto the live road). Node normals point to the
// driver's right; side +1 is that side, -1 the left.
//
// Bundled into static/js/world.js (its imports are stripped there): top-level
// names other than the exports carry the UB_ / ub prefix.

import { MK_LIMITS, mkCorridor, mkNodeReach, mkClearance, mkHash, mkKerbReturn } from '../mapkit/plan.js';
import { createSynthRng } from '../synth/rng.js';
import { URBAN_STREAM, createUrbanWalk } from '../synth/urban.js';
import { pkSha256Hex, pkCanonicalJson } from '../pack/hash.js';

/** Bump when a seed's chunks change. */
export const URBAN_PLAN_VERSION = 1;

/** Nodes per chunk. */
export const URBAN_CHUNK = 16;

export const URBAN_PLAN_RULES = Object.freeze({
  // Road nodes replayed either side of a chunk (its corridor window).
  window: 64,
  // Facades beyond the pavement's outer edge (m).
  facadeGap: 0.4,
  wall: Object.freeze({
    width: Object.freeze([10, 24]),
    depth: Object.freeze([12, 18]),
    storeys: Object.freeze([3, 6]),
    // Share of office buildings (glass upper floors), and of pitched roofs.
    office: 0.12,
    gabled: 0.25,
  }),
  // Depth of the buildings beside a cross street's mouth.
  mouthDepth: 18,
  // The inside-corner building and its chamfer; the outside corner's last building.
  inside: Object.freeze({ depth: 24, chamfer: 31 }),
  outside: Object.freeze({ depth: 18 }),
  // Cross streets: half-width, sidewalk, centre-line step, kerb return
  // radius (m; halfWidth + radius is an odd number of metres, so the kit's
  // gap ends on a road sample: crossings fall halfway between nodes), and the
  // most road nodes between the two crossings a cross street joins.
  cross: Object.freeze({ halfWidth: 3, walk: 2, step: 5, radius: 4, reach: 100 }),
  // A dead end's closing buildings.
  closing: Object.freeze({ depth: Object.freeze([12, 16]), storeys: Object.freeze([4, 6]) }),
  // The first leg's wall starts this far behind node 0 (m).
  start: -20,
  // Top of the paving above the ground the map layer lifts it from (with the
  // layer's 0.03 m lift, the street kit's 0.12 m pavement height).
  paveKerb: 0.09,
});

// The engine recurrence (recurrence.js), restated: no imports of it here.
const UB_RL = 0.463;
const UB_LEG = 5;
// Pose cache stride (nodes) and cache sizes (chunks, legs).
const UB_POSE_STRIDE = 64;
const UB_KEEP = 48;
const UB_DIR = Object.freeze({ N: Object.freeze([0, 1]), E: Object.freeze([1, 0]), W: Object.freeze([-1, 0]) });

function ubWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/** A small least-recently-used cache. */
function ubCache(limit) {
  const map = new Map();
  return {
    get(key, make) {
      if (map.has(key)) {
        const v = map.get(key);
        map.delete(key);
        map.set(key, v);
        return v;
      }
      const v = make();
      map.set(key, v);
      if (map.size > limit) map.delete(map.keys().next().value);
      return v;
    },
    size: () => map.size,
  };
}

/** Widths of the buildings filling a run of `len` metres (all within [lo, hi] when len >= lo). */
function ubFill(len, lo, hi, rng) {
  const out = [];
  let left = len;
  while (left > 1e-6) {
    if (left <= hi) {
      if (left >= lo || !out.length) {
        out.push(left);
      } else {
        // Too short for a building: share it with the one before.
        const sum = out.pop() + left;
        if (sum <= hi) out.push(sum);
        else out.push(sum / 2, sum / 2);
      }
      break;
    }
    const w = Math.round((lo + rng.next() * (hi - lo)) * 2) / 2;
    if (left - w < lo) {
      out.push(left / 2, left / 2);
      break;
    }
    out.push(w);
    left -= w;
  }
  return out;
}

/** Two triangles per quad, a fan otherwise (convex rings), as mkBuildingArrays reads them. */
function ubTris(ring) {
  const out = [];
  const n = ring.length >> 1;
  for (let i = 1; i + 1 < n; i++) out.push(ring[0], ring[1], ring[2 * i], ring[2 * i + 1], ring[2 * i + 2], ring[2 * i + 3]);
  return out;
}

function ubArea(ring) {
  const n = ring.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += ring[2 * i] * ring[2 * j + 1] - ring[2 * j] * ring[2 * i + 1];
  }
  return Math.abs(s) / 2;
}

// --- the plan ---------------------------------------------------------------------------

/**
 * Urban plan of a seed. opts: {
 *   seed        the scene seed (string)
 *   steerAt(k)  steer that creates node k + 1 (the urban corridor's)
 *   widthAt(k)  carriageway half-width at integer node k (m)
 *   outerAt(k)  street kit pavement beyond it at node k (m)
 *   walk        the urban walk of the seed (createUrbanWalk; made here if absent)
 * }
 * Returns { version, seed, chunkNodes, reach, rules, walk, poseAt(k),
 * driftAt(k), chunk(c), gapAt(side, k), hash(c), stats() } (`reach`: no
 * chunk's k1 lies more nodes past its first node). chunk(c) is { c, k0, k1, buildings,
 * streets, gaps: { left, right }, paves, stats } with buildings and streets in
 * mkPlanMap's shapes (mesh.js builds both), or null for c < 0. `paves` are
 * the cross streets' paving as segments { px, pz, qx, qz, r } (the runtime
 * keeps grass off them).
 */
export function createUrbanPlan(opts) {
  const R = URBAN_PLAN_RULES;
  const CN = URBAN_CHUNK;
  const seed = String(opts.seed);
  const steerAt = opts.steerAt;
  const walk = opts.walk || createUrbanWalk(createSynthRng(seed, URBAN_STREAM));
  const widthAt = (k) => {
    const w = opts.widthAt ? opts.widthAt(k) : null;
    return typeof w === 'number' && isFinite(w) && w > 0 ? w : 3.25;
  };
  const outerAt = (k) => {
    const o = opts.outerAt ? opts.outerAt(k) : null;
    return typeof o === 'number' && isFinite(o) && o > 0 ? o : 0;
  };
  const C = R.cross;
  const Fc = C.halfWidth + C.walk;
  // The kit's gap at a cross street's mouth, either side of its axis (nodes).
  const G = (C.halfWidth + C.radius) / 10;
  const totals = { chunks: 0, ms: 0, corridors: 0, returns: 0, failed: 0 };

  // --- the live road: poses and the drift D = live - lattice ---
  const starts = [{ x: 0, z: 0, a: Math.PI / 2 }];
  function step(p, k) {
    let bT = steerAt(k);
    if (typeof bT !== 'number' || !isFinite(bT)) bT = 0;
    // stepNode, operation for operation.
    const na = ubWrap(p.a - bT * UB_RL);
    const cx = Math.cos(p.a) * UB_LEG + p.x;
    const cz = Math.sin(p.a) * UB_LEG + p.z;
    return { x: Math.cos(na) * UB_LEG + cx, z: Math.sin(na) * UB_LEG + cz, a: na };
  }
  function poseAt(k) {
    const kk = Math.max(0, Math.floor(k));
    const s = Math.floor(kk / UB_POSE_STRIDE);
    while (starts.length <= s) {
      let p = starts[starts.length - 1];
      const k0 = (starts.length - 1) * UB_POSE_STRIDE;
      for (let j = 0; j < UB_POSE_STRIDE; j++) p = step(p, k0 + j);
      starts.push(p);
    }
    let p = starts[s];
    for (let j = s * UB_POSE_STRIDE; j < kk; j++) p = step(p, j);
    return { i: kk, x: p.x, z: p.z, a: p.a };
  }
  const drifts = ubCache(1024);
  /** Drift of the live road off the lattice at node k (rounded to a whole node). */
  function driftAt(k) {
    const kk = Math.max(0, Math.round(k));
    return drifts.get(kk, () => {
      const p = poseAt(kk);
      const q = walk.idealAt(kk);
      return [p.x - q.x, p.z - q.z];
    });
  }

  // --- cross streets: decided crossing by crossing, in order ---
  const pieces = walk.pieces();
  const piece = (n) => {
    while (pieces.length <= n) walk.ensureNode(pieces.length ? pieces[pieces.length - 1].kEnd + 1 : 0);
    return pieces[n];
  };
  const edges = new Map();
  const claims = new Set();
  // Per straight piece: { l, r } the edges on the driver's left and right (or null).
  const sides = [];
  const nodeKey = (i, j) => (i + 1048576) * 2097152 + (j + 1);
  const counts = { through: 0, dead: 0, corner: 0, claimed: 0 };

  function edgeFor(p, side, fi, fj, axis) {
    if (fj < 0) return null;
    const north = p.dir === 'N';
    const ai = north ? p.line : p.at;
    const aj = north ? p.at : p.line;
    const key = axis + ':' + Math.min(nodeKey(ai, aj), nodeKey(fi, fj)) + ':' + Math.max(nodeKey(ai, aj), nodeKey(fi, fj));
    const old = edges.get(key);
    if (old) return old;
    walk.ensureRow(fj);
    const s = walk.site(fi, fj);
    let far;
    if (s) {
      if (s.kind === 'cross' && s.axis === (axis === 'col' ? 'EW' : 'NS') && Math.abs(piece(s.n).kc - p.kc) <= C.reach) far = 'through';
      else {
        // A corner of the road, a crossing the other way, or one so far on
        // the road that the street would be out of the layer's range there.
        counts.corner += 1;
        return null;
      }
    } else {
      const ck = nodeKey(fi, fj);
      if (claims.has(ck)) {
        counts.claimed += 1;
        return null;
      }
      claims.add(ck);
      far = 'dead';
    }
    const bx = walk.colX(fi);
    const bz = walk.rowZ(fj);
    const L = Math.hypot(bx - p.x, bz - p.z);
    const edge = {
      id: 'ux' + p.n + (side < 0 ? 'l' : 'r'),
      n: p.n,
      side,
      ax: p.x,
      az: p.z,
      bx,
      bz,
      ex: (bx - p.x) / L,
      ez: (bz - p.z) / L,
      L,
      far,
      kA: p.kc,
      farPiece: s ? s.n : null,
    };
    counts[far] += 1;
    edges.set(key, edge);
    return edge;
  }

  let passed = 0;
  /** Decide the cross streets of every piece up to n. */
  function passTo(n) {
    while (passed <= n) {
      const p = piece(passed);
      if (p.turn) sides.push(null);
      else if (p.dir === 'N') {
        // Heading north the driver's right is west.
        sides.push({ r: edgeFor(p, 1, p.line - 1, p.at, 'row'), l: edgeFor(p, -1, p.line + 1, p.at, 'row') });
      } else {
        // Heading east the right is north; heading west, south.
        const rj = p.dir === 'E' ? p.line + 1 : p.line - 1;
        const lj = p.dir === 'E' ? p.line - 1 : p.line + 1;
        sides.push({ r: edgeFor(p, 1, p.at, rj, 'col'), l: edgeFor(p, -1, p.at, lj, 'col') });
      }
      passed += 1;
    }
  }
  const sideOf = (n) => {
    passTo(n);
    return sides[n];
  };

  // --- legs: from one corner (or node 0) to the next ---
  // legFirst[n]: index of the first piece of the leg holding piece n.
  const legFirst = [];
  function legStartOf(n) {
    while (legFirst.length <= n) {
      const m = legFirst.length;
      legFirst.push(m === 0 || piece(m - 1).turn ? m : legFirst[m - 1]);
    }
    return legFirst[n];
  }
  /** The leg whose first piece is n0: its pieces, frame and corners. */
  function legAt(n0) {
    let n1 = n0;
    while (!piece(n1).turn) n1 += 1;
    const p0 = piece(n0);
    const d = UB_DIR[p0.dir];
    // Along-coordinate t (increasing with travel) and the line's point at t.
    const tOf = (x, z) => x * d[0] + z * d[1];
    const lineX = p0.dir === 'N' ? p0.x : 0;
    const lineZ = p0.dir === 'N' ? 0 : p0.z;
    const at = (t) => (p0.dir === 'N' ? [lineX, t] : [t * d[0], lineZ]);
    const prev = n0 > 0 ? piece(n0 - 1) : null;
    const end = piece(n1);
    return {
      n0,
      n1,
      dir: p0.dir,
      d,
      // Driver's right.
      nx: -d[1],
      nz: d[0],
      tOf,
      at,
      k0: p0.k0,
      t0: tOf(p0.dir === 'N' ? p0.x : p0.from, p0.dir === 'N' ? p0.from : p0.z),
      kLast: end.k1,
      prev,
      end,
    };
  }

  /** Building record (mkPlanMap's shape) of a footprint, its anchor node and form. */
  function building(id, ring, k, side, storeys, cls, roof) {
    const h0 = mkHash(id);
    return {
      id,
      kind: cls === 'office' ? 'office' : 'apartments',
      cls,
      outer: ring,
      holes: [],
      tris: ubTris(ring),
      area: ubArea(ring),
      k,
      k0: k,
      k1: k,
      d: 0,
      side,
      profile: 'urban',
      form: { cls, storeys, height: storeys * 3 + 0.5, source: 'synthetic', roof, hash: h0 },
      clip: 'none',
    };
  }

  function drawForm(rng, storeysRange) {
    const s = storeysRange[0] + Math.floor(rng.next() * (storeysRange[1] - storeysRange[0] + 1));
    const office = rng.next() < R.wall.office;
    const gabled = rng.next() < R.wall.gabled;
    return { storeys: s, cls: office ? 'office' : 'block', roof: gabled && !office ? 'gabled' : 'flat' };
  }

  // Street wall of one side of a leg: { buildings, F } (footprints in the lattice frame).
  const walls = ubCache(UB_KEEP * 2);
  function wallOf(n0, side) {
    return walls.get(n0 * 2 + (side > 0 ? 1 : 0), () => {
      const leg = legAt(n0);
      passTo(leg.n1);
      const w = widthAt(leg.k0);
      const F = w + outerAt(leg.k0) + R.facadeGap;
      const lx = side * leg.nx;
      const lz = side * leg.nz;
      // Stops: the corner before (or the start) and the corner after.
      let t0;
      if (!leg.prev) t0 = R.start;
      else {
        const a = UB_DIR[leg.prev.dir];
        const ts = leg.tOf(leg.prev.x, leg.prev.z);
        // Inside of the corner before: toward the reverse of its incoming heading.
        t0 = -(lx * a[0] + lz * a[1]) > 0 ? ts + F + R.inside.depth : ts - F;
      }
      const b = UB_DIR[leg.end.turn];
      const te = leg.tOf(leg.end.x, leg.end.z);
      const insideEnd = lx * b[0] + lz * b[1] > 0;
      const t1 = insideEnd ? te - F - R.inside.depth : te + F + R.outside.depth;
      // Mouths of the cross streets on this side.
      const cuts = [];
      for (let n = leg.n0; n < leg.n1; n++) {
        const s = sideOf(n);
        const e = s && (side < 0 ? s.l : s.r);
        if (e) cuts.push(leg.tOf(piece(n).x, piece(n).z));
      }
      const runs = [];
      let a = t0;
      for (const tc of cuts) {
        runs.push([a, tc - Fc, false, true]);
        a = tc + Fc;
      }
      runs.push([a, t1, cuts.length > 0, !insideEnd]);
      // A run starts after a mouth when it is not the first.
      for (let i = 1; i < runs.length; i++) runs[i][2] = true;
      const rng = createSynthRng(seed, 'urban/wall/v1/' + n0 + '/' + side);
      const out = [];
      let idx = 0;
      for (const [ra, rb, mouthBefore, deepAfter] of runs) {
        if (!(rb - ra > 1)) continue;
        const widths = ubFill(rb - ra, R.wall.width[0], R.wall.width[1], rng);
        let t = ra;
        widths.forEach((wd, i) => {
          const f = drawForm(rng, R.wall.storeys);
          let dep = R.wall.depth[0] + Math.round(rng.next() * (R.wall.depth[1] - R.wall.depth[0]) * 2) / 2;
          if (i === 0 && mouthBefore) dep = R.mouthDepth;
          if (i === widths.length - 1 && deepAfter) dep = rb === t1 && !insideEnd ? R.outside.depth : R.mouthDepth;
          const a0 = t;
          const a1 = t + wd;
          t = a1;
          const p0 = leg.at(a0);
          const p1 = leg.at(a1);
          const ring = [
            p0[0] + lx * F, p0[1] + lz * F,
            p1[0] + lx * F, p1[1] + lz * F,
            p1[0] + lx * (F + dep), p1[1] + lz * (F + dep),
            p0[0] + lx * (F + dep), p0[1] + lz * (F + dep),
          ];
          // Anchor: the leg's node level with the building's middle.
          const k = Math.min(leg.kLast, Math.max(leg.k0, leg.k0 + ((a0 + a1) / 2 - leg.t0) / 10));
          out.push({ ring, k, side, storeys: f.storeys, cls: f.cls, roof: f.roof, id: 'uw' + n0 + (side < 0 ? 'l' : 'r') + idx++ });
        });
      }
      return { buildings: out, F };
    });
  }

  /** The inside-corner building of turn piece n (lattice frame). */
  function cornerOf(n) {
    const p = piece(n);
    const a = UB_DIR[p.dir];
    const b = UB_DIR[p.turn];
    const w = widthAt(p.k1);
    const F = w + outerAt(p.k1) + R.facadeGap;
    const D = R.inside.depth;
    const c = R.inside.chamfer;
    const uv = [[F, -F - D], [F, F - c], [c - F, -F], [F + D, -F], [F + D, -F - D]];
    const ring = [];
    for (const [u, v] of uv) ring.push(p.x + u * b[0] + v * a[0], p.z + u * b[1] + v * a[1]);
    const rng = createSynthRng(seed, 'urban/corner/v1/' + n);
    const f = drawForm(rng, [4, 6]);
    // The turn's inside: the driver's right (+1) for a right turn, a x b > 0
    // (the driver's right is -x heading north).
    const side = a[0] * b[1] - a[1] * b[0] > 0 ? 1 : -1;
    return { ring, k: p.k1 + 2, side, storeys: f.storeys, cls: 'block', roof: 'flat', id: 'uc' + n };
  }

  /** Items of a cross street (lattice frame): its street record parts and its buildings. */
  function crossOf(e) {
    const p = piece(e.n);
    const wA = widthAt(Math.floor(p.kc));
    const oA = outerAt(Math.floor(p.kc));
    const FA = wA + oA + R.facadeGap;
    let wB = wA;
    let oB = oA;
    let FB = FA;
    let kB = null;
    if (e.far === 'through') {
      const q = piece(e.farPiece);
      kB = q.kc;
      wB = widthAt(Math.floor(q.kc));
      oB = outerAt(Math.floor(q.kc));
      FB = wB + oB + R.facadeGap;
    }
    const hw = C.halfWidth;
    // Right of the street's direction e.
    const rx = -e.ez;
    const rz = e.ex;
    const P = (t, q) => [e.ax + e.ex * t + rx * q, e.az + e.ez * t + rz * q];
    const dead = e.far === 'dead';
    // The ribbon: from just inside the road's carriageway edge to the far end.
    const t0 = wA - MK_LIMITS.mouthOverlap;
    const t1 = dead ? e.L : e.L - wB + MK_LIMITS.mouthOverlap;
    const ribbon = (tA, tB, q0, q1) => {
      const n = Math.max(1, Math.ceil((tB - tA) / C.step));
      const left = [];
      const right = [];
      for (let i = 0; i <= n; i++) {
        const t = tA + ((tB - tA) * i) / n;
        const l = P(t, q0);
        const r = P(t, q1);
        left.push(l[0], l[1], t - tA);
        right.push(r[0], r[1], t - tA);
      }
      return { left, right };
    };
    const main = ribbon(t0, t1, -hw, hw);
    const mouths = [{ end: 'head', side: e.side, k0: e.kA - G, k1: e.kA + G }];
    if (!dead) {
      const q = piece(e.farPiece);
      const fs = sideOf(e.farPiece);
      mouths.push({ end: 'tail', side: fs && fs.l === e ? -1 : 1, k0: q.kc - G, k1: q.kc + G });
    }
    const pieceRec = { left: main.left, right: main.right, mouths };
    // Sidewalks from the kerb returns' ends (T2) to the far end (side -1 on
    // the street's left).
    const w0 = wA + Math.max(oA, C.radius);
    const w1 = dead ? e.L : e.L - wB - Math.max(oB, C.radius);
    const walks = [];
    for (const s of [-1, 1]) {
      const r = s < 0 ? ribbon(w0, w1, -hw - C.walk, -hw) : ribbon(w0, w1, hw, hw + C.walk);
      walks.push({ side: s, left: r.left, right: r.right });
    }
    if (dead) {
      // Across the end: the street lies on this walk's right.
      const left = [];
      const right = [];
      const n = Math.max(1, Math.ceil((2 * Fc) / C.step));
      for (let i = 0; i <= n; i++) {
        const q = -Fc + (2 * Fc * i) / n;
        const far = P(e.L + C.walk, q);
        const near = P(e.L, q);
        left.push(far[0], far[1], 0);
        right.push(near[0], near[1], 0);
      }
      walks.push({ side: -1, left, right });
    }
    // Its wall: behind the road's mouth buildings, to the far road's or the closing buildings.
    const out = [];
    const ta = FA + R.mouthDepth;
    const tb = dead ? e.L + C.walk : e.L - FB - R.mouthDepth;
    for (const s of [-1, 1]) {
      const rng = createSynthRng(seed, 'urban/cross/v1/' + e.id + '/' + s);
      const widths = tb - ta > 1 ? ubFill(tb - ta, R.wall.width[0], R.wall.width[1], rng) : [];
      let t = ta;
      widths.forEach((wd, i) => {
        const f = drawForm(rng, R.wall.storeys);
        const dep = R.wall.depth[0] + Math.round(rng.next() * (R.wall.depth[1] - R.wall.depth[0]) * 2) / 2;
        const q0 = s * Fc;
        const q1 = s * (Fc + dep);
        const a = P(t, q0);
        const b = P(t + wd, q0);
        const c = P(t + wd, q1);
        const d = P(t, q1);
        t += wd;
        out.push({ ring: [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], storeys: f.storeys, cls: f.cls, roof: f.roof, id: e.id + (s < 0 ? 'l' : 'r') + i });
      });
    }
    if (dead) {
      const rng = createSynthRng(seed, 'urban/closing/v1/' + e.id);
      const span = Fc + R.mouthDepth;
      const widths = ubFill(2 * span, 12, 24, rng);
      let q = -span;
      widths.forEach((wd, i) => {
        const dep = R.closing.depth[0] + Math.round(rng.next() * (R.closing.depth[1] - R.closing.depth[0]) * 2) / 2;
        const f = drawForm(rng, R.closing.storeys);
        const ta2 = e.L + C.walk;
        const a = P(ta2, q);
        const b = P(ta2, q + wd);
        const c = P(ta2 + dep, q + wd);
        const d = P(ta2 + dep, q);
        q += wd;
        out.push({ ring: [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], storeys: f.storeys, cls: f.cls, roof: f.roof, id: e.id + 'z' + i });
      });
    }
    // Paving for the runtime: the street and its sidewalks, the end cap included.
    const ps = P(wA, 0);
    const pe = P(dead ? e.L + C.walk : e.L - wB, 0);
    const street = {
      id: e.id,
      cls: 'residential',
      name: null,
      hw,
      lanes: 2,
      oneway: false,
      marked: false,
      pieces: [pieceRec],
      walks,
      k: e.kA,
      k0: e.kA,
      k1: kB === null ? e.kA : Math.max(e.kA, kB),
    };
    return { street, buildings: out, pave: { px: ps[0], pz: ps[1], qx: pe[0], qz: pe[1], r: Fc }, kB };
  }

  /**
   * Kerb returns of cross street e, on the live road: two corners at the
   * road it leaves and two at the road it joins (a through street). Returns
   * { pieces, walks, ks } (the fills, the paved corners, and where each
   * corner's kerb kit stops, in nodes).
   */
  function returnsOf(e) {
    const out = { pieces: [], walks: [], ks: [] };
    const hw = C.halfWidth;
    const rx = -e.ez;
    const rz = e.ex;
    const ends = [{ k: e.kA, x: e.ax, z: e.az, dx: e.ex, dz: e.ez, side: e.side }];
    if (e.far === 'through') {
      const fs = sideOf(e.farPiece);
      ends.push({ k: piece(e.farPiece).kc, x: e.bx, z: e.bz, dx: -e.ex, dz: -e.ez, side: fs && fs.l === e ? -1 : 1 });
    }
    for (const end of ends) {
      const cor = windowOf(Math.floor(end.k / CN));
      const D = driftAt(end.k);
      for (const s of [-1, 1]) {
        const r = mkKerbReturn(cor, {
          ex: end.x + D[0] + s * hw * rx,
          ez: end.z + D[1] + s * hw * rz,
          dx: end.dx,
          dz: end.dz,
          nx: s * rx,
          nz: s * rz,
          side: end.side,
          radius: C.radius,
          walk: C.walk,
          overlap: MK_LIMITS.mouthOverlap,
        });
        if (!r) {
          totals.failed += 1;
          continue;
        }
        totals.returns += 1;
        out.pieces.push({ left: r.fill.left, right: r.fill.right, mouths: [], corner: true });
        out.walks.push(r.walk);
        out.ks.push(r.kS + cor.k0);
      }
    }
    return out;
  }

  // --- corridor windows (the live road) ---
  const corridors = ubCache(UB_KEEP);
  function windowOf(c) {
    return corridors.get(c, () => {
      const k0 = Math.max(0, c * CN - R.window);
      const k1 = (c + 1) * CN + R.window;
      totals.corridors += 1;
      const cor = mkCorridor({
        pose0: poseAt(k0),
        steerAt: (j) => steerAt(k0 + j),
        widthAt: (j) => widthAt(k0 + j),
        outerAt: (j) => outerAt(k0 + j),
        profileAt: () => 'urban',
        nodes: k1 - k0 + 1,
      });
      cor.k0 = k0;
      return cor;
    });
  }

  /** Point and unit normal (driver's right) at fractional node k of a window. */
  function frameAt(cor, k) {
    const S = (cor.samples - 1) / (cor.nodes - 1);
    let m = (k - cor.k0) * S;
    if (m < 0) m = 0;
    if (m > cor.samples - 1) m = cor.samples - 1;
    let i = Math.floor(m);
    if (i > cor.samples - 2) i = cor.samples - 2;
    const t = m - i;
    const x = cor.sx[i] + t * (cor.sx[i + 1] - cor.sx[i]);
    const z = cor.sz[i] + t * (cor.sz[i + 1] - cor.sz[i]);
    let nx = cor.snx[i] + t * (cor.snx[i + 1] - cor.snx[i]);
    let nz = cor.snz[i] + t * (cor.snz[i + 1] - cor.snz[i]);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    return { x, z, nx, nz };
  }

  /**
   * Where the ray from road point s (unit direction m) meets the facades of
   * the turn piece q's corner (lattice point moved by D): { t, seg } with t
   * the distance and seg the facade (inside: 0 the incoming leg's, 1 the
   * chamfer, 2 the outgoing leg's; outside: 3 the incoming leg's, 4 the
   * outgoing leg's, meeting at (-F, F)), or null.
   */
  function facadeHit(q, D, F, sx, sz, mx, mz) {
    const a = UB_DIR[q.dir];
    const b = UB_DIR[q.turn];
    const ix = q.x + D[0];
    const iz = q.z + D[1];
    const su = (sx - ix) * b[0] + (sz - iz) * b[1];
    const sv = (sx - ix) * a[0] + (sz - iz) * a[1];
    const mu = mx * b[0] + mz * b[1];
    const mv = mx * a[0] + mz * a[1];
    const c = R.inside.chamfer;
    const inside = mu - mv > 0;
    let best = Infinity;
    let seg = -1;
    const take = (t, ok, s) => {
      if (t > 1 && t < best && ok) {
        best = t;
        seg = s;
      }
    };
    const eps = 1e-6;
    if (inside) {
      if (Math.abs(mu) > eps) {
        const t = (F - su) / mu;
        take(t, sv + t * mv <= F - c + eps, 0);
      }
      if (Math.abs(mu - mv) > eps) {
        const t = (c - (su - sv)) / (mu - mv);
        const u = su + t * mu;
        take(t, u >= F - eps && u <= c - F + eps, 1);
      }
      if (Math.abs(mv) > eps) {
        const t = (-F - sv) / mv;
        take(t, su + t * mu >= c - F - eps, 2);
      }
    } else {
      if (Math.abs(mu) > eps) {
        const t = (-F - su) / mu;
        take(t, sv + t * mv <= F + eps, 3);
      }
      if (Math.abs(mv) > eps) {
        const t = (F - sv) / mv;
        take(t, su + t * mu >= -F - eps, 4);
      }
    }
    return best < Infinity ? { t: best, seg } : null;
  }

  /** Paving between the kit's pavement and the facades along chunk c's nodes: walks. */
  function pavingOf(c, cor) {
    const k0 = c * CN;
    const k1 = (c + 1) * CN;
    walk.ensureNode(k1 + 1);
    const nA = walk.pieceAt(k0).n;
    const nB = walk.pieceAt(k1).n;
    // The corners that shape the chunk's facades: the last one before it and
    // every one up to the first that starts after it.
    const turns = [];
    for (let m = nA - 1; m >= 0; m--) {
      if (piece(m).turn) {
        turns.push(piece(m));
        break;
      }
    }
    for (let m = nA; ; m++) {
      const p = piece(m);
      if (p.turn) {
        turns.push(p);
        if (p.k1 >= k1) break;
      }
    }
    // Cross street mouths in the chunk.
    const mouths = [];
    for (let m = Math.max(0, nA - 1); m <= nB + 1; m++) {
      const p = piece(m);
      if (p.turn) continue;
      const s = sideOf(m);
      if (s && s.l) mouths.push({ k: p.kc, side: -1 });
      if (s && s.r) mouths.push({ k: p.kc, side: 1 });
    }
    // Sample nodes: the window's samples in the chunk and the mouths' edges.
    const S = (cor.samples - 1) / (cor.nodes - 1);
    const ks = [];
    for (let m = Math.ceil((k0 - cor.k0) * S); m <= Math.floor((k1 - cor.k0) * S); m++) ks.push(cor.k0 + m / S);
    const half = Fc / 10;
    for (const mo of mouths) {
      for (const kk of [mo.k - half, mo.k + half]) if (kk > k0 && kk < k1 && !ks.some((s) => Math.abs(s - kk) < 1e-6)) ks.push(kk);
    }
    ks.sort((a, b) => a - b);
    /** Facade hit of the ray at fractional node k on `side`: { f, w, o, hit: { t, seg }, q }. */
    const probe = (k, side) => {
      const f = frameAt(cor, k);
      const kn = Math.max(0, Math.round(k));
      const w = widthAt(kn);
      const o = outerAt(kn);
      const F = w + o + R.facadeGap;
      // The nearest corner gives the facade (F along its legs).
      let q = null;
      let best = Infinity;
      for (const t of turns) {
        const dk = k < t.k1 ? t.k1 - k : k > t.kEnd ? k - t.kEnd : 0;
        if (dk < best) {
          best = dk;
          q = t;
        }
      }
      const mx = side * f.nx;
      const mz = side * f.nz;
      const hit = q ? facadeHit(q, driftAt(q.k1 + 2), F, f.x, f.z, mx, mz) : { t: F, seg: -1 };
      return { f, w, o, mx, mz, hit, q };
    };
    const out = [];
    for (const side of [-1, 1]) {
      let run = null;
      let last = null;
      const close = () => {
        if (run && run.left.length >= 6) out.push(run);
        run = null;
        last = null;
      };
      const push = (P) => {
        const inner = [P.f.x + P.mx * (P.w + P.o), P.f.z + P.mz * (P.w + P.o)];
        const outer = [P.f.x + P.mx * P.hit.t, P.f.z + P.mz * P.hit.t];
        if (!run) run = { side, left: [], right: [] };
        // The road lies on the walk's right on the driver's left (side -1).
        const L = side < 0 ? outer : inner;
        const Rr = side < 0 ? inner : outer;
        run.left.push(L[0], L[1], 0);
        run.right.push(Rr[0], Rr[1], 0);
      };
      for (const k of ks) {
        const inMouth = mouths.some((mo) => mo.side === side && Math.abs(k - mo.k) < half - 1e-9);
        if (inMouth) {
          close();
          continue;
        }
        const P = probe(k, side);
        if (!P.hit || P.hit.t <= P.w + P.o + 0.01 || P.hit.t > 40) {
          close();
          continue;
        }
        // Where the facade turns a corner between two samples, a sample on it.
        if (last && last.P.q === P.q && last.P.hit.seg !== P.hit.seg && P.hit.seg >= 0 && last.P.hit.seg >= 0) {
          let lo = last.k;
          let hi = k;
          for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2;
            const M = probe(mid, side);
            if (M.hit && M.hit.seg === last.P.hit.seg) lo = mid;
            else hi = mid;
          }
          const V = probe(hi, side);
          if (V.hit && V.hit.t > V.w + V.o + 0.01) push(V);
        }
        push(P);
        last = { k, P };
      }
      close();
    }
    return out;
  }

  // --- chunks ---
  const chunkCache = ubCache(UB_KEEP);
  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  /** Building records of items (lattice frame) moved by the drift at their anchor. */
  function placed(item, k, cor) {
    const D = driftAt(k);
    const ring = item.ring.slice();
    for (let i = 0; i < ring.length; i += 2) {
      ring[i] += D[0];
      ring[i + 1] += D[1];
    }
    const b = building(item.id, ring, k, item.side || 0, item.storeys, item.cls, item.roof);
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < ring.length; i += 2) {
      cx += ring[i];
      cz += ring[i + 1];
    }
    cx /= ring.length / 2;
    cz /= ring.length / 2;
    const reach = mkNodeReach(cor, cx, cz, MK_LIMITS.buildingRange);
    if (reach) {
      b.k = reach.k + cor.k0;
      b.k0 = reach.k0 + cor.k0;
      b.k1 = reach.k1 + cor.k0;
    }
    return b;
  }

  function movedList(list, stride, D) {
    const out = list.slice();
    for (let i = 0; i + 1 < out.length; i += stride) {
      out[i] += D[0];
      out[i + 1] += D[1];
    }
    return out;
  }

  /** Chunk c (see createUrbanPlan), or null for c < 0. */
  function chunk(c) {
    if (!Number.isInteger(c) || c < 0) return null;
    return chunkCache.get(c, () => {
      const t0 = now();
      const k0 = c * CN;
      const k1 = (c + 1) * CN;
      walk.ensureNode(k1 + 1);
      const cor = windowOf(c);
      const first = walk.pieceAt(k0).n;
      const last = walk.pieceAt(k1).n;
      passTo(last + 1);
      const items = [];
      const streets = [];
      const paves = [];
      const gaps = { left: [], right: [] };
      let farK = k1;
      let crossings = 0;
      // Street wall of every leg touching the chunk: the buildings anchored in it.
      const legs = new Set();
      for (let n = Math.max(0, first - 1); n <= last + 1; n++) legs.add(legStartOf(n));
      for (const n0 of legs) {
        for (const side of [-1, 1]) {
          for (const it of wallOf(n0, side).buildings) {
            if (it.k >= k0 && it.k < k1) items.push([it, it.k]);
          }
        }
      }
      for (let n = Math.max(0, first - 1); n <= last + 1; n++) {
        const p = piece(n);
        if (p.turn) {
          const ci = cornerOf(n);
          if (ci.k >= k0 && ci.k < k1) items.push([ci, ci.k]);
          continue;
        }
        if (!(p.kc >= k0 && p.kc < k1)) continue;
        crossings += 1;
        const s = sideOf(n);
        for (const [e, sd] of [[s.l, -1], [s.r, 1]]) {
          if (!e) continue;
          (sd < 0 ? gaps.left : gaps.right).push([p.kc - G, p.kc + G]);
          if (e.n !== n) continue;
          const x = crossOf(e);
          const D = driftAt(p.kc);
          const ret = returnsOf(e);
          const st = Object.assign({}, x.street, {
            pieces: x.street.pieces.map((pc) => ({ left: movedList(pc.left, 3, D), right: movedList(pc.right, 3, D), mouths: pc.mouths })).concat(ret.pieces),
            walks: x.street.walks.map((w) => ({ side: w.side, left: movedList(w.left, 3, D), right: movedList(w.right, 3, D) })).concat(ret.walks),
            returnKs: ret.ks,
          });
          streets.push(st);
          paves.push({ px: x.pave.px + D[0], pz: x.pave.pz + D[1], qx: x.pave.qx + D[0], qz: x.pave.qz + D[1], r: x.pave.r });
          if (x.kB !== null) farK = Math.max(farK, x.kB + 16);
          for (const b of x.buildings) items.push([Object.assign({ side: sd }, b), p.kc]);
        }
      }
      const buildings = [];
      let violations = 0;
      let dropped = 0;
      for (const [it, k] of items) {
        const b = placed(it, k, cor);
        if (mkClearance(cor, b.outer).margin < -1e-3) {
          dropped += 1;
          continue;
        }
        buildings.push(b);
      }
      // The independent check, as the other plans: every kept footprint clears the road.
      for (const b of buildings) if (mkClearance(cor, b.outer).margin < -1e-3) violations += 1;
      const paving = pavingOf(c, cor);
      if (paving.length) {
        streets.push({ id: 'up' + c, cls: 'footway', name: null, hw: 0, lanes: 1, oneway: false, marked: false, kerb: R.paveKerb, pieces: [], walks: paving, k: k0, k0, k1 });
      }
      let kTop = Math.max(k1, farK);
      for (const b of buildings) kTop = Math.max(kTop, b.k1);
      const ms = now() - t0;
      totals.chunks += 1;
      totals.ms += ms;
      return {
        c,
        k0,
        k1: Math.ceil(kTop),
        buildings,
        streets,
        gaps,
        paves,
        stats: { ms: Math.round(ms * 100) / 100, buildings: buildings.length, crossings, streets: streets.length, dropped, violations },
        hash: null,
      };
    });
  }

  /** SHA-256 of chunk c's content, rounded to centimetres. */
  function hash(c) {
    const ch = chunk(c);
    if (!ch) return null;
    if (!ch.hash) {
      const cm = (v) => Math.round(v * 100);
      const flat = (list) => list.map(cm);
      const body = {
        version: URBAN_PLAN_VERSION,
        c: ch.c,
        buildings: ch.buildings.map((b) => [b.id, b.cls, b.form.storeys, b.form.roof, b.form.hash, flat(b.outer)]),
        streets: ch.streets.map((st) => ({
          pieces: st.pieces.map((p) => [flat(p.left), flat(p.right)]),
          walks: st.walks.map((w) => [w.side, flat(w.left), flat(w.right)]),
        })),
        gaps: { left: ch.gaps.left.map((iv) => iv.map((k) => Math.round(k * 1000))), right: ch.gaps.right.map((iv) => iv.map((k) => Math.round(k * 1000))) },
      };
      ch.hash = pkSha256Hex(pkCanonicalJson(body));
    }
    return ch.hash;
  }

  /** True when the kerb on `side` (-1 left, +1 right) has a cross street's mouth at fractional node k. */
  function gapAt(side, k) {
    if (!(k >= 0)) return false;
    const n = walk.pieceAt(k).n;
    for (let m = Math.max(0, n - 1); m <= n + 1; m++) {
      const p = piece(m);
      if (p.turn || Math.abs(k - p.kc) > G) continue;
      const s = sideOf(m);
      if (s && (side < 0 ? s.l : s.r)) return true;
    }
    return false;
  }

  return {
    version: URBAN_PLAN_VERSION,
    seed,
    chunkNodes: CN,
    // The most nodes past its first node a chunk's k1 lies: its window's end,
    // or a cross street's far crossing (C.reach on) and 16 nodes more.
    reach: Math.max(CN + R.window, CN + C.reach + 16),
    rules: R,
    walk,
    poseAt,
    driftAt,
    chunk,
    hash,
    gapAt,
    stats: () => ({ chunks: totals.chunks, planMs: Math.round(totals.ms * 10) / 10, corridors: totals.corridors, cached: chunkCache.size(), edges: Object.assign({}, counts), pieces: pieces.length, returns: totals.returns, returnsFailed: totals.failed }),
  };
}
