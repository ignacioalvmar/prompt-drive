// Suburb plan (worlds-plan.md §4.10, WP18): the detached houses and the
// cul-de-sacs beside a suburban world's collector, chunk by chunk, as a pure
// function of the seed.
//
// The collector (synth/suburban.js) is endless, so its scenery cannot be
// planned once like a map world's. It is planned in chunks of SUBURB_CHUNK
// nodes, each from bounded data only: the road SUBURB_RULES.window nodes
// either side of the chunk (one mkCorridor replay of the steers from the pose
// cache), and seeded draws per chunk, lot and house. A chunk is therefore the
// same whichever chunk is asked for first, on every load: its hash (hash(c))
// is the WP18 acceptance check. The road's far rule (passes 65 to 1,000 nodes
// apart stay 240 m apart) keeps every other pass out of a window's reach.
//
// What a chunk holds:
//
//   lots     8 lots of 20 m a side along the road (s = 160 c ... 160 c + 160
//            metres); a lot is empty (10 %) or holds a house, gable or ridge
//            to the street, one or two storeys, and maybe a garage, set back
//            6-9 m behind the sidewalk
//   stub     at most one cul-de-sac (from chunk 2): a 6 m street leaving the
//            collector at a node of the chunk, 35-75 m long beyond the
//            sidewalk, ending in a turning circle of 9 m radius with a 2 m
//            sidewalk round it, and houses along both sides and round the end
//
// Precedence keeps chunks independent: a lot's house is dropped when it
// overlaps the drawn (not the final) house of one of the six lots before it on
// its side, a stub when it comes near the drawn stub of one of the
// SUBURB_RULES.reach chunks before it, and a stub's house when it overlaps a
// kept lot house within reach either way, or a drawn stub house of a chunk
// before it within reach. Every house must also clear the road by the
// clearance rule plus SUBURB_RULES.margin.road (mkClearance), and every
// stub's street, sidewalks and turning circle within reach either way. The
// reach (4 chunks, the window's 64 nodes) covers a hairpin, where the road
// comes back past within 70 m a few chunks later; beyond it the road's far
// rule keeps every pass 240 m away, more than two stubs and their houses
// reach (about 120 m each).
//
// A stub's street and sidewalks are planned by mkPlanMap (mapkit/plan.js) as
// a side street, so its mouth is cut into the collector's kerb exactly like a
// map world's junction (gapAt), with kerb returns of 6 m radius at its two
// corners (mkPlanMap's kerbReturn); the turning circle is a fan of the same
// ribbon, and its sidewalk a ring.
//
// Frame: node 0 at x = z = 0, heading a = π / 2 (the corridor's own frame;
// the runtime moves the chunks onto the live road). Node normals point to the
// driver's right; side +1 is that side.
//
// Bundled into static/js/world.js (its imports are stripped there): top-level
// names other than the exports carry the SB_ / sb prefix.

import { MK_LIMITS, mkCorridor, mkNearest, mkNodeReach, mkClearance, mkPlanMap } from '../mapkit/plan.js';
import { createSynthRng } from '../synth/rng.js';
import { pkSha256Hex, pkCanonicalJson } from '../pack/hash.js';

/** Bump when a seed's chunks change (2: kerb returns at the stubs' mouths). */
export const SUBURB_PLAN_VERSION = 2;

/** Nodes per chunk. */
export const SUBURB_CHUNK = 16;

const SB_DEG = Math.PI / 180;

export const SUBURB_RULES = Object.freeze({
  // Road nodes replayed either side of a chunk (its corridor window), and
  // chunks either side whose stubs and houses a chunk's are checked against.
  window: 64,
  reach: 4,
  lots: Object.freeze({
    perChunk: 8,
    width: 20,
    // Share of empty lots; metres behind the sidewalk.
    empty: 0.1,
    setback: Object.freeze([6, 9]),
    // Ridge along the street (a wide house) or a gable to it (a deep one).
    along: 0.65,
    wide: Object.freeze([11, 14]),
    shallow: Object.freeze([8, 10]),
    narrow: Object.freeze([8, 10]),
    deep: Object.freeze([11, 13]),
    twoStorey: 0.55,
    hipped: 0.2,
    garage: 0.45,
    garageWidth: 3.5,
    garageDepth: 6.5,
    garageGap: 1,
    // Kept free at each end of a lot (m).
    edge: 1.5,
  }),
  stubs: Object.freeze({
    firstChunk: 2,
    chance: 0.55,
    // Junction node within the chunk.
    nodes: Object.freeze([2, 13]),
    // Turn off the road's normal (rad).
    angle: 10 * SB_DEG,
    // Metres beyond the collector's sidewalk to the turning circle; shortened
    // in steps of `shorten` down to `minLength` until it clears the road.
    length: Object.freeze([35, 75]),
    minLength: 25,
    shorten: 10,
    halfWidth: 3,
    bulb: 9,
    walk: 2,
    // Radius of the kerb returns at the mouth (m; mkKerbReturn).
    returnRadius: 6,
    // Same-side and any-side spacing of junctions (nodes); metres between
    // two stubs' axes.
    spacing: 8,
    cross: 4,
    apart: 24,
    // Metres the stub's axis keeps beyond the collector's sidewalk (from 9 m
    // past it), and its turning circle's sidewalk.
    clear: 6,
    ringClear: 1,
  }),
  stubLots: Object.freeze({
    width: 18,
    // First lot starts this far beyond the collector's sidewalk (m).
    first: 8,
    setback: Object.freeze([4, 6]),
    // Houses round the turning circle, degrees from straight on.
    bulb: Object.freeze([-75, 0, 75]),
  }),
  margin: Object.freeze({
    // Beyond the clearance rule (w + sidewalk + 0.3 m); between houses; to a
    // stub's street and sidewalks.
    road: 1,
    house: 2,
    zone: 2,
  }),
});

// The engine recurrence (recurrence.js), restated: no imports of it here.
const SB_RL = 0.463;
const SB_LEG = 5;
// Pose cache stride (nodes) and cache sizes (chunks).
const SB_POSE_STRIDE = 64;
const SB_KEEP = 48;

function sbWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/** A small least-recently-used cache (null values are kept). */
function sbCache(limit) {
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
    clear: () => map.clear(),
  };
}

// --- rectangles -----------------------------------------------------------------------

/** Rectangle: centre, unit axis u (half-length hl along it), half-width hs across. */
function sbRect(cx, cz, ux, uz, hl, hs) {
  return { cx, cz, ux, uz, hl, hs };
}

/** Corners of a rectangle as a closed ring [x0, z0, ...]. */
function sbRing(r) {
  const vx = -r.uz;
  const vz = r.ux;
  const out = [];
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    out.push(r.cx + a * r.hl * r.ux + b * r.hs * vx, r.cz + a * r.hl * r.uz + b * r.hs * vz);
  }
  return out;
}

/** Two triangles of a four-corner ring, as mkBuildingArrays reads them. */
function sbTris(q) {
  return [q[0], q[1], q[2], q[3], q[4], q[5], q[0], q[1], q[4], q[5], q[6], q[7]];
}

/** True when rectangles a and b are at least `gap` apart along some axis. */
function sbApart(a, b, gap) {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  if (Math.hypot(dx, dz) - Math.hypot(a.hl, a.hs) - Math.hypot(b.hl, b.hs) >= gap) return true;
  const axes = [a.ux, a.uz, -a.uz, a.ux, b.ux, b.uz, -b.uz, b.ux];
  for (let i = 0; i < 8; i += 2) {
    const ax = axes[i];
    const az = axes[i + 1];
    const ra = a.hl * Math.abs(a.ux * ax + a.uz * az) + a.hs * Math.abs(-a.uz * ax + a.ux * az);
    const rb = b.hl * Math.abs(b.ux * ax + b.uz * az) + b.hs * Math.abs(-b.uz * ax + b.ux * az);
    if (Math.abs(dx * ax + dz * az) - ra - rb >= gap) return true;
  }
  return false;
}

/** Distance from (x, z) to rectangle r (0 inside). */
function sbPointDist(r, x, z) {
  const px = x - r.cx;
  const pz = z - r.cz;
  const du = Math.max(Math.abs(px * r.ux + pz * r.uz) - r.hl, 0);
  const dv = Math.max(Math.abs(-px * r.uz + pz * r.ux) - r.hs, 0);
  return Math.hypot(du, dv);
}

/** Distance from (x, z) to the segment a-b. */
function sbSegPoint(ax, az, bx, bz, x, z) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + t * dx - x, az + t * dz - z);
}

/** True when rectangle r keeps at least `need` from the segment a-b. */
function sbRectClearOfSeg(r, ax, az, bx, bz, need) {
  if (sbSegPoint(ax, az, bx, bz, r.cx, r.cz) - Math.hypot(r.hl, r.hs) >= need) return true;
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / 0.5));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (sbPointDist(r, ax + (bx - ax) * t, az + (bz - az) * t) < need) return false;
  }
  // A segment through the rectangle, between samples, still comes close.
  return true;
}

/** Shortest distance between segments a-b and c-d. */
function sbSegSeg(ax, az, bx, bz, cx, cz, dx, dz) {
  const cross = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = cross(ax, az, bx, bz, cx, cz);
  const d2 = cross(ax, az, bx, bz, dx, dz);
  const d3 = cross(cx, cz, dx, dz, ax, az);
  const d4 = cross(cx, cz, dx, dz, bx, bz);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(sbSegPoint(ax, az, bx, bz, cx, cz), sbSegPoint(ax, az, bx, bz, dx, dz), sbSegPoint(cx, cz, dx, dz, ax, az), sbSegPoint(cx, cz, dx, dz, bx, bz));
}

/** True when every part of house h keeps `gap` from every part of house o. */
function sbHousesApart(h, o, gap) {
  for (const p of h.parts) {
    for (const q of o.parts) {
      if (!sbApart(p.rect, q.rect, gap)) return false;
    }
  }
  return true;
}

// --- the plan ---------------------------------------------------------------------------

/**
 * Suburb plan of a seed. opts: {
 *   seed        the scene seed (string)
 *   steerAt(k)  steer that creates node k + 1 (the suburban corridor's)
 *   widthAt(k)  carriageway half-width at integer node k (m)
 *   outerAt(k)  street kit pavement beyond it at node k (m)
 * }
 * Returns { version, seed, chunkNodes, rules, poseAt(k), chunk(c), gapAt(side,
 * k), hash(c), stats() }. chunk(c) is { c, k0, k1, buildings, streets, gaps:
 * { left, right }, stats } with buildings and streets in mkPlanMap's shapes
 * (mesh.js builds both), or null for c < 0.
 */
export function createSuburbPlan(opts) {
  const R = SUBURB_RULES;
  const CN = SUBURB_CHUNK;
  const seed = String(opts.seed);
  const steerAt = opts.steerAt;
  const widthAt = (k) => {
    const w = opts.widthAt ? opts.widthAt(k) : null;
    return typeof w === 'number' && isFinite(w) && w > 0 ? w : 3.25;
  };
  const outerAt = (k) => {
    const o = opts.outerAt ? opts.outerAt(k) : null;
    return typeof o === 'number' && isFinite(o) && o > 0 ? o : 0;
  };
  const totals = { chunks: 0, ms: 0, corridors: 0 };

  // Poses of every SB_POSE_STRIDE-th node, walked once in order.
  const starts = [{ x: 0, z: 0, a: Math.PI / 2 }];
  function step(p, k) {
    let bT = steerAt(k);
    if (typeof bT !== 'number' || !isFinite(bT)) bT = 0;
    // stepNode, operation for operation.
    const na = sbWrap(p.a - bT * SB_RL);
    const cx = Math.cos(p.a) * SB_LEG + p.x;
    const cz = Math.sin(p.a) * SB_LEG + p.z;
    return { x: Math.cos(na) * SB_LEG + cx, z: Math.sin(na) * SB_LEG + cz, a: na };
  }
  function poseAt(k) {
    const kk = Math.max(0, Math.floor(k));
    const s = Math.floor(kk / SB_POSE_STRIDE);
    while (starts.length <= s) {
      let p = starts[starts.length - 1];
      const k0 = (starts.length - 1) * SB_POSE_STRIDE;
      for (let j = 0; j < SB_POSE_STRIDE; j++) p = step(p, k0 + j);
      starts.push(p);
    }
    let p = starts[s];
    for (let j = s * SB_POSE_STRIDE; j < kk; j++) p = step(p, j);
    return { i: kk, x: p.x, z: p.z, a: p.a };
  }

  // --- corridor windows ---
  const corridors = sbCache(SB_KEEP);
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
        profileAt: () => 'suburban',
        nodes: k1 - k0 + 1,
      });
      cor.k0 = k0;
      return cor;
    });
  }

  /** Point, unit normal (driver's right) and half-width at fractional node k of a window. */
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
    const kn = Math.min(cor.nodes - 1, Math.max(0, Math.round(k - cor.k0)));
    return { x, z, nx, nz, w: cor.w[kn], outer: cor.outer[kn] };
  }

  // --- stubs ---
  const S = R.stubs;
  const dEnd = Math.sqrt(S.bulb * S.bulb - S.halfWidth * S.halfWidth);

  const rawStubs = sbCache(SB_KEEP);
  /** The stub chunk c draws (before any check), or null. */
  function rawStub(c) {
    if (c < S.firstChunk) return null;
    return rawStubs.get(c, () => {
      const rng = createSynthRng(seed, 'suburban/stubs/v1/' + c);
      const has = rng.next() < S.chance;
      const k = c * CN + S.nodes[0] + Math.floor(rng.next() * (S.nodes[1] - S.nodes[0] + 1));
      const side = rng.next() < 0.5 ? -1 : 1;
      const angle = (rng.next() * 2 - 1) * S.angle;
      const len = rng.range(S.length[0], S.length[1]);
      if (!has) return null;
      const p = poseAt(k);
      // The road normal (driver's right) at node k, turned to the side and by the angle.
      const bx = -Math.sin(p.a) * side;
      const bz = Math.cos(p.a) * side;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      return { c, k, side, angle, len, x: p.x, z: p.z, dx: bx * ca - bz * sa, dz: bx * sa + bz * ca, w: widthAt(k), outer: outerAt(k) };
    });
  }

  /** Axis of a stub `len` metres long beyond the collector's sidewalk. */
  function stubGeom(r, len) {
    const tB = r.w + r.outer + len + dEnd;
    const tC = tB - dEnd;
    return {
      len,
      px: r.x, pz: r.z,
      dx: r.dx, dz: r.dz,
      tB, tC,
      cx: r.x + r.dx * tC, cz: r.z + r.dz * tC,
      bx: r.x + r.dx * tB, bz: r.z + r.dz * tB,
      w: r.w, outer: r.outer,
    };
  }

  /** True when two drawn stubs come too close (the earlier one wins). */
  function stubsClash(r, q) {
    const dk = Math.abs(r.k - q.k);
    if (dk < S.cross) return true;
    if (r.side === q.side && dk < S.spacing) return true;
    const a = stubGeom(r, r.len);
    const b = stubGeom(q, q.len);
    return sbSegSeg(a.px, a.pz, a.bx, a.bz, b.px, b.pz, b.bx, b.bz) < S.apart;
  }

  /** True when a stub's axis and turning circle keep clear of the road. */
  function stubClear(cor, g) {
    for (let t = g.w + g.outer + 9; t <= g.tB + 1e-9; t += 2.5) {
      const near = mkNearest(cor, g.px + g.dx * t, g.pz + g.dz * t);
      if (near && near.d - near.w - near.outer < S.clear) return false;
    }
    const r = S.bulb + S.walk;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const near = mkNearest(cor, g.bx + r * Math.cos(a), g.bz + r * Math.sin(a));
      if (near && near.d - near.w - near.outer < S.ringClear) return false;
    }
    return true;
  }

  /** The turning circle's fan and its sidewalk ring (pieces and walks of the stub's street). */
  function bulbParts(g) {
    const bx = -g.dx;
    const bz = -g.dz;
    // Left of the street's direction d: -(right) = (dz, -dx).
    const lx = g.dz;
    const lz = -g.dx;
    const at = (phi, r) => [g.bx + r * (Math.cos(phi) * bx + Math.sin(phi) * lx), g.bz + r * (Math.cos(phi) * bz + Math.sin(phi) * lz)];
    // Fan from the centre over the rim: from the chord's left end round the
    // far side to its right end, closed along the chord.
    const phi0 = Math.asin(S.halfWidth / S.bulb);
    const n = 24;
    const left = [];
    const right = [];
    let v = 0;
    let prev = null;
    for (let i = 0; i <= n + 1; i++) {
      const p = i <= n ? at(phi0 + ((Math.PI * 2 - 2 * phi0) * i) / n, S.bulb) : at(phi0, S.bulb);
      if (prev) v += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      prev = p;
      left.push(g.bx, g.bz, v);
      right.push(p[0], p[1], v);
    }
    // Sidewalk ring, clear of the street's own sidewalks (lateral hw + walk).
    const al = Math.asin(Math.min(1, (S.halfWidth + S.walk) / S.bulb));
    const wl = [];
    const wr = [];
    for (let i = 0; i <= n; i++) {
      const phi = al + ((Math.PI * 2 - 2 * al) * i) / n;
      const o = at(phi, S.bulb + S.walk);
      const q = at(phi, S.bulb);
      wl.push(o[0], o[1], 0);
      wr.push(q[0], q[1], 0);
    }
    // side -1: the street (the kerb face) is on the walk's right, the inner ring.
    return { piece: { left, right, mouths: [] }, walk: { side: -1, left: wl, right: wr } };
  }

  const stubs = sbCache(SB_KEEP);
  /** The stub chunk c keeps: { c, k, side, geom, street, gaps }, or null. */
  function stubOf(c) {
    if (c < S.firstChunk) return null;
    return stubs.get(c, () => {
      const r = rawStub(c);
      if (!r) return null;
      for (let p = c - 1; p >= c - R.reach; p--) {
        const q = rawStub(p);
        if (q && stubsClash(r, q)) return null;
      }
      const cor = windowOf(c);
      let g = null;
      for (let len = r.len; len >= S.minLength - 1e-9; len -= S.shorten) {
        const t = stubGeom(r, len);
        if (stubClear(cor, t)) {
          g = t;
          break;
        }
      }
      if (!g) return null;
      const edge = { id: 'sb' + c, cls: 'residential', geom: [g.px * 10, g.pz * 10, g.cx * 10, g.cz * 10], lanesF: 1, lanesB: 1, laneW: S.halfWidth * 10 };
      const planned = mkPlanMap({ areas: { buildings: [] }, network: { edges: [edge] } }, cor, { chunkNodes: CN, kerbReturn: S.returnRadius });
      const st = planned.streets[0];
      const ribbons = st ? st.pieces.filter((p) => !p.corner) : [];
      const corners = st ? st.pieces.filter((p) => p.corner) : [];
      // One ribbon from the road to the circle, its mouth at the road end,
      // with a kerb return either side.
      if (!st || ribbons.length !== 1 || ribbons[0].mouths.length !== 1 || ribbons[0].mouths[0].end !== 'head' || corners.length !== 2) return null;
      const bulb = bulbParts(g);
      const shift = (list) => list.map((iv) => [iv[0] + cor.k0, iv[1] + cor.k0]);
      const street = {
        id: 'sb' + c,
        cls: st.cls,
        name: null,
        hw: st.hw,
        lanes: st.lanes,
        oneway: false,
        marked: false,
        pieces: [ribbons[0], bulb.piece].concat(corners.map((p) => ({ left: p.left, right: p.right, mouths: [], corner: true }))),
        walks: st.walks.concat([bulb.walk]),
        k: r.k,
        k0: st.k0 + cor.k0,
        k1: st.k1 + cor.k0,
      };
      return { c, k: r.k, side: r.side, geom: g, street, gaps: { left: shift(planned.gaps.left), right: shift(planned.gaps.right) } };
    });
  }

  /** Kept stubs of the chunks within reach of chunk c. */
  function stubsNear(c) {
    const out = [];
    for (let q = c - R.reach; q <= c + R.reach; q++) {
      const s = stubOf(q);
      if (s) out.push(s);
    }
    return out;
  }

  /** True when house h keeps `pad` beyond stub s's street and sidewalks. */
  function clearOfStub(h, s, pad) {
    const g = s.geom;
    for (const p of h.parts) {
      if (!sbRectClearOfSeg(p.rect, g.px, g.pz, g.cx, g.cz, S.halfWidth + S.walk + pad)) return false;
      if (sbPointDist(p.rect, g.bx, g.bz) < S.bulb + S.walk + pad) return false;
    }
    return true;
  }

  /** True when every part of house h clears the road (clearance rule plus `margin`). */
  function clearOfRoad(cor, h, margin) {
    for (const p of h.parts) {
      if (mkClearance(cor, p.ring).margin < margin) return false;
    }
    return true;
  }

  // --- houses ---
  const LT = R.lots;

  /** Draws of one house (the same eleven for every lot, whatever is used). */
  function drawHouse(rng) {
    return {
      empty: rng.next() < LT.empty,
      along: rng.next() < LT.along,
      a: rng.next(),
      b: rng.next(),
      setback: rng.next(),
      garage: rng.next() < LT.garage,
      garageLeft: rng.next() < 0.5,
      jitter: rng.next(),
      two: rng.next() < LT.twoStorey,
      hipped: rng.next() < LT.hipped,
      hash: rng.uint32(),
    };
  }

  function sizeOf(d) {
    const W = d.along ? LT.wide[0] + d.a * (LT.wide[1] - LT.wide[0]) : LT.narrow[0] + d.a * (LT.narrow[1] - LT.narrow[0]);
    const D = d.along ? LT.shallow[0] + d.b * (LT.shallow[1] - LT.shallow[0]) : LT.deep[0] + d.b * (LT.deep[1] - LT.deep[0]);
    return { W, D };
  }

  /**
   * A house (and garage) facing a street: `ox, oz` the point on the street's
   * edge line in front of the lot's middle, (ux, uz) along the street, (vx, vz)
   * away from it, `room` the lot's usable width.
   */
  function placeHouse(id, d, ox, oz, ux, uz, vx, vz, setback, room) {
    const { W, D } = sizeOf(d);
    const withGarage = d.garage && W + LT.garageGap + LT.garageWidth <= room;
    const total = W + (withGarage ? LT.garageGap + LT.garageWidth : 0);
    const shift = (room - total) * (d.jitter - 0.5);
    const hAlong = shift + (withGarage ? (d.garageLeft ? 1 : -1) * (LT.garageGap + LT.garageWidth) / 2 : 0);
    const hd = setback + D / 2;
    const parts = [];
    // The rectangle's u axis runs along the street, so W > D puts the ridge
    // along it (mkPitchedRoof follows the long axis).
    const house = sbRect(ox + ux * hAlong + vx * hd, oz + uz * hAlong + vz * hd, ux, uz, W / 2, D / 2);
    // u x v must be the frame's (ux, uz) x (-uz, ux): flip u when v is on the other side.
    parts.push({ id, kind: 'house', rect: house, cls: 'house', storeys: d.two ? 2 : 1, roof: d.hipped ? 'hipped' : 'gabled', hash: d.hash });
    if (withGarage) {
      const gAlong = hAlong + (d.garageLeft ? -1 : 1) * (W / 2 + LT.garageGap + LT.garageWidth / 2);
      const gd = setback + 1 + LT.garageDepth / 2;
      parts.push({
        id: id + ':g',
        kind: 'garage',
        rect: sbRect(ox + ux * gAlong + vx * gd, oz + uz * gAlong + vz * gd, ux, uz, LT.garageWidth / 2, LT.garageDepth / 2),
        cls: 'small',
        storeys: 1,
        roof: 'flat',
        hash: (d.hash ^ 0x9e3779b9) >>> 0,
      });
    }
    for (const p of parts) p.ring = sbRing(p.rect);
    return parts;
  }

  const rawLotsCache = sbCache(SB_KEEP);
  /** Drawn houses of chunk c's lots (before any check), left side first. */
  function rawLots(c) {
    if (c < 0) return [];
    return rawLotsCache.get(c, () => {
      const cor = windowOf(c);
      const out = [];
      for (const side of [-1, 1]) {
        for (let j = 0; j < LT.perChunk; j++) {
          const lot = c * LT.perChunk + j;
          const d = drawHouse(createSynthRng(seed, 'suburban/lots/v1/' + (side < 0 ? 'l' : 'r') + '/' + lot));
          if (d.empty) continue;
          const s = (c * CN * 10) + (j + 0.5) * LT.width;
          const k = s / 10;
          const f = frameAt(cor, k);
          const ux = f.nz;
          const uz = -f.nx;
          const vx = side * f.nx;
          const vz = side * f.nz;
          const off = f.w + f.outer;
          const setback = LT.setback[0] + d.setback * (LT.setback[1] - LT.setback[0]);
          const id = 'm' + (side < 0 ? 'l' : 'r') + lot;
          const parts = placeHouse(id, d, f.x + vx * off, f.z + vz * off, ux, uz, vx, vz, setback, LT.width - 2 * LT.edge);
          out.push({ id, lot, side, k, parts });
        }
      }
      return out;
    });
  }

  const mainCache = sbCache(SB_KEEP);
  /** Kept lot houses of chunk c and counts: { houses, stats }. */
  function mainHouses(c) {
    if (c < 0) return { houses: [], stats: null };
    return mainCache.get(c, () => {
      const cor = windowOf(c);
      const near = stubsNear(c);
      const lots = rawLots(c);
      const before = rawLots(c - 1).concat(lots);
      const stats = { drawn: lots.length, overlap: 0, road: 0, stub: 0, kept: 0 };
      const houses = [];
      for (const h of lots) {
        if (before.some((o) => o.side === h.side && o.lot < h.lot && o.lot >= h.lot - 6 && !sbHousesApart(h, o, R.margin.house))) {
          stats.overlap += 1;
          continue;
        }
        if (!clearOfRoad(cor, h, R.margin.road)) {
          stats.road += 1;
          continue;
        }
        if (near.some((s) => !clearOfStub(h, s, R.margin.zone))) {
          stats.stub += 1;
          continue;
        }
        houses.push(h);
      }
      stats.kept = houses.length;
      return { houses, stats };
    });
  }

  const SL = R.stubLots;
  const rawStubHouseCache = sbCache(SB_KEEP);
  /** Drawn houses of chunk c's stub (before any check). */
  function rawStubHouses(c) {
    const s = stubOf(c);
    if (!s) return [];
    return rawStubHouseCache.get(c, () => {
      const g = s.geom;
      const out = [];
      let i = 0;
      const rng = () => createSynthRng(seed, 'suburban/stub-houses/v1/' + c + '/' + i++);
      const t0 = g.w + g.outer + SL.first;
      const t1 = g.tB - S.bulb - S.walk - 1;
      // Right of the stub's direction d.
      const mx = -g.dz;
      const mz = g.dx;
      for (const side of [-1, 1]) {
        for (let t = t0; t + SL.width <= t1 + 1e-9; t += SL.width) {
          const d = drawHouse(rng());
          if (d.empty) continue;
          const vx = side * mx;
          const vz = side * mz;
          const off = S.halfWidth + S.walk;
          const at = t + SL.width / 2;
          const setback = SL.setback[0] + d.setback * (SL.setback[1] - SL.setback[0]);
          const id = 's' + c + ':' + (side < 0 ? 'l' : 'r') + Math.round(t);
          const parts = placeHouse(id, d, g.px + g.dx * at + vx * off, g.pz + g.dz * at + vz * off, g.dx, g.dz, vx, vz, setback, SL.width - 2 * LT.edge);
          out.push({ id, side, k: s.k, parts });
        }
      }
      for (const deg of SL.bulb) {
        const d = drawHouse(rng());
        if (d.empty) continue;
        const a = deg * SB_DEG;
        // Outward from the circle's centre, turned from straight on.
        const vx = g.dx * Math.cos(a) - g.dz * Math.sin(a);
        const vz = g.dx * Math.sin(a) + g.dz * Math.cos(a);
        const off = S.bulb + S.walk;
        const setback = SL.setback[0] + d.setback * (SL.setback[1] - SL.setback[0]);
        const id = 's' + c + ':b' + deg;
        const parts = placeHouse(id, d, g.bx + vx * off, g.bz + vz * off, -vz, vx, vx, vz, setback, SL.width - 2 * LT.edge);
        out.push({ id, side: 0, k: s.k, parts });
      }
      return out;
    });
  }

  const stubHouseCache = sbCache(SB_KEEP);
  /** Kept houses of chunk c's stub and counts: { houses, stats }. */
  function stubHouses(c) {
    const s = stubOf(c);
    if (!s) return { houses: [], stats: null };
    return stubHouseCache.get(c, () => {
      const cor = windowOf(c);
      const near = stubsNear(c);
      const mains = [];
      const earlier = [];
      for (let q = c - R.reach; q <= c + R.reach; q++) {
        mains.push(...mainHouses(q).houses);
        if (q < c) earlier.push(...rawStubHouses(q));
      }
      const drawn = rawStubHouses(c);
      const stats = { drawn: drawn.length, overlap: 0, road: 0, stub: 0, kept: 0 };
      const houses = [];
      for (const h of drawn) {
        if (earlier.some((o) => !sbHousesApart(h, o, R.margin.house)) || mains.some((o) => !sbHousesApart(h, o, R.margin.house)) || houses.some((o) => !sbHousesApart(h, o, R.margin.house))) {
          stats.overlap += 1;
          continue;
        }
        if (!clearOfRoad(cor, h, R.margin.road)) {
          stats.road += 1;
          continue;
        }
        if (near.some((z) => !clearOfStub(h, z, R.margin.zone))) {
          stats.stub += 1;
          continue;
        }
        houses.push(h);
      }
      stats.kept = houses.length;
      return { houses, stats };
    });
  }

  /**
   * Building records (mkPlanMap's shape) of a kept house: k0 and k1 the first
   * and last node within MK_LIMITS.buildingRange of it (in view from the
   * first approach to the last pass).
   */
  function records(h, c, cor) {
    return h.parts.map((p) => {
      const height = p.storeys * 3 + (p.kind === 'garage' ? -0.2 : 0.5);
      const reach = mkNodeReach(cor, p.rect.cx, p.rect.cz, MK_LIMITS.buildingRange);
      return {
        id: p.id,
        kind: p.kind,
        cls: p.cls,
        outer: p.ring,
        holes: [],
        tris: sbTris(p.ring),
        area: 4 * p.rect.hl * p.rect.hs,
        k: reach ? reach.k + cor.k0 : h.k,
        k0: reach ? reach.k0 + cor.k0 : c * CN,
        k1: reach ? reach.k1 + cor.k0 : (c + 1) * CN,
        d: 0,
        side: h.side,
        profile: 'suburban',
        form: { cls: p.cls, storeys: p.storeys, height, source: 'synthetic', roof: p.roof, hash: p.hash },
        clip: 'none',
      };
    });
  }

  const chunkCache = sbCache(SB_KEEP);
  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  /** Chunk c (see createSuburbPlan), or null for c < 0. */
  function chunk(c) {
    if (!Number.isInteger(c) || c < 0) return null;
    return chunkCache.get(c, () => {
      const t0 = now();
      // Plan the lot houses `reach` chunks ahead first: they need the stubs
      // (and road windows) up to 2 * reach chunks ahead, which a chunk with a
      // stub of its own needs too. Planned chunk by chunk in order, every
      // chunk then builds about one window, instead of a stub's chunk building
      // up to eight at once. The results are the same in any order.
      mainHouses(c + R.reach);
      const s = stubOf(c);
      const main = mainHouses(c);
      const sub = stubHouses(c);
      const cor = windowOf(c);
      const buildings = [];
      for (const h of main.houses) buildings.push(...records(h, c, cor));
      for (const h of sub.houses) buildings.push(...records(h, c, cor));
      // In view until the last node any of it is within range of.
      let k1 = (c + 1) * CN;
      for (const b of buildings) k1 = Math.max(k1, b.k1);
      if (s) k1 = Math.max(k1, s.street.k1);
      // The independent check: every kept footprint clears the road.
      let violations = 0;
      for (const b of buildings) {
        if (mkClearance(cor, b.outer).margin < -1e-3) violations += 1;
      }
      const ms = now() - t0;
      totals.chunks += 1;
      totals.ms += ms;
      return {
        c,
        k0: c * CN,
        k1: Math.ceil(k1),
        buildings,
        streets: s ? [s.street] : [],
        gaps: s ? s.gaps : { left: [], right: [] },
        // The cul-de-sac's axis: from the collector's centre (p) to the
        // turning circle's chord (c) and centre (b).
        axis: s ? { px: s.geom.px, pz: s.geom.pz, cx: s.geom.cx, cz: s.geom.cz, bx: s.geom.bx, bz: s.geom.bz } : null,
        stats: {
          ms: Math.round(ms * 100) / 100,
          lots: main.stats,
          stub: s ? { k: s.k, side: s.side, length: Math.round(s.geom.len * 10) / 10 } : null,
          stubHouses: sub.stats,
          houses: main.houses.length + sub.houses.length,
          buildings: buildings.length,
          violations,
        },
        hash: null,
      };
    });
  }

  /** SHA-256 of chunk c's content, rounded to centimetres (the WP18 check). */
  function hash(c) {
    const ch = chunk(c);
    if (!ch) return null;
    if (!ch.hash) {
      const cm = (v) => Math.round(v * 100);
      const flat = (list) => list.map(cm);
      const body = {
        version: SUBURB_PLAN_VERSION,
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

  /** True when the kerb on `side` (-1 left, +1 right) has a stub's mouth at fractional node k. */
  function gapAt(side, k) {
    if (!(k >= 0)) return false;
    const c = Math.floor(k / CN);
    for (let q = c - 1; q <= c + 1; q++) {
      const s = q >= S.firstChunk ? stubOf(q) : null;
      if (!s) continue;
      for (const iv of side < 0 ? s.gaps.left : s.gaps.right) {
        if (k >= iv[0] && k <= iv[1]) return true;
      }
    }
    return false;
  }

  return {
    version: SUBURB_PLAN_VERSION,
    seed,
    chunkNodes: CN,
    rules: R,
    poseAt,
    chunk,
    hash,
    gapAt,
    stats: () => ({ chunks: totals.chunks, planMs: Math.round(totals.ms * 10) / 10, corridors: totals.corridors, cached: chunkCache.size() }),
  };
}
