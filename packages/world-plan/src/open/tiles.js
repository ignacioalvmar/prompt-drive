// Open worlds (worlds-plan.md WP20, Appendix X): the pure side of driving
// every street of a world pack instead of one route.
//
// owIndex(world) indexes a decoded pack (pack/pack.js decodeWorldPack's
// `world`): its streets (every network edge but tunnels) with their
// half-widths, as mapkit/plan.js draws side streets; its buildings and land
// use zones; a grid of street segments for ground and nearest-street queries;
// and the pack's data box (its Overpass bbox) on the world plane.
//
// The world is cut into square tiles of OW_LIMITS.tile metres, addressed by
// (ix, iz) = floor(x / tile), floor(z / tile). owTile(index, ix, iz) gives a
// tile's content: each street's ribbon pieces whose segments have their
// midpoint in the tile (a piece runs on to the first point of the next tile,
// and its end cross-sections are computed with the neighbouring points, so
// pieces of neighbouring tiles meet edge to edge), the buildings whose
// centroid is in the tile, and the land use zones that reach into it. Every
// street segment and every building is in exactly one tile.
//
// owGround(index, x, z) says what the wheels are on: 0 a carriageway, 1 the
// verge band beside one (OW_LIMITS.band, the engine's own), 2 the ground.
// owLocate finds the street under or near the car and its lane; owStartPose
// and owSnapPose place the car on a street.
//
// Plain ES module, no I/O. Top-level names carry the OW_ / ow prefix:
// static/js/world.js bundles this file in one scope with src/world/.

import { mkResample, mkSections, mkTriCoords, mkBuildingForm, MK_LIMITS } from '../mapkit/plan.js';
import { createProjection } from '../projection.js';

/** Bump when owIndex / owTile give other content for the same pack. */
export const OPEN_VERSION = 1;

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
  // overlap at a junction the more important one is drawn on top.
  liftStep: 0.01,
});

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

/**
 * Index a decoded world pack (see header). Returns
 * { version, streets, buildings, zones, grid, tiles, box, data, town, stats }.
 */
export function owIndex(world) {
  const L = OW_LIMITS;
  const net = (world && world.network) || {};
  const areas = (world && world.areas) || {};
  const streets = [];
  for (const e of net.edges || []) {
    if (!e || !Array.isArray(e.geom) || e.geom.length < 4 || e.tunnel === true) continue;
    const pts = e.geom.map((v) => v / 10);
    const hw = owHalfWidth(e);
    const rank = Object.prototype.hasOwnProperty.call(OW_RANK, e.cls) ? OW_RANK[e.cls] : 0;
    // Resampled centre line, its arc length, and its tile runs (filled below).
    const rs = mkResample(pts, L.step);
    const cum = [0];
    for (let i = 2; i < rs.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(rs[i] - rs[i - 2], rs[i + 1] - rs[i - 1]));
    streets.push({
      i: streets.length,
      id: e.id,
      cls: e.cls,
      name: typeof e.name === 'string' ? e.name : null,
      ref: typeof e.ref === 'string' ? e.ref : null,
      hw,
      lanesF: e.lanesF || 0,
      lanesB: e.lanesB || 0,
      oneway: e.oneway === true,
      vmaxF: typeof e.vmaxF === 'number' ? e.vmaxF : null,
      vmaxB: typeof e.vmaxB === 'number' ? e.vmaxB : null,
      routable: e.routable !== false,
      bridge: e.bridge === true,
      layer: typeof e.layer === 'number' ? e.layer : 0,
      rank,
      marked: !!OW_MARKED[e.cls],
      pts,
      rs,
      cum,
      length: cum[cum.length - 1],
    });
  }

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

  // Tiles: street runs by segment midpoint, buildings by centroid, zones by box.
  const tiles = new Map();
  const T = L.tile;
  const tileOf = (x, z) => owTileId(Math.floor(x / T), Math.floor(z / T));
  const tileRec = (id) => {
    let t = tiles.get(id);
    if (!t) tiles.set(id, (t = { runs: [], buildings: [], zones: [] }));
    return t;
  };
  for (const s of streets) {
    const rs = s.rs;
    const n = rs.length >> 1;
    let run = null;
    for (let j = 0; j + 1 < n; j++) {
      const id = tileOf((rs[2 * j] + rs[2 * j + 2]) / 2, (rs[2 * j + 1] + rs[2 * j + 3]) / 2);
      if (run && run.tile === id) {
        run.b = j + 1;
        continue;
      }
      run = { tile: id, s: s.i, a: j, b: j + 1 };
      tileRec(id).runs.push(run);
    }
  }
  const buildings = [];
  for (const b of areas.buildings || []) {
    if (!b || !Array.isArray(b.outer) || b.outer.length < 6) continue;
    const outer = b.outer.map((v) => v / 10);
    let cx = 0;
    let cz = 0;
    const nv = outer.length >> 1;
    for (let i = 0; i < nv; i++) {
      cx += outer[2 * i];
      cz += outer[2 * i + 1];
    }
    cx /= nv;
    cz /= nv;
    const rec = { i: buildings.length, src: b, outer, cx, cz };
    buildings.push(rec);
    tileRec(tileOf(cx, cz)).buildings.push(rec.i);
  }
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

  const data = owDataBox(world, streets);
  const town = { x0: data.x0 + L.inset, z0: data.z0 + L.inset, x1: data.x1 - L.inset, z1: data.z1 - L.inset };
  let length = 0;
  for (const s of streets) length += s.length;
  return {
    version: OPEN_VERSION,
    streets,
    buildings,
    zones,
    grid,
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
    },
  };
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

/** What (x, z) is: 0 a carriageway, 1 the verge band beside one, 2 the ground. */
export function owGround(index, x, z) {
  const list = index.grid.get(owKey(Math.floor(x / OW_LIMITS.cell), Math.floor(z / OW_LIMITS.cell)));
  if (!list) return 2;
  let code = 2;
  const band = OW_LIMITS.band;
  for (let n = 0; n < list.length; n += 2) {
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
 * laneHalf, vmaxKmh, d } or null when no street is within reach.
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

/** Whether (x, z) is inside the town (the data box inset by OW_LIMITS.inset). */
export function owInside(index, x, z) {
  const t = index.town;
  return x >= t.x0 && x <= t.x1 && z >= t.z0 && z <= t.z1;
}

/**
 * Content of tile (ix, iz): { id, ix, iz, x0, z0, x1, z1, streets, buildings,
 * zones }, where streets are map-layer streets ({ id, marked, lanes, hw,
 * oneway, lift, pieces: [{ left, right }], walks: [] }, mesh.js
 * mkStreetArrays), buildings planned like the map scenery's ({ id, kind,
 * outer, holes, tris, area, profile, form }) and zones the land use zones
 * reaching into the tile (index records).
 */
export function owTile(index, ix, iz, opts) {
  const o = opts || {};
  const T = OW_LIMITS.tile;
  const id = owTileId(ix, iz);
  const rec = index.tiles.get(id) || { runs: [], buildings: [], zones: [] };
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
    streets.push({
      id: s.id + '@' + run.a,
      street: s.i,
      cls: s.cls,
      // Marked as the map scenery marks side streets: centred lanes only.
      marked: s.marked && (s.oneway || s.lanesF === s.lanesB),
      lanes: Math.max(1, s.lanesF + s.lanesB),
      hw: s.hw,
      oneway: s.oneway,
      lift: s.rank * OW_LIMITS.liftStep,
      pieces: [{ left, right }],
      walks: [],
    });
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
  };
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
