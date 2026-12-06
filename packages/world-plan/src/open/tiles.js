// Open worlds (worlds-plan.md WP20-WP21, Appendices X and Y): the pure side
// of driving every street of a world pack instead of one route.
//
// owIndex(world) indexes a decoded pack (pack/pack.js decodeWorldPack's
// `world`): its streets (every network edge, tunnels included) with their
// half-widths, as mapkit/plan.js draws side streets; its buildings and land
// use zones; a grid of street segments for ground and nearest-street queries;
// and the pack's data box (its Overpass bbox) on the world plane. Where
// streets meet, a junction pad paves the corners between them (kerb returns,
// owJunctions) and each street's ribbon runs from pad to pad; streets of the
// walk classes get sidewalks on each side where buildings stand near, round
// the pads' corners too.
//
// The world is cut into square tiles of OW_LIMITS.tile metres, addressed by
// (ix, iz) = floor(x / tile), floor(z / tile). owTile(index, ix, iz) gives a
// tile's content: each street's ribbon pieces whose segments have their
// midpoint in the tile (a piece runs on to the first point of the next tile,
// and its end cross-sections are computed with the neighbouring points, so
// pieces of neighbouring tiles meet edge to edge), the pads whose vertex is
// in the tile, the sidewalk pieces split like the ribbons, the buildings
// whose centroid is in the tile, and the land use zones that reach into it.
// Every street segment, pad, sidewalk segment and building is in exactly one
// tile.
//
// owGround(index, x, z) says what the wheels are on: 0 a carriageway or a
// pad, 1 the verge band beside a carriageway (OW_LIMITS.band, the engine's
// own), 2 the ground, 3 a sidewalk (OW_LIMITS.kerb high).
// owLocate finds the street under or near the car and its lane; owStartPose
// and owSnapPose place the car on a street.
//
// Walls (WP22, Appendix Z): every building is solid but those a street runs
// through (a carriageway reaching more than OW_LIMITS.openDepth into it) and
// open structures (OW_OPEN_KINDS); the town box is closed all round.
// owWall(index, x, z) gives the nearest wall within OW_LIMITS.wallReach: its
// id, the signed distance (+ on the side the car belongs, outside a building
// or inside the town) and the unit normal toward that side. owTile draws the
// town edge as a barrier (a record of cls 'edge') just outside the box.
//
// Water and bridges (WP23, Appendix AA): water zones lie OW_LIMITS.waterDepth
// below the ground behind quay walls, and their shores are walls (OW_WATER_WALL)
// except on a bridge's span; a bridge street's stretch over water gets a deck,
// piers and a parapet either side (thin walls, OW_THIN_WALL). Tunnels are
// streets (the car drives through) with a portal frame where they meet a
// street that is no tunnel. owTile gives each tile's water works.
//
// Plain ES module, no I/O. Top-level names carry the OW_ / ow prefix:
// static/js/world.js bundles this file in one scope with src/world/.

import { mkResample, mkSections, mkTriCoords, mkBuildingForm, MK_LIMITS } from '../mapkit/plan.js';
import { createProjection } from '../projection.js';

/** Bump when owIndex / owTile give other content for the same pack. */
export const OPEN_VERSION = 4;

export const OW_LIMITS = Object.freeze({
  // Tile side (m).
  tile: 250,
  // Cell of the street segment grid (m).
  cell: 8,
  // Verge band beyond a carriageway's edge (m): the engine's Ut.
  band: 0.4,
  // Nearest street the car is localised on, at most this far (m).
  reach: 25,
  // Resampling step of a street's centre line (m), as the map scenery's.
  step: MK_LIMITS.streetStep,
  // The town: the pack's data box inset by this (m).
  inset: 100,
  // Ground texture: pixels per tile side.
  groundPx: 128,
  // Street ribbons lie this much higher per class rank (m), so where two
  // overlap outside a junction pad the more important one is drawn on top.
  liftStep: 0.002,
  // Junction pads lie this high (m), above every ribbon (rank <= 10).
  padLift: 0.025,
  // Junctions: a pad reaches at most this far along a street (m).
  padMax: 25,
  // and at least this far.
  padMin: 1,
  // The direction of a street end is taken over this much of it (m).
  endReach: 6,
  // Two streets meeting this straight (rad between their ends) with half-widths
  // this close (m) need no pad: their ribbons join.
  straight: (160 * Math.PI) / 180,
  straightHw: 0.5,
  // Gaps between two streets this close to a straight line (rad) are a straight
  // side; gaps this small (rad) a cap.
  straightGap: (5 * Math.PI) / 180,
  capGap: (5 * Math.PI) / 180,
  // Two streets this close (rad) whose edges part beyond the pads' reach are
  // a fork: the pad covers both cross-sections as one.
  fork: (30 * Math.PI) / 180,
  // Kerb returns: radius between two streets (m), between a service street and
  // another, the longest tangent (the radius shrinks to fit), and the smallest
  // radius kept (a smaller one is a sharp corner).
  returnR: 6,
  returnRService: 3,
  returnTangentMax: 12,
  returnMin: 1,
  // A kerb return's arc is drawn in steps of at most this angle (rad).
  arcStep: (10 * Math.PI) / 180,
  // Sidewalks: width and kerb height (m), as the map scenery's side streets.
  walk: MK_LIMITS.sideWalk,
  kerb: MK_LIMITS.sideKerb,
  // A street gets sidewalks where a building's centroid stands this near (m).
  walkNear: 40,
  // A sidewalk keeps this far from other carriageways (m) and is at least this long.
  walkGap: 0.3,
  walkMinLen: 2,
  // Walls (WP22): a building a carriageway reaches more than this far into
  // (m) is open (a passage or a roof over a street); carriageways are sampled
  // every wallStep (m) at their centre and wallSide of their half-width.
  openDepth: 1,
  wallStep: 1,
  wallSide: 0.9,
  // Walls are reported up to this far from the car's side (m), from a grid
  // of this cell (m).
  wallReach: 4,
  wallCell: 8,
  // The town edge's barrier: width and height (m), outside the town box.
  edgeWidth: 0.5,
  edgeHeight: 0.9,
  // Water (WP23): the surface lies this far below the ground (m), and quay
  // walls line the shores from the ground down to quayFoot below it, in
  // pieces of at most quayStep (m). Ground texture pixels per tile side
  // where a tile has water (its shore is cut out of the ground).
  waterDepth: 2.5,
  quayFoot: 3.5,
  quayStep: 20,
  groundPxWater: 512,
  // Bridges over water: a span runs spanRun (m) on beyond the water at
  // either end (within the ribbon); wet stretches closer than spanMerge (m)
  // are one span. Railings: gapped railGap (m) from the carriageway's edge,
  // railWidth wide, railHeight high. The deck reaches deckEdge (m) beyond the
  // railings and deckDepth below the ribbon. Piers every pierStep (m) over
  // the water, pierLength along the bridge and pierFill of its carriageway
  // across. Water is no wall on a bridge's carriageway and bridgeMargin (m)
  // beyond it.
  spanRun: 2,
  spanMerge: 6,
  railGap: 0.05,
  railWidth: 0.3,
  railHeight: 1,
  deckEdge: 0.1,
  deckDepth: 1,
  pierStep: 30,
  pierLength: 1.6,
  pierFill: 0.8,
  bridgeMargin: 1,
  // Tunnel portals (m): height, pillar width, lintel depth, and the width
  // beyond the carriageway either side.
  portalHeight: 4.5,
  portalPillar: 0.8,
  portalLintel: 1,
  portalMargin: 0.5,
  // A thin wall (a railing, a portal) is no wall more than this far behind
  // it (m): a car there is not on its side.
  thinBack: 1,
});

/** Building kinds that are open structures, never walls. */
const OW_OPEN_KINDS = Object.freeze({ roof: true, carport: true });

/** Wall id of the town edge (buildings: their index + 1). */
export const OW_EDGE_WALL = -1;
/** Wall ids of water zones (this less the zone's index) and of thin walls, railings and portals (this less theirs). */
export const OW_WATER_WALL = -100;
export const OW_THIN_WALL = -1000000;

// Street classes and their rank (draw order at junctions; which street the
// car is localised on when two overlap). Unknown classes rank 0.
const OW_RANK = Object.freeze({
  motorway: 10, trunk: 9, primary: 8, secondary: 7, tertiary: 6,
  motorway_link: 5, trunk_link: 5, primary_link: 5, secondary_link: 5, tertiary_link: 5,
  unclassified: 4, residential: 3, living_street: 2, road: 1, service: 0,
});

// Classes whose ribbons carry lane markings (mapkit/plan.js MK_STREET_MARKED).
const OW_MARKED = Object.freeze({
  motorway: true, trunk: true, primary: true, secondary: true, tertiary: true,
  motorway_link: true, trunk_link: true, primary_link: true, secondary_link: true, tertiary_link: true,
});

// Classes the car may start on (owStartPose).
const OW_START = Object.freeze({ primary: true, secondary: true, tertiary: true });

// Classes whose streets get sidewalks where buildings stand near
// (mapkit/plan.js MK_STREET_WALKS).
const OW_WALK_CLS = Object.freeze({
  primary: true, secondary: true, tertiary: true, primary_link: true, secondary_link: true, tertiary_link: true,
  unclassified: true, residential: true, living_street: true,
});

// Land use colours of the ground texture (sRGB), and the base colour (grass).
export const OW_GROUND = Object.freeze({
  base: '#6b8a48',
  residential: '#86897a',
  commercial: '#8c877f',
  industrial: '#7f7f7c',
  rural: '#97a05a',
  forest: '#3e6632',
  green: '#5e8d42',
  other: '#7a8866',
  water: '#3b6c8c',
});

function owKey(ix, iz) {
  return (ix + 32768) * 65536 + (iz + 32768);
}

/** Numeric id of tile (ix, iz) (the map layer's chunk id). */
export function owTileId(ix, iz) {
  return (ix + 512) * 1024 + (iz + 512);
}

/** Tile (ix, iz) of a tile id. */
export function owTileOf(id) {
  return { ix: Math.floor(id / 1024) - 512, iz: (id % 1024) - 512 };
}

/** Half-width (m) of a street of an edge, as mapkit/plan.js mkStreetCandidate. */
export function owHalfWidth(e) {
  const lanes = Math.max(1, (e.lanesF || 0) + (e.lanesB || 0));
  const laneW = Number.isInteger(e.laneW) && e.laneW > 0 ? e.laneW / 10 : 3;
  let hw = (lanes * laneW) / 2;
  if (e.cls === 'service') hw = Math.min(hw, 2.5);
  return Math.max(1.5, Math.min(9, hw));
}

function owRingArea(r) {
  let a = 0;
  const n = r.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) a += r[2 * j] * r[2 * i + 1] - r[2 * i] * r[2 * j + 1];
  return Math.abs(a) / 2;
}

function owBox(flat) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    if (flat[i] < x0) x0 = flat[i];
    if (flat[i] > x1) x1 = flat[i];
    if (flat[i + 1] < z0) z0 = flat[i + 1];
    if (flat[i + 1] > z1) z1 = flat[i + 1];
  }
  return { x0, z0, x1, z1 };
}

/** The pack's Overpass bbox on the world plane, or the streets' box. */
function owDataBox(world, streets) {
  const bb = world && world.source && world.source.bbox;
  const o = world && world.projection && world.projection.origin;
  if (bb && o && [bb.south, bb.west, bb.north, bb.east].every((v) => typeof v === 'number' && isFinite(v))) {
    const pr = createProjection(o);
    const corners = [pr.toLocal(bb.south, bb.west), pr.toLocal(bb.south, bb.east), pr.toLocal(bb.north, bb.west), pr.toLocal(bb.north, bb.east)];
    return owBox(corners.reduce((a, p) => a.concat([p.x, p.z]), []));
  }
  let box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const s of streets) {
    const b = owBox(s.pts);
    box = { x0: Math.min(box.x0, b.x0), z0: Math.min(box.z0, b.z0), x1: Math.max(box.x1, b.x1), z1: Math.max(box.z1, b.z1) };
  }
  return box;
}

/** Length of flat polyline p (m). */
function owLength(p) {
  let l = 0;
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return l;
}

/**
 * Point and unit direction at arc length a along flat polyline p (clamped):
 * { x, z, tx, tz }. At a vertex the segment starting there is taken, or with
 * `late` the one ending there.
 */
function owFrameAt(p, a, late) {
  const n = p.length >> 1;
  let acc = 0;
  let tx = 1;
  let tz = 0;
  for (let j = 0; j + 1 < n; j++) {
    const ax = p[2 * j];
    const az = p[2 * j + 1];
    const dx = p[2 * j + 2] - ax;
    const dz = p[2 * j + 3] - az;
    const l = Math.hypot(dx, dz);
    if (l > 0) {
      tx = dx / l;
      tz = dz / l;
    }
    if ((l > 0 && (late ? a <= acc + l : a < acc + l)) || j + 2 >= n) {
      const u = l > 0 ? Math.max(0, Math.min(1, (a - acc) / l)) : 0;
      return { x: ax + dx * u, z: az + dz * u, tx, tz };
    }
    acc += l;
  }
  return { x: p[0], z: p[1], tx, tz };
}

/** The part of flat polyline p from arc length a to b (vertices within 1 cm of either end dropped). */
function owSubLine(p, a, b, length) {
  if (a <= 0 && b >= length) return p.slice();
  const f0 = owFrameAt(p, a, false);
  const out = [f0.x, f0.z];
  let acc = 0;
  for (let i = 2; i < p.length; i += 2) {
    acc += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (acc <= a + 0.01) continue;
    if (acc >= b - 0.01) break;
    out.push(p[i], p[i + 1]);
  }
  const f1 = owFrameAt(p, b, true);
  out.push(f1.x, f1.z);
  return out;
}

/** Whether (x, z) is inside closed flat polygon `loop` (even-odd). */
function owInPoly(loop, x, z) {
  let inside = false;
  const n = loop.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = loop[2 * i];
    const zi = loop[2 * i + 1];
    const xj = loop[2 * j];
    const zj = loop[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Where street a's next-side edge (offset ha) meets street b's previous-side
 * edge (offset hb), both through (cx, cz): { pa, pb, x, z } (pa, pb along each
 * street from the vertex), or null when they are parallel.
 */
function owEdgeMeet(cx, cz, a, ha, b, hb) {
  // t_a pa - t_b pb = -m_a ha - m_b hb, m = (-tz, tx).
  const rx = a.tz * ha + b.tz * hb;
  const rz = -a.tx * ha - b.tx * hb;
  const det = -(a.tx * b.tz - a.tz * b.tx);
  if (Math.abs(det) < 1e-9) return null;
  const pa = (rx * -b.tz - rz * -b.tx) / det;
  const pb = (a.tx * rz - a.tz * rx) / det;
  return { pa, pb, x: cx + a.tx * pa - a.tz * ha, z: cz + a.tz * pa + a.tx * ha };
}

/**
 * The corner of a junction at (cx, cz) between end a and the next end b
 * counter-clockwise, `alpha` (rad) apart. Ends carry { tx, tz } (unit, away
 * from the vertex), hw, smax and s (the street). Returns { kind, pts, needA,
 * needB, ... }: kind 'arc' (a kerb return), 'sharp' (the edges' meeting
 * point), 'reflex' (the outside of a bend: the edges meet behind or beside
 * the vertex) or 'chord' (a straight side, or no corner fits); pts the outline
 * between the two streets' edges, needA / needB how far along each street the
 * pad must reach for it.
 */
function owCorner(cx, cz, a, b, alpha) {
  const L = OW_LIMITS;
  const chord = { kind: 'chord', pts: [], needA: 0, needB: 0 };
  if (Math.abs(alpha - Math.PI) <= L.straightGap) return { ...chord, straight: true };
  if (alpha < L.capGap) return { ...chord, kind: 'fork' };
  if (alpha > 2 * Math.PI - L.capGap) return chord;
  const P = owEdgeMeet(cx, cz, a, a.hw, b, b.hw);
  if (!P) return chord;
  if (alpha > Math.PI) {
    if (Math.abs(P.pa) > L.padMax || Math.abs(P.pb) > L.padMax) return chord;
    const Q = owEdgeMeet(cx, cz, a, a.hw + L.walk, b, b.hw + L.walk);
    return { kind: 'reflex', pts: [[P.x, P.z]], needA: Math.max(0, P.pa), needB: Math.max(0, P.pb), outer: Q ? [Q.x, Q.z] : null };
  }
  // Nearly straight on, the wider street's edge runs on past the vertex: a
  // change of width, no corner.
  if (alpha >= L.straight && (P.pa < 0 || P.pb < 0)) return chord;
  // The edges part beyond a pad's reach (a short street, or a fork): the pad
  // reaches as far toward their meeting point as it may.
  if (P.pa > a.smax || P.pb > b.smax) {
    const far = { ...chord, needA: Math.min(a.smax, Math.max(0, P.pa)), needB: Math.min(b.smax, Math.max(0, P.pb)) };
    if (alpha < L.fork) far.kind = 'fork';
    return far;
  }
  let R = a.s.cls === 'service' || b.s.cls === 'service' ? L.returnRService : L.returnR;
  const tanH = Math.tan(alpha / 2);
  let td = R / tanH;
  const tdMax = Math.min(L.returnTangentMax, a.smax - P.pa, b.smax - P.pb);
  if (td > tdMax) {
    td = Math.max(0, tdMax);
    R = td * tanH;
  }
  if (R < L.returnMin) return { kind: 'sharp', pts: [[P.x, P.z]], needA: Math.max(0, P.pa), needB: Math.max(0, P.pb) };
  // Tangent points on both edges and the arc's centre, in the gap.
  const Ta = P.pa + td;
  const Tb = P.pb + td;
  const ox = cx + a.tx * Ta - a.tz * (a.hw + R);
  const oz = cz + a.tz * Ta + a.tx * (a.hw + R);
  const bx = cx + b.tx * Tb + b.tz * b.hw;
  const bz = cz + b.tz * Tb - b.tx * b.hw;
  // From the centre, the first tangent point lies at -m_a, m_a = (-tz, tx).
  const a0 = Math.atan2(-a.tx, a.tz);
  let sw = Math.atan2(bz - oz, bx - ox) - a0;
  while (sw > Math.PI) sw -= 2 * Math.PI;
  while (sw <= -Math.PI) sw += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(sw) / L.arcStep));
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = a0 + (sw * k) / n;
    pts.push([ox + R * Math.cos(t), oz + R * Math.sin(t)]);
  }
  return { kind: 'arc', pts, needA: Math.max(0, Ta), needB: Math.max(0, Tb), arc: { ox, oz, R, a0, sw, n } };
}

/**
 * Arc length from one end of flat polyline p (length len) to its first point
 * d metres from (cx, cz), or len when it never gets that far.
 */
function owArcAt(p, len, atStart, cx, cz, d) {
  if (d <= 0) return 0;
  const n = p.length >> 1;
  let acc = 0;
  for (let k = 0; k + 1 < n; k++) {
    const i = atStart ? k : n - 1 - k;
    const j = atStart ? k + 1 : n - 2 - k;
    const ax = p[2 * i] - cx;
    const az = p[2 * i + 1] - cz;
    const dx = p[2 * j] - cx - ax;
    const dz = p[2 * j + 1] - cz - az;
    const l = Math.hypot(dx, dz);
    if (Math.hypot(ax + dx, az + dz) >= d) {
      // |a + u (b - a)| = d, the larger root.
      const A = dx * dx + dz * dz;
      const B = 2 * (ax * dx + az * dz);
      const C = ax * ax + az * az - d * d;
      const disc = B * B - 4 * A * C;
      const u = A > 0 && disc >= 0 ? (-B + Math.sqrt(disc)) / (2 * A) : 1;
      return acc + Math.max(0, Math.min(1, u)) * l;
    }
    acc += l;
  }
  return len;
}

/**
 * Junction pads of the streets (worlds-plan Appendix Y): at every vertex
 * where two or more streets end, but two streets that run on straight at
 * the same width, a paved polygon: each street's cross-section at its
 * setback, and between consecutive streets a kerb return, a sharp corner,
 * the outside of a bend or a straight side. Each street is taken as straight
 * from the vertex: first toward its point OW_LIMITS.endReach along, then
 * toward its point at the setback that gives, fitting the corners again
 * until the setbacks settle (four times at most). A setback is a distance
 * from the vertex. Sets each street's padStart / padEnd, its end record: set,
 * the setback; cut, the arc length from the street's end to its point at the
 * setback, where its ribbon starts; ax, az / bx, bz, the cross-section there
 * on the end's previous / next side; walkNext / walkPrev, the arc lengths
 * where its sidewalks end on the end's next and previous side. Returns
 * { pads, stats }.
 */
function owJunctions(streets) {
  const byV = owEndsByVertex(streets);
  const pads = [];
  const stats = { pads: 0, joins: 0, arc: 0, sharp: 0, reflex: 0, chord: 0, fork: 0 };
  const keys = [...byV.keys()].sort((p, q) => p - q);
  for (const v of keys) {
    const pad = owPadAt(v, byV.get(v), stats);
    if (!pad) continue;
    pad.i = pads.length;
    pads.push(pad);
  }
  return { pads, stats };
}

/** Each vertex's street ends: Map vertex -> [{ s, atStart }], in street order. */
function owEndsByVertex(streets) {
  const byV = new Map();
  for (const s of streets) {
    if (s.from == null || s.to == null) continue;
    for (const atStart of [true, false]) {
      const v = atStart ? s.from : s.to;
      let list = byV.get(v);
      if (!list) byV.set(v, (list = []));
      list.push({ s, atStart });
    }
  }
  return byV;
}

/** Direction of end e from (cx, cz) toward its street's point `reach` along. */
function owAim(e, cx, cz, reach) {
  const s = e.s;
  const f = owFrameAt(s.pts, e.atStart ? reach : s.length - reach, !e.atStart);
  let tx = f.x - cx;
  let tz = f.z - cz;
  const l = Math.hypot(tx, tz);
  if (l > 1e-6) {
    tx /= l;
    tz /= l;
  } else {
    tx = e.atStart ? f.tx : -f.tx;
    tz = e.atStart ? f.tz : -f.tz;
  }
  e.tx = tx;
  e.tz = tz;
  e.phi = Math.atan2(tz, tx);
}

/** Corners between consecutive ends counter-clockwise, and each end's setback. */
function owFit(ends, cx, cz) {
  ends.sort((p, q) => p.phi - q.phi || p.s.i - q.s.i || (p.atStart ? 0 : 1) - (q.atStart ? 0 : 1));
  const n = ends.length;
  const corners = [];
  for (let k = 0; k < n; k++) {
    const a = ends[k];
    const b = ends[(k + 1) % n];
    corners.push(owCorner(cx, cz, a, b, b.phi - a.phi + (k === n - 1 ? 2 * Math.PI : 0)));
  }
  for (let k = 0; k < n; k++) {
    const e = ends[k];
    e.set = Math.min(e.smax, Math.max(OW_LIMITS.padMin, corners[k].needA, corners[(k + n - 1) % n].needB));
  }
  return corners;
}

/**
 * The pad at vertex v of its street ends (owJunctions), or null (fewer than
 * two ends, or a join). Sets the ends' streets' padStart / padEnd; counts in
 * stats. The pad's i is left to the caller.
 */
function owPadAt(v, ends, stats) {
  const L = OW_LIMITS;
  if (!ends || ends.length < 2) return null;
  let cx = 0;
  let cz = 0;
  for (const e of ends) {
    const p = e.s.pts;
    const m = p.length >> 1;
    cx += e.atStart ? p[0] : p[2 * m - 2];
    cz += e.atStart ? p[1] : p[2 * m - 1];
  }
  cx /= ends.length;
  cz /= ends.length;
  for (const e of ends) {
    e.hw = e.s.hw;
    e.smax = Math.min(L.padMax, e.s.length / 2);
    owAim(e, cx, cz, Math.min(L.endReach, e.s.length / 2));
  }
  if (ends.length === 2 && ends[0].tx * ends[1].tx + ends[0].tz * ends[1].tz <= Math.cos(L.straight) && Math.abs(ends[0].hw - ends[1].hw) <= L.straightHw) {
    stats.joins += 1;
    return null;
  }
  let corners = owFit(ends, cx, cz);
  for (let pass = 0; pass < 4; pass++) {
    const before = ends.map((e) => e.set);
    for (const e of ends) owAim(e, cx, cz, owArcAt(e.s.pts, e.s.length, e.atStart, cx, cz, e.set));
    corners = owFit(ends, cx, cz);
    if (ends.every((e, k) => Math.abs(e.set - before[k]) < 0.05)) break;
  }
  const n = ends.length;
  for (let k = 0; k < n; k++) {
    const e = ends[k];
    const cn = corners[k];
    const cp = corners[(k + n - 1) % n];
    stats[cn.kind] += 1;
    // The cross-section at the setback, square to the end's direction, on
    // the lines the corners were fitted to (the street's ribbon is cut
    // where the street is as far from the vertex, and starts on it).
    e.mx = -e.tz;
    e.mz = e.tx;
    e.cut = owArcAt(e.s.pts, e.s.length, e.atStart, cx, cz, e.set);
    const qx = cx + e.tx * e.set;
    const qz = cz + e.tz * e.set;
    e.ax = qx - e.mx * e.hw;
    e.az = qz - e.mz * e.hw;
    e.bx = qx + e.mx * e.hw;
    e.bz = qz + e.mz * e.hw;
    // Sidewalks end at the kerb return's tangent point, else at the pad.
    e.walkNext = cn.kind === 'arc' ? owArcAt(e.s.pts, e.s.length, e.atStart, cx, cz, Math.min(e.set, cn.needA)) : e.cut;
    e.walkPrev = cp.kind === 'arc' ? owArcAt(e.s.pts, e.s.length, e.atStart, cx, cz, Math.min(e.set, cp.needB)) : e.cut;
    if (e.atStart) e.s.padStart = e;
    else e.s.padEnd = e;
  }
  // Outline: each end's cross-section, then the corner to the next end
  // (points within 1 cm of the last one dropped).
  const loop = [];
  const put = (x, z) => {
    const m = loop.length;
    if (m && Math.hypot(x - loop[m - 2], z - loop[m - 1]) < 0.01) return;
    loop.push(x, z);
  };
  // A fork's two streets share one side: from the first's far edge to the
  // second's.
  for (let k = 0; k < n; k++) {
    const e = ends[k];
    if (corners[(k + n - 1) % n].kind !== 'fork') put(e.ax, e.az);
    if (corners[k].kind !== 'fork') put(e.bx, e.bz);
    for (const q of corners[k].pts) put(q[0], q[1]);
  }
  while (loop.length > 6 && Math.hypot(loop[0] - loop[loop.length - 2], loop[1] - loop[loop.length - 1]) < 0.01) loop.length -= 2;
  stats.pads += 1;
  return { i: -1, v, x: cx, z: cz, ends, corners, loop, box: owBox(loop) };
}

/** Grid key of cell (a, b) for every cell box b reaches (padded by r). */
function owCellsOf(box, r, cell, fn) {
  const a0 = Math.floor((box.x0 - r) / cell);
  const a1 = Math.floor((box.x1 + r) / cell);
  const b0 = Math.floor((box.z0 - r) / cell);
  const b1 = Math.floor((box.z1 + r) / cell);
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) fn(owKey(a, b));
}

/**
 * Split a walk-like ribbon (left / right as [x, z, v] triples) by the tile
 * of each segment's midpoint: fn(tileId, left, right) per run, each run on
 * to the first point of the next, so neighbouring pieces meet.
 */
function owSplitByTile(left, right, tileOf, fn) {
  const n = Math.min(left.length, right.length) / 3;
  let a = 0;
  let cur = null;
  for (let j = 0; j + 1 < n; j++) {
    const id = tileOf((left[3 * j] + left[3 * j + 3] + right[3 * j] + right[3 * j + 3]) / 4, (left[3 * j + 1] + left[3 * j + 4] + right[3 * j + 1] + right[3 * j + 4]) / 4);
    if (cur !== null && id !== cur) {
      fn(cur, left.slice(3 * a, 3 * j + 3), right.slice(3 * a, 3 * j + 3));
      a = j;
    }
    cur = id;
  }
  if (cur !== null) fn(cur, left.slice(3 * a, 3 * n), right.slice(3 * a, 3 * n));
}

/**
 * Nearest point of closed ring `loop` to (x, z): { d (unsigned), qx, qz, ex,
 * ez } with (ex, ez) the unit direction of the edge it lies on.
 */
function owRingNearest(loop, x, z) {
  const n = loop.length >> 1;
  let best = Infinity;
  let qx = loop[0];
  let qz = loop[1];
  let ex = 1;
  let ez = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = loop[2 * j];
    const az = loop[2 * j + 1];
    const dx = loop[2 * i] - ax;
    const dz = loop[2 * i + 1] - az;
    const l2 = dx * dx + dz * dz;
    if (!(l2 > 0)) continue;
    let u = ((x - ax) * dx + (z - az) * dz) / l2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const px = ax + u * dx;
    const pz = az + u * dz;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      qx = px;
      qz = pz;
      const l = Math.sqrt(l2);
      ex = dx / l;
      ez = dz / l;
    }
  }
  return { d: Math.sqrt(best), qx, qz, ex, ez };
}

/**
 * Mark the buildings a street runs through as open (b.solid false, b.open
 * 'street'): a carriageway sampled every OW_LIMITS.wallStep along its centre
 * and OW_LIMITS.wallSide of its half-width either side reaches more than
 * OW_LIMITS.openDepth inside the footprint.
 */
function owOpenBuildings(streets, buildings) {
  const L = OW_LIMITS;
  const G = 16;
  const grid = new Map();
  for (const b of buildings) {
    if (!b.solid) continue;
    owCellsOf(b.box, 0, G, (key) => {
      let list = grid.get(key);
      if (!list) grid.set(key, (list = []));
      list.push(b);
    });
  }
  // Per segment: the buildings whose box meets the segment's (widened by the
  // side offset), then its samples against those only.
  let stamp = 0;
  const seen = new Int32Array(buildings.length);
  for (const st of streets) {
    const p = st.pts;
    const off = st.hw * L.wallSide;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const dx = p[j + 2] - p[j];
      const dz = p[j + 3] - p[j + 1];
      const len = Math.hypot(dx, dz);
      if (!(len > 0)) continue;
      const sb = {
        x0: Math.min(p[j], p[j + 2]) - off,
        z0: Math.min(p[j + 1], p[j + 3]) - off,
        x1: Math.max(p[j], p[j + 2]) + off,
        z1: Math.max(p[j + 1], p[j + 3]) + off,
      };
      stamp += 1;
      const cand = [];
      owCellsOf(sb, 0, G, (key) => {
        const list = grid.get(key);
        if (!list) return;
        for (const b of list) {
          if (!b.solid || seen[b.i] === stamp) continue;
          seen[b.i] = stamp;
          if (b.box.x1 < sb.x0 || b.box.x0 > sb.x1 || b.box.z1 < sb.z0 || b.box.z0 > sb.z1) continue;
          cand.push(b);
        }
      });
      if (!cand.length) continue;
      const tx = dx / len;
      const tz = dz / len;
      const n = Math.max(1, Math.ceil(len / L.wallStep));
      for (let k = 0; k <= n; k++) {
        const x = p[j] + (dx * k) / n;
        const z = p[j + 1] + (dz * k) / n;
        for (let side = -1; side <= 1; side++) {
          const qx = x - tz * off * side;
          const qz = z + tx * off * side;
          for (let c = 0; c < cand.length; c++) {
            const b = cand[c];
            if (!b.solid || qx < b.box.x0 || qx > b.box.x1 || qz < b.box.z0 || qz > b.box.z1) continue;
            if (!owInPoly(b.outer, qx, qz)) continue;
            if (owRingNearest(b.outer, qx, qz).d > L.openDepth) {
              b.solid = false;
              b.open = 'street';
            }
          }
        }
      }
    }
  }
}

/** Whether (x, z) lies in water zone z (its outer ring, not a hole). */
function owInZone(z, x, zz) {
  const b = z.box;
  if (x < b.x0 || x > b.x1 || zz < b.z0 || zz > b.z1) return false;
  if (!owInPoly(z.outer, x, zz)) return false;
  for (const h of z.holes) if (owInPoly(h, x, zz)) return false;
  return true;
}

/**
 * Bridges over water, their railings, decks and piers, and tunnel portals
 * (WP23). waters: the water zones.
 * Returns { spans, thin, decks, piers, portals }: spans per bridge street
 * ({ s, a, b, wa, wb }: the span from arc length a to b along the street,
 * over water from wa to wb); thin walls ({ i, kind 'rail', segs:
 * [ax, az, bx, bz, nx, nz, ...] with (nx, nz) the unit normal toward the
 * side a car belongs, and the walk { side, left, right }
 * mesh.js draws); decks ({ s, left, right } ribbons); piers ({ x, z, tx, tz,
 * along, across }); portals ({ x, z, tx, tz, hw }, (tx, tz) into the tunnel,
 * a frame only: tunnels are streets and the car drives through).
 */
function owWaterWorks(streets, waters) {
  const wet = owWetFn(waters);
  const bridges = streets.filter((s) => s.bridge);
  const spans = [];
  const thin = [];
  const decks = [];
  const piers = [];
  for (const s of streets) {
    if (!s.bridge || !s.rs || waters.length === 0) continue;
    const w = owBridgeWorks(s, wet, bridges);
    for (const sp of w.spans) spans.push(sp);
    for (const t of w.thin) {
      t.i = thin.length;
      thin.push(t);
    }
    for (const d of w.decks) decks.push(d);
    for (const p of w.piers) piers.push(p);
  }
  const ends = owDryEnds(streets);
  const portals = [];
  for (const st of streets) {
    for (const p of owPortalsOf(st, ends)) {
      p.i = portals.length;
      portals.push(p);
    }
  }
  return { spans, thin, decks, piers, portals };
}

/** Whether (x, z) lies in any of `waters`, as a function. */
function owWetFn(waters) {
  return (x, z) => {
    for (const w of waters) if (owInZone(w, x, z)) return true;
    return false;
  };
}

/** Vertices of streets that are no tunnel (a tunnel's portal stands there). */
function owDryEnds(streets) {
  const ends = new Map();
  for (const st of streets) {
    if (st.tunnel) continue;
    for (const v of [st.from, st.to]) if (v != null) ends.set(v, true);
  }
  return ends;
}

/**
 * Bridge street s's works over the water (owWaterWorks): { spans (with
 * pts and hw), thin (i left to the caller), decks, piers }. wet: owWetFn;
 * bridges: every bridge street, in street order (for the median test).
 */
function owBridgeWorks(s, wet, bridges) {
  const L = OW_LIMITS;
  const spans = [];
  const thin = [];
  const decks = [];
  const piers = [];
  // A ribbon along street s from arc length a to b, offset hw either side:
  // { left, right } as [x, z, v] (v: arc length along the street).
  const ribbon = (a, b, hw) => {
    const pts = mkResample(owSubLine(s.pts, a, b, s.length), L.step);
    const secs = mkSections(pts, hw, 0);
    const left = [];
    const right = [];
    for (const c of secs) {
      left.push(c.lx, c.lz, c.v + a);
      right.push(c.rx, c.rz, c.v + a);
    }
    return { left, right };
  };
  // Wet stretches, sampled every metre along the centre line.
  const runs = [];
  const n = Math.max(1, Math.ceil(s.length));
  let open = null;
  for (let k = 0; k <= n; k++) {
    const a = (s.length * k) / n;
    const f = owFrameAt(s.pts, a, false);
    if (wet(f.x, f.z)) {
      if (open && a - open.b <= L.spanMerge) open.b = a;
      else runs.push((open = { a, b: a }));
    }
  }
  const t0 = s.padStart ? s.padStart.cut : 0;
  const t1 = s.length - (s.padEnd ? s.padEnd.cut : 0);
  for (const r of runs) {
    const a = Math.max(t0, r.a - L.spanRun);
    const b = Math.min(t1, r.b + L.spanRun);
    if (!(b - a > 1)) continue;
    spans.push({ s: s.i, a, b, wa: r.a, wb: r.b, pts: owSubLine(s.pts, a, b, s.length), hw: s.hw });
    // Railings either side: the inner face railGap beyond the carriageway.
    const inner = ribbon(a, b, s.hw + L.railGap);
    const outer = ribbon(a, b, s.hw + L.railGap + L.railWidth);
    const mid = owFrameAt(s.pts, (a + b) / 2, false);
    for (const side of [1, -1]) {
      // No railing where it would stand on another bridge's carriageway (a
      // dual carriageway's two halves side by side): that side is a median.
      const off = s.hw + L.railGap + L.railWidth / 2;
      const px = mid.x - mid.tz * off * side;
      const pz = mid.z + mid.tx * off * side;
      let median = false;
      for (const o of bridges) {
        if (o === s) continue;
        const reach = o.hw + L.railGap + L.railWidth;
        for (let j = 0; j + 3 < o.pts.length && !median; j += 2) if (owSegDist(o.pts, j, px, pz).d < reach) median = true;
        if (median) break;
      }
      if (median) continue;
      const fi = side > 0 ? inner.right : inner.left;
      const fo = side > 0 ? outer.right : outer.left;
      const segs = [];
      for (let k = 0; k + 5 < fi.length; k += 3) {
        const ax = fi[k];
        const az = fi[k + 1];
        const bx = fi[k + 3];
        const bz = fi[k + 4];
        const l = Math.hypot(bx - ax, bz - az);
        if (!(l > 1e-6)) continue;
        // Toward the street: from the outer face to the inner one.
        let nx = -(bz - az) / l;
        let nz = (bx - ax) / l;
        if (nx * (fi[k] - fo[k]) + nz * (fi[k + 1] - fo[k + 1]) < 0) {
          nx = -nx;
          nz = -nz;
        }
        segs.push(ax, az, bx, bz, nx, nz);
      }
      // mesh.js: the walk's inner edge is its left for side +1.
      const walk = side > 0 ? { side: 1, left: fi, right: fo } : { side: -1, left: fo, right: fi };
      thin.push({ i: -1, kind: 'rail', s: s.i, segs, walk });
    }
    decks.push(Object.assign({ s: s.i }, ribbon(a, b, s.hw + L.railGap + L.railWidth + L.deckEdge)));
    // Piers over the water, centred on it.
    const len = r.b - r.a;
    const count = Math.max(1, Math.floor(len / L.pierStep));
    const step = len / count;
    for (let k = 0; k < count; k++) {
      const at = r.a + step * (k + 0.5);
      const f = owFrameAt(s.pts, at, false);
      piers.push({ s: s.i, x: f.x, z: f.z, tx: f.tx, tz: f.tz, along: L.pierLength, across: 2 * s.hw * L.pierFill });
    }
  }
  return { spans, thin, decks, piers };
}

/**
 * Tunnel portals of street st: a frame across a tunnel's ribbon where it
 * meets a street that is no tunnel (at its pad's cut, or the vertex without
 * a pad); i left to the caller. ends: owDryEnds.
 */
function owPortalsOf(st, ends) {
  const L = OW_LIMITS;
  const out = [];
  if (!st.tunnel || !st.rs) return out;
  for (const atEnd of [false, true]) {
    const v = atEnd ? st.to : st.from;
    if (v == null || !ends.has(v)) continue;
    const at = atEnd ? st.cum[st.cum.length - 1] : st.cum[0];
    const f = owFrameAt(st.pts, at, atEnd);
    // Into the tunnel: against the street at its end, along it at its start.
    const tx = atEnd ? -f.tx : f.tx;
    const tz = atEnd ? -f.tz : f.tz;
    out.push({ i: -1, x: f.x, z: f.z, tx, tz, hw: st.hw + L.portalMargin, s: st.i });
  }
  return out;
}

/** Which sides (+1 right, -1 left) of street s have a building centroid within OW_LIMITS.walkNear. */
function owWalkSides(s, bgrid) {
  const R = OW_LIMITS.walkNear;
  const out = { right: false, left: false };
  const rs = mkResample(s.pts, OW_LIMITS.step);
  const n = rs.length >> 1;
  for (let k = 0; k < n && !(out.right && out.left); k += 4) {
    const x = rs[2 * k];
    const z = rs[2 * k + 1];
    const q = Math.min(n - 1, k + 1);
    const p = q === k ? k - 1 : k;
    const tx = rs[2 * q] - rs[2 * p];
    const tz = rs[2 * q + 1] - rs[2 * p + 1];
    const ca = Math.floor(x / R);
    const cb = Math.floor(z / R);
    for (let a = ca - 1; a <= ca + 1; a++) {
      for (let b = cb - 1; b <= cb + 1; b++) {
        const list = bgrid.get(owKey(a, b));
        if (!list) continue;
        for (let i = 0; i < list.length; i += 2) {
          const dx = list[i] - x;
          const dz = list[i + 1] - z;
          if (dx * dx + dz * dz > R * R) continue;
          // Right of the direction is (-tz, tx).
          if (dx * -tz + dz * tx >= 0) out.right = true;
          else out.left = true;
        }
      }
    }
  }
  return out;
}

/** A street record of network edge e (owIndex), index i; null if it has no line. */
function owStreetRec(e, i) {
  if (!e || !Array.isArray(e.geom) || e.geom.length < 4) return null;
  const pts = e.geom.map((v) => v / 10);
  return {
    i,
    id: e.id,
    cls: e.cls,
    name: typeof e.name === 'string' ? e.name : null,
    ref: typeof e.ref === 'string' ? e.ref : null,
    hw: owHalfWidth(e),
    lanesF: e.lanesF || 0,
    lanesB: e.lanesB || 0,
    oneway: e.oneway === true,
    vmaxF: typeof e.vmaxF === 'number' ? e.vmaxF : null,
    vmaxB: typeof e.vmaxB === 'number' ? e.vmaxB : null,
    routable: e.routable !== false,
    from: e.from == null ? null : e.from,
    to: e.to == null ? null : e.to,
    bridge: e.bridge === true,
    tunnel: e.tunnel === true,
    layer: typeof e.layer === 'number' ? e.layer : 0,
    rank: Object.prototype.hasOwnProperty.call(OW_RANK, e.cls) ? OW_RANK[e.cls] : 0,
    marked: !!OW_MARKED[e.cls],
    pts,
    length: owLength(pts),
    // Set by the pads and the ribbon: the pads at either end, the ribbon
    // between them, the sides with a sidewalk.
    padStart: null,
    padEnd: null,
    walkR: false,
    walkL: false,
    rs: null,
    cum: null,
  };
}

/** Street s's ribbon between its pads: rs (resampled centre line) and cum (arc length from the street's start). */
function owRibbon(s) {
  const t0 = s.padStart ? s.padStart.cut : 0;
  const t1 = s.length - (s.padEnd ? s.padEnd.cut : 0);
  if (t1 - t0 < 0.05) return;
  const rs = mkResample(owSubLine(s.pts, t0, t1, s.length), OW_LIMITS.step);
  const cum = [t0];
  for (let i = 2; i < rs.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(rs[i] - rs[i - 2], rs[i + 1] - rs[i - 1]));
  s.rs = rs;
  s.cum = cum;
}

/** A building record of area building b (owIndex), index i; null if it has no footprint. */
function owBuildingRec(b, i) {
  if (!b || !Array.isArray(b.outer) || b.outer.length < 6) return null;
  const outer = b.outer.map((v) => v / 10);
  let cx = 0;
  let cz = 0;
  const nv = outer.length >> 1;
  for (let k = 0; k < nv; k++) {
    cx += outer[2 * k];
    cz += outer[2 * k + 1];
  }
  cx /= nv;
  cz /= nv;
  return { i, src: b, outer, cx, cz, box: owBox(outer), solid: !OW_OPEN_KINDS[b.kind], open: OW_OPEN_KINDS[b.kind] ? 'kind' : null };
}

/** Building centroids by OW_LIMITS.walkNear cells (owWalkSides). */
function owBuildingNear(buildings) {
  const R = OW_LIMITS.walkNear;
  const bgrid = new Map();
  for (const b of buildings) {
    const key = owKey(Math.floor(b.cx / R), Math.floor(b.cz / R));
    let list = bgrid.get(key);
    if (!list) bgrid.set(key, (list = []));
    list.push(b.cx, b.cz);
  }
  return bgrid;
}

/**
 * Runs of polyline pts by the tile of each segment's midpoint: push({ tile,
 * a, b }) per run of points a..b.
 */
function owRunsOf(pts, push) {
  const T = OW_LIMITS.tile;
  const n = pts.length >> 1;
  let run = null;
  for (let j = 0; j + 1 < n; j++) {
    const id = owTileId(Math.floor((pts[2 * j] + pts[2 * j + 2]) / 2 / T), Math.floor((pts[2 * j + 1] + pts[2 * j + 3]) / 2 / T));
    if (run && run.tile === id) {
      run.b = j + 1;
      continue;
    }
    run = { tile: id, a: j, b: j + 1 };
    push(run);
  }
}

/**
 * Sidewalks (worlds-plan Appendix Y): beside streets of the walk classes on
 * each side where a building stands near, from corner to corner, round the
 * pads' kerb returns, along their straight sides and round the outside of
 * bends; sections on another carriageway or a pad are left out. gridGet /
 * pgridGet: the segment and pad cell lists by key; padOf(i): pad i.
 * Returns { street(s, out), pad(pad, out) }, each pushing its walks ({ i
 * (-1, the caller's), kind, side, street, left, right, centre, length }).
 */
function owWalkMaker(streets, gridGet, pgridGet, padOf) {
  const L = OW_LIMITS;
  const W = L.walk;
  const cell = L.cell;
  const blocked = (x, z, own1, own2) => {
    const key = owKey(Math.floor(x / cell), Math.floor(z / cell));
    const list = gridGet(key);
    if (list) {
      for (let n = 0; n < list.length; n += 2) {
        const si = list[n];
        if (si === own1 || si === own2) continue;
        const st = streets[si];
        if (owSegDist(st.pts, list[n + 1], x, z).d < st.hw + L.walkGap) return true;
      }
    }
    const pl = pgridGet(key);
    if (pl) for (const pi of pl) if (owInPoly(padOf(pi).loop, x, z)) return true;
    return false;
  };
  // left / right: [x, z, v, ...] of equal counts; the kerb is on the left
  // (side +1) or the right (side -1).
  const addWalk = (out, kind, side, left, right, own1, own2) => {
    const n = left.length / 3;
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const L3 = [];
        const R3 = [];
        const C = [];
        let len = 0;
        for (let q = 0; q < run.length; q++) {
          const k = run[q];
          L3.push(left[3 * k], left[3 * k + 1], left[3 * k + 2]);
          R3.push(right[3 * k], right[3 * k + 1], right[3 * k + 2]);
          C.push((left[3 * k] + right[3 * k]) / 2, (left[3 * k + 1] + right[3 * k + 1]) / 2);
          if (q > 0) len += Math.hypot(C[2 * q] - C[2 * q - 2], C[2 * q + 1] - C[2 * q - 1]);
        }
        if (len >= L.walkMinLen) out.push({ i: -1, kind, side, street: own1, left: L3, right: R3, centre: C, length: len });
      }
      run = [];
    };
    for (let k = 0; k < n; k++) {
      const mx = (left[3 * k] + right[3 * k]) / 2;
      const mz = (left[3 * k + 1] + right[3 * k + 1]) / 2;
      const ox = side > 0 ? right[3 * k] : left[3 * k];
      const oz = side > 0 ? right[3 * k + 1] : left[3 * k + 1];
      if (blocked(mx, mz, own1, own2) || blocked(ox, oz, own1, own2)) flush();
      else run.push(k);
    }
    flush();
  };
  const street = (s, out) => {
    for (const side of [1, -1]) {
      if (!(side > 0 ? s.walkR : s.walkL)) continue;
      // A pad's end: its next side is the street's right at the street's
      // start, its left at the street's end.
      const ps = s.padStart;
      const pe = s.padEnd;
      const a = ps ? (side > 0 ? ps.walkNext : ps.walkPrev) : 0;
      const b = s.length - (pe ? (side > 0 ? pe.walkPrev : pe.walkNext) : 0);
      if (b - a < L.walkMinLen) continue;
      const secs = mkSections(mkResample(owSubLine(s.pts, a, b, s.length), L.step), W / 2, side * (s.hw + W / 2));
      const left = [];
      const right = [];
      for (const c of secs) {
        left.push(c.lx, c.lz, c.v + a);
        right.push(c.rx, c.rz, c.v + a);
      }
      addWalk(out, 'street', side, left, right, s.i, -1);
    }
  };
  const pad = (p, out) => {
    const n = p.ends.length;
    for (let k = 0; k < n; k++) {
      const a = p.ends[k];
      const b = p.ends[(k + 1) % n];
      const c = p.corners[k];
      // End a's next side and end b's previous side face this corner.
      if (!(a.atStart ? a.s.walkR : a.s.walkL) || !(b.atStart ? b.s.walkL : b.s.walkR)) continue;
      let kerb = null;
      let outer = null;
      if (c.kind === 'arc') {
        const { ox, oz, R, a0, sw, n: m } = c.arc;
        const r2 = Math.max(0.1, R - W);
        kerb = c.pts;
        outer = [];
        for (let q = 0; q <= m; q++) {
          const t = a0 + (sw * q) / m;
          outer.push([ox + r2 * Math.cos(t), oz + r2 * Math.sin(t)]);
        }
      } else if (c.kind === 'chord' && c.straight) {
        kerb = [[a.bx, a.bz], [b.ax, b.az]];
        outer = [[a.bx + a.mx * W, a.bz + a.mz * W], [b.ax - b.mx * W, b.az - b.mz * W]];
      } else if (c.kind === 'reflex' && c.outer) {
        kerb = [[a.bx, a.bz], c.pts[0], [b.ax, b.az]];
        outer = [[a.bx + a.mx * W, a.bz + a.mz * W], c.outer, [b.ax - b.mx * W, b.az - b.mz * W]];
      }
      if (!kerb) continue;
      const left = [];
      const right = [];
      let v = 0;
      for (let q = 0; q < kerb.length; q++) {
        if (q > 0) v += Math.hypot(kerb[q][0] - kerb[q - 1][0], kerb[q][1] - kerb[q - 1][1]);
        left.push(kerb[q][0], kerb[q][1], v);
        right.push(outer[q][0], outer[q][1], v);
      }
      addWalk(out, c.kind, 1, left, right, a.s.i, b.s.i);
    }
  };
  return { street, pad };
}

/**
 * Index a decoded world pack (see header). Returns
 * { version, streets, buildings, zones, grid, tiles, box, data, town, stats }.
 */
export function owIndex(world, opts) {
  if (opts && opts.regional) return owRegionalIndex(world, opts);
  const L = OW_LIMITS;
  const net = (world && world.network) || {};
  const areas = (world && world.areas) || {};
  const streets = [];
  for (const e of net.edges || []) {
    const s = owStreetRec(e, streets.length);
    if (s) streets.push(s);
  }

  // Junction pads, then each street's ribbon between them: its resampled
  // centre line and arc length (from the street's start, so lane dashes run
  // on through a trim).
  const junctions = owJunctions(streets);
  const pads = junctions.pads;
  for (const s of streets) owRibbon(s);

  // Grid of segments (of the original geometry) by the cells their
  // carriageway and verge band reach.
  const grid = new Map();
  const cell = L.cell;
  let segments = 0;
  for (const s of streets) {
    const r = s.hw + L.band;
    const p = s.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      segments += 1;
      const cx0 = Math.floor((Math.min(p[j], p[j + 2]) - r) / cell);
      const cx1 = Math.floor((Math.max(p[j], p[j + 2]) + r) / cell);
      const cz0 = Math.floor((Math.min(p[j + 1], p[j + 3]) - r) / cell);
      const cz1 = Math.floor((Math.max(p[j + 1], p[j + 3]) + r) / cell);
      for (let a = cx0; a <= cx1; a++) {
        for (let b = cz0; b <= cz1; b++) {
          // Only cells the capsule reaches (long diagonal segments).
          const qx = Math.max(a * cell, Math.min((a + 1) * cell, (p[j] + p[j + 2]) / 2));
          const qz = Math.max(b * cell, Math.min((b + 1) * cell, (p[j + 1] + p[j + 3]) / 2));
          if (owSegDist(p, j, qx, qz).d > r + cell * Math.SQRT2) continue;
          const key = owKey(a, b);
          let list = grid.get(key);
          if (!list) grid.set(key, (list = []));
          list.push(s.i, j);
        }
      }
    }
  }
  // Pads by the cells their box reaches.
  const pgrid = new Map();
  for (const pad of pads) {
    owCellsOf(pad.box, 0, cell, (key) => {
      let list = pgrid.get(key);
      if (!list) pgrid.set(key, (list = []));
      list.push(pad.i);
    });
  }

  const buildings = [];
  for (const b of areas.buildings || []) {
    const r = owBuildingRec(b, buildings.length);
    if (r) buildings.push(r);
  }
  owOpenBuildings(streets, buildings);

  // Sidewalks (worlds-plan Appendix Y): beside streets of the walk classes on
  // each side where a building stands near, from corner to corner, round the
  // pads' kerb returns, along their straight sides and round the outside of
  // bends; sections on another carriageway or a pad are left out.
  const W = L.walk;
  const bgrid = owBuildingNear(buildings);
  for (const s of streets) {
    if (!OW_WALK_CLS[s.cls]) continue;
    const sides = owWalkSides(s, bgrid);
    s.walkR = sides.right;
    s.walkL = sides.left;
  }
  const maker = owWalkMaker(streets, (key) => grid.get(key), (key) => pgrid.get(key), (pi) => pads[pi]);
  const walks = [];
  for (const s of streets) maker.street(s, walks);
  for (const pad of pads) maker.pad(pad, walks);
  const walkStats = { street: 0, arc: 0, chord: 0, reflex: 0 };
  let walkLength = 0;
  for (let i = 0; i < walks.length; i++) {
    walks[i].i = i;
    walkStats[walks[i].kind] += 1;
    walkLength += walks[i].length;
  }
  // Walks by the cells their centre line's capsule reaches.
  const wgrid = new Map();
  for (const w of walks) {
    const C = w.centre;
    for (let j = 0; j + 3 < C.length; j += 2) {
      const box = { x0: Math.min(C[j], C[j + 2]), x1: Math.max(C[j], C[j + 2]), z0: Math.min(C[j + 1], C[j + 3]), z1: Math.max(C[j + 1], C[j + 3]) };
      owCellsOf(box, W / 2, cell, (key) => {
        let list = wgrid.get(key);
        if (!list) wgrid.set(key, (list = []));
        list.push(w.i, j);
      });
    }
  }

  // Tiles: street and walk runs by segment midpoint, pads by their vertex,
  // buildings by centroid, zones by box.
  const tiles = new Map();
  const T = L.tile;
  const tileOf = (x, z) => owTileId(Math.floor(x / T), Math.floor(z / T));
  const tileRec = (id) => {
    let t = tiles.get(id);
    if (!t) tiles.set(id, (t = { runs: [], buildings: [], zones: [], pads: [], walks: [], quays: [], rails: [], decks: [], piers: [], portals: [] }));
    return t;
  };
  for (const s of streets) {
    if (!s.rs) continue;
    owRunsOf(s.rs, (run) => {
      run.s = s.i;
      tileRec(run.tile).runs.push(run);
    });
  }
  for (const w of walks) {
    owRunsOf(w.centre, (run) => {
      run.w = w.i;
      tileRec(run.tile).walks.push(run);
    });
  }
  for (const pad of pads) tileRec(tileOf(pad.x, pad.z)).pads.push(pad.i);
  for (const b of buildings) tileRec(tileOf(b.cx, b.cz)).buildings.push(b.i);
  let box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const s of streets) {
    const b = owBox(s.pts);
    box = { x0: Math.min(box.x0, b.x0), z0: Math.min(box.z0, b.z0), x1: Math.max(box.x1, b.x1), z1: Math.max(box.z1, b.z1) };
  }
  const tileRange = { ix0: Math.floor(box.x0 / T), ix1: Math.floor(box.x1 / T), iz0: Math.floor(box.z0 / T), iz1: Math.floor(box.z1 / T) };
  const zones = [];
  for (const z of areas.zones || []) {
    if (!z || !Array.isArray(z.outer) || z.outer.length < 6) continue;
    const outer = z.outer.map((v) => v / 10);
    const holes = (z.holes || []).map((h) => h.map((v) => v / 10));
    const zb = owBox(outer);
    const rec = { i: zones.length, id: z.id, kind: z.kind, outer, holes, box: zb, area: owRingArea(outer) };
    zones.push(rec);
    // Only tiles the streets reach: the map streams no others.
    const a0 = Math.max(tileRange.ix0, Math.floor(zb.x0 / T));
    const a1 = Math.min(tileRange.ix1, Math.floor(zb.x1 / T));
    const b0 = Math.max(tileRange.iz0, Math.floor(zb.z0 / T));
    const b1 = Math.min(tileRange.iz1, Math.floor(zb.z1 / T));
    for (let a = a0; a <= a1; a++) {
      for (let b = b0; b <= b1; b++) tileRec(owTileId(a, b)).zones.push(rec.i);
    }
  }

  // Water (WP23): quay walls along every water zone's rings, in pieces of at
  // most quayStep by their midpoint's tile (only tiles the streets reach);
  // the shores as walls by the cells they reach.
  const waters = zones.filter((z) => z.kind === 'water');
  const wwall = new Map();
  let quayLength = 0;
  const inRange = (id) => {
    const t = owTileOf(id);
    return t.ix >= tileRange.ix0 && t.ix <= tileRange.ix1 && t.iz >= tileRange.iz0 && t.iz <= tileRange.iz1;
  };
  for (const w of waters) {
    [w.outer].concat(w.holes).forEach((ring, ri) => {
      const m = ring.length >> 1;
      for (let i = 0; i < m; i++) {
        const box = owQuaySeg(w, ring, i, (id, x0, z0, x1, z1, nx, nz, l) => {
          if (!inRange(id)) return;
          tileRec(id).quays.push(x0, z0, x1, z1, nx, nz);
          quayLength += l;
        });
        // The shore segment as a wall: (zone, ring, vertex) by the cells it reaches.
        if (!box) continue;
        owCellsOf(box, L.wallReach, L.wallCell, (key) => {
          let list = wwall.get(key);
          if (!list) wwall.set(key, (list = []));
          list.push(w.i, ri, i);
        });
      }
    });
  }
  // Bridges over water, railings, decks, piers and tunnel portals; thin
  // walls by the cells their segments reach.
  const works = owWaterWorks(streets, waters);
  const twall = new Map();
  for (const t of works.thin) {
    const g = t.segs;
    for (let k = 0; k + 5 < g.length; k += 6) {
      const box = { x0: Math.min(g[k], g[k + 2]), z0: Math.min(g[k + 1], g[k + 3]), x1: Math.max(g[k], g[k + 2]), z1: Math.max(g[k + 1], g[k + 3]) };
      owCellsOf(box, L.wallReach, L.wallCell, (key) => {
        let list = twall.get(key);
        if (!list) twall.set(key, (list = []));
        list.push(t.i, k);
      });
    }
    if (t.walk) {
      owSplitByTile(t.walk.left, t.walk.right, tileOf, (id, left, right) => tileRec(id).rails.push({ side: t.walk.side, left, right }));
    }
  }
  for (const d of works.decks) owSplitByTile(d.left, d.right, tileOf, (id, left, right) => tileRec(id).decks.push({ left, right }));
  for (const p of works.piers) tileRec(tileOf(p.x, p.z)).piers.push(p);
  for (const p of works.portals) tileRec(tileOf(p.x, p.z)).portals.push(p);
  // Spans by the cells their carriageway (and bridgeMargin) reaches: water is
  // no wall there.
  const sgrid = new Map();
  let spanLength = 0;
  let wetLength = 0;
  for (let k = 0; k < works.spans.length; k++) {
    const sp = works.spans[k];
    spanLength += sp.b - sp.a;
    wetLength += sp.wb - sp.wa;
    const p = sp.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const box = { x0: Math.min(p[j], p[j + 2]), z0: Math.min(p[j + 1], p[j + 3]), x1: Math.max(p[j], p[j + 2]), z1: Math.max(p[j + 1], p[j + 3]) };
      owCellsOf(box, sp.hw + L.bridgeMargin, L.wallCell, (key) => {
        let list = sgrid.get(key);
        if (!list) sgrid.set(key, (list = []));
        if (list[list.length - 1] !== k) list.push(k);
      });
    }
  }

  const data = owDataBox(world, streets);
  const town = { x0: data.x0 + L.inset, z0: data.z0 + L.inset, x1: data.x1 - L.inset, z1: data.z1 - L.inset };
  // Solid buildings by the cells their footprint and wall reach cover.
  const bwall = new Map();
  for (const b of buildings) {
    if (!b.solid) continue;
    owCellsOf(b.box, L.wallReach, L.wallCell, (key) => {
      let list = bwall.get(key);
      if (!list) bwall.set(key, (list = []));
      list.push(b.i);
    });
  }
  let openKind = 0;
  let openStreet = 0;
  for (const b of buildings) {
    if (b.open === 'kind') openKind += 1;
    else if (b.open === 'street') openStreet += 1;
  }
  let length = 0;
  for (const s of streets) length += s.length;
  const js = junctions.stats;
  return {
    version: OPEN_VERSION,
    streets,
    buildings,
    zones,
    pads,
    walks,
    grid,
    pgrid,
    wgrid,
    bwall,
    wwall,
    twall,
    sgrid,
    works,
    tiles,
    box,
    data,
    town,
    tileRange,
    stats: {
      streets: streets.length,
      segments,
      streetKm: Math.round(length) / 1000,
      buildings: buildings.length,
      zones: zones.length,
      water: zones.filter((z) => z.kind === 'water').length,
      tiles: tiles.size,
      cells: grid.size,
      pads: js.pads,
      joins: js.joins,
      corners: { arc: js.arc, sharp: js.sharp, reflex: js.reflex, chord: js.chord, fork: js.fork },
      walks: walks.length,
      walkKinds: walkStats,
      walkKm: Math.round(walkLength) / 1000,
      solid: buildings.length - openKind - openStreet,
      open: { kind: openKind, street: openStreet },
      waterWorks: {
        spans: works.spans.length,
        spanM: Math.round(spanLength),
        wetM: Math.round(wetLength),
        rails: works.thin.filter((t) => t.kind === 'rail').length,
        decks: works.decks.length,
        piers: works.piers.length,
        portals: works.portals.length,
        quayKm: Math.round(quayLength) / 1000,
      },
    },
  };
}

/**
 * Regional index tuning (WP26, worlds-plan Appendix AE). block: the side of
 * a block (m), 8 cells of OW_LIMITS.cell and wallCell, the unit the cell
 * lists are built in; reach: a street's segment is listed in every block its
 * box reaches, widened by its half-width and this (m) (its ribbon, verge,
 * sidewalks, railings and decks lie inside); vreach: a junction is listed in
 * every block within this (m) of its vertex (its pad and the pad's sidewalks
 * lie inside; a pad that does not is counted in stats.lazy.padFar).
 */
export const OW_REGION = Object.freeze({
  block: 64,
  reach: 20,
  vreach: 60,
  // Walk ids: a street's walks from street index × walkIds, a pad's from
  // walkPads + pad index × walkIds; railings and spans from street index ×
  // spanIds.
  walkIds: 4096,
  walkPads: 2 ** 40,
  spanIds: 64,
  // evict(x, z, r): tiles go from r less this (m), so that a tile kept
  // finds every pad, sidewalk and street it lists.
  evictTile: 400,
});

const OW_REGION_KINDS = ['grid', 'pgrid', 'wgrid', 'bwall', 'wwall', 'twall', 'sgrid'];

function owNowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** Push vals onto the list of key in Map m. */
function owPut(m, key, a, b, c) {
  let list = m.get(key);
  if (!list) m.set(key, (list = []));
  if (c !== undefined) list.push(a, b, c);
  else if (b !== undefined) list.push(a, b);
  else list.push(a);
}

/** The cells (a, b) of block (A, B) that box b, padded by r, reaches (as owCellsOf). */
function owCellsIn(box, r, cell, A, B, fn) {
  const a0 = Math.max(A * 8, Math.floor((box.x0 - r) / cell));
  const a1 = Math.min(A * 8 + 7, Math.floor((box.x1 + r) / cell));
  const b0 = Math.max(B * 8, Math.floor((box.z0 - r) / cell));
  const b1 = Math.min(B * 8 + 7, Math.floor((box.z1 + r) / cell));
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) fn(owKey(a, b), a, b);
}

/** Blocks (A, B) a box padded by r reaches: fn(key). */
function owBlocksOf(box, r, fn) {
  const S = OW_REGION.block;
  const A0 = Math.floor((box.x0 - r) / S);
  const A1 = Math.floor((box.x1 + r) / S);
  const B0 = Math.floor((box.z0 - r) / S);
  const B1 = Math.floor((box.z1 + r) / S);
  for (let A = A0; A <= A1; A++) for (let B = B0; B <= B1; B++) fn(owKey(A, B));
}

/**
 * Regional index (WP26, worlds-plan Appendix AE): the same index as owIndex,
 * built on demand. At load only what is cheap and global: the streets, the
 * buildings, the zones, the street ends by vertex, the boxes, and coarse
 * lists of segments, junctions, buildings and shores by block. Everything
 * else is computed when first asked and kept: a junction's pad, a street's
 * ribbon, sidewalks and bridge works (its padStart, padEnd, rs, cum, walkR
 * and walkL are getters), a building's open test (solid, open), a block's
 * cell lists (grid, pgrid, wgrid, bwall, wwall, twall, sgrid, each a Map's
 * get over the lazy blocks) and a tile's record (tiles.get). Every answer
 * equals owIndex's: the same streets, buildings and zones by the same ids,
 * cell lists and tile records in the same order (a pad's, sidewalk's,
 * railing's and span's id differs, never its order). owPrepTile gives the
 * steps that compute a tile's part ahead of the car; a cell list built
 * outside them is counted in stats.lazy.miss.
 */
function owRegionalIndex(world) {
  const L = OW_LIMITS;
  const R = OW_REGION;
  const T = L.tile;
  const net = (world && world.network) || {};
  const areas = (world && world.areas) || {};
  const lz = {
    blocks: { grid: 0, pgrid: 0, wgrid: 0, bwall: 0, wwall: 0, twall: 0, sgrid: 0 },
    tiles: 0,
    pads: 0,
    ribbons: 0,
    walkStreets: 0,
    openTests: 0,
    miss: 0,
    missMs: 0,
    padFar: 0,
    evicted: 0,
  };
  let prepping = 0;
  const padStats = { pads: 0, joins: 0, arc: 0, sharp: 0, reflex: 0, chord: 0, fork: 0 };

  // Streets, with their pads, ribbon and sidewalk sides on demand.
  const LAZY = { padStart: 1, padEnd: 1, rs: 1, cum: 1, walkR: 1, walkL: 1 };
  // Streets holding a ribbon, sidewalks or bridge works (evict looks at these).
  const live = new Set();
  let bgrid = null;
  class OwStreet {
    constructor(rec) {
      this._f = 0;
      this._t = 0;
      this._r = 0;
      this._w = 0;
      this._ps = null;
      this._pe = null;
      this._rs = null;
      this._cum = null;
      this._wr = false;
      this._wl = false;
      for (const k in rec) if (!LAZY[k]) this[k] = rec[k];
    }
    get padStart() {
      if (!this._f) {
        this._f = 1;
        if (this.from != null) padAt(this.from);
      }
      return this._ps;
    }
    set padStart(e) {
      this._ps = e;
    }
    get padEnd() {
      if (!this._t) {
        this._t = 1;
        if (this.to != null) padAt(this.to);
      }
      return this._pe;
    }
    set padEnd(e) {
      this._pe = e;
    }
    get rs() {
      if (!this._r) {
        this._r = 1;
        live.add(this.i);
        lz.ribbons += 1;
        owRibbon(this);
      }
      return this._rs;
    }
    set rs(v) {
      this._rs = v;
    }
    get cum() {
      return this.rs ? this._cum : null;
    }
    set cum(v) {
      this._cum = v;
    }
    get walkR() {
      if (!this._w) this._sides();
      return this._wr;
    }
    set walkR(v) {
      this._wr = v;
    }
    get walkL() {
      if (!this._w) this._sides();
      return this._wl;
    }
    set walkL(v) {
      this._wl = v;
    }
    _sides() {
      this._w = 1;
      if (!OW_WALK_CLS[this.cls]) return;
      const sd = owWalkSides(this, bgrid);
      this._wr = sd.right;
      this._wl = sd.left;
    }
  }
  const streets = [];
  for (const e of net.edges || []) {
    const rec = owStreetRec(e, streets.length);
    if (rec) streets.push(new OwStreet(rec));
  }
  const bridges = streets.filter((s) => s.bridge);

  // Buildings, with their open test on demand.
  class OwBuilding {
    constructor(rec) {
      this._o = rec.solid ? 0 : 1;
      this._solid = rec.solid;
      this._open = rec.open;
      for (const k in rec) if (k !== 'solid' && k !== 'open') this[k] = rec[k];
    }
    get solid() {
      if (!this._o) openTest(this);
      return this._solid;
    }
    set solid(v) {
      this._solid = v;
    }
    get open() {
      if (!this._o) openTest(this);
      return this._open;
    }
    set open(v) {
      this._open = v;
    }
  }
  const buildings = [];
  for (const b of areas.buildings || []) {
    const rec = owBuildingRec(b, buildings.length);
    if (rec) buildings.push(new OwBuilding(rec));
  }
  bgrid = owBuildingNear(buildings);

  // Coarse lists by block: segments (street, j), junctions (rank), solid
  // building candidates (index) and shore segments (packed zone, ring, vertex).
  const segGrid = new Map();
  let segments = 0;
  let length = 0;
  for (const s of streets) {
    length += s.length;
    const p = s.pts;
    const E = s.hw + R.reach;
    for (let j = 0; j + 3 < p.length; j += 2) {
      segments += 1;
      const box = { x0: Math.min(p[j], p[j + 2]), z0: Math.min(p[j + 1], p[j + 3]), x1: Math.max(p[j], p[j + 2]), z1: Math.max(p[j + 1], p[j + 3]) };
      owBlocksOf(box, E, (key) => owPut(segGrid, key, s.i, j));
    }
  }
  const byV = owEndsByVertex(streets);
  const vKeys = [...byV.keys()].filter((v) => byV.get(v).length >= 2).sort((p, q) => p - q);
  const vRank = new Map();
  const vGrid = new Map();
  vKeys.forEach((v, r) => {
    vRank.set(v, r);
    const e = byV.get(v)[0];
    const p = e.s.pts;
    const m = p.length >> 1;
    const x = e.atStart ? p[0] : p[2 * m - 2];
    const z = e.atStart ? p[1] : p[2 * m - 1];
    owBlocksOf({ x0: x, z0: z, x1: x, z1: z }, R.vreach, (key) => owPut(vGrid, key, r));
  });
  const bGrid = new Map();
  const bTiles = new Map();
  for (const b of buildings) {
    if (b._o === 0) owBlocksOf(b.box, L.wallReach, (key) => owPut(bGrid, key, b.i));
    owPut(bTiles, owTileId(Math.floor(b.cx / T), Math.floor(b.cz / T)), b.i);
  }
  const zones = [];
  for (const z of areas.zones || []) {
    if (!z || !Array.isArray(z.outer) || z.outer.length < 6) continue;
    const outer = z.outer.map((v) => v / 10);
    const holes = (z.holes || []).map((h) => h.map((v) => v / 10));
    zones.push({ i: zones.length, id: z.id, kind: z.kind, outer, holes, box: owBox(outer), area: owRingArea(outer) });
  }
  const waters = zones.filter((z) => z.kind === 'water');
  const wet = owWetFn(waters);
  const QZ = 2 ** 32;
  const QR = 2 ** 20;
  const wGrid = new Map();
  for (const w of waters) {
    [w.outer].concat(w.holes).forEach((ring, ri) => {
      const m = ring.length >> 1;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        const box = { x0: Math.min(ring[2 * i], ring[2 * j]), z0: Math.min(ring[2 * i + 1], ring[2 * j + 1]), x1: Math.max(ring[2 * i], ring[2 * j]), z1: Math.max(ring[2 * i + 1], ring[2 * j + 1]) };
        owBlocksOf(box, L.wallReach, (key) => owPut(wGrid, key, w.i * QZ + ri * QR + i));
      }
    });
  }
  let box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  const sBox = [];
  for (const s of streets) {
    const b = owBox(s.pts);
    sBox.push(b);
    box = { x0: Math.min(box.x0, b.x0), z0: Math.min(box.z0, b.z0), x1: Math.max(box.x1, b.x1), z1: Math.max(box.z1, b.z1) };
  }
  const tileRange = { ix0: Math.floor(box.x0 / T), ix1: Math.floor(box.x1 / T), iz0: Math.floor(box.z0 / T), iz1: Math.floor(box.z1 / T) };
  const inRange = (ix, iz) => ix >= tileRange.ix0 && ix <= tileRange.ix1 && iz >= tileRange.iz0 && iz <= tileRange.iz1;
  const data = owDataBox(world, streets);
  const town = { x0: data.x0 + L.inset, z0: data.z0 + L.inset, x1: data.x1 - L.inset, z1: data.z1 - L.inset };
  const dryEnds = owDryEnds(streets);

  // On demand: pads, sidewalks, bridge works, open tests.
  const pads = [];
  const padMemo = new Map();
  function padAt(v) {
    if (padMemo.has(v)) return padMemo.get(v);
    padMemo.set(v, null);
    const pad = owPadAt(v, byV.get(v), padStats);
    if (pad) {
      pad.i = vRank.get(v);
      pads[pad.i] = pad;
      lz.pads += 1;
      const b = pad.box;
      const far = R.vreach - 4;
      if (b.x0 < pad.x - far || b.x1 > pad.x + far || b.z0 < pad.z - far || b.z1 > pad.z + far) lz.padFar += 1;
    }
    padMemo.set(v, pad);
    return pad;
  }
  const walks = {};
  const maker = owWalkMaker(streets, (key) => grid.get(key), (key) => pgrid.get(key), (pi) => pads[pi]);
  const sWalks = new Map();
  const streetWalks = (s) => {
    let out = sWalks.get(s.i);
    if (out) return out;
    out = [];
    live.add(s.i);
    maker.street(s, out);
    out.forEach((w, q) => {
      w.i = s.i * R.walkIds + q;
      walks[w.i] = w;
    });
    lz.walkStreets += 1;
    sWalks.set(s.i, out);
    return out;
  };
  const pWalks = new Map();
  const padWalks = (pad) => {
    let out = pWalks.get(pad.i);
    if (out) return out;
    out = [];
    maker.pad(pad, out);
    out.forEach((w, q) => {
      w.i = R.walkPads + pad.i * R.walkIds + q;
      walks[w.i] = w;
    });
    pWalks.set(pad.i, out);
    return out;
  };
  const spans = {};
  const thin = {};
  const worksMemo = new Map();
  const NONE = { spans: [], thin: [], decks: [], piers: [], portals: [] };
  const worksOf = (s) => {
    if (!s.bridge && !s.tunnel) return NONE;
    let w = worksMemo.get(s.i);
    if (w) return w;
    w = { spans: [], thin: [], decks: [], piers: [], portals: [] };
    live.add(s.i);
    if (s.bridge && s.rs && waters.length > 0) {
      const b = owBridgeWorks(s, wet, bridges);
      b.spans.forEach((sp, q) => {
        const k = s.i * R.spanIds + q;
        spans[k] = sp;
        w.spans.push(k);
      });
      b.thin.forEach((t, q) => {
        t.i = s.i * R.spanIds + q;
        thin[t.i] = t;
        w.thin.push(t);
      });
      w.decks = b.decks;
      w.piers = b.piers;
    }
    w.portals = owPortalsOf(s, dryEnds);
    w.portals.forEach((p, q) => (p.i = s.i * 2 + q));
    worksMemo.set(s.i, w);
    return w;
  };
  // The open test of one building (owOpenBuildings, against the segments near it).
  function openTest(b) {
    b._o = 1;
    lz.openTests += 1;
    if (!b._solid) return;
    const bb = b.box;
    const pairs = [];
    owBlocksOf(bb, 0, (key) => {
      const list = segGrid.get(key);
      if (list) for (let n = 0; n < list.length; n += 2) pairs.push(list[n] * 1048576 + list[n + 1]);
    });
    pairs.sort((p, q) => p - q);
    let last = -1;
    for (const pr of pairs) {
      if (pr === last) continue;
      last = pr;
      const st = streets[Math.floor(pr / 1048576)];
      const j = pr % 1048576;
      const p = st.pts;
      const off = st.hw * L.wallSide;
      const dx = p[j + 2] - p[j];
      const dz = p[j + 3] - p[j + 1];
      const len = Math.hypot(dx, dz);
      if (!(len > 0)) continue;
      const sx0 = Math.min(p[j], p[j + 2]) - off;
      const sz0 = Math.min(p[j + 1], p[j + 3]) - off;
      const sx1 = Math.max(p[j], p[j + 2]) + off;
      const sz1 = Math.max(p[j + 1], p[j + 3]) + off;
      if (bb.x1 < sx0 || bb.x0 > sx1 || bb.z1 < sz0 || bb.z0 > sz1) continue;
      const tx = dx / len;
      const tz = dz / len;
      const n = Math.max(1, Math.ceil(len / L.wallStep));
      for (let k = 0; k <= n; k++) {
        const x = p[j] + (dx * k) / n;
        const z = p[j + 1] + (dz * k) / n;
        for (let side = -1; side <= 1; side++) {
          const qx = x - tz * off * side;
          const qz = z + tx * off * side;
          if (qx < bb.x0 || qx > bb.x1 || qz < bb.z0 || qz > bb.z1) continue;
          if (!owInPoly(b.outer, qx, qz)) continue;
          if (owRingNearest(b.outer, qx, qz).d > L.openDepth) {
            b._solid = false;
            b._open = 'street';
            return;
          }
        }
      }
    }
  }

  // Candidates near a block: streets (ascending), junction ranks (ascending).
  const blockStreets = (key) => {
    const list = segGrid.get(key);
    const out = [];
    if (list) for (let n = 0; n < list.length; n += 2) if (out[out.length - 1] !== list[n]) out.push(list[n]);
    return out;
  };

  // Cell lists by block, as owIndex builds them.
  const cell = L.cell;
  const wc = L.wallCell;
  const BUILD = {
    grid(A, B, m) {
      const list = segGrid.get(owKey(A, B));
      if (!list) return;
      for (let n = 0; n < list.length; n += 2) {
        const s = streets[list[n]];
        const j = list[n + 1];
        const p = s.pts;
        const r = s.hw + L.band;
        const cx0 = Math.max(A * 8, Math.floor((Math.min(p[j], p[j + 2]) - r) / cell));
        const cx1 = Math.min(A * 8 + 7, Math.floor((Math.max(p[j], p[j + 2]) + r) / cell));
        const cz0 = Math.max(B * 8, Math.floor((Math.min(p[j + 1], p[j + 3]) - r) / cell));
        const cz1 = Math.min(B * 8 + 7, Math.floor((Math.max(p[j + 1], p[j + 3]) + r) / cell));
        for (let a = cx0; a <= cx1; a++) {
          for (let b = cz0; b <= cz1; b++) {
            const qx = Math.max(a * cell, Math.min((a + 1) * cell, (p[j] + p[j + 2]) / 2));
            const qz = Math.max(b * cell, Math.min((b + 1) * cell, (p[j + 1] + p[j + 3]) / 2));
            if (owSegDist(p, j, qx, qz).d > r + cell * Math.SQRT2) continue;
            owPut(m, owKey(a, b), s.i, j);
          }
        }
      }
    },
    pgrid(A, B, m) {
      const list = vGrid.get(owKey(A, B));
      if (!list) return;
      for (const r of list) {
        const pad = padAt(vKeys[r]);
        if (pad) owCellsIn(pad.box, 0, cell, A, B, (key) => owPut(m, key, pad.i));
      }
    },
    wgrid(A, B, m) {
      const key0 = owKey(A, B);
      const cand = [];
      for (const si of blockStreets(key0)) for (const w of streetWalks(streets[si])) cand.push(w);
      const vl = vGrid.get(key0);
      if (vl) {
        for (const r of vl) {
          const pad = padAt(vKeys[r]);
          if (pad) for (const w of padWalks(pad)) cand.push(w);
        }
      }
      const W = L.walk;
      for (const w of cand) {
        const C = w.centre;
        for (let j = 0; j + 3 < C.length; j += 2) {
          const bx = { x0: Math.min(C[j], C[j + 2]), x1: Math.max(C[j], C[j + 2]), z0: Math.min(C[j + 1], C[j + 3]), z1: Math.max(C[j + 1], C[j + 3]) };
          owCellsIn(bx, W / 2, cell, A, B, (key) => owPut(m, key, w.i, j));
        }
      }
    },
    bwall(A, B, m) {
      const list = bGrid.get(owKey(A, B));
      if (!list) return;
      for (const bi of list) {
        const b = buildings[bi];
        if (!b.solid) continue;
        owCellsIn(b.box, L.wallReach, wc, A, B, (key) => owPut(m, key, b.i));
      }
    },
    wwall(A, B, m) {
      const list = wGrid.get(owKey(A, B));
      if (!list) return;
      for (const q of list) {
        const zi = Math.floor(q / QZ);
        const ri = Math.floor((q % QZ) / QR);
        const i = q % QR;
        const w = zones[zi];
        const ring = ri === 0 ? w.outer : w.holes[ri - 1];
        const n = ring.length >> 1;
        const j = (i + 1) % n;
        const ax = ring[2 * i];
        const az = ring[2 * i + 1];
        const bx = ring[2 * j];
        const bz = ring[2 * j + 1];
        if (!(Math.hypot(bx - ax, bz - az) > 1e-6)) continue;
        const bxx = { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) };
        owCellsIn(bxx, L.wallReach, wc, A, B, (key) => owPut(m, key, zi, ri, i));
      }
    },
    twall(A, B, m) {
      for (const si of blockStreets(owKey(A, B))) {
        const s = streets[si];
        if (!s.bridge) continue;
        for (const t of worksOf(s).thin) {
          const g = t.segs;
          for (let k = 0; k + 5 < g.length; k += 6) {
            const bx = { x0: Math.min(g[k], g[k + 2]), z0: Math.min(g[k + 1], g[k + 3]), x1: Math.max(g[k], g[k + 2]), z1: Math.max(g[k + 1], g[k + 3]) };
            owCellsIn(bx, L.wallReach, wc, A, B, (key) => owPut(m, key, t.i, k));
          }
        }
      }
    },
    sgrid(A, B, m) {
      for (const si of blockStreets(owKey(A, B))) {
        const s = streets[si];
        if (!s.bridge) continue;
        for (const k of worksOf(s).spans) {
          const sp = spans[k];
          const p = sp.pts;
          for (let j = 0; j + 3 < p.length; j += 2) {
            const bx = { x0: Math.min(p[j], p[j + 2]), z0: Math.min(p[j + 1], p[j + 3]), x1: Math.max(p[j], p[j + 2]), z1: Math.max(p[j + 1], p[j + 3]) };
            owCellsIn(bx, sp.hw + L.bridgeMargin, wc, A, B, (key) => {
              const list = m.get(key);
              if (!list || list[list.length - 1] !== k) owPut(m, key, k);
            });
          }
        }
      }
    },
  };
  class OwCells {
    constructor(kind) {
      this.kind = kind;
      this.m = new Map();
      // Blocks built: their cells' keys (to forget them, evict).
      this.done = new Map();
    }
    get(key) {
      const v = this.m.get(key);
      if (v !== undefined) return v;
      this.ensure((Math.floor(key / 65536) - 32768) >> 3, ((key % 65536) - 32768) >> 3);
      return this.m.get(key);
    }
    ensure(A, B) {
      const k = owKey(A, B);
      if (this.done.has(k)) return;
      const keys = [];
      this.done.set(k, keys);
      const t0 = owNowMs();
      const m = this.m;
      BUILD[this.kind](A, B, {
        get: (key) => m.get(key),
        set: (key, v) => {
          keys.push(key);
          m.set(key, v);
        },
      });
      lz.blocks[this.kind] += 1;
      if (!prepping) {
        lz.miss += 1;
        lz.missMs += owNowMs() - t0;
      }
    }
    /** Forget block (A, B)'s cell lists (evict). */
    drop(A, B) {
      const k = owKey(A, B);
      const keys = this.done.get(k);
      if (!keys) return;
      this.done.delete(k);
      for (const key of keys) this.m.delete(key);
    }
    get size() {
      return this.m.size;
    }
  }
  const grid = new OwCells('grid');
  const pgrid = new OwCells('pgrid');
  const wgrid = new OwCells('wgrid');
  const bwall = new OwCells('bwall');
  const wwall = new OwCells('wwall');
  const twall = new OwCells('twall');
  const sgrid = new OwCells('sgrid');
  const cells = { grid, pgrid, wgrid, bwall, wwall, twall, sgrid };

  // Tiles: the blocks a tile reaches, and its record as owIndex's.
  const tileBlocks = (ix, iz) => {
    const out = [];
    owBlocksOf({ x0: ix * T, z0: iz * T, x1: (ix + 1) * T, z1: (iz + 1) * T }, 0, (key) => out.push(key));
    return out;
  };
  const tileCands = (ix, iz) => {
    const ss = new Set();
    const vs = new Set();
    const qs = new Set();
    for (const key of tileBlocks(ix, iz)) {
      const sl = segGrid.get(key);
      if (sl) for (let n = 0; n < sl.length; n += 2) ss.add(sl[n]);
      const vl = vGrid.get(key);
      if (vl) for (const r of vl) vs.add(r);
      const wl = wGrid.get(key);
      if (wl) for (const q of wl) qs.add(q);
    }
    const asc = (p, q) => p - q;
    return { streets: [...ss].sort(asc), ranks: [...vs].sort(asc), shores: [...qs].sort(asc) };
  };
  const runMemo = new Map();
  const runsOf = (key, pts, tag, val) => {
    let r = runMemo.get(key);
    if (!r) {
      r = [];
      owRunsOf(pts, (run) => {
        run[tag] = val;
        r.push(run);
      });
      runMemo.set(key, r);
    }
    return r;
  };
  const tileMemo = new Map();
  const tileOf = (x, z) => owTileId(Math.floor(x / T), Math.floor(z / T));
  const tileRec = (id) => {
    let rec = tileMemo.get(id);
    if (rec) return rec;
    const t0 = owNowMs();
    const { ix, iz } = owTileOf(id);
    const c = tileCands(ix, iz);
    rec = { runs: [], buildings: bTiles.get(id) || [], zones: [], pads: [], walks: [], quays: [], rails: [], decks: [], piers: [], portals: [] };
    const cw = [];
    for (const si of c.streets) {
      const s = streets[si];
      if (s.rs) for (const run of runsOf('s' + si, s.rs, 's', si)) if (run.tile === id) rec.runs.push(run);
      for (const w of streetWalks(s)) cw.push(w);
    }
    const cpads = [];
    for (const r of c.ranks) {
      const pad = padAt(vKeys[r]);
      if (!pad) continue;
      cpads.push(pad);
      for (const w of padWalks(pad)) cw.push(w);
    }
    for (const w of cw) for (const run of runsOf('w' + w.i, w.centre, 'w', w.i)) if (run.tile === id) rec.walks.push(run);
    for (const pad of cpads) if (tileOf(pad.x, pad.z) === id) rec.pads.push(pad.i);
    if (inRange(ix, iz)) {
      for (const z of zones) {
        const zb = z.box;
        if (ix >= Math.floor(zb.x0 / T) && ix <= Math.floor(zb.x1 / T) && iz >= Math.floor(zb.z0 / T) && iz <= Math.floor(zb.z1 / T)) rec.zones.push(z.i);
      }
      for (const q of c.shores) {
        const w = zones[Math.floor(q / QZ)];
        const ri = Math.floor((q % QZ) / QR);
        owQuaySeg(w, ri === 0 ? w.outer : w.holes[ri - 1], q % QR, (tid, x0, z0, x1, z1, nx, nz) => {
          if (tid === id) rec.quays.push(x0, z0, x1, z1, nx, nz);
        });
      }
    }
    for (const si of c.streets) {
      const s = streets[si];
      if (!s.bridge && !s.tunnel) continue;
      const w = worksOf(s);
      for (const t of w.thin) if (t.walk) owSplitByTile(t.walk.left, t.walk.right, tileOf, (tid, left, right) => tid === id && rec.rails.push({ side: t.walk.side, left, right }));
      for (const d of w.decks) owSplitByTile(d.left, d.right, tileOf, (tid, left, right) => tid === id && rec.decks.push({ left, right }));
      for (const p of w.piers) if (tileOf(p.x, p.z) === id) rec.piers.push(p);
      for (const p of w.portals) if (tileOf(p.x, p.z) === id) rec.portals.push(p);
    }
    tileMemo.set(id, rec);
    lz.tiles += 1;
    if (!prepping) {
      lz.miss += 1;
      lz.missMs += owNowMs() - t0;
    }
    return rec;
  };

  // Steps computing tile (ix, iz)'s part of the index, each small.
  const prep = (ix, iz) => {
    const id = owTileId(ix, iz);
    if (tileMemo.has(id)) return [];
    const step = (label, fn) => {
      const run = () => {
        prepping += 1;
        try {
          fn();
        } finally {
          prepping -= 1;
        }
      };
      run.label = label;
      return run;
    };
    const steps = [];
    const c = tileCands(ix, iz);
    for (const si of c.streets) {
      const s = streets[si];
      steps.push(
        step('street ' + si, () => {
          s.rs;
          s.walkR;
          if (s.bridge || s.tunnel) worksOf(s);
        }),
      );
    }
    for (let k = 0; k < c.ranks.length; k += 8) {
      const part = c.ranks.slice(k, k + 8);
      steps.push(
        step('pads ' + part[0], () => {
          for (const r of part) {
            const pad = padAt(vKeys[r]);
            if (pad) padWalks(pad);
          }
        }),
      );
    }
    for (const si of c.streets) steps.push(step('walks ' + si, () => streetWalks(streets[si])));
    const blocks = tileBlocks(ix, iz);
    for (const key of blocks) {
      const list = bGrid.get(key);
      if (!list) continue;
      for (let k = 0; k < list.length; k += 16) {
        const part = list.slice(k, k + 16);
        steps.push(step('buildings ' + part[0], () => part.forEach((bi) => buildings[bi].solid)));
      }
    }
    for (const kind of OW_REGION_KINDS) {
      for (const key of blocks) {
        const A = Math.floor(key / 65536) - 32768;
        const B = (key % 65536) - 32768;
        steps.push(step(kind + ' ' + A + ',' + B, () => cells[kind].ensure(A, B)));
      }
    }
    steps.push(step('tile ' + id, () => tileRec(id)));
    return steps;
  };

  /**
   * Forget what was computed far from (x, z) (WP26: a drive would otherwise
   * keep every tile it passed). Tiles whose square lies farther than r -
   * evictTile go first, then blocks of cell lists farther than r, then the
   * ribbons, sidewalks and bridge works of streets, and the pads with their
   * sidewalks, that no block within r can list. Anything asked for again is
   * computed again, equal to before (ids are not counters). One pass looks
   * at everything computed; it runs for budgetMs a call and goes on at the
   * next call, against the latest (x, z, r). Returns how much it dropped.
   */
  const at = { x: 0, z: 0, r: 0 };
  let pass = null;
  const dist = (b) => Math.hypot(Math.max(0, b.x0 - at.x, at.x - b.x1), Math.max(0, b.z0 - at.z, at.z - b.z1));
  function* evictPass() {
    const S = R.block;
    for (const id of tileMemo.keys()) {
      const { ix, iz } = owTileOf(id);
      if (dist({ x0: ix * T, z0: iz * T, x1: (ix + 1) * T, z1: (iz + 1) * T }) > at.r - R.evictTile) {
        tileMemo.delete(id);
        yield 1;
      } else yield 0;
    }
    for (const kind of OW_REGION_KINDS) {
      const c = cells[kind];
      for (const k of c.done.keys()) {
        const A = Math.floor(k / 65536) - 32768;
        const B = (k % 65536) - 32768;
        if (dist({ x0: A * S, z0: B * S, x1: (A + 1) * S, z1: (B + 1) * S }) > at.r) {
          c.drop(A, B);
          yield 1;
        } else yield 0;
      }
    }
    // A street is listed only in blocks its box reaches, widened by its
    // half-width and reach; a pad only within vreach of its vertex. A block
    // kept may reach a block's diagonal beyond r.
    const M = S * Math.SQRT2;
    for (const i of live) {
      const s = streets[i];
      if (dist(sBox[i]) <= at.r + M + s.hw + R.reach) {
        yield 0;
        continue;
      }
      live.delete(i);
      s._r = 0;
      s._rs = null;
      s._cum = null;
      runMemo.delete('s' + i);
      const ws = sWalks.get(i);
      if (ws) {
        for (const w of ws) {
          delete walks[w.i];
          runMemo.delete('w' + w.i);
        }
        sWalks.delete(i);
      }
      const wk = worksMemo.get(i);
      if (wk) {
        for (const k of wk.spans) delete spans[k];
        for (const t of wk.thin) delete thin[t.i];
        worksMemo.delete(i);
      }
      yield 1;
    }
    for (const [v, pad] of padMemo) {
      const e = byV.get(v)[0];
      const p = e.s.pts;
      const m = p.length >> 1;
      const px = e.atStart ? p[0] : p[2 * m - 2];
      const pz = e.atStart ? p[1] : p[2 * m - 1];
      // Kept near, and while a street at it keeps its ribbon or sidewalks (cut at it).
      let keep = dist({ x0: px, z0: pz, x1: px, z1: pz }) <= at.r + M + R.vreach;
      for (const end of byV.get(v)) if (end.s._r || sWalks.has(end.s.i)) keep = true;
      if (keep) {
        yield 0;
        continue;
      }
      padMemo.delete(v);
      for (const end of byV.get(v)) {
        if (end.atStart) {
          end.s._f = 0;
          end.s._ps = null;
        } else {
          end.s._t = 0;
          end.s._pe = null;
        }
      }
      if (pad) {
        delete pads[pad.i];
        const pw = pWalks.get(pad.i);
        if (pw) {
          for (const w of pw) {
            delete walks[w.i];
            runMemo.delete('w' + w.i);
          }
          pWalks.delete(pad.i);
        }
      }
      yield 1;
    }
  }
  const evict = (x, z, r, budgetMs) => {
    const t0 = owNowMs();
    const budget = typeof budgetMs === 'number' ? budgetMs : Infinity;
    at.x = x;
    at.z = z;
    at.r = r;
    // A call with no budget finishes the pass under way, then makes one whole pass.
    let full = budget === Infinity ? 2 : 0;
    if (!pass) {
      pass = evictPass();
      if (full) full = 1;
    }
    let n = 0;
    let k = 0;
    for (;;) {
      const st = pass.next();
      if (st.done) {
        pass = null;
        if (full > 1) {
          full = 1;
          pass = evictPass();
          continue;
        }
        break;
      }
      n += st.value;
      if (++k % 32 === 0 && owNowMs() - t0 > budget) break;
    }
    lz.evicted += n;
    return n;
  };

  let openKind = 0;
  for (const b of buildings) if (b._open === 'kind') openKind += 1;
  return {
    version: OPEN_VERSION,
    regional: true,
    streets,
    buildings,
    zones,
    pads,
    walks,
    grid,
    pgrid,
    wgrid,
    bwall,
    wwall,
    twall,
    sgrid,
    works: { spans, thin },
    tiles: { get: tileRec, has: (id) => tileMemo.has(id), get size() { return tileMemo.size; } },
    box,
    data,
    town,
    tileRange,
    lazy: { prep, evict, stats: lz, pads: padStats },
    stats: {
      regional: true,
      streets: streets.length,
      segments,
      streetKm: Math.round(length) / 1000,
      buildings: buildings.length,
      zones: zones.length,
      water: waters.length,
      tiles: (tileRange.ix1 - tileRange.ix0 + 1) * (tileRange.iz1 - tileRange.iz0 + 1),
      junctions: vKeys.length,
      open: { kind: openKind, street: null },
      lazy: lz,
    },
  };
}

/**
 * The steps that compute tile (ix, iz)'s part of a regional index ahead of
 * the car (functions, each small; run them in order); none for an index
 * built whole or a tile already computed.
 */
export function owPrepTile(index, ix, iz) {
  return index && index.lazy ? index.lazy.prep(ix, iz) : [];
}

/**
 * Quay pieces of shore segment i of ring `ring` of water zone w: at most
 * quayStep long, fn(tileId, x0, z0, x1, z1, nx, nz, length) each by its
 * midpoint's tile, (nx, nz) the face's normal toward the water. Returns the
 * segment's box, or null for a segment of no length.
 */
function owQuaySeg(w, ring, i, fn) {
  const T = OW_LIMITS.tile;
  const m = ring.length >> 1;
  const j = (i + 1) % m;
  const ax = ring[2 * i];
  const az = ring[2 * i + 1];
  const bx = ring[2 * j];
  const bz = ring[2 * j + 1];
  const l = Math.hypot(bx - ax, bz - az);
  if (!(l > 1e-6)) return null;
  // The quay's face looks at the water.
  let nx = -(bz - az) / l;
  let nz = (bx - ax) / l;
  if (!owInZone(w, (ax + bx) / 2 + nx * 0.05, (az + bz) / 2 + nz * 0.05)) {
    nx = -nx;
    nz = -nz;
  }
  const k = Math.max(1, Math.ceil(l / OW_LIMITS.quayStep));
  for (let q = 0; q < k; q++) {
    const x0 = ax + ((bx - ax) * q) / k;
    const z0 = az + ((bz - az) * q) / k;
    const x1 = ax + ((bx - ax) * (q + 1)) / k;
    const z1 = az + ((bz - az) * (q + 1)) / k;
    fn(owTileId(Math.floor((x0 + x1) / 2 / T), Math.floor((z0 + z1) / 2 / T)), x0, z0, x1, z1, nx, nz, l / k);
  }
  return { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) };
}

/** Distance from (x, z) to segment j of flat polyline p: { d, u, qx, qz }. */
function owSegDist(p, j, x, z) {
  const ax = p[j];
  const az = p[j + 1];
  const dx = p[j + 2] - ax;
  const dz = p[j + 3] - az;
  const l2 = dx * dx + dz * dz;
  let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const qx = ax + u * dx;
  const qz = az + u * dz;
  return { d: Math.hypot(x - qx, z - qz), u, qx, qz };
}

/**
 * What (x, z) is: 0 a carriageway or a junction pad, 1 the verge band beside
 * a carriageway, 2 the ground, 3 a sidewalk (OW_LIMITS.kerb above the ground).
 */
export function owGround(index, x, z) {
  const key = owKey(Math.floor(x / OW_LIMITS.cell), Math.floor(z / OW_LIMITS.cell));
  const list = index.grid.get(key);
  let code = 2;
  const band = OW_LIMITS.band;
  for (let n = 0; list && n < list.length; n += 2) {
    const s = index.streets[list[n]];
    const j = list[n + 1];
    const p = s.pts;
    // Inline owSegDist (hot: every wheel, every physics step).
    const ax = p[j];
    const az = p[j + 1];
    const dx = p[j + 2] - ax;
    const dz = p[j + 3] - az;
    const l2 = dx * dx + dz * dz;
    let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const d = Math.hypot(x - ax - u * dx, z - az - u * dz);
    if (d < s.hw) return 0;
    if (d < s.hw + band) code = 1;
  }
  const pl = index.pgrid && index.pgrid.get(key);
  if (pl) for (let n = 0; n < pl.length; n++) if (owInPoly(index.pads[pl[n]].loop, x, z)) return 0;
  const wl = index.wgrid && index.wgrid.get(key);
  if (wl) {
    const r = OW_LIMITS.walk / 2;
    for (let n = 0; n < wl.length; n += 2) if (owSegDist(index.walks[wl[n]].centre, wl[n + 1], x, z).d < r) return 3;
  }
  return code;
}

/**
 * Nearest street to (x, z) within `reach` metres (default OW_LIMITS.reach):
 * { s, j, u, d, qx, qz, tx, tz, along } (s the street, j the segment, (qx,
 * qz) the nearest centre-line point, (tx, tz) the unit direction of the
 * street's geometry there, `along` metres from the street's start), or null.
 * Where carriageways overlap (a junction), the one the point is on with the
 * highest rank wins, then the nearest; `prefer` (a street index) wins ties so
 * the car keeps its street through a junction.
 */
export function owNearest(index, x, z, reach, prefer) {
  const R = typeof reach === 'number' && reach > 0 ? reach : OW_LIMITS.reach;
  const cell = OW_LIMITS.cell;
  const r = Math.ceil(R / cell);
  const cx = Math.floor(x / cell);
  const cz = Math.floor(z / cell);
  let best = null;
  let bestKey = Infinity;
  for (let a = cx - r; a <= cx + r; a++) {
    for (let b = cz - r; b <= cz + r; b++) {
      const list = index.grid.get(owKey(a, b));
      if (!list) continue;
      for (let n = 0; n < list.length; n += 2) {
        const s = index.streets[list[n]];
        const j = list[n + 1];
        const q = owSegDist(s.pts, j, x, z);
        if (q.d > R) continue;
        // On a carriageway: rank first (the preferred street on a tie), then
        // distance; off every carriageway: distance alone.
        const on = q.d < s.hw;
        const key = on ? -1e6 - (s.rank + (s.i === prefer ? 0.5 : 0)) * 1e3 + q.d : q.d;
        if (key < bestKey) {
          bestKey = key;
          best = { s, j, q };
        }
      }
    }
  }
  if (!best) return null;
  const p = best.s.pts;
  const j = best.j;
  const dx = p[j + 2] - p[j];
  const dz = p[j + 3] - p[j + 1];
  const l = Math.hypot(dx, dz) || 1;
  let along = 0;
  for (let i = 0; i < j; i += 2) along += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
  along += best.q.u * l;
  return { s: best.s, j, u: best.q.u, d: best.q.d, qx: best.q.qx, qz: best.q.qz, tx: dx / l, tz: dz / l, along };
}

/**
 * Lanes of street s for a car travelling with (dir = 1) or against (-1) its
 * geometry, in traffic hand `hand` (1 left, -1 right), as lateral offsets to
 * the driver's right of the street's centre line: { mine, total, width,
 * centres }, centres[0] the outer lane (nearest the kerb on the traffic side).
 */
export function owLanes(s, dir, hand) {
  const total = Math.max(1, s.lanesF + s.lanesB);
  const width = (2 * s.hw) / total;
  let mine = dir > 0 ? s.lanesF : s.lanesB;
  if (s.lanesF + s.lanesB === 0) mine = 1;
  const centres = [];
  // A one-way street (lanes in one direction only) spans the whole carriageway.
  const side = hand < 0 ? 1 : -1;
  for (let k = 0; k < mine; k++) centres.push(side * (s.hw - width * (k + 0.5)));
  return { mine, total, width, centres };
}

/**
 * Where the car at (x, z), heading h (forward = (sin h, cos h)), is on the
 * network: { street, edge, name, ref, cls, dir ('forward' | 'backward'),
 * wrongWay, along, lateral (m to the driver's right of the centre line), lane
 * (1 = outer), lanes (mine), laneOffset (m right of the lane's centre),
 * laneHalf, vmaxKmh, d, streetHeading (rad, of the street's geometry there),
 * legal (1 forward only, -1 backward only, 0 both ways) } or null when no
 * street is within reach.
 */
export function owLocate(index, x, z, h, hand, prefer) {
  const n = owNearest(index, x, z, OW_LIMITS.reach, prefer);
  if (!n) return null;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const dir = fx * n.tx + fz * n.tz >= 0 ? 1 : -1;
  // The driver's right of the travel direction (dx, dz) is (-dz, dx).
  const rx = -n.tz * dir;
  const rz = n.tx * dir;
  const lateral = (x - n.qx) * rx + (z - n.qz) * rz;
  const s = n.s;
  const ln = owLanes(s, dir, hand);
  let lane = 0;
  let off = Infinity;
  for (let k = 0; k < ln.centres.length; k++) {
    const o = lateral - ln.centres[k];
    if (Math.abs(o) < Math.abs(off)) {
      off = o;
      lane = k + 1;
    }
  }
  const wrongWay = ln.mine === 0 || (dir > 0 ? s.lanesF === 0 && s.lanesB > 0 : s.lanesB === 0 && s.lanesF > 0);
  return {
    street: s.i,
    edge: s.id,
    name: s.name,
    ref: s.ref,
    cls: s.cls,
    dir: dir > 0 ? 'forward' : 'backward',
    wrongWay,
    along: Math.round(n.along * 100) / 100,
    lateral: Math.round(lateral * 1000) / 1000,
    lane: lane || null,
    lanes: ln.mine,
    laneOffset: off === Infinity ? null : Math.round(off * 1000) / 1000,
    laneHalf: ln.width / 2,
    vmaxKmh: dir > 0 ? s.vmaxF : s.vmaxB,
    d: Math.round(n.d * 1000) / 1000,
    streetHeading: Math.round(Math.atan2(n.tx, n.tz) * 1e6) / 1e6,
    legal: s.lanesF > 0 && s.lanesB === 0 ? 1 : s.lanesB > 0 && s.lanesF === 0 ? -1 : 0,
  };
}

/** Pose { x, z, h } in the outer lane of street s at segment j, fraction u, travelling `dir`. */
function owLanePose(s, j, u, dir, hand) {
  const p = s.pts;
  const dx = p[j + 2] - p[j];
  const dz = p[j + 3] - p[j + 1];
  const l = Math.hypot(dx, dz) || 1;
  const tx = (dx / l) * dir;
  const tz = (dz / l) * dir;
  const ln = owLanes(s, dir, hand);
  const c = ln.centres.length ? ln.centres[0] : 0;
  const qx = p[j] + u * dx;
  const qz = p[j + 1] + u * dz;
  return { x: qx - tz * c, z: qz + tx * c, h: Math.atan2(tx, tz), street: s.id };
}

/** The legal direction of street s nearest to `want` (1 / -1). */
function owLegalDir(s, want) {
  if (want > 0 && (s.lanesF > 0 || s.lanesB === 0)) return 1;
  if (want < 0 && (s.lanesB > 0 || s.lanesF === 0)) return -1;
  return -want;
}

/**
 * Start pose: the outer lane of the routable street of a start class
 * (primary, secondary, tertiary) nearest to (x, z) (default the origin), on a
 * segment at least 20 m long, mid-segment, in its legal direction.
 */
export function owStartPose(index, hand, x, z) {
  const px = typeof x === 'number' ? x : 0;
  const pz = typeof z === 'number' ? z : 0;
  let best = null;
  for (const s of index.streets) {
    if (!s.routable || !OW_START[s.cls]) continue;
    const p = s.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      const l = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]);
      if (l < 20) continue;
      const d = Math.hypot((p[j] + p[j + 2]) / 2 - px, (p[j + 1] + p[j + 3]) / 2 - pz);
      if (!best || d < best.d) best = { s, j, d };
    }
  }
  if (!best) return null;
  return owLanePose(best.s, best.j, 0.5, owLegalDir(best.s, 1), hand);
}

/**
 * The car back on a street (Reset): the outer lane of the nearest street to
 * (x, z) (searched out to 2 km), in its legal direction nearest heading h.
 */
export function owSnapPose(index, x, z, h, hand) {
  let n = null;
  for (const R of [OW_LIMITS.reach, 100, 400, 2000]) {
    n = owNearest(index, x, z, R);
    if (n) break;
  }
  if (!n) return owStartPose(index, hand);
  const want = Math.sin(h) * n.tx + Math.cos(h) * n.tz >= 0 ? 1 : -1;
  return owLanePose(n.s, n.j, n.u, owLegalDir(n.s, want), hand);
}

/**
 * The lane divider of street s as the road shader's dratio: -1 with lanes in
 * one direction only, else (lanesB - lanesF) / total, so the shader puts
 * lanesB lanes on the oncoming side (worlds-plan Appendix Y).
 */
export function owDividerRatio(s) {
  const total = s.lanesF + s.lanesB;
  if (s.lanesF === 0 || s.lanesB === 0 || total === 0) return -1;
  return (s.lanesB - s.lanesF) / total;
}

/** Whether (x, z) is inside the town (the data box inset by OW_LIMITS.inset). */
export function owInside(index, x, z) {
  const t = index.town;
  return x >= t.x0 && x <= t.x1 && z >= t.z0 && z <= t.z1;
}

/**
 * The wall nearest (x, z) within OW_LIMITS.wallReach, or null: { id, d, nx,
 * nz, building }. id is the building's index + 1, OW_EDGE_WALL for the town
 * edge, OW_WATER_WALL less a water zone's index for its shore (+ water: the
 * zone) and OW_THIN_WALL less a thin wall's index for a bridge's
 * railing (+ thin: 'rail'); d the signed distance to it (+ outside
 * the building or the water, inside the town, before the railing); (nx, nz)
 * the unit normal toward that side; building the building's index (-1
 * otherwise). Of two walls, the one with the smaller d.
 */
export function owWall(index, x, z) {
  const L = OW_LIMITS;
  let best = null;
  // The town edge: the box's signed distance (+ inside).
  const t = index.town;
  if (t) {
    const ix = x < t.x0 ? t.x0 : x > t.x1 ? t.x1 : x;
    const iz = z < t.z0 ? t.z0 : z > t.z1 ? t.z1 : z;
    let d;
    let nx;
    let nz;
    if (ix !== x || iz !== z) {
      const l = Math.hypot(ix - x, iz - z);
      d = -l;
      nx = (ix - x) / l;
      nz = (iz - z) / l;
    } else {
      const dl = x - t.x0;
      const dr = t.x1 - x;
      const db = z - t.z0;
      const df = t.z1 - z;
      d = Math.min(dl, dr, db, df);
      nx = d === dl ? 1 : d === dr ? -1 : 0;
      nz = nx !== 0 ? 0 : d === db ? 1 : -1;
    }
    if (d < L.wallReach) best = { id: OW_EDGE_WALL, d, nx, nz, building: -1 };
  }
  const list = index.bwall && index.bwall.get(owKey(Math.floor(x / L.wallCell), Math.floor(z / L.wallCell)));
  for (let k = 0; list && k < list.length; k++) {
    const b = index.buildings[list[k]];
    const bx = b.box;
    if (x < bx.x0 - L.wallReach || x > bx.x1 + L.wallReach || z < bx.z0 - L.wallReach || z > bx.z1 + L.wallReach) continue;
    const q = owRingNearest(b.outer, x, z);
    const inside = owInPoly(b.outer, x, z);
    const d = inside ? -q.d : q.d;
    if (d >= L.wallReach || (best && d >= best.d)) continue;
    let nx;
    let nz;
    if (q.d > 1e-6) {
      // From the wall toward the outside.
      nx = ((x - q.qx) / q.d) * (inside ? -1 : 1);
      nz = ((z - q.qz) / q.d) * (inside ? -1 : 1);
    } else {
      // On the wall: the edge's normal on the side away from the footprint.
      const out = !owInPoly(b.outer, x + q.ez * 0.01, z - q.ex * 0.01);
      nx = out ? q.ez : -q.ez;
      nz = out ? -q.ex : q.ex;
    }
    best = { id: b.i + 1, d, nx, nz, building: b.i };
  }
  const key = owKey(Math.floor(x / L.wallCell), Math.floor(z / L.wallCell));
  // Water (WP23): the nearest shore segment, + outside the water; no wall on a
  // bridge's span (its carriageway and bridgeMargin beyond).
  const wl = index.wwall && index.wwall.get(key);
  if (wl && !owOnSpan(index, x, z, key)) {
    let bd = Infinity;
    let bz = null;
    let qx = 0;
    let qz = 0;
    let ex = 1;
    let ez = 0;
    for (let k = 0; k + 2 < wl.length; k += 3) {
      const zone = index.zones[wl[k]];
      const ring = wl[k + 1] === 0 ? zone.outer : zone.holes[wl[k + 1] - 1];
      const m = ring.length >> 1;
      const i = wl[k + 2];
      const j = (i + 1) % m;
      const ax = ring[2 * i];
      const az = ring[2 * i + 1];
      const dx = ring[2 * j] - ax;
      const dz = ring[2 * j + 1] - az;
      const l2 = dx * dx + dz * dz;
      if (!(l2 > 0)) continue;
      let u = ((x - ax) * dx + (z - az) * dz) / l2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const px = ax + u * dx;
      const pz = az + u * dz;
      const d = Math.hypot(x - px, z - pz);
      if (d < bd) {
        bd = d;
        bz = zone;
        qx = px;
        qz = pz;
        const l = Math.sqrt(l2);
        ex = dx / l;
        ez = dz / l;
      }
    }
    if (bz && bd < L.wallReach) {
      const inside = owInZone(bz, x, z);
      const d = inside ? -bd : bd;
      if (!best || d < best.d) {
        let nx;
        let nz;
        if (bd > 1e-6) {
          nx = ((x - qx) / bd) * (inside ? -1 : 1);
          nz = ((z - qz) / bd) * (inside ? -1 : 1);
        } else {
          const out = !owInZone(bz, x + ez * 0.01, z - ex * 0.01);
          nx = out ? ez : -ez;
          nz = out ? -ex : ex;
        }
        best = { id: OW_WATER_WALL - bz.i, d, nx, nz, building: -1, water: bz.i };
      }
    }
  }
  // Thin walls (railings, portals): one-sided, + on the side of their normal,
  // none beyond their ends or more than thinBack behind them.
  const tl = index.twall && index.twall.get(key);
  for (let k = 0; tl && k + 1 < tl.length; k += 2) {
    const t = index.works.thin[tl[k]];
    const g = t.segs;
    const j = tl[k + 1];
    const ax = g[j];
    const az = g[j + 1];
    const dx = g[j + 2] - ax;
    const dz = g[j + 3] - az;
    const l2 = dx * dx + dz * dz;
    if (!(l2 > 0)) continue;
    const u = ((x - ax) * dx + (z - az) * dz) / l2;
    if (u < 0 || u > 1) continue;
    const d = (x - ax) * g[j + 4] + (z - az) * g[j + 5];
    if (d < -L.thinBack || d >= L.wallReach || (best && d >= best.d)) continue;
    best = { id: OW_THIN_WALL - t.i, d, nx: g[j + 4], nz: g[j + 5], building: -1, thin: t.kind };
  }
  return best;
}

/** Whether (x, z) lies on a bridge's span over water: within its half-width and OW_LIMITS.bridgeMargin. */
function owOnSpan(index, x, z, key) {
  const list = index.sgrid && index.sgrid.get(key);
  if (!list) return false;
  for (const k of list) {
    const sp = index.works.spans[k];
    const p = sp.pts;
    for (let j = 0; j + 3 < p.length; j += 2) {
      if (owSegDist(p, j, x, z).d <= sp.hw + OW_LIMITS.bridgeMargin) return true;
    }
  }
  return false;
}

/**
 * Content of tile (ix, iz): { id, ix, iz, x0, z0, x1, z1, streets, buildings,
 * zones }, where streets are map-layer streets ({ id, street, marked, lanes,
 * dratio, hw, oneway, lift, pieces: [{ left, right }], walks: [] }, mesh.js
 * mkStreetArrays), then one record of the tile's pads (cls 'pad', street -1:
 * a plain piece per pad, a fan from its vertex) and one of its sidewalks
 * (cls 'walk', street -1, kerb: pieces [], walks [{ side, left, right }],
 * mesh.js mkWalkArrays), buildings planned like the map scenery's ({ id, kind,
 * outer, holes, tris, area, profile, form }) and zones the land use zones
 * reaching into the tile (index records), and water (WP23): { wet (a shore
 * crosses the tile or its centre is in the water), level (the surface below the ground, m), quays [x0, z0,
 * x1, z1, nx, nz, ...] (n: the face's normal, toward the water), decks
 * [{ left, right }], piers and portals (owWaterWorks) } for mesh.js
 * mkWaterWorksArrays; a span's railings are a record of cls 'rail' (walks).
 */
export function owTile(index, ix, iz, opts) {
  const o = opts || {};
  const T = OW_LIMITS.tile;
  const id = owTileId(ix, iz);
  const rec = index.tiles.get(id) || { runs: [], buildings: [], zones: [], pads: [], walks: [], quays: [], rails: [], decks: [], piers: [], portals: [] };
  const streets = [];
  for (const run of rec.runs) {
    const s = index.streets[run.s];
    const rs = s.rs;
    const n = rs.length >> 1;
    // The run's points with one neighbour each side for the end tangents.
    const a0 = Math.max(0, run.a - 1);
    const b1 = Math.min(n - 1, run.b + 1);
    const secs = mkSections(rs.slice(2 * a0, 2 * b1 + 2), s.hw, 0);
    const base = s.cum[a0];
    const left = [];
    const right = [];
    for (let k = run.a - a0; k <= run.b - a0; k++) {
      const c = secs[k];
      left.push(c.lx, c.lz, c.v + base);
      right.push(c.rx, c.rz, c.v + base);
    }
    // A ribbon trimmed at a pad ends on the pad's cross-section: the end's
    // next side is the street's right at its start, its left at its end.
    if (run.a === 0 && s.padStart) {
      const e = s.padStart;
      left.splice(0, 2, e.ax, e.az);
      right.splice(0, 2, e.bx, e.bz);
    }
    if (run.b === n - 1 && s.padEnd) {
      const e = s.padEnd;
      const m = left.length - 3;
      left.splice(m, 2, e.bx, e.bz);
      right.splice(m, 2, e.ax, e.az);
    }
    streets.push({
      id: s.id + '@' + run.a,
      street: s.i,
      cls: s.cls,
      marked: s.marked,
      lanes: Math.max(1, s.lanesF + s.lanesB),
      // The lane divider (the shader's dratio): one direction only, or as
      // many lanes either side as OSM says.
      dratio: owDividerRatio(s),
      hw: s.hw,
      oneway: s.oneway,
      lift: s.rank * OW_LIMITS.liftStep,
      pieces: [{ left, right }],
      walks: [],
    });
  }
  // The junction pads whose vertex is in the tile: one plain piece each, a fan
  // from the vertex round the pad's outline.
  if (rec.pads.length) {
    const pieces = [];
    for (const pi of rec.pads) {
      const pad = index.pads[pi];
      const left = [];
      const right = [];
      const m = pad.loop.length >> 1;
      for (let k = 0; k <= m; k++) {
        const x = pad.loop[2 * (k % m)];
        const z = pad.loop[2 * (k % m) + 1];
        left.push(pad.x, pad.z, 0);
        right.push(x, z, Math.hypot(x - pad.x, z - pad.z));
      }
      pieces.push({ left, right, corner: true, pad: pad.v });
    }
    streets.push({ id: 'pads@' + id, street: -1, cls: 'pad', marked: false, lanes: 1, hw: 0, oneway: false, lift: OW_LIMITS.padLift, pieces, walks: [] });
  }
  // The sidewalks' runs in the tile.
  if (rec.walks.length) {
    const walks = [];
    for (const run of rec.walks) {
      const w = index.walks[run.w];
      const ws = { side: w.side, left: w.left.slice(3 * run.a, 3 * run.b + 3), right: w.right.slice(3 * run.a, 3 * run.b + 3) };
      walks.push(ws);
    }
    streets.push({ id: 'walks@' + id, street: -1, cls: 'walk', marked: false, lanes: 1, hw: 0, oneway: false, lift: 0, kerb: OW_LIMITS.kerb, pieces: [], walks });
  }
  // The town edge's barrier where it crosses the tile.
  const edge = owEdgeWalks(index.town, ix * T, iz * T, (ix + 1) * T, (iz + 1) * T);
  if (edge.length) {
    streets.push({ id: 'edge@' + id, street: -1, cls: 'edge', marked: false, lanes: 1, hw: 0, oneway: false, lift: 0, kerb: OW_LIMITS.edgeHeight, pieces: [], walks: edge });
  }
  // Bridge railings (WP23): parapets railHeight high either side of a span.
  if (rec.rails.length) {
    streets.push({ id: 'rails@' + id, street: -1, cls: 'rail', marked: false, lanes: 1, hw: 0, oneway: false, lift: 0, kerb: OW_LIMITS.railHeight, pieces: [], walks: rec.rails });
  }
  const buildings = [];
  for (const bi of rec.buildings) {
    const r = index.buildings[bi];
    const b = r.src;
    const holes = (b.holes || []).map((h) => h.map((v) => v / 10));
    const area = owRingArea(r.outer);
    const profile = o.profile || 'urban';
    buildings.push({
      id: b.id,
      kind: b.kind,
      outer: r.outer,
      holes,
      tris: mkTriCoords(r.outer, holes, b.tri || []),
      area,
      profile,
      form: mkBuildingForm(b, profile, area),
    });
  }
  return {
    id,
    ix,
    iz,
    x0: ix * T,
    z0: iz * T,
    x1: (ix + 1) * T,
    z1: (iz + 1) * T,
    streets,
    buildings,
    zones: rec.zones.map((i) => index.zones[i]),
    water: {
      // A shore crosses the tile, or the tile lies in the water.
      wet: rec.quays.length > 0 || rec.zones.some((i) => index.zones[i].kind === 'water' && owInZone(index.zones[i], (ix + 0.5) * T, (iz + 0.5) * T)),
      level: -OW_LIMITS.waterDepth,
      quays: rec.quays,
      decks: rec.decks,
      piers: rec.piers,
      portals: rec.portals,
    },
  };
}

/**
 * The town edge's barrier inside the square [x0, x1) x [z0, z1): the box's
 * sides clipped to it, each a walk ({ side, left, right }, mesh.js
 * mkWalkArrays) OW_LIMITS.edgeWidth wide just outside the box. Each side runs
 * on by the barrier's width, so the corners are closed.
 */
function owEdgeWalks(town, x0, z0, x1, z1) {
  const out = [];
  if (!town) return out;
  const w = OW_LIMITS.edgeWidth;
  const t = town;
  // Each side: from (ax, az) to (bx, bz), outward normal (ox, oz).
  const sides = [
    [t.x0 - w, t.z0, t.x1 + w, t.z0, 0, -1],
    [t.x1, t.z0 - w, t.x1, t.z1 + w, 1, 0],
    [t.x1 + w, t.z1, t.x0 - w, t.z1, 0, 1],
    [t.x0, t.z1 + w, t.x0, t.z0 - w, -1, 0],
  ];
  for (const [ax, az, bx, bz, ox, oz] of sides) {
    // The part of the side in the square (a side on its far edge belongs to the next).
    const dx = bx - ax;
    const dz = bz - az;
    let u0 = 0;
    let u1 = 1;
    if (dx === 0) {
      if (ax < x0 || ax >= x1) continue;
    } else {
      const ua = (x0 - ax) / dx;
      const ub = (x1 - ax) / dx;
      u0 = Math.max(u0, Math.min(ua, ub));
      u1 = Math.min(u1, Math.max(ua, ub));
    }
    if (dz === 0) {
      if (az < z0 || az >= z1) continue;
    } else {
      const ua = (z0 - az) / dz;
      const ub = (z1 - az) / dz;
      u0 = Math.max(u0, Math.min(ua, ub));
      u1 = Math.min(u1, Math.max(ua, ub));
    }
    if (!(u1 - u0 > 1e-9)) continue;
    const full = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil((full * (u1 - u0)) / 25));
    const left = [];
    const right = [];
    for (let k = 0; k <= n; k++) {
      const u = u0 + ((u1 - u0) * k) / n;
      const x = ax + dx * u;
      const z = az + dz * u;
      left.push(x, z, full * u);
      right.push(x + ox * w, z + oz * w, full * u);
    }
    out.push({ side: 1, left, right });
  }
  return out;
}

/**
 * Tiles the car at (x, z), heading h, speed v (m/s) wants, best first: every
 * tile within `ring` (Chebyshev) of its own, plus the tiles of the next ring
 * whose centre lies within ±60° of the heading; only tiles in the index's
 * tile range. Each { id, ix, iz, key } with key the build priority (smaller
 * first): distance, less half of how far ahead the tile lies, so tiles ahead
 * come before tiles beside and behind.
 */
export function owWanted(index, x, z, h, v, ring) {
  const T = OW_LIMITS.tile;
  const R = Number.isInteger(ring) && ring >= 0 ? ring : 2;
  const cx = Math.floor(x / T);
  const cz = Math.floor(z / T);
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const tr = index.tileRange;
  const out = [];
  for (let a = cx - R - 1; a <= cx + R + 1; a++) {
    for (let b = cz - R - 1; b <= cz + R + 1; b++) {
      if (a < tr.ix0 || a > tr.ix1 || b < tr.iz0 || b > tr.iz1) continue;
      const mx = (a + 0.5) * T - x;
      const mz = (b + 0.5) * T - z;
      const dist = Math.hypot(mx, mz);
      const ahead = mx * fx + mz * fz;
      const cheb = Math.max(Math.abs(a - cx), Math.abs(b - cz));
      if (cheb > R && !(ahead > 0 && ahead >= dist * 0.5)) continue;
      out.push({ id: owTileId(a, b), ix: a, iz: b, key: dist - 0.5 * Math.max(0, ahead) });
    }
  }
  out.sort((p, q) => p.key - q.key || p.id - q.id);
  return out;
}
