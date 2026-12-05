// Map scenery plan (worlds-plan.md §4.8, WP16): what of a world pack stands
// beside a map world's road, decided once, offline-exact, from the corridor.
//
// The engine road of a map world is the corridor's steer table run through
// the recurrence from its start pose (WP15 matched 2,001 live nodes exactly),
// so the plan replays it here instead of waiting for live nodes:
//
//   mkCorridor(opts)        the road's centre line as dense samples of the
//                           engine's quadratic B-spline, with half-width,
//                           pavement and a grid for nearest-point queries
//   mkPlanMap(world, cor)   buildings (kept, shrunk or dropped by the
//                           clearance rule), side-street pieces with their
//                           junction mouths, kerb gaps, chunks, statistics
//   mkClearance(cor, ring)  how far a footprint keeps from the road, the
//                           independent check behind `violations`
//
// Clearance (§4.8): a footprint must keep `sidewalk + 0.3 m` from the road:
// the carriageway half-width w, the street kit's pavement (kitOuter: kerb,
// verge, sidewalk; 0 where the engine keeps its own verge) and 0.3 m. A
// footprint that comes closer is cut along the road's normal, if the cut is
// at most 2.5 m deep, else dropped. The run-out and lead-in run straight off
// the map through whatever stands there; the same rule clears them.
//
// Side streets are scenery: every network edge the road does not follow is
// drawn as a ribbon along its OpenStreetMap geometry, cut where it meets the
// road's pavement. Where a street reaches the carriageway (a junction) its
// ribbon runs on over the kerb line and MK_LIMITS.mouthOverlap metres onto
// the road, so the patch covers the road's edge line, and the kerb and
// sidewalk on that side get a gap the width of the street. With
// opts.kerbReturn the mouth's corners are rounded (mkKerbReturn): each takes
// the largest radius down to opts.kerbReturnMin that fits beside the other
// streets, their sidewalks and the other corners, or stays square
// (stats.square says why); the kerb gap then ends where the returns start.
// A square corner's pavement is paved up to the street's edge
// (mkSquareCorners), and its gap ends on a road sample too.
//
// Frame: the pack's (x east, z south, metres); a node normal is the driver's
// right, and side +1 is that side.
//
// Pure and import-free (bundled into static/js/world.js): top-level names
// carry the MK_ / mk prefix.

export const MK_PLAN_VERSION = 3;

export const MK_LIMITS = Object.freeze({
  // Clear ground kept beyond the pavement (§4.8).
  clearMargin: 0.3,
  // Deepest cut before a footprint is dropped instead (§4.8).
  shrinkMax: 2.5,
  // A cut footprint smaller than this (m²), or than this share of its area, is dropped.
  minArea: 12,
  minShare: 0.3,
  // Buildings and streets farther than this from the road are not drawn (m).
  buildingRange: 150,
  streetRange: 120,
  // Footprint edges are checked every `edgeStep` metres; streets sampled every `streetStep`.
  edgeStep: 1,
  streetStep: 2.5,
  // How far a junction patch reaches over the carriageway edge (m): over the edge line.
  mouthOverlap: 0.6,
  // Kerb gap beyond the street's edges, each way (nodes; 0.1 = 1 m).
  gapPad: 0.1,
  // Sidewalks of side streets (m): width, height of the kerb, depth of the outer face.
  sideWalk: 2.0,
  sideKerb: 0.1,
  // Samples of the road per node (the spline between nodes is a quadratic Bezier).
  samples: 5,
  // Longest step along a kerb return's arc (m; mkKerbReturn).
  returnStep: 0.5,
  // Step down the radii a corner tries, from kerbReturn to kerbReturnMin (m).
  returnLadder: 0.5,
  // Sharpest kerb return (degrees its arc turns): a street meeting the road at
  // under 60 degrees keeps a square corner on that side.
  returnTurn: 120,
  // Furthest T2 may lie off the street's real edge (m): the street bends.
  returnFit: 0.1,
  // Farthest beyond a corner's end a street's sidewalk may start and still be run back to it (m).
  returnJoin: 10,
  // Halvings that place a return's extra rays (mkKerbReturn refine): about 1 µm on a 6 m arc.
  returnRefine: 20,
  // Farthest from its end a square corner's edge may first leave the pavement (m; mkSquareChord).
  squareReach: 15,
  // Farthest an edge may stray from its chord across the pavement and still be straightened to it (m).
  squareBend: 0.5,
  // Grid cells (m): fine, for clearance and cuts; coarse, for ranges.
  fineCell: 8,
  fineReach: 14,
  coarseCell: 50,
});

// The engine recurrence (recurrence.js), restated: this file has no imports.
const MK_RL = 0.463;
const MK_LEG = 5;

function mkWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

// --- the corridor ---------------------------------------------------------------

/**
 * The road as the engine builds it.
 *
 * opts: {
 *   pose0: { x, z, a }   node 0
 *   steerAt(k)           steer that creates node k + 1
 *   widthAt(k)           carriageway half-width at node k (m)
 *   outerAt(k)           pavement beyond the carriageway at node k (m, 0 none)
 *   profileAt(k)         decoration profile name at node k (or null)
 *   nodes                number of nodes (0 .. nodes - 1), at most
 *   stop(k, x, z)        optional: true ends the road at node k (k >= 1)
 * }
 * Returns { nodes, x, z, a, w, outer, profile, sx, sz, sk, snx, snz, samples,
 * fine, coarse, near, nearCells } with s* the samples (k fractional node
 * index); `near` is the set of coarse cells within `nearCells` of the road,
 * which lets mkNodeReach skip a point far from it without a scan.
 */
export function mkCorridor(opts) {
  let N = Math.max(2, Math.floor(opts.nodes));
  const S = MK_LIMITS.samples;
  let x = new Float64Array(N);
  let z = new Float64Array(N);
  let a = new Float64Array(N);
  const cx = new Float64Array(N);
  const cz = new Float64Array(N);
  let w = new Float64Array(N);
  let outer = new Float64Array(N);
  let profile = new Array(N);
  let px = opts.pose0.x;
  let pz = opts.pose0.z;
  let pa = opts.pose0.a;
  for (let k = 0; k < N; k++) {
    x[k] = px;
    z[k] = pz;
    a[k] = pa;
    const wk = opts.widthAt(k);
    w[k] = typeof wk === 'number' && isFinite(wk) && wk > 0 ? wk : 3;
    const ok = opts.outerAt ? opts.outerAt(k) : 0;
    outer[k] = typeof ok === 'number' && isFinite(ok) && ok > 0 ? ok : 0;
    profile[k] = opts.profileAt ? opts.profileAt(k) || null : null;
    if (k >= 1 && k < N - 1 && opts.stop && opts.stop(k, px, pz)) {
      N = k + 1;
      x = x.slice(0, N);
      z = z.slice(0, N);
      a = a.slice(0, N);
      w = w.slice(0, N);
      outer = outer.slice(0, N);
      profile = profile.slice(0, N);
      break;
    }
    // stepNode, operation for operation.
    let bT = opts.steerAt(k);
    if (typeof bT !== 'number' || !isFinite(bT)) bT = 0;
    const na = mkWrap(pa - bT * MK_RL);
    const ccx = Math.cos(pa) * MK_LEG + px;
    const ccz = Math.sin(pa) * MK_LEG + pz;
    cx[k] = ccx;
    cz[k] = ccz;
    px = Math.cos(na) * MK_LEG + ccx;
    pz = Math.sin(na) * MK_LEG + ccz;
    pa = na;
  }
  // Samples of the quadratic Bezier (node k, control k, node k + 1).
  const M = (N - 1) * S + 1;
  const sx = new Float64Array(M);
  const sz = new Float64Array(M);
  const sk = new Float64Array(M);
  const snx = new Float64Array(M);
  const snz = new Float64Array(M);
  let m = 0;
  for (let k = 0; k < N - 1; k++) {
    for (let j = 0; j < S; j++) {
      const t = j / S;
      const u = 1 - t;
      sx[m] = u * u * x[k] + 2 * t * u * cx[k] + t * t * x[k + 1];
      sz[m] = u * u * z[k] + 2 * t * u * cz[k] + t * t * z[k + 1];
      // Tangent 2u(c - p0) + 2t(p1 - c); the normal is its right.
      let tx = u * (cx[k] - x[k]) + t * (x[k + 1] - cx[k]);
      let tz = u * (cz[k] - z[k]) + t * (z[k + 1] - cz[k]);
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      snx[m] = -tz;
      snz[m] = tx;
      sk[m] = k + t;
      m++;
    }
  }
  sx[m] = x[N - 1];
  sz[m] = z[N - 1];
  sk[m] = N - 1;
  snx[m] = -Math.sin(a[N - 1]);
  snz[m] = Math.cos(a[N - 1]);
  const cor = { nodes: N, x, z, a, w, outer, profile, sx, sz, sk, snx, snz, samples: M, fine: null, coarse: null };
  mkIndex(cor);
  return cor;
}

function mkKey(ix, iz) {
  return (ix + 1048576) * 2097152 + (iz + 1048576);
}

function mkIndex(cor) {
  const L = MK_LIMITS;
  const fine = new Map();
  const cell = L.fineCell;
  const reach = L.fineReach;
  for (let s = 0; s < cor.samples - 1; s++) {
    const x0 = Math.min(cor.sx[s], cor.sx[s + 1]) - reach;
    const x1 = Math.max(cor.sx[s], cor.sx[s + 1]) + reach;
    const z0 = Math.min(cor.sz[s], cor.sz[s + 1]) - reach;
    const z1 = Math.max(cor.sz[s], cor.sz[s + 1]) + reach;
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
      for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
        const key = mkKey(i, j);
        let list = fine.get(key);
        if (!list) fine.set(key, (list = []));
        list.push(s);
      }
    }
  }
  const coarse = new Map();
  for (let s = 0; s < cor.samples; s += MK_LIMITS.samples) {
    const key = mkKey(Math.floor(cor.sx[s] / L.coarseCell), Math.floor(cor.sz[s] / L.coarseCell));
    let list = coarse.get(key);
    if (!list) coarse.set(key, (list = []));
    list.push(s);
  }
  // Coarse cells within reach of a sample, for the widest range asked: a
  // point outside them has no node in range (one lookup instead of a scan).
  const rr = Math.ceil(Math.max(L.buildingRange, L.streetRange) / L.coarseCell);
  const near = new Set();
  for (const s of coarse.values()) {
    const ix = Math.floor(cor.sx[s[0]] / L.coarseCell);
    const iz = Math.floor(cor.sz[s[0]] / L.coarseCell);
    for (let i = ix - rr; i <= ix + rr; i++) {
      for (let j = iz - rr; j <= iz + rr; j++) near.add(mkKey(i, j));
    }
  }
  cor.fine = fine;
  cor.coarse = coarse;
  cor.near = near;
  cor.nearCells = rr;
}

/** Half-width, pavement and profile of the road at fractional node k. */
function mkRoadAt(cor, k) {
  const N = cor.nodes;
  const i = Math.max(0, Math.min(N - 1, Math.floor(k)));
  const j = Math.min(N - 1, i + 1);
  const t = Math.max(0, Math.min(1, k - i));
  return { w: cor.w[i] + t * (cor.w[j] - cor.w[i]), outer: cor.outer[i], profile: cor.profile[i] };
}

/**
 * Nearest point of the road's centre line to (x, z), if one is within
 * MK_LIMITS.fineReach: { d, side, k, w, outer, profile, qx, qz } (side +1 on
 * the driver's right), else null.
 */
export function mkNearest(cor, x, z) {
  const list = cor.fine.get(mkKey(Math.floor(x / MK_LIMITS.fineCell), Math.floor(z / MK_LIMITS.fineCell)));
  if (!list) return null;
  let best = Infinity;
  let bs = -1;
  let bu = 0;
  for (let n = 0; n < list.length; n++) {
    const s = list[n];
    const ax = cor.sx[s];
    const az = cor.sz[s];
    const dx = cor.sx[s + 1] - ax;
    const dz = cor.sz[s + 1] - az;
    const l2 = dx * dx + dz * dz;
    let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const qx = ax + u * dx - x;
    const qz = az + u * dz - z;
    const d2 = qx * qx + qz * qz;
    if (d2 < best) {
      best = d2;
      bs = s;
      bu = u;
    }
  }
  if (bs < 0) return null;
  const qx = cor.sx[bs] + bu * (cor.sx[bs + 1] - cor.sx[bs]);
  const qz = cor.sz[bs] + bu * (cor.sz[bs + 1] - cor.sz[bs]);
  const nx = cor.snx[bs] + bu * (cor.snx[bs + 1] - cor.snx[bs]);
  const nz = cor.snz[bs] + bu * (cor.snz[bs + 1] - cor.snz[bs]);
  const k = cor.sk[bs] + bu * (cor.sk[bs + 1] - cor.sk[bs]);
  const r = mkRoadAt(cor, k);
  const d = Math.sqrt(best);
  return { d, side: (x - qx) * nx + (z - qz) * nz < 0 ? -1 : 1, k, w: r.w, outer: r.outer, profile: r.profile, qx, qz };
}

/**
 * Road nodes within `range` metres of (x, z): the nearest { k, d } and the
 * first and last { k0, k1 }, or null when none is in range. A building is in
 * view from the first approach to the last pass, so the scenery keeps it from
 * k0 to k1 (the road may pass it twice).
 */
export function mkNodeReach(cor, x, z, range) {
  const C = MK_LIMITS.coarseCell;
  const r = Math.ceil(range / C);
  const ix = Math.floor(x / C);
  const iz = Math.floor(z / C);
  if (r <= cor.nearCells && !cor.near.has(mkKey(ix, iz))) return null;
  let best = range * range;
  let bk = -1;
  let k0 = Infinity;
  let k1 = -Infinity;
  for (let i = ix - r; i <= ix + r; i++) {
    for (let j = iz - r; j <= iz + r; j++) {
      const list = cor.coarse.get(mkKey(i, j));
      if (!list) continue;
      for (let n = 0; n < list.length; n++) {
        const s = list[n];
        const dx = cor.sx[s] - x;
        const dz = cor.sz[s] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 > range * range) continue;
        const k = cor.sk[s];
        if (d2 <= best) {
          best = d2;
          bk = k;
        }
        if (k < k0) k0 = k;
        if (k > k1) k1 = k;
      }
    }
  }
  return bk < 0 ? null : { k: bk, d: Math.sqrt(best), k0, k1 };
}

/** Nearest road node to (x, z) within `range` metres: { k, d }, or null. */
export function mkNearNode(cor, x, z, range) {
  const r = mkNodeReach(cor, x, z, range);
  return r && { k: r.k, d: r.d };
}

/** First and last road node within `range` metres of (x, z): { k0, k1 }, or null. */
export function mkNodeSpan(cor, x, z, range) {
  const r = mkNodeReach(cor, x, z, range);
  return r && { k0: r.k0, k1: r.k1 };
}

/** Distance (m) the footprint point (x, z) must keep from the centre line there. */
function mkNeed(near) {
  return near.w + near.outer + MK_LIMITS.clearMargin;
}

/**
 * Clearance of a closed ring [x0, z0, x1, z1, ...] (m): the smallest of
 * (distance to the road's centre line - required distance) over its edges,
 * sampled every MK_LIMITS.edgeStep metres, with the point where it occurs:
 * { margin, x, z, near } (margin Infinity and near null when no part of the
 * ring is within MK_LIMITS.fineReach of the road).
 */
export function mkClearance(cor, ring) {
  const n = ring.length >> 1;
  let worst = { margin: Infinity, x: 0, z: 0, near: null };
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ax = ring[2 * i];
    const az = ring[2 * i + 1];
    const dx = ring[2 * j] - ax;
    const dz = ring[2 * j + 1] - az;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MK_LIMITS.edgeStep));
    for (let s = 0; s < steps; s++) {
      const px = ax + (dx * s) / steps;
      const pz = az + (dz * s) / steps;
      const near = mkNearest(cor, px, pz);
      if (!near) continue;
      const m = near.d - mkNeed(near);
      if (m < worst.margin) worst = { margin: m, x: px, z: pz, near };
    }
  }
  return worst;
}

// --- polygons ---------------------------------------------------------------------

function mkArea2(ring) {
  const n = ring.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += ring[2 * i + 1] * ring[2 * j] - ring[2 * i] * ring[2 * j + 1];
  }
  return s;
}

/** Ring clipped to the half-plane (p - q) . u >= c (Sutherland-Hodgman). */
function mkClipRing(ring, qx, qz, ux, uz, c) {
  const n = ring.length >> 1;
  const out = [];
  const f = (i) => (ring[2 * i] - qx) * ux + (ring[2 * i + 1] - qz) * uz - c;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const fi = f(i);
    const fj = f(j);
    if (fi >= 0) out.push(ring[2 * i], ring[2 * i + 1]);
    if ((fi >= 0) !== (fj >= 0)) {
      const t = fi / (fi - fj);
      out.push(ring[2 * i] + t * (ring[2 * j] - ring[2 * i]), ring[2 * i + 1] + t * (ring[2 * j + 1] - ring[2 * i + 1]));
    }
  }
  // Drop repeated points (a vertex on the line is pushed twice).
  const clean = [];
  for (let i = 0; i < out.length; i += 2) {
    const m = clean.length;
    if (m && Math.abs(clean[m - 2] - out[i]) < 1e-9 && Math.abs(clean[m - 1] - out[i + 1]) < 1e-9) continue;
    clean.push(out[i], out[i + 1]);
  }
  while (clean.length >= 4 && Math.abs(clean[0] - clean[clean.length - 2]) < 1e-9 && Math.abs(clean[1] - clean[clean.length - 1]) < 1e-9) clean.length -= 2;
  return clean;
}

/** Triangles (flat x, z triples) clipped to the same half-plane. */
function mkClipTris(tris, qx, qz, ux, uz, c) {
  const out = [];
  for (let t = 0; t < tris.length; t += 6) {
    const poly = mkClipRing(tris.slice(t, t + 6), qx, qz, ux, uz, c);
    const m = poly.length >> 1;
    for (let i = 1; i < m - 1; i++) out.push(poly[0], poly[1], poly[2 * i], poly[2 * i + 1], poly[2 * i + 2], poly[2 * i + 3]);
  }
  return out;
}

/** Triangle coordinates of a footprint from its index list. */
export function mkTriCoords(outer, holes, tri) {
  const pts = outer.slice();
  for (const h of holes) for (let i = 0; i < h.length; i++) pts.push(h[i]);
  const out = new Array(tri.length * 2);
  for (let i = 0; i < tri.length; i++) {
    out[2 * i] = pts[2 * tri[i]];
    out[2 * i + 1] = pts[2 * tri[i] + 1];
  }
  return out;
}

// --- buildings ------------------------------------------------------------------

// Height classes of OpenStreetMap building kinds: storeys when untagged.
const MK_KIND_CLASS = Object.freeze({
  garage: 'small', garages: 'small', shed: 'small', carport: 'small', kiosk: 'small', toilets: 'small',
  container: 'small', roof: 'small', service: 'small', storage_tank: 'small', construction: 'small', ruins: 'small',
  hut: 'small', cabin: 'small', transformer_tower: 'small',
  house: 'house', detached: 'house', semidetached_house: 'house', terrace: 'house', farm: 'house', presbytery: 'house',
  bungalow: 'house', farm_auxiliary: 'house',
  church: 'church', chapel: 'church', cathedral: 'church', mosque: 'church', synagogue: 'church',
  school: 'civic', university: 'civic', college: 'civic', kindergarten: 'civic', hospital: 'civic', public: 'civic',
  civic: 'civic', government: 'civic', fire_station: 'civic', fortress: 'civic', bunker: 'civic', castle: 'civic',
  retail: 'shop', commercial: 'shop', supermarket: 'shop', office: 'office', hotel: 'office',
  industrial: 'industrial', warehouse: 'industrial', manufacture: 'industrial', parking: 'parking',
});

/** Class of a building kind (OSM `building=*`): small, house, church, civic, shop, office, industrial, parking or block. */
export function mkKindClass(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(MK_KIND_CLASS, kind) ? MK_KIND_CLASS[kind] : 'block';
}

/** 32-bit FNV-1a of a string: per-building variation that never changes. */
export function mkHash(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Storey height (m) and ground-floor extra. */
export const MK_STOREY = 3;

/**
 * Height (m), storeys and roof of a building: tagged height (h, decimetres)
 * or levels first, else a default for its kind and the road's decoration
 * profile, varied by a hash of its id. Roof: the tagged shape where the mesh
 * builder has it (gabled, hipped, flat), a gable on houses, else flat.
 */
export function mkBuildingForm(b, profile, area) {
  const cls = mkKindClass(b.kind);
  const h0 = mkHash(b.id);
  const pick = (lo, hi) => lo + (h0 % (hi - lo + 1));
  let storeys;
  if (cls === 'small') storeys = 1;
  else if (cls === 'house') storeys = pick(1, 2);
  else if (cls === 'industrial') storeys = 2;
  else if (cls === 'parking') storeys = 3;
  else if (cls === 'church') storeys = 5;
  else if (cls === 'civic') storeys = pick(2, 4);
  else if (cls === 'shop' || cls === 'office') storeys = profile === 'urban' ? pick(3, 5) : pick(1, 3);
  else if (profile === 'urban') storeys = pick(3, 5);
  else storeys = pick(2, 3);
  // A small block is a small building.
  if (cls === 'block' && area < 60) storeys = Math.min(storeys, 2);
  let height = storeys * MK_STOREY + (cls === 'industrial' ? 3 : 0.5);
  let source = 'default';
  if (Number.isInteger(b.h) && b.h > 0) {
    height = b.h / 10;
    source = b.hSrc === 'derived' ? 'levels' : 'tagged';
  } else if (Number.isInteger(b.levels) && b.levels > 0) {
    height = b.levels * MK_STOREY + 0.5;
    source = 'levels';
  }
  height = Math.max(2.5, Math.min(120, height));
  storeys = Math.max(1, Math.round((height - 0.5) / MK_STOREY));
  let roof = 'flat';
  if (b.roof === 'gabled' || b.roof === 'half-hipped' || b.roof === 'gambrel' || b.roof === 'mansard' || b.roof === 'side_hipped') roof = 'gabled';
  else if (b.roof === 'hipped' || b.roof === 'pyramidal' || b.roof === 'dome') roof = 'hipped';
  else if (b.roof == null) {
    if (cls === 'house' || cls === 'church') roof = 'gabled';
    // About a third of the old town's untagged blocks get a pitched roof.
    else if (cls === 'block' && profile === 'urban' && ((h0 >>> 8) % 3) === 0) roof = 'gabled';
    else if (cls === 'block' && profile !== 'urban' && ((h0 >>> 8) % 2) === 0) roof = 'gabled';
  }
  return { cls, storeys, height, source, roof, hash: h0 };
}

/**
 * Buildings near the road, checked against the clearance rule. Each kept
 * building: { id, kind, cls, outer, holes, tris (flat x, z triples), area,
 * k, d, side, profile, form, clip: 'none' | 'shrunk', cut }; dropped ones are
 * counted in stats (and listed with `opts.keepDropped`).
 */
function mkPlanBuildings(cor, buildings, opts, stats) {
  const L = MK_LIMITS;
  const out = [];
  const dropped = [];
  for (const b of buildings) {
    if (!b || !Array.isArray(b.outer) || b.outer.length < 6) continue;
    let outer = b.outer.map((v) => v / 10);
    let holes = (b.holes || []).map((h) => h.map((v) => v / 10));
    let cx = 0;
    let cz = 0;
    const nv = outer.length >> 1;
    for (let i = 0; i < nv; i++) {
      cx += outer[2 * i];
      cz += outer[2 * i + 1];
    }
    cx /= nv;
    cz /= nv;
    // Range: the nearest node to the centroid, then to any corner.
    const reach = mkNodeReach(cor, cx, cz, L.buildingRange);
    let nn = reach;
    if (!nn) {
      for (let i = 0; i < nv && !nn; i++) nn = mkNodeReach(cor, outer[2 * i], outer[2 * i + 1], L.buildingRange);
      if (!nn) continue;
    }
    stats.near += 1;
    const area0 = Math.abs(mkArea2(outer)) / 2;
    let tris = mkTriCoords(outer, holes, b.tri || []);
    let clip = 'none';
    let cut = 0;
    let c = mkClearance(cor, outer);
    if (c.margin < 0) {
      cut = -c.margin;
      let ok = cut <= L.shrinkMax;
      // Cut along the road's normal where it is worst, then again where it
      // is worst after that (the road curves), at most four times.
      for (let it = 0; ok && it < 4 && c.margin < 0; it++) {
        const nr = c.near;
        let ux = c.x - nr.qx;
        let uz = c.z - nr.qz;
        let ul = Math.hypot(ux, uz);
        if (ul < 1e-6) {
          ok = false;
          break;
        }
        ux /= ul;
        uz /= ul;
        const need = mkNeed(nr) + 0.02;
        outer = mkClipRing(outer, nr.qx, nr.qz, ux, uz, need);
        tris = mkClipTris(tris, nr.qx, nr.qz, ux, uz, need);
        if (outer.length < 6) {
          ok = false;
          break;
        }
        // A courtyard the cut reaches is not rebuilt: drop the building.
        for (const h of holes) {
          for (let i = 0; i < h.length; i += 2) {
            if ((h[i] - nr.qx) * ux + (h[i + 1] - nr.qz) * uz < need) ok = false;
          }
        }
        if (!ok) {
          stats.droppedCourtyard += 1;
          break;
        }
        c = mkClearance(cor, outer);
        if (c.margin < 0) cut = Math.max(cut, cut - c.margin);
      }
      const area = outer.length >= 6 ? Math.abs(mkArea2(outer)) / 2 : 0;
      if (ok && (c.margin < -1e-3 || area < L.minArea || area < L.minShare * area0 || cut > L.shrinkMax)) ok = false;
      if (!ok) {
        stats.dropped += 1;
        dropped.push({ id: b.id, k: nn.k, cut: Math.round(cut * 100) / 100 });
        continue;
      }
      clip = 'shrunk';
      stats.shrunk += 1;
    }
    const near = mkNearest(cor, cx, cz);
    const side = near ? near.side : mkSideOf(cor, nn.k, cx, cz);
    const prof = cor.profile[Math.max(0, Math.min(cor.nodes - 1, Math.round(nn.k)))];
    const area = Math.abs(mkArea2(outer)) / 2;
    const form = mkBuildingForm(b, prof, area);
    // A cut footprint keeps a flat roof: the pitched ones need the whole shape.
    if (clip !== 'none') form.roof = 'flat';
    const span = reach || { k0: nn.k, k1: nn.k };
    out.push({
      id: b.id,
      kind: b.kind,
      cls: form.cls,
      outer,
      holes,
      tris,
      area,
      k: nn.k,
      k0: Math.min(span.k0, nn.k),
      k1: Math.max(span.k1, nn.k),
      d: nn.d,
      side,
      profile: prof,
      form,
      clip,
      cut: Math.round(cut * 100) / 100,
      margin: c.margin,
    });
  }
  stats.kept = out.length;
  return { buildings: out, dropped };
}

/** Side of the road (normal of node k) on which (x, z) lies. */
function mkSideOf(cor, k, x, z) {
  const i = Math.max(0, Math.min(cor.nodes - 1, Math.round(k)));
  const nx = -Math.sin(cor.a[i]);
  const nz = Math.cos(cor.a[i]);
  return (x - cor.x[i]) * nx + (z - cor.z[i]) * nz < 0 ? -1 : 1;
}

// --- side streets -------------------------------------------------------------------

// Street classes drawn, and whether a ribbon of that class has lane markings.
const MK_STREET_MARKED = Object.freeze({
  motorway: true, trunk: true, primary: true, secondary: true, tertiary: true,
  motorway_link: true, trunk_link: true, primary_link: true, secondary_link: true, tertiary_link: true,
  unclassified: false, residential: false, living_street: false, service: false, road: false,
});

// Classes whose streets get sidewalks where they meet a kerbed road.
const MK_STREET_WALKS = Object.freeze({
  primary: true, secondary: true, tertiary: true, primary_link: true, secondary_link: true, tertiary_link: true,
  unclassified: true, residential: true, living_street: true,
});

/** Polyline resampled so no step is longer than `step` (vertices kept). */
export function mkResample(pts, step) {
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2];
    const az = pts[i - 1];
    const dx = pts[i] - ax;
    const dz = pts[i + 1] - az;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
    for (let s = 1; s <= n; s++) out.push(ax + (dx * s) / n, az + (dz * s) / n);
  }
  return out;
}

/**
 * Cross-sections of a ribbon of half-width hw (lateral offset `off`) along
 * a centre line: { cx, cz, lx, lz, rx, rz, v } per sample, l on the left of
 * the street's direction, v the arc length.
 */
export function mkSections(pts, hw, off) {
  const n = pts.length >> 1;
  const out = [];
  let v = 0;
  for (let i = 0; i < n; i++) {
    const p = i > 0 ? i - 1 : i;
    const q = i < n - 1 ? i + 1 : i;
    let tx = pts[2 * q] - pts[2 * p];
    let tz = pts[2 * q + 1] - pts[2 * p + 1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    // Right of the direction is (-tz, tx) in this frame (as a node normal).
    const rx = -tz;
    const rz = tx;
    if (i > 0) v += Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    const ox = pts[2 * i] + rx * off;
    const oz = pts[2 * i + 1] + rz * off;
    out.push({ cx: ox, cz: oz, lx: ox - rx * hw, lz: oz - rz * hw, rx: ox + rx * hw, rz: oz + rz * hw, v });
  }
  return out;
}

/** Margin of (x, z) beyond the carriageway edge (d - w), Infinity when far, and its road point. */
function mkEdgeMargin(cor, x, z) {
  const near = mkNearest(cor, x, z);
  return near ? { m: near.d - near.w, near } : { m: Infinity, near: null };
}

/**
 * Pieces of a ribbon that stay off the road. Sections whose centre is
 * beyond the pavement are kept; a run of them ends where the ribbon meets
 * the road: at the pavement's outer edge, or, where the street reaches the
 * carriageway (a mouth), MK_LIMITS.mouthOverlap metres inside its edge. Each
 * edge of the ribbon is cut where it crosses that line itself, so the end
 * follows the road at any angle. Returns [{ left: [x, z, v, ...], right:
 * [...], mouths: [{ end, side, k0, k1 }] }].
 */
function mkCutRibbon(cor, secs, allowMouth, blocked) {
  const n = secs.length;
  const cm = new Array(n);
  const lm = new Array(n);
  const rm = new Array(n);
  const status = new Array(n);
  for (let i = 0; i < n; i++) {
    const c = mkEdgeMargin(cor, secs[i].cx, secs[i].cz);
    const outer = c.near ? c.near.outer : 0;
    // O: the centre is beyond the pavement; C: on the carriageway; P between;
    // X: on another street (sidewalks only).
    status[i] = c.m < 0 ? 'C' : c.m >= outer ? 'O' : 'P';
    if (status[i] === 'O' && blocked && blocked(secs[i].cx, secs[i].cz)) status[i] = 'X';
    cm[i] = c;
    lm[i] = mkEdgeMargin(cor, secs[i].lx, secs[i].lz);
    rm[i] = mkEdgeMargin(cor, secs[i].rx, secs[i].rz);
    // A kept section whose edge reaches into the pavement is narrowed to it
    // (a street running close beside the road).
    if (status[i] === 'O') {
      for (const [m, ex, ez] of [[lm, 'lx', 'lz'], [rm, 'rx', 'rz']]) {
        const e = m[i];
        const cut = e.near ? e.near.outer : 0;
        if (e.m < cut) {
          const t = (c.m - cut) / (c.m - e.m);
          secs[i] = Object.assign({}, secs[i]);
          secs[i][ex] = secs[i].cx + t * (secs[i][ex] - secs[i].cx);
          secs[i][ez] = secs[i].cz + t * (secs[i][ez] - secs[i].cz);
          m[i] = { m: cut, near: e.near };
        }
      }
    }
  }
  const pieces = [];
  let i = 0;
  while (i < n) {
    if (status[i] !== 'O') {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && status[j + 1] === 'O') j++;
    const piece = { left: [], right: [], mouths: [] };
    const head = i > 0 ? mkCutEnd(cor, secs, cm, lm, rm, status, i, -1, allowMouth) : null;
    const tail = j < n - 1 ? mkCutEnd(cor, secs, cm, lm, rm, status, j, 1, allowMouth) : null;
    if (head) {
      for (let s = head.left.length - 3; s >= 0; s -= 3) piece.left.push(head.left[s], head.left[s + 1], head.left[s + 2]);
      for (let s = head.right.length - 3; s >= 0; s -= 3) piece.right.push(head.right[s], head.right[s + 1], head.right[s + 2]);
      if (head.mouth) piece.mouths.push(Object.assign({ end: 'head' }, head.mouth));
    }
    for (let s = i; s <= j; s++) {
      piece.left.push(secs[s].lx, secs[s].lz, secs[s].v);
      piece.right.push(secs[s].rx, secs[s].rz, secs[s].v);
    }
    if (tail) {
      for (let s = 0; s < tail.left.length; s += 3) piece.left.push(tail.left[s], tail.left[s + 1], tail.left[s + 2]);
      for (let s = 0; s < tail.right.length; s += 3) piece.right.push(tail.right[s], tail.right[s + 1], tail.right[s + 2]);
      if (tail.mouth) piece.mouths.push(Object.assign({ end: 'tail' }, tail.mouth));
    }
    if (piece.left.length >= 6 && piece.right.length >= 6) pieces.push(piece);
    i = j + 1;
  }
  return pieces;
}

/**
 * The end of a kept run at section `at` going `dir` (+1 forward, -1 back):
 * points of each edge past `at` up to where that edge crosses the cut line,
 * and the mouth if the street reaches the carriageway there.
 */
function mkCutEnd(cor, secs, cm, lm, rm, status, at, dir, allowMouth) {
  const L = MK_LIMITS;
  const n = secs.length;
  // The inside run beyond `at`: is it a junction? (Not if it is another street.)
  let mouth = false;
  for (let s = at + dir; s >= 0 && s < n && status[s] !== 'O' && status[s] !== 'X'; s += dir) {
    if (status[s] === 'C') {
      mouth = true;
      break;
    }
  }
  mouth = mouth && allowMouth;
  const res = { left: [], right: [], mouth: null };
  // Another street beyond: the run simply ends at `at`.
  if (at + dir >= 0 && at + dir < n && status[at + dir] === 'X') return res;
  const edge = (pick, m) => {
    const pts = [];
    let crossed = false;
    let prev = at;
    for (let s = at + dir, guard = 0; s >= 0 && s < n && guard < 60; s += dir, guard++) {
      const mp = m[prev];
      const ms = m[s];
      const cutP = mouth ? -L.mouthOverlap : mp.near ? mp.near.outer : 0;
      const cutS = mouth ? -L.mouthOverlap : ms.near ? ms.near.outer : 0;
      const fp = mp.m - cutP;
      const fs = ms.m - cutS;
      const P = pick(secs[prev]);
      const S = pick(secs[s]);
      if (fs < 0) {
        const t = fp === Infinity ? 0.5 : fp <= 0 ? 0 : fp / (fp - fs);
        pts.push(P[0] + t * (S[0] - P[0]), P[1] + t * (S[1] - P[1]), secs[prev].v + t * (secs[s].v - secs[prev].v));
        crossed = true;
        break;
      }
      pts.push(S[0], S[1], secs[s].v);
      prev = s;
    }
    return crossed ? pts : [];
  };
  res.left = edge((c) => [c.lx, c.lz], lm);
  res.right = edge((c) => [c.rx, c.rz], rm);
  if (!res.left.length || !res.right.length) {
    // An edge that never crossed: end both at the last kept section.
    res.left = [];
    res.right = [];
    mouth = false;
  }
  if (mouth) {
    // The kerb gap: where the street's edges cross the kerb line and the
    // pavement's outer edge, on the side of the road it joins.
    const ks = [];
    let side = 0;
    for (const pick of [(c) => [c.lx, c.lz], (c) => [c.rx, c.rz]]) {
      for (let s = at; s >= 0 && s < n; s += dir) {
        const P = pick(secs[s]);
        const near = mkNearest(cor, P[0], P[1]);
        if (!near) continue;
        if (near.d - near.w <= near.outer + 0.5) {
          ks.push(near.k);
          if (!side) side = near.side;
        }
        if (near.d - near.w < 0) break;
      }
    }
    const c0 = cm[at + dir] && cm[at + dir].near ? cm[at + dir].near : cm[at].near;
    if (c0) side = c0.side;
    if (ks.length && side) {
      res.mouth = { side, k0: Math.min.apply(null, ks) - L.gapPad, k1: Math.max.apply(null, ks) + L.gapPad };
    }
  }
  return res;
}

/** A network edge to draw: its resampled centre line and half-width, or null when out of range. */
function mkStreetCandidate(cor, e) {
  const L = MK_LIMITS;
  if (!e || !Array.isArray(e.geom) || e.geom.length < 4 || !Object.prototype.hasOwnProperty.call(MK_STREET_MARKED, e.cls)) return null;
  const pts0 = e.geom.map((v) => v / 10);
  // Range: any vertex within streetRange of a node; nearest, first and last node.
  let nk = null;
  let k0 = Infinity;
  let k1 = -Infinity;
  for (let i = 0; i < pts0.length; i += 2) {
    const n = mkNodeReach(cor, pts0[i], pts0[i + 1], L.streetRange);
    if (!n) continue;
    if (!nk || n.d < nk.d) nk = n;
    k0 = Math.min(k0, n.k0);
    k1 = Math.max(k1, n.k1);
  }
  if (!nk) return null;
  const lanes = Math.max(1, (e.lanesF || 0) + (e.lanesB || 0));
  const laneW = Number.isInteger(e.laneW) && e.laneW > 0 ? e.laneW / 10 : 3;
  let hw = (lanes * laneW) / 2;
  if (e.cls === 'service') hw = Math.min(hw, 2.5);
  hw = Math.max(1.5, Math.min(9, hw));
  return { e, pts: mkResample(pts0, L.streetStep), hw, k: nk.k, k0: Math.min(k0, nk.k), k1: Math.max(k1, nk.k) };
}

/** Grid of street centre segments: is (x, z) on a street's carriageway (other than `self` and `other`)? */
function mkStreetGrid(cands) {
  const cell = 16;
  const grid = new Map();
  cands.forEach((c, ci) => {
    const p = c.pts;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const r = c.hw + 0.5;
      const x0 = Math.floor((Math.min(p[i], p[i + 2]) - r) / cell);
      const x1 = Math.floor((Math.max(p[i], p[i + 2]) + r) / cell);
      const z0 = Math.floor((Math.min(p[i + 1], p[i + 3]) - r) / cell);
      const z1 = Math.floor((Math.max(p[i + 1], p[i + 3]) + r) / cell);
      for (let a = x0; a <= x1; a++) {
        for (let b = z0; b <= z1; b++) {
          const key = mkKey(a, b);
          let list = grid.get(key);
          if (!list) grid.set(key, (list = []));
          list.push(ci, i);
        }
      }
    }
  });
  return (x, z, self, other) => {
    const list = grid.get(mkKey(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return false;
    for (let n = 0; n < list.length; n += 2) {
      const c = cands[list[n]];
      if (c === self || c === other) continue;
      const p = c.pts;
      const i = list[n + 1];
      const dx = p[i + 2] - p[i];
      const dz = p[i + 3] - p[i + 1];
      const l2 = dx * dx + dz * dz;
      let u = l2 > 0 ? ((x - p[i]) * dx + (z - p[i + 1]) * dz) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      if (Math.hypot(p[i] + u * dx - x, p[i + 1] + u * dz - z) < c.hw + 0.25) return true;
    }
    return false;
  };
}

/** Ribbon pieces of one network edge (and its sidewalks). */
function mkPlanStreet(cor, cand, onStreet, stats) {
  const L = MK_LIMITS;
  const e = cand.e;
  const hw = cand.hw;
  const secs = mkSections(cand.pts, hw, 0);
  const pieces = mkCutRibbon(cor, secs, true, null);
  if (!pieces.length) return null;
  const marked = !!MK_STREET_MARKED[e.cls] && (e.oneway || (e.lanesF || 0) === (e.lanesB || 0));
  const lanes = Math.max(1, (e.lanesF || 0) + (e.lanesB || 0));
  const st = {
    id: e.id,
    cls: e.cls,
    name: e.name || null,
    hw,
    lanes,
    oneway: !!e.oneway,
    marked,
    pieces,
    walks: [],
    k: cand.k,
    k0: cand.k0,
    k1: cand.k1,
  };
  for (const p of pieces) stats.mouths += p.mouths.length;
  // Sidewalks beside streets that meet a kerbed road, cut where they cross
  // another street.
  if (MK_STREET_WALKS[e.cls]) {
    const kerbed = pieces.some((p) => p.mouths.length) || cor.outer[Math.max(0, Math.min(cor.nodes - 1, Math.round(cand.k)))] > 0;
    if (kerbed) {
      const blocked = (x, z) => onStreet(x, z, cand);
      for (const off of [-1, 1]) {
        const ws = mkSections(cand.pts, L.sideWalk / 2, off * (hw + L.sideWalk / 2));
        const wp = mkCutRibbon(cor, ws, false, blocked);
        for (const p of wp) st.walks.push({ side: off, left: p.left, right: p.right });
      }
    }
  }
  return st;
}

// --- kerb returns -------------------------------------------------------------------
//
// Where a side street leaves a kerbed road, the kerb turns the corner on an
// arc (a kerb return) instead of stopping square: an arc of radius R tangent
// to the road's kerb line (the carriageway edge) at T1 and to the street's
// edge at T2. Between the old square corner and the arc lies asphalt (the
// fill, reaching MK_LIMITS.mouthOverlap onto the carriageway like a mouth's
// ribbon); between the arc and the outer edges of the road's pavement and the
// street's sidewalk, a paved corner with the kerb face on the arc. The road's
// kerb kit stops at the road sample beyond T1 (kS), the fill and the corner
// running on along the kerb line to it, so the kit's gap ends on a sample.

/** Root of f in [a, b], f(a) and f(b) of opposite signs (Illinois regula falsi). */
function mkSolve(f, a, b, fa, fb) {
  let last = 0;
  for (let it = 0; it < 60; it++) {
    const c = (a * fb - b * fa) / (fb - fa);
    const fc = f(c);
    if (!(fc === fc)) return NaN;
    if (Math.abs(fc) < 1e-9 || Math.abs(b - a) < 1e-9) return c;
    if (fc * fb > 0) {
      b = c;
      fb = fc;
      if (last < 0) fa /= 2;
      last = -1;
    } else {
      a = c;
      fa = fc;
      if (last > 0) fb /= 2;
      last = 1;
    }
  }
  return (a + b) / 2;
}

/** Point of the road at fractional node k, `off` metres beyond the carriageway edge on `side`, and the road there. */
function mkKerbPoint(cor, k, side, off) {
  const m = k * MK_LIMITS.samples;
  let i = Math.floor(m);
  if (i < 0) i = 0;
  if (i > cor.samples - 2) i = cor.samples - 2;
  const t = Math.max(0, Math.min(1, m - i));
  const x = cor.sx[i] + t * (cor.sx[i + 1] - cor.sx[i]);
  const z = cor.sz[i] + t * (cor.sz[i + 1] - cor.sz[i]);
  let nx = cor.snx[i] + t * (cor.snx[i + 1] - cor.snx[i]);
  let nz = cor.snz[i] + t * (cor.snz[i + 1] - cor.snz[i]);
  const l = Math.hypot(nx, nz) || 1;
  nx /= l;
  nz /= l;
  const r = mkRoadAt(cor, k);
  const d = r.w + off;
  return { x: x + side * nx * d, z: z + side * nz * d, road: r };
}

/**
 * Kerb return of one corner of a side street's mouth (see above). o: {
 *   ex, ez    a point on the street's edge line
 *   dx, dz    unit direction of that edge, away from the road
 *   nx, nz    unit normal of the edge, away from the street (into the corner)
 *   side      the road side (-1 / +1) the street leaves from
 *   radius    R (m), more than the road's pavement and the street's sidewalk
 *   walk      the street's sidewalk width (m)
 *   overlap   how far the fill reaches onto the carriageway (m)
 *   refine    halvings that place a ray where an outer edge turns (40 if absent)
 * }
 * Returns null when no arc fits, else { kT, kS, x1, z1, x2, z2, cx, cz,
 * fill: { left, right }, walk: { side: -1, left, right, corner: true } }: kT the
 * fractional node of T1, kS the road sample where the kerb kit stops, T1 and
 * T2 the tangent points, C the arc's centre. The fill is a ribbon whose left
 * edge runs along the kerb line from kS to T1 and round the arc to T2; the
 * walk's right edge (the kerb face, side -1) is the same line, its left edge
 * the pavement's and the sidewalk's outer edges. Points are [x, z, v], v the
 * distance along the kerb.
 */
export function mkKerbReturn(cor, o) {
  const R = o.radius;
  const side = o.side;
  const ov = o.overlap;
  // Distance beyond the carriageway edge on the street's side (negative on it).
  const marginAt = (x, z) => {
    const near = mkNearest(cor, x, z);
    if (!near) return NaN;
    return near.side === side ? near.d - near.w : -near.d - near.w;
  };
  const latAt = (x, z) => (x - o.ex) * o.nx + (z - o.ez) * o.nz;
  // The centre: R from the street's edge, R beyond the carriageway edge.
  const centre = (t) => [o.ex + o.dx * t + o.nx * R, o.ez + o.dz * t + o.nz * R];
  const fC = (t) => {
    const c = centre(t);
    return marginAt(c[0], c[1]) - R;
  };
  let t0 = -2;
  let f0 = fC(t0);
  if (!(f0 < 0)) return null;
  let t1 = t0;
  let f1 = f0;
  while (f1 < 0 && t1 < 40) {
    t0 = t1;
    f0 = f1;
    t1 += 0.5;
    f1 = fC(t1);
    if (!(f1 === f1)) return null;
  }
  if (!(f1 >= 0)) return null;
  const tc = f1 === 0 ? t1 : mkSolve(fC, t0, t1, f0, f1);
  if (!(tc === tc)) return null;
  const [cx, cz] = centre(tc);
  const nearC = mkNearest(cor, cx, cz);
  if (!nearC || nearC.side !== side) return null;
  const dC = Math.hypot(cx - nearC.qx, cz - nearC.qz) || 1;
  const x1 = cx + ((nearC.qx - cx) * R) / dC;
  const z1 = cz + ((nearC.qz - cz) * R) / dC;
  const x2 = cx - o.nx * R;
  const z2 = cz - o.nz * R;
  const kT = nearC.k;
  const outerW = nearC.outer;
  if (!(R > outerW) || !(R > o.walk)) return null;
  // The kit stops at the road sample beyond T1, away from the street: the
  // corner lies toward +k when the edge's normal runs with the road.
  const S = MK_LIMITS.samples;
  const iq = Math.max(0, Math.min(cor.samples - 1, Math.round(kT * S)));
  const dirK = o.nx * cor.snz[iq] - o.nz * cor.snx[iq] > 0 ? 1 : -1;
  const vS = kT * S;
  const rS = Math.round(vS);
  const kS = (Math.abs(vS - rS) < 1e-3 ? rS : dirK > 0 ? Math.ceil(vS) : Math.floor(vS)) / S;
  // One ray from C through the arc point at angle phi: its point A, how far
  // beyond A the fill reaches (to the carriageway overlap or the street's
  // edge, whichever comes first) and how far toward C the corner's paving
  // reaches (out of the pavement and out of the sidewalk, whichever is later).
  const ray = (phi) => {
    const ux = Math.cos(phi);
    const uz = Math.sin(phi);
    const ax = cx + R * ux;
    const az = cz + R * uz;
    const lat = latAt(ax, az);
    const un = ux * o.nx + uz * o.nz;
    const se = un < -1e-9 ? Math.max(0, -lat / un) : Infinity;
    const top = Math.min(se, R + ov + 2);
    const g = (s) => marginAt(ax + s * ux, az + s * uz) + ov;
    const g0 = g(0);
    const gt = g(top);
    let sm = Infinity;
    if (g0 <= 0) sm = 0;
    else if (gt <= 0) sm = mkSolve(g, 0, top, g0, gt);
    const fillS = Math.min(se, sm);
    const h = (s) => marginAt(ax - s * ux, az - s * uz) - outerW;
    const h0 = h(0);
    const hR = h(R);
    const sk = h0 >= 0 ? 0 : hR > 0 ? mkSolve(h, 0, R, h0, hR) : R;
    const sw = lat >= o.walk ? 0 : -un > 1e-9 ? (o.walk - lat) / -un : R;
    const walkS = Math.min(R, Math.max(sk, sw));
    return { ax, az, ux, uz, fillS: fillS === Infinity ? 0 : fillS, walkS, fillE: se <= sm, walkK: sk >= sw };
  };
  const a1 = Math.atan2(z1 - cz, x1 - cx);
  let da = Math.atan2(z2 - cz, x2 - cx) - a1;
  if (da > Math.PI) da -= Math.PI * 2;
  if (da < -Math.PI) da += Math.PI * 2;
  const n = Math.max(6, Math.ceil((Math.abs(da) * R) / MK_LIMITS.returnStep));
  const phis = [];
  for (let i = 0; i <= n; i++) phis.push(a1 + (da * i) / n);
  let rays = phis.map(ray);
  if (rays.some((r) => !(r.fillS === r.fillS) || !(r.walkS === r.walkS))) return null;
  // Where the outer edges turn a corner between two rays, a ray through it.
  const extra = [];
  for (let i = 0; i < n; i++) {
    for (const key of ['fillE', 'walkK']) {
      if (rays[i][key] === rays[i + 1][key]) continue;
      let lo = phis[i];
      let hi = phis[i + 1];
      for (let it = 0, top = o.refine || 40; it < top; it++) {
        const mid = (lo + hi) / 2;
        if (ray(mid)[key] === rays[i][key]) lo = mid;
        else hi = mid;
      }
      extra.push((lo + hi) / 2);
    }
  }
  if (extra.length) {
    const all = phis.concat(extra);
    all.sort((p, q) => (da > 0 ? p - q : q - p));
    rays = all.map(ray);
  }
  const fl = [];
  const fr = [];
  const wl = [];
  const wr = [];
  let v = 0;
  let px = null;
  let pz = null;
  const add = (ix, iz, fx, fz, wx, wz) => {
    if (px !== null) v += Math.hypot(ix - px, iz - pz);
    px = ix;
    pz = iz;
    fl.push(ix, iz, v);
    fr.push(fx, fz, v);
    wr.push(ix, iz, v);
    wl.push(wx, wz, v);
  };
  // Along the kerb from the kit's end to T1 (none when T1 is on a sample).
  if (Math.abs(kS - kT) > 1e-6) {
    const k = mkKerbPoint(cor, kS, side, 0);
    const f = mkKerbPoint(cor, kS, side, -ov);
    const w = mkKerbPoint(cor, kS, side, k.road.outer);
    add(k.x, k.z, f.x, f.z, w.x, w.z);
  }
  for (const r of rays) {
    add(r.ax, r.az, r.ax + r.fillS * r.ux, r.az + r.fillS * r.uz, r.ax - r.walkS * r.ux, r.az - r.walkS * r.uz);
  }
  return {
    kT,
    kS,
    dir: dirK,
    x1,
    z1,
    x2,
    z2,
    cx,
    cz,
    fill: { left: fl, right: fr },
    walk: { side: -1, left: wl, right: wr, corner: true },
  };
}

/** Polyline [x, z, v, ...] without its points before the line through (x, z) across unit d, near it; null if it never crosses. */
function mkClipStart(list, x, z, dx, dz, reach) {
  const n = list.length / 3;
  const ahead = (i) => (list[3 * i] - x) * dx + (list[3 * i + 1] - z) * dz;
  const near = (i) => Math.hypot(list[3 * i] - x, list[3 * i + 1] - z) < reach;
  let i0 = 0;
  while (i0 < n && near(i0) && ahead(i0) < 0) i0++;
  if (i0 === 0) return list.slice();
  if (i0 >= n) return null;
  const a = ahead(i0 - 1);
  const b = ahead(i0);
  const t = a === b ? 0 : a / (a - b);
  const p = 3 * (i0 - 1);
  const q = 3 * i0;
  const out = [list[p] + t * (list[q] - list[p]), list[p + 1] + t * (list[q + 1] - list[p + 1]), list[p + 2] + t * (list[q + 2] - list[p + 2])];
  return out.concat(list.slice(q));
}

/** The same at the polyline's end. */
function mkClipEnd(list, x, z, dx, dz, reach) {
  const rev = [];
  for (let i = list.length - 3; i >= 0; i -= 3) rev.push(list[i], list[i + 1], list[i + 2]);
  const c = mkClipStart(rev, x, z, dx, dz, reach);
  if (!c) return null;
  const out = [];
  for (let i = c.length - 3; i >= 0; i -= 3) out.push(c[i], c[i + 1], c[i + 2]);
  return out;
}

/** Middle of walk w's end at a mouth: its edges' first points at a head, last at a tail. */
function mkWalkEnd(w, head) {
  const a = head ? 0 : w.left.length - 3;
  const b = head ? 0 : w.right.length - 3;
  return [(w.left[a] + w.right[b]) / 2, (w.left[a + 1] + w.right[b + 1]) / 2];
}

/** True when the paved corner w (mkKerbReturn's walk) reaches onto a carriageway `blocked` reports. */
function mkCornerBlocked(w, blocked) {
  const n = Math.min(w.left.length, w.right.length);
  for (let i = 0; i < n; i += 3) {
    for (const t of [0.05, 0.5, 0.95]) {
      if (blocked(w.right[i] + t * (w.left[i] - w.right[i]), w.right[i + 1] + t * (w.left[i + 1] - w.right[i + 1]))) return true;
    }
  }
  return false;
}

/** Quads [x0, z0, x1, z1, x2, z2, x3, z3] of a ribbon, its edges paired as mesh.js pairs them. */
function mkRibbonQuads(a, b, out) {
  const na = a.length / 3;
  const nb = b.length / 3;
  const n = Math.max(na, nb);
  for (let i = 0; i + 1 < n; i++) {
    const i0 = 3 * Math.min(i, na - 1);
    const i1 = 3 * Math.min(i + 1, na - 1);
    const j0 = 3 * Math.min(i, nb - 1);
    const j1 = 3 * Math.min(i + 1, nb - 1);
    out.push([a[i0], a[i0 + 1], b[j0], b[j0 + 1], b[j1], b[j1 + 1], a[i1], a[i1 + 1]]);
  }
  return out;
}

/** Quads of a corner (mkKerbReturn's): its fill and its paved corner. */
function mkCornerQuads(r) {
  return mkRibbonQuads(r.walk.right, r.walk.left, mkRibbonQuads(r.fill.left, r.fill.right, []));
}

/** Points inside a corner's quads (a quarter, a half and three quarters across each), for overlap tests. */
function mkCornerPoints(quads) {
  const out = [];
  for (const q of quads) {
    // Middle of the edge on the arc's side (points 0, 3) and of the far edge (1, 2).
    const ax = (q[0] + q[6]) / 2;
    const az = (q[1] + q[7]) / 2;
    const bx = (q[2] + q[4]) / 2;
    const bz = (q[3] + q[5]) / 2;
    for (const t of [0.25, 0.5, 0.75]) out.push(ax + t * (bx - ax), az + t * (bz - az));
  }
  return out;
}

function mkInQuad(q, x, z) {
  let c = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = q[2 * i];
    const zi = q[2 * i + 1];
    const xj = q[2 * j];
    const zj = q[2 * j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/**
 * Ground taken, on a grid of quads (mkRibbonQuads'): overlaps(qs, owner,
 * other) is true when quads qs and quads an owner other than those two added
 * cover the same ground; add(qs, owner) takes them in.
 */
function mkCornerRegistry() {
  const cell = 8;
  const quads = new Map();
  const points = new Map();
  const put = (map, x, z, v) => {
    const key = mkKey(Math.floor(x / cell), Math.floor(z / cell));
    let list = map.get(key);
    if (!list) map.set(key, (list = []));
    list.push(v);
  };
  const cells = (q, fn) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      x0 = Math.min(x0, q[i]);
      x1 = Math.max(x1, q[i]);
      z0 = Math.min(z0, q[i + 1]);
      z1 = Math.max(z1, q[i + 1]);
    }
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
      for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) fn(mkKey(i, j));
    }
  };
  return {
    overlaps(qs, owner, other) {
      const ps = mkCornerPoints(qs);
      const foreign = (e) => e.owner !== owner && e.owner !== other;
      for (let i = 0; i < ps.length; i += 2) {
        const list = quads.get(mkKey(Math.floor(ps[i] / cell), Math.floor(ps[i + 1] / cell)));
        if (list && list.some((e) => foreign(e) && mkInQuad(e.q, ps[i], ps[i + 1]))) return true;
      }
      for (const q of qs) {
        let hit = false;
        cells(q, (key) => {
          const list = points.get(key);
          if (!hit && list) hit = list.some((e) => foreign(e) && mkInQuad(q, e.x, e.z));
        });
        if (hit) return true;
      }
      return false;
    },
    /** True when (x, z) lies in a quad of an owner other than `owner` and `other`. */
    covers(x, z, owner, other) {
      const list = quads.get(mkKey(Math.floor(x / cell), Math.floor(z / cell)));
      return !!list && list.some((e) => e.owner !== owner && e.owner !== other && mkInQuad(e.q, x, z));
    },
    add(qs, owner) {
      for (const q of qs) cells(q, (key) => {
        let list = quads.get(key);
        if (!list) quads.set(key, (list = []));
        list.push({ q, owner });
      });
      const ps = mkCornerPoints(qs);
      for (let i = 0; i < ps.length; i += 2) put(points, ps[i], ps[i + 1], { x: ps[i], z: ps[i + 1], owner });
    },
  };
}

/** Distance (m) from (x, z) to the polyline pts ([[x, z], ...]). */
function mkOffLine(pts, x, z) {
  let best = Infinity;
  for (let j = 0; j + 1 < pts.length; j++) {
    const ax = pts[j][0];
    const az = pts[j][1];
    const dx = pts[j + 1][0] - ax;
    const dz = pts[j + 1][1] - az;
    const l2 = dx * dx + dz * dz;
    let u = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const d = Math.hypot(ax + u * dx - x, az + u * dz - z);
    if (d < best) best = d;
  }
  return best;
}

/** Point of the polyline pts at arc length s from its start (its end, past it). */
function mkAlongLine(pts, s) {
  let left = s;
  for (let j = 0; j + 1 < pts.length; j++) {
    const l = Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
    if (l >= left && l > 0) {
      const t = left / l;
      return [pts[j][0] + t * (pts[j + 1][0] - pts[j][0]), pts[j][1] + t * (pts[j + 1][1] - pts[j][1])];
    }
    left -= l;
  }
  return pts[pts.length - 1];
}

/**
 * Where a kerb return ends inside the road's pavement (a street leaving at a
 * slant, on its obtuse side), its paved corner runs on along the street's
 * edge beyond T2, one cross-section every MK_LIMITS.returnStep metres from the
 * edge into the corner, as long as a sidewalk `walk` wide would not reach out
 * of the pavement. Sets r.sx, r.sz (where the street's sidewalk is to start,
 * on its edge) and r.snx, r.snz (the unit normal there, into the corner).
 * False when the pavement's outer edge is not found.
 */
function mkExtendCorner(cor, r, side, walk) {
  const R = Math.hypot(r.cx - r.x2, r.cz - r.z2) || 1;
  const nx = (r.cx - r.x2) / R;
  const nz = (r.cz - r.z2) / R;
  r.sx = r.x2;
  r.sz = r.z2;
  r.snx = nx;
  r.snz = nz;
  // How far from (px, pz) into the corner the pavement reaches.
  const exitAt = (px, pz) => {
    const g = (t) => {
      const near = mkNearest(cor, px + nx * t, pz + nz * t);
      if (!near) return NaN;
      return (near.side === side ? near.d - near.w : -near.d - near.w) - near.outer;
    };
    const g0 = g(0);
    if (!(g0 === g0)) return NaN;
    if (g0 >= 0) return 0;
    const top = 12;
    const gt = g(top);
    if (!(gt > 0)) return NaN;
    return mkSolve(g, 0, top, g0, gt);
  };
  let sk = exitAt(r.x2, r.z2);
  if (!(sk === sk)) return false;
  const wl = r.walk.left;
  const wr = r.walk.right;
  let v = wl[wl.length - 1];
  for (let s = MK_LIMITS.returnStep; sk > walk + 1e-6; s += MK_LIMITS.returnStep) {
    if (s > 20) return false;
    const px = r.x2 + r.ux * s;
    const pz = r.z2 + r.uz * s;
    sk = exitAt(px, pz);
    if (!(sk === sk)) return false;
    const len = Math.max(sk, walk);
    v += MK_LIMITS.returnStep;
    wr.push(px, pz, v);
    wl.push(px + nx * len, pz + nz * len, v);
    r.sx = px;
    r.sz = pz;
  }
  return true;
}

/** Angle (radians) a kerb return's arc turns through, from T1 to T2. */
function mkReturnTurn(r) {
  let a = Math.atan2(r.z2 - r.cz, r.x2 - r.cx) - Math.atan2(r.z1 - r.cz, r.x1 - r.cx);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return Math.abs(a);
}

/**
 * Kerb returns at every mouth of street st (mkPlanStreet's). Each corner
 * takes the first radius of `radii` (largest first) whose arc fits, whose
 * paved corner stays off every other street's ribbons as drawn (`ribbons`,
 * a mkCornerRegistry by street id; absent, its carriageway, `blocked(x, z)`),
 * whose fill and paved corner stay off every other street's sidewalks
 * (`walks`, a mkCornerRegistry of the plan's streets' sidewalks, by street
 * id) and which covers no ground another mouth's corner covers (`taken`, a
 * mkCornerRegistry shared by the plan's streets); a corner none fits stays
 * square, counted in `square` by reason: `short` (the street's edges run
 * under 4 m past the mouth), `arc` (no arc fits: the corner's centre is not
 * found along the edge, as at the road's first node), `acute` (the arc would
 * turn more than MK_LIMITS.returnTurn: the street meets the road at a sharp
 * angle on that side, and the return would run far along both), `bent` (the
 * street bends so near the road that T2 stays more than MK_LIMITS.returnFit
 * off its edge, even on an edge line aimed at the edge's point as far out as
 * T2), `blocked`
 * (every arc that fits would reach onto another street or its sidewalk, as
 * between two streets that leave the road side by side), `crowded` (every arc that fits
 * would cover another mouth's corner). The kerb gap runs to a returned corner's kS, and as before (the
 * edge's crossing and MK_LIMITS.gapPad) at a square one. The fills join the
 * street's pieces (marked corner: true) and the corners its walks, and its
 * sidewalks start at T2. A street without sidewalks of its own gets corners
 * as wide as the road's pavement only (none where the road has none: the
 * fill alone), and so does a corner that no sidewalk of the street's own
 * joins (one another street cut back). A sidewalk is run on to a corner
 * unless that would cross another street's ribbon (`ribbons`; absent,
 * `blocked`). Every mouth goes into `mouths` with its returned corners
 * ({ st, p, m, head, left, right }, left and right { kS, dir } or null), for
 * mkSquareCorners. Returns the number of corners added.
 */
function mkStreetReturns(cor, st, radii, blocked, walks, taken, square, mouths, ribbons) {
  const L = MK_LIMITS;
  let added = 0;
  const reach = radii[0] + L.sideWalk + 8;
  const walkW = MK_STREET_WALKS[st.cls] ? L.sideWalk : 0;
  const fills = [];
  const corners = [];
  const fail = (why, n) => {
    square[why] = (square[why] || 0) + n;
  };
  for (const p of st.pieces) {
    for (const m of p.mouths) {
      const head = m.end === 'head';
      const pick = (list, j) => {
        const n = list.length / 3;
        const i = head ? Math.min(j, n - 1) : Math.max(0, n - 1 - j);
        return [list[3 * i], list[3 * i + 1]];
      };
      // Each edge's end on the carriageway, and its direction away from the road.
      const el = pick(p.left, 0);
      const er = pick(p.right, 0);
      const dirOf = (list, e) => {
        for (let j = 1; j < list.length / 3; j++) {
          const q = pick(list, j);
          const l = Math.hypot(q[0] - e[0], q[1] - e[1]);
          if (l >= 4) return [(q[0] - e[0]) / l, (q[1] - e[1]) / l];
        }
        return null;
      };
      const dl = dirOf(p.left, el);
      const dr = dirOf(p.right, er);
      const rec = { st, p, m, head, left: null, right: null };
      if (mouths) mouths.push(rec);
      if (!dl || !dr) {
        fail('short', 2);
        continue;
      }
      let dx = dl[0] + dr[0];
      let dz = dl[1] + dr[1];
      const dlen = Math.hypot(dx, dz) || 1;
      dx /= dlen;
      dz /= dlen;
      // Normal of the left edge away from the street: from the right edge, across d.
      let nx = el[0] - er[0];
      let nz = el[1] - er[1];
      const along = nx * dx + nz * dz;
      nx -= along * dx;
      nz -= along * dz;
      const nlen = Math.hypot(nx, nz);
      if (!(nlen > 1e-6)) {
        fail('short', 2);
        continue;
      }
      nx /= nlen;
      nz /= nlen;
      const owner = st.id + ':' + m.end + ':' + m.side;
      // Does a sidewalk of the street's own take over from the corner on walk
      // side ws (-1: the street's left) at edge end e? Its end at this mouth
      // lies within `reach` of e, not behind the mouth, on the mouth's side
      // of the road. Without one (none, or one another street cut back), the
      // corner runs on to the pavement's outer edge rather than stopping
      // where a sidewalk walkW wide would take over, which would leave the
      // pavement beyond S bare.
      const joins = (ws, e) =>
        walkW > 0 &&
        st.walks.some((w) => {
          if ((w.side < 0) !== (ws < 0)) return false;
          const we = mkWalkEnd(w, head);
          if (Math.hypot(we[0] - e[0], we[1] - e[1]) >= reach || (we[0] - e[0]) * dx + (we[1] - e[1]) * dz < -1) return false;
          const near = mkNearest(cor, we[0], we[1]);
          return !!near && near.side === m.side;
        });
      // Each edge as a polyline from its end on the carriageway.
      const lineOf = (list) => {
        const out = [];
        for (let j = 0; j < list.length / 3; j++) out.push(pick(list, j));
        return out;
      };
      const corner = (ex, ez, cnx, cnz, line, wW) => {
        let why = 'arc';
        for (const R of radii) {
          const make = (ux, uz, vx, vz) => {
            const r = mkKerbReturn(cor, { ex, ez, dx: ux, dz: uz, nx: vx, nz: vz, side: m.side, radius: R, walk: wW, overlap: L.mouthOverlap, refine: L.returnRefine });
            if (r) {
              r.ux = ux;
              r.uz = uz;
              r.vx = vx;
              r.vz = vz;
              if (!mkExtendCorner(cor, r, m.side, wW)) return null;
            }
            return r;
          };
          let r = make(dx, dz, cnx, cnz);
          // T2 off the street's real edge (by more than 1 cm: the street bends
          // near the road, or its two edges leave the road at different
          // angles): aim the edge line at the edge's point as far from its end
          // as T2 is, and try again.
          if (r && mkOffLine(line, r.x2, r.z2) > 0.01) {
            const q = mkAlongLine(line, Math.hypot(r.x2 - ex, r.z2 - ez));
            const l = Math.hypot(q[0] - ex, q[1] - ez);
            r = null;
            if (l > 1e-6) {
              const ux = (q[0] - ex) / l;
              const uz = (q[1] - ez) / l;
              const sg = -uz * cnx + ux * cnz < 0 ? -1 : 1;
              r = make(ux, uz, -uz * sg, ux * sg);
              if (r && mkOffLine(line, r.x2, r.z2) > L.returnFit) r = null;
            }
            if (!r) {
              if (why === 'arc') why = 'bent';
              continue;
            }
          }
          if (!r) continue;
          // The turn is the angle between road and street, whatever the radius.
          if (mkReturnTurn(r) > (L.returnTurn * Math.PI) / 180) {
            why = 'acute';
            break;
          }
          // Another street as drawn (`ribbons`), or else its carriageway: a
          // centre line's width flags corners beside a parallel carriageway
          // that mkCutRibbon has cut back to the pavement's edge.
          if (ribbons ? ribbons.overlaps(mkRibbonQuads(r.walk.right, r.walk.left, []), st.id) || mkCornerBlocked(r.walk, (x, z) => ribbons.covers(x, z, st.id)) : blocked && mkCornerBlocked(r.walk, blocked)) {
            why = 'blocked';
            continue;
          }
          const qs = mkCornerQuads(r);
          if (walks && walks.overlaps(qs, st.id)) {
            why = 'blocked';
            continue;
          }
          if (taken && taken.overlaps(qs, owner)) {
            if (why !== 'blocked') why = 'crowded';
            continue;
          }
          if (taken) taken.add(qs, owner);
          return r;
        }
        fail(why, 1);
        return null;
      };
      const linel = lineOf(p.left);
      const liner = lineOf(p.right);
      const rl = corner(el[0], el[1], nx, nz, linel, joins(-1, el) ? walkW : 0);
      const rr = corner(er[0], er[1], -nx, -nz, liner, joins(1, er) ? walkW : 0);
      if (rl) rec.left = { kS: rl.kS, dir: rl.dir };
      if (rr) rec.right = { kS: rr.kS, dir: rr.dir };
      if (!rl && !rr) continue;
      // The street's edge from its end to S becomes the corner's edge line
      // where it strays from it by more than 1 mm (a street that bends, or an
      // edge mkCutRibbon narrowed into the pavement), so the ribbon and the
      // fill meet along one line, with no ground between them.
      const straighten = (list, r, line) => {
        const n = list.length / 3;
        const ex = line[0][0];
        const ez = line[0][1];
        const sl = (r.sx - ex) * r.ux + (r.sz - ez) * r.uz;
        let dev = mkOffLine(line, r.sx, r.sz);
        let j = 1;
        for (; j < n; j++) {
          const q = line[j];
          if ((q[0] - ex) * r.ux + (q[1] - ez) * r.uz >= sl) break;
          dev = Math.max(dev, Math.abs((q[0] - ex) * r.vx + (q[1] - ez) * r.vz));
        }
        if (!(dev > 1e-3) || j >= n) return list;
        const pts = [];
        for (let i = 0; i < n; i++) pts.push([list[3 * i], list[3 * i + 1], list[3 * i + 2]]);
        if (!head) pts.reverse();
        const e = pts[0];
        const ds = Math.hypot(r.sx - e[0], r.sz - e[1]);
        const out = [e, [r.sx, r.sz, e[2] + (head ? ds : -ds)]].concat(pts.slice(j));
        if (!head) out.reverse();
        const flat = [];
        for (const q of out) flat.push(q[0], q[1], q[2]);
        return flat;
      };
      if (rl) p.left = straighten(p.left, rl, linel);
      if (rr) p.right = straighten(p.right, rr, liner);
      // The street's sidewalks start where the corner ends (S: T2, or where
      // mkExtendCorner stopped; walk side -1 is on the street's left). A walk
      // whose end at this mouth lies near the corner, on this side of the road
      // (a street that crosses the road has walks on both) and at most
      // MK_LIMITS.returnJoin beyond S's line has each edge cut at that line
      // (a walk wholly short of it lies under the corner and is dropped), and
      // an edge that stops short of the line run on to the corner's end
      // section (as at a slant, where it stops at the pavement's outer edge),
      // unless that would cross another street. Its edges may keep different
      // numbers of points, as a cut ribbon's do (mesh.js pairs them).
      const clipped = [];
      for (const w of st.walks) {
        const r = w.side < 0 ? rl : rr;
        const e = r ? mkWalkEnd(w, head) : null;
        const ahead = r ? (e[0] - r.sx) * r.ux + (e[1] - r.sz) * r.uz : 0;
        const near = r && ahead <= L.returnJoin && Math.hypot(e[0] - r.sx, e[1] - r.sz) < reach ? mkNearest(cor, e[0], e[1]) : null;
        if (!near || near.side !== m.side) {
          clipped.push(w);
          continue;
        }
        const clip = head ? mkClipStart : mkClipEnd;
        const left = clip(w.left, r.sx, r.sz, r.ux, r.uz, Infinity);
        const right = clip(w.right, r.sx, r.sz, r.ux, r.uz, Infinity);
        if (!left || !right) continue;
        // The street lies on the walk's right when the walk is on its left.
        const inner = w.side < 0 ? right : left;
        const outer = w.side < 0 ? left : right;
        // Where mkCutRibbon narrowed the inner edge to the pavement's outer
        // edge, its last points lie off the street's edge: it runs on to S
        // from its last point on that edge instead.
        while (inner.length > 6) {
          const i = head ? 0 : inner.length - 3;
          const e = mkEdgeMargin(cor, inner[i], inner[i + 1]);
          if (!e.near || Math.abs(e.m - e.near.outer) >= 1e-3) break;
          if (head) inner.splice(0, 3);
          else inner.splice(inner.length - 3, 3);
        }
        const endOf = (list) => (head ? [list[0], list[1]] : [list[list.length - 3], list[list.length - 2]]);
        const fi = endOf(inner);
        const fo = endOf(outer);
        const si = [r.sx, r.sz];
        const so = [r.sx + r.snx * walkW, r.sz + r.snz * walkW];
        const lead = (list, p, from) => {
          if (Math.hypot(p[0] - from[0], p[1] - from[1]) < 0.05) return;
          if (head) list.unshift(p[0], p[1], list[2] - Math.hypot(p[0] - list[0], p[1] - list[1]));
          else list.push(p[0], p[1], list[list.length - 1] + Math.hypot(p[0] - list[list.length - 3], p[1] - list[list.length - 2]));
        };
        // Another street as drawn (`ribbons`), or else its carriageway.
        const lq = [si[0], si[1], fi[0], fi[1], fo[0], fo[1], so[0], so[1]];
        let cross = false;
        if (ribbons) cross = ribbons.overlaps([lq], st.id);
        else {
          const pts = mkCornerPoints([lq]);
          for (let i = 0; i < pts.length && blocked && !cross; i += 2) cross = blocked(pts[i], pts[i + 1]);
        }
        if (!cross) {
          lead(inner, si, fi);
          lead(outer, so, fo);
        }
        if (left.length >= 6 && right.length >= 6) clipped.push({ side: w.side, left, right });
      }
      st.walks = clipped;
      // The gap ends at each returned corner's kS, on the side its corner lies.
      if (rl && rr) {
        m.k0 = Math.min(rl.kS, rr.kS);
        m.k1 = Math.max(rl.kS, rr.kS);
      } else {
        const r = rl || rr;
        if (r.dir > 0) m.k1 = r.kS;
        else m.k0 = r.kS;
        if (m.k1 < m.k0) {
          const t = m.k0;
          m.k0 = m.k1;
          m.k1 = t;
        }
      }
      for (const r of [rl, rr]) {
        if (!r) continue;
        fills.push({ left: r.fill.left, right: r.fill.right, mouths: [], corner: true });
        // A corner with no paving (no pavement, no sidewalk) is the fill alone.
        let wide = false;
        for (let i = 0; i < r.walk.left.length && !wide; i += 3) wide = Math.hypot(r.walk.left[i] - r.walk.right[i], r.walk.left[i + 1] - r.walk.right[i + 1]) > 0.05;
        if (wide) corners.push(r.walk);
        added += 1;
      }
    }
  }
  for (const f of fills) st.pieces.push(f);
  for (const w of corners) st.walks.push(w);
  return added;
}

// --- square corners -------------------------------------------------------------
//
// A corner that gets no kerb return keeps the street's square edge, but the
// road's pavement is paved up to it all the same. The kerb kit stops at the
// first road sample beyond the street's edge (as it stops at a return's kS),
// and a paved piece fills the pavement between that sample and the edge,
// with its kerb face along the edge and the kerb line. Where another mouth's
// corner lies before that sample, the piece runs to it instead: to a return's
// kS, or, between two square corners, from one street's edge to the other's.

/**
 * The chord of a street's edge across the road's pavement at a mouth. list:
 * an edge of the street's ribbon (its end E on the carriageway, first at a
 * head, last at a tail); side: the road side. The edge counts as straight
 * from E to its first point Q beyond the pavement (mkCutRibbon may have
 * narrowed the points between to the pavement's outer edge). Returns null
 * when no such point lies within MK_LIMITS.squareReach of E, { open: true }
 * where the road has no pavement there, else { A, B, kA, kB, outer, dev, q }:
 * A on the kerb line, B on the pavement's outer edge, outer the pavement's
 * width (NaN when it changes between A and B), q the index of Q counted from
 * E, dev the farthest a point between E and Q lies off the chord (of those
 * not narrowed).
 */
function mkSquareChord(cor, list, head, side) {
  const L = MK_LIMITS;
  const n = list.length / 3;
  const pt = (j) => {
    const i = head ? j : n - 1 - j;
    return [list[3 * i], list[3 * i + 1]];
  };
  const E = pt(0);
  let q = -1;
  for (let j = 1; j < n; j++) {
    const P = pt(j);
    if (Math.hypot(P[0] - E[0], P[1] - E[1]) > L.squareReach) break;
    const e = mkEdgeMargin(cor, P[0], P[1]);
    if (!e.near || e.near.side !== side) break;
    if (e.m >= e.near.outer + 1e-3) {
      q = j;
      break;
    }
  }
  if (q < 0) return null;
  const Q = pt(q);
  const dx = Q[0] - E[0];
  const dz = Q[1] - E[1];
  const at = (t) => mkEdgeMargin(cor, E[0] + t * dx, E[1] + t * dz);
  const solve = (fn, a, b) => {
    const fa = fn(a);
    const fb = fn(b);
    if (!(fa < 0) || !(fb >= 0)) return NaN;
    return fb === 0 ? b : mkSolve(fn, a, b, fa, fb);
  };
  const tA = solve((t) => {
    const e = at(t);
    return e.near ? e.m : NaN;
  }, 0, 1);
  if (!(tA === tA)) return null;
  const nA = at(tA).near;
  if (!(nA.outer > 0)) return { open: true };
  const tB = solve((t) => {
    const e = at(t);
    return e.near ? e.m - e.near.outer : NaN;
  }, tA, 1);
  if (!(tB === tB)) return null;
  const nB = at(tB).near;
  let dev = 0;
  for (let j = 1; j < q; j++) {
    const P = pt(j);
    const e = mkEdgeMargin(cor, P[0], P[1]);
    if (e.near && Math.abs(e.m - e.near.outer) < 1e-3) continue;
    const l = Math.hypot(dx, dz) || 1;
    dev = Math.max(dev, Math.abs(((P[0] - E[0]) * dz - (P[1] - E[1]) * dx) / l));
  }
  return {
    A: [E[0] + tA * dx, E[1] + tA * dz],
    B: [E[0] + tB * dx, E[1] + tB * dz],
    kA: nA.k,
    kB: nB.k,
    outer: nA.outer === nB.outer ? nA.outer : NaN,
    dev,
    q,
  };
}

/** Edge list with its points between E and Q (mkSquareChord's) replaced by A and B, on the chord. */
function mkSetChord(list, head, ch) {
  const n = list.length / 3;
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([list[3 * i], list[3 * i + 1], list[3 * i + 2]]);
  if (!head) pts.reverse();
  const e = pts[0];
  const out = [e];
  for (const P of [ch.A, ch.B]) {
    const last = out[out.length - 1];
    if (Math.hypot(P[0] - last[0], P[1] - last[1]) < 1e-6) continue;
    const ds = Math.hypot(P[0] - e[0], P[1] - e[1]);
    out.push([P[0], P[1], e[2] + (head ? ds : -ds)]);
  }
  const rest = pts.slice(ch.q);
  if (rest.length && Math.hypot(rest[0][0] - out[out.length - 1][0], rest[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  const all = out.concat(rest);
  if (!head) all.reverse();
  const flat = [];
  for (const P of all) flat.push(P[0], P[1], P[2]);
  return flat;
}

/**
 * Pave the square corners of the plan's mouths (mkStreetReturns' records):
 * on a road with a pavement, each corner without a return gets a paved piece
 * from its street's edge to the kit's end (the first road sample beyond the
 * edge), to a facing return's kS, or to a facing square corner's edge (one
 * piece for both); the street's edge is straightened to its chord across the
 * pavement, and the mouth's gap ends at that sample. A piece is a walk
 * (side -1, corner: true, square: true): its right edge, the kerb face, runs
 * up the street's edge, along the kerb line and (between two streets) up the
 * other street's edge; its left edge is one point on the pavement's outer
 * edge, repeated, so it is a fan of triangles from there; caps: a skirt across
 * each end that does not meet the kit. A corner that stays unpaved is counted
 * in `unpaved` by reason: `open` (the road has no pavement there, so
 * nothing to pave), `end` (the street meets the road beside the
 * corridor's first or last node), `reach` (its edge does not leave the pavement
 * within MK_LIMITS.squareReach), `bent` (the edge strays more than
 * MK_LIMITS.squareBend from its chord), `zone` (the pavement changes width
 * under the piece), `blocked` (the piece would reach onto another street's
 * ribbon or sidewalk: `ribbons` and `walks`, mkCornerRegistry's of the
 * streets as drawn, by street id) or `crowded` (onto another corner).
 * Returns the number of corners paved.
 */
function mkSquareCorners(cor, mouths, ribbons, walks, taken, unpaved) {
  const L = MK_LIMITS;
  const S = L.samples;
  const fail = (why, n) => {
    unpaved[why] = (unpaved[why] || 0) + (n || 1);
  };
  const bySide = new Map([[-1, []], [1, []]]);
  for (const rec of mouths) {
    const { p, m, head } = rec;
    const endK = {};
    for (const key of ['left', 'right']) {
      const list = p[key];
      const i = head ? 0 : list.length / 3 - 1;
      const near = mkNearest(cor, list[3 * i], list[3 * i + 1]);
      endK[key] = near ? near.k : NaN;
    }
    if (!(endK.left === endK.left) || !(endK.right === endK.right) || endK.left === endK.right) {
      // Both edges end beside the corridor's first or last node (or out of its reach).
      for (const key of ['left', 'right']) if (!rec[key]) fail('end');
      continue;
    }
    for (const key of ['left', 'right']) {
      const other = key === 'left' ? 'right' : 'left';
      const e = { rec, key, side: m.side, dir: endK[key] > endK[other] ? 1 : -1, kind: 'ret', done: false };
      if (rec[key]) {
        e.kS = rec[key].kS;
      } else {
        const ch = mkSquareChord(cor, p[key], head, m.side);
        if (!ch) {
          e.kind = 'none';
          fail('reach');
        } else if (ch.open) {
          e.kind = 'open';
          fail('open');
        } else {
          e.kind = 'sq';
          e.ch = ch;
          // The chord's end farthest from the street, and the first sample beyond it:
          // the kit's segment ends on that sample's normal line, and outside a bend
          // every point of a wedge there has the sample as its nearest road point,
          // so step on while A or B lies past that line.
          e.c = e.dir > 0 ? Math.max(ch.kA, ch.kB) : Math.min(ch.kA, ch.kB);
          let j = e.dir > 0 ? Math.ceil(e.c * S - 1e-6) : Math.floor(e.c * S + 1e-6);
          const past = (P) => e.dir * ((P[0] - cor.sx[j]) * cor.snz[j] - (P[1] - cor.sz[j]) * cor.snx[j]) > 1e-9;
          while (j > 0 && j < cor.samples - 1 && (past(ch.A) || past(ch.B))) j += e.dir;
          e.s = j / S;
        }
      }
      bySide.get(m.side).push(e);
    }
  }
  let paved = 0;
  const kerbAt = (k, side, off) => {
    const q = mkKerbPoint(cor, k, side, off);
    return [q.x, q.z];
  };
  for (const [side, list] of bySide) {
    for (const e of list) {
      if (e.kind !== 'sq' || e.done) continue;
      const d = e.dir;
      const ch = e.ch;
      // The nearest corner of another mouth that faces this one, up to e.s.
      let f = null;
      let fb = 0;
      let best = Infinity;
      for (const g of list) {
        if (g.rec === e.rec || g.dir !== -d || (g.kind !== 'ret' && g.kind !== 'sq')) continue;
        const b = g.kind === 'ret' ? g.kS : g.c;
        const ahead = d * (b - e.c);
        if (ahead < -0.05 || d * (b - e.s) > 1e-6) continue;
        if (ahead < best) {
          best = ahead;
          f = g;
          fb = b;
        }
      }
      const two = f && f.kind === 'sq' && !f.done ? f : null;
      if (f && f.kind === 'sq' && f.done) {
        fail('crowded');
        continue;
      }
      if (!(ch.outer > 0) || (two && !(two.ch.outer === ch.outer))) {
        fail('zone', two ? 2 : 1);
        continue;
      }
      if (ch.dev > L.squareBend || (two && two.ch.dev > L.squareBend)) {
        fail('bent', two ? 2 : 1);
        continue;
      }
      const kEnd = f && !two ? fb : e.s;
      const kA2 = two ? two.ch.kA : kEnd;
      const kB2 = two ? two.ch.kB : kEnd;
      // The two chords must not cross.
      if (two && (d * (kA2 - ch.kA) < 0.01 || d * (kB2 - ch.kB) < 0.01)) {
        fail('crowded', 2);
        continue;
      }
      if (Math.floor(Math.min(ch.kA, ch.kB, kA2, kB2)) !== Math.floor(Math.max(ch.kA, ch.kB, kA2, kB2) - 1e-9) && cor.outer[Math.floor(Math.min(ch.kA, ch.kB, kA2, kB2))] !== cor.outer[Math.floor(Math.max(ch.kA, ch.kB, kA2, kB2) - 1e-9)]) {
        fail('zone', two ? 2 : 1);
        continue;
      }
      // The kerb face: up the edge (from B to A), along the kerb line, and up the other edge.
      const inner = [ch.B, ch.A];
      for (let j = d > 0 ? Math.floor(ch.kA * S + 1e-6) + 1 : Math.ceil(ch.kA * S - 1e-6) - 1; d * (j / S - kA2) < -1e-6; j += d) inner.push(kerbAt(j / S, side, 0));
      if (two) inner.push(two.ch.A, two.ch.B);
      else inner.push(kerbAt(kEnd, side, 0));
      const apex = two ? kerbAt((ch.kB + kB2) / 2, side, ch.outer) : kerbAt(kEnd, side, ch.outer);
      const right = [];
      const left = [];
      let v = 0;
      for (let i = 0; i < inner.length; i++) {
        if (i > 0) v += Math.hypot(inner[i][0] - inner[i - 1][0], inner[i][1] - inner[i - 1][1]);
        right.push(inner[i][0], inner[i][1], v);
        left.push(apex[0], apex[1], 0);
      }
      const walk = { side: -1, left, right, corner: true, square: true, caps: two ? ['skirt', 'skirt'] : ['skirt', null] };
      // Nothing to pave where the edge lies on the sample itself.
      let area = 0;
      for (let i = 0; i + 1 < inner.length; i++) area += (inner[i][0] - apex[0]) * (inner[i + 1][1] - apex[1]) - (inner[i + 1][0] - apex[0]) * (inner[i][1] - apex[1]);
      const st = e.rec.st;
      const st2 = two ? two.rec.st : null;
      const qs = mkRibbonQuads(right, left, []);
      const owner = st.id + ':' + e.rec.m.end + ':' + e.rec.m.side;
      const owner2 = two ? two.rec.st.id + ':' + two.rec.m.end + ':' + two.rec.m.side : null;
      if (Math.abs(area) / 2 > 0.01) {
        const other = st2 ? st2.id : null;
        if (ribbons.overlaps(qs, st.id, other) || (walks && walks.overlaps(qs, st.id, other))) {
          fail('blocked', two ? 2 : 1);
          continue;
        }
        if (taken && taken.overlaps(qs, owner, owner2)) {
          fail('crowded', two ? 2 : 1);
          continue;
        }
        if (taken) taken.add(qs, owner);
        st.walks.push(walk);
      }
      // Straighten the edges to their chords, and end the gaps on the samples.
      for (const g of two ? [e, two] : [e]) {
        g.done = true;
        g.rec.p[g.key] = mkSetChord(g.rec.p[g.key], g.rec.head, g.ch);
        const m = g.rec.m;
        if (g.dir > 0) m.k1 = g === e ? kEnd : g.s;
        else m.k0 = g === e ? kEnd : g.s;
        paved += 1;
      }
    }
  }
  return paved;
}

// --- the plan ---------------------------------------------------------------------

/**
 * Plan the map scenery of a decoded world pack (pack.js decodeWorldPack's
 * `world`) along corridor `cor` (mkCorridor).
 *
 * opts: { skipEdges: Set or array of edge ids the road follows, chunkNodes,
 * kerbReturn: radius (m) of kerb returns at the mouths (mkKerbReturn; absent
 * or 0, square gaps), kerbReturnMin: the smallest radius a corner steps down
 * to, by MK_LIMITS.returnLadder (absent, kerbReturn only) }; with kerbReturn,
 * stats.returns counts the corners and stats.square the square ones by reason
 * (mkStreetReturns), stats.paved the square corners paved and stats.unpaved
 * those left unpaved by reason (mkSquareCorners); each square corner is
 * either paved or counted in stats.unpaved.
 * Returns { version, buildings, streets, gaps: { left: [[k0, k1]], right },
 * chunks: Map(c -> { buildings: [index], streets: [index], k1 }), chunkNodes,
 * dropped, stats }. Buildings and streets carry k (nearest node), k0 and k1
 * (first and last node within range); a chunk holds what k0 puts in it and
 * k1 is the last node any of it is in range of.
 */
export function mkPlanMap(world, cor, opts) {
  const o = opts || {};
  const chunkNodes = Number.isInteger(o.chunkNodes) && o.chunkNodes > 0 ? o.chunkNodes : 16;
  const skip = o.skipEdges instanceof Set ? o.skipEdges : new Set(o.skipEdges || []);
  const stats = { near: 0, kept: 0, shrunk: 0, dropped: 0, droppedCourtyard: 0, streets: 0, pieces: 0, walks: 0, mouths: 0, violations: 0 };
  const areas = world && world.areas ? world.areas : { buildings: [] };
  const network = world && world.network ? world.network : { edges: [] };
  const pb = mkPlanBuildings(cor, areas.buildings || [], o, stats);
  const streets = [];
  const cands = [];
  for (const e of network.edges || []) {
    if (!e || skip.has(e.id)) continue;
    const cand = mkStreetCandidate(cor, e);
    if (cand) cands.push(cand);
  }
  const onStreet = mkStreetGrid(cands);
  const R = typeof o.kerbReturn === 'number' && o.kerbReturn > 0 ? o.kerbReturn : 0;
  const radii = [];
  const taken = R ? mkCornerRegistry() : null;
  if (R) {
    stats.returns = 0;
    stats.square = {};
    // Radii tried at each corner: R, then down by MK_LIMITS.returnLadder to kerbReturnMin.
    const rMin = typeof o.kerbReturnMin === 'number' && o.kerbReturnMin > 0 && o.kerbReturnMin < R ? o.kerbReturnMin : R;
    for (let r = R; r >= rMin - 1e-9; r -= MK_LIMITS.returnLadder) radii.push(Math.round(r * 1000) / 1000);
  }
  const planned = [];
  for (const cand of cands) {
    const st = mkPlanStreet(cor, cand, onStreet, stats);
    if (st) planned.push([cand, st]);
  }
  // Every street's sidewalks, before any return cuts them, for the returns to
  // keep off, and its ribbons, for the square corners.
  let walks = null;
  let ribbons = null;
  if (R) {
    walks = mkCornerRegistry();
    ribbons = mkCornerRegistry();
    for (const [, st] of planned) {
      for (const w of st.walks) walks.add(mkRibbonQuads(w.left, w.right, []), st.id);
      for (const p of st.pieces) ribbons.add(mkRibbonQuads(p.left, p.right, []), st.id);
    }
  }
  const mouths = [];
  for (const [cand, st] of planned) {
    if (R) stats.returns += mkStreetReturns(cor, st, radii, (x, z) => onStreet(x, z, cand), walks, taken, stats.square, mouths, ribbons);
    streets.push(st);
  }
  if (R) {
    stats.unpaved = {};
    stats.paved = mkSquareCorners(cor, mouths, ribbons, walks, taken, stats.unpaved);
  }
  for (const st of streets) {
    stats.pieces += st.pieces.length;
    stats.walks += st.walks.length;
  }
  stats.streets = streets.length;
  // Kerb gaps per side, merged.
  const gaps = { left: [], right: [] };
  for (const st of streets) {
    for (const p of st.pieces) {
      for (const m of p.mouths) (m.side > 0 ? gaps.right : gaps.left).push([m.k0, m.k1]);
    }
  }
  for (const side of ['left', 'right']) gaps[side] = mkMerge(gaps[side]);
  // Chunks: a building or a street joins the chunk of the first node that
  // comes within range of it, and the chunk is kept until the last such node
  // (k1, the latest of its members) has been passed.
  const chunks = new Map();
  const add = (item, key, idx) => {
    const c = Math.max(0, Math.floor(item.k0 / chunkNodes));
    let rec = chunks.get(c);
    if (!rec) chunks.set(c, (rec = { buildings: [], streets: [], k1: c * chunkNodes }));
    rec[key].push(idx);
    if (item.k1 > rec.k1) rec.k1 = item.k1;
  };
  pb.buildings.forEach((b, idx) => add(b, 'buildings', idx));
  streets.forEach((st, idx) => add(st, 'streets', idx));
  // The independent check: every kept footprint clears the road.
  for (const b of pb.buildings) {
    const c = mkClearance(cor, b.outer);
    if (c.margin < -1e-3) stats.violations += 1;
  }
  return { version: MK_PLAN_VERSION, buildings: pb.buildings, streets, gaps, chunks, chunkNodes, dropped: pb.dropped, stats };
}

/** Merge overlapping [k0, k1] intervals. */
function mkMerge(list) {
  const s = list.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const iv of s) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

/** True when fractional node k lies in one of the merged gaps. */
export function mkInGap(list, k) {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][1] < k) lo = mid + 1;
    else if (list[mid][0] > k) hi = mid - 1;
    else return true;
  }
  return false;
}
