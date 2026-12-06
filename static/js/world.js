/* Guided worlds (WorldRoads) — built from src/world/ and packages/world-plan/ */
(function () {
/* --- terrain.js --- */
// Terrain profiles for guided worlds (worlds-plan.md, seam S4 / WP4).
//
// The rural road climbs whatever the heightmap offers: the native `normal`
// topography reaches 117% between nodes, and its sea, sea walls and bridges
// come from ground that dips under the water line. A guided road cannot steer
// round a hill or a bay, so a guided world swaps the topography's terrain
// parameters for one of these profiles before the heightmap is built.
//
// A profile has the shape of one entry of the engine's topography table
// (`Ms.topography.<name>` in src-extracted/deobfuscated.js):
//
//   heightmap     parameters of the engine heightmap class (`wi`): ground
//                 height is a sum of seeded bumps over `resolutions` grids,
//                 scaled by `heightScale` and shifted by `heightOffset`
//   roadWidth     the topography's road width parameter (engine `Vt`; the
//                 native `normal` topography uses 3)
//   smoothWindow  nodes in the moving average that smooths road height
//                 (engine `bt`). Keep 7: the generator's pre-roll (`nl`) is
//                 fixed from it when the engine module loads.
//
// `gentle` was chosen by scanning the engine's own heightmap code offline over
// 27 seeds (test/world/terrain.test.js repeats a smaller scan on every run):
// ground under and beside the road stays above 29.9 m and the smoothed road
// grade stays under 6.6% (99th percentile 3.4%). See worlds-plan.md Appendix G.

/** Bounds a profile must keep along any road (engine constants in comments). */
const TERRAIN_BOUNDS = Object.freeze({
  // Water surface (`ll`). Nodes at or below it become bridges.
  waterLevel: 2,
  // Feelers report "by water" below 4 m and add a water factor below 6 m
  // (`extendMidline`); sea walls follow from both.
  waterFeel: 6,
  // `getOriginPose` searches until it finds ground above 20 m; staying above
  // it everywhere makes that search finish on its first probe.
  originHeight: 20,
  // Largest road grade between two nodes after smoothing (rise / run).
  maxGrade: 0.08,
});
const TERRAIN_PROFILES = Object.freeze({
  gentle: Object.freeze({
    label: 'Gentle rolling ground, no water',
    heightmap: Object.freeze({
      heightScale: 35,
      heightOffset: 50,
      resolutions: Object.freeze([2, 6]),
      compound: false,
      squared: true,
      depthHeightFactor: 0.5,
    }),
    roadWidth: 3,
    smoothWindow: 7,
  }),
  // Map worlds (WP16): OpenStreetMap has no elevation, and buildings and side
  // streets stand on the ground beside the road, so the ground is level
  // (heightScale 0: every bump is 0 and the ground is heightOffset) at the
  // gentle profile's mean height. A DEM may replace it later (S4).
  flat: Object.freeze({
    label: 'Level ground, no water (map worlds)',
    heightmap: Object.freeze({
      heightScale: 0,
      heightOffset: 50,
      resolutions: Object.freeze([2, 6]),
      compound: false,
      squared: true,
      depthHeightFactor: 0.5,
    }),
    roadWidth: 3,
    smoothWindow: 7,
  }),
});

/**
 * A fresh, mutable copy of profile `name` in the engine's topography shape
 * (the engine keeps references to what it is given), or null if unknown.
 */
function terrainProfile(name) {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(TERRAIN_PROFILES, name)) return null;
  const p = TERRAIN_PROFILES[name];
  const heightmap = Object.assign({}, p.heightmap, { resolutions: p.heightmap.resolutions.slice() });
  return { name: name, label: p.label, heightmap: heightmap, roadWidth: p.roadWidth, smoothWindow: p.smoothWindow };
}

/** True when `p` has everything the engine reads, with finite values. */
function isTerrainProfile(p) {
  if (!p || typeof p !== 'object' || !p.heightmap || typeof p.heightmap !== 'object') return false;
  const h = p.heightmap;
  if (!Number.isFinite(h.heightScale) || !Number.isFinite(h.heightOffset)) return false;
  if (!Array.isArray(h.resolutions) || h.resolutions.length === 0) return false;
  if (!h.resolutions.every((r) => Number.isInteger(r) && r > 0)) return false;
  if (!Number.isFinite(p.roadWidth) || p.roadWidth <= 0) return false;
  return Number.isInteger(p.smoothWindow) && p.smoothWindow > 0;
}


/* --- stamps.js --- */
// Per-node lane stamps for guided worlds (worlds-plan.md, seam S3 / WP5).
//
// Every engine road node carries a lane stamp: laneTotal, laneDivRatio,
// laneEgoRatio, laneWidth and laneIsDefault, and its half-width
// w = laneTotal * laneWidth / 2 (src-extracted/deobfuscated.js, the lane block
// after `let Yt`). The road surface, markings, autopilot line, metrics and
// traffic all read those fields. On the rural road they come from the global
// LaneRoads intent; a guided world instead stamps every node from a run-length
// table, so a lane layout is part of the world and survives any LaneRoads
// change.
//
// A table is a list of segments [count, { forward, backward, width, vmax }]
// over node indices 0, 1, 2, ... (node k is the k-th node from the head):
//
//   forward   lanes in the driving direction, 1-5
//   backward  oncoming lanes, 0-5
//   width     metres per lane, 2.4-3.75, or null for the world's road width
//   vmax      speed limit in m/s, or null for none
//
// Where the layout changes, the first LANE_RAMP nodes of the new segment taper
// from the previous node's values with the engine's smoothstep
// (`laneRestampAhead`), so the values here equal the live ones bit for bit.
// The speed limit steps at the segment start. The last segment runs on past
// the end of the table, like the straight run-out of a steer table.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Nodes a layout change tapers over (engine `LANE_RAMP`). */
const LANE_RAMP = 9;

/** What a stamp table may hold. Lane limits mirror src/lanes/config.js. */
const STAMP_LIMITS = Object.freeze({
  forward: Object.freeze({ min: 1, max: 5 }),
  backward: Object.freeze({ min: 0, max: 5 }),
  width: Object.freeze({ min: 2.4, max: 3.75 }),
  // m/s: 3.6 to 252 km/h.
  vmax: Object.freeze({ min: 1, max: 70 }),
  // Nodes in one table, as for steer tables.
  nodes: 100000,
});

function stampError(message) {
  return { ok: false, code: 'bad_lanes', message: message };
}

function inRange(v, lim) {
  return v >= lim.min && v <= lim.max;
}

/**
 * Validate a stamp table. Returns { ok: true, value } with a canonical copy
 * ([count, { forward, backward, width, vmax }], null for a default) or
 * { ok: false, code: 'bad_lanes', message }.
 */
function checkLaneSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return stampError('lanes must be a non-empty array of [count, { forward, backward, width, vmax }]');
  }
  const out = [];
  let total = 0;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    if (!Array.isArray(seg) || seg.length !== 2 || !seg[1] || typeof seg[1] !== 'object' || Array.isArray(seg[1])) {
      return stampError('lane segment ' + s + ' must be [count, { forward, backward, width, vmax }]');
    }
    const count = seg[0];
    const st = seg[1];
    if (!Number.isInteger(count) || count < 1) {
      return stampError('lane segment ' + s + ': count must be a positive integer');
    }
    if (!Number.isInteger(st.forward) || !inRange(st.forward, STAMP_LIMITS.forward)) {
      return stampError('lane segment ' + s + ': forward must be an integer ' + STAMP_LIMITS.forward.min + '-' + STAMP_LIMITS.forward.max);
    }
    if (!Number.isInteger(st.backward) || !inRange(st.backward, STAMP_LIMITS.backward)) {
      return stampError('lane segment ' + s + ': backward must be an integer ' + STAMP_LIMITS.backward.min + '-' + STAMP_LIMITS.backward.max);
    }
    const width = st.width == null ? null : st.width;
    if (width !== null && (typeof width !== 'number' || !Number.isFinite(width) || !inRange(width, STAMP_LIMITS.width))) {
      return stampError('lane segment ' + s + ': width must be null or ' + STAMP_LIMITS.width.min + '-' + STAMP_LIMITS.width.max + ' m');
    }
    const vmax = st.vmax == null ? null : st.vmax;
    if (vmax !== null && (typeof vmax !== 'number' || !Number.isFinite(vmax) || !inRange(vmax, STAMP_LIMITS.vmax))) {
      return stampError('lane segment ' + s + ': vmax must be null or ' + STAMP_LIMITS.vmax.min + '-' + STAMP_LIMITS.vmax.max + ' m/s');
    }
    for (const key of Object.keys(st)) {
      if (key !== 'forward' && key !== 'backward' && key !== 'width' && key !== 'vmax') {
        return stampError('lane segment ' + s + ': unknown field "' + key + '"');
      }
    }
    total += count;
    if (total > STAMP_LIMITS.nodes) {
      return stampError('a lane table may cover at most ' + STAMP_LIMITS.nodes + ' nodes');
    }
    out.push([count, { forward: st.forward, backward: st.backward, width: width, vmax: vmax }]);
  }
  return { ok: true, value: out };
}

/**
 * Engine lane fields of one layout, as `laneSync` resolves a non-default
 * layout: the ego drives the innermost forward lane.
 */
function laneTarget(forward, backward, laneWidth) {
  const total = Math.max(1, forward + backward);
  const dividerRatio = (backward - forward) / total;
  return {
    laneTotal: total,
    laneDivRatio: dividerRatio,
    laneEgoRatio: dividerRatio + 1 / total,
    laneWidth: laneWidth,
  };
}

/**
 * Compile a canonical table for lookups by node index. `defaultWidth` is the
 * lane width of segments with width null (the world's road width).
 */
function compileStamps(segments, defaultWidth) {
  const starts = [];
  const from = [];
  const to = [];
  const vmax = [];
  let start = 0;
  for (let s = 0; s < segments.length; s++) {
    const st = segments[s][1];
    const target = laneTarget(st.forward, st.backward, st.width == null ? defaultWidth : st.width);
    starts.push(start);
    to.push(target);
    vmax.push(st.vmax == null ? null : st.vmax);
    // Segment 0 starts at the head with its full layout. Later segments taper
    // from the values of the node before them (the last node of the previous
    // segment), which may itself sit inside an unfinished taper when that
    // segment is shorter than LANE_RAMP.
    from.push(s === 0 ? target : taperFields(from[s - 1], to[s - 1], segments[s - 1][0] - 1));
    start += segments[s][0];
  }
  return { starts: starts, from: from, to: to, vmax: vmax, nodes: start };
}

/** Fields of node j (0-based) inside a segment tapering from `a` to `b`. */
function taperFields(a, b, j) {
  if (a === b) return b;
  const step = j + 1;
  const t = step >= LANE_RAMP ? 1 : step / LANE_RAMP;
  const s = t * t * (3 - 2 * t); // smoothstep, as the engine computes it
  return {
    laneTotal: a.laneTotal + (b.laneTotal - a.laneTotal) * s,
    laneDivRatio: a.laneDivRatio + (b.laneDivRatio - a.laneDivRatio) * s,
    laneEgoRatio: a.laneEgoRatio + (b.laneEgoRatio - a.laneEgoRatio) * s,
    laneWidth: a.laneWidth + (b.laneWidth - a.laneWidth) * s,
  };
}

/**
 * Stamp of node k: { laneTotal, laneDivRatio, laneEgoRatio, laneWidth,
 * laneIsDefault: false, w, vmax } (vmax null when there is no limit), or null
 * for a negative or non-integer k.
 */
function stampAt(compiled, k) {
  if (!compiled || !Number.isInteger(k) || k < 0) return null;
  const starts = compiled.starts;
  // Last segment starting at or before k (binary search; the last one runs on).
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= k) lo = mid;
    else hi = mid - 1;
  }
  const f = taperFields(compiled.from[lo], compiled.to[lo], k - starts[lo]);
  return {
    laneTotal: f.laneTotal,
    laneDivRatio: f.laneDivRatio,
    laneEgoRatio: f.laneEgoRatio,
    laneWidth: f.laneWidth,
    laneIsDefault: false,
    w: f.laneTotal * f.laneWidth / 2,
    vmax: compiled.vmax[lo],
  };
}


/* --- deco.js --- */
// Roadside decoration for guided worlds (worlds-plan.md, seam S5 / WP6).
//
// The engine decorates its road by itself: drystone walls where field walls
// meet the road, guardrails and fences on drops and bends, their caps and end
// markers, turn, gradient and chevron warning signs, grass, bushes and trees,
// and field walls across the land. A guided world may replace that, stretch by
// stretch, with a decoration table: run-length segments [count, profile] over
// node indices 0, 1, 2, ..., like the lane table (stamps.js). The last segment
// runs on past the end of the table.
//
// A profile says what may stand beside the road:
//
//   walls  road walls, fences and guardrails, their caps and end markers, and
//          the drystone runs where field walls meet the road (false: none)
//   signs  turn, gradient and chevron warning signs (false: none)
//   grass  metres outside the carriageway edge kept free of grass and bushes
//   trees  metres outside the carriageway edge kept free of trees and of
//          field walls (the footprint later work packages build on)
//
// `rural` is the engine's own decoration: nothing is removed.
//
// A point belongs to the road segment it projects onto, and that segment to
// the zone of its first node, as the engine's terrain cells measure road
// proximity (`ii` in src-extracted/deobfuscated.js). Distances are measured
// from the carriageway edge, the node's half-width w. Near the road the engine
// checks every grass vertex and tree exactly; farther out it asks a raster of
// 10 m cells (createClearRaster) filled as the road is generated, clipped to
// the same split.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Decoration profiles. Distances in metres from the carriageway edge. */
const DECO_PROFILES = Object.freeze({
  rural: Object.freeze({
    label: 'Engine decoration: walls, signs, grass and trees as on the rural road',
    walls: true, signs: true, grass: 0, trees: 0,
  }),
  // Clear of the highway kit (hwkit.js) for a carriageway of up to three
  // 3.5 m lanes: its far noise wall ends 2w + 8.75 m out (19.25 m).
  motorway: Object.freeze({
    label: 'Motorway: no engine walls or signs; grass from 20.5 m, trees from 27 m',
    walls: false, signs: false, grass: 20.5, trees: 27,
  }),
  suburban: Object.freeze({
    label: 'Suburban street: no engine walls or signs; grass from 12 m, trees from 45 m',
    walls: false, signs: false, grass: 12, trees: 45,
  }),
  urban: Object.freeze({
    label: 'Urban street: no engine walls or signs; grass from 25 m, trees from 120 m',
    walls: false, signs: false, grass: 25, trees: 120,
  }),
  industrial: Object.freeze({
    label: 'Industrial: no engine walls or signs; grass from 20 m, trees from 80 m',
    walls: false, signs: false, grass: 20, trees: 80,
  }),
});
const DECO_LIMITS = Object.freeze({
  // Nodes in one table, as for steer and lane tables.
  nodes: 100000,
  // Raster cell edge (m): the engine's terrain and tree cell size.
  cell: 10,
});

function decoError(message) {
  return { ok: false, code: 'bad_deco', message: message };
}

// (Not `hasOwn`: this file shares one scope with src/world in world.js.)
function decoHasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Validate a decoration table. Returns { ok: true, value } with a canonical
 * copy ([count, profile name]) or { ok: false, code: 'bad_deco', message }.
 */
function checkDecoSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return decoError('deco must be a non-empty array of [count, profile]');
  }
  const out = [];
  let total = 0;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    if (!Array.isArray(seg) || seg.length !== 2) {
      return decoError('deco segment ' + s + ' must be [count, profile]');
    }
    const count = seg[0];
    const name = seg[1];
    if (!Number.isInteger(count) || count < 1) {
      return decoError('deco segment ' + s + ': count must be a positive integer');
    }
    if (typeof name !== 'string' || !decoHasOwn(DECO_PROFILES, name)) {
      return decoError('deco segment ' + s + ': unknown profile "' + name + '"; known: ' + Object.keys(DECO_PROFILES).join(', '));
    }
    total += count;
    if (total > DECO_LIMITS.nodes) {
      return decoError('a deco table may cover at most ' + DECO_LIMITS.nodes + ' nodes');
    }
    out.push([count, name]);
  }
  return { ok: true, value: out };
}

// One frozen object per profile, shared by every node of every zone that uses
// it, so the engine can keep a reference on each node without allocating.
const DECO_NODE_PROFILES = Object.freeze(Object.keys(DECO_PROFILES).reduce((acc, name) => {
  const p = DECO_PROFILES[name];
  acc[name] = Object.freeze({ name: name, walls: p.walls, signs: p.signs, grass: p.grass, trees: p.trees });
  return acc;
}, {}));

/** Compile a canonical table for lookups by node index. */
function compileDeco(segments) {
  const starts = [];
  const profiles = [];
  let start = 0;
  for (let s = 0; s < segments.length; s++) {
    starts.push(start);
    profiles.push(DECO_NODE_PROFILES[segments[s][1]]);
    start += segments[s][0];
  }
  return { starts: starts, profiles: profiles, nodes: start };
}

/**
 * Profile of node k: a shared frozen { name, walls, signs, grass, trees }, or
 * null for a negative or non-integer k. Node k uses the segment it falls in;
 * the last segment runs on.
 */
function decoAt(compiled, k) {
  if (!compiled || !Number.isInteger(k) || k < 0) return null;
  const starts = compiled.starts;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= k) lo = mid;
    else hi = mid - 1;
  }
  return compiled.profiles[lo];
}

/** True when a profile removes nothing (the engine's own decoration). */
function isNativeDeco(profile) {
  return !profile || (profile.walls !== false && profile.signs !== false && !(profile.grass > 0) && !(profile.trees > 0));
}

// Raster cell keys: cell coordinates offset into [0, 2^21) and packed into one
// safe integer. 2^20 cells of 10 m reach 10,000 km either way.
const DECO_KEY_OFFSET = 1048576;
const DECO_KEY_SPAN = 2097152;

/**
 * Raster of 10 m cells where trees and field walls are cleared. The engine
 * fills it with every road segment of a zone that has a tree band, as the
 * road is generated, and asks it for each tree cell and field-wall vertex
 * beyond the near terrain band.
 *
 * The engine gives a point to the segment whose two normal lines (through
 * its nodes, along the node normals) bracket it, so a segment's ground is the
 * slab between them, and a zone's ground ends at its boundary node's normal
 * line. A cell is cleared when any part of it may lie in the segment's slab
 * (its centre at most half a diagonal outside either line) within
 * `w + trees` of the segment (its centre within that distance plus half a
 * diagonal), so the band is never smaller than the profile's and spills at
 * most half a diagonal into the next zone.
 *
 * add(seg) takes { ax, az, bx, bz, w, trees, node, start, end }: the segment
 * from node a to node b, its largest half-width, the band and the index of
 * node a (for pruning); `start` / `end` are nodes a and b as
 * { x, z, nx, nz } (position and unit normal). A null `start` or `end`
 * leaves that end unclipped, a round cap of the band's radius.
 */
function createClearRaster(cellSize) {
  const cell = cellSize > 0 ? cellSize : DECO_LIMITS.cell;
  const half = cell / 2;
  const halfDiag = cell * Math.SQRT1_2;
  // key -> highest node index that cleared the cell.
  const cells = new Map();

  const keyOf = (cx, cz) => (cx + DECO_KEY_OFFSET) * DECO_KEY_SPAN + (cz + DECO_KEY_OFFSET);

  // Signed distance of (x, z) ahead of the normal line through a node, as the
  // engine's projection tests it (positive: ahead in the driving direction).
  const ahead = (b, x, z) => b.nz * (x - b.x) - b.nx * (z - b.z);

  function add(seg) {
    if (!seg || !(seg.trees > 0)) return 0;
    const reach = seg.w + seg.trees + halfDiag;
    if (!isFinite(reach) || !isFinite(seg.ax) || !isFinite(seg.az) || !isFinite(seg.bx) || !isFinite(seg.bz)) return 0;
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len2 = dx * dx + dz * dz;
    const x0 = Math.floor((Math.min(seg.ax, seg.bx) - reach) / cell);
    const x1 = Math.floor((Math.max(seg.ax, seg.bx) + reach) / cell);
    const z0 = Math.floor((Math.min(seg.az, seg.bz) - reach) / cell);
    const z1 = Math.floor((Math.max(seg.az, seg.bz) + reach) / cell);
    const reach2 = reach * reach;
    const node = seg.node | 0;
    let marked = 0;
    for (let cx = x0; cx <= x1; cx++) {
      const x = cx * cell + half;
      for (let cz = z0; cz <= z1; cz++) {
        const z = cz * cell + half;
        let t = len2 > 0 ? ((x - seg.ax) * dx + (z - seg.az) * dz) / len2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = seg.ax + t * dx - x;
        const ez = seg.az + t * dz - z;
        if (ex * ex + ez * ez > reach2) continue;
        if (seg.start && ahead(seg.start, x, z) < -halfDiag) continue;
        if (seg.end && ahead(seg.end, x, z) > halfDiag) continue;
        const key = keyOf(cx, cz);
        const prev = cells.get(key);
        if (prev === undefined || prev < node) cells.set(key, node);
        marked++;
      }
    }
    return marked;
  }

  /**
   * Clear every cell a closed ring [x0, z0, x1, z1, ...] (m) may touch, grown
   * by `pad` metres: a cell whose centre lies inside the ring, or within half
   * a diagonal plus `pad` of its edge. A map world's building footprints
   * (WP16) keep trees and field walls out this way. `node` as for add.
   */
  function addRing(ring, node, pad) {
    const n = Array.isArray(ring) ? ring.length >> 1 : 0;
    if (n < 3) return 0;
    const p = pad > 0 ? pad : 0;
    const reach = halfDiag + p;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = ring[2 * i];
      const z = ring[2 * i + 1];
      if (!isFinite(x) || !isFinite(z)) return 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const nodeIdx = node | 0;
    let marked = 0;
    for (let cx = Math.floor((x0 - p) / cell); cx <= Math.floor((x1 + p) / cell); cx++) {
      const x = cx * cell + half;
      for (let cz = Math.floor((z0 - p) / cell); cz <= Math.floor((z1 + p) / cell); cz++) {
        const z = cz * cell + half;
        let inside = false;
        let near = false;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const ax = ring[2 * j];
          const az = ring[2 * j + 1];
          const bx = ring[2 * i];
          const bz = ring[2 * i + 1];
          if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
          const dx = bx - ax;
          const dz = bz - az;
          const l2 = dx * dx + dz * dz;
          let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = ax + t * dx - x;
          const ez = az + t * dz - z;
          if (ex * ex + ez * ez <= reach * reach) near = true;
        }
        if (!inside && !near) continue;
        const key = keyOf(cx, cz);
        const prev = cells.get(key);
        if (prev === undefined || prev < nodeIdx) cells.set(key, nodeIdx);
        marked++;
      }
    }
    return marked;
  }

  return {
    cell: cell,
    add: add,
    addRing: addRing,
    /** True when trees and field walls are cleared at (x, z). */
    clearedAt(x, z) {
      if (cells.size === 0) return false;
      return cells.has(keyOf(Math.floor(x / cell), Math.floor(z / cell)));
    },
    /** Forget cells last cleared by a node before `minNode`. */
    prune(minNode) {
      let removed = 0;
      for (const [key, node] of cells) {
        if (node < minNode) {
          cells.delete(key);
          removed++;
        }
      }
      return removed;
    },
    clear() {
      cells.clear();
    },
    size: () => cells.size,
  };
}


/* --- kits.js --- */
// Street kits for guided worlds (worlds-plan.md §4.9, WP8): what stands at the
// edge of the carriageway, outward, in each decoration zone.
//
// A kit is the cross-section the scenery layer sweeps along the road: a kerb,
// an optional verge, a sidewalk, and the apron, the strip beside the road the
// engine's terrain is held flat under (so the ground never pushes up through
// the pavement). Distances are metres outward from the carriageway edge (the
// node's half-width w); heights are metres above the road surface.
//
// Each decoration profile (deco.js) maps to one kit. `rural` has none: the
// engine's own verge stays. `motorway` has no kerb: it is the highway kit
// (hwkit.js, WP10), whose shoulders, median, mirrored carriageway, guardrails
// and noise walls are built there (`highway: true`).
//
// buildKerbArrays turns a run of road samples into vertex arrays (positions,
// normals, colours, indices) for one mesh. It is pure so Node tests can check
// the geometry against the engine's recurrence.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Kerb stone: height above the road, top width, depth of the face below the road. */
const KIT_KERB = Object.freeze({ height: 0.12, width: 0.15, footing: 0.1 });
const KIT_LIMITS = Object.freeze({
  // Flat ground kept beyond the outer edge of the pavement (m).
  apronMargin: 0.6,
  // How far the outer face of the pavement reaches into the ground (m).
  skirt: 0.3,
});

// Linear vertex colours (the material multiplies them with the light).
const KIT_COLOURS = Object.freeze({
  kerb: Object.freeze([0.62, 0.62, 0.6]),
  paving: Object.freeze([0.42, 0.42, 0.4]),
  skirt: Object.freeze([0.3, 0.29, 0.27]),
});
const KITS = Object.freeze({
  'street.urban': Object.freeze({
    label: 'Urban street: kerb, 2.2 m sidewalk',
    kerb: true, verge: 0, sidewalk: 2.2,
  }),
  'street.suburban': Object.freeze({
    label: 'Suburban street: kerb, 1 m verge, 1.6 m sidewalk',
    kerb: true, verge: 1.0, sidewalk: 1.6,
  }),
  industrial: Object.freeze({
    label: 'Industrial: kerb, 2 m sidewalk',
    kerb: true, verge: 0, sidewalk: 2.0,
  }),
  motorway: Object.freeze({
    label: 'Motorway: the highway kit (shoulders, median, mirrored carriageway, guardrails, noise walls, overpasses, gantries)',
    kerb: false, verge: 0, sidewalk: 0, highway: true,
  }),
});

/** Kit of each decoration profile (deco.js); null keeps the engine's verge. */
const KIT_OF_PROFILE = Object.freeze({
  rural: null,
  motorway: 'motorway',
  suburban: 'street.suburban',
  urban: 'street.urban',
  industrial: 'industrial',
});

const kitCache = {};

/**
 * Kit of a decoration profile name (or of a profile object with a `name`):
 * a frozen { name, label, kerb, verge, sidewalk, highway, apron, faces }, or
 * null. The same object is returned for the same kit, so callers may compare
 * kits with ===. A highway kit's apron depends on the carriageway width
 * (highwayKitApron in hwkit.js); `apron` is 0 here.
 */
function kitForProfile(profile) {
  const name = profile && typeof profile === 'object' ? profile.name : profile;
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(KIT_OF_PROFILE, name)) return null;
  const kitName = KIT_OF_PROFILE[name];
  if (!kitName) return null;
  if (!kitCache[kitName]) {
    const k = KITS[kitName];
    kitCache[kitName] = Object.freeze({
      name: kitName,
      label: k.label,
      kerb: k.kerb,
      verge: k.verge,
      sidewalk: k.sidewalk,
      highway: !!k.highway,
      apron: kitApron(k),
      faces: kitFaces(k),
    });
  }
  return kitCache[kitName];
}

/** Outer edge of the pavement, metres from the carriageway edge (0 without a kerb). */
function kitOuter(kit) {
  if (!kit || !kit.kerb) return 0;
  return KIT_KERB.width + kit.verge + kit.sidewalk;
}

/**
 * Metres beyond the carriageway edge where the terrain is held at road level,
 * on top of the engine's own verge: the pavement plus a margin. 0 without a
 * kerb, so the engine's terrain is unchanged.
 */
function kitApron(kit) {
  const outer = kitOuter(kit);
  return outer > 0 ? Math.round((outer + KIT_LIMITS.apronMargin) * 1000) / 1000 : 0;
}

/**
 * Faces of the cross-section: each { a: { d, y }, b: { d, y }, normal, colour }
 * with d outward from the carriageway edge and y above the road surface;
 * normal is 'up', 'in' (toward the road) or 'out'. Swept along the road, each
 * face becomes one strip of quads. Empty without a kerb.
 */
function kitFaces(kit) {
  if (!kit || !kit.kerb) return [];
  const h = KIT_KERB.height;
  const kw = KIT_KERB.width;
  const foot = -KIT_KERB.footing;
  const s0 = kw + kit.verge;
  const s1 = s0 + kit.sidewalk;
  const faces = [
    { a: { d: 0, y: foot }, b: { d: 0, y: h }, normal: 'in', colour: KIT_COLOURS.kerb },
    { a: { d: 0, y: h }, b: { d: kw, y: h }, normal: 'up', colour: KIT_COLOURS.kerb },
  ];
  if (kit.verge > 0) {
    // The verge between kerb and sidewalk is the engine's ground, held flat.
    faces.push({ a: { d: kw, y: h }, b: { d: kw, y: foot }, normal: 'out', colour: KIT_COLOURS.kerb });
    faces.push({ a: { d: s0, y: foot }, b: { d: s0, y: h }, normal: 'in', colour: KIT_COLOURS.paving });
  }
  faces.push({ a: { d: s0, y: h }, b: { d: s1, y: h }, normal: 'up', colour: KIT_COLOURS.paving });
  faces.push({ a: { d: s1, y: h }, b: { d: s1, y: -KIT_LIMITS.skirt }, normal: 'out', colour: KIT_COLOURS.skirt });
  return Object.freeze(faces.map((f) => Object.freeze(f)));
}

/**
 * End caps of the cross-section: closed polygons { points: [{ d, y }, ...],
 * colour } that seal the solid where a kit starts or stops.
 */
function kitCaps(kit) {
  if (!kit || !kit.kerb) return [];
  const h = KIT_KERB.height;
  const kw = KIT_KERB.width;
  const foot = -KIT_KERB.footing;
  const s0 = kw + kit.verge;
  const s1 = s0 + kit.sidewalk;
  const skirt = -KIT_LIMITS.skirt;
  if (kit.verge > 0) {
    return [
      { points: [{ d: 0, y: foot }, { d: kw, y: foot }, { d: kw, y: h }, { d: 0, y: h }], colour: KIT_COLOURS.kerb },
      { points: [{ d: s0, y: foot }, { d: s1, y: skirt }, { d: s1, y: h }, { d: s0, y: h }], colour: KIT_COLOURS.skirt },
    ];
  }
  return [
    { points: [{ d: 0, y: foot }, { d: s1, y: skirt }, { d: s1, y: h }, { d: 0, y: h }], colour: KIT_COLOURS.skirt },
  ];
}

// --- geometry -----------------------------------------------------------------

function kitPush3(arr, x, y, z) {
  arr.push(x, y, z);
}

/**
 * Vertex arrays for kerbs and sidewalks along one stretch of road.
 *
 * frames: road samples in order, each { x, y, z, nx, nz, w, kit }: the road
 *   centre (y the road surface), the unit normal to the driver's right, the
 *   carriageway half-width there, and the kit of the segment that starts at
 *   that sample (null: none). The last frame closes the stretch: its kit is
 *   the kit of whatever follows, so a run of one kit covers its frames and the
 *   next one. Optional gapL / gapR (WP16): the segment that starts at that
 *   sample has no kit on the driver's left / right (a side street's mouth).
 * opts: { originX, originZ, capStart, capEnd } — positions are relative to the
 *   origin; capStart / capEnd seal a run that touches the first / last frame
 *   (false when the neighbouring stretch continues the same kit). Either may
 *   be [left, right] to decide per side.
 *
 * Both sides of the road get the kit. Returns { positions, normals, colours,
 * indices, runs, strips, triangles } (plain arrays; the caller wraps them in
 * typed arrays), with every face wound counter-clockwise seen from its normal.
 * strips lists each swept face as { run, side, face, base, count }: vertices
 * base .. base+count-1, two per frame (the face's a then b point).
 */
function buildKerbArrays(frames, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  const runs = [];
  const strips = [];
  const n = Array.isArray(frames) ? frames.length : 0;
  if (n < 2) return { positions, normals, colours, indices, runs, strips, triangles: 0 };

  // Runs: frames s .. e-1 share a kit and gaps; the run's geometry spans s .. e.
  const gapKey = (f) => (f.gapL ? 1 : 0) + (f.gapR ? 2 : 0);
  // Kit on one side of a frame's segment (null in a gap).
  const kitOn = (f, side) => (f && !(side < 0 ? f.gapL : f.gapR) ? f.kit || null : null);
  let s = 0;
  while (s < n - 1) {
    const kit = frames[s].kit || null;
    const gk = gapKey(frames[s]);
    let e = s + 1;
    while (e < n - 1 && (frames[e].kit || null) === kit && gapKey(frames[e]) === gk) e++;
    if (kit && kit.kerb && gk !== 3) runs.push({ kit, s, e, gapL: !!frames[s].gapL, gapR: !!frames[s].gapR });
    s = e;
  }
  const capOpt = (v, side) => (Array.isArray(v) ? v[side < 0 ? 0 : 1] !== false : v !== false);

  const sideOf = (f, side, d, y) => ({
    x: f.x - ox + side * f.nx * (f.w + d),
    y: f.y + y,
    z: f.z - oz + side * f.nz * (f.w + d),
  });
  const normalOf = (f, side, kind) => {
    if (kind === 'up') return [0, 1, 0];
    const sgn = kind === 'in' ? -side : side;
    return [sgn * f.nx, 0, sgn * f.nz];
  };

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    const faces = run.kit.faces || kitFaces(run.kit);
    for (const side of [-1, 1]) {
      if (side < 0 ? run.gapL : run.gapR) continue;
      for (let fi = 0; fi < faces.length; fi++) {
        const face = faces[fi];
        const base = positions.length / 3;
        strips.push({ run: r, side, face: fi, base, count: 2 * (run.e - run.s + 1) });
        for (let k = run.s; k <= run.e; k++) {
          const f = frames[k];
          const pa = sideOf(f, side, face.a.d, face.a.y);
          const pb = sideOf(f, side, face.b.d, face.b.y);
          const nn = normalOf(f, side, face.normal);
          kitPush3(positions, pa.x, pa.y, pa.z);
          kitPush3(positions, pb.x, pb.y, pb.z);
          kitPush3(normals, nn[0], nn[1], nn[2]);
          kitPush3(normals, nn[0], nn[1], nn[2]);
          kitPush3(colours, face.colour[0], face.colour[1], face.colour[2]);
          kitPush3(colours, face.colour[0], face.colour[1], face.colour[2]);
        }
        // Winding from the first quad: (A0, B0, A1) must face the normal.
        const flip = kitStripFlip(positions, normals, base);
        for (let k = 0; k < run.e - run.s; k++) {
          const a0 = base + 2 * k;
          const b0 = a0 + 1;
          const a1 = a0 + 2;
          const b1 = a0 + 3;
          if (flip) indices.push(a0, a1, b0, b0, a1, b1);
          else indices.push(a0, b0, a1, b0, b1, a1);
        }
      }
      // Sealed where this side's kit changes (a kit or a gap), and at the
      // stretch's ends unless the neighbour continues it.
      const capStart = run.s > 0 ? kitOn(frames[run.s - 1], side) !== run.kit : capOpt(o.capStart, side);
      const capEnd = run.e < n - 1 ? kitOn(frames[run.e], side) !== run.kit : capOpt(o.capEnd, side);
      if (capStart) kitCap(frames[run.s], run.kit, side, -1, sideOf, positions, normals, colours, indices);
      if (capEnd) kitCap(frames[run.e], run.kit, side, 1, sideOf, positions, normals, colours, indices);
    }
  }
  return { positions, normals, colours, indices, runs, strips, triangles: indices.length / 3 };
}

/** True when the first quad of the strip at `base` would face away from its normal. */
function kitStripFlip(positions, normals, base) {
  const p = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  const a0 = p(base);
  const b0 = p(base + 1);
  const a1 = p(base + 2);
  const u = [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]];
  const v = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const nn = [normals[3 * base], normals[3 * base + 1], normals[3 * base + 2]];
  return c[0] * nn[0] + c[1] * nn[1] + c[2] * nn[2] < 0;
}

/**
 * Cap of the cross-section at frame f, facing `dir` (-1 back along the road,
 * +1 forward). Forward is (nz, -nx) for a normal to the driver's right.
 */
function kitCap(f, kit, side, dir, sideOf, positions, normals, colours, indices) {
  const nx = dir * f.nz;
  const nz = -dir * f.nx;
  for (const cap of kitCaps(kit)) {
    const base = positions.length / 3;
    for (const pt of cap.points) {
      const q = sideOf(f, side, pt.d, pt.y);
      kitPush3(positions, q.x, q.y, q.z);
      kitPush3(normals, nx, 0, nz);
      kitPush3(colours, cap.colour[0], cap.colour[1], cap.colour[2]);
    }
    // Fan triangulation of the convex quad, wound to face (nx, 0, nz).
    const m = cap.points.length;
    const flip = kitFanFlip(positions, base, nx, nz);
    for (let k = 1; k < m - 1; k++) {
      if (flip) indices.push(base, base + k + 1, base + k);
      else indices.push(base, base + k, base + k + 1);
    }
  }
}

function kitFanFlip(positions, base, nx, nz) {
  const p = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  const a = p(base);
  const b = p(base + 1);
  const c = p(base + 2);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cx = u[1] * v[2] - u[2] * v[1];
  const cz = u[0] * v[1] - u[1] * v[0];
  return cx * nx + cz * nz < 0;
}


/* --- hwkit.js --- */
// Highway kit (worlds-plan.md §4.9, WP10): the motorway around the engine's
// one-way carriageway.
//
// The engine drives the highway on a single one-way carriageway (the lane
// table of synth/highway.js). With no oncoming lanes the ego drives the lane
// next to the +n edge (the driver's right), so the median and the oncoming
// carriageway lie on that side, as on a left-hand-traffic motorway. This kit
// builds the rest of the motorway as scenery swept along the live road
// samples, like the street kits (kits.js):
//
//   driver's left (-n)   hard shoulder, guardrail, noise wall where placed
//   driver's right (+n)  inner shoulder and a paved median with a concrete
//                        barrier, the mirrored carriageway (as wide as the
//                        engine's, with the same lane count), its hard
//                        shoulder, guardrail, and a noise wall where placed
//
// and overpasses, sign gantries and noise walls placed along the road from the
// scene seed (createHighwayFeatures). The paved strips and the mirrored
// carriageway are drawn with the engine's own road material, so asphalt,
// markings, light and fog match the road; everything else is one Lambert mesh
// with vertex colours.
//
// Offsets are metres outward from the carriageway edge (the node's half-width
// w). Offsets on the right from the mirrored carriageway on add its width, 2w
// (the `dw: 2` of a profile point). Heights are metres above the road surface.
//
// Right-hand traffic (WP11, opts.hand -1): the ego drives the lane next to
// the -n edge, so the whole cross-section is reflected about the centre line,
// node by node: "left" and "right" below then read "outer" and "median" side,
// on the driver's right and left. Along the road nothing changes, so gantry
// signs still face the traffic of their carriageway.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Bump when the kit's geometry or the features a seed gets change. */
const HIGHWAY_KIT_VERSION = 1;

/** Random stream of the kit's features (a stream of the scene seed). */
const HIGHWAY_KIT_STREAM = 'highway/kit/v1';
const HIGHWAY_KIT = Object.freeze({
  // Driver's left: hard shoulder to 2.5 m, guardrail face at 3 m, noise wall
  // face at 4.5 m.
  left: Object.freeze({ shoulder: 2.5, rail: 3.0, wall: 4.5 }),
  // Driver's right: inner shoulder to 0.75 m, median barrier centred at 2 m,
  // paving to 4 m where the mirrored carriageway starts; from `farShoulder`
  // on, add 2w: hard shoulder to 6.5 + 2w, guardrail face at 7 + 2w, noise
  // wall face at 8.5 + 2w.
  right: Object.freeze({ shoulder: 0.75, barrier: 2.0, far: 4.0, farShoulder: 6.5, rail: 7.0, wall: 8.5 }),
  // W-beam guardrail on posts every 4 m.
  rail: Object.freeze({
    bottom: 0.45, top: 0.76, depth: 0.12, groove: 0.05, grooveBottom: 0.56, grooveTop: 0.65,
    postEvery: 4, post: 0.12, postBottom: -0.3, postTop: 0.72,
  }),
  // Concrete step barrier: [half-width, height] from its foot to its top.
  barrier: Object.freeze([
    Object.freeze([0.32, -0.05]),
    Object.freeze([0.27, 0.08]),
    Object.freeze([0.12, 0.33]),
    Object.freeze([0.1, 0.85]),
  ]),
  // Noise wall panels between posts every 4 m.
  wall: Object.freeze({ bottom: -1.0, top: 4.0, thick: 0.25, postEvery: 4, postWidth: 0.2, postDepth: 0.12 }),
  // Overpass: a single-span deck 5.3 m clear above the road, on abutments
  // set back 1 m behind the noise walls, with earth ramps down to the ground.
  overpass: Object.freeze({
    clearance: 5.3, deck: 1.3, halfWidth: 6, parapet: 1.0, parapetThick: 0.3,
    abutment: 1.5, abutmentHalf: 7, setback: 1.0, ramp: 60, rampHalf: 6, roadHalf: 4, slope: 1.5, bury: 1.5,
  }),
  // Sign gantry over one carriageway: posts behind the guardrail and in the
  // median, a box beam, two blue signs facing the traffic.
  gantry: Object.freeze({
    post: 0.5, top: 7.6, beamBottom: 6.7, beamTop: 7.5, beamDepth: 0.8, leftPost: 3.6, farPost: 0.6,
    signWidth: 4.6, signHeight: 2.6, signBottom: 5.6, border: 0.12, signThick: 0.08,
  }),
  // Flat ground kept beyond the outermost piece (m).
  apronMargin: 0.6,
  // Samples between rail, barrier and wall cross-sections (samples are ~1 m).
  stride: 2,
});

/** Where the features go. Node counts (a node is 10 m). */
const HIGHWAY_FEATURE_RULES = Object.freeze({
  // The first overpass, then one every 1.2-2.5 km.
  firstOverpass: Object.freeze({ min: 60, max: 110 }),
  overpassGap: Object.freeze({ min: 120, max: 250 }),
  // Chance of a gantry over each carriageway between two overpasses, at least
  // `clear` nodes from both.
  gantry: 0.7,
  farGantry: 0.5,
  clear: 15,
  // Chance of a noise wall on each side between two overpasses, and its length.
  wall: 0.35,
  wallLength: Object.freeze({ min: 30, max: 110 }),
});

// Linear vertex colours (the material multiplies them with the light).
const HK_COLOURS = Object.freeze({
  rail: Object.freeze([0.56, 0.58, 0.59]),
  railDark: Object.freeze([0.36, 0.38, 0.39]),
  post: Object.freeze([0.42, 0.43, 0.44]),
  concrete: Object.freeze([0.6, 0.59, 0.56]),
  concreteDark: Object.freeze([0.36, 0.36, 0.34]),
  panel: Object.freeze([0.44, 0.52, 0.46]),
  wallBack: Object.freeze([0.5, 0.49, 0.46]),
  wallPost: Object.freeze([0.24, 0.25, 0.26]),
  earth: Object.freeze([0.2, 0.29, 0.12]),
  asphalt: Object.freeze([0.2, 0.2, 0.2]),
  steel: Object.freeze([0.5, 0.52, 0.54]),
  signBlue: Object.freeze([0.03, 0.12, 0.45]),
  signWhite: Object.freeze([0.88, 0.88, 0.88]),
});

/**
 * Offsets of the cross-section from the centre line for a carriageway of
 * half-width w (metres, all positive; left pieces lie on the -n side).
 */
function highwayKitOffsets(w) {
  const K = HIGHWAY_KIT;
  return {
    left: { shoulder: w + K.left.shoulder, rail: w + K.left.rail, wall: w + K.left.wall, outer: w + K.left.wall + K.wall.thick },
    right: {
      shoulder: w + K.right.shoulder,
      barrier: w + K.right.barrier,
      far: w + K.right.far,
      farEnd: 3 * w + K.right.far,
      farShoulder: 3 * w + K.right.farShoulder,
      rail: 3 * w + K.right.rail,
      wall: 3 * w + K.right.wall,
      outer: 3 * w + K.right.wall + K.wall.thick,
    },
  };
}

/**
 * Metres of flat ground beyond the carriageway edge the kit needs (the
 * terrain apron): the outer face of the right noise wall plus a margin.
 */
function highwayKitApron(w) {
  const o = highwayKitOffsets(w);
  return Math.round((o.right.outer - w + HIGHWAY_KIT.apronMargin) * 1000) / 1000;
}

/** Traffic hand as a sign: -1 for right-hand traffic (-1 or 'right'), else 1. */
function hkHand(hand) {
  return hand === -1 || hand === 'right' ? -1 : 1;
}

/**
 * Collision distances from the centre line ({ left, right }, metres, the
 * driver's left and right): the guardrail face on the outer side, the foot of
 * the median barrier on the other. hand: 1 / 'left' (default) puts the
 * guardrail on the left, -1 / 'right' on the right.
 */
function highwayKitWalls(w, hand) {
  const rail = w + HIGHWAY_KIT.left.rail;
  const barrier = w + HIGHWAY_KIT.right.barrier - HIGHWAY_KIT.barrier[0][0];
  return hkHand(hand) < 0 ? { left: barrier, right: rail } : { left: rail, right: barrier };
}

// --- features ------------------------------------------------------------------

/**
 * Overpasses, gantries and noise walls of a highway, laid out from rng (a
 * createSynthRng on HIGHWAY_KIT_STREAM of the scene seed) in blocks between
 * consecutive overpasses. Every block draws the same eleven numbers in the
 * same order, so the layout is a pure function of the seed, whatever order
 * the road is asked for in.
 *
 * Returns { inRange(from, to), stats() }. inRange gives the features touching
 * nodes from..to: { overpasses: [node], gantries: [{ node, far }], walls:
 * [{ side, from, to }] } (side -1 left, 1 right; walls run over whole nodes).
 */
function createHighwayFeatures(rng) {
  const R = HIGHWAY_FEATURE_RULES;
  const overpasses = [];
  const gantries = [];
  const walls = [];
  let end = 0;
  const int = (lo, hi, u) => lo + Math.min(hi - lo, Math.floor(u * (hi - lo + 1)));
  function block() {
    const start = end;
    const first = overpasses.length === 0;
    const len = first ? int(R.firstOverpass.min, R.firstOverpass.max, rng.next()) : int(R.overpassGap.min, R.overpassGap.max, rng.next());
    const u = [];
    for (let i = 0; i < 10; i++) u.push(rng.next());
    const stop = start + len;
    const room = len - 2 * R.clear;
    const here = [];
    if (room > 0) {
      if (u[0] < R.gantry) here.push({ node: start + R.clear + Math.floor(u[1] * room), far: false });
      // A gantry over the other carriageway, kept two nodes from the first
      // (their median posts would meet).
      if (u[2] < R.farGantry) {
        const node = start + R.clear + Math.floor(u[3] * room);
        if (!here.length || Math.abs(here[0].node - node) >= 2) here.push({ node: node, far: true });
      }
    }
    here.sort((a, b) => a.node - b.node);
    for (const g of here) gantries.push(Object.freeze(g));
    for (const [side, p, a, b] of [[-1, u[4], u[5], u[6]], [1, u[7], u[8], u[9]]]) {
      if (p >= R.wall) continue;
      const length = Math.min(len, int(R.wallLength.min, R.wallLength.max, b));
      const from = start + Math.floor(a * (len - length + 1));
      walls.push(Object.freeze({ side: side, from: from, to: from + length }));
    }
    overpasses.push(stop);
    end = stop;
  }
  function upTo(node) {
    while (end <= node) block();
  }
  return {
    inRange(from, to) {
      upTo(to + 1);
      return {
        overpasses: overpasses.filter((k) => k >= from && k <= to),
        gantries: gantries.filter((g) => g.node >= from && g.node <= to),
        walls: walls.filter((w) => w.to >= from && w.from <= to),
      };
    },
    stats: () => ({ laidOut: end, overpasses: overpasses.length, gantries: gantries.length, walls: walls.length }),
  };
}

// --- geometry helpers --------------------------------------------------------

function hkMesh() {
  return { positions: [], normals: [], colours: [], indices: [] };
}

function hkCross(a, b, c) {
  const u0 = b[0] - a[0];
  const u1 = b[1] - a[1];
  const u2 = b[2] - a[2];
  const v0 = c[0] - a[0];
  const v1 = c[1] - a[1];
  const v2 = c[2] - a[2];
  return [u1 * v2 - u2 * v1, u2 * v0 - u0 * v2, u0 * v1 - u1 * v0];
}

/** One flat quad c0..c3 (in order around it), facing n (unit), one colour. */
function hkQuad(m, c0, c1, c2, c3, n, colour) {
  const base = m.positions.length / 3;
  for (const c of [c0, c1, c2, c3]) {
    m.positions.push(c[0], c[1], c[2]);
    m.normals.push(n[0], n[1], n[2]);
    m.colours.push(colour[0], colour[1], colour[2]);
  }
  const x = hkCross(c0, c1, c2);
  if (x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0) m.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  else m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Unit normal of quad c0..c2 turned to agree with `hint`. */
function hkFaceNormal(c0, c1, c2, hint) {
  let x = hkCross(c0, c1, c2);
  const l = Math.hypot(x[0], x[1], x[2]) || 1;
  x = [x[0] / l, x[1] / l, x[2] / l];
  return x[0] * hint[0] + x[1] * hint[1] + x[2] * hint[2] < 0 ? [-x[0], -x[1], -x[2]] : x;
}

/** World point (origin-relative) at offset p { d, dw, y } on `side` of frame f. */
function hkAt(f, side, p, ox, oz) {
  const off = side * (f.w * (1 + (p.dw || 0)) + p.d);
  return [f.x - ox + f.nx * off, f.y + (p.y || 0), f.z - oz + f.nz * off];
}

/** Frame indices i0..i1 every `stride`, always ending on i1. */
function hkSteps(i0, i1, stride) {
  const out = [];
  for (let i = i0; i < i1; i += stride) out.push(i);
  out.push(i1);
  return out;
}

/**
 * Sweep one face (a -> b in the cross-section, 2D normal n = [outward, up])
 * along the frames `steps` on `side`.
 */
function hkSweep(m, frames, steps, side, face, ox, oz) {
  const base = m.positions.length / 3;
  for (const i of steps) {
    const f = frames[i];
    const A = hkAt(f, side, face.a, ox, oz);
    const B = hkAt(f, side, face.b, ox, oz);
    const nx = side * face.n[0] * f.nx;
    const nz = side * face.n[0] * f.nz;
    m.positions.push(A[0], A[1], A[2], B[0], B[1], B[2]);
    m.normals.push(nx, face.n[1], nz, nx, face.n[1], nz);
    m.colours.push(face.colour[0], face.colour[1], face.colour[2], face.colour[0], face.colour[1], face.colour[2]);
  }
  // Winding from the first quad: (A0, B0, A1) must face the normal.
  const p = (i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]];
  const x = hkCross(p(base), p(base + 1), p(base + 2));
  const flip = x[0] * m.normals[3 * base] + x[1] * m.normals[3 * base + 1] + x[2] * m.normals[3 * base + 2] < 0;
  for (let q = 0; q < steps.length - 1; q++) {
    const a0 = base + 2 * q;
    if (flip) m.indices.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
    else m.indices.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
  }
}

/**
 * Faces of a closed cross-section polygon (points { d, dw, y } wound
 * counter-clockwise with d to the right and y up), each with its outward 2D
 * normal. colourOf(i) gives the colour of the edge from point i.
 */
function hkProfile(points, colourOf) {
  const faces = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const ed = b.d - a.d;
    const ey = b.y - a.y;
    const l = Math.hypot(ed, ey) || 1;
    faces.push({ a: a, b: b, n: [ey / l, -ed / l], colour: colourOf(i) });
  }
  return faces;
}

/** Cap of a convex cross-section polygon at frame f, facing dir (-1 back, 1 ahead). */
function hkCap(m, f, side, points, dir, colour, ox, oz) {
  const n = [dir * f.nz, 0, -dir * f.nx];
  const base = m.positions.length / 3;
  const c = points.map((p) => hkAt(f, side, p, ox, oz));
  for (const q of c) {
    m.positions.push(q[0], q[1], q[2]);
    m.normals.push(n[0], n[1], n[2]);
    m.colours.push(colour[0], colour[1], colour[2]);
  }
  // Fan from the first point, wound to face n (the polygon is convex).
  const x = hkCross(c[0], c[1], c[2]);
  const flip = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0;
  for (let k = 1; k < c.length - 1; k++) {
    if (flip) m.indices.push(base, base + k + 1, base + k);
    else m.indices.push(base, base + k, base + k + 1);
  }
}

/** Box at frame f on `side`: offsets d0..d1 (+ dw * w), heights y0..y1, `half` metres along the road each way. */
function hkFrameBox(m, f, side, d0, d1, dw, y0, y1, half, colour, ox, oz) {
  const tx = f.nz;
  const tz = -f.nx;
  const at = (d, u, y) => {
    const q = hkAt(f, side, { d: d, dw: dw, y: y }, ox, oz);
    return [q[0] + tx * u, q[1], q[2] + tz * u];
  };
  const out = [side * f.nx, 0, side * f.nz];
  const fwd = [tx, 0, tz];
  // Inner and outer faces, back and front faces, top.
  hkQuad(m, at(d0, -half, y0), at(d0, half, y0), at(d0, half, y1), at(d0, -half, y1), [-out[0], 0, -out[2]], colour);
  hkQuad(m, at(d1, -half, y0), at(d1, half, y0), at(d1, half, y1), at(d1, -half, y1), out, colour);
  hkQuad(m, at(d0, -half, y0), at(d1, -half, y0), at(d1, -half, y1), at(d0, -half, y1), [-fwd[0], 0, -fwd[2]], colour);
  hkQuad(m, at(d0, half, y0), at(d1, half, y0), at(d1, half, y1), at(d0, half, y1), fwd, colour);
  hkQuad(m, at(d0, -half, y1), at(d1, -half, y1), at(d1, half, y1), at(d0, half, y1), [0, 1, 0], colour);
}

/**
 * Local frame of a node pose { x, y, z, nx, nz }: u along the road (forward
 * is (nz, -nx)), v from the centre line toward the median (along +n, or -n
 * for h -1), y absolute.
 */
function hkLocal(pose, ox, oz, h) {
  const tx = pose.nz;
  const tz = -pose.nx;
  const nx = h * pose.nx;
  const nz = h * pose.nz;
  return {
    at: (u, v, y) => [pose.x - ox + tx * u + nx * v, y, pose.z - oz + tz * u + nz * v],
    t: [tx, 0, tz],
    n: [nx, 0, nz],
  };
}

/**
 * Box in a local frame: u0..u1, v0..v1, y0..y1. colours: { u0, u1, v0, v1,
 * top, bottom } (missing: `colour`); skip: faces left out.
 */
function hkLocalBox(m, L, u0, u1, v0, v1, y0, y1, colour, colours, skip) {
  const c = colours || {};
  const s = skip || {};
  const col = (k) => c[k] || colour;
  const neg = (a) => [-a[0], -a[1], -a[2]];
  if (!s.u0) hkQuad(m, L.at(u0, v0, y0), L.at(u0, v1, y0), L.at(u0, v1, y1), L.at(u0, v0, y1), neg(L.t), col('u0'));
  if (!s.u1) hkQuad(m, L.at(u1, v0, y0), L.at(u1, v1, y0), L.at(u1, v1, y1), L.at(u1, v0, y1), L.t, col('u1'));
  if (!s.v0) hkQuad(m, L.at(u0, v0, y0), L.at(u1, v0, y0), L.at(u1, v0, y1), L.at(u0, v0, y1), neg(L.n), col('v0'));
  if (!s.v1) hkQuad(m, L.at(u0, v1, y0), L.at(u1, v1, y0), L.at(u1, v1, y1), L.at(u0, v1, y1), L.n, col('v1'));
  if (!s.top) hkQuad(m, L.at(u0, v0, y1), L.at(u1, v0, y1), L.at(u1, v1, y1), L.at(u0, v1, y1), [0, 1, 0], col('top'));
  if (!s.bottom) hkQuad(m, L.at(u0, v0, y0), L.at(u1, v0, y0), L.at(u1, v1, y0), L.at(u0, v1, y0), [0, -1, 0], col('bottom'));
}

/** Small integer hash of (a, b) in [0, 1), for sign text that never changes. */
function hkHash(a, b) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

// --- cross-section -------------------------------------------------------------

function hkRailPoints(d, dw) {
  const R = HIGHWAY_KIT.rail;
  const P = (dd, y) => ({ d: d + dd, dw: dw, y: y });
  return [
    P(0, R.bottom), P(R.depth, R.bottom), P(R.depth, R.top), P(0, R.top),
    P(0, R.grooveTop), P(R.groove, R.grooveTop), P(R.groove, R.grooveBottom), P(0, R.grooveBottom),
  ];
}

function hkRailFaces(d, dw) {
  // Edge 5 is the groove face, set back from the beam's face.
  return hkProfile(hkRailPoints(d, dw), (i) => (i === 5 ? HK_COLOURS.railDark : HK_COLOURS.rail));
}

function hkRailCap(d, dw) {
  const R = HIGHWAY_KIT.rail;
  return [{ d: d, dw: dw, y: R.bottom }, { d: d + R.depth, dw: dw, y: R.bottom }, { d: d + R.depth, dw: dw, y: R.top }, { d: d, dw: dw, y: R.top }];
}

function hkBarrierPoints() {
  const B = HIGHWAY_KIT.barrier;
  const c = HIGHWAY_KIT.right.barrier;
  const pts = [];
  // Counter-clockwise: the foot left to right, up the outer flank, along the
  // top, down the inner flank.
  pts.push({ d: c - B[0][0], dw: 0, y: B[0][1] });
  for (let i = 0; i < B.length; i++) pts.push({ d: c + B[i][0], dw: 0, y: B[i][1] });
  for (let i = B.length - 1; i > 0; i--) pts.push({ d: c - B[i][0], dw: 0, y: B[i][1] });
  return pts;
}

/** End caps of the barrier: its profile is concave, so one trapezoid per step. */
function hkBarrierCaps() {
  const B = HIGHWAY_KIT.barrier;
  const c = HIGHWAY_KIT.right.barrier;
  const caps = [];
  for (let i = 0; i < B.length - 1; i++) {
    caps.push([
      { d: c - B[i][0], dw: 0, y: B[i][1] },
      { d: c + B[i][0], dw: 0, y: B[i][1] },
      { d: c + B[i + 1][0], dw: 0, y: B[i + 1][1] },
      { d: c - B[i + 1][0], dw: 0, y: B[i + 1][1] },
    ]);
  }
  return caps;
}

function hkWallPoints(d, dw) {
  const W = HIGHWAY_KIT.wall;
  return [{ d: d, dw: dw, y: W.bottom }, { d: d + W.thick, dw: dw, y: W.bottom }, { d: d + W.thick, dw: dw, y: W.top }, { d: d, dw: dw, y: W.top }];
}

function hkWallFaces(d, dw) {
  // Bottom (buried), back, top, front (the panels face the road).
  const cols = [HK_COLOURS.wallBack, HK_COLOURS.wallBack, HK_COLOURS.concrete, HK_COLOURS.panel];
  return hkProfile(hkWallPoints(d, dw), (i) => cols[i]).filter((f, i) => i !== 0);
}

/** Every `every` metres along the road (sample positions are k * 10 m). */
function hkPostAt(f, every) {
  const m = Math.round(f.k * 10);
  return Math.abs(f.k * 10 - m) < 1e-6 && m % every === 0;
}

// --- road strips (engine road material) ---------------------------------------

// laneParam of paving with no markings: a half-width so large that the
// marking shader's lines fall outside the u range used (0.3-0.4).
const HK_PLAIN = Object.freeze([100, 1, 0]);

function hkRoadStrip(r, frames, i0, i1, side, p0, p1, marked, kBase, ox, oz) {
  const base = r.positions.length / 3;
  const phase = (((8 * kBase) % 10) + 10) % 10 / 5;
  for (let i = i0; i <= i1; i++) {
    const f = frames[i];
    const A = hkAt(f, side, p0, ox, oz);
    const B = hkAt(f, side, p1, ox, oz);
    // The engine's road surface is 1 cm above its centre samples.
    A[1] += 0.01;
    B[1] += 0.01;
    // 16 v per 10 nodes, as the engine's road ribbon; the dash pattern repeats
    // every 2 v, so a chunk continues its neighbour's phase.
    const v = 1.6 * (f.k - kBase) + phase;
    r.positions.push(A[0], A[1], A[2], B[0], B[1], B[2]);
    r.normals.push(0, 1, 0, 0, 1, 0);
    if (marked) {
      r.uvs.push(0, v, 1, v);
      const lanes = f.lanes > 0 ? f.lanes : 2;
      r.lanes.push(f.w, lanes, -1, f.w, lanes, -1);
    } else {
      r.uvs.push(0.3, v, 0.4, v);
      r.lanes.push(HK_PLAIN[0], HK_PLAIN[1], HK_PLAIN[2], HK_PLAIN[0], HK_PLAIN[1], HK_PLAIN[2]);
    }
  }
  const p = (i) => [r.positions[3 * i], r.positions[3 * i + 1], r.positions[3 * i + 2]];
  const x = hkCross(p(base), p(base + 1), p(base + 2));
  const flip = x[1] < 0;
  for (let q = 0; q < i1 - i0; q++) {
    const a0 = base + 2 * q;
    if (flip) r.indices.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
    else r.indices.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
  }
}

// --- placed pieces ---------------------------------------------------------------

function hkOverpass(m, pose, groundAt, ox, oz, h) {
  const O = HIGHWAY_KIT.overpass;
  const W = HIGHWAY_KIT.wall;
  const off = highwayKitOffsets(pose.w);
  const L = hkLocal(pose, ox, oz, h);
  const yU = pose.top + O.clearance;
  const yT = yU + O.deck;
  // Abutment faces toward the road, behind the noise walls.
  const vL = -(off.left.wall + W.thick + O.setback);
  const vR = off.right.wall + W.thick + O.setback;
  const ground = (v) => {
    let g = null;
    if (groundAt) {
      const q = L.at(0, v, 0);
      try {
        g = groundAt(q[0] + ox, q[2] + oz);
      } catch (_e) {
        g = null;
      }
    }
    return typeof g === 'number' && isFinite(g) ? g : pose.y;
  };
  const C = HK_COLOURS;
  // Deck, from abutment to abutment, and its parapets.
  hkLocalBox(m, L, -O.halfWidth, O.halfWidth, vL - O.abutment, vR + O.abutment, yU, yT, C.concrete, { bottom: C.concreteDark, top: C.asphalt });
  for (const [u0, u1] of [[-O.halfWidth, -O.halfWidth + O.parapetThick], [O.halfWidth - O.parapetThick, O.halfWidth]]) {
    hkLocalBox(m, L, u0, u1, vL - O.abutment, vR + O.abutment, yT, yT + O.parapet, C.concrete, null, { bottom: true });
  }
  for (const dir of [-1, 1]) {
    const v0 = dir < 0 ? vL - O.abutment : vR + O.abutment;
    const face = dir < 0 ? vL : vR;
    const g0 = ground(v0);
    // Abutment wall under the deck end.
    const a0 = Math.min(face, v0);
    const a1 = Math.max(face, v0);
    hkLocalBox(m, L, -O.abutmentHalf, O.abutmentHalf, a0, a1, Math.min(g0, pose.y) - O.bury, yU, C.concrete, null, { bottom: true });
    // Earth ramp from the deck top down to the ground, outward.
    const v1 = v0 + dir * O.ramp;
    const g1 = ground(v1);
    const gm = ground(v0 + dir * O.ramp * 0.5);
    const yb = Math.min(g0, gm, g1, pose.y) - O.bury;
    const h0 = yT;
    const h1 = Math.max(g1, yb + 0.5);
    const half = (h) => O.rampHalf + O.slope * (h - yb);
    const s0 = [L.at(-half(h0), v0, yb), L.at(-O.rampHalf, v0, h0), L.at(O.rampHalf, v0, h0), L.at(half(h0), v0, yb)];
    const s1 = [L.at(-half(h1), v1, yb), L.at(-O.rampHalf, v1, h1), L.at(O.rampHalf, v1, h1), L.at(half(h1), v1, yb)];
    const out = [dir * L.n[0], 0, dir * L.n[2]];
    const up = [0, 1, 0];
    // Top: earth edges and the crossing road.
    const road0 = [L.at(-O.roadHalf, v0, h0), L.at(O.roadHalf, v0, h0)];
    const road1 = [L.at(-O.roadHalf, v1, h1), L.at(O.roadHalf, v1, h1)];
    hkQuad(m, s0[1], road0[0], road1[0], s1[1], hkFaceNormal(s0[1], road0[0], road1[0], up), C.earth);
    hkQuad(m, road0[0], road0[1], road1[1], road1[0], hkFaceNormal(road0[0], road0[1], road1[1], up), C.asphalt);
    hkQuad(m, road0[1], s0[2], s1[2], road1[1], hkFaceNormal(road0[1], s0[2], s1[2], up), C.earth);
    // Flanks.
    const minusT = [-L.t[0], 0, -L.t[2]];
    hkQuad(m, s0[0], s0[1], s1[1], s1[0], hkFaceNormal(s0[0], s0[1], s1[1], [minusT[0], 0.5, minusT[2]]), C.earth);
    hkQuad(m, s0[2], s0[3], s1[3], s1[2], hkFaceNormal(s0[2], s0[3], s1[3], [L.t[0], 0.5, L.t[2]]), C.earth);
    // Wing wall at the abutment (facing the road) and the far end.
    hkQuad(m, s0[0], s0[1], s0[2], s0[3], [-out[0], 0, -out[2]], C.concrete);
    hkQuad(m, s1[0], s1[1], s1[2], s1[3], out, C.earth);
  }
}

function hkSign(m, L, node, index, uFace, facing, vc, pose) {
  const G = HIGHWAY_KIT.gantry;
  const C = HK_COLOURS;
  // facing -1: the sign faces -u (traffic driving +u sees it).
  const y0 = pose.y + G.signBottom;
  const y1 = y0 + G.signHeight;
  const v0 = vc - G.signWidth / 2;
  const v1 = vc + G.signWidth / 2;
  const back = uFace;
  const front = uFace + facing * G.signThick;
  const u0 = Math.min(back, front);
  const u1 = Math.max(back, front);
  const frontKey = facing < 0 ? 'u0' : 'u1';
  const cols = { [frontKey]: C.signWhite };
  hkLocalBox(m, L, u0, u1, v0, v1, y0, y1, C.steel, cols);
  const n = facing < 0 ? [-L.t[0], 0, -L.t[2]] : L.t;
  const b = G.border;
  const uBlue = front + facing * 0.04;
  hkQuad(m, L.at(uBlue, v0 + b, y0 + b), L.at(uBlue, v1 - b, y0 + b), L.at(uBlue, v1 - b, y1 - b), L.at(uBlue, v0 + b, y1 - b), n, C.signBlue);
  // Three lines of "text", the same for this gantry on every load.
  const uText = uBlue + facing * 0.03;
  for (let line = 0; line < 3; line++) {
    const w = (0.45 + 0.4 * hkHash(node * 4 + index, line)) * (G.signWidth - 2 * b - 0.6);
    const ty = y1 - b - 0.5 - line * 0.65;
    const tv = v0 + b + 0.3;
    hkQuad(m, L.at(uText, tv, ty - 0.22), L.at(uText, tv + w, ty - 0.22), L.at(uText, tv + w, ty), L.at(uText, tv, ty), n, C.signWhite);
  }
}

function hkGantry(m, pose, far, ox, oz, h) {
  const G = HIGHWAY_KIT.gantry;
  const C = HK_COLOURS;
  const off = highwayKitOffsets(pose.w);
  const L = hkLocal(pose, ox, oz, h);
  // Posts: behind the left guardrail and in the median for the engine's
  // carriageway; in the median and behind the far guardrail for the other.
  const vA = far ? off.right.barrier : -(pose.w + G.leftPost);
  const vB = far ? off.right.rail + G.farPost : off.right.barrier;
  const hp = G.post / 2;
  for (const v of [vA, vB]) hkLocalBox(m, L, -hp, hp, v - hp, v + hp, pose.y - 0.5, pose.y + G.top, C.steel, null, { bottom: true });
  const hb = G.beamDepth / 2;
  hkLocalBox(m, L, -hb, hb, vA - hp, vB + hp, pose.y + G.beamBottom, pose.y + G.beamTop, C.steel);
  // Signs on the beam's face toward the traffic: -u for the engine's
  // carriageway (driven +u), +u for the other (driven -u).
  const facing = far ? 1 : -1;
  const centre = far ? (off.right.far + off.right.farEnd) / 2 : 0;
  const half = pose.w / 2;
  hkSign(m, L, pose.node, 0, facing * hb, facing, centre - half, pose);
  hkSign(m, L, pose.node, 1, facing * hb, facing, centre + half, pose);
}

// --- builder -------------------------------------------------------------------

/**
 * Vertex arrays of the highway kit along one stretch of road.
 *
 * frames: road samples in order, as for buildKerbArrays, each { x, y, z, nx,
 *   nz, w, lanes, k, kit }: lanes the carriageway's lane count there (the
 *   mirrored carriageway's markings) and k the sample's position in nodes
 *   (node index + sample / 10). Frames whose kit has `highway` get the kit;
 *   the last frame closes the stretch.
 * opts: { originX, originZ, capStart, capEnd,
 *   hand: 1 / 'left' (default) or -1 / 'right': right-hand traffic reflects
 *     the cross-section about the centre line (see the header),
 *   walls: [{ side, from, to }]  noise walls (whole nodes; side -1 the
 *     ego's outer side, 1 beyond the far carriageway),
 *   objects: [{ type: 'overpass' | 'gantry', far, node, pose }]  with pose
 *     { x, y, z, nx, nz, w, top, node } of the node (top: the highest road
 *     surface under the piece),
 *   groundAt(x, z)  ground height in world coordinates, or null }
 *
 * Returns { kit: { positions, normals, colours, indices }, road: { positions,
 * normals, uvs, lanes, indices }, runs, triangles } (plain arrays): kit for
 * the Lambert mesh, road for the engine's road material (uv and the
 * laneParam attribute as the engine's ribbon has them).
 */
function buildHighwayArrays(frames, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  // Every side below is the side in left-hand traffic; times h, the side of n.
  const h = hkHand(o.hand);
  const kit = hkMesh();
  const road = { positions: [], normals: [], uvs: [], lanes: [], indices: [] };
  const runs = [];
  const n = Array.isArray(frames) ? frames.length : 0;
  if (n < 2) return { kit, road, runs, triangles: 0 };

  let s = 0;
  while (s < n - 1) {
    const k0 = frames[s].kit || null;
    let e = s + 1;
    while (e < n - 1 && (frames[e].kit || null) === k0) e++;
    if (k0 && k0.highway) runs.push({ kit: k0, s, e });
    s = e;
  }

  const K = HIGHWAY_KIT;
  const kBase = Math.floor(frames[0].k);
  const stride = Math.max(1, K.stride | 0);
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    // Paving and the mirrored carriageway.
    hkRoadStrip(road, frames, run.s, run.e, -h, { d: 0 }, { d: K.left.shoulder }, false, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: 0 }, { d: K.right.far }, false, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: K.right.far }, { d: K.right.far, dw: 2 }, true, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: K.right.far, dw: 2 }, { d: K.right.farShoulder, dw: 2 }, false, kBase, ox, oz);

    const steps = hkSteps(run.s, run.e, stride);
    const capStart = run.s > 0 || o.capStart !== false;
    const capEnd = run.e < n - 1 || o.capEnd !== false;
    // Guardrails: left, and beyond the mirrored carriageway.
    for (const [side, d, dw] of [[-h, K.left.rail, 0], [h, K.right.rail, 2]]) {
      for (const face of hkRailFaces(d, dw)) hkSweep(kit, frames, steps, side, face, ox, oz);
      if (capStart) hkCap(kit, frames[run.s], side, hkRailCap(d, dw), -1, HK_COLOURS.rail, ox, oz);
      if (capEnd) hkCap(kit, frames[run.e], side, hkRailCap(d, dw), 1, HK_COLOURS.rail, ox, oz);
      // Posts on frames run.s .. run.e, but not on the closing frame of the
      // stretch: the next chunk starts there and places it.
      for (let i = run.s; i <= Math.min(run.e, n - 2); i++) {
        if (hkPostAt(frames[i], K.rail.postEvery)) {
          hkFrameBox(kit, frames[i], side, d + K.rail.depth, d + K.rail.depth + K.rail.post, dw, K.rail.postBottom, K.rail.postTop, K.rail.post / 2, HK_COLOURS.post, ox, oz);
        }
      }
    }
    // Median barrier.
    const bp = hkBarrierPoints();
    for (const face of hkProfile(bp, () => HK_COLOURS.concrete)) hkSweep(kit, frames, steps, h, face, ox, oz);
    for (const cap of hkBarrierCaps()) {
      if (capStart) hkCap(kit, frames[run.s], h, cap, -1, HK_COLOURS.concrete, ox, oz);
      if (capEnd) hkCap(kit, frames[run.e], h, cap, 1, HK_COLOURS.concrete, ox, oz);
    }

    // Noise walls over the part of their nodes that lies in this run.
    for (const wall of o.walls || []) {
      const outer = wall.side < 0;
      const side = outer ? -h : h;
      const d = outer ? K.left.wall : K.right.wall;
      const dw = outer ? 0 : 2;
      let i0 = -1;
      let i1 = -1;
      for (let i = run.s; i <= run.e; i++) {
        const k = frames[i].k;
        if (k >= wall.from - 1e-6 && k <= wall.to + 1e-6) {
          if (i0 < 0) i0 = i;
          i1 = i;
        }
      }
      if (i0 < 0 || i1 - i0 < 1) continue;
      for (const face of hkWallFaces(d, dw)) hkSweep(kit, frames, hkSteps(i0, i1, stride), side, face, ox, oz);
      if (Math.abs(frames[i0].k - wall.from) < 1e-6) hkCap(kit, frames[i0], side, hkWallPoints(d, dw), -1, HK_COLOURS.concrete, ox, oz);
      if (Math.abs(frames[i1].k - wall.to) < 1e-6) hkCap(kit, frames[i1], side, hkWallPoints(d, dw), 1, HK_COLOURS.concrete, ox, oz);
      for (let i = i0; i <= Math.min(i1, n - 2); i++) {
        if (hkPostAt(frames[i], K.wall.postEvery)) {
          hkFrameBox(kit, frames[i], side, d - K.wall.postDepth, d, dw, K.wall.bottom, K.wall.top + 0.1, K.wall.postWidth / 2, HK_COLOURS.wallPost, ox, oz);
        }
      }
    }

    // Overpasses and gantries whose node lies in this run (from its first
    // frame up to, not including, its last: a neighbouring run or chunk
    // starts there).
    for (const obj of o.objects || []) {
      if (!(obj.node >= frames[run.s].k - 1e-6 && obj.node < frames[run.e].k - 1e-6)) continue;
      // The pose of the node: given, or the frame on it.
      let pose = obj.pose || null;
      for (let i = run.s; !pose && i <= run.e; i++) {
        const f = frames[i];
        if (Math.abs(f.k - obj.node) < 1e-6) pose = { x: f.x, y: f.y, z: f.z, nx: f.nx, nz: f.nz, w: f.w };
      }
      if (!pose) continue;
      // The highest road surface within 8 m of the node, from the samples.
      let top = typeof pose.top === 'number' && isFinite(pose.top) ? pose.top : pose.y + 0.01;
      for (let i = run.s; i <= run.e; i++) {
        if (Math.abs(frames[i].k - obj.node) <= 0.8) top = Math.max(top, frames[i].y + 0.01);
      }
      const p = Object.assign({}, pose, { top: top, node: obj.node });
      if (obj.type === 'overpass') hkOverpass(kit, p, o.groundAt || null, ox, oz, h);
      else if (obj.type === 'gantry') hkGantry(kit, p, !!obj.far, ox, oz, h);
    }
  }
  return { kit, road, runs, triangles: (kit.indices.length + road.indices.length) / 3 };
}


/* --- rng.js --- */
// Seeded random numbers for synthetic worlds (worlds-plan.md §4.10, WP9).
//
// A synthetic world must be the same road on every load, in Node and in every
// browser, so its numbers come from integer arithmetic only (Math.imul, >>>,
// | 0): cyrb128 hashes the seed text into 128 bits and sfc32 draws from them.
// Floats are made by one exact division, so every caller sees the same values.
//
// A stream name keeps independent sequences apart: the highway layout and,
// later, its scenery draw from different streams of the same seed, so adding a
// draw to one never shifts the other.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** cyrb128 of a string: four unsigned 32-bit words. */
function synthHash(text) {
  const str = String(text);
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * sfc32 generator for (seed, stream). Returns { uint32(), next() in [0, 1),
 * range(lo, hi) in [lo, hi), draws() }.
 */
function createSynthRng(seed, stream) {
  const h = synthHash(String(seed) + '\u0000' + String(stream == null ? '' : stream));
  let a = h[0];
  let b = h[1];
  let c = h[2];
  let d = h[3];
  let draws = 0;
  function uint32() {
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    draws += 1;
    return t >>> 0;
  }
  // Mix the hash in before the first value is used.
  for (let i = 0; i < 12; i++) uint32();
  draws = 0;
  const next = () => uint32() / 4294967296;
  return {
    uint32: uint32,
    next: next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    draws: () => draws,
  };
}


/* --- profile.js --- */
// Curvature profiles (worlds-plan.md §4.10, WP9): a road described by how it
// turns along its length, grown feature by feature as far as it is asked for.
//
// A feature has a length in metres and a curvature that runs linearly from k0
// to k1 over it (1/m; > 0 turns left, the sign of the engine's steer):
//
//   k0 = k1 = 0    a straight
//   k0 = k1 != 0   an arc of radius 1 / |k0|
//   k0 != k1       a clothoid transition
//
// The heading offset Θ(s), the angle turned left between s = 0 and s, is a
// quadratic within each feature and is evaluated in closed form, so a steer
// table derived from it (corridor/steer.js) never drifts however far it runs.
// Before s = 0 the road is straight (Θ = 0).
//
// `next(state)` supplies the features in order, state = { s, theta, count }
// at the start of the feature asked for. The profile keeps every feature (a
// highway has about one per kilometre), so any s can be looked up again.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/**
 * Profile over the features `next` supplies. `opts.maxLength` (m, default
 * 1e8) bounds how far it grows: beyond it thetaAt keeps the last heading.
 */
function createCurvatureProfile(next, opts) {
  const maxLength = opts && opts.maxLength > 0 ? opts.maxLength : 1e8;
  const feats = [];
  let end = 0;
  let endTheta = 0;
  let cursor = 0;

  function grow(s) {
    while (end <= s && end < maxLength) {
      const f = next({ s: end, theta: endTheta, count: feats.length });
      if (!f || !(f.len > 0) || !isFinite(f.len) || typeof f.k0 !== 'number' || !isFinite(f.k0) || typeof f.k1 !== 'number' || !isFinite(f.k1)) {
        throw new Error('curvature profile: unusable feature ' + feats.length + ' at s = ' + end);
      }
      feats.push({ s0: end, len: f.len, k0: f.k0, k1: f.k1, th0: endTheta, kind: typeof f.kind === 'string' ? f.kind : '' });
      endTheta += (f.k0 + f.k1) * 0.5 * f.len;
      end += f.len;
    }
  }

  /** Index of the feature that holds s (0 <= s < end). */
  function find(s) {
    grow(s);
    const c = feats[cursor];
    if (c && c.s0 <= s && s < c.s0 + c.len) return cursor;
    const n = cursor + 1;
    if (n < feats.length && feats[n].s0 <= s && s < feats[n].s0 + feats[n].len) {
      cursor = n;
      return n;
    }
    let lo = 0;
    let hi = feats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (feats[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    cursor = lo;
    return lo;
  }

  function thetaIn(f, s) {
    const u = Math.min(s - f.s0, f.len);
    return f.th0 + f.k0 * u + ((f.k1 - f.k0) * u * u) / (2 * f.len);
  }

  return {
    /** Heading offset (rad, > 0 left) at arc length s. */
    thetaAt(s) {
      if (!(s > 0)) return 0;
      if (s >= maxLength) s = maxLength;
      return thetaIn(feats[find(s)], s);
    },
    /** Curvature (1/m, > 0 left) at arc length s. */
    kappaAt(s) {
      if (!(s >= 0) || s >= maxLength) return 0;
      const f = feats[find(s)];
      return f.k0 + ((f.k1 - f.k0) * (s - f.s0)) / f.len;
    },
    /** Features overlapping [from, to) metres, as copies. */
    features(from, to) {
      const a = from > 0 ? from : 0;
      const b = Math.min(to, maxLength);
      if (!(b > a)) return [];
      grow(b);
      const out = [];
      for (let i = find(a); i < feats.length && feats[i].s0 < b; i++) {
        const f = feats[i];
        out.push({ s0: f.s0, len: f.len, k0: f.k0, k1: f.k1, th0: f.th0, kind: f.kind });
      }
      return out;
    },
    /** Features generated so far, and the length they cover (m). */
    count: () => feats.length,
    length: () => end,
    maxLength: maxLength,
  };
}


/* --- highway.js --- */
// Highway layout rules (worlds-plan.md §4.10, WP9): an endless motorway
// alignment drawn from a seed.
//
// The road alternates a straight (0.5-3 km) with a curve: a clothoid
// transition, an arc of radius 600-2,000 m and a transition back, turning
// 12-45° in all. The heading never leaves ±60° of the heading at node 0 (the
// drift direction), so the road always makes progress: two points of it are
// at least half their distance along the road apart in a straight line, and
// it can never come back near itself (the self-proximity rule, §5).
//
// Each curve is drawn with four numbers, always in the same order: straight
// length, radius, turn and direction. The direction prefers to turn back
// toward the drift direction the further the road has strayed (always at the
// ±60° limit), and a turn away is scaled down to fit inside the limit.
//
// highwayFeatureSource(rng) is the `next` of a curvature profile
// (profile.js); rng is a createSynthRng (rng.js) on the HIGHWAY_STREAM of the
// seed. Compose them as createSteerCorridor(createCurvatureProfile(
// highwayFeatureSource(createSynthRng(seed, HIGHWAY_STREAM)))).
//
// HIGHWAY_LANES and HIGHWAY_DECO are what the facade stamps on every node:
// the engine drives one 3-lane carriageway, and the motorway zone brings the
// highway kit (hwkit.js, WP10), which builds the median and the oncoming
// carriageway beside it as scenery.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Bump when the layout a seed produces changes. */
const HIGHWAY_VERSION = 1;

/** Random stream of the highway layout. */
const HIGHWAY_STREAM = 'highway/layout/v1';

const HW_DEG = Math.PI / 180;
const HIGHWAY_RULES = Object.freeze({
  // Metres of straight before each curve (and at the start).
  straight: Object.freeze({ min: 500, max: 3000 }),
  // Metres of radius of each arc.
  radius: Object.freeze({ min: 600, max: 2000 }),
  // Total turn of one curve, transitions included (rad).
  turn: Object.freeze({ min: 12 * HW_DEG, max: 45 * HW_DEG }),
  // Clothoid transition: R / 8, rounded to 10 m, within [min, max] metres.
  transition: Object.freeze({ ratio: 1 / 8, min: 80, max: 250 }),
  // Largest heading offset from node 0's heading (rad).
  drift: 60 * HW_DEG,
});

/**
 * Lanes of the highway: one carriageway of three 3.5 m lanes, all forward,
 * at 130 km/h (36.1 m/s). With no oncoming lanes the engine puts the ego in
 * the lane next to the +n edge, where the kit's median runs.
 */
const HIGHWAY_LANES = Object.freeze([[1, Object.freeze({ forward: 3, backward: 0, width: 3.5, vmax: 36.1 })]]);

/** Roadside of the highway: the motorway profile (and the highway kit) everywhere. */
const HIGHWAY_DECO = Object.freeze([[1, 'motorway']]);

/** Clothoid length (m) for an arc of radius r. */
function highwayTransition(r) {
  const t = HIGHWAY_RULES.transition;
  return Math.min(t.max, Math.max(t.min, Math.round((r * t.ratio) / 10) * 10));
}

/**
 * Feature source of the highway (see header). Each call returns one feature
 * { len, k0, k1, kind }; a curve is queued as four (straight, transition,
 * arc, transition) and handed out one at a time.
 */
function highwayFeatureSource(rng) {
  const R = HIGHWAY_RULES;
  const queue = [];
  return function highwayNext(state) {
    if (queue.length) return queue.shift();
    const straight = rng.range(R.straight.min, R.straight.max);
    const radius = rng.range(R.radius.min, R.radius.max);
    const want = rng.range(R.turn.min, R.turn.max);
    const u = rng.next();
    // The straight does not turn: the curve starts at the current offset.
    const h = state && typeof state.theta === 'number' && isFinite(state.theta) ? state.theta : 0;
    const strayed = Math.min(1, Math.abs(h) / R.drift);
    const back = h > 0 ? -1 : 1;
    let sign = u < 0.5 + 0.5 * strayed ? back : -back;
    let turn = want;
    if (sign !== back || h === 0) {
      // Turning away: fit the turn inside the drift limit, or turn back.
      const room = R.drift - Math.abs(h);
      if (room < R.turn.min) {
        sign = back;
      } else {
        turn = R.turn.min + (want - R.turn.min) * Math.min(1, (room - R.turn.min) / (R.turn.max - R.turn.min));
      }
    }
    const k = sign / radius;
    const lt = highwayTransition(radius);
    // Total turn = k * (arc + transition): each transition turns k * lt / 2.
    const arc = turn * radius - lt;
    queue.push(
      { len: lt, k0: 0, k1: k, kind: 'transition' },
      { len: arc, k0: k, k1: k, kind: 'arc' },
      { len: lt, k0: k, k1: 0, kind: 'transition' },
    );
    return { len: straight, k0: 0, k1: 0, kind: 'straight' };
  };
}


/* --- suburban.js --- */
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
const SUBURBAN_VERSION = 1;

/** Random stream of the suburban layout. */
const SUBURBAN_STREAM = 'suburban/layout/v1';

const SU_DEG = Math.PI / 180;
const SUBURBAN_RULES = Object.freeze({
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
const SUBURBAN_LANES = Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3.25, vmax: 13.9 })]]);

/** Roadside of the suburban collector: the suburban profile (and street kit) everywhere. */
const SUBURBAN_DECO = Object.freeze([[1, 'suburban']]);

/** Clothoid length (m) for an arc of radius r in a curve turning `turn` rad. */
function suburbanTransition(r, turn) {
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
function suburbanFeatureSource(rng, rules) {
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


/* --- urban.js --- */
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
// This file is bundled into static/js/world.js (its 

/** Bump when the layout a seed produces changes. */
const URBAN_VERSION = 1;

/** Random stream of the urban layout. */
const URBAN_STREAM = 'urban/layout/v1';
const URBAN_RULES = Object.freeze({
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
const URBAN_CORNER = Object.freeze({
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
const URBAN_LANES = Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3.25, vmax: 13.9 })]]);

/** Roadside of the urban street: the urban profile (and street kit) everywhere. */
const URBAN_DECO = Object.freeze([[1, 'urban']]);

/** Unit vector of a heading ('N' +z, 'E' +x, 'W' -x). */
const UR_DIRS = Object.freeze({ N: Object.freeze([0, 1]), E: Object.freeze([1, 0]), W: Object.freeze([-1, 0]) });

/** Engine heading a of a direction (node 0 heads a = π / 2). */
const UR_HEADING = Object.freeze({ N: UR_HALF_PI, E: 0, W: Math.PI });

/**
 * Sign of a turn: +1 left (the engine's positive steer), -1 right. Seen from
 * above with +x east and +z north, the driver's right is the node normal
 * (-tz, tx), so north to east is a left turn.
 */
function urbanTurnSign(from, to) {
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
function createUrbanWalk(rng, rules) {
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
function urbanFeatureSource(rng, rules) {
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


/* --- steer.js --- */
// Steer tables of synthetic worlds, served in chunks (worlds-plan.md §4.6,
// §4.10, WP9).
//
// A synthetic world describes its road by a curvature profile: the heading
// offset Θ(s) at arc length s (synth/profile.js). Node k of the engine road
// stands for s = STEP * k (consecutive nodes are 10 * cos(θ / 2) m apart, a
// shortfall of 4e-5 m per node at R = 600 m), and the steer that creates node
// k + 1 turns the heading by Θ(s[k+1]) - Θ(s[k]).
//
// Steers are quantised to 1e-4 like a pinned corridor (int16 round(bT * 1e4),
// §4.5). What is rounded is each node's cumulative steer, not each step, so
// rounding never accumulates: the live heading stays within 0.5e-4 * RL =
// 2.3e-5 rad of the profile for ever, and steer k is a pure function of k.
// That is what lets the engine's loader fast-forward or restart anywhere.
//
// Steers are computed a chunk (CORRIDOR_CHUNK_NODES) at a time on first use
// and kept in a small cache; a chunk computed again is identical. A profile
// must keep |steer| <= BT_MAX: a step past it is clamped and counted
// (stats().clamped), and the heading then no longer follows the profile.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.
// The engine constants are repeated here; test/synth.test.js checks them
// against constants.js.

/** Engine constants used here: RL, STEP, BT_MAX, and the steer quantum. */
const CORRIDOR_CONSTANTS = Object.freeze({ rl: 0.463, step: 10, btMax: 1.5, quant: 1e4 });

/** Steers per chunk. */
const CORRIDOR_CHUNK_NODES = 1024;

/**
 * Steer corridor over a curvature profile (anything with thetaAt(s)).
 * opts: { chunkNodes = 1024, cacheChunks = 16, maxNodes = 1e7 }. Beyond
 * maxNodes the road runs straight.
 */
function createSteerCorridor(profile, opts) {
  const o = opts || {};
  const K = CORRIDOR_CONSTANTS;
  const N = Number.isInteger(o.chunkNodes) && o.chunkNodes > 0 ? o.chunkNodes : CORRIDOR_CHUNK_NODES;
  const keep = Number.isInteger(o.cacheChunks) && o.cacheChunks > 0 ? o.cacheChunks : 16;
  const maxNodes = o.maxNodes > 0 ? Math.floor(o.maxNodes) : 1e7;
  const limit = Math.round(K.btMax * K.quant);
  const cache = new Map();
  const stats = { computed: 0, hits: 0, clamped: 0 };

  // Cumulative steer of node k, in quanta (an integer).
  function target(k) {
    if (!(k > 0)) return 0;
    const kk = k > maxNodes ? maxNodes : k;
    return Math.round((profile.thetaAt(K.step * kk) / K.rl) * K.quant);
  }

  function compute(c) {
    const q = new Int16Array(N);
    const k0 = c * N;
    let prev = target(k0);
    for (let j = 0; j < N; j++) {
      const t = target(k0 + j + 1);
      let d = t - prev;
      if (d > limit) {
        d = limit;
        stats.clamped += 1;
      } else if (d < -limit) {
        d = -limit;
        stats.clamped += 1;
      }
      q[j] = d;
      prev = t;
    }
    stats.computed += 1;
    return q;
  }

  function chunk(c) {
    let q = cache.get(c);
    if (q) {
      stats.hits += 1;
      // Most recently used last.
      cache.delete(c);
      cache.set(c, q);
      return q;
    }
    q = compute(c);
    cache.set(c, q);
    if (cache.size > keep) cache.delete(cache.keys().next().value);
    return q;
  }

  function quantAt(k) {
    if (!(k >= 0) || !isFinite(k)) return 0;
    const i = Math.floor(k);
    const c = Math.floor(i / N);
    return chunk(c)[i - c * N];
  }

  return {
    chunkNodes: N,
    maxNodes: maxNodes,
    /** Steer that creates node k + 1 (0 before node 0). */
    steerAt: (k) => quantAt(k) / K.quant,
    /** The same steer in quanta of 1e-4. */
    quantAt: quantAt,
    /** Steers k = c * chunkNodes ... + chunkNodes - 1 in quanta (a copy). */
    chunk: (c) => (Number.isInteger(c) && c >= 0 ? chunk(c).slice() : new Int16Array(0)),
    /** Heading offset (rad, > 0 left) the engine reaches at node k: the profile's, rounded. */
    headingOffsetAt: (k) => (target(k) / K.quant) * K.rl,
    /** The profile's own heading offset at node k. */
    profileOffsetAt: (k) => (k > 0 ? profile.thetaAt(K.step * Math.min(k, maxNodes)) : 0),
    stats: () => ({ chunkNodes: N, cached: cache.size, computed: stats.computed, hits: stats.hits, clamped: stats.clamped }),
  };
}


/* --- hash.js --- */
// Canonical JSON and SHA-256 for world packs (worlds-plan.md §4.5, WP12).
//
// The same algorithms as packages/vehicle-content/src/{canonical,sha256}.js
// (sorted keys, no whitespace; synchronous plain-JS SHA-256 over UTF-8), so a
// pack hashes identically in Node and the browser. Copied rather than
// imported to keep this package free of dependencies and the file bundleable
// on its own (WP15); test/pack.test.js checks both against each other and
// against node:crypto. Top-level names are prefixed `pk` / `PK_`.

const PK_SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function pkUtf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** UTF-8 byte length of a string. */
function pkByteLength(str) {
  return pkUtf8Bytes(String(str)).length;
}

/** SHA-256 of a string's UTF-8 bytes, lowercase hex. */
function pkSha256Hex(str) {
  const msg = pkUtf8Bytes(String(str));
  const bitLen = msg.length * 8;
  const total = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  buf[total - 8] = (hi >>> 24) & 255; buf[total - 7] = (hi >>> 16) & 255;
  buf[total - 6] = (hi >>> 8) & 255; buf[total - 5] = hi & 255;
  buf[total - 4] = (lo >>> 24) & 255; buf[total - 3] = (lo >>> 16) & 255;
  buf[total - 2] = (lo >>> 8) & 255; buf[total - 1] = lo & 255;

  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      W[i] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + PK_SHA256_K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  let hex = '';
  for (let i = 0; i < 8; i++) hex += (H[i] >>> 0).toString(16).padStart(8, '0');
  return hex;
}

/** Canonical JSON: sorted keys, no whitespace, undefined keys dropped; throws on non-finite numbers. */
function pkCanonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !isFinite(value)) throw new Error('canonicalJson: non-finite number');
    return JSON.stringify(value === undefined ? null : value);
  }
  if (Array.isArray(value)) return '[' + value.map(pkCanonicalJson).join(',') + ']';
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + pkCanonicalJson(value[k])).join(',') + '}';
}


/* --- pack.js --- */
// World packs: write and read `worlds/<id>/<version>/` (worlds-plan.md §4.5,
// WP12). Pure: works on `{ fileName: text }` maps; the CLI (WP13) and the
// runtime loader (WP15) do the I/O.
//
// A pack holds
//   manifest.json  format, id, version, importer, source (query, box, OSM base
//                  timestamp), projection origin, licence, per-file SHA-256
//                  and byte size, and the import report (provenance counts);
//   network.json   vertices, edges, roundabouts, restrictions, points;
//   areas.json     building footprints (triangulated) and land-use zones;
//   LICENSE, NOTICE.md  the data licence and attribution (ODbL for OSM data).
// JSON files are canonical JSON (sorted keys, no whitespace) plus a newline.
// Coordinates are integer decimetres, and every point list is delta-encoded:
// [x0, z0, x1 - x0, z1 - z0, ...]. Names, refs, building kinds and roof shapes
// go through a per-file string table.
//
// A JSON file's hash is the SHA-256 of its canonical JSON, so reformatting a
// file does not break it but changing any value does; a text file's hash is
// over its text with CRLF read as LF. The pack's identity is the SHA-256 of the
// canonical manifest, which pins every file: a map pins a world by it.
// Reading fails closed: any missing file, bad hash, unknown format or bad
// content is an error, never a partial world.
const WORLD_PACK_FORMAT = 'prompt-drive/world';
const WORLD_PACK_FORMAT_VERSION = 1;
/** Largest file in a pack, in bytes (§4.5; 5 MiB until WP26 brought 10 × 10 km packs). */
const WORLD_PACK_FILE_BUDGET = 16 * 1024 * 1024;
/** Files every pack carries besides manifest.json. */
const WORLD_PACK_FILES = Object.freeze(['network.json', 'areas.json', 'LICENSE', 'NOTICE.md']);

/** World ids: lower-case, digits and dashes, like the content maps' ids. */
const WORLD_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** World versions: like the content maps' versions ("2027.01", "2027.01.2"). */
const WORLD_VERSION_RE = /^\d{4}\.\d{2}(\.\d+)?$/;

const PK_JSON = { 'network.json': true, 'areas.json': true };
const PK_SRC = ['explicit', 'derived', 'heuristic'];
const PK_ONEWAY_SRC = ['explicit', 'implied', 'default'];
const PK_VERTEX_KINDS = [null, 'roundabout', 'mini_roundabout'];

function pkFail(code, message, file) {
  return file ? { ok: false, code, file, message } : { ok: false, code, message };
}

/** [x0, z0, x1, z1, ...] -> [x0, z0, x1 - x0, z1 - z0, ...]. */
function pkDelta(pts) {
  const out = new Array(pts.length);
  for (let k = 0; k < pts.length; k++) out[k] = k < 2 ? pts[k] : pts[k] - pts[k - 2];
  return out;
}

/** Inverse of pkDelta; null when the list is not integers in pairs. */
function pkUndelta(arr) {
  if (!Array.isArray(arr) || arr.length % 2) return null;
  const out = new Array(arr.length);
  for (let k = 0; k < arr.length; k++) {
    if (!Number.isSafeInteger(arr[k])) return null;
    out[k] = k < 2 ? arr[k] : arr[k] + out[k - 2];
  }
  return out;
}

function pkStringTable(values) {
  const set = new Set();
  for (const v of values) if (typeof v === 'string') set.add(v);
  const strings = Array.from(set).sort();
  const index = new Map(strings.map((s, i) => [s, i]));
  return { strings, idx: (v) => (typeof v === 'string' ? index.get(v) : null) };
}

/** LICENSE and NOTICE.md texts for a world. */
function worldLicenceTexts(world) {
  const s = world.source || {};
  if (s.kind === 'fixture') {
    return {
      LICENSE: 'Synthetic test data written for the Prompt Drive test suite.\nIt is not derived from OpenStreetMap. Same licence as Prompt Drive (MIT).\n',
      'NOTICE.md': '# ' + world.id + ' ' + world.version + '\n\nSynthetic test fixture (not OpenStreetMap data), imported by @hcis/world-plan importer v' + world.importer + '.\n',
    };
  }
  const b = s.bbox || {};
  return {
    LICENSE:
      'This world pack contains data from OpenStreetMap.\n' +
      '\n' +
      'Map data (c) OpenStreetMap contributors. It is made available under the\n' +
      'Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n' +
      'Any rights in individual contents of the database are licensed under the\n' +
      'Database Contents License: https://opendatacommons.org/licenses/dbcl/1-0/\n' +
      '\n' +
      'This pack is a derived database. Its producer offers it under the same\n' +
      'licence (ODbL 1.0, share-alike).\n',
    'NOTICE.md':
      '# ' + world.id + ' ' + world.version + '\n\n' +
      'Map data © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0.\n' +
      'See https://www.openstreetmap.org/copyright.\n\n' +
      '- Source: Overpass API response' + (s.osmBase ? ', OSM base ' + s.osmBase : '') + '\n' +
      '- Box (south, west, north, east): ' + [b.south, b.west, b.north, b.east].join(', ') + '\n' +
      '- Produced by @hcis/world-plan importer v' + world.importer + ': roads split into a network, small\n' +
      '  roundabouts collapsed, footprints simplified and triangulated, coordinates projected to a\n' +
      '  local metric frame at the origin in manifest.json and rounded to 0.1 m.\n',
  };
}

/**
 * Write a world (osm/import.js) as pack files. Returns
 * `{ ok: true, files: { name: text }, sha256 }` (sha256: the pack identity),
 * or `{ ok: false, code: 'too_large', file, message }`.
 */
function encodeWorldPack(world) {
  const net = world.network;
  const ns = pkStringTable(net.edges.flatMap((e) => [e.name, e.ref]));
  const network = {
    strings: ns.strings,
    vertices: net.vertices,
    edges: net.edges.map((e) => Object.assign({}, e, { name: ns.idx(e.name), ref: ns.idx(e.ref), geom: pkDelta(e.geom) })),
    roundabouts: net.roundabouts,
    restrictions: net.restrictions,
    points: net.points,
  };
  const ar = world.areas;
  const as = pkStringTable(ar.buildings.flatMap((b) => [b.kind, b.roof]));
  const areas = {
    strings: as.strings,
    buildings: ar.buildings.map((b) =>
      Object.assign({}, b, { kind: as.idx(b.kind), roof: as.idx(b.roof), outer: pkDelta(b.outer), holes: b.holes.map(pkDelta) }),
    ),
    zones: ar.zones.map((z) => Object.assign({}, z, { outer: pkDelta(z.outer), holes: z.holes.map(pkDelta) })),
  };
  const texts = Object.assign(
    { 'network.json': pkCanonicalJson(network) + '\n', 'areas.json': pkCanonicalJson(areas) + '\n' },
    worldLicenceTexts(world),
  );
  const files = {};
  for (const name of WORLD_PACK_FILES) {
    const text = texts[name];
    const bytes = pkByteLength(text);
    if (bytes > WORLD_PACK_FILE_BUDGET) return pkFail('too_large', name + ' is ' + bytes + ' bytes, over the ' + WORLD_PACK_FILE_BUDGET + ' byte budget', name);
    files[name] = { sha256: pkHashText(name, text), bytes };
  }
  const manifest = {
    format: WORLD_PACK_FORMAT,
    format_version: WORLD_PACK_FORMAT_VERSION,
    id: world.id,
    version: world.version,
    importer: { name: '@hcis/world-plan', version: world.importer },
    source: world.source,
    projection: { origin: world.projection.origin, unit: 'dm', axes: 'x east, z south (north is -z), y up' },
    licence: world.source && world.source.kind === 'fixture'
      ? { id: 'MIT', attribution: null }
      : { id: 'ODbL-1.0', attribution: '© OpenStreetMap contributors' },
    files,
    report: world.report,
  };
  const out = Object.assign({ 'manifest.json': pkCanonicalJson(manifest) + '\n' }, texts);
  return { ok: true, files: out, sha256: pkSha256Hex(pkCanonicalJson(manifest)) };
}

// Hash of one pack file's text (canonical JSON for .json data, LF text
// otherwise); pre, if a string, is the LF text's SHA-256 computed already.
function pkHashText(name, text, pre) {
  if (PK_JSON[name]) return pkSha256Hex(pkCanonicalJson(JSON.parse(text)));
  return typeof pre === 'string' ? pre : pkSha256Hex(String(text).replace(/\r\n/g, '\n'));
}

/**
 * Hash of a parsed JSON pack file. The writer stores canonical JSON plus a
 * newline, so the stored text (less that newline) usually hashes to the
 * expected value as it is; equal hashes mean it is that canonical JSON, and
 * building it again is skipped (most of the time of a browser load). Any
 * other text is hashed as canonical JSON of its value, as before. pre, if a
 * string, is the SHA-256 of that text (less the newline) computed already.
 */
function pkHashJson(text, value, expect, pre) {
  const t = String(text);
  const body = t.endsWith('\n') ? t.slice(0, -1) : t;
  if (expect && body.length && body.indexOf('\r') < 0) {
    const fast = typeof pre === 'string' ? pre : pkSha256Hex(body);
    if (fast === expect) return fast;
  }
  return pkSha256Hex(pkCanonicalJson(value));
}

// --- Content checks (fail closed on any shape the writer never produces) ---

const pkIsInt = Number.isSafeInteger;
const pkIsStrOrNull = (v) => v === null || typeof v === 'string';
const pkIsIntOrNull = (v) => v === null || pkIsInt(v);
const pkIsBool = (v) => v === true || v === false;

function pkCheckNetwork(n) {
  if (!n || typeof n !== 'object') return 'network is not an object';
  for (const k of ['strings', 'vertices', 'edges', 'roundabouts', 'restrictions', 'points']) {
    if (!Array.isArray(n[k])) return 'network.' + k + ' is not a list';
  }
  if (!n.strings.every((s) => typeof s === 'string')) return 'network.strings holds a non-string';
  const vpos = new Map();
  for (const v of n.vertices) {
    if (!v || !pkIsInt(v.id) || v.id === 0 || !pkIsInt(v.x) || !pkIsInt(v.z) || PK_VERTEX_KINDS.indexOf(v.kind) < 0) return 'bad vertex ' + JSON.stringify(v);
    if (vpos.has(v.id)) return 'duplicate vertex ' + v.id;
    vpos.set(v.id, v);
  }
  const ids = new Set();
  const str = (i) => i === null || (pkIsInt(i) && i >= 0 && i < n.strings.length);
  for (const e of n.edges) {
    const where = 'edge ' + (e && e.id);
    if (!e || typeof e.id !== 'string' || !/^e\d+_\d+$/.test(e.id)) return 'bad edge id ' + JSON.stringify(e && e.id);
    if (ids.has(e.id)) return 'duplicate ' + where;
    ids.add(e.id);
    if (!vpos.has(e.from) || !vpos.has(e.to)) return where + ' joins an unknown vertex';
    if (!Array.isArray(e.ways) || !e.ways.length || !e.ways.every((w) => pkIsInt(w) && w > 0)) return where + ' has bad ways';
    if (typeof e.cls !== 'string' || !e.cls) return where + ' has no class';
    if (!pkIsBool(e.routable) || !pkIsBool(e.oneway) || !pkIsBool(e.bridge) || !pkIsBool(e.tunnel)) return where + ' has a bad flag';
    if (!pkIsBool(e.lanesClamped) || !pkIsBool(e.laneWClamped)) return where + ' has a bad clamp flag';
    if (!(e.noRoute === null || e.noRoute === 'class' || e.noRoute === 'access')) return where + ' has a bad noRoute';
    if (PK_ONEWAY_SRC.indexOf(e.onewaySrc) < 0) return where + ' has a bad onewaySrc';
    for (const k of ['lanesSrc', 'laneWSrc', 'vmaxSrc']) if (PK_SRC.indexOf(e[k]) < 0) return where + ' has a bad ' + k;
    if (!pkIsInt(e.lanesF) || e.lanesF < 1 || e.lanesF > 5 || !pkIsInt(e.lanesB) || e.lanesB < 0 || e.lanesB > 5) return where + ' has bad lanes';
    if (e.oneway ? e.lanesB !== 0 : e.lanesB < 1) return where + ' has lanes that disagree with oneway';
    if (!pkIsInt(e.laneW) || e.laneW < 24 || e.laneW > 38) return where + ' has a bad lane width';
    if (!pkIsIntOrNull(e.vmaxF) || !pkIsIntOrNull(e.vmaxB)) return where + ' has a bad speed limit';
    if (!str(e.name) || !str(e.ref)) return where + ' has a bad string index';
    if (!pkIsInt(e.layer) || e.layer < -5 || e.layer > 5) return where + ' has a bad layer';
    if (!(e.junction === null || e.junction === 'roundabout' || e.junction === 'circular')) return where + ' has a bad junction';
    const g = pkUndelta(e.geom);
    if (!g || g.length < 4) return where + ' has bad geometry';
    const a = vpos.get(e.from);
    const b = vpos.get(e.to);
    if (g[0] !== a.x || g[1] !== a.z || g[g.length - 2] !== b.x || g[g.length - 1] !== b.z) return where + ' does not end at its vertices';
  }
  for (const r of n.roundabouts) {
    if (!r || !pkIsInt(r.id) || !Array.isArray(r.ways) || !pkIsBool(r.collapsed) || !pkIsBool(r.closed)) return 'bad roundabout ' + JSON.stringify(r && r.id);
    if (r.collapsed && !vpos.has(r.vertex)) return 'roundabout ' + r.id + ' collapses to an unknown vertex';
  }
  for (const r of n.restrictions) {
    if (!r || !pkIsInt(r.id) || typeof r.type !== 'string' || !Array.isArray(r.from) || !Array.isArray(r.to) || !r.via) return 'bad restriction ' + JSON.stringify(r && r.id);
  }
  for (const p of n.points) {
    if (!p || !pkIsInt(p.node) || !pkIsInt(p.x) || !pkIsInt(p.z) || typeof p.kind !== 'string') return 'bad point ' + JSON.stringify(p && p.node);
  }
  return null;
}

function pkCheckRing(arr, min) {
  const r = pkUndelta(arr);
  return r && r.length >= 2 * min ? r : null;
}

function pkCheckAreas(a) {
  if (!a || typeof a !== 'object') return 'areas is not an object';
  for (const k of ['strings', 'buildings', 'zones']) if (!Array.isArray(a[k])) return 'areas.' + k + ' is not a list';
  if (!a.strings.every((s) => typeof s === 'string')) return 'areas.strings holds a non-string';
  const str = (i) => i === null || (pkIsInt(i) && i >= 0 && i < a.strings.length);
  const ids = new Set();
  for (const b of a.buildings) {
    const where = 'building ' + (b && b.id);
    if (!b || typeof b.id !== 'string' || ids.has('b' + b.id)) return 'bad or duplicate ' + where;
    ids.add('b' + b.id);
    if (!str(b.kind) || b.kind === null || !str(b.roof)) return where + ' has a bad string index';
    if (!pkIsIntOrNull(b.h) || !(b.hSrc === null || b.hSrc === 'explicit' || b.hSrc === 'derived')) return where + ' has a bad height';
    if (!(b.levels === null || (typeof b.levels === 'number' && isFinite(b.levels)))) return where + ' has bad levels';
    if (!pkCheckRing(b.outer, 3) || !Array.isArray(b.holes)) return where + ' has a bad outline';
    let count = b.outer.length >> 1;
    for (const h of b.holes) {
      if (!pkCheckRing(h, 3)) return where + ' has a bad hole';
      count += h.length >> 1;
    }
    if (!Array.isArray(b.tri) || !b.tri.length || b.tri.length % 3 || !b.tri.every((i) => pkIsInt(i) && i >= 0 && i < count)) return where + ' has bad triangles';
  }
  for (const z of a.zones) {
    const where = 'zone ' + (z && z.id);
    if (!z || typeof z.id !== 'string' || ids.has('z' + z.id)) return 'bad or duplicate ' + where;
    ids.add('z' + z.id);
    if (typeof z.kind !== 'string' || typeof z.tag !== 'string') return where + ' has a bad kind';
    if (!pkCheckRing(z.outer, 3) || !Array.isArray(z.holes) || !z.holes.every((h) => pkCheckRing(h, 3))) return where + ' has a bad outline';
  }
  return null;
}

/**
 * Read pack files `{ name: text }`. Options: `expect`, the pack identity a map
 * pins (manifest SHA-256); `hashes`, `{ name: hex }` SHA-256 of files' text
 * computed already (a JSON file's less its final newline, another's with LF
 * line ends; WP26: the browser's own digest). Returns `{ ok: true, world, sha256, extra }`
 * (`extra`: files the manifest does not list, ignored) or
 * `{ ok: false, code, file?, message }` with code `missing_file`, `bad_json`,
 * `bad_format`, `unsupported_version`, `hash_mismatch`, `pinned_mismatch` or
 * `bad_content`.
 */
function decodeWorldPack(files, opts) {
  const f = files || {};
  if (typeof f['manifest.json'] !== 'string') return pkFail('missing_file', 'manifest.json is missing', 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(f['manifest.json']);
  } catch (e) {
    return pkFail('bad_json', 'manifest.json: ' + e.message, 'manifest.json');
  }
  if (!manifest || manifest.format !== WORLD_PACK_FORMAT) return pkFail('bad_format', 'manifest.json is not a ' + WORLD_PACK_FORMAT + ' manifest', 'manifest.json');
  if (manifest.format_version !== WORLD_PACK_FORMAT_VERSION) {
    return pkFail('unsupported_version', 'format_version ' + manifest.format_version + ' (this reader knows ' + WORLD_PACK_FORMAT_VERSION + ')', 'manifest.json');
  }
  if (typeof manifest.id !== 'string' || !WORLD_ID_RE.test(manifest.id) || typeof manifest.version !== 'string' || !WORLD_VERSION_RE.test(manifest.version)) {
    return pkFail('bad_format', 'manifest.json has a bad id or version', 'manifest.json');
  }
  const listed = manifest.files && typeof manifest.files === 'object' ? manifest.files : null;
  if (!listed || !WORLD_PACK_FILES.every((n) => listed[n] && typeof listed[n].sha256 === 'string')) {
    return pkFail('bad_format', 'manifest.json must list ' + WORLD_PACK_FILES.join(', ') + ' with their sha256', 'manifest.json');
  }
  if (!manifest.projection || !manifest.projection.origin || manifest.projection.unit !== 'dm') {
    return pkFail('bad_format', 'manifest.json has no projection origin in decimetres', 'manifest.json');
  }
  const sha256 = pkSha256Hex(pkCanonicalJson(manifest));
  if (opts && opts.expect != null && opts.expect !== sha256) {
    return pkFail('pinned_mismatch', 'pack is ' + sha256 + ', expected ' + opts.expect, 'manifest.json');
  }
  const parsed = {};
  const pre = (opts && opts.hashes) || {};
  for (const name of Object.keys(listed).sort()) {
    const text = f[name];
    if (typeof text !== 'string') return pkFail('missing_file', name + ' is missing', name);
    let hash;
    try {
      if (PK_JSON[name]) {
        parsed[name] = JSON.parse(text);
        hash = pkHashJson(text, parsed[name], listed[name].sha256, pre[name]);
      } else {
        hash = pkHashText(name, text, pre[name]);
      }
    } catch (e) {
      return pkFail('bad_json', name + ': ' + e.message, name);
    }
    if (hash !== listed[name].sha256) return pkFail('hash_mismatch', name + ' does not match its sha256 in manifest.json', name);
  }
  const n = parsed['network.json'];
  const a = parsed['areas.json'];
  const badN = pkCheckNetwork(n);
  if (badN) return pkFail('bad_content', badN, 'network.json');
  const badA = pkCheckAreas(a);
  if (badA) return pkFail('bad_content', badA, 'areas.json');
  const nstr = (i) => (i === null ? null : n.strings[i]);
  const astr = (i) => (i === null ? null : a.strings[i]);
  const world = {
    id: manifest.id,
    version: manifest.version,
    importer: manifest.importer ? manifest.importer.version : null,
    source: manifest.source,
    projection: { origin: manifest.projection.origin },
    network: {
      vertices: n.vertices,
      edges: n.edges.map((e) => Object.assign({}, e, { name: nstr(e.name), ref: nstr(e.ref), geom: pkUndelta(e.geom) })),
      roundabouts: n.roundabouts,
      restrictions: n.restrictions,
      points: n.points,
    },
    areas: {
      buildings: a.buildings.map((b) =>
        Object.assign({}, b, { kind: astr(b.kind), roof: astr(b.roof), outer: pkUndelta(b.outer), holes: b.holes.map(pkUndelta) }),
      ),
      zones: a.zones.map((z) => Object.assign({}, z, { outer: pkUndelta(z.outer), holes: z.holes.map(pkUndelta) })),
    },
    report: manifest.report,
  };
  const extra = Object.keys(f).filter((k) => k !== 'manifest.json' && !listed[k]).sort();
  return { ok: true, world, sha256, extra };
}


/* --- draft.js --- */
/**
 * Draft routes: an unpinned map chain kept in the browser (world-viewer.html).
 *
 * The world viewer routes through a world pack in the page, with the same
 * router and corridor builder as `world:route` (chain/chain.js), and stores
 * the resulting route.json and corridor.json texts as one draft under
 * localStorage key WORLD_DRAFT_KEY. The game drives it with `?map=draft`
 * (world `map:draft`): the loader takes the two chain files from the draft
 * instead of fetching them, and still fetches the pack and checks every link,
 * the pack's own hashes included. A draft is not pinned by this build
 * (WORLD_MAPS), so it is a development tool: content sessions refuse it and
 * the page marks it. Committing it means running `world:route` and pinning the
 * result like any other map.
 *
 * Stored text (JSON):
 *   { format: WORLD_DRAFT_FORMAT, format_version: 1, created, label,
 *     files: { 'route.json': <text>, 'corridor.json': <text> } }
 *
 * Plain ES module, no I/O. Bundled into world.js in one scope with
 * src/world/ and the other world-plan modules: top-level names are
 * WORLD_DRAFT_* / *WorldDraft, internals DR_ / dr.
 */
const WORLD_DRAFT_FORMAT = 'prompt-drive/world-draft';
const WORLD_DRAFT_FORMAT_VERSION = 1;

/** localStorage key of the one draft a browser keeps. */
const WORLD_DRAFT_KEY = 'pd-world-draft';

/** Largest draft text accepted (a 30 km route is about 0.1 MB). */
const WORLD_DRAFT_MAX_BYTES = 2 * 1024 * 1024;

const DR_SHA_RE = /^[0-9a-f]{64}$/;
const DR_MAP_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const DR_VERSION_RE = /^\d{4}\.\d{2}(\.\d+)?$/;

function drFail(code, message) {
  return { ok: false, code: code, message: message };
}

function drParse(text, what) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return drFail('bad_draft', what + ' is not JSON (' + (e && e.message ? e.message : e) + ')');
  }
}

/**
 * Draft text of a built chain. `input` = `{ files: { 'route.json',
 * 'corridor.json' }, label?, created? }` (files as buildMapChain returns them).
 */
function encodeWorldDraft(input) {
  const inp = input || {};
  const files = inp.files || {};
  return JSON.stringify({
    format: WORLD_DRAFT_FORMAT,
    format_version: WORLD_DRAFT_FORMAT_VERSION,
    created: typeof inp.created === 'string' ? inp.created : null,
    label: typeof inp.label === 'string' ? inp.label : null,
    files: { 'route.json': String(files['route.json']), 'corridor.json': String(files['corridor.json']) },
  });
}

/**
 * Read a draft text. Returns `{ ok: true, value }` or `{ ok: false, code:
 * 'bad_draft' | 'unsupported_version', message }`. `value` = `{ label,
 * created, map: '<id>@<ver>', world: '<id>@<ver>', worldSha256, hand,
 * routeSha256, corridorSha256, length, waypoints, files }`: what the loader
 * needs to check and drive the chain as it would a pinned one. The links
 * between the files (route hash, pack hash, origin) are left to the loader,
 * which checks them for every map.
 */
function decodeWorldDraft(text) {
  if (typeof text !== 'string' || !text) return drFail('bad_draft', 'no draft');
  if (text.length > WORLD_DRAFT_MAX_BYTES) return drFail('bad_draft', 'the draft is larger than ' + WORLD_DRAFT_MAX_BYTES + ' bytes');
  const p = drParse(text, 'the draft');
  if (!p.ok) return p;
  const d = p.value;
  if (!d || typeof d !== 'object' || d.format !== WORLD_DRAFT_FORMAT) return drFail('bad_draft', 'not a ' + WORLD_DRAFT_FORMAT + ' text');
  if (d.format_version !== WORLD_DRAFT_FORMAT_VERSION) {
    return drFail('unsupported_version', 'draft format_version ' + d.format_version + ' (this build reads ' + WORLD_DRAFT_FORMAT_VERSION + ')');
  }
  const files = d.files && typeof d.files === 'object' ? d.files : {};
  const routeText = files['route.json'];
  const corridorText = files['corridor.json'];
  if (typeof routeText !== 'string' || typeof corridorText !== 'string') return drFail('bad_draft', 'the draft holds no route.json and corridor.json');
  const cp = drParse(corridorText, 'corridor.json');
  if (!cp.ok) return cp;
  const rp = drParse(routeText, 'route.json');
  if (!rp.ok) return rp;
  const c = cp.value || {};
  const r = rp.value || {};
  if (c.format !== 'prompt-drive/corridor') return drFail('bad_draft', 'corridor.json is not a prompt-drive/corridor file');
  if (r.format !== 'prompt-drive/route') return drFail('bad_draft', 'route.json is not a prompt-drive/route file');
  const map = c.map || {};
  const world = c.world || {};
  if (!DR_MAP_RE.test(String(map.id)) || !DR_VERSION_RE.test(String(map.version))) return drFail('bad_draft', 'corridor.json names no map <id>@<version>');
  if (!DR_MAP_RE.test(String(world.id)) || !DR_VERSION_RE.test(String(world.version)) || !DR_SHA_RE.test(String(world.sha256))) {
    return drFail('bad_draft', 'corridor.json names no world pack <id>@<version> and its SHA-256');
  }
  if (c.hand !== 'left' && c.hand !== 'right') return drFail('bad_draft', 'corridor.json names no traffic hand');
  if (!DR_SHA_RE.test(String(c.route))) return drFail('bad_draft', 'corridor.json names no route hash');
  const route = r.route || {};
  const request = r.request || {};
  return {
    ok: true,
    value: {
      label: typeof d.label === 'string' ? d.label : null,
      created: typeof d.created === 'string' ? d.created : null,
      map: map.id + '@' + map.version,
      world: world.id + '@' + world.version,
      worldSha256: world.sha256,
      hand: c.hand,
      routeSha256: c.route,
      corridorSha256: pkSha256Hex(corridorText.replace(/\r\n/g, '\n')),
      length: typeof route.length === 'number' ? route.length : null,
      waypoints: Array.isArray(request.waypoints) ? request.waypoints.length : null,
      files: { 'route.json': routeText, 'corridor.json': corridorText },
    },
  };
}

/** SHA-256 of a route.json text as a corridor pins it (canonical JSON). */
function worldDraftRouteSha(routeText) {
  return pkSha256Hex(pkCanonicalJson(JSON.parse(routeText)));
}


/* --- projection.js --- */
// Local metric projection between WGS84 and the engine's world frame.
//
// WGS84 (lat, lon, h) -> ECEF -> ENU (east, north, up) at a pinned origin.
// The engine frame is x = east, z = south, y = up: north is -z. Mapping north
// to +z would mirror the map, because the engine's +normal (the driver's
// right) is (-sin a, cos a) for heading a with direction (cos a, sin a).
//
// Heading `a` (radians, the engine's node.a) and compass bearing (degrees
// clockwise from north) are related by bearing = a + 90 deg.

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

function toEcef(latDeg, lonDeg, h) {
  const phi = latDeg * DEG;
  const lam = lonDeg * DEG;
  const sp = Math.sin(phi);
  const cp = Math.cos(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sp * sp);
  return {
    x: (n + h) * cp * Math.cos(lam),
    y: (n + h) * cp * Math.sin(lam),
    z: (n * (1 - WGS84_E2) + h) * sp,
  };
}

function fromEcef(x, y, z) {
  const lon = Math.atan2(y, x);
  const p = Math.hypot(x, y);
  let phi = Math.atan2(z, p * (1 - WGS84_E2));
  let h = 0;
  for (let k = 0; k < 6; k++) {
    const sp = Math.sin(phi);
    const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sp * sp);
    h = p / Math.cos(phi) - n;
    phi = Math.atan2(z, p * (1 - (WGS84_E2 * n) / (n + h)));
  }
  return { lat: phi / DEG, lon: lon / DEG, h };
}

/**
 * Create a projection pinned at `origin` ({ lat, lon } in degrees, optional
 * `h` in metres). The origin maps to world (0, 0, 0).
 */
function createProjection(origin) {
  const lat0 = origin ? origin.lat : undefined;
  const lon0 = origin ? origin.lon : undefined;
  const h0 = origin && origin.h != null ? origin.h : 0;
  if (
    !Number.isFinite(lat0) || !Number.isFinite(lon0) || !Number.isFinite(h0) ||
    Math.abs(lat0) > 89 || Math.abs(lon0) > 180
  ) {
    throw new Error('createProjection: origin needs finite lat (|lat| <= 89) and lon');
  }
  const o = toEcef(lat0, lon0, h0);
  const sphi = Math.sin(lat0 * DEG);
  const cphi = Math.cos(lat0 * DEG);
  const slam = Math.sin(lon0 * DEG);
  const clam = Math.cos(lon0 * DEG);

  return {
    origin: { lat: lat0, lon: lon0, h: h0 },
    /**
     * WGS84 -> world. `y` is height above the tangent plane at the origin; a
     * flat world ignores it (the ground drops about d^2 / 2R, 0.7 m at 3 km).
     */
    toLocal(lat, lon, h = 0) {
      const p = toEcef(lat, lon, h);
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const dz = p.z - o.z;
      const east = -slam * dx + clam * dy;
      const north = -sphi * clam * dx - sphi * slam * dy + cphi * dz;
      const up = cphi * clam * dx + cphi * slam * dy + sphi * dz;
      return { x: east, y: up, z: -north };
    },
    /**
     * World -> WGS84. Pass the `y` that toLocal returned for an exact round
     * trip; with y = 0 a point 3 km from the origin moves by about 0.3 mm.
     */
    toWgs84(x, z, y = 0) {
      const east = x;
      const north = -z;
      const up = y;
      const dx = -slam * east - sphi * clam * north + cphi * clam * up;
      const dy = clam * east - sphi * slam * north + cphi * slam * up;
      const dz = cphi * north + sphi * up;
      return fromEcef(o.x + dx, o.y + dy, o.z + dz);
    },
  };
}

/** Engine heading (radians) -> compass bearing in [0, 360) degrees. */
function headingToBearing(a) {
  const b = (a / DEG + 90) % 360;
  return b < 0 ? b + 360 : b;
}

/** Compass bearing (degrees) -> engine heading in (-PI, PI]. */
function bearingToHeading(bearingDeg) {
  let a = (bearingDeg - 90) * DEG;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}


/* --- constants.js --- */
// Constants of the engine's midline generator (class `ul` in
// src-extracted/deobfuscated.js). They are part of the pinned-geometry
// contract: a corridor computed offline only matches the live road while these
// equal the engine's values. test/recurrence.test.js guards against drift.

/** Heading change per unit of steer `bT`, in radians (engine `rl`). */
const RL = 0.463;

/** Node length in metres (engine `hl`): two legs of STEP / 2 per node. */
const STEP = 10;

/** Length of each leg: tail -> control point -> next node. */
const LEG = STEP / 2;

/** Largest |bT| the native generator emits (its own clamp, minT/maxT * 1.5). */
const BT_MAX = 1.5;

/** Heading of the first node in the native generator (`reset()`). */
const NATIVE_HEADING0 = Math.PI / 2;

/** Steer quantum of a corridor: steers are round(bT * STEER_QUANT) / STEER_QUANT (§4.5). */
const STEER_QUANT = 1e4;

/**
 * Corner radius of a map corridor (m): the builder fillets corners at R_FILLET
 * where the road has room and at no less than R_FILLET_MIN (Appendix E.5,
 * E.9: the autopilot stays within 0.6 m of its lane at 20 m, 0.9 m at 15 m).
 */
const R_FILLET = 20;
const R_FILLET_MIN = 15;

/** Sharpest single turn a map route may take (§4.6): 105 degrees, in radians. */
const THETA_MAX = (105 * Math.PI) / 180;

/**
 * Tracking bound of a map corridor (m): the engine road may run at most this
 * far from the filleted reference it was marched along (WP13, Appendix P).
 * The spline itself sits up to 0.86 m inside an arc of R_FILLET_MIN.
 */
const TRACK_BOUND = 1;

/**
 * Self-proximity rules (worlds-plan.md §5, Appendix A): a road may come within
 * `distance` metres of itself only after `minNodes` nodes. `hard` keeps the
 * terrain off the road (Appendix E.8); `cosmetic` keeps distant terrain from
 * popping over it.
 */
const SELF_PROXIMITY = Object.freeze({
  hard: Object.freeze({ distance: 40, minNodes: 120 }),
  cosmetic: Object.freeze({ distance: 70, minNodes: 320 }),
});


/* --- graph.js --- */
// The route graph of a world's road network (worlds-plan.md §4.6, WP13).
//
// A route runs over directed arcs. Arc 2i runs edge i from `from` to `to`;
// arc 2i + 1 runs it backwards and exists only for a two-way edge (one-way
// edges were turned to run in their travel direction at import). Only
// routable edges get arcs, but every edge counts towards a vertex's degree,
// so a service road still makes a junction.
//
// A turn is the change of heading from the arc that arrives at a vertex to
// the arc that leaves it, each heading taken over the ROUTE_HEADING_SPAN
// metres next to the vertex, so digitising noise right at a junction does not
// decide it. Headings are engine headings (x east, z south, a = atan2(dz, dx)):
// a positive turn is to the right, a negative one to the left.
//
// Turn restrictions (WP12 stores them as tagged) are used only when they fit
// the network: one `from` way, one `via` node that is a vertex, one `to` way,
// a `no_*` or `only_*` type, and ways that really end at that vertex. Anything
// else is ignored and listed in `warnings`. `no_u_turn` adds nothing, since a
// route never turns back on the edge it came in on. When the `to` way runs on
// through the via node, it leaves it in two directions; the direction in the
// type picks one: the leftmost exit for `*_left_turn`, the rightmost for
// `*_right_turn`, the straightest for `*_straight_on`.
//
// Coordinates come in as integer decimetres and are used in metres here.

/** Metres over which an arc's heading next to a vertex is measured. */
const ROUTE_HEADING_SPAN = 15;

/** Signed difference b - a of two headings, in (-PI, PI]. */
function headingDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

function flip(h) {
  return h === null ? null : h > 0 ? h - Math.PI : h + Math.PI;
}

/** Points of an edge's geometry in metres, [[x, z], ...]. */
function edgePoints(edge) {
  const g = edge.geom;
  const pts = [];
  for (let k = 0; k < g.length; k += 2) pts.push([g[k] / 10, g[k + 1] / 10]);
  return pts;
}

/** Length of a polyline [[x, z], ...] in metres. */
function polylineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    s += Math.sqrt(dx * dx + dz * dz);
  }
  return s;
}

// Heading from pts[0] to the point `span` metres along; null if the polyline
// never gets 5 cm away.
function headingOver(pts, span) {
  let acc = 0;
  const x0 = pts[0][0];
  const z0 = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > 0 && acc + d >= span) {
      const t = (span - acc) / d;
      return Math.atan2(pts[i - 1][1] + t * dz - z0, pts[i - 1][0] + t * dx - x0);
    }
    acc += d;
  }
  const last = pts[pts.length - 1];
  const ex = last[0] - x0;
  const ez = last[1] - z0;
  return ex * ex + ez * ez < 0.0025 ? null : Math.atan2(ez, ex);
}

/**
 * Build the route graph of `network` (a world's network, as importOsm or
 * decodeWorldPack return it). Returns
 * `{ network, vertices: Map(id -> vertex), arcs, warnings, endWay, startWay,
 * turn, allowed, reverseOf }` where a vertex is `{ id, x, z, kind, degree,
 * out: [arc], in: [arc] }` (metres) and `arcs[2i]` / `arcs[2i + 1]` is
 * `{ index, edge, id, dir, from, to, len, h0, h1 }` or undefined.
 */
function createRouteGraph(network) {
  const vertices = new Map();
  for (const v of network.vertices) {
    vertices.set(v.id, { id: v.id, x: v.x / 10, z: v.z / 10, kind: v.kind, degree: 0, out: [], in: [] });
  }
  const arcs = new Array(network.edges.length * 2);
  network.edges.forEach((e, i) => {
    vertices.get(e.from).degree++;
    vertices.get(e.to).degree++;
    if (!e.routable) return;
    const pts = edgePoints(e);
    const len = polylineLength(pts);
    const h0 = headingOver(pts, ROUTE_HEADING_SPAN);
    const back = flip(headingOver(pts.slice().reverse(), ROUTE_HEADING_SPAN));
    const fwd = { index: 2 * i, edge: i, id: e.id, dir: 1, from: e.from, to: e.to, len, h0, h1: back };
    arcs[2 * i] = fwd;
    vertices.get(e.from).out.push(fwd);
    vertices.get(e.to).in.push(fwd);
    if (!e.oneway) {
      const rev = { index: 2 * i + 1, edge: i, id: e.id, dir: -1, from: e.to, to: e.from, len, h0: flip(back), h1: flip(h0) };
      arcs[2 * i + 1] = rev;
      vertices.get(e.to).out.push(rev);
      vertices.get(e.from).in.push(rev);
    }
  });

  const edges = network.edges;
  // The way an arc runs on where it ends, and where it starts.
  const endWay = (a) => {
    const w = edges[a.edge].ways;
    return a.dir > 0 ? w[w.length - 1] : w[0];
  };
  const startWay = (a) => {
    const w = edges[a.edge].ways;
    return a.dir > 0 ? w[0] : w[w.length - 1];
  };

  const rules = new Map();
  const warnings = [];
  for (const r of network.restrictions) {
    const m = /^(no|only)_/.exec(r.type);
    let reason = null;
    if (!m) reason = 'unknown_type';
    else if (r.via.ways.length) reason = 'via_way';
    else if (r.via.nodes.length !== 1 || r.from.length !== 1 || r.to.length !== 1) reason = 'not_simple';
    else {
      const v = vertices.get(r.via.nodes[0]);
      if (!v) reason = 'via_not_vertex';
      else if (!v.in.some((a) => endWay(a) === r.from[0]) || !v.out.some((b) => startWay(b) === r.to[0])) reason = 'ways_not_at_via';
    }
    if (reason) {
      warnings.push({ code: 'restriction_ignored', id: r.id, type: r.type, reason });
      continue;
    }
    if (r.type === 'no_u_turn') continue;
    const v = r.via.nodes[0];
    if (!rules.has(v)) rules.set(v, []);
    const way = /_(left_turn|right_turn|straight_on|u_turn)$/.exec(r.type);
    rules.get(v).push({ id: r.id, only: m[1] === 'only', from: r.from[0], to: r.to[0], way: way ? way[1] : null });
  }

  /** Turn from arc a into arc b at a.to (radians, + right); 0 when a heading is unknown. */
  const turn = (a, b) => (a.h1 === null || b.h0 === null ? 0 : headingDiff(a.h1, b.h0));

  /** Is b arc a run the other way (a U-turn)? */
  const reverseOf = (a, b) => a.edge === b.edge && a.dir !== b.dir;

  // The exits from arc a onto the `to` way of rule r, narrowed by its direction.
  const targets = (a, r) => {
    const cand = vertices.get(a.to).out.filter((b) => startWay(b) === r.to && (r.way === 'u_turn') === reverseOf(a, b));
    if (cand.length < 2 || !r.way || r.way === 'u_turn') return cand;
    let best = cand[0];
    let key = Infinity;
    for (const b of cand) {
      const t = turn(a, b);
      const k = r.way === 'left_turn' ? t : r.way === 'right_turn' ? -t : Math.abs(t);
      if (k < key) {
        key = k;
        best = b;
      }
    }
    return [best];
  };

  /** Do the turn restrictions at a.to allow arc a -> arc b? */
  const allowed = (a, b) => {
    const list = rules.get(a.to);
    if (!list) return true;
    const wa = endWay(a);
    for (const r of list) {
      if (r.from !== wa) continue;
      const hit = targets(a, r).indexOf(b) >= 0;
      if (r.only ? !hit : hit) return false;
    }
    return true;
  };

  return { network, vertices, arcs, warnings, rules, endWay, startWay, turn, allowed, reverseOf };
}


/* --- router.js --- */
// Routes over a world's road network (worlds-plan.md §4.6, WP13).
//
// planRoute(graph, request) finds the route through a list of waypoints with
// an A* search over directed arcs (route/graph.js). The state is the arc a
// route is on, not the vertex, so each turn can be judged:
//   - one-way edges are only run in their travel direction (they have no
//     backward arc);
//   - a route never turns back onto the edge it came in on (no U-turns);
//   - no turn is sharper than THETA_MAX (105 degrees);
//   - turn restrictions that fit the network are obeyed.
// The cost is length plus `turnPenalty` metres per 90 degrees of turning, so
// a route does not zig-zag through a grid for a metre's gain; the heuristic
// is the straight-line distance, which never overestimates. Every tie is
// broken by arc index, so the same request always gives the same route.
//
// A route is planned leg by leg; a leg starts on the arc the last one
// arrived on, so the turn at a via point is judged like any other.
//
// Waypoints are { vertex: id }, { lat, lon } or { x, z } (metres in the
// world frame); a position snaps to the nearest vertex that the route can
// use there, within `snapMax` metres.




/** Router options and their defaults. */
const ROUTE_DEFAULTS = Object.freeze({
  /** Extra cost of turning, in metres per 90 degrees. */
  turnPenalty: 20,
  /** How far a waypoint given as a position may be from its vertex (m). */
  snapMax: 100,
});

const deg = (r) => Math.round((r * 1800) / Math.PI) / 10;

function fail(code, message, extra) {
  return Object.assign({ ok: false, code, message }, extra || {});
}

// A binary min-heap of arc indices keyed by (f, index).
function createHeap() {
  const key = [];
  const val = [];
  const less = (i, j) => key[i] < key[j] || (key[i] === key[j] && val[i] < val[j]);
  const swap = (i, j) => {
    const k = key[i];
    key[i] = key[j];
    key[j] = k;
    const v = val[i];
    val[i] = val[j];
    val[j] = v;
  };
  return {
    get size() {
      return key.length;
    },
    push(k, v) {
      key.push(k);
      val.push(v);
      let i = key.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(i, p)) break;
        swap(i, p);
        i = p;
      }
    },
    pop() {
      const top = val[0];
      const lastK = key.pop();
      const lastV = val.pop();
      if (key.length) {
        key[0] = lastK;
        val[0] = lastV;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < key.length && less(l, m)) m = l;
          if (r < key.length && less(r, m)) m = r;
          if (m === i) break;
          swap(i, m);
          i = m;
        }
      }
      return top;
    },
  };
}

/** Normalised router options, or a message. */
function checkRouteOptions(options) {
  const o = options == null ? {} : options;
  if (typeof o !== 'object' || Array.isArray(o)) return { error: 'options must be an object' };
  for (const k of Object.keys(o)) if (!(k in ROUTE_DEFAULTS)) return { error: 'unknown route option "' + k + '"' };
  const out = Object.assign({}, ROUTE_DEFAULTS, o);
  if (typeof out.turnPenalty !== 'number' || !(out.turnPenalty >= 0) || out.turnPenalty > 1000) return { error: 'turnPenalty must be 0-1000 m' };
  if (typeof out.snapMax !== 'number' || !(out.snapMax > 0) || out.snapMax > 1000) return { error: 'snapMax must be 0-1000 m' };
  return { value: out };
}

// Waypoint -> { vertex, distance } or { error }.
function resolveWaypoint(g, wp, role, proj, snapMax) {
  const usable = (v) => (role !== 'end' ? v.out.length > 0 : true) && (role !== 'start' ? v.in.length > 0 : true);
  const need = role === 'start' ? 'leave it' : role === 'end' ? 'reach it' : 'pass through it';
  if (!wp || typeof wp !== 'object' || Array.isArray(wp)) return { error: 'must be { vertex }, { lat, lon } or { x, z }' };
  const keys = Object.keys(wp).sort().join(',');
  let x;
  let z;
  if (keys === 'vertex') {
    const v = g.vertices.get(wp.vertex);
    if (!Number.isInteger(wp.vertex) || !v) return { error: 'vertex ' + JSON.stringify(wp.vertex) + ' is not in the world' };
    if (!usable(v)) return { error: 'vertex ' + wp.vertex + ' has no routable road to ' + need };
    return { vertex: v.id, distance: 0 };
  }
  if (keys === 'lat,lon') {
    if (!Number.isFinite(wp.lat) || !Number.isFinite(wp.lon)) return { error: 'lat and lon must be finite numbers' };
    const p = proj.toLocal(wp.lat, wp.lon);
    x = p.x;
    z = p.z;
  } else if (keys === 'x,z') {
    if (!Number.isFinite(wp.x) || !Number.isFinite(wp.z)) return { error: 'x and z must be finite numbers' };
    x = wp.x;
    z = wp.z;
  } else return { error: 'must be { vertex }, { lat, lon } or { x, z }' };
  let best = null;
  let bestD = Infinity;
  for (const v of g.vertices.values()) {
    if (!usable(v)) continue;
    const dx = v.x - x;
    const dz = v.z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD || (d === bestD && v.id < best.id)) {
      bestD = d;
      best = v;
    }
  }
  if (!best) return { error: 'the world has no routable vertex' };
  const d = Math.sqrt(bestD);
  if (d > snapMax) return { error: 'the nearest vertex a route can ' + need.replace(' it', '') + ' is ' + d.toFixed(1) + ' m away (snapMax ' + snapMax + ' m)' };
  return { vertex: best.id, distance: d };
}

// One leg by A*: from vertex `start` (or onward from arc `from`) to `goal`.
function searchLeg(g, start, from, goal, opt) {
  const N = g.arcs.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const gv = g.vertices.get(goal);
  const heap = createHeap();
  const h = (a) => {
    const v = g.vertices.get(a.to);
    const dx = v.x - gv.x;
    const dz = v.z - gv.z;
    return Math.sqrt(dx * dx + dz * dz);
  };
  const pen = (t) => (opt.turnPenalty * Math.abs(t)) / (Math.PI / 2);
  const relax = (b, d, p) => {
    if (d < dist[b.index]) {
      dist[b.index] = d;
      prev[b.index] = p;
      heap.push(d + h(b), b.index);
    }
  };
  // `parent` is the arc the step came from; seeds of the leg get -2.
  const expand = (a, base, parent) => {
    for (const b of g.vertices.get(a.to).out) {
      if (g.reverseOf(a, b)) continue;
      const t = g.turn(a, b);
      if (Math.abs(t) > THETA_MAX) continue;
      if (!g.allowed(a, b)) continue;
      relax(b, base + b.len + pen(t), parent);
    }
  };
  if (from) expand(from, 0, -2);
  else for (const b of g.vertices.get(start).out) relax(b, b.len, -2);
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    const a = g.arcs[i];
    if (a.to === goal) {
      const path = [];
      for (let k = i; k >= 0; k = prev[k]) path.push(g.arcs[k]);
      return path.reverse();
    }
    expand(a, dist[i], i);
  }
  return null;
}

// Why is there no route? Checks plain connectivity, then one-ways.
function diagnose(g, start, goal) {
  const reach = (directed) => {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const v = g.vertices.get(queue.shift());
      const next = directed ? v.out.map((a) => a.to) : v.out.map((a) => a.to).concat(v.in.map((a) => a.from));
      for (const u of next) {
        if (!seen.has(u)) {
          seen.add(u);
          queue.push(u);
        }
      }
    }
    return seen.has(goal);
  };
  if (!reach(false)) return 'they are not connected by routable roads';
  if (!reach(true)) return 'it can only be reached against a one-way street';
  return 'every way there needs a U-turn, a turn sharper than ' + deg(THETA_MAX) + ' degrees or a turn a restriction forbids';
}

/**
 * Plan a route. `graph` from createRouteGraph, `request` =
 * `{ waypoints: [start, ...via, end], options? }`, `origin` the world's
 * projection origin (for { lat, lon } waypoints). Returns `{ ok: true, arcs,
 * waypoints: [{ vertex, distance }], length, turns: [{ vertex, angle }],
 * options }` (angle in radians, + right) or `{ ok: false, code, message }`
 * with code `bad_request`, `bad_waypoint` or `no_route`.
 */
function planRoute(graph, request, origin) {
  if (!request || typeof request !== 'object') return fail('bad_request', 'a route request must be { waypoints, options }');
  for (const k of Object.keys(request)) if (k !== 'waypoints' && k !== 'options') return fail('bad_request', 'unknown request field "' + k + '"');
  const wps = request.waypoints;
  if (!Array.isArray(wps) || wps.length < 2 || wps.length > 64) return fail('bad_request', 'waypoints must list 2-64 points: start, any via points, end');
  const oc = checkRouteOptions(request.options);
  if (oc.error) return fail('bad_request', oc.error);
  const opt = oc.value;
  let proj = null;
  if (wps.some((w) => w && w.lat !== undefined)) {
    if (!origin) return fail('bad_request', 'lat / lon waypoints need the world origin');
    proj = createProjection(origin);
  }
  const resolved = [];
  for (let i = 0; i < wps.length; i++) {
    const role = i === 0 ? 'start' : i === wps.length - 1 ? 'end' : 'via';
    const r = resolveWaypoint(graph, wps[i], role, proj, opt.snapMax);
    if (r.error) return fail('bad_waypoint', 'waypoint ' + i + ' (' + role + '): ' + r.error, { waypoint: i });
    if (i > 0 && r.vertex === resolved[i - 1].vertex) {
      return fail('bad_waypoint', 'waypoints ' + (i - 1) + ' and ' + i + ' are both vertex ' + r.vertex, { waypoint: i });
    }
    resolved.push(r);
  }
  const arcs = [];
  for (let i = 1; i < resolved.length; i++) {
    const from = arcs.length ? arcs[arcs.length - 1] : null;
    const leg = searchLeg(graph, resolved[i - 1].vertex, from, resolved[i].vertex, opt);
    if (!leg) {
      const a = resolved[i - 1].vertex;
      const b = resolved[i].vertex;
      return fail('no_route', 'no route from vertex ' + a + ' (waypoint ' + (i - 1) + ') to vertex ' + b + ' (waypoint ' + i + '): ' + diagnose(graph, a, b), { waypoint: i });
    }
    for (const a of leg) arcs.push(a);
  }
  let length = 0;
  const turns = [];
  for (let k = 0; k < arcs.length; k++) {
    length += arcs[k].len;
    if (k > 0) turns.push({ vertex: arcs[k].from, angle: graph.turn(arcs[k - 1], arcs[k]) });
  }
  return { ok: true, arcs, waypoints: resolved, length, turns, options: opt };
}

/**
 * Plan a route onward from arc `from` (a car already driving it, WP24)
 * through `waypoints` (1-64: any via points, then the end; as planRoute's).
 * The first leg leaves where `from` ends, by a turn `from` allows, so the
 * route never starts with a U-turn. Returns planRoute's result, with `arcs`
 * not including `from`.
 */
function planRouteFrom(graph, from, waypoints, origin, options) {
  if (!from || graph.arcs[from.index] !== from) return fail('bad_request', 'the route must start on an arc of this graph');
  if (!Array.isArray(waypoints) || waypoints.length < 1 || waypoints.length > 64) return fail('bad_request', 'waypoints must list 1-64 points: any via points, then the end');
  const oc = checkRouteOptions(options);
  if (oc.error) return fail('bad_request', oc.error);
  const opt = oc.value;
  let proj = null;
  if (waypoints.some((w) => w && w.lat !== undefined)) {
    if (!origin) return fail('bad_request', 'lat / lon waypoints need the world origin');
    proj = createProjection(origin);
  }
  const resolved = [{ vertex: from.to, distance: 0 }];
  for (let i = 0; i < waypoints.length; i++) {
    const role = i === waypoints.length - 1 ? 'end' : 'via';
    const r = resolveWaypoint(graph, waypoints[i], role, proj, opt.snapMax);
    if (r.error) return fail('bad_waypoint', 'waypoint ' + i + ' (' + role + '): ' + r.error, { waypoint: i });
    resolved.push(r);
  }
  const arcs = [];
  let at = from;
  for (let i = 1; i < resolved.length; i++) {
    if (resolved[i].vertex === at.to) continue;
    const leg = searchLeg(graph, at.to, at, resolved[i].vertex, opt);
    if (!leg) {
      const a = at.to;
      const b = resolved[i].vertex;
      return fail('no_route', 'no route from vertex ' + a + ' to vertex ' + b + ' (waypoint ' + (i - 1) + '): ' + diagnose(graph, a, b), { waypoint: i - 1 });
    }
    for (const a of leg) arcs.push(a);
    at = leg[leg.length - 1];
  }
  if (!arcs.length) return fail('bad_waypoint', 'the route ends where it starts', { waypoint: waypoints.length - 1 });
  let length = 0;
  const turns = [];
  for (let k = 0; k < arcs.length; k++) {
    length += arcs[k].len;
    turns.push({ vertex: arcs[k].from, angle: graph.turn(k ? arcs[k - 1] : from, arcs[k]) });
  }
  return { ok: true, arcs, waypoints: resolved.slice(1), length, turns, options: opt };
}


/* --- plan.js --- */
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
const MK_PLAN_VERSION = 3;
const MK_LIMITS = Object.freeze({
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
function mkCorridor(opts) {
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
function mkNearest(cor, x, z) {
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
function mkNodeReach(cor, x, z, range) {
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
function mkNearNode(cor, x, z, range) {
  const r = mkNodeReach(cor, x, z, range);
  return r && { k: r.k, d: r.d };
}

/** First and last road node within `range` metres of (x, z): { k0, k1 }, or null. */
function mkNodeSpan(cor, x, z, range) {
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
function mkClearance(cor, ring) {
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
function mkTriCoords(outer, holes, tri) {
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
function mkKindClass(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(MK_KIND_CLASS, kind) ? MK_KIND_CLASS[kind] : 'block';
}

/** 32-bit FNV-1a of a string: per-building variation that never changes. */
function mkHash(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Storey height (m) and ground-floor extra. */
const MK_STOREY = 3;

/**
 * Height (m), storeys and roof of a building: tagged height (h, decimetres)
 * or levels first, else a default for its kind and the road's decoration
 * profile, varied by a hash of its id. Roof: the tagged shape where the mesh
 * builder has it (gabled, hipped, flat), a gable on houses, else flat.
 */
function mkBuildingForm(b, profile, area) {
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
function mkResample(pts, step) {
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
function mkSections(pts, hw, off) {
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
function mkKerbReturn(cor, o) {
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
function mkPlanMap(world, cor, opts) {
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
function mkInGap(list, k) {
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


/* --- mesh.js --- */
// Map scenery meshes (worlds-plan.md §4.8, WP16): vertex arrays for the
// buildings, side streets and their sidewalks that mkPlanMap (plan.js) lays
// out. Pure, so Node tests can check winding, normals and heights.
//
// Buildings are extruded from their footprints: a plinth, one wall band per
// storey (so a storey maps exactly one band of the facade atlas), and a flat,
// gabled or hipped roof. One material serves buildings and sidewalks: a
// Lambert with vertex colours, the facade atlas as `map` and its lit-window
// twin as `emissiveMap`. MK_ATLAS is the atlas layout both this file and the
// painter (src/world/scenery/atlas.js) follow: horizontal bands one storey
// high, repeating along u (the texture wraps in u, never in v), so u runs
// with the wall in metres / MK_ATLAS.repeat and v stays inside a band.
// Surfaces that only need a colour sample the white band.
//
// Streets go in the engine's road material, with the uv and laneParam
// attributes its marking shader reads (hwkit.js does the same): marked
// streets carry their half-width, lane count and divider, unmarked ones a
// half-width so large that no line falls on them.
//
// Import-free (bundled into static/js/world.js): MK_ / mk names.
const MK_ATLAS = Object.freeze({
  width: 512,
  height: 1024,
  // One band per storey, 64 px with 4 px gutters above and below.
  band: 64,
  gutter: 4,
  // Metres of wall per repeat of the atlas in u (four 3 m bays).
  repeat: 12,
  bays: 4,
  bands: Object.freeze({
    plasterA: 0,
    plasterB: 1,
    oldTown: 2,
    brick: 3,
    shop: 4,
    office: 5,
    industrial: 6,
    house: 7,
    door: 8,
    plain: 9,
    tiles: 10,
    white: 11,
    church: 12,
    garage: 13,
  }),
});

/**
 * Windows of the atlas bands that have any (WP19): the panes of one repeat
 * as [x, y, w, h] in canvas px (x from the atlas's left edge, y from the
 * band's top), which of them are lit at night (1), and the step in bays by
 * which a storey's facade may be shifted (2 where shutters or windows repeat
 * every other bay). The painter (atlas.js) draws exactly these panes and lit
 * windows; mkBuildingArrays counts the panes a facade shows and the lit ones.
 * Every storey is shifted by whole bays (mkStoreyShift), so a lit pattern
 * does not repeat floor after floor and windows stay one above another.
 */
const MK_WINDOWS = Object.freeze(mkWindowSpec());

function mkWindowSpec() {
  const B = MK_ATLAS.bands;
  const bay = MK_ATLAS.width / MK_ATLAS.bays;
  const per = (f) => {
    const out = [];
    for (let b = 0; b < MK_ATLAS.bays; b++) for (const p of f(b)) out.push(Object.freeze(p));
    return out;
  };
  const spec = (panes, lit, step) => Object.freeze({ panes: Object.freeze(panes), lit: Object.freeze(lit), step });
  const out = {};
  out[B.plasterA] = spec(per((b) => [[b * bay + 40, 14, 48, 32]]), [1, 1, 0, 0], 1);
  out[B.plasterB] = spec(per((b) => [[b * bay + 18, 14, 34, 32], [b * bay + 76, 14, 34, 32]]), [1, 1, 0, 1, 0, 0, 1, 0], 1);
  out[B.oldTown] = spec(per((b) => [[b * bay + 46, 10, 36, 40]]), [0, 1, 1, 0], 2);
  out[B.brick] = spec(per((b) => [[b * bay + 40, 14, 48, 32]]), [1, 0, 1, 0], 1);
  out[B.shop] = spec(per((b) => [[b * bay + 8, 18, 112, 40]]), [1, 1, 0, 1], 1);
  const office = [];
  for (let i = 0; i < MK_ATLAS.bays * 4; i++) office.push(Object.freeze([i * 32 + 2, 16, 28, 30]));
  out[B.office] = spec(office, [1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0], 1);
  out[B.industrial] = spec([0, 2].map((b) => Object.freeze([b * bay + 40, 10, 64, 14])), [1, 0], 2);
  out[B.house] = spec(per((b) => [[b * bay + 46, 16, 36, 28]]), [1, 0, 0, 1], 2);
  out[B.door] = spec([0, 2, 3].map((b) => Object.freeze([b * bay + 40, 16, 48, 30])), [1, 0, 1], 1);
  out[B.church] = spec(per((b) => [[b * bay + 48, 14, 32, 40]]), [0, 1, 0, 0], 1);
  return out;
}

/**
 * Whole bays (0 .. bays - 1, a multiple of `step`) by which storey `s` of the
 * building with hash `h` shifts its facade: a fixed function of both.
 */
function mkStoreyShift(h, s, step) {
  let x = ((h >>> 0) ^ Math.imul(s + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  const st = Math.max(1, step || 1);
  const n = Math.max(1, Math.floor(MK_ATLAS.bays / st));
  return (x % n) * st;
}

/** v range [bottom, top] of atlas band `i` (three.js flips canvas rows: v = 1 is row 0). */
function mkBandV(i) {
  const A = MK_ATLAS;
  const top = i * A.band + A.gutter;
  const bottom = (i + 1) * A.band - A.gutter;
  return [1 - bottom / A.height, 1 - top / A.height];
}

// Linear vertex colours (the material multiplies them with the atlas).
const MK_FACADES = Object.freeze([
  [1.0, 0.95, 0.84],
  [1.0, 0.92, 0.72],
  [0.98, 0.84, 0.74],
  [0.86, 0.92, 0.8],
  [0.84, 0.88, 0.94],
  [0.95, 0.95, 0.93],
  [0.82, 0.8, 0.78],
  [0.96, 0.82, 0.6],
]);
const MK_ROOFS_FLAT = Object.freeze([[0.36, 0.36, 0.35], [0.44, 0.43, 0.41], [0.3, 0.31, 0.32]]);
const MK_ROOFS_TILE = Object.freeze([[0.62, 0.3, 0.22], [0.52, 0.26, 0.2], [0.42, 0.4, 0.42]]);
const MK_COLOURS = Object.freeze({
  plinth: Object.freeze([0.5, 0.48, 0.46]),
  paving: Object.freeze([0.42, 0.42, 0.4]),
  kerb: Object.freeze([0.62, 0.62, 0.6]),
  skirt: Object.freeze([0.3, 0.29, 0.27]),
  industrial: Object.freeze([0.78, 0.8, 0.82]),
});

// The engine's sun stands overhead (its directional light shines straight
// down), so a wall sees only the ambient and hemisphere lights, about a third
// of what a roof gets. Wall colours carry this gain, so facades read as lit
// plaster beside the engine's own scenery; the map layer fades it out with
// the sun (build-buildings.js updateLight), as headlights need no gain.
const MK_WALL_GAIN = 2;

function mkGain(c) {
  return [c[0] * MK_WALL_GAIN, c[1] * MK_WALL_GAIN, c[2] * MK_WALL_GAIN];
}

/** Bands of a building's ground floor and upper storeys, and its colours. */
function mkBuildingStyle(b) {
  const B = MK_ATLAS.bands;
  const h = b.form.hash;
  const cls = b.form.cls;
  const pick = (list, salt) => list[((h >>> salt) % list.length + list.length) % list.length];
  let upper = pick([B.plasterA, B.plasterB, B.oldTown, B.plasterA, B.brick], 3);
  let ground = upper;
  let colour = pick(MK_FACADES, 7);
  if (cls === 'house') {
    upper = B.house;
    ground = B.house;
  } else if (cls === 'small') {
    upper = B.garage;
    ground = B.garage;
    colour = pick([[0.78, 0.77, 0.75], [0.7, 0.68, 0.66], [0.85, 0.83, 0.8]], 7);
  } else if (cls === 'industrial' || cls === 'parking') {
    upper = B.industrial;
    ground = B.industrial;
    colour = MK_COLOURS.industrial;
  } else if (cls === 'office') {
    upper = B.office;
    ground = B.shop;
    colour = pick([[0.85, 0.87, 0.9], [0.92, 0.92, 0.9]], 7);
  } else if (cls === 'church') {
    upper = B.church;
    ground = B.church;
    colour = pick([[0.95, 0.93, 0.86], [0.92, 0.88, 0.8]], 7);
  } else if (cls === 'civic') {
    upper = pick([B.plasterA, B.office, B.brick], 3);
    ground = B.door;
  } else {
    // Blocks and shops: shops at street level in town, a front door elsewhere.
    ground = cls === 'shop' || (b.profile === 'urban' && ((h >>> 11) % 3) !== 0) ? B.shop : B.door;
  }
  return { upper, ground, colour, roofFlat: pick(MK_ROOFS_FLAT, 13), roofTile: pick(MK_ROOFS_TILE, 17), u0: ((h >>> 5) % 97) / 97 };
}

// --- array helpers ------------------------------------------------------------------

/** Empty arrays for one mesh. */
function mkArrays() {
  return { positions: [], normals: [], colours: [], uvs: [], indices: [] };
}

function mkVert(out, x, y, z, n, c, u, v) {
  out.positions.push(x, y, z);
  out.normals.push(n[0], n[1], n[2]);
  out.colours.push(c[0], c[1], c[2]);
  out.uvs.push(u, v);
  return out.positions.length / 3 - 1;
}

/** Triangle (a, b, c) wound to face normal n. */
function mkTri(out, a, b, c, n) {
  const p = out.positions;
  const ux = p[3 * b] - p[3 * a];
  const uy = p[3 * b + 1] - p[3 * a + 1];
  const uz = p[3 * b + 2] - p[3 * a + 2];
  const vx = p[3 * c] - p[3 * a];
  const vy = p[3 * c + 1] - p[3 * a + 1];
  const vz = p[3 * c + 2] - p[3 * a + 2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  if (cx * n[0] + cy * n[1] + cz * n[2] < 0) out.indices.push(a, c, b);
  else out.indices.push(a, b, c);
}

function mkQuad(out, a, b, c, d, n) {
  mkTri(out, a, b, c, n);
  mkTri(out, a, c, d, n);
}

function mkRingArea2(r) {
  const n = r.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += r[2 * i + 1] * r[2 * j] - r[2 * i] * r[2 * j + 1];
  }
  return s;
}

// --- buildings ----------------------------------------------------------------------

/**
 * Panes of band spec `w` whose centres a wall shows between u = ua and ub
 * (repeats): { panes, lit }.
 */
function mkCountPanes(w, ua, ub) {
  let panes = 0;
  let lit = 0;
  for (let i = 0; i < w.panes.length; i++) {
    const p = w.panes[i];
    const uc = (p[0] + p[2] / 2) / MK_ATLAS.width;
    // Centres at uc + n for every integer n in [ua, ub).
    const n = Math.ceil(ub - uc) - Math.ceil(ua - uc);
    if (n > 0) {
      panes += n;
      if (w.lit[i]) lit += n;
    }
  }
  return { panes, lit };
}

/**
 * Walls of one ring. `facing` +1 for an outer ring (walls face away from
 * its inside), -1 for a courtyard (walls face into it). Each band may shift
 * its u (`band.shift`, repeats) and count its windows into `windows`.
 */
function mkWalls(out, ring, facing, bands, ox, oz, u0, colour, windows) {
  const n = ring.length >> 1;
  const away = mkRingArea2(ring) < 0 ? 1 : -1;
  let s = u0 * MK_ATLAS.repeat;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ax = ring[2 * i] - ox;
    const az = ring[2 * i + 1] - oz;
    const bx = ring[2 * j] - ox;
    const bz = ring[2 * j + 1] - oz;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) continue;
    // Away from the ring's inside: (dz, -dx) for a clockwise (up-area < 0) ring.
    const sg = away * facing;
    const nrm = [(sg * dz) / len, 0, (-sg * dx) / len];
    const ua = s / MK_ATLAS.repeat;
    const ub = (s + len) / MK_ATLAS.repeat;
    for (const band of bands) {
      const v = mkBandV(band.band);
      const c = mkGain(band.colour || colour);
      const sh = band.shift || 0;
      const a0 = mkVert(out, ax, band.y0, az, nrm, c, ua + sh, v[0]);
      const b0 = mkVert(out, bx, band.y0, bz, nrm, c, ub + sh, v[0]);
      const b1 = mkVert(out, bx, band.y1, bz, nrm, c, ub + sh, v[1]);
      const a1 = mkVert(out, ax, band.y1, az, nrm, c, ua + sh, v[1]);
      mkQuad(out, a0, b0, b1, a1, nrm);
      const w = windows && MK_WINDOWS[band.band];
      if (w && band.windows !== false) {
        const n = mkCountPanes(w, ua + sh, ub + sh);
        windows.panes += n.panes;
        windows.lit += n.lit;
      }
    }
    s += len;
  }
}

/** Oriented box of a ring: { cx, cz, ux, uz, hl, hs, fill } (u the long axis). */
function mkObb(ring) {
  const n = ring.length >> 1;
  let best = null;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    let ux = ring[2 * j] - ring[2 * i];
    let uz = ring[2 * j + 1] - ring[2 * i + 1];
    const l = Math.hypot(ux, uz);
    if (l < 1e-6) continue;
    ux /= l;
    uz /= l;
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const a = ring[2 * k] * ux + ring[2 * k + 1] * uz;
      const b = -ring[2 * k] * uz + ring[2 * k + 1] * ux;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
    }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) best = { area, ux, uz, a0, a1, b0, b1 };
  }
  if (!best) return null;
  let { ux, uz } = best;
  let hl = (best.a1 - best.a0) / 2;
  let hs = (best.b1 - best.b0) / 2;
  const ca = (best.a0 + best.a1) / 2;
  const cb = (best.b0 + best.b1) / 2;
  const cx = ca * ux - cb * uz;
  const cz = ca * uz + cb * ux;
  if (hs > hl) {
    // Long axis first.
    const t = hl;
    hl = hs;
    hs = t;
    const nux = -uz;
    const nuz = ux;
    ux = nux;
    uz = nuz;
  }
  const fill = best.area > 0 ? Math.abs(mkRingArea2(ring)) / 2 / best.area : 0;
  return { cx, cz, ux, uz, hl, hs, fill };
}

/** Pitched roof on the footprint's oriented box, or false when it is not box-like. */
function mkPitchedRoof(out, b, kind, eave, ox, oz, style, gableColour) {
  const box = mkObb(b.outer);
  if (!box || box.fill < 0.85 || box.hs * 2 > 22 || box.hs < 1.5 || (b.outer.length >> 1) > 12) return false;
  const church = b.form.cls === 'church';
  const pitch = church ? 0.95 : 0.75;
  const rise = Math.min(church ? 15 : 7, box.hs * Math.tan(pitch));
  const over = 0.3;
  const hl = box.hl + over;
  const hs = box.hs + over;
  const P = (a, c, y) => [box.cx + a * box.ux - c * box.uz - ox, y, box.cz + a * box.uz + c * box.ux - oz];
  const eaveY = eave - over * Math.tan(pitch);
  const ridgeY = eave + rise;
  const A = P(-hl, -hs, eaveY);
  const B = P(hl, -hs, eaveY);
  const C = P(hl, hs, eaveY);
  const D = P(-hl, hs, eaveY);
  // A hipped roof's ridge stops short of the ends; a gabled one runs out over
  // the gable walls with the eaves.
  const hip = kind === 'hipped' ? Math.min(box.hs, box.hl * 0.999) : 0;
  const ridgeEnd = hip > 0 ? box.hl - hip : hl;
  const R0 = P(-ridgeEnd, 0, ridgeY);
  const R1 = P(ridgeEnd, 0, ridgeY);
  const tv = mkBandV(MK_ATLAS.bands.tiles);
  const face = (pts, uvs, colour, band) => {
    // Normal from the first three points, turned up (roofs) or out (gables).
    const [p0, p1, p2] = pts;
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    // Outward: away from the box centre (and up for a slope).
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length - (box.cx - ox);
    const mz = pts.reduce((s, p) => s + p[2], 0) / pts.length - (box.cz - oz);
    if (n[0] * mx + n[2] * mz < 0 || (band === 'roof' && n[1] < 0)) n = [-n[0], -n[1], -n[2]];
    const idx = pts.map((p, i) => mkVert(out, p[0], p[1], p[2], n, colour, uvs[i][0], uvs[i][1]));
    for (let i = 1; i < idx.length - 1; i++) mkTri(out, idx[0], idx[i], idx[i + 1], n);
  };
  const ru = (a) => (a + hl) / 6;
  const lo = tv[0];
  const hi = tv[1];
  // Slopes (v from the eave to the ridge inside the tile band).
  face([A, B, R1, R0], [[ru(-hl), lo], [ru(hl), lo], [ru(ridgeEnd), hi], [ru(-ridgeEnd), hi]], style.roofTile, 'roof');
  face([C, D, R0, R1], [[ru(hl), lo], [ru(-hl), lo], [ru(-ridgeEnd), hi], [ru(ridgeEnd), hi]], style.roofTile, 'roof');
  if (hip > 0) {
    face([B, C, R1], [[0, lo], [(2 * hs) / 6, lo], [hs / 6, hi]], style.roofTile, 'roof');
    face([D, A, R0], [[0, lo], [(2 * hs) / 6, lo], [hs / 6, hi]], style.roofTile, 'roof');
  } else {
    // Gable walls in the end walls' plane: plain plaster from the eave to the ridge.
    const wv = mkBandV(MK_ATLAS.bands.plain);
    const gu = [[0, wv[0]], [(2 * box.hs) / MK_ATLAS.repeat, wv[0]], [box.hs / MK_ATLAS.repeat, wv[1]]];
    face([P(box.hl, -box.hs, eave), P(box.hl, box.hs, eave), P(box.hl, 0, ridgeY)], gu, mkGain(gableColour), 'wall');
    face([P(-box.hl, box.hs, eave), P(-box.hl, -box.hs, eave), P(-box.hl, 0, ridgeY)], gu, mkGain(gableColour), 'wall');
  }
  return true;
}

/**
 * Append one building to `out`.
 * b: a plan building (plan.js); ground: { base, low } — the ground under its
 * footprint (highest and lowest point, m); opts: { originX, originZ,
 * windows } with `windows` an optional { panes, lit } the building's window
 * panes are added to (MK_WINDOWS: every pane its facades show, and the ones
 * lit at night). Returns the number of triangles added.
 */
function mkBuildingArrays(out, b, ground, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const windows = o.windows && typeof o.windows === 'object' ? o.windows : null;
  const tri0 = out.indices.length;
  const style = mkBuildingStyle(b);
  const base = ground.base;
  const low = Math.min(ground.low, base);
  const top = base + b.form.height;
  const plinthTop = base + 0.3;
  const storeys = Math.max(1, b.form.storeys);
  const fh = (top - plinthTop) / storeys;
  const bands = [{ band: MK_ATLAS.bands.plain, y0: low - 0.6, y1: plinthTop, colour: MK_COLOURS.plinth }];
  for (let s = 0; s < storeys; s++) {
    const band = s === 0 ? style.ground : style.upper;
    const w = MK_WINDOWS[band];
    // Whole bays, so windows stay one above another (MK_WINDOWS).
    const shift = w ? mkStoreyShift(b.form.hash >>> 0, s, w.step) / MK_ATLAS.bays : 0;
    bands.push({ band, y0: plinthTop + s * fh, y1: plinthTop + (s + 1) * fh, shift });
  }
  mkWalls(out, b.outer, 1, bands, ox, oz, style.u0, style.colour, windows);
  for (const h of b.holes || []) mkWalls(out, h, -1, bands, ox, oz, style.u0, style.colour, windows);
  let pitched = false;
  if (b.form.roof === 'gabled' || b.form.roof === 'hipped') {
    pitched = mkPitchedRoof(out, b, b.form.roof, top, ox, oz, style, style.colour);
  }
  // Flat roof (or the ceiling under a pitched one, unseen): the footprint's triangles.
  if (!pitched) {
    const wv = mkBandV(MK_ATLAS.bands.white);
    const up = [0, 1, 0];
    const t = b.tris;
    for (let i = 0; i + 5 < t.length; i += 6) {
      const a = mkVert(out, t[i] - ox, top, t[i + 1] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      const c = mkVert(out, t[i + 2] - ox, top, t[i + 3] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      const d = mkVert(out, t[i + 4] - ox, top, t[i + 5] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      mkTri(out, a, c, d, up);
    }
  }
  return (out.indices.length - tri0) / 3;
}

// --- streets ------------------------------------------------------------------------

/** laneParam of an unmarked ribbon (as hwkit.js HK_PLAIN): no line lands on u 0.3-0.4. */
const MK_PLAIN = Object.freeze([100, 1, 0]);

/** Empty arrays for a road-material mesh. */
function mkRoadArrays() {
  return { positions: [], normals: [], uvs: [], lanes: [], indices: [] };
}

/**
 * Pairs of left / right points of a ribbon whose edges were cut separately:
 * index i of each edge, the last point repeated once an edge has ended.
 */
function mkPairs(left, right) {
  const nl = left.length / 3;
  const nr = right.length / 3;
  const n = Math.max(nl, nr);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.min(i, nl - 1);
    const b = Math.min(i, nr - 1);
    out.push([left[3 * a], left[3 * a + 1], left[3 * a + 2], right[3 * b], right[3 * b + 1], right[3 * b + 2]]);
  }
  return out;
}

/**
 * Append one street to `road` (engine road material): every piece's ribbon.
 * A kerb return's fill (a piece marked corner: true) is plain, whatever the
 * street: its v runs round the arc, not along the street's lanes.
 * heightAt(x, z) gives the surface height there (m). Returns triangles added.
 */
function mkStreetArrays(road, st, heightAt, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const tri0 = road.indices.length;
  let lp = MK_PLAIN;
  if (st.marked) {
    const total = Math.max(1, st.lanes);
    // An open world's street sets its own divider (tiles.js owDividerRatio).
    lp = [st.hw, total, typeof st.dratio === 'number' ? st.dratio : st.oneway ? -1 : 0];
  }
  for (const p of st.pieces) {
    const marked = st.marked && !p.corner;
    const lq = marked ? lp : MK_PLAIN;
    const pairs = mkPairs(p.left, p.right);
    const base = road.positions.length / 3;
    for (const q of pairs) {
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      road.positions.push(q[0] - ox, yl, q[1] - oz, q[3] - ox, yr, q[4] - oz);
      road.normals.push(0, 1, 0, 0, 1, 0);
      // 16 v per 100 m, as the engine's ribbon (its dashes repeat every 2 v).
      const vl = q[2] * 0.16;
      const vr = q[5] * 0.16;
      if (marked) road.uvs.push(0, vl, 1, vr);
      else road.uvs.push(0.3, vl, 0.4, vr);
      road.lanes.push(lq[0], lq[1], lq[2], lq[0], lq[1], lq[2]);
    }
    for (let i = 0; i + 1 < pairs.length; i++) {
      const a = base + 2 * i;
      mkRoadQuad(road, a, a + 1, a + 3, a + 2);
    }
  }
  return (road.indices.length - tri0) / 3;
}

/** Quad facing up, skipping triangles with no area (cut ends). */
function mkRoadQuad(r, a, b, c, d) {
  for (const t of [[a, b, c], [a, c, d]]) {
    const p = r.positions;
    const ux = p[3 * t[1]] - p[3 * t[0]];
    const uz = p[3 * t[1] + 2] - p[3 * t[0] + 2];
    const vx = p[3 * t[2]] - p[3 * t[0]];
    const vz = p[3 * t[2] + 2] - p[3 * t[0] + 2];
    const cy = uz * vx - ux * vz;
    if (Math.abs(cy) < 1e-6) continue;
    if (cy < 0) r.indices.push(t[0], t[2], t[1]);
    else r.indices.push(t[0], t[1], t[2]);
  }
}

/**
 * Append the sidewalks of one street to `out` (the building material): a
 * paved top MK kerb height above the street, a kerb face toward the street
 * and a skirt on the outside. Returns triangles added.
 */
function mkWalkArrays(out, st, heightAt, opts, kerb) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const tri0 = out.indices.length;
  const h = typeof kerb === 'number' ? kerb : 0.1;
  const wv = mkBandV(MK_ATLAS.bands.white);
  const vm = (wv[0] + wv[1]) / 2;
  for (const w of st.walks) {
    const pairs = mkPairs(w.left, w.right);
    if (pairs.length < 2) continue;
    // The street lies on the walk's right when it is on the street's left.
    const innerIsRight = w.side < 0;
    const P = pairs.map((q) => {
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      return { lx: q[0] - ox, lz: q[1] - oz, ly: yl, rx: q[3] - ox, rz: q[4] - oz, ry: yr };
    });
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i];
      const b = P[i + 1];
      // Top.
      const up = [0, 1, 0];
      const t0 = mkVert(out, a.lx, a.ly + h, a.lz, up, MK_COLOURS.paving, 0.5, vm);
      const t1 = mkVert(out, a.rx, a.ry + h, a.rz, up, MK_COLOURS.paving, 0.5, vm);
      const t2 = mkVert(out, b.rx, b.ry + h, b.rz, up, MK_COLOURS.paving, 0.5, vm);
      const t3 = mkVert(out, b.lx, b.ly + h, b.lz, up, MK_COLOURS.paving, 0.5, vm);
      mkWalkQuad(out, t0, t1, t2, t3, up);
      // Side faces: kerb toward the street, skirt outside.
      for (const inner of [true, false]) {
        const right = inner === innerIsRight;
        const ax = right ? a.rx : a.lx;
        const az = right ? a.rz : a.lz;
        const ay = right ? a.ry : a.ly;
        const bx = right ? b.rx : b.lx;
        const bz = right ? b.rz : b.lz;
        const by = right ? b.ry : b.ly;
        // Normal: away from the walk's other edge (a square corner's piece:
        // across the face, which turns round its corners).
        const cx = right ? a.lx : a.rx;
        const cz = right ? a.lz : a.rz;
        let nx = ax - cx;
        let nz = az - cz;
        if (w.square) {
          const px = bz - az;
          const pz = ax - bx;
          const sg = px * nx + pz * nz < 0 ? -1 : 1;
          nx = px * sg;
          nz = pz * sg;
        }
        const l = Math.hypot(nx, nz) || 1;
        const n = [nx / l, 0, nz / l];
        const colour = inner ? MK_COLOURS.kerb : MK_COLOURS.skirt;
        const foot = inner ? -0.02 : -0.3;
        const s0 = mkVert(out, ax, ay + foot, az, n, colour, 0.5, vm);
        const s1 = mkVert(out, bx, by + foot, bz, n, colour, 0.5, vm);
        const s2 = mkVert(out, bx, by + h, bz, n, colour, 0.5, vm);
        const s3 = mkVert(out, ax, ay + h, az, n, colour, 0.5, vm);
        mkWalkQuad(out, s0, s1, s2, s3, n);
      }
    }
    // Caps (a square corner's piece): a face across the first or last
    // section, away from the next one ('skirt' or 'kerb').
    const caps = Array.isArray(w.caps) ? w.caps : [];
    for (const [at, next, kind] of [[0, 1, caps[0]], [P.length - 1, P.length - 2, caps[1]]]) {
      if (kind !== 'skirt' && kind !== 'kerb') continue;
      const a = P[at];
      const b = P[next];
      let nx = a.rz - a.lz;
      let nz = a.lx - a.rx;
      if (nx * ((a.lx + a.rx - b.lx - b.rx) / 2) + nz * ((a.lz + a.rz - b.lz - b.rz) / 2) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const l = Math.hypot(nx, nz) || 1;
      const n = [nx / l, 0, nz / l];
      const colour = kind === 'kerb' ? MK_COLOURS.kerb : MK_COLOURS.skirt;
      const foot = kind === 'kerb' ? -0.02 : -0.3;
      const s0 = mkVert(out, a.lx, a.ly + foot, a.lz, n, colour, 0.5, vm);
      const s1 = mkVert(out, a.rx, a.ry + foot, a.rz, n, colour, 0.5, vm);
      const s2 = mkVert(out, a.rx, a.ry + h, a.rz, n, colour, 0.5, vm);
      const s3 = mkVert(out, a.lx, a.ly + h, a.lz, n, colour, 0.5, vm);
      mkWalkQuad(out, s0, s1, s2, s3, n);
    }
  }
  return (out.indices.length - tri0) / 3;
}

/** Quad wound to face n, skipping degenerate triangles. */
function mkWalkQuad(out, a, b, c, d, n) {
  for (const t of [[a, b, c], [a, c, d]]) {
    const p = out.positions;
    const ux = p[3 * t[1]] - p[3 * t[0]];
    const uy = p[3 * t[1] + 1] - p[3 * t[0] + 1];
    const uz = p[3 * t[1] + 2] - p[3 * t[0] + 2];
    const vx = p[3 * t[2]] - p[3 * t[0]];
    const vy = p[3 * t[2] + 1] - p[3 * t[0] + 1];
    const vz = p[3 * t[2] + 2] - p[3 * t[0] + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (Math.hypot(cx, cy, cz) < 1e-6) continue;
    mkTri(out, t[0], t[1], t[2], n);
  }
}

/** Colours of the water works (WP23): quay walls, bridge decks and piers, tunnel portals. */
const MK_WORKS = Object.freeze({
  quay: Object.freeze([0.46, 0.44, 0.4]),
  deck: Object.freeze([0.5, 0.5, 0.48]),
  pier: Object.freeze([0.44, 0.43, 0.41]),
  portal: Object.freeze([0.56, 0.55, 0.52]),
});

/**
 * A box of colour c: centre (cx, cz), unit axis (ux, uz) with half-length hu
 * along it and hv across, from height y0 to y1 (relative to the origin).
 */
function mkBox(out, cx, cz, ux, uz, hu, hv, y0, y1, c, vm) {
  const vx = -uz;
  const vz = ux;
  const P = [
    [cx - ux * hu - vx * hv, cz - uz * hu - vz * hv],
    [cx + ux * hu - vx * hv, cz + uz * hu - vz * hv],
    [cx + ux * hu + vx * hv, cz + uz * hu + vz * hv],
    [cx - ux * hu + vx * hv, cz - uz * hu + vz * hv],
  ];
  for (const [y, n] of [[y1, [0, 1, 0]], [y0, [0, -1, 0]]]) {
    const q = P.map((p) => mkVert(out, p[0], y, p[1], n, c, 0.5, vm));
    mkQuad(out, q[0], q[1], q[2], q[3], n);
  }
  for (let i = 0; i < 4; i++) {
    const a = P[i];
    const b = P[(i + 1) % 4];
    // Outward: away from the box's centre.
    let nx = b[1] - a[1];
    let nz = a[0] - b[0];
    if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const l = Math.hypot(nx, nz) || 1;
    const n = [nx / l, 0, nz / l];
    // Walls carry the wall gain, as facades do (MK_WALL_GAIN).
    const cw = mkGain(c);
    const s0 = mkVert(out, a[0], y0, a[1], n, cw, 0.5, vm);
    const s1 = mkVert(out, b[0], y0, b[1], n, cw, 0.5, vm);
    const s2 = mkVert(out, b[0], y1, b[1], n, cw, 0.5, vm);
    const s3 = mkVert(out, a[0], y1, a[1], n, cw, 0.5, vm);
    mkQuad(out, s0, s1, s2, s3, n);
  }
}

/**
 * The water works of an open-world tile (open/tiles.js owTile's `water`)
 * into `out` (mkArrays, the building material): quay walls from the ground
 * down to dims.quayFoot, facing the water; bridge decks (top dims.deckTop
 * relative to the ground, under the street's ribbon, dims.deckDepth deep);
 * piers from the deck down below the water (dims.waterDepth + 1); tunnel
 * portals (pillars dims.portalPillar wide either side of the opening and a
 * lintel dims.portalLintel deep and high, dims.portalHeight overall).
 * heightAt(x, z) is the ground. Vertical faces carry MK_WALL_GAIN, as
 * facades do. Returns the triangles added.
 */
function mkWaterWorksArrays(out, w, heightAt, opts, dims) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const D = dims || {};
  const quayFoot = typeof D.quayFoot === 'number' ? D.quayFoot : 3.5;
  const deckTop = typeof D.deckTop === 'number' ? D.deckTop : -0.03;
  const deckDepth = typeof D.deckDepth === 'number' ? D.deckDepth : 1;
  const waterDepth = typeof D.waterDepth === 'number' ? D.waterDepth : 2.5;
  const pH = typeof D.portalHeight === 'number' ? D.portalHeight : 4.5;
  const pP = typeof D.portalPillar === 'number' ? D.portalPillar : 0.8;
  const pL = typeof D.portalLintel === 'number' ? D.portalLintel : 1;
  const tri0 = out.indices.length;
  const wv = mkBandV(MK_ATLAS.bands.white);
  const vm = (wv[0] + wv[1]) / 2;
  if (!w) return 0;
  const q = w.quays || [];
  for (let k = 0; k + 5 < q.length; k += 6) {
    const y = heightAt((q[k] + q[k + 2]) / 2, (q[k + 1] + q[k + 3]) / 2);
    const n = [q[k + 4], 0, q[k + 5]];
    const c = mkGain(MK_WORKS.quay);
    const s0 = mkVert(out, q[k] - ox, y - quayFoot, q[k + 1] - oz, n, c, 0.5, vm);
    const s1 = mkVert(out, q[k + 2] - ox, y - quayFoot, q[k + 3] - oz, n, c, 0.5, vm);
    const s2 = mkVert(out, q[k + 2] - ox, y, q[k + 3] - oz, n, c, 0.5, vm);
    const s3 = mkVert(out, q[k] - ox, y, q[k + 1] - oz, n, c, 0.5, vm);
    mkWalkQuad(out, s0, s1, s2, s3, n);
  }
  for (const d of w.decks || []) {
    const pairs = mkPairs(d.left, d.right);
    if (pairs.length < 2) continue;
    const c = MK_WORKS.deck;
    const P = pairs.map((p) => {
      const yl = heightAt(p[0], p[1]);
      const yr = heightAt(p[3], p[4]);
      return { lx: p[0] - ox, lz: p[1] - oz, ly: yl, rx: p[3] - ox, rz: p[4] - oz, ry: yr };
    });
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i];
      const b = P[i + 1];
      for (const [dy, n] of [[deckTop, [0, 1, 0]], [deckTop - deckDepth, [0, -1, 0]]]) {
        const t0 = mkVert(out, a.lx, a.ly + dy, a.lz, n, c, 0.5, vm);
        const t1 = mkVert(out, a.rx, a.ry + dy, a.rz, n, c, 0.5, vm);
        const t2 = mkVert(out, b.rx, b.ry + dy, b.rz, n, c, 0.5, vm);
        const t3 = mkVert(out, b.lx, b.ly + dy, b.lz, n, c, 0.5, vm);
        mkWalkQuad(out, t0, t1, t2, t3, n);
      }
      for (const right of [false, true]) {
        const ax = right ? a.rx : a.lx;
        const az = right ? a.rz : a.lz;
        const ay = right ? a.ry : a.ly;
        const bx = right ? b.rx : b.lx;
        const bz = right ? b.rz : b.lz;
        const by = right ? b.ry : b.ly;
        let nx = ax - (right ? a.lx : a.rx);
        let nz = az - (right ? a.lz : a.rz);
        const l = Math.hypot(nx, nz) || 1;
        const n = [nx / l, 0, nz / l];
        const cw = mkGain(c);
        const s0 = mkVert(out, ax, ay + deckTop - deckDepth, az, n, cw, 0.5, vm);
        const s1 = mkVert(out, bx, by + deckTop - deckDepth, bz, n, cw, 0.5, vm);
        const s2 = mkVert(out, bx, by + deckTop, bz, n, cw, 0.5, vm);
        const s3 = mkVert(out, ax, ay + deckTop, az, n, cw, 0.5, vm);
        mkWalkQuad(out, s0, s1, s2, s3, n);
      }
    }
  }
  for (const p of w.piers || []) {
    const y = heightAt(p.x, p.z);
    mkBox(out, p.x - ox, p.z - oz, p.tx, p.tz, p.along / 2, p.across / 2, y - waterDepth - 1, y + deckTop - deckDepth, MK_WORKS.pier, vm);
  }
  for (const p of w.portals || []) {
    const y = heightAt(p.x, p.z);
    // Across the opening: (mx, mz); the frame stands from the mouth pL into the tunnel.
    const mx = -p.tz;
    const mz = p.tx;
    const cx = p.x - ox + (p.tx * pL) / 2;
    const cz = p.z - oz + (p.tz * pL) / 2;
    for (const side of [-1, 1]) {
      const off = p.hw + pP / 2;
      mkBox(out, cx + mx * off * side, cz + mz * off * side, p.tx, p.tz, pL / 2, pP / 2, y - 0.3, y + pH, MK_WORKS.portal, vm);
    }
    mkBox(out, cx, cz, p.tx, p.tz, pL / 2, p.hw, y + pH - pL, y + pH, MK_WORKS.portal, vm);
  }
  return (out.indices.length - tri0) / 3;
}


/* --- plan.js --- */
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





/** Bump when a seed's chunks change (2: kerb returns at the stubs' mouths). */
const SUBURB_PLAN_VERSION = 2;

/** Nodes per chunk. */
const SUBURB_CHUNK = 16;

const SB_DEG = Math.PI / 180;
const SUBURB_RULES = Object.freeze({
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
function createSuburbPlan(opts) {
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


/* --- plan.js --- */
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






/** Bump when a seed's chunks change. */
const URBAN_PLAN_VERSION = 1;

/** Nodes per chunk. */
const URBAN_CHUNK = 16;
const URBAN_PLAN_RULES = Object.freeze({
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
function createUrbanPlan(opts) {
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


/* --- tiles.js --- */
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




/** Bump when owIndex / owTile give other content for the same pack. */
const OPEN_VERSION = 4;
const OW_LIMITS = Object.freeze({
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
const OW_EDGE_WALL = -1;
/** Wall ids of water zones (this less the zone's index) and of thin walls, railings and portals (this less theirs). */
const OW_WATER_WALL = -100;
const OW_THIN_WALL = -1000000;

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
const OW_GROUND = Object.freeze({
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
function owTileId(ix, iz) {
  return (ix + 512) * 1024 + (iz + 512);
}

/** Tile (ix, iz) of a tile id. */
function owTileOf(id) {
  return { ix: Math.floor(id / 1024) - 512, iz: (id % 1024) - 512 };
}

/** Half-width (m) of a street of an edge, as mapkit/plan.js mkStreetCandidate. */
function owHalfWidth(e) {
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
function owIndex(world, opts) {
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
const OW_REGION = Object.freeze({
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
function owPrepTile(index, ix, iz) {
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
function owGround(index, x, z) {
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
function owNearest(index, x, z, reach, prefer) {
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
function owLanes(s, dir, hand) {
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
function owLocate(index, x, z, h, hand, prefer) {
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
function owStartPose(index, hand, x, z) {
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
function owSnapPose(index, x, z, h, hand) {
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
function owDividerRatio(s) {
  const total = s.lanesF + s.lanesB;
  if (s.lanesF === 0 || s.lanesB === 0 || total === 0) return -1;
  return (s.lanesB - s.lanesF) / total;
}

/** Whether (x, z) is inside the town (the data box inset by OW_LIMITS.inset). */
function owInside(index, x, z) {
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
function owWall(index, x, z) {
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
function owTile(index, ix, iz, opts) {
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
function owWanted(index, x, z, h, v, ring) {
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


/* --- drive.js --- */
// The open world's autopilot planner (worlds-plan.md WP24, Appendix AB).
//
// An open world (open/tiles.js) has no engine road to follow, so its
// autopilot drives the pack's network itself. This module is the pure part:
// it picks the streets, lays the line the car follows and the speed it may
// drive there. The engine's autopilot (the `WorldRoads open autopilot` seam in
// build-main.js) steers to the target point it gives, as it steers to its own
// road.
//
// The network is the route graph (route/graph.js): directed arcs, one-ways
// run only their way, no U-turns, no turn sharper than THETA_MAX, turn
// restrictions obeyed. The drive keeps to the network's core: the arcs of
// the street classes a car drives through (OD_CORE), inside the town, that
// form the largest strongly connected set. From every core arc every other
// can be reached, so the car never meets a dead end and never leaves the
// town. A car that starts off the core takes the shortest way onto it.
//
// At a junction the next arc is drawn from the legal ones, weighted toward
// going straight on and toward staying on the same street (OD_LIMITS.wStraight,
// wSameName), from a seeded generator: the same seed and start give the same
// drive. A planned route (planRouteFrom) replaces the draws until it ends,
// where the car stops.
//
// The line is each arc's centre line offset to its outer lane (owLanes, in
// the world's traffic hand), joined at the junction vertices, with every
// corner filleted to OD_LIMITS.turnR (less where the segments are short) and
// resampled every OD_LIMITS.step metres. The speed at each sample is the
// street's limit, no more than lets the curvature there stay under
// OD_LIMITS.latAcc, braked back from every slower stretch ahead at
// OD_LIMITS.decel.
//
// Frames are world metres; headings h are the engine's (forward = (sin h,
// cos h)); the driver's right of travel (tx, tz) is (-tz, tx).
//
// Top-level names carry the OD_ / od prefix: world.js shares one scope.







/** Bump when the drive (core, choices, line or speeds) changes for the same pack, seed and start. */
const OPEN_DRIVE_VERSION = 3;
const OD_LIMITS = Object.freeze({
  // Planned lateral acceleration in a curve (m/s²); the acceptance bound is 3.
  latAcc: 2.4,
  // Planned braking ahead of a slower stretch (m/s²).
  decel: 2.0,
  // Speed where a street has no limit (km/h), and the most the drive takes (km/h).
  vmaxDefault: 50,
  vmaxCap: 70,
  // Fillet radius of a corner (m), and the share of each segment a fillet may use.
  turnR: 9,
  filletShare: 0.5,
  // Corners smaller than this are left as they are (rad).
  minCorner: 0.005,
  // At a joint the line eases to the smaller lane offset of the two arcs, and
  // on a turn toward the kerb to this share of it, over this many metres
  // either side of the junction.
  kerbTurn: 0.4,
  kerbTaper: 15,
  // Resampling step of the line (m).
  step: 1,
  // Curvature is taken over this many samples either side, and its peak over this many.
  curveSpan: 3,
  curvePeak: 2,
  // The line is planned this far ahead of the car (m) and kept this far behind it.
  ahead: 400,
  behind: 40,
  // A turn this small is going straight on (rad).
  straight: (30 * Math.PI) / 180,
  // Weights of a successor: straight on, the same street name.
  wStraight: 4,
  wSameName: 2,
  // Pure pursuit: lookahead = clamp(lookBase + lookGain · speed, lookMin, lookMax) (m, s).
  lookBase: 1.5,
  lookGain: 0.6,
  lookMin: 3,
  lookMax: 20,
  // Target speed is read this far ahead (s, at least 1 m).
  speedLead: 0.4,
  // A planned route ends this far before its last vertex (m), in its lane.
  stopBack: 6,
  // Searching the car on the line: a window round the last sample, then all of it.
  window: 80,
  // Farther than this from the line (m), the car is placed on the network afresh.
  lost: 30,
  // Smallest half-width of a core street (m).
  coreHw: 2.25,
  // Walls (owWall: a building, a parapet, a quay or the town edge) the line
  // keeps clear of: the body's half-width (m), the clearance beyond it (m),
  // the body's reach behind and ahead of the rear axle (m), the most the line
  // moves aside (m) and how fast it moves aside and back (m per m).
  bodyHalf: 0.95,
  wallClear: 0.35,
  bodyBack: 1,
  bodyFront: 4,
  wallShiftMax: 1.4,
  wallRamp: 0.12,
  // On a two-way street the line (a joint's easing, a wall's push) comes
  // only so near the divider between the two directions that the body
  // stays this far on its own side (m): oncoming traffic keeps its lane
  // (WP25, Appendix AD).
  centreClear: 0.05,
});

/** Street classes the drive goes through. */
const OD_CORE = Object.freeze({
  primary: true,
  primary_link: true,
  secondary: true,
  secondary_link: true,
  tertiary: true,
  tertiary_link: true,
  unclassified: true,
  residential: true,
});

/**
 * The drive's view of an indexed pack: `index` from owIndex, `network` the
 * pack's network (as decodeWorldPack gives it), `hand` 1 (left) or -1 (right).
 * Returns { version, graph, index, hand, streetOf, succ, core, toCore, stats }.
 */
function odCreate(index, network, hand) {
  const graph = createRouteGraph(network);
  const byId = new Map();
  for (const s of index.streets) byId.set(s.id, s);
  const N = graph.arcs.length;
  const streetOf = new Array(N);
  for (let i = 0; i < N; i++) if (graph.arcs[i]) streetOf[i] = byId.get(graph.arcs[i].id) || null;
  // Legal successors of every arc.
  const succ = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = graph.arcs[i];
    if (!a) continue;
    const out = [];
    for (const b of graph.vertices.get(a.to).out) {
      if (graph.reverseOf(a, b)) continue;
      if (Math.abs(graph.turn(a, b)) > THETA_MAX) continue;
      if (!graph.allowed(a, b)) continue;
      if (!streetOf[b.index]) continue;
      out.push(b.index);
    }
    succ[i] = out;
  }
  // Candidate arcs: a core class, wide enough, both ends inside the town.
  const cand = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const a = graph.arcs[i];
    const s = streetOf[i];
    if (!a || !s || !OD_CORE[s.cls] || s.hw < OD_LIMITS.coreHw) continue;
    const v0 = graph.vertices.get(a.from);
    const v1 = graph.vertices.get(a.to);
    if (owInside(index, v0.x, v0.z) && owInside(index, v1.x, v1.z)) cand[i] = 1;
  }
  const core = odLargestScc(N, succ, cand);
  // Metres from every arc's end onto the core (Infinity where none leads there).
  const pred = new Array(N);
  for (let i = 0; i < N; i++) pred[i] = [];
  for (let i = 0; i < N; i++) if (succ[i]) for (const j of succ[i]) pred[j].push(i);
  const toCore = new Float64Array(N).fill(Infinity);
  // Dijkstra with a binary heap of [distance, arc] (stale entries skipped;
  // WP26: a linear frontier took half a second on a 10 x 10 km pack).
  const heap = [];
  const push = (d, i) => {
    heap.push([d, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][0] <= d) break;
      heap[k] = heap[p];
      k = p;
    }
    heap[k] = [d, i];
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let k = 0;
      for (;;) {
        const a = 2 * k + 1;
        if (a >= heap.length) break;
        const b = a + 1 < heap.length && heap[a + 1][0] < heap[a][0] ? a + 1 : a;
        if (heap[b][0] >= last[0]) break;
        heap[k] = heap[b];
        k = b;
      }
      heap[k] = last;
    }
    return top;
  };
  for (let i = 0; i < N; i++) {
    if (core[i]) {
      toCore[i] = 0;
      push(0, i);
    }
  }
  while (heap.length) {
    const [dj, j] = pop();
    if (dj > toCore[j]) continue;
    for (const i of pred[j]) {
      if (core[i]) continue;
      const d = toCore[j] + (core[j] ? 0 : graph.arcs[j].len);
      if (d < toCore[i]) {
        toCore[i] = d;
        push(d, i);
      }
    }
  }
  let arcs = 0;
  let coreArcs = 0;
  let coreM = 0;
  for (let i = 0; i < N; i++) {
    if (!graph.arcs[i]) continue;
    arcs += 1;
    if (core[i]) {
      coreArcs += 1;
      coreM += graph.arcs[i].len;
    }
  }
  return {
    version: OPEN_DRIVE_VERSION,
    graph,
    index,
    hand: hand < 0 ? -1 : 1,
    streetOf,
    succ,
    core,
    toCore,
    stats: { arcs, coreArcs, coreKm: Math.round(coreM / 100) / 10 },
  };
}

/** The largest strongly connected set of the arcs marked in `cand` (Tarjan, iterative), as a Uint8Array mask. */
function odLargestScc(N, succ, cand) {
  const idx = new Int32Array(N).fill(-1);
  const low = new Int32Array(N);
  const on = new Uint8Array(N);
  const stack = [];
  let counter = 0;
  let best = [];
  for (let r = 0; r < N; r++) {
    if (!cand[r] || idx[r] >= 0) continue;
    const work = [[r, 0]];
    idx[r] = low[r] = counter++;
    stack.push(r);
    on[r] = 1;
    while (work.length) {
      const top = work[work.length - 1];
      const v = top[0];
      const list = succ[v];
      if (top[1] < list.length) {
        const w = list[top[1]++];
        if (!cand[w]) continue;
        if (idx[w] < 0) {
          idx[w] = low[w] = counter++;
          stack.push(w);
          on[w] = 1;
          work.push([w, 0]);
        } else if (on[w]) low[v] = Math.min(low[v], idx[w]);
        continue;
      }
      work.pop();
      if (work.length) {
        const u = work[work.length - 1][0];
        low[u] = Math.min(low[u], low[v]);
      }
      if (low[v] === idx[v]) {
        const comp = [];
        let w;
        do {
          w = stack.pop();
          on[w] = 0;
          comp.push(w);
        } while (w !== v);
        if (comp.length > best.length) best = comp;
      }
    }
  }
  const mask = new Uint8Array(N);
  for (const i of best) mask[i] = 1;
  return mask;
}

/** Street limit of arc i in m/s. */
function odVmax(ctx, i) {
  const s = ctx.streetOf[i];
  const a = ctx.graph.arcs[i];
  const v = a.dir > 0 ? s.vmaxF : s.vmaxB;
  const kmh = typeof v === 'number' && v > 0 ? v : OD_LIMITS.vmaxDefault;
  return Math.min(kmh, OD_LIMITS.vmaxCap) / 3.6;
}

/**
 * A driver on `ctx`: its seeded draws, the arcs it has planned (`chain`) and
 * the line over them. `seed` names the drive (any string).
 */
function odDriver(ctx, seed, lane) {
  return {
    ctx,
    // The lane the driver keeps (0 the outer one, at most the arc's last).
    lane: lane > 0 ? Math.floor(lane) : 0,
    // Metres planned ahead (0: OD_LIMITS.ahead).
    ahead: 0,
    seed: String(seed == null ? 'open-drive' : seed),
    rng: createSynthRng(String(seed == null ? 'open-drive' : seed), 'open-drive-v' + OPEN_DRIVE_VERSION),
    chain: [],
    line: null,
    at: 0,
    route: null,
    draws: 0,
  };
}

/**
 * The arc a car at (x, z), heading h, drives: the nearest street within
 * reach, the way the car faces (its legal way on a one-way street). Null when
 * no street of the graph is near.
 */
function odLocateArc(ctx, x, z, h) {
  const n = owNearest(ctx.index, x, z);
  if (!n) return null;
  const s = n.s;
  const fx = Math.sin(h);
  const fz = Math.cos(h);
  const dir = fx * n.tx + fz * n.tz >= 0 ? 1 : -1;
  const ei = ctx.edgeIndex ? ctx.edgeIndex.get(s.id) : odEdgeIndex(ctx).get(s.id);
  if (ei == null) return null;
  const want = dir > 0 ? 2 * ei : 2 * ei + 1;
  if (ctx.graph.arcs[want]) return ctx.graph.arcs[want];
  const other = dir > 0 ? 2 * ei + 1 : 2 * ei;
  return ctx.graph.arcs[other] || null;
}

function odEdgeIndex(ctx) {
  if (!ctx.edgeIndex) {
    const m = new Map();
    ctx.graph.network.edges.forEach((e, i) => m.set(e.id, i));
    ctx.edgeIndex = m;
  }
  return ctx.edgeIndex;
}

/** The next arc after arc i: the route's, else a weighted draw over the legal successors. */
function odNextArc(drv, i) {
  const ctx = drv.ctx;
  if (drv.route) {
    const r = drv.route;
    if (r.next < r.arcs.length) return r.arcs[r.next++];
    return -1;
  }
  const list = ctx.succ[i] || [];
  if (!list.length) return -1;
  if (!ctx.core[i]) {
    // Off the core: the shortest way onto it (ties by arc index).
    let best = -1;
    for (const j of list) {
      const d = ctx.core[j] ? 0 : ctx.toCore[j] + ctx.graph.arcs[j].len;
      if (best < 0 || d < (ctx.core[best] ? 0 : ctx.toCore[best] + ctx.graph.arcs[best].len)) best = j;
    }
    return best;
  }
  const a = ctx.graph.arcs[i];
  const name = ctx.streetOf[i].name;
  let total = 0;
  const w = [];
  const opts = [];
  for (const j of list) {
    if (!ctx.core[j]) continue;
    const t = Math.abs(ctx.graph.turn(a, ctx.graph.arcs[j]));
    let wt = t < OD_LIMITS.straight ? OD_LIMITS.wStraight : 1;
    if (name && ctx.streetOf[j].name === name) wt *= OD_LIMITS.wSameName;
    opts.push(j);
    w.push(wt);
    total += wt;
  }
  if (!opts.length) return -1;
  drv.draws += 1;
  let u = drv.rng.next() * total;
  for (let k = 0; k < opts.length; k++) {
    u -= w[k];
    if (u < 0) return opts[k];
  }
  return opts[opts.length - 1];
}

/** Arc i's offset of lane `lane` (0 the outer one, clamped to its lanes; m, + to the driver's right of its centre line). */
function odLaneC(ctx, i, lane) {
  const ln = owLanes(ctx.streetOf[i], ctx.graph.arcs[i].dir, ctx.hand);
  if (!ln.centres.length) return 0;
  return ln.centres[Math.min(ln.centres.length - 1, lane > 0 ? lane : 0)];
}

/** Whether arc i's street carries traffic both ways (its reverse is a lane too). */
function odTwoWay(ctx, i) {
  const s = ctx.streetOf[i];
  return !!s && s.lanesF > 0 && s.lanesB > 0;
}

/**
 * On a two-way street, the least offset the line may take on arc i so the
 * body stays OD_LIMITS.centreClear on its own side of the divider (the
 * line between the two directions' lanes, which lies off the centre line
 * where the street has more lanes one way): measured toward the driver's
 * right in right-hand traffic, toward the left in left-hand traffic (the
 * side lane offsets take), never more than lane `lane`'s own offset. Null
 * on a one-way street.
 */
function odLaneFloor(ctx, i, lane) {
  if (!odTwoWay(ctx, i)) return null;
  const s = ctx.streetOf[i];
  const ln = owLanes(s, ctx.graph.arcs[i].dir, ctx.hand);
  const side = ctx.hand < 0 ? 1 : -1;
  const div = s.hw - ln.width * ln.mine;
  const own = odLaneC(ctx, i, lane) * side;
  return Math.min(own, div + OD_LIMITS.bodyHalf + OD_LIMITS.centreClear);
}

/**
 * Arc i's centre line in its travel order, offset to its outer lane: flat
 * [x, z, ...]. `cIn` / `cOut` (or null) are the offsets the line takes at its
 * start / end, eased in from the lane's own over the OD_LIMITS.kerbTaper
 * metres next to that junction (where both apply, the smaller wins).
 */
function odArcLine(ctx, i, cIn, cOut, lane) {
  const a = ctx.graph.arcs[i];
  const s = ctx.streetOf[i];
  const p = s.pts;
  const pts = [];
  const n = p.length / 2;
  for (let k = 0; k < n; k++) {
    const q = a.dir > 0 ? k : n - 1 - k;
    const x = p[2 * q];
    const z = p[2 * q + 1];
    const m = pts.length;
    if (m && Math.hypot(x - pts[m - 2], z - pts[m - 1]) < 0.05) continue;
    pts.push(x, z);
  }
  const c = odLaneC(ctx, i, lane);
  const m = pts.length / 2;
  const cs = new Float64Array(m).fill(c);
  if (cIn != null || cOut != null) {
    const T = OD_LIMITS.kerbTaper;
    const along = new Float64Array(m);
    for (let k = 1; k < m; k++) along[k] = along[k - 1] + Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
    const len = along[m - 1];
    for (let k = 0; k < m; k++) {
      let v = c;
      if (cIn != null) {
        const w = cIn + (c - cIn) * Math.min(1, along[k] / T);
        if (Math.abs(w) < Math.abs(v)) v = w;
      }
      if (cOut != null) {
        const w = cOut + (c - cOut) * Math.min(1, (len - along[k]) / T);
        if (Math.abs(w) < Math.abs(v)) v = w;
      }
      cs[k] = v;
    }
    // Never toward the oncoming lanes past the divider's clearance.
    const lo = odLaneFloor(ctx, i, lane);
    if (lo != null) {
      const side = ctx.hand < 0 ? 1 : -1;
      for (let k = 0; k < m; k++) if (cs[k] * side < lo) cs[k] = lo * side;
    }
  }
  return odOffset(pts, cs);
}

/** Polyline (flat) offset by cs[k] at point k to the right of travel, mitred (at most 3·|c| at a corner). */
function odOffset(pts, cs) {
  const n = pts.length / 2;
  if (n < 2) return pts.slice();
  const out = [];
  for (let k = 0; k < n; k++) {
    const c = cs[k];
    const a = Math.max(0, k - 1);
    const b = Math.min(n - 1, k + 1);
    let n1x = 0;
    let n1z = 0;
    let n2x = 0;
    let n2z = 0;
    if (k > 0) {
      const dx = pts[2 * k] - pts[2 * a];
      const dz = pts[2 * k + 1] - pts[2 * a + 1];
      const l = Math.hypot(dx, dz) || 1;
      n1x = -dz / l;
      n1z = dx / l;
    }
    if (k < n - 1) {
      const dx = pts[2 * b] - pts[2 * k];
      const dz = pts[2 * b + 1] - pts[2 * k + 1];
      const l = Math.hypot(dx, dz) || 1;
      n2x = -dz / l;
      n2z = dx / l;
    }
    if (k === 0) {
      n1x = n2x;
      n1z = n2z;
    }
    if (k === n - 1) {
      n2x = n1x;
      n2z = n1z;
    }
    let mx = n1x + n2x;
    let mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 0.1) {
      mx = n1x;
      mz = n1z;
    } else {
      mx /= ml;
      mz /= ml;
    }
    const cosHalf = mx * n1x + mz * n1z;
    const f = Math.min(3, 1 / Math.max(1 / 3, cosHalf));
    out.push(pts[2 * k] + mx * c * f, pts[2 * k + 1] + mz * c * f);
  }
  return out;
}

/** Where lines (a0 + t·da) and (b0 + u·db) cross, or null when nearly parallel. */
function odCross(ax, az, dax, daz, bx, bz, dbx, dbz) {
  const den = dax * dbz - daz * dbx;
  const la = Math.hypot(dax, daz);
  const lb = Math.hypot(dbx, dbz);
  if (!(la > 0 && lb > 0) || Math.abs(den) < Math.sin((3 * Math.PI) / 180) * la * lb) return null;
  const t = ((bx - ax) * dbz - (bz - az) * dbx) / den;
  return [ax + t * dax, az + t * daz];
}

/**
 * The line over drv.chain: arc lines joined at their shared vertices
 * (where their last and first segments cross, within reach of the vertex,
 * else half way), filleted, resampled; with the speed at every sample.
 * `stop` ends the line in a stop, OD_LIMITS.stopBack before its end.
 */
function odBuildLine(drv, stop) {
  const ctx = drv.ctx;
  const L = OD_LIMITS;
  // Joined raw polyline; ent[k] is the chain entry of the segment from point k.
  const X = [];
  const Z = [];
  const E = [];
  // The offset at each joint: the smaller of the two lanes' (a street that
  // narrows or splits into carriageways), less on a turn toward the kerb
  // (right in right-hand traffic, left in left-hand; graph.turn is + right).
  const joint = (a, b) => {
    const ca = odLaneC(ctx, a, drv.lane);
    const cb = odLaneC(ctx, b, drv.lane);
    let c = Math.abs(ca) < Math.abs(cb) ? ca : cb;
    if (ctx.graph.turn(ctx.graph.arcs[a], ctx.graph.arcs[b]) * -ctx.hand > L.straight) c *= L.kerbTurn;
    return c;
  };
  drv.chain.forEach((i, k) => {
    const cin = k > 0 ? joint(drv.chain[k - 1], i) : null;
    const cout = k + 1 < drv.chain.length ? joint(i, drv.chain[k + 1]) : null;
    const p = odArcLine(ctx, i, cin, cout, drv.lane);
    let start = 0;
    if (X.length && p.length >= 4) {
      const m = X.length;
      const v = ctx.graph.vertices.get(ctx.graph.arcs[i].from);
      const q = m >= 2 ? odCross(X[m - 2], Z[m - 2], X[m - 1] - X[m - 2], Z[m - 1] - Z[m - 2], p[0], p[1], p[2] - p[0], p[3] - p[1]) : null;
      // The crossing joins them only if it lies ahead of the incoming
      // segment's start and before the outgoing one's end; else the line
      // would fold back on itself there.
      const fwd = (q0, q1, ax, az, bx, bz) => (q0 - ax) * (bx - ax) + (q1 - az) * (bz - az) > 0;
      if (q && Math.hypot(q[0] - v.x, q[1] - v.z) < 25 && fwd(q[0], q[1], X[m - 2], Z[m - 2], X[m - 1], Z[m - 1]) && fwd(q[0], q[1], p[2], p[3], p[0], p[1])) {
        X[m - 1] = q[0];
        Z[m - 1] = q[1];
      } else {
        X[m - 1] = (X[m - 1] + p[0]) / 2;
        Z[m - 1] = (Z[m - 1] + p[1]) / 2;
      }
      // The joint starts this arc's first segment.
      E[m - 1] = k;
      start = 2;
    }
    for (let j = start; j < p.length; j += 2) {
      const m = X.length;
      if (m && Math.hypot(p[j] - X[m - 1], p[j + 1] - Z[m - 1]) < 0.05) continue;
      X.push(p[j]);
      Z.push(p[j + 1]);
      E.push(k);
    }
  });
  // Fillets: each corner takes at most filletShare of either segment.
  const FX = [];
  const FZ = [];
  const FE = [];
  const n = X.length;
  for (let k = 0; k < n; k++) {
    if (k === 0 || k === n - 1) {
      FX.push(X[k]);
      FZ.push(Z[k]);
      FE.push(E[k]);
      continue;
    }
    const ux = X[k] - X[k - 1];
    const uz = Z[k] - Z[k - 1];
    const vx = X[k + 1] - X[k];
    const vz = Z[k + 1] - Z[k];
    const l1 = Math.hypot(ux, uz);
    const l2 = Math.hypot(vx, vz);
    const u1x = ux / l1;
    const u1z = uz / l1;
    const u2x = vx / l2;
    const u2z = vz / l2;
    const cr = u1x * u2z - u1z * u2x;
    const dt = u1x * u2x + u1z * u2z;
    const th = Math.atan2(cr, dt);
    const ath = Math.abs(th);
    if (ath < L.minCorner || ath > Math.PI - 0.05) {
      // Point k starts segment k: its entry (an arc that runs on straight from a joint starts there).
      FX.push(X[k]);
      FZ.push(Z[k]);
      FE.push(E[k]);
      continue;
    }
    const tanH = Math.tan(ath / 2);
    const T = Math.min(L.turnR * tanH, L.filletShare * l1, L.filletShare * l2);
    const r = T / tanH;
    const ax = X[k] - u1x * T;
    const az = Z[k] - u1z * T;
    // The centre lies a radius off the incoming line, on the side the line
    // turns to: (-u1z, u1x) is u1 turned a quarter in the sense of th > 0.
    const side = th > 0 ? 1 : -1;
    const cx = ax - u1z * r * side;
    const cz = az + u1x * r * side;
    // Rotating (a - c) by th sweeps the arc (x toward z is positive).
    const rx = ax - cx;
    const rz = az - cz;
    const steps = Math.max(2, Math.ceil((r * ath) / L.step));
    for (let q = 0; q <= steps; q++) {
      const f = (th * q) / steps;
      const cs = Math.cos(f);
      const sn = Math.sin(f);
      FX.push(cx + rx * cs - rz * sn);
      FZ.push(cz + rx * sn + rz * cs);
      FE.push(q < steps ? E[k - 1] : E[k]);
    }
  }
  // Resample every step metres.
  const RX = [FX[0]];
  const RZ = [FZ[0]];
  const RE = [FE[0]];
  let dist = 0;
  let next = L.step;
  for (let k = 1; k < FX.length; k++) {
    const dx = FX[k] - FX[k - 1];
    const dz = FZ[k] - FZ[k - 1];
    const d = Math.hypot(dx, dz);
    if (!(d > 0)) continue;
    while (next <= dist + d) {
      const f = (next - dist) / d;
      RX.push(FX[k - 1] + dx * f);
      RZ.push(FZ[k - 1] + dz * f);
      RE.push(FE[k - 1]);
      next += L.step;
    }
    dist += d;
  }
  const m = RX.length;
  // How far each sample may move toward a two-way street's divider.
  const cap = new Float64Array(m).fill(Infinity);
  const side = ctx.hand < 0 ? 1 : -1;
  for (let k = 0; k < m; k++) {
    const i = drv.chain[RE[k]];
    const lo = odLaneFloor(ctx, i, drv.lane);
    if (lo != null) cap[k] = Math.max(0, odLaneC(ctx, i, drv.lane) * side - lo);
  }
  odWallShift(ctx.index, RX, RZ, cap, ctx.hand);
  // Curvature over ±curveSpan samples, peaked over ±curvePeak.
  const K = new Float64Array(m);
  const sp = L.curveSpan;
  for (let k = 0; k < m; k++) {
    const a = Math.max(0, k - sp);
    const b = Math.min(m - 1, k + sp);
    if (b - a < 2) continue;
    const abx = RX[k] - RX[a];
    const abz = RZ[k] - RZ[a];
    const bcx = RX[b] - RX[k];
    const bcz = RZ[b] - RZ[k];
    const acx = RX[b] - RX[a];
    const acz = RZ[b] - RZ[a];
    const den = Math.hypot(abx, abz) * Math.hypot(bcx, bcz) * Math.hypot(acx, acz);
    K[k] = den > 0 ? (2 * Math.abs(abx * bcz - abz * bcx)) / den : 0;
  }
  // The curvature pure pursuit drives here: 2·sin(α)/l, α the angle between
  // the line's heading and the chord to the sample lookMin ahead (on a circle
  // of radius r it is 1/r; at a corner tighter than the car follows, more).
  const nl = Math.max(1, Math.round(L.lookMin / L.step));
  for (let k = 0; k + 1 < m; k++) {
    const j = Math.min(m - 1, k + nl);
    const hx = RX[k + 1] - RX[k];
    const hz = RZ[k + 1] - RZ[k];
    const cx = RX[j] - RX[k];
    const cz = RZ[j] - RZ[k];
    const lc = Math.hypot(cx, cz);
    const lh = Math.hypot(hx, hz);
    if (!(lc > 0.5 && lh > 0)) continue;
    const sa = Math.abs(hx * cz - hz * cx) / (lh * lc);
    K[k] = Math.max(K[k], (2 * sa) / lc);
  }
  const V = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    let kp = 0;
    for (let q = Math.max(0, k - L.curvePeak); q <= Math.min(m - 1, k + L.curvePeak); q++) kp = Math.max(kp, K[q]);
    const vl = odVmax(ctx, drv.chain[RE[k]]);
    V[k] = kp > 0 ? Math.min(vl, Math.sqrt(L.latAcc / kp)) : vl;
  }
  let stopAt = -1;
  if (stop) {
    stopAt = Math.max(0, m - 1 - Math.round(L.stopBack / L.step));
    // A route to a place (odFollow) stops at the place, `endAt` metres into its last arc.
    const r = drv.route;
    if (r && r.endAt != null) {
      const lastEntry = drv.chain.length - 1;
      let f = -1;
      for (let k = 0; k < m; k++) {
        if (RE[k] === lastEntry) {
          f = k;
          break;
        }
      }
      if (f >= 0) stopAt = Math.max(0, Math.min(m - 1, f + Math.round(r.endAt / L.step)));
    }
    for (let k = stopAt; k < m; k++) V[k] = 0;
  }
  for (let k = m - 2; k >= 0; k--) V[k] = Math.min(V[k], Math.sqrt(V[k + 1] * V[k + 1] + 2 * L.decel * L.step));
  drv.line = { x: RX, z: RZ, e: RE, v: V, k: K, n: m, stopAt };
  drv.at = 0;
}

/**
 * Moves the resampled line (RX, RZ, in place) aside where a wall of the
 * pack `index` comes within OD_LIMITS.wallClear of the body: a building
 * corner on the carriageway's edge, a parapet, a quay or the town edge.
 * Each sample probes
 * owWall at the body's sides; the push it needs is spread over the samples
 * whose body reaches it (bodyBack behind, bodyFront ahead) and eased in and
 * out at wallRamp, at most wallShiftMax either way, and at most cap[k]
 * toward the oncoming lanes, which lie to the driver's left in right-hand
 * traffic (hand -1) and to the right in left-hand traffic.
 */
function odWallShift(index, RX, RZ, cap, hand) {
  const L = OD_LIMITS;
  const m = RX.length;
  if (m < 2 || !index) return;
  const side = L.bodyHalf + L.wallClear;
  const rx = new Float64Array(m);
  const rz = new Float64Array(m);
  const push = new Float64Array(m);
  let any = false;
  for (let k = 0; k < m; k++) {
    const a = Math.max(0, k - 1);
    const b = Math.min(m - 1, k + 1);
    const tx = RX[b] - RX[a];
    const tz = RZ[b] - RZ[a];
    const l = Math.hypot(tx, tz) || 1;
    rx[k] = -tz / l;
    rz[k] = tx / l;
    let left = 0;
    let right = 0;
    for (const sg of [1, -1]) {
      const w = owWall(index, RX[k] + rx[k] * side * sg, RZ[k] + rz[k] * side * sg);
      if (!w || !(w.d < L.wallClear)) continue;
      // How far the wall's face reaches past the clearance, toward the line.
      const need = Math.min(L.wallShiftMax, L.wallClear - w.d);
      if (sg > 0) right = Math.max(right, need);
      else left = Math.max(left, need);
    }
    // A wall on the right pushes left (−), one on the left right (+); both: the middle.
    push[k] = (left - right) / (left > 0 && right > 0 ? 2 : 1);
    if (push[k] !== 0) any = true;
  }
  if (!any) return;
  // Spread each push over the samples whose body covers it, then ease it.
  const back = Math.round(L.bodyBack / L.step);
  const front = Math.round(L.bodyFront / L.step);
  const pos = new Float64Array(m);
  const neg = new Float64Array(m);
  for (let j = 0; j < m; j++) {
    if (push[j] === 0) continue;
    const v = Math.abs(push[j]);
    const arr = push[j] > 0 ? pos : neg;
    const reach = Math.ceil(v / (L.wallRamp * L.step));
    for (let k = Math.max(0, j - front - reach); k <= Math.min(m - 1, j + back + reach); k++) {
      const off = k < j - front ? j - front - k : k > j + back ? k - j - back : 0;
      const e = v - off * L.wallRamp * L.step;
      if (e > arr[k]) arr[k] = e;
    }
  }
  for (let k = 0; k < m; k++) {
    let sh = Math.max(-L.wallShiftMax, Math.min(L.wallShiftMax, pos[k] - neg[k]));
    // + moves right: toward the centre line in left-hand traffic.
    if (cap && sh * (hand < 0 ? -1 : 1) > cap[k]) sh = cap[k] * (hand < 0 ? -1 : 1);
    if (sh === 0) continue;
    RX[k] += rx[k] * sh;
    RZ[k] += rz[k] * sh;
  }
}

/** Nearest sample of the line to (x, z), searched round `from` (or all of it): [index, distance]. */
function odNearestSample(line, x, z, from) {
  let lo = 0;
  let hi = line.n - 1;
  if (from >= 0) {
    lo = Math.max(0, from - 10);
    hi = Math.min(line.n - 1, from + OD_LIMITS.window);
  }
  let best = lo;
  let bd = Infinity;
  for (let k = lo; k <= hi; k++) {
    const d = (line.x[k] - x) * (line.x[k] - x) + (line.z[k] - z) * (line.z[k] - z);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return [best, Math.sqrt(bd)];
}

/** Plan arcs until the line reaches OD_LIMITS.ahead past sample `at`, dropping those far behind. Rebuilds the line. */
function odExtend(drv, x, z) {
  const ctx = drv.ctx;
  const L = OD_LIMITS;
  let changed = false;
  const line = drv.line;
  // Drop the chain entries wholly behind the car.
  let cur = 0;
  if (line) {
    cur = line.e[drv.at];
    const keep = line.e[Math.max(0, drv.at - Math.round(L.behind / L.step))];
    if (keep > 0) {
      drv.chain.splice(0, keep);
      cur -= keep;
      changed = true;
    }
  }
  let ahead = 0;
  if (line && !changed) ahead = (line.n - 1 - drv.at) * L.step;
  else for (let k = cur; k < drv.chain.length; k++) ahead += ctx.graph.arcs[drv.chain[k]].len;
  let ended = drv.route ? drv.route.next >= drv.route.arcs.length : false;
  while (ahead < (drv.ahead > 0 ? drv.ahead : L.ahead) && !ended) {
    const last = drv.chain[drv.chain.length - 1];
    const nx = odNextArc(drv, last);
    if (nx < 0) {
      ended = true;
      break;
    }
    drv.chain.push(nx);
    ahead += ctx.graph.arcs[nx].len;
    changed = true;
  }
  if (drv.route && drv.route.next >= drv.route.arcs.length) ended = true;
  if (changed || !drv.line || drv.line.ended !== ended) {
    odBuildLine(drv, ended);
    drv.line.ended = ended;
    const nn = odNearestSample(drv.line, x, z, -1);
    drv.at = nn[0];
  }
}

/** Place the driver afresh at (x, z), heading h. False when no street is near. */
function odPlace(drv, x, z, h) {
  const a = odLocateArc(drv.ctx, x, z, h);
  drv.chain = [];
  drv.line = null;
  drv.at = 0;
  if (!a) return false;
  drv.chain.push(a.index);
  if (drv.route) {
    // A route restarts from the arc the car is put on: replan it from there.
    drv.route = null;
  }
  odExtend(drv, x, z);
  return true;
}

/** The chain arc under the car (index into graph.arcs), or -1. */
function odCurrentArc(drv) {
  if (!drv.line || !drv.line.n) return -1;
  return drv.chain[drv.line.e[drv.at]];
}

/**
 * Follow a planned route from the arc the car is on through `waypoints`
 * (planRouteFrom's), or drop the route (`waypoints` null): the drive goes on
 * by its own choices. Returns planRouteFrom's result (or { ok: true } when dropped).
 */
function odRoute(drv, waypoints, origin, options) {
  const cur = odCurrentArc(drv);
  if (waypoints == null) {
    drv.route = null;
  } else {
    if (cur < 0) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
    const res = planRouteFrom(drv.ctx.graph, drv.ctx.graph.arcs[cur], waypoints, origin, options);
    if (!res.ok) return res;
    drv.route = { arcs: res.arcs.map((a) => a.index), next: 0, length: res.length, turns: res.turns.length, waypoints: res.waypoints };
  }
  if (cur >= 0 && drv.line) {
    // Keep the arcs up to the car's, plan the rest afresh.
    const ent = drv.line.e[drv.at];
    drv.chain.length = ent + 1;
    const x = drv.line.x[drv.at];
    const z = drv.line.z[drv.at];
    drv.line = null;
    odExtend(drv, x, z);
  }
  return waypoints == null ? { ok: true } : { ok: true, length: drv.route.length, arcs: drv.route.arcs.length, turns: drv.route.turns, waypoints: drv.route.waypoints };
}

/**
 * Follow `arcs` (indices into graph.arcs, the first the arc the car is on, as
 * places.js opPath gives them) and stop `endAt` metres into the last one: a
 * route to a place in the middle of a street. `length` (m) is reported as the
 * route's. Returns { ok: true } or { ok: false, code, message }.
 */
function odFollow(drv, arcs, endAt, length) {
  const cur = odCurrentArc(drv);
  if (cur < 0) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
  if (!Array.isArray(arcs) || !arcs.length || arcs[0] !== cur) return { ok: false, code: 'bad_request', message: 'a route to follow starts on the arc the car is on' };
  for (let k = 1; k < arcs.length; k++) {
    if ((drv.ctx.succ[arcs[k - 1]] || []).indexOf(arcs[k]) < 0) return { ok: false, code: 'bad_request', message: 'arc ' + arcs[k] + ' does not follow arc ' + arcs[k - 1] };
  }
  drv.route = { arcs: arcs.slice(1), next: 0, length: Math.max(0, +length || 0), turns: 0, waypoints: [], endAt: Math.max(0, +endAt || 0) };
  const ent = drv.line.e[drv.at];
  drv.chain.length = ent + 1;
  const x = drv.line.x[drv.at];
  const z = drv.line.z[drv.at];
  drv.line = null;
  odExtend(drv, x, z);
  return { ok: true };
}

/**
 * One autopilot step for a car at (x, z), heading h, speed v (m/s): where to
 * steer and how fast to go. Returns { x, z, look, speed, d, s, left, done,
 * arc } (the target point, its distance along the line, the target speed,
 * the car's distance from the line, the line's metres behind it, the metres
 * left on a planned route, whether that route is done, the car's arc), or
 * null when the car is on no street.
 */
function odStep(drv, x, z, h, v) {
  const L = OD_LIMITS;
  if (!drv.line || !drv.line.n) {
    if (!odPlace(drv, x, z, h)) return null;
  }
  let nn = odNearestSample(drv.line, x, z, drv.at);
  if (nn[1] > L.lost / 2) nn = odNearestSample(drv.line, x, z, -1);
  if (nn[1] > L.lost) {
    if (!odPlace(drv, x, z, h)) return null;
    nn = odNearestSample(drv.line, x, z, -1);
  }
  drv.at = nn[0];
  odExtend(drv, x, z);
  const line = drv.line;
  const at = drv.at;
  const sp = Math.max(0, v);
  const look = Math.min(L.lookMax, Math.max(L.lookMin, L.lookBase + L.lookGain * sp));
  const ti = Math.min(line.n - 1, at + Math.round(look / L.step));
  const vi = Math.min(line.n - 1, at + Math.max(1, Math.round((sp * L.speedLead) / L.step)));
  // The speed here and just ahead: never more than the line allows at either.
  const speed = Math.min(line.v[at], line.v[vi]);
  let left = null;
  let done = false;
  if (line.stopAt >= 0) {
    left = Math.max(0, (line.stopAt - at) * L.step);
    done = left < 2 && sp < 0.5;
  }
  const d = Math.hypot(line.x[at] - x, line.z[at] - z);
  return {
    x: line.x[ti],
    z: line.z[ti],
    look,
    speed,
    d,
    at,
    left,
    done,
    arc: drv.chain[line.e[at]],
    curvature: line.k[at],
  };
}


/* --- places.js --- */
// Places on an open world's network (worlds-plan.md WP25): where content
// stands, and how far it is from the car by road.
//
// An open world (open/tiles.js) has no single road whose node index could
// name a place, so a place is a point on a street edge: `<edge id>@<metres>`,
// the metres measured along the edge's geometry from its first point (its
// `from` vertex). Content packs carry it as `location.road_node_id`, so a
// pack keeps its schema; `opParse` reads it, `opPlace` puts it on the map.
//
// Distances are network distances on the route graph (route/graph.js, as the
// autopilot's drive context `odCreate` builds it): the legal way a car drives
// from one place to another, one-ways, turn limits and restrictions obeyed,
// no U-turns. `opSearch` runs one Dijkstra from a position on an arc and
// answers the distance (`opDistance`) and the arcs (`opPath`) to every place
// at once.
//
// Frames are world metres (x east, z south; map_local x, y). Top-level names
// carry the OP_ / op prefix: world.js shares one scope.




/** Bump when a place, a distance or a path changes for the same pack. */
const OPEN_PLACES_VERSION = 1;

/** How a place id is written: `<edge id>@<metres>`, metres with at most one decimal. */
const OP_ID_SCHEME = '<edge id>@<metres along the edge from its first point>';

/** `<edge id>@<metres>` -> { edge, along }, or null. */
function opParse(id) {
  if (typeof id !== 'string') return null;
  const at = id.lastIndexOf('@');
  if (at <= 0 || at === id.length - 1) return null;
  const tail = id.slice(at + 1);
  if (!/^\d+(\.\d)?$/.test(tail)) return null;
  return { edge: id.slice(0, at), along: Number(tail) };
}

/** A place id for (edge, metres): metres rounded to 0.1. */
function opId(edge, along) {
  const m = Math.round(along * 10) / 10;
  return edge + '@' + (Number.isInteger(m) ? String(m) : m.toFixed(1));
}

function opEdgeMap(ctx) {
  if (!ctx.opEdges) {
    const m = new Map();
    ctx.graph.network.edges.forEach((e, i) => m.set(e.id, i));
    ctx.opEdges = m;
  }
  return ctx.opEdges;
}

/** The street record (open/tiles.js) of edge index ei, or null. */
function opStreet(ctx, ei) {
  return ctx.streetOf[2 * ei] || ctx.streetOf[2 * ei + 1] || null;
}

/** Point and unit tangent at `along` metres on a flat polyline [x, z, ...]. */
function opPointAt(pts, along) {
  let rest = Math.max(0, along);
  const n = pts.length;
  for (let k = 0; k + 3 < n; k += 2) {
    const dx = pts[k + 2] - pts[k];
    const dz = pts[k + 3] - pts[k + 1];
    const l = Math.hypot(dx, dz);
    if (!(l > 0)) continue;
    if (rest <= l || k + 4 >= n) {
      const f = Math.min(1, rest / l);
      return { x: pts[k] + dx * f, z: pts[k + 1] + dz * f, tx: dx / l, tz: dz / l };
    }
    rest -= l;
  }
  return { x: pts[0], z: pts[1], tx: 0, tz: 1 };
}

/**
 * Place `id` on the network of `ctx` (odCreate's). Returns { ok: true, id,
 * edge (id), ei (edge index), along, length, x, z, heading (rad, along the
 * edge), arcs: [forward arc or -1, backward arc or -1], core (a core arc
 * drives it), name, cls } or { ok: false, code, message } with code
 * `bad_place` (not `<edge>@<metres>`), `unknown_edge`, `not_routable` or
 * `off_edge` (past its end).
 */
function opPlace(ctx, id) {
  const p = opParse(id);
  if (!p) return { ok: false, code: 'bad_place', message: 'a place is "' + OP_ID_SCHEME + '"' };
  const ei = opEdgeMap(ctx).get(p.edge);
  if (ei == null) return { ok: false, code: 'unknown_edge', message: 'no street edge ' + p.edge + ' in this pack' };
  const f = ctx.graph.arcs[2 * ei] ? 2 * ei : -1;
  const b = ctx.graph.arcs[2 * ei + 1] ? 2 * ei + 1 : -1;
  const s = opStreet(ctx, ei);
  if ((f < 0 && b < 0) || !s) return { ok: false, code: 'not_routable', message: 'street edge ' + p.edge + ' is not open to cars' };
  const len = ctx.graph.arcs[f >= 0 ? f : b].len;
  if (p.along > len + 0.05) return { ok: false, code: 'off_edge', message: 'street edge ' + p.edge + ' is ' + len.toFixed(1) + ' m long' };
  const q = opPointAt(s.pts, p.along);
  return {
    ok: true,
    id,
    edge: p.edge,
    ei,
    along: p.along,
    length: len,
    x: q.x,
    z: q.z,
    heading: Math.atan2(q.tx, q.tz),
    arcs: [f, b],
    core: !!((f >= 0 && ctx.core[f]) || (b >= 0 && ctx.core[b])),
    name: s.name,
    cls: s.cls,
  };
}

/** Metres from the start of arc a to a point `along` metres from its edge's first point. */
function opArcAlong(arc, along) {
  return arc.dir > 0 ? along : arc.len - along;
}

/**
 * Where a car at (x, z), heading h, is on the graph: { arc, along (m along the
 * arc from its start), x, z, d (m from the arc's centre line) } or null when
 * no street of the graph is near. `arc` (optional) names the arc to measure
 * on (the autopilot's).
 */
function opCarAt(ctx, x, z, h, arc) {
  const given = arc != null && arc >= 0 && ctx.graph.arcs[arc];
  const a = given ? ctx.graph.arcs[arc] : odLocateArc(ctx, x, z, h);
  if (!a) return null;
  const s = ctx.streetOf[a.index];
  if (!s) return null;
  const n = given ? null : owNearest(ctx.index, x, z);
  let along = 0;
  let dist = 0;
  if (n && n.s === s) {
    along = n.along;
    dist = n.d;
  } else {
    // The nearest point of the arc's own street.
    let best = Infinity;
    let acc = 0;
    const p = s.pts;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const dx = p[k + 2] - p[k];
      const dz = p[k + 3] - p[k + 1];
      const l2 = dx * dx + dz * dz;
      const l = Math.sqrt(l2);
      let u = l2 > 0 ? ((x - p[k]) * dx + (z - p[k + 1]) * dz) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const d = Math.hypot(p[k] + u * dx - x, p[k + 1] + u * dz - z);
      if (d < best) {
        best = d;
        along = acc + u * l;
      }
      acc += l;
    }
    dist = best;
  }
  return { arc: a.index, along: opArcAlong(a, Math.min(a.len, Math.max(0, along))), x, z, d: dist };
}

/** A binary min-heap of [key, value] pairs. */
function opHeap() {
  const k = [];
  const v = [];
  return {
    size: () => k.length,
    push(key, val) {
      k.push(key);
      v.push(val);
      let i = k.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (k[p] <= k[i]) break;
        [k[p], k[i]] = [k[i], k[p]];
        [v[p], v[i]] = [v[i], v[p]];
        i = p;
      }
    },
    pop() {
      const top = v[0];
      const lk = k.pop();
      const lv = v.pop();
      if (k.length) {
        k[0] = lk;
        v[0] = lv;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < k.length && k[l] < k[m]) m = l;
          if (r < k.length && k[r] < k[m]) m = r;
          if (m === i) break;
          [k[m], k[i]] = [k[i], k[m]];
          [v[m], v[i]] = [v[i], v[m]];
          i = m;
        }
      }
      return top;
    },
  };
}

/**
 * Every place's network distance from a position `along` metres into arc
 * `arc`: one Dijkstra over the legal successors (ctx.succ). Returns { arc,
 * along, dist (metres from the position to the start of every arc, Infinity
 * where none leads), prev (the arc each is reached from, -1 for the first) }.
 */
function opSearch(ctx, arc, along) {
  const N = ctx.graph.arcs.length;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const a0 = ctx.graph.arcs[arc];
  const heap = opHeap();
  // The arcs after the first are reached at its end.
  const rest = Math.max(0, a0.len - along);
  for (const j of ctx.succ[arc] || []) {
    if (rest < dist[j]) {
      dist[j] = rest;
      prev[j] = arc;
      heap.push(rest, j);
    }
  }
  while (heap.size()) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    const d = dist[i] + ctx.graph.arcs[i].len;
    for (const j of ctx.succ[i] || []) {
      if (d < dist[j]) {
        dist[j] = d;
        prev[j] = i;
        heap.push(d, j);
      }
    }
  }
  return { arc, along, dist, prev };
}

/**
 * Network distance (m) from the search's position to place `p` (opPlace's),
 * and the arc it is reached on: { d, arc } or null when no legal way leads
 * there. A place ahead on the search's own arc is reached directly.
 */
function opReach(ctx, search, p) {
  let best = null;
  for (const ai of p.arcs) {
    if (ai < 0) continue;
    const a = ctx.graph.arcs[ai];
    const at = opArcAlong(a, p.along);
    let d = Infinity;
    if (ai === search.arc && at >= search.along) d = at - search.along;
    else if (search.dist[ai] < Infinity) d = search.dist[ai] + at;
    if (d < Infinity && (!best || d < best.d)) best = { d, arc: ai, at };
  }
  return best;
}

/** Network distance (m) from the search's position to place `p`, or null. */
function opDistance(ctx, search, p) {
  const r = opReach(ctx, search, p);
  return r ? r.d : null;
}

/**
 * The arcs from the search's arc to place `p`, both included ([search.arc]
 * alone when the place is ahead on it), with the metres into the last arc
 * where the place is: { arcs, at, length } or null when none leads there.
 */
function opPath(ctx, search, p) {
  const r = opReach(ctx, search, p);
  if (!r) return null;
  const arcs = [];
  if (r.arc === search.arc && r.at >= search.along && r.d === r.at - search.along) {
    arcs.push(search.arc);
  } else {
    let i = r.arc;
    let guard = ctx.graph.arcs.length + 1;
    while (i >= 0 && guard-- > 0) {
      arcs.push(i);
      if (i === search.arc && arcs.length > 1) break;
      i = search.prev[i];
    }
    arcs.reverse();
    if (arcs[0] !== search.arc) arcs.unshift(search.arc);
  }
  return { arcs, at: r.at, length: r.d };
}

/**
 * The centre line over `arcs` (opPath's), from `fromAlong` metres into the
 * first to `toAlong` into the last: flat [x, z, ...] in travel order.
 */
function opLine(ctx, arcs, fromAlong, toAlong) {
  const out = [];
  arcs.forEach((ai, k) => {
    const a = ctx.graph.arcs[ai];
    const s = ctx.streetOf[ai];
    if (!a || !s) return;
    const p = s.pts;
    const n = p.length / 2;
    const lo = k === 0 ? fromAlong : 0;
    const hi = k === arcs.length - 1 ? toAlong : a.len;
    let acc = 0;
    let px = null;
    let pz = null;
    for (let q = 0; q < n; q++) {
      const j = a.dir > 0 ? q : n - 1 - q;
      const x = p[2 * j];
      const z = p[2 * j + 1];
      if (px != null) {
        const l = Math.hypot(x - px, z - pz);
        const a0 = acc;
        acc += l;
        if (acc >= lo && a0 <= hi && l > 0) {
          const f0 = Math.max(0, (lo - a0) / l);
          const f1 = Math.min(1, (hi - a0) / l);
          const sx = px + (x - px) * f0;
          const sz = pz + (z - pz) * f0;
          const m = out.length;
          if (!m || Math.hypot(sx - out[m - 2], sz - out[m - 1]) > 0.05) out.push(sx, sz);
          out.push(px + (x - px) * f1, pz + (z - pz) * f1);
        }
      }
      px = x;
      pz = z;
    }
  });
  return out;
}

/** Distance (m) from (x, z) to the flat polyline `pts`, Infinity when it has no segment. */
function opLineDist(pts, x, z) {
  let best = Infinity;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const dx = pts[k + 2] - pts[k];
    const dz = pts[k + 3] - pts[k + 1];
    const l2 = dx * dx + dz * dz;
    let u = l2 > 0 ? ((x - pts[k]) * dx + (z - pts[k + 1]) * dz) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const d = Math.hypot(pts[k] + u * dx - x, pts[k + 1] + u * dz - z);
    if (d < best) best = d;
  }
  return best;
}


/* --- traffic.js --- */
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





/** Bump when the traffic (spawns, choices, following or yielding) changes for the same pack, seed and drive. */
const OPEN_TRAFFIC_VERSION = 1;
const OT_LIMITS = Object.freeze({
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
function otCreate(ctx, seed) {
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
function otAdd(sim, o) {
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
function otRemove(sim, id) {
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
function otStep(sim, dt, ego) {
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
function otSpawnPoint(sim, ego, hidden, oncoming) {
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
function otEventPose(sim, line, chain, k0, distance, lane) {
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
function otState(sim) {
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


/* --- carve.js --- */
// Water carved into a map world's terrain (WP23, route-mode half; worlds-plan
// Appendix AA.6).
//
// A map world draws its ground with the engine's own terrain (the `flat`
// profile, 50 m everywhere). To show the pack's water there, the terrain is
// lowered inside every water zone: the engine's heightmap answers its usual
// height less wcDepth(carve, x, z). The water surface lies WC_LIMITS.level
// below the ground, as in the open world (OW_LIMITS.waterDepth), and the map
// scenery draws it there. The bank is a slope: the ground starts down
// WC_LIMITS.bank metres outside the shore, meets the water line at the shore
// and reaches the floor (WC_LIMITS.floor below the ground) WC_LIMITS.bank
// metres inside it. The floor stays far above y = 0, so the engine's own
// water, sea walls and bridges stay off.
//
// The carve is one sparse raster (WC_LIMITS.cell cells in blocks of
// WC_BLOCK x WC_BLOCK, stored only near water): each cell holds its signed
// distance to the nearest shore (+ in the water), measured exactly within the
// bank's reach and clamped to it. A cell is in the water by its centre
// (even-odd over the zone's outer ring and holes, by scanlines). A depth
// between cell centres follows the bilinear signed distance. A pure function
// of the zones: no I/O, no imports (world.js bundles this file in one scope;
// names carry WC_ / wc).

/** Version of the carve's output for the same zones. */
const WC_VERSION = 1;

/** Carve dimensions (m). */
const WC_LIMITS = Object.freeze({
  /** Raster cell. */
  cell: 2,
  /** The bank's reach either side of the shore: the slope's half-width. */
  bank: 2.5,
  /** The floor's depth below the ground. */
  floor: 5,
  /** The water line's depth below the ground (OW_LIMITS.waterDepth). */
  level: 2.5,
});

/** Cells per block side of the sparse raster. */
const WC_BLOCK = 32;

/** Depth (m, >= 0) of the carve at signed distance s from the shore (+ in the water). */
function wcProfile(s) {
  const d = WC_LIMITS.level + (s * (WC_LIMITS.floor - WC_LIMITS.level)) / WC_LIMITS.bank;
  return d <= 0 ? 0 : d >= WC_LIMITS.floor ? WC_LIMITS.floor : d;
}

/** Key of block (bi, bj). */
function wcKey(bi, bj) {
  return bi * 1048576 + bj;
}

/** Index of cell (i, j) in its block. */
function wcIn(i, j) {
  return (j - Math.floor(j / WC_BLOCK) * WC_BLOCK) * WC_BLOCK + (i - Math.floor(i / WC_BLOCK) * WC_BLOCK);
}

/** A sparse raster of signed shore distances: -reach wherever no block is stored. */
function wcRaster(reach) {
  const blocks = new Map();
  return {
    blocks,
    /** The block holding cell (i, j), created at -reach. */
    block(i, j) {
      const k = wcKey(Math.floor(i / WC_BLOCK), Math.floor(j / WC_BLOCK));
      let b = blocks.get(k);
      if (!b) {
        b = new Float32Array(WC_BLOCK * WC_BLOCK).fill(-reach);
        blocks.set(k, b);
      }
      return b;
    },
  };
}

/** Set every cell whose centre lies in the rings (even-odd, by scanlines) to +reach. */
function wcFill(ras, rings, box, c, reach, clip) {
  const xs = [];
  const j0 = Math.floor(Math.max(box.z0, clip.z0) / c);
  const j1 = Math.floor(Math.min(box.z1, clip.z1) / c);
  const ci0 = Math.floor(clip.x0 / c);
  const ci1 = Math.floor(clip.x1 / c);
  for (let j = j0; j <= j1; j++) {
    const z = (j + 0.5) * c;
    xs.length = 0;
    for (const r of rings) {
      const n = r.length / 2;
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const az = r[2 * k + 1];
        const bz = r[2 * i + 1];
        if (az > z === bz > z) continue;
        const ax = r[2 * k];
        xs.push(ax + ((z - az) * (r[2 * i] - ax)) / (bz - az));
      }
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(ci0, Math.ceil(xs[q] / c - 0.5));
      const i1 = Math.min(ci1, Math.floor(xs[q + 1] / c - 0.5));
      for (let i = i0; i <= i1; i++) ras.block(i, j)[wcIn(i, j)] = reach;
    }
  }
}

/**
 * Bring every cell within reach of a ring's segment to its signed distance
 * (+ inside). Each segment is walked in steps of a cell, visiting the cells
 * within reach of each step; cells outside the clip box are left alone.
 */
function wcShore(ras, rings, c, reach, clip) {
  const span = Math.ceil(reach / c) + 1;
  const ci0 = Math.floor(clip.x0 / c);
  const ci1 = Math.floor(clip.x1 / c);
  const cj0 = Math.floor(clip.z0 / c);
  const cj1 = Math.floor(clip.z1 / c);
  for (const ring of rings) {
    const n = ring.length / 2;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const ax = ring[2 * k];
      const az = ring[2 * k + 1];
      const dx = ring[2 * i] - ax;
      const dz = ring[2 * i + 1] - az;
      if (Math.max(ax, ax + dx) + reach < clip.x0 || Math.min(ax, ax + dx) - reach > clip.x1) continue;
      if (Math.max(az, az + dz) + reach < clip.z0 || Math.min(az, az + dz) - reach > clip.z1) continue;
      const ll = dx * dx + dz * dz;
      const steps = Math.max(1, Math.ceil(Math.sqrt(ll) / c));
      let lastI = null;
      let lastJ = null;
      for (let st = 0; st <= steps; st++) {
        const ci = Math.floor((ax + (dx * st) / steps) / c);
        const cj = Math.floor((az + (dz * st) / steps) / c);
        if (ci === lastI && cj === lastJ) continue;
        lastI = ci;
        lastJ = cj;
        for (let j = Math.max(cj0, cj - span); j <= Math.min(cj1, cj + span); j++) {
          const pz = (j + 0.5) * c;
          for (let ii = Math.max(ci0, ci - span); ii <= Math.min(ci1, ci + span); ii++) {
            const px = (ii + 0.5) * c;
            let t = ll > 0 ? ((px - ax) * dx + (pz - az) * dz) / ll : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = ax + t * dx - px;
            const ez = az + t * dz - pz;
            const d = Math.sqrt(ex * ex + ez * ez);
            if (d >= reach) continue;
            const blk = ras.block(ii, j);
            const q = wcIn(ii, j);
            const sv = blk[q];
            // The sign (in or out) stays; only the distance shrinks.
            if (sv > 0) {
              if (d < sv) blk[q] = d;
            } else if (-d > sv) blk[q] = -d;
          }
        }
      }
    }
  }
}

/**
 * The carve of a pack's water zones. `zones`: areas.json zones as the pack
 * stores them (rings in decimetres), or in metres with opts.metres. Returns
 * { version, cell, level, reach, blocks, box, zones: [{ id, box }], stats:
 * { zones, blocks, wetCells, km2 } }; zones of another kind are skipped.
 * Overlapping zones merge (the larger signed distance wins). Boxes are padded
 * by the bank. opts.clip { x0, z0, x1, z1 } (m) limits the carve to a box (a
 * river may run on for many kilometres past the pack's streets): outside it
 * nothing is carved, and the boxes are clipped to it.
 */
function wcBuild(zones, opts) {
  const o = opts || {};
  const scale = o.metres ? 1 : 0.1;
  const c = WC_LIMITS.cell;
  const reach = WC_LIMITS.bank + c;
  const pad = WC_LIMITS.bank;
  const clip = o.clip || { x0: -Infinity, z0: -Infinity, x1: Infinity, z1: Infinity };
  const all = new Map();
  const list = [];
  let box = null;
  for (const z of zones || []) {
    if (!z || z.kind !== 'water' || !Array.isArray(z.outer) || z.outer.length < 6) continue;
    const rings = [z.outer]
      .concat(z.holes || [])
      .filter((r) => Array.isArray(r) && r.length >= 6)
      .map((r) => r.map((v) => v * scale));
    const zb = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (let i = 0; i + 1 < rings[0].length; i += 2) {
      zb.x0 = Math.min(zb.x0, rings[0][i]);
      zb.x1 = Math.max(zb.x1, rings[0][i]);
      zb.z0 = Math.min(zb.z0, rings[0][i + 1]);
      zb.z1 = Math.max(zb.z1, rings[0][i + 1]);
    }
    if (zb.x1 + pad < clip.x0 || zb.x0 - pad > clip.x1 || zb.z1 + pad < clip.z0 || zb.z0 - pad > clip.z1) continue;
    const ras = wcRaster(reach);
    wcFill(ras, rings, zb, c, reach, clip);
    wcShore(ras, rings, c, reach, clip);
    for (const [k, b] of ras.blocks) {
      const a = all.get(k);
      if (!a) all.set(k, b);
      else for (let q = 0; q < b.length; q++) if (b[q] > a[q]) a[q] = b[q];
    }
    const pb = { x0: Math.max(clip.x0, zb.x0 - pad), z0: Math.max(clip.z0, zb.z0 - pad), x1: Math.min(clip.x1, zb.x1 + pad), z1: Math.min(clip.z1, zb.z1 + pad) };
    list.push({ id: z.id, box: pb });
    box = box ? { x0: Math.min(box.x0, pb.x0), z0: Math.min(box.z0, pb.z0), x1: Math.max(box.x1, pb.x1), z1: Math.max(box.z1, pb.z1) } : Object.assign({}, pb);
  }
  let wet = 0;
  for (const b of all.values()) for (let q = 0; q < b.length; q++) if (b[q] > 0) wet += 1;
  return {
    version: WC_VERSION,
    cell: c,
    level: WC_LIMITS.level,
    reach,
    blocks: all,
    box,
    zones: list,
    stats: { zones: list.length, blocks: all.size, wetCells: wet, km2: Math.round((wet * c * c) / 1000) / 1000 },
  };
}

/** Signed shore distance (m, + in the water) of cell (i, j), clamped to the reach. */
function wcCell(carve, i, j) {
  const b = carve.blocks.get(wcKey(Math.floor(i / WC_BLOCK), Math.floor(j / WC_BLOCK)));
  return b ? b[wcIn(i, j)] : -carve.reach;
}

/** Signed distance (m) to the nearest shore at world (x, z), + in the water, within ±reach. */
function wcSigned(carve, x, z) {
  const reach = WC_LIMITS.bank + WC_LIMITS.cell;
  if (!carve || !carve.box) return -reach;
  const b = carve.box;
  if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return -reach;
  // Bilinear between cell centres.
  const c = carve.cell;
  const fx = x / c - 0.5;
  const fz = z / c - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const a = wcCell(carve, i, j) * (1 - tx) + wcCell(carve, i + 1, j) * tx;
  const d = wcCell(carve, i, j + 1) * (1 - tx) + wcCell(carve, i + 1, j + 1) * tx;
  return a * (1 - tz) + d * tz;
}

/** Depth (m, >= 0) the ground at world (x, z) is lowered by; 0 away from every water zone. */
function wcDepth(carve, x, z) {
  return carve && carve.box ? wcProfile(wcSigned(carve, x, z)) : 0;
}

/**
 * True when the rectangle [x0, x1] x [z0, z1] (m) meets a stored block of the
 * raster: only there can the carve lower the ground. A quick test before
 * sampling wcDepth over a large area.
 */
function wcTouches(carve, x0, z0, x1, z1) {
  if (!carve || !carve.box) return false;
  const b = carve.box;
  if (x1 < b.x0 || x0 > b.x1 || z1 < b.z0 || z0 > b.z1) return false;
  const span = WC_BLOCK * carve.cell;
  const i1 = Math.floor(x1 / span);
  const j1 = Math.floor(z1 / span);
  for (let i = Math.floor(x0 / span); i <= i1; i++) {
    for (let j = Math.floor(z0 / span); j <= j1; j++) if (carve.blocks.has(wcKey(i, j))) return true;
  }
  return false;
}

/** The water zones' boxes (m, padded by the bank): where the water surface may show. */
function wcSurfaces(carve) {
  return carve && carve.zones ? carve.zones.map((r) => ({ id: r.id, x0: r.box.x0, z0: r.box.z0, x1: r.box.x1, z1: r.box.z1 })) : [];
}


/* --- registry.js --- */
/**
 * World registry: the kinds of world, which of them this build can load, and
 * how a world config resolves into what the engine needs (a steer table, an
 * optional pose for node 0 and a saved-progress suffix).
 *
 * A world config is plain JSON, so it can live in localStorage and travel over
 * the integration API later (worlds-plan.md §4.4):
 *
 *   { kind: 'rural' }                                   native generator
 *   { kind: 'test', test: 'basic' }                     built-in steer table
 *   { kind: 'test', segments: [[40, 0], [3, -1.13]] }   custom steer table
 *
 * Test worlds may add `pose: { x, z, a }` for node 0. The string form used by
 * `?world=` is 'rural', 'test:basic' or 'test:seg:40x0,3x-1.13'.
 *
 * Steer tables are run-length segments [count, bT]. T[k] creates node k + 1;
 * bT > 0 turns left and turns the heading by bT * 0.463 rad per 10 m node.
 * Beyond the table the steer is 0: the road must never end (the loader keeps
 * 2,000 nodes ahead of the car), so every table ends in an endless straight
 * run-out.
 *
 * A world may also stamp its own lanes (seam S3): `lanes` is a run-length
 * table [count, { forward, backward, width, vmax }] over node indices (see
 * packages/world-plan/src/stamps.js). Such a world controls the lane layout
 * and speed limit of every node, and the LaneRoads intent has no effect on
 * it. Custom tables take `lanes` next to `segments`; in the string form it
 * follows the steer table: 'test:seg:90x0,3x-1.13;lanes:60x1+1,120x2+2w3.2v25'
 * (<count>x<forward>+<backward>, then optional w<width m> and v<vmax m/s>).
 * Built-in tables carry their own lanes or none.
 *
 * A world may also decorate its own roadside (seam S5): `deco` is a run-length
 * table [count, profile] over node indices, profile one of DECO_PROFILES
 * (packages/world-plan/src/deco.js): 'rural' keeps the engine's walls, signs
 * and vegetation; 'urban', 'suburban', 'industrial' and 'motorway' remove the
 * engine's walls and warning signs and clear grass and trees to a distance
 * from the road. In the string form it follows the steer table (and lanes):
 * 'test:seg:300x0;deco:100xrural,200xurban'.
 *
 * Every guided kind also brings its own terrain profile (seam S4): the
 * engine builds the heightmap from it instead of the scene's topography.
 *
 * A synthetic kind lays out an endless road from the scene seed instead of a
 * table (worlds-plan.md §4.10): { kind: 'highway' }, { kind: 'suburban' } or
 * { kind: 'urban' }, string form 'highway', 'suburban' or 'urban'. Its
 * steers come from packages/world-plan/src/synth/highway.js, suburban.js or
 * urban.js through corridor/steer.js; the facade builds them once the engine
 * names the seed. It brings its own lanes and decoration (HIGHWAY_LANES and
 * HIGHWAY_DECO, SUBURBAN_*, URBAN_*) and takes no table, lanes, deco or pose.
 * A suburban world also plans its houses and cul-de-sacs from the seed
 * (packages/world-plan/src/suburb/plan.js, WP18), an urban world its street
 * wall and cross streets (urban/plan.js, WP19).
 *
 * Every guided world drives on one side of the road (its traffic hand,
 * worlds-plan.md WP11): `hand: 'left'` (the default: left-hand traffic, the
 * engine's own) or `hand: 'right'` (right-hand traffic: the ego, the
 * autopilot, traffic, the markings and the highway kit are mirrored). In the
 * string form it follows everything else: 'highway;hand:right',
 * 'suburban;hand:right', 'urban;hand:right',
 * 'test:lanes;hand:right', 'test:seg:300x0;lanes:300x2+1;hand:right'. The
 * rural road is left-hand traffic; a map world will bring its own hand.
 *
 * A map world names a pinned route through an OpenStreetMap pack,
 * '<mapId>@<version>' like the content maps under maps/<mapId>/<version>/:
 * { kind: 'map', map: 'ingolstadt-01@2026.12' }, string form
 * 'map:ingolstadt-01@2026.12' (`?map=ingolstadt-01@2026.12`). Only maps in
 * WORLD_MAPS load; another well-formed name answers unknown_map. A map world
 * takes no table, lanes, deco, pose or hand: its corridor.json brings them,
 * and the loader (loader.js) fetches it and checks it against the pins below
 * before the engine builds any road (worlds-plan.md WP15).
 *
 * One more map is not pinned: 'draft' (`map:draft`, `?map=draft`), the draft
 * route the world viewer (world-viewer.html) stores in this browser
 * (packages/world-plan/src/chain/draft.js). The facade registers it at boot
 * (setWorldDraftPin); without one, `map:draft` answers no_draft. Its id
 * names its corridor ('map:draft-<12 hex>'), so drafts never share progress.
 *
 * An open world (worlds-plan.md WP20, Appendix X) drives every street of a
 * pinned OpenStreetMap pack, not one route: { kind: 'open', pack:
 * 'ingolstadt-01@2026.12' }, string form 'open:ingolstadt-01@2026.12'. Only
 * packs in WORLD_OPEN_PACKS load (another well-formed name answers
 * unknown_pack). It takes no table, lanes, deco, pose or hand. The engine's
 * own road becomes an idle straight dummy far from the town, hidden; the
 * facade streams the pack's streets, buildings and land use in tiles round
 * the car and tells the engine's physics what ground the wheels are on.
 */








/** Every kind the design knows about (worlds-plan.md §4.4). */
const WORLD_KINDS = ['rural', 'highway', 'suburban', 'urban', 'map', 'open', 'test'];

/** Traffic hands: the side of the road traffic keeps to (see header). */
const WORLD_HANDS = ['left', 'right'];

/** Kinds this build can load (every kind since WP19). */
const WORLD_AVAILABLE = { rural: true, highway: true, suburban: true, urban: true, map: true, open: true, test: true };

/**
 * Synthetic kinds: laid out from the scene seed by a generator, endless, with
 * their own lanes and decoration (see header).
 */
const WORLD_SYNTHETIC = {
  highway: {
    version: HIGHWAY_VERSION,
    label: 'Highway: endless, laid out from the scene seed; 3 lanes each way at 130 km/h, median, guardrails, overpasses, gantries',
    lanes: HIGHWAY_LANES,
    deco: HIGHWAY_DECO,
  },
  suburban: {
    version: SUBURBAN_VERSION,
    label: 'Suburban: endless curvy collector laid out from the scene seed; 1 lane each way at 50 km/h, kerbs and sidewalks, detached houses, cul-de-sacs',
    lanes: SUBURBAN_LANES,
    deco: SUBURBAN_DECO,
  },
  urban: {
    version: URBAN_VERSION,
    label: 'Urban: endless walk through a lattice of city blocks laid out from the scene seed; 1 lane each way at 50 km/h, street wall, cross streets, lit windows at night',
    lanes: URBAN_LANES,
    deco: URBAN_DECO,
  },
};

/**
 * Map worlds this build can load, by '<mapId>@<version>' (worlds-plan.md
 * WP12-WP15). Content maps pinned on the native road (synth-town-01) are not
 * map worlds: PromptDrive.content.map.apply loads them.
 *
 * Each entry pins one chain (worlds-plan.md §4.5): `corridorSha256` is the
 * SHA-256 of maps/<mapId>/<version>/corridor.json (its LF text), which pins
 * route.json (`routeSha256`, the SHA-256 of its canonical JSON) and the world
 * pack (`worldSha256`, the pack id: the SHA-256 of its canonical manifest).
 * `hand` is the corridor's traffic hand, needed before the corridor arrives
 * (the engine reads it while it builds its materials). A rebuilt map gets a
 * new version and new pins; test/world/map.test.js checks them against the
 * committed files.
 */
const WORLD_MAPS = {
  'ingolstadt-01@2026.12': {
    label: 'Ingolstadt: 3.05 km from Neuburger Straße round the north of the old town to Goethestraße (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-01@2026.12',
    worldSha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
    routeSha256: 'd7bd35e70ddf9e0651e18269161f73c5fbc92cc4ceeb1bfa5acf5ada9975d6e0',
    corridorSha256: '99072e1afd3fbd192082263432b1af6c2e57a13a1dbf035b263299750101b5d2',
  },
};

/**
 * World packs an open world may drive (WP20), pinned like a map world's pack:
 * `world` names worlds/<id>/<version>/, `worldSha256` is the pack id (the
 * SHA-256 of its canonical manifest), `hand` its traffic hand. `regional`
 * (WP26): the pack is indexed on demand round the car (owIndex's regional
 * mode), as a 10 x 10 km pack must be to load in time.
 * test/world/open.test.js checks the pins against the committed files.
 */
const WORLD_OPEN_PACKS = {
  'ingolstadt-01@2026.12': {
    label: 'Ingolstadt: every street of the 3 x 3 km pack round the old town (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-01@2026.12',
    worldSha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
  },
  'ingolstadt-10k@2026.12': {
    label: 'Ingolstadt region: every street of 10 x 10 km round the city (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-10k@2026.12',
    worldSha256: '59040e90fc172e23f250bd8a0912ba9d0a9698521edf2ad7a24e0ed4c7d115e8',
    regional: true,
  },
};

/**
 * Pose of an open world's dummy engine road (node 0): 25 km west of the
 * pack's origin, heading west, away from the town. The engine builds its road
 * there and never sees the car come near it.
 */
const WORLD_OPEN_DUMMY = Object.freeze({ x: -25000, z: 0, a: Math.PI });

/** '<mapId>@<version>': lower-case id, version of letters, digits and . _ - */
const WORLD_MAP_NAME = /^[a-z0-9][a-z0-9-]{0,63}@[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;

/** The map name of the stored draft route (see the header). */
const WORLD_DRAFT_MAP = 'draft';

/** Pin of the stored draft, set by the facade at boot; null when none is stored. */
let worldDraftPin = null;

/**
 * Register the stored draft (decodeWorldDraft's value) as map 'draft', or
 * clear it (null). Its pin is made from the draft itself: the loader then
 * checks the chain's links and the pack's hashes as for a pinned map.
 */
function setWorldDraftPin(draft) {
  if (!draft) {
    worldDraftPin = null;
    return;
  }
  const km = typeof draft.length === 'number' ? ', ' + (draft.length / 1000).toFixed(2) + ' km' : '';
  worldDraftPin = {
    label: (draft.label || 'Draft route on ' + draft.world + km) + ' (draft, not pinned)',
    hand: draft.hand,
    world: draft.world,
    worldSha256: draft.worldSha256,
    routeSha256: draft.routeSha256,
    corridorSha256: draft.corridorSha256,
    draft: true,
    map: draft.map,
    files: { 'route.json': draft.files['route.json'], 'corridor.json': draft.files['corridor.json'] },
  };
}

/** Pin of map `name`: a pinned map, the registered draft, or null. */
function worldMapPin(name) {
  if (name === WORLD_DRAFT_MAP) return worldDraftPin;
  return hasOwn(WORLD_MAPS, name) ? WORLD_MAPS[name] : null;
}

const WORLD_KIND_LABELS = {
  rural: 'Rural (native road)',
  highway: 'Highway',
  suburban: 'Suburban',
  urban: 'Urban',
  map: 'Map (OpenStreetMap pack)',
  open: 'Open world (every street of an OpenStreetMap pack)',
  test: 'Test steer table (development)',
};

/**
 * Terrain profile per kind (packages/world-plan/src/terrain.js). Rural keeps
 * the topography the player picked; a guided road cannot steer round hills or
 * water, so every guided kind gets ground with no water and grades under 8%.
 * Map worlds stand on level ground (WP16): OpenStreetMap has no elevation,
 * and their buildings and side streets sit on the ground beside the road.
 * So do urban worlds (WP19): blocks, corner plazas and cross streets.
 */
const WORLD_KIND_TERRAIN = {
  rural: null,
  highway: 'gentle',
  suburban: 'gentle',
  urban: 'flat',
  map: 'flat',
  open: 'flat',
  test: 'gentle',
};

const WORLD_LIMITS = {
  // |bT| accepted in a table. The corridor builder caps itself at 1.5
  // (BT_MAX); test tables may go to 2.5 to probe the engine (Appendix E.4).
  steer: 2.5,
  // Total nodes in one table (1,000 km).
  nodes: 100000,
  // The car spawns 5 nodes past the head, so the first steers must be 0.
  straightStart: 6,
  // |x|, |z| of a pose, in metres.
  pose: 1e6,
};

// Built-in development tables. `basic` and `loop` are the WP0 spike tables
// (Appendix E.2 and E.8); `turns` is the WP0 drive table; `long` is the WP3
// acceptance corridor; `lanes` is the WP5 stamp test; `deco` is the WP6
// decoration test.
const WORLD_TEST_TABLES = {
  basic: {
    label: '90° at R = 300 m, 90° in 3 nodes, S-bend, 90° in 2 nodes',
    segments: [[40, 0], [47, 0.072], [20, 0], [3, -1.13], [20, 0], [5, 0.6], [5, -0.6], [20, 0], [2, -1.7]],
  },
  turns: {
    label: 'Tight left and right turns in both directions',
    segments: [
      [14, 0], [3, -1.13], [12, 0], [5, 0.6], [5, -0.6], [12, 0], [2, -1.7],
      [12, 0], [3, 1.13], [12, 0], [2, 1.7], [12, 0], [20, 0.072],
    ],
  },
  loop: {
    label: '270° loop that crosses its own start (clean at view LOD 2)',
    segments: [[40, 0], [45, 0.2262]],
  },
  long: {
    label: '5,000-node corridor of gentle alternating curves',
    segments: [[10, 0], [1000, 0.002], [1000, -0.002], [1000, 0.003], [1000, -0.003], [990, 0]],
  },
  lanes: {
    label: 'Lane stamps: 1+1, taper to 2+2 (90 km/h) with two 90° turns in 3 nodes, a 1+1 zone at 50 km/h, then 2+1',
    // Turns at nodes 91-93 (right) and 134-136 (left), both on the 2+2 road.
    segments: [[90, 0], [3, -1.13], [40, 0], [3, 1.13], [140, 0]],
    lanes: [
      [60, { forward: 1, backward: 1 }],
      [120, { forward: 2, backward: 2, width: 3.2, vmax: 25 }],
      [60, { forward: 1, backward: 1, vmax: 13.9 }],
      [1, { forward: 2, backward: 1, width: 3.5 }],
    ],
  },
  deco: {
    label: 'Decoration zones: rural 2+2, urban 2+2, suburban 1+1, rural 1+1; an 80° turn in 2 nodes in each',
    // Turns (2 nodes at the steer cap 1.5, where the engine puts up chevrons)
    // at nodes 81-82 (rural, right), 241-242 (urban, left), 431-432
    // (suburban, right) and 561-562 (rural, left). Zones: rural 0-159,
    // urban 160-379, suburban 380-519, rural from 520.
    segments: [[80, 0], [2, -1.5], [158, 0], [2, 1.5], [188, 0], [2, -1.5], [128, 0], [2, 1.5], [140, 0]],
    lanes: [
      [380, { forward: 2, backward: 2, width: 3.2 }],
      [1, { forward: 1, backward: 1 }],
    ],
    deco: [[160, 'rural'], [220, 'urban'], [140, 'suburban'], [1, 'rural']],
  },
};

function worldError(code, message) {
  return { ok: false, code: code, message: message };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** FNV-1a 32-bit, as 8 hex digits. Stable ids for custom tables and poses. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

function segmentsText(segments) {
  return segments.map((s) => s[0] + 'x' + s[1]).join(',');
}

// [[60, { forward: 1, backward: 1, width: null, vmax: null }], ...] -> "60x1+1,..."
function lanesText(lanes) {
  return lanes
    .map((s) => s[0] + 'x' + s[1].forward + '+' + s[1].backward + (s[1].width != null ? 'w' + s[1].width : '') + (s[1].vmax != null ? 'v' + s[1].vmax : ''))
    .join(',');
}

// [[100, 'rural'], [200, 'urban']] -> "100xrural,200xurban"
function decoText(deco) {
  return deco.map((s) => s[0] + 'x' + s[1]).join(',');
}

// Text after "test:seg:" for a custom table: steer segments, then lanes and
// decoration if any.
function customText(cfg) {
  return segmentsText(cfg.segments) + (cfg.lanes ? ';lanes:' + lanesText(cfg.lanes) : '') + (cfg.deco ? ';deco:' + decoText(cfg.deco) : '');
}

/** Validate run-length segments; returns { ok, value } with a copy. */
function checkSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return worldError('bad_table', 'segments must be a non-empty array of [count, steer]');
  }
  const out = [];
  let total = 0;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    if (!Array.isArray(seg) || seg.length !== 2) {
      return worldError('bad_table', 'segment ' + s + ' must be [count, steer]');
    }
    const count = seg[0];
    const bT = seg[1];
    if (!Number.isInteger(count) || count < 1) {
      return worldError('bad_table', 'segment ' + s + ': count must be a positive integer');
    }
    if (typeof bT !== 'number' || !Number.isFinite(bT) || Math.abs(bT) > WORLD_LIMITS.steer) {
      return worldError('bad_table', 'segment ' + s + ': steer must be a finite number within ±' + WORLD_LIMITS.steer);
    }
    if (bT !== 0 && total < WORLD_LIMITS.straightStart) {
      return worldError('bad_table', 'the first ' + WORLD_LIMITS.straightStart + ' steers must be 0 (the car spawns on node 5)');
    }
    total += count;
    if (total > WORLD_LIMITS.nodes) {
      return worldError('bad_table', 'a table may hold at most ' + WORLD_LIMITS.nodes + ' nodes');
    }
    out.push([count, bT === 0 ? 0 : bT]);
  }
  return { ok: true, value: out };
}

function checkPose(pose) {
  if (!pose || typeof pose !== 'object') return worldError('bad_pose', 'pose must be { x, z, a }');
  const p = { x: pose.x, z: pose.z, a: pose.a };
  for (const k of ['x', 'z', 'a']) {
    if (typeof p[k] !== 'number' || !Number.isFinite(p[k])) {
      return worldError('bad_pose', 'pose.' + k + ' must be a finite number');
    }
  }
  if (Math.abs(p.x) > WORLD_LIMITS.pose || Math.abs(p.z) > WORLD_LIMITS.pose) {
    return worldError('bad_pose', 'pose x and z must be within ±' + WORLD_LIMITS.pose + ' m');
  }
  if (Math.abs(p.a) > Math.PI * 2) return worldError('bad_pose', 'pose.a must be within ±2π');
  return { ok: true, value: p };
}

// "40x0,47x0.072,3x-1.13" -> [[40, 0], [47, 0.072], [3, -1.13]]
function parseSegmentText(text) {
  const out = [];
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = /^\s*(\d+)x([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*$/i.exec(parts[p]);
    if (!m) return null;
    out.push([parseInt(m[1], 10), parseFloat(m[2])]);
  }
  return out;
}

// "60x1+1,120x2+2w3.2v25" -> [[60, { forward: 1, backward: 1 }], [120, { ..., width: 3.2, vmax: 25 }]]
// A space is read as "+" too: an unencoded "+" in ?world= arrives as a space.
function parseLaneText(text) {
  const out = [];
  const num = '((?:\\d+\\.?\\d*|\\.\\d+))';
  const re = new RegExp('^\\s*(\\d+)x(\\d+)[+ ](\\d+)(?:w' + num + ')?(?:v' + num + ')?\\s*$', 'i');
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = re.exec(parts[p]);
    if (!m) return null;
    const st = { forward: parseInt(m[2], 10), backward: parseInt(m[3], 10) };
    if (m[4] != null) st.width = parseFloat(m[4]);
    if (m[5] != null) st.vmax = parseFloat(m[5]);
    out.push([parseInt(m[1], 10), st]);
  }
  return out;
}

// "100xrural,200xurban" -> [[100, 'rural'], [200, 'urban']] (names unchecked)
function parseDecoText(text) {
  const out = [];
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = /^\s*(\d+)x([a-z]+)\s*$/i.exec(parts[p]);
    if (!m) return null;
    out.push([parseInt(m[1], 10), m[2].toLowerCase()]);
  }
  return out;
}

/** "x,z,a" -> { x, z, a } (unchecked), or null when it is not three numbers. */
function parsePoseText(text) {
  const v = String(text).split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  return v.length === 3 ? { x: v[0], z: v[1], a: v[2] } : null;
}

/**
 * Parse the string form ('rural', 'test:basic', 'test:seg:40x0,3x-1.13') into
 * an unchecked config. Kinds without a parameter ('highway', ...) parse too,
 * so the caller gets `kind_unavailable` rather than `bad_spec` for them.
 */
function parseWorldSpec(text) {
  const whole = String(text == null ? '' : text).trim();
  if (!whole) return worldError('bad_spec', 'empty world spec');
  // A trailing ;hand:<left|right> belongs to every kind: take it out first.
  let hand;
  const pieces = whole.split(';');
  const kept = [pieces[0]];
  for (let p = 1; p < pieces.length; p++) {
    const m = /^\s*hand:\s*([a-z]*)\s*$/i.exec(pieces[p]);
    if (!m) {
      kept.push(pieces[p]);
      continue;
    }
    if (hand !== undefined) return worldError('bad_spec', ';hand: may be given once');
    if (p !== pieces.length - 1) return worldError('bad_spec', ';hand:<left|right> comes last');
    hand = m[1].toLowerCase();
    if (WORLD_HANDS.indexOf(hand) < 0) return worldError('bad_spec', ';hand: takes left or right');
  }
  const parsed = parseWorldBody(kept.join(';').trim());
  if (parsed.ok && hand !== undefined) parsed.value.hand = hand;
  return parsed;
}

// parseWorldSpec without the ;hand: suffix.
function parseWorldBody(spec) {
  if (!spec) return worldError('bad_spec', 'empty world spec');
  const colon = spec.indexOf(':');
  const kind = (colon < 0 ? spec : spec.slice(0, colon)).toLowerCase();
  const rest = colon < 0 ? '' : spec.slice(colon + 1);
  if (kind === 'map' && rest) return { ok: true, value: { kind: 'map', map: rest.trim() } };
  if (kind === 'open' && rest) return { ok: true, value: { kind: 'open', pack: rest.trim() } };
  if (kind !== 'test') {
    if (rest) return worldError('bad_spec', 'world "' + kind + '" takes no parameter');
    return { ok: true, value: { kind: kind } };
  }
  if (!rest) return worldError('bad_spec', 'use test:<name> or test:seg:<count>x<steer>,...');
  if (rest.indexOf('seg:') === 0) {
    const parts = rest.slice(4).split(';');
    const segments = parseSegmentText(parts[0]);
    if (!segments) return worldError('bad_spec', 'segments must look like 40x0,3x-1.13');
    const value = { kind: 'test', segments: segments };
    for (let p = 1; p < parts.length; p++) {
      const part = parts[p];
      if (part.indexOf('lanes:') === 0 && !value.lanes) {
        const lanes = parseLaneText(part.slice(6));
        if (!lanes) return worldError('bad_spec', 'lanes must look like 60x1+1,120x2+2w3.2v25');
        value.lanes = lanes;
      } else if (part.indexOf('deco:') === 0 && !value.deco) {
        const deco = parseDecoText(part.slice(5));
        if (!deco) return worldError('bad_spec', 'deco must look like 100xrural,200xurban');
        value.deco = deco;
      } else {
        return worldError('bad_spec', 'after the steer table only ;lanes:<count>x<forward>+<backward>,..., ;deco:<count>x<profile>,... and ;hand:<left|right> may follow, each once');
      }
    }
    return { ok: true, value: value };
  }
  if (rest.indexOf(';') >= 0) return worldError('bad_spec', 'built-in test tables carry their own lanes and decoration (only ;hand:<left|right> may follow); use test:seg:...;lanes:...;deco:...');
  return { ok: true, value: { kind: 'test', test: rest } };
}

/**
 * Turn a spec string or a config object into a canonical config, or an error
 * { ok: false, code, message } with code one of bad_spec, unknown_kind,
 * kind_unavailable, unknown_map, unknown_pack, unknown_test, bad_table, bad_lanes,
 * bad_deco, bad_pose, bad_config.
 */
function normaliseWorld(input) {
  let cfg = input;
  if (typeof input === 'string') {
    const parsed = parseWorldSpec(input);
    if (!parsed.ok) return parsed;
    cfg = parsed.value;
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return worldError('bad_config', 'a world is a spec string or { kind, ... }');
  }
  const kind = cfg.kind;
  if (WORLD_KINDS.indexOf(kind) < 0) {
    return worldError('unknown_kind', 'unknown world kind "' + kind + '"; known: ' + WORLD_KINDS.join(', '));
  }
  if (cfg.map != null && kind !== 'map') {
    return worldError('bad_config', 'only a map world takes map');
  }
  if (cfg.pack != null && kind !== 'open') {
    return worldError('bad_config', 'only an open world takes pack');
  }
  if (cfg.hand != null && WORLD_HANDS.indexOf(cfg.hand) < 0) {
    return worldError('bad_config', 'hand must be "left" or "right"');
  }
  // Canonical configs carry hand only for right-hand traffic.
  const right = cfg.hand === 'right';
  if ((kind === 'map' || kind === 'open') && cfg.hand != null) {
    return worldError('bad_config', 'a ' + kind + ' world brings its own traffic hand');
  }
  if (kind === 'open' && cfg.pack != null) {
    if (typeof cfg.pack !== 'string') return worldError('bad_config', 'pack must be a string "<worldId>@<version>"');
    if (!WORLD_MAP_NAME.test(cfg.pack)) return worldError('bad_spec', 'a pack is named <worldId>@<version>, e.g. ingolstadt-01@2026.12');
    if (!hasOwn(WORLD_OPEN_PACKS, cfg.pack)) {
      return worldError('unknown_pack', 'no open world on pack ' + cfg.pack + ' in this build (known: ' + Object.keys(WORLD_OPEN_PACKS).join(', ') + ')');
    }
  }
  // A named map is looked up before the kind's availability, so a caller
  // learns that this map is missing rather than that no map loads at all.
  if (kind === 'map' && cfg.map != null) {
    if (typeof cfg.map !== 'string') return worldError('bad_config', 'map must be a string "<mapId>@<version>"');
    if (cfg.map === WORLD_DRAFT_MAP) {
      if (!worldDraftPin) return worldError('no_draft', 'no draft route is stored in this browser; build one in world-viewer.html');
    } else if (!WORLD_MAP_NAME.test(cfg.map)) {
      return worldError('bad_spec', 'a map is named <mapId>@<version>, e.g. ingolstadt-01@2027.01');
    } else if (!hasOwn(WORLD_MAPS, cfg.map)) {
      const known = Object.keys(WORLD_MAPS);
      return worldError('unknown_map', 'no map world ' + cfg.map + ' in this build (' +
        (known.length ? 'known: ' + known.join(', ') : 'none ships yet') +
        '); content maps on the native road load with PromptDrive.content.map.apply');
    }
  }
  if (!WORLD_AVAILABLE[kind]) {
    return worldError('kind_unavailable', 'world kind "' + kind + '" is not available in this build yet');
  }
  if (kind === 'map') {
    if (cfg.map == null) {
      const known = Object.keys(WORLD_MAPS);
      return worldError('bad_config', 'a map world needs map "<mapId>@<version>"' + (known.length ? ' (known: ' + known.join(', ') + ')' : ''));
    }
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'a map world brings its own road, lanes, roadside and start pose; it takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: 'map', map: cfg.map } };
  }
  if (kind === 'open') {
    if (cfg.pack == null) {
      return worldError('bad_config', 'an open world needs pack "<worldId>@<version>" (known: ' + Object.keys(WORLD_OPEN_PACKS).join(', ') + ')');
    }
    if (cfg.map != null || cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'an open world drives every street of its pack; it takes no map, test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: 'open', pack: cfg.pack } };
  }
  if (kind === 'rural') {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the rural world takes no test, segments, lanes, deco or pose');
    }
    if (right) return worldError('bad_config', 'the rural road is left-hand traffic; right-hand traffic needs a guided world (highway, suburban, urban or test)');
    return { ok: true, value: { kind: 'rural' } };
  }
  if (hasOwn(WORLD_SYNTHETIC, kind)) {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the ' + kind + ' world is laid out from the scene seed; it takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: right ? { kind: kind, hand: 'right' } : { kind: kind } };
  }
  // kind === 'test'
  const out = { kind: 'test' };
  if ((cfg.test != null) === (cfg.segments != null)) {
    return worldError('bad_config', 'a test world needs exactly one of test or segments');
  }
  if (cfg.test != null) {
    if (typeof cfg.test !== 'string' || !hasOwn(WORLD_TEST_TABLES, cfg.test)) {
      return worldError('unknown_test', 'unknown test table "' + cfg.test + '"; known: ' + Object.keys(WORLD_TEST_TABLES).join(', '));
    }
    if (cfg.lanes != null || cfg.deco != null) {
      return worldError('bad_config', 'built-in test tables carry their own lanes and decoration; give lanes and deco with segments');
    }
    out.test = cfg.test;
  } else {
    const seg = checkSegments(cfg.segments);
    if (!seg.ok) return seg;
    out.segments = seg.value;
    if (cfg.lanes != null) {
      const lanes = checkLaneSegments(cfg.lanes);
      if (!lanes.ok) return lanes;
      out.lanes = lanes.value;
    }
    if (cfg.deco != null) {
      const deco = checkDecoSegments(cfg.deco);
      if (!deco.ok) return deco;
      out.deco = deco.value;
    }
  }
  if (cfg.pose != null) {
    const pose = checkPose(cfg.pose);
    if (!pose.ok) return pose;
    out.pose = pose.value;
  }
  if (right) out.hand = 'right';
  return { ok: true, value: out };
}

/** Traffic hand of a config: 'right' or 'left'. A map world's is pinned. */
function worldHand(cfg) {
  if (cfg && cfg.kind === 'map') {
    const pin = worldMapPin(cfg.map);
    return pin && pin.hand === 'right' ? 'right' : 'left';
  }
  if (cfg && cfg.kind === 'open') {
    const pin = hasOwn(WORLD_OPEN_PACKS, cfg.pack) ? WORLD_OPEN_PACKS[cfg.pack] : null;
    return pin && pin.hand === 'right' ? 'right' : 'left';
  }
  return cfg && cfg.hand === 'right' ? 'right' : 'left';
}

/** Canonical config -> spec string (pose not included; see `worldPose`). */
function worldSpec(cfg) {
  if (cfg && cfg.kind === 'map') return 'map:' + cfg.map;
  if (cfg && cfg.kind === 'open') return 'open:' + cfg.pack;
  const hand = worldHand(cfg) === 'right' ? ';hand:right' : '';
  if (!cfg || cfg.kind === 'rural') return 'rural';
  if (cfg.test) return 'test:' + cfg.test + hand;
  if (cfg.segments) return 'test:seg:' + customText(cfg) + hand;
  return String(cfg.kind) + hand;
}

/**
 * Stable id of a canonical config. Different geometry, lane stamps,
 * decoration or traffic hand, different id (a custom table without lanes or
 * decoration keeps its pre-WP5 id, one without decoration its WP5 id; a
 * left-hand world keeps its pre-WP11 id, a right-hand one adds '/rh').
 */
function worldId(cfg) {
  if (!cfg || cfg.kind === 'rural') return 'rural';
  // A map's name pins its geometry and its hand; a draft's corridor does.
  if (cfg.kind === 'map' && cfg.map === WORLD_DRAFT_MAP) return 'map:draft-' + (worldDraftPin ? worldDraftPin.corridorSha256.slice(0, 12) : 'none');
  if (cfg.kind === 'map') return 'map:' + cfg.map;
  // A pack's name pins its streets and its hand.
  if (cfg.kind === 'open') return 'open:' + cfg.pack;
  const hand = worldHand(cfg) === 'right' ? '/rh' : '';
  // A synthetic world is a function of the seed, which the progress key
  // already holds.
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) return cfg.kind + hand;
  let id = cfg.test ? 'test:' + cfg.test : 'test:seg:' + fnv1a(customText(cfg));
  if (cfg.pose) id += '@' + fnv1a(cfg.pose.x + ',' + cfg.pose.z + ',' + cfg.pose.a);
  return id + hand;
}

/**
 * Saved-progress suffix appended to the engine's config key (seam S6). Rural
 * has none, so native progress keys are unchanged; every other world saves
 * under its own key and cannot resume a rural drive or be resumed by one.
 */
function worldSuffix(cfg) {
  const id = worldId(cfg);
  return id === 'rural' ? '' : '_world-' + id.replace(/[^A-Za-z0-9_-]/g, '-');
}

function expandWorldSegments(segments) {
  const table = [];
  for (let s = 0; s < segments.length; s++) {
    for (let n = 0; n < segments[s][0]; n++) table.push(segments[s][1]);
  }
  return table;
}

/** Name of the terrain profile a kind runs on, or null for native terrain. */
function worldTerrainName(kind) {
  const name = hasOwn(WORLD_KIND_TERRAIN, kind) ? WORLD_KIND_TERRAIN[kind] : null;
  return name && hasOwn(TERRAIN_PROFILES, name) ? name : null;
}

/** Lane stamp table of a canonical config (canonical copy), or null. */
function worldLanes(cfg) {
  if (!cfg || cfg.kind === 'rural') return null;
  const lanes = cfg.test ? WORLD_TEST_TABLES[cfg.test].lanes : cfg.lanes;
  if (!lanes) return null;
  // Built-in tables are written by hand: canonicalise (and check) them too.
  const res = checkLaneSegments(lanes);
  return res.ok ? res.value : null;
}

/**
 * Decoration table of a canonical config (canonical copy), or null. A table
 * that only holds 'rural' removes nothing, but is kept: it still marks the
 * world as decorating its own roadside.
 */
function worldDeco(cfg) {
  if (!cfg || cfg.kind === 'rural') return null;
  const deco = cfg.test ? WORLD_TEST_TABLES[cfg.test].deco : cfg.deco;
  if (!deco) return null;
  const res = checkDecoSegments(deco);
  return res.ok ? res.value : null;
}

/**
 * Lane width of stamp segments that leave width null: the road width of the
 * world's terrain profile, which is also the engine's base lane width there.
 */
function worldLaneWidth(terrain) {
  const p = terrain && hasOwn(TERRAIN_PROFILES, terrain) ? TERRAIN_PROFILES[terrain] : null;
  return p ? p.roadWidth : 3;
}

/**
 * Resolve a canonical config into the runtime descriptor the facade serves to
 * the engine. Rural resolves to an inactive descriptor (guided: false).
 */
function resolveWorld(cfg) {
  const id = worldId(cfg);
  if (!cfg || cfg.kind === 'rural') {
    return { id: id, kind: 'rural', spec: 'rural', label: WORLD_KIND_LABELS.rural, guided: false, hand: 'left', generator: null, segments: null, table: null, lanes: null, stamps: null, deco: null, decoCompiled: null, pose0: null, suffix: '', terrain: null };
  }
  const terrain = worldTerrainName(cfg.kind);
  const hand = worldHand(cfg);
  const handLabel = hand === 'right' ? ' (right-hand traffic)' : '';
  if (cfg.kind === 'map') {
    // The road, lanes, roadside and start pose arrive with the corridor: the
    // facade fills them in from the loader's result (WorldRoads.js adoptMap)
    // before the engine builds any road. Until then the descriptor holds the
    // pins. A draft's chain is named by its own corridor (draft.map).
    const pin = worldMapPin(cfg.map);
    return {
      id: id,
      kind: 'map',
      spec: worldSpec(cfg),
      label: pin.label,
      guided: true,
      hand: hand,
      generator: null,
      segments: null,
      table: null,
      lanes: null,
      stamps: null,
      deco: null,
      decoCompiled: null,
      pose0: null,
      suffix: worldSuffix(cfg),
      terrain: terrain,
      map: { name: pin.draft ? pin.map : cfg.map, pin: Object.assign({}, pin), draft: !!pin.draft },
    };
  }
  if (cfg.kind === 'open') {
    // The engine's road is an idle straight dummy (WORLD_OPEN_DUMMY) with
    // the native lanes and roadside, hidden; the facade loads the pack
    // (WorldRoads.js adoptOpen) before the engine builds it.
    const pin = WORLD_OPEN_PACKS[cfg.pack];
    return {
      id: id,
      kind: 'open',
      spec: worldSpec(cfg),
      label: pin.label,
      guided: true,
      hand: hand,
      generator: null,
      segments: [],
      table: [],
      lanes: null,
      stamps: null,
      deco: null,
      decoCompiled: null,
      pose0: Object.assign({}, WORLD_OPEN_DUMMY),
      suffix: worldSuffix(cfg),
      terrain: terrain,
      open: { name: cfg.pack, pin: Object.assign({}, pin) },
    };
  }
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) {
    const syn = WORLD_SYNTHETIC[cfg.kind];
    const lanes = checkLaneSegments(syn.lanes).value;
    const deco = checkDecoSegments(syn.deco).value;
    return {
      id: id,
      kind: cfg.kind,
      spec: worldSpec(cfg),
      label: syn.label + handLabel,
      guided: true,
      hand: hand,
      // Steers come from the generator, seeded when the engine starts a road.
      generator: { kind: cfg.kind, version: syn.version },
      segments: null,
      table: null,
      lanes: lanes,
      stamps: compileStamps(lanes, worldLaneWidth(terrain)),
      deco: deco,
      decoCompiled: compileDeco(deco),
      pose0: null,
      suffix: worldSuffix(cfg),
      terrain: terrain,
    };
  }
  const segments = cfg.test ? WORLD_TEST_TABLES[cfg.test].segments : cfg.segments;
  const lanes = worldLanes(cfg);
  const deco = worldDeco(cfg);
  const extras = [lanes ? 'lane stamps' : null, deco ? 'decoration' : null].filter(Boolean);
  return {
    id: id,
    kind: cfg.kind,
    spec: worldSpec(cfg),
    label: (cfg.test ? WORLD_TEST_TABLES[cfg.test].label : 'Custom steer table' + (extras.length ? ' with ' + extras.join(' and ') : '')) + handLabel,
    guided: true,
    hand: hand,
    generator: null,
    segments: segments.map((s) => [s[0], s[1]]),
    table: expandWorldSegments(segments),
    lanes: lanes,
    stamps: lanes ? compileStamps(lanes, worldLaneWidth(terrain)) : null,
    deco: deco,
    decoCompiled: deco ? compileDeco(deco) : null,
    pose0: cfg.pose ? { x: cfg.pose.x, z: cfg.pose.z, a: cfg.pose.a } : null,
    suffix: worldSuffix(cfg),
    terrain: terrain,
  };
}

/** What can be selected, for tools and the (later) panel. */
function listWorlds() {
  return {
    kinds: WORLD_KINDS.map((kind) => ({
      kind: kind,
      label: WORLD_KIND_LABELS[kind],
      available: !!WORLD_AVAILABLE[kind],
      terrain: worldTerrainName(kind),
      // Laid out from the scene seed, endless (no table, no route end).
      synthetic: hasOwn(WORLD_SYNTHETIC, kind) && !!WORLD_AVAILABLE[kind],
    })),
    // Traffic hands a guided world may take (`hand`); 'left' is the default.
    hands: WORLD_HANDS.slice(),
    terrains: Object.keys(TERRAIN_PROFILES).map((name) => ({ name: name, label: TERRAIN_PROFILES[name].label })),
    decoProfiles: Object.keys(DECO_PROFILES).map((name) => Object.assign({ name: name }, DECO_PROFILES[name])),
    maps: Object.keys(WORLD_MAPS)
      .map((name) => ({ spec: 'map:' + name, map: name, label: WORLD_MAPS[name].label, hand: WORLD_MAPS[name].hand, world: WORLD_MAPS[name].world }))
      .concat(worldDraftPin ? [{ spec: 'map:' + WORLD_DRAFT_MAP, map: WORLD_DRAFT_MAP, label: worldDraftPin.label, hand: worldDraftPin.hand, world: worldDraftPin.world, draft: true }] : []),
    // Packs an open world drives (every street).
    open: Object.keys(WORLD_OPEN_PACKS).map((name) => ({ spec: 'open:' + name, pack: name, label: WORLD_OPEN_PACKS[name].label, hand: WORLD_OPEN_PACKS[name].hand, world: WORLD_OPEN_PACKS[name].world })),
    tests: Object.keys(WORLD_TEST_TABLES).map((name) => ({
      spec: 'test:' + name,
      label: WORLD_TEST_TABLES[name].label,
      nodes: WORLD_TEST_TABLES[name].segments.reduce((n, s) => n + s[0], 0),
      lanes: !!WORLD_TEST_TABLES[name].lanes,
      deco: !!WORLD_TEST_TABLES[name].deco,
    })),
  };
}


/* --- store.js --- */
/**
 * World configuration store: the user's *intent* for the next load.
 *
 * The engine reads the world once, when the page loads, and builds the whole
 * road from it, so a change here takes effect on the next load
 * (`WorldRoads.apply()` reloads, like `LaneRoads.apply()`). The store holds a
 * canonical config (see registry.js) and persists it in localStorage.
 */

const WORLD_STORAGE_KEY = 'pd-world-config';

const WORLD_DEFAULTS = { kind: 'rural' };

function copyWorld(cfg) {
  return JSON.parse(JSON.stringify(cfg));
}

/** Tiny observable store: get / set / reset / subscribe, with persistence. */
class WorldStore {
  constructor() {
    this._listeners = new Set();
    this._cfg = this._load();
  }

  _load() {
    let raw = null;
    try {
      raw = localStorage.getItem(WORLD_STORAGE_KEY);
    } catch (_e) {
      /* storage may be unavailable */
    }
    if (!raw) return copyWorld(WORLD_DEFAULTS);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (_e) {
      parsed = null;
    }
    const res = normaliseWorld(parsed);
    if (res.ok) return res.value;
    console.warn('WorldRoads: ignoring stored world (' + (res.message || 'unreadable') + '); using rural');
    return copyWorld(WORLD_DEFAULTS);
  }

  _save() {
    try {
      if (this._cfg.kind === 'rural') localStorage.removeItem(WORLD_STORAGE_KEY);
      else localStorage.setItem(WORLD_STORAGE_KEY, JSON.stringify(this._cfg));
    } catch (_e) {
      /* storage may be unavailable */
    }
  }

  /** Stored configuration (a copy). */
  get() {
    return copyWorld(this._cfg);
  }

  /**
   * Replace the stored world with a spec string or config object.
   * Returns { ok: true, value } or { ok: false, code, message }; on error the
   * stored world is unchanged.
   */
  set(input) {
    const res = normaliseWorld(input);
    if (!res.ok) return res;
    const changed = JSON.stringify(res.value) !== JSON.stringify(this._cfg);
    this._cfg = res.value;
    if (changed) {
      this._save();
      this._emit();
    }
    return { ok: true, value: this.get() };
  }

  /** Back to the native rural road. */
  reset() {
    return this.set(WORLD_DEFAULTS);
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    const snap = this.get();
    for (const fn of this._listeners) {
      try {
        fn(snap);
      } catch (_e) {
        /* a bad listener must not break the others */
      }
    }
  }
}


/* --- loader.js --- */
/**
 * Map world loader (worlds-plan.md WP15, §4.5).
 *
 * A map world runs on one pinned chain:
 *
 *   registry pin ─► maps/<mapId>/<ver>/corridor.json   SHA-256 of its LF text
 *                     ├─ route  ─► route.json           SHA-256 of its canonical JSON
 *                     └─ world  ─► worlds/<id>/<ver>/manifest.json
 *                                    (the pack id: SHA-256 of the canonical
 *                                    manifest, which pins every pack file)
 *
 * corridor.json holds what the engine road follows: the start pose, the steer
 * table, the lane and roadside runs, the edge under every node and the
 * junctions the road crosses. The loader fetches it with route.json, the
 * manifest and the pack's licence files, checks every link of the chain and
 * decodes the corridor into the tables the facade serves (WorldRoads.js).
 *
 * It fails closed: a missing file, a wrong hash, files that disagree or a
 * table the engine cannot run is an error { ok: false, code, file, message }.
 * The facade then keeps the engine from building any road and shows a
 * blocking overlay (ldShowOverlay); nothing falls back to another road.
 * Codes: fetch_failed, hash_mismatch, bad_json, bad_format,
 * unsupported_version, bad_chain, bad_content.
 *
 * The pack's data, network.json and areas.json (WP16), come in the same
 * fetch and are checked against the manifest verified here (pack.js
 * decodeWorldPack, which re-checks the pack id): the map scenery stands its
 * buildings and side streets from them. They fail closed like the rest.
 *
 * A draft route (`map:draft`, chain/draft.js) brings its route.json and
 * corridor.json in its pin (`pin.files`, from this browser's storage); they
 * are not fetched, and every check below still runs: the pin's hashes are the
 * draft's own, so what a draft cannot fake is the pack, which is fetched and
 * checked against the pack id the corridor names.
 *
 * Bundled into world.js in one scope with registry.js (checkSegments,
 * checkPose, WORLD_LIMITS, worldLaneWidth, expandWorldSegments) and the
 * world-plan modules; top-level names are prefixed LD_ / ld.
 */







const LD_CORRIDOR_FORMAT = 'prompt-drive/corridor';
const LD_ROUTE_FORMAT = 'prompt-drive/route';
const LD_PACK_FORMAT = 'prompt-drive/world';
const LD_FORMAT_VERSION = 1;

/** Pack files the loader checks besides the manifest (the licence travels with the data). */
const LD_PACK_FILES = ['LICENSE', 'NOTICE.md'];

/** The pack's data, for the map scenery (WP16): fetched last, checked after the chain. */
const LD_DATA_FILES = ['network.json', 'areas.json'];

/** decodeWorldPack codes as the loader reports them. */
const LD_PACK_CODES = { missing_file: 'fetch_failed', pinned_mismatch: 'hash_mismatch' };

/** Highest steer quantisation step a corridor may use (corridor/steer.js uses 1e4). */
const LD_MAX_QUANT = 1e6;

function ldFail(code, file, message) {
  return { ok: false, code: code, file: file, message: message };
}

/** SHA-256 of a text file: its LF-normalised text (worlds-plan.md O.2). */
function ldTextSha(text) {
  return pkSha256Hex(String(text).replace(/\r\n/g, '\n'));
}

/** SHA-256 of a JSON value's canonical form. */
function ldJsonSha(value) {
  return pkSha256Hex(pkCanonicalJson(value));
}

/** 'ingolstadt-01@2026.12' -> { id, version } */
function ldSplitName(name) {
  const at = String(name).indexOf('@');
  return { id: String(name).slice(0, at), version: String(name).slice(at + 1) };
}

/** Where the chain of map `name` lives, relative to the page. */
function ldUrls(name, pin, base) {
  const m = ldSplitName(name);
  const w = ldSplitName(pin.world);
  const mapDir = base + 'maps/' + m.id + '/' + m.version + '/';
  const worldDir = base + 'worlds/' + w.id + '/' + w.version + '/';
  const urls = {
    'corridor.json': mapDir + 'corridor.json',
    'route.json': mapDir + 'route.json',
    'manifest.json': worldDir + 'manifest.json',
  };
  for (const f of LD_PACK_FILES) urls[f] = worldDir + f;
  for (const f of LD_DATA_FILES) urls[f] = worldDir + f;
  return urls;
}

/**
 * Decode the pack's data against the manifest the chain check accepted
 * (texts holds every pack file). { ok: true, world } or a failure.
 */
function ldDecodePack(pin, texts, hashes) {
  const files = { 'manifest.json': texts['manifest.json'] };
  for (const f of LD_PACK_FILES.concat(LD_DATA_FILES)) files[f] = texts[f];
  const res = decodeWorldPack(files, { expect: pin.worldSha256, hashes: hashes || null });
  if (res.ok) return { ok: true, world: res.world };
  const file = res.file || 'manifest.json';
  return ldFail(LD_PACK_CODES[res.code] || res.code, file, res.message);
}

/**
 * SHA-256 of the pack files' text as decodeWorldPack hashes it first (a JSON
 * file less its final newline, another with LF line ends), by the browser's
 * own digest (WP26: about half a second less on a 10 x 10 km pack). Resolves
 * to { name: hex }, empty where the page has no crypto.subtle; never rejects.
 */
function ldPreHashes(texts) {
  const subtle = typeof crypto !== 'undefined' && crypto && crypto.subtle && typeof TextEncoder !== 'undefined' ? crypto.subtle : null;
  if (!subtle) return Promise.resolve({});
  const names = LD_PACK_FILES.concat(LD_DATA_FILES);
  const enc = new TextEncoder();
  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => (b < 16 ? '0' : '') + b.toString(16)).join('');
  return Promise.all(
    names.map((f) => {
      const t = String(texts[f]);
      const body = LD_DATA_FILES.indexOf(f) >= 0 ? (t.endsWith('\n') ? t.slice(0, -1) : t) : t.replace(/\r\n/g, '\n');
      return Promise.resolve()
        .then(() => subtle.digest('SHA-256', enc.encode(body)))
        .then(hex)
        .catch(() => null);
    }),
  )
    .then((list) => {
      const out = {};
      names.forEach((f, i) => {
        if (typeof list[i] === 'string') out[f] = list[i];
      });
      return out;
    })
    .catch(() => ({}));
}

function ldParse(text, file) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return ldFail('bad_json', file, file + ': ' + (e && e.message ? e.message : e));
  }
}

function ldIsInt(v) {
  return Number.isSafeInteger(v);
}

function ldStrOrNull(v) {
  return v === null || typeof v === 'string';
}

/**
 * Decode a verified corridor into the tables the facade serves. Returns
 * { ok: true, value } or a bad_content failure. Every table is checked the
 * way a test world's is, so a corridor can never feed the engine what a
 * hand-written table could not.
 */
function ldDecodeCorridor(c) {
  const bad = (message) => ldFail('bad_content', 'corridor.json', message);
  const st = c.steer;
  if (!st || typeof st.quant !== 'number' || !(st.quant > 0) || st.quant > LD_MAX_QUANT || !Array.isArray(st.runs)) {
    return bad('steer must be { quant, runs: [[count, quanta], ...] }');
  }
  const segments = [];
  for (let s = 0; s < st.runs.length; s++) {
    const run = st.runs[s];
    if (!Array.isArray(run) || run.length !== 2 || !ldIsInt(run[1])) return bad('steer run ' + s + ' must be [count, integer quanta]');
    // The same division as the corridor builder's march (q / STEER_QUANT).
    segments.push([run[0], run[1] / st.quant]);
  }
  const seg = checkSegments(segments);
  if (!seg.ok) return bad('steer: ' + seg.message);
  const table = expandWorldSegments(seg.value);
  if (c.nodes !== table.length) return bad('nodes is ' + c.nodes + ' but the steer table has ' + table.length);

  const lanes = checkLaneSegments(c.lanes);
  if (!lanes.ok) return bad('lanes: ' + lanes.message);
  const deco = checkDecoSegments(c.deco);
  if (!deco.ok) return bad('deco: ' + deco.message);
  const pose = checkPose(c.pose0);
  if (!pose.ok) return bad('pose0: ' + pose.message);

  for (const key of ['spawnNode', 'startNode', 'routeEndNode']) {
    if (!ldIsInt(c[key]) || c[key] < 0 || c[key] > WORLD_LIMITS.nodes) return bad(key + ' must be a node index');
  }
  if (c.startNode !== WORLD_LIMITS.straightStart || c.spawnNode >= c.startNode) {
    return bad('the road must start straight: startNode ' + WORLD_LIMITS.straightStart + ', spawnNode before it');
  }
  if (c.routeEndNode < c.startNode) return bad('routeEndNode is before startNode');

  let projection;
  try {
    projection = createProjection(c.origin);
  } catch (e) {
    return bad('origin: ' + (e && e.message ? e.message : e));
  }

  // Edges: the list in route order and, per node, the index of its edge.
  const ed = c.edges;
  if (!ed || !Array.isArray(ed.list) || !Array.isArray(ed.runs) || ed.list.length === 0) return bad('edges must be { list, runs }');
  const edges = [];
  for (let i = 0; i < ed.list.length; i++) {
    const e = ed.list[i];
    if (!Array.isArray(e) || e.length !== 5 || typeof e[0] !== 'string' || (e[1] !== 1 && e[1] !== -1) || !ldStrOrNull(e[2]) || !ldStrOrNull(e[3]) || !ldStrOrNull(e[4])) {
      return bad('edge ' + i + ' must be [id, dir ±1, name, ref, class]');
    }
    edges.push({ id: e[0], dir: e[1], name: e[2], ref: e[3], cls: e[4] });
  }
  let edgeNodes = 0;
  for (const run of ed.runs) {
    if (!Array.isArray(run) || run.length !== 2 || !ldIsInt(run[0]) || run[0] < 1 || !ldIsInt(run[1]) || run[1] < 0 || run[1] >= edges.length) {
      return bad('edge runs must be [count, index into edges.list]');
    }
    edgeNodes += run[0];
    if (edgeNodes > WORLD_LIMITS.nodes) return bad('edge runs cover too many nodes');
  }
  if (edgeNodes < c.routeEndNode) return bad('edge runs end at node ' + edgeNodes + ', before routeEndNode ' + c.routeEndNode);
  const edgeOf = new Int32Array(edgeNodes);
  let k = 0;
  for (const run of ed.runs) {
    for (let n = 0; n < run[0]; n++) edgeOf[k++] = run[1];
  }

  // Junctions the road crosses: [node, OSM node id], several per node possible.
  if (!Array.isArray(c.junctions)) return bad('junctions must be [[node, vertex], ...]');
  const junctionsAt = new Map();
  for (const j of c.junctions) {
    if (!Array.isArray(j) || j.length !== 2 || !ldIsInt(j[0]) || j[0] < 0 || j[0] >= edgeNodes || !ldIsInt(j[1])) {
      return bad('junctions must be [[node, vertex], ...] on the route');
    }
    if (!junctionsAt.has(j[0])) junctionsAt.set(j[0], []);
    junctionsAt.get(j[0]).push(j[1]);
  }

  const width = worldLaneWidth(WORLD_KIND_TERRAIN.map);
  return {
    ok: true,
    value: {
      segments: seg.value,
      table: table,
      lanes: lanes.value,
      stamps: compileStamps(lanes.value, width),
      deco: deco.value,
      decoCompiled: compileDeco(deco.value),
      pose0: pose.value,
      spawnNode: c.spawnNode,
      startNode: c.startNode,
      routeEndNode: c.routeEndNode,
      nodes: table.length,
      origin: { lat: c.origin.lat, lon: c.origin.lon },
      projection: projection,
      edges: edges,
      edgeOf: edgeOf,
      junctions: c.junctions.length,
      junctionsAt: junctionsAt,
      report: c.report && typeof c.report === 'object' ? JSON.parse(JSON.stringify(c.report)) : null,
    },
  };
}

/**
 * Check the fetched files of map `name` against its pin. `texts` maps file
 * names to their text. Returns { ok: true, map } or a failure.
 */
function ldVerifyChain(name, pin, texts) {
  const m = ldSplitName(name);
  const w = ldSplitName(pin.world);

  // 1. The corridor is the file this build pins.
  const corridorSha = ldTextSha(texts['corridor.json']);
  if (corridorSha !== pin.corridorSha256) {
    return ldFail('hash_mismatch', 'corridor.json', 'corridor.json is ' + corridorSha + '; this build pins ' + pin.corridorSha256);
  }
  const cp = ldParse(texts['corridor.json'], 'corridor.json');
  if (!cp.ok) return cp;
  const c = cp.value;
  if (!c || c.format !== LD_CORRIDOR_FORMAT) return ldFail('bad_format', 'corridor.json', 'corridor.json is not a ' + LD_CORRIDOR_FORMAT + ' file');
  if (c.format_version !== LD_FORMAT_VERSION) return ldFail('unsupported_version', 'corridor.json', 'corridor.json format_version ' + c.format_version + ' (this build reads ' + LD_FORMAT_VERSION + ')');
  if (!c.map || c.map.id !== m.id || c.map.version !== m.version) return ldFail('bad_chain', 'corridor.json', 'corridor.json is map ' + (c.map ? c.map.id + '@' + c.map.version : '?') + ', not ' + name);
  if (!c.world || c.world.id !== w.id || c.world.version !== w.version || c.world.sha256 !== pin.worldSha256) {
    return ldFail('bad_chain', 'corridor.json', 'corridor.json pins world ' + (c.world ? c.world.id + '@' + c.world.version + ' ' + c.world.sha256 : '?') + '; this build pins ' + pin.world + ' ' + pin.worldSha256);
  }
  if (c.route !== pin.routeSha256) return ldFail('bad_chain', 'corridor.json', 'corridor.json pins route ' + c.route + '; this build pins ' + pin.routeSha256);
  if (c.hand !== pin.hand) return ldFail('bad_chain', 'corridor.json', 'corridor.json drives on the ' + c.hand + '; this build pins ' + pin.hand + '-hand traffic');

  // 2. The route is the one the corridor was built from.
  const rp = ldParse(texts['route.json'], 'route.json');
  if (!rp.ok) return rp;
  const r = rp.value;
  const routeSha = ldJsonSha(r);
  if (routeSha !== c.route) return ldFail('hash_mismatch', 'route.json', 'route.json is ' + routeSha + '; corridor.json pins ' + c.route);
  if (!r || r.format !== LD_ROUTE_FORMAT || r.format_version !== LD_FORMAT_VERSION) return ldFail('bad_format', 'route.json', 'route.json is not a ' + LD_ROUTE_FORMAT + ' v' + LD_FORMAT_VERSION + ' file');
  if (!r.world || r.world.sha256 !== c.world.sha256) return ldFail('bad_chain', 'route.json', 'route.json was built on another world pack than corridor.json');

  // 3. The pack is the one both were built on; its licence files are its own.
  const mp = ldParse(texts['manifest.json'], 'manifest.json');
  if (!mp.ok) return mp;
  const man = mp.value;
  const packSha = ldJsonSha(man);
  if (packSha !== pin.worldSha256) return ldFail('hash_mismatch', 'manifest.json', 'the world pack is ' + packSha + '; this build pins ' + pin.worldSha256);
  if (!man || man.format !== LD_PACK_FORMAT || man.format_version !== LD_FORMAT_VERSION) return ldFail('bad_format', 'manifest.json', 'manifest.json is not a ' + LD_PACK_FORMAT + ' v' + LD_FORMAT_VERSION + ' manifest');
  if (man.id !== w.id || man.version !== w.version) return ldFail('bad_chain', 'manifest.json', 'manifest.json is world ' + man.id + '@' + man.version + ', not ' + pin.world);
  const files = man.files && typeof man.files === 'object' ? man.files : {};
  for (const f of LD_PACK_FILES) {
    if (!files[f] || typeof files[f].sha256 !== 'string') return ldFail('bad_format', 'manifest.json', 'manifest.json does not list ' + f);
    const sha = ldTextSha(texts[f]);
    if (sha !== files[f].sha256) return ldFail('hash_mismatch', f, f + ' is ' + sha + '; manifest.json pins ' + files[f].sha256);
  }
  const o = man.projection && man.projection.origin;
  if (!o || !c.origin || o.lat !== c.origin.lat || o.lon !== c.origin.lon) {
    return ldFail('bad_chain', 'corridor.json', 'corridor.json and manifest.json name different projection origins');
  }

  // 4. Tables the engine can run.
  const dec = ldDecodeCorridor(c);
  if (!dec.ok) return dec;

  // 5. The pack's data (WP16): network and areas as the manifest pins them.
  const pack = ldDecodePack(pin, texts);
  if (!pack.ok) return pack;
  const lic = man.licence && typeof man.licence === 'object' ? man.licence : {};
  return {
    ok: true,
    map: Object.assign(dec.value, {
      name: name,
      draft: !!pin.draft,
      hand: c.hand,
      world: { id: w.id, version: w.version, sha256: packSha },
      route: routeSha,
      corridor: corridorSha,
      licence: { id: typeof lic.id === 'string' ? lic.id : null, attribution: typeof lic.attribution === 'string' ? lic.attribution : null },
      osmBase: man.source && typeof man.source.osmBase === 'string' ? man.source.osmBase : null,
      pack: { network: pack.world.network, areas: pack.world.areas },
    }),
  };
}

/**
 * Fetch and check the chain of map `name` (pinned by `pin`). Resolves to
 * { ok: true, map } or { ok: false, code, file, message }; never rejects.
 * opts.fetch replaces window.fetch (tests), opts.base the URL prefix.
 */
function loadMapWorld(name, pin, opts) {
  const o = opts || {};
  const fetchFn = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const elapsed = () => Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0) * 10) / 10;
  if (!fetchFn) return Promise.resolve(ldFail('fetch_failed', 'corridor.json', 'this page cannot fetch files'));
  const urls = ldUrls(name, pin, o.base == null ? './' : String(o.base));
  const names = Object.keys(urls);
  const fetchOne = (f) =>
    Promise.resolve()
      .then(() => fetchFn(urls[f]))
      .then((res) => {
        if (!res || !res.ok) return ldFail('fetch_failed', f, urls[f] + ': HTTP ' + (res ? res.status : '?'));
        return res.text().then((text) => ({ ok: true, text: text }));
      })
      .catch((e) => ldFail('fetch_failed', f, urls[f] + ': ' + (e && e.message ? e.message : e)));
  // A draft's chain files travel in its pin.
  const own = pin.files && typeof pin.files === 'object' ? pin.files : {};
  const one = (f) => (typeof own[f] === 'string' ? Promise.resolve({ ok: true, text: own[f] }) : fetchOne(f));
  return Promise.all(names.map(one)).then((got) => {
    const texts = {};
    for (let i = 0; i < names.length; i++) {
      // Report the first missing file in chain order.
      if (!got[i].ok) return Object.assign(got[i], { ms: elapsed() });
      texts[names[i]] = got[i].text;
    }
    let res;
    try {
      res = ldVerifyChain(name, pin, texts);
    } catch (e) {
      res = ldFail('bad_content', 'corridor.json', 'unreadable chain: ' + (e && e.message ? e.message : e));
    }
    if (res.ok) res.map.ms = elapsed();
    else res.ms = elapsed();
    return res;
  });
}

/**
 * Fetch and check the pack of open world `name` (WP20): no chain, the pack
 * alone, pinned by `pin.worldSha256` (the SHA-256 of its canonical manifest)
 * with its licence files and data as the manifest pins them. Resolves to
 * { ok: true, open: { name, world, licence, osmBase, ms } } or
 * { ok: false, code, file, message, ms }; never rejects. opts as loadMapWorld.
 */
function loadOpenWorld(name, pin, opts) {
  const o = opts || {};
  const fetchFn = o.fetch || (typeof fetch === 'function' ? fetch : null);
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const elapsed = () => Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0) * 10) / 10;
  if (!fetchFn) return Promise.resolve(Object.assign(ldFail('fetch_failed', 'manifest.json', 'this page cannot fetch files'), { ms: 0 }));
  const w = ldSplitName(pin.world);
  const dir = (o.base == null ? './' : String(o.base)) + 'worlds/' + w.id + '/' + w.version + '/';
  const names = ['manifest.json'].concat(LD_PACK_FILES, LD_DATA_FILES);
  const fetchOne = (f) =>
    Promise.resolve()
      .then(() => fetchFn(dir + f))
      .then((res) => {
        if (!res || !res.ok) return ldFail('fetch_failed', f, dir + f + ': HTTP ' + (res ? res.status : '?'));
        return res.text().then((text) => ({ ok: true, text: text }));
      })
      .catch((e) => ldFail('fetch_failed', f, dir + f + ': ' + (e && e.message ? e.message : e)));
  return Promise.all(names.map(fetchOne)).then((got) => {
    const texts = {};
    for (let i = 0; i < names.length; i++) {
      if (!got[i].ok) return Object.assign(got[i], { ms: elapsed() });
      texts[names[i]] = got[i].text;
    }
    return ldPreHashes(texts).then((hashes) => ldOpenChecked(name, pin, w, texts, hashes, elapsed));
  });
}

/** loadOpenWorld's checks once the files are in: the pinned manifest, then the pack. */
function ldOpenChecked(name, pin, w, texts, hashes, elapsed) {
  let res;
  try {
    const mp = ldParse(texts['manifest.json'], 'manifest.json');
    if (!mp.ok) return Object.assign(mp, { ms: elapsed() });
    const man = mp.value;
    const packSha = ldJsonSha(man);
    if (packSha !== pin.worldSha256) return Object.assign(ldFail('hash_mismatch', 'manifest.json', 'the world pack is ' + packSha + '; this build pins ' + pin.worldSha256), { ms: elapsed() });
    if (!man || man.id !== w.id || man.version !== w.version) return Object.assign(ldFail('bad_chain', 'manifest.json', 'manifest.json is world ' + (man ? man.id + '@' + man.version : '?') + ', not ' + pin.world), { ms: elapsed() });
    res = ldDecodePack(pin, texts, hashes);
    if (res.ok) {
      const lic = man.licence && typeof man.licence === 'object' ? man.licence : {};
      res = {
        ok: true,
        open: {
          name: name,
          world: res.world,
          sha256: packSha,
          licence: { id: typeof lic.id === 'string' ? lic.id : null, attribution: typeof lic.attribution === 'string' ? lic.attribution : null },
          osmBase: man.source && typeof man.source.osmBase === 'string' ? man.source.osmBase : null,
        },
      };
    }
  } catch (e) {
    res = ldFail('bad_content', 'manifest.json', 'unreadable pack: ' + (e && e.message ? e.message : e));
  }
  if (res.ok) res.open.ms = elapsed();
  else res.ms = elapsed();
  return res;
}

// --- Page furniture: the fail-closed overlay and the map-data credit --------

const LD_OVERLAY_ID = 'pd-world-load-error';
const LD_CREDIT_ID = 'pd-world-credit';

function ldEl(tag, style, text) {
  const n = document.createElement(tag);
  if (style) n.style.cssText = style;
  if (text != null) n.textContent = text;
  return n;
}

/**
 * Cover the page with a blocking notice: the map or open world did not load
 * and the engine will not build a road. `info` = { spec, code, file, message };
 * `actions` = { retry(), rural() }. Returns the element, or null without a
 * document.
 */
function ldShowOverlay(info, actions) {
  if (typeof document === 'undefined' || !document.body) return null;
  const old = document.getElementById(LD_OVERLAY_ID);
  if (old) old.remove();
  const root = ldEl('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;' +
    'background:rgba(16,18,22,0.94);color:#f2f2f2;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px;box-sizing:border-box');
  root.id = LD_OVERLAY_ID;
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', LD_OVERLAY_ID + '-title');
  const box = ldEl('div', 'max-width:560px;width:100%;background:#22262d;border:1px solid #3a404a;border-radius:10px;padding:22px 24px;box-shadow:0 10px 40px rgba(0,0,0,0.5)');
  const open = /^open:/.test(String(info.spec));
  const title = ldEl('div', 'font-size:19px;font-weight:600;margin-bottom:8px', open ? 'This open world could not be loaded' : 'This map world could not be loaded');
  title.id = LD_OVERLAY_ID + '-title';
  const what = ldEl('div', 'margin-bottom:12px;color:#c9ced6', open
    ? 'Prompt Drive drives an open world only on the exact pack this build pins, so it stopped before building any street.'
    : 'Prompt Drive drives a map world only on the exact files this build pins, so it stopped before building any road.');
  const spec = ldEl('div', 'font:13px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;background:#16191e;border-radius:6px;padding:10px 12px;margin-bottom:16px;white-space:pre-wrap;word-break:break-word');
  spec.textContent = info.spec + '\n' + info.code + (info.file ? ' (' + info.file + ')' : '') + ': ' + info.message;
  const btns = ldEl('div', 'display:flex;gap:10px;flex-wrap:wrap');
  const btn = (text, primary, fn) => {
    const b = ldEl('button', 'font:inherit;padding:8px 14px;border-radius:6px;cursor:pointer;border:1px solid ' + (primary ? '#5b8def' : '#4a505b') + ';background:' + (primary ? '#3d6fd6' : '#2c313a') + ';color:#fff', text);
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.disabled = true;
      fn();
    });
    return b;
  };
  btns.append(btn('Drive the rural road instead', true, actions.rural), btn('Try again', false, actions.retry));
  box.append(title, what, spec, btns);
  root.appendChild(box);
  // Keys and clicks stay here: the game must not start behind the notice.
  for (const type of ['keydown', 'keyup', 'keypress', 'mousedown', 'pointerdown', 'wheel']) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.appendChild(root);
  return root;
}

/**
 * Map-data credit in a corner while a map world runs (worlds-plan.md Q.7):
 * the splash credits the data, but it is hidden while driving. Top left: the
 * bottom corners hold the menu bars and the odometer and speedometer. It
 * lives in the engine's render panel (`#game-main`, a stacking context at
 * z-index 8) above the canvas and below the HUD bars (z-index 100) and the
 * pause and update screens; until that panel exists it waits in the body
 * just above it, and ldPlaceCredit() moves it in.
 */
function ldPlaceCredit() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(LD_CREDIT_ID);
  if (!el) return;
  const panel = document.getElementById('game-main');
  const parent = panel || document.body;
  if (!parent) return;
  el.style.zIndex = panel ? '50' : '9';
  if (el.parentElement !== parent) parent.appendChild(el);
}

function ldShowCredit(licence, draft) {
  if (typeof document === 'undefined' || !document.body || document.getElementById(LD_CREDIT_ID)) return null;
  const lic = licence || {};
  const osm = lic.id === 'ODbL-1.0' && /OpenStreetMap/.test(String(lic.attribution || ''));
  const root = ldEl('div', 'position:absolute;left:6px;top:4px;font:11px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'color:rgba(255,255,255,0.82);text-shadow:0 0 3px rgba(0,0,0,0.9);pointer-events:none;user-select:none');
  root.id = LD_CREDIT_ID;
  // A draft route is marked wherever the map credit shows.
  if (draft) {
    const tag = ldEl('span', 'display:inline-block;margin-right:6px;padding:0 4px;border-radius:3px;background:rgba(200,120,0,0.85);color:#fff;text-shadow:none;font-weight:600', 'DRAFT ROUTE, NOT PINNED');
    root.append(tag);
  }
  if (osm) {
    root.append('Map data © ');
    const a = ldEl('a', 'color:inherit;pointer-events:auto', 'OpenStreetMap contributors');
    a.href = 'https://www.openstreetmap.org/copyright';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    root.append(a, ' (ODbL)');
  } else {
    root.append('Map data: ' + (lic.attribution || 'see the world pack licence') + (lic.id ? ' (' + lic.id + ')' : ''));
  }
  document.body.appendChild(root);
  ldPlaceCredit();
  return root;
}


/* --- WorldPanel.js --- */
/**
 * World selection UI, injected into the game's settings sidebar as a
 * collapsible "world" section (worlds-plan.md WP7).
 *
 * Mirrors LanePanel: the React-rendered settings list mounts and unmounts as
 * the user opens and closes it, so the section is (re)injected by a
 * MutationObserver and copies the native collapsible markup.
 *
 * The section shows the world this page runs and stores another one for the
 * next load. A world is read once per load, so "Load world" stores it and
 * reloads. The seed, season and weather stay in the engine's scene menu: a
 * guided world takes its terrain from the seed but follows its own table, so
 * the road complexity setting has no effect on it.
 *
 * `wr` is the WorldRoads facade. Shares one scope with registry.js, store.js
 * and WorldRoads.js in world.js, so top-level names carry a WP_ / wp prefix.
 */

const WP_STYLE_ID = 'pd-world-style';
const WP_SECTION_ID = 'pd-world-section';
const WP_CONTENT_ID = 'pd-world-content';
const WP_CUSTOM = '__custom__';

const WP_CSS = `
#${WP_SECTION_ID}{background:#222;border-bottom:0.57px solid #111;cursor:pointer}
#${WP_SECTION_ID} .collapsible-cross{float:right}
#${WP_CONTENT_ID}{background:#1c1c1c;border-bottom:0.57px solid #111;
  font-family:Jura,system-ui,sans-serif;color:rgba(255,255,255,.7);
  padding:6px 10px 12px;display:none}
#${WP_CONTENT_ID}.open{display:block}
#${WP_CONTENT_ID} .pd-fam{color:#888;font-size:11px;letter-spacing:2px;
  text-transform:uppercase;margin:10px 0 4px}
#${WP_CONTENT_ID} .pd-wnow{font-size:13px;color:#eafffb;line-height:1.4}
#${WP_CONTENT_ID} .pd-wnow small{display:block;color:#8aa0a0;font-size:11px}
#${WP_CONTENT_ID} .pd-wrow{display:flex;align-items:center;justify-content:space-between;
  gap:8px;padding:4px 0;font-size:13px}
#${WP_CONTENT_ID} .pd-wrow.hidden{display:none}
#${WP_CONTENT_ID} select,#${WP_CONTENT_ID} input{flex:1 1 auto;min-width:0;max-width:62%;
  font:12px Jura,system-ui;background:#2a2a2a;color:#eafffb;border:1px solid #3a3a3a;
  border-radius:5px;padding:5px 6px}
#${WP_CONTENT_ID} input{max-width:none}
#${WP_CONTENT_ID} select:focus,#${WP_CONTENT_ID} input:focus{outline:none;border-color:#3ec6b5}
#${WP_CONTENT_ID} .pd-wbtns{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;
  border-top:1px solid #333;padding-top:10px}
#${WP_CONTENT_ID} .pd-wbtns button{flex:1 1 auto;font:600 12px Jura,system-ui;
  background:#2a2a2a;color:#cfe9e6;border:1px solid #3a3a3a;border-radius:5px;
  padding:7px 8px;cursor:pointer;letter-spacing:1px}
#${WP_CONTENT_ID} .pd-wbtns button:hover{border-color:#3ec6b5}
#${WP_CONTENT_ID} .pd-wbtns button.apply{background:#1d3a36;border-color:#3ec6b5;color:#eafffb}
#${WP_CONTENT_ID} .pd-wbtns button:disabled{opacity:.5;cursor:default}
#${WP_CONTENT_ID} .pd-wbtns button.hidden{display:none}
#${WP_CONTENT_ID} .pd-note{font-size:11px;color:#8aa0a0;margin-top:10px;line-height:1.4}
#${WP_CONTENT_ID} .pd-note b{color:#cfe9e6}
#${WP_CONTENT_ID} .pd-werr{font-size:11px;color:#ff9a8a;margin-top:6px;line-height:1.4}
`;

class WorldPanel {
  constructor(wr) {
    this.wr = wr;
    this.expanded = false;
    this.busy = false;
    this._injectStyle();
    this._buildSection();
    this._loadForm();
    this._scheduled = false;
    this._observer = new MutationObserver(() => this._schedule());
    this._observer.observe(document.body, { childList: true, subtree: true });
    this._tryInject();
    this._unsub = wr.subscribe(() => {
      this._loadForm();
      this._render();
    });
    // A map world's corridor arrives (or fails its check) after the panel is built.
    this._unsubMap = [wr.on('load', () => this._render()), wr.on('loadError', () => this._render())];
  }

  _injectStyle() {
    if (document.getElementById(WP_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = WP_STYLE_ID;
    s.textContent = WP_CSS;
    document.head.appendChild(s);
  }

  _schedule() {
    if (this._scheduled) return;
    this._scheduled = true;
    requestAnimationFrame(() => {
      this._scheduled = false;
      this._tryInject();
    });
  }

  _tryInject() {
    const list = document.querySelector('.settings-input-list');
    if (!list) return;
    if (list.contains(this.header) && list.contains(this.content)) return;
    list.appendChild(this.header);
    list.appendChild(this.content);
    this._render();
  }

  _buildSection() {
    this.header = wpEl('div', 'settings-input-row settings-input-list_section collapsible');
    this.header.id = WP_SECTION_ID;
    this.cross = wpEl('div', 'collapsible-cross', '+');
    this.header.append(wpEl('div', 'collapsible-title', 'world'), this.cross);
    this.header.addEventListener('click', () => this._toggle());

    this.content = wpEl('div');
    this.content.id = WP_CONTENT_ID;
    // Keys typed here must not reach the game (pause, camera, driving).
    for (const type of ['keydown', 'keyup', 'keypress']) {
      this.content.addEventListener(type, (e) => e.stopPropagation());
    }

    this.content.appendChild(wpEl('div', 'pd-fam', 'running now'));
    this.now = wpEl('div', 'pd-wnow');
    this.content.appendChild(this.now);

    this.content.appendChild(wpEl('div', 'pd-fam', 'next load'));
    const list = this.wr.list();

    this.kindRow = wpEl('label', 'pd-wrow');
    this.kindRow.appendChild(wpEl('span', null, 'Kind'));
    this.kindSel = wpEl('select');
    for (const k of list.kinds) {
      const o = wpEl('option', null, k.available ? k.label : k.label + ' (later)');
      o.value = k.kind;
      o.disabled = !k.available;
      this.kindSel.appendChild(o);
    }
    this.kindRow.appendChild(this.kindSel);

    this.testRow = wpEl('label', 'pd-wrow');
    this.testRow.appendChild(wpEl('span', null, 'Table'));
    this.testSel = wpEl('select');
    for (const t of list.tests) {
      const o = wpEl('option', null, t.spec.slice(5) + ' (' + t.nodes + ' nodes)');
      o.value = t.spec;
      o.title = t.label;
      this.testSel.appendChild(o);
    }
    const custom = wpEl('option', null, 'custom spec…');
    custom.value = WP_CUSTOM;
    this.testSel.appendChild(custom);
    this.testRow.appendChild(this.testSel);

    // Map worlds this build pins (WP15).
    this.mapRow = wpEl('label', 'pd-wrow');
    this.mapRow.appendChild(wpEl('span', null, 'Map'));
    this.mapSel = wpEl('select');
    for (const m of list.maps) {
      const o = wpEl('option', null, m.map);
      o.value = m.spec;
      o.title = m.label;
      this.mapSel.appendChild(o);
    }
    this.mapRow.appendChild(this.mapSel);
    // Packs an open world may drive (WP20, WP21).
    this.openRow = wpEl('label', 'pd-wrow');
    this.openRow.appendChild(wpEl('span', null, 'Pack'));
    this.openSel = wpEl('select');
    for (const p of list.open || []) {
      const o = wpEl('option', null, p.pack);
      o.value = p.spec;
      o.title = p.label;
      this.openSel.appendChild(o);
    }
    this.openRow.appendChild(this.openSel);

    this.specRow = wpEl('label', 'pd-wrow');
    this.specIn = wpEl('input');
    this.specIn.type = 'text';
    this.specIn.spellcheck = false;
    this.specIn.placeholder = 'test:seg:40x0,3x-1.13;lanes:20x1+1;hand:right';
    this.specRow.appendChild(this.specIn);

    // Traffic hand (WP11) of a synthetic or built-in test world; a custom
    // spec says it itself (;hand:right).
    this.handRow = wpEl('label', 'pd-wrow');
    this.handRow.appendChild(wpEl('span', null, 'Traffic'));
    this.handSel = wpEl('select');
    for (const [value, text] of [['left', 'left-hand'], ['right', 'right-hand']]) {
      const o = wpEl('option', null, text);
      o.value = value;
      this.handSel.appendChild(o);
    }
    this.handRow.appendChild(this.handSel);

    this.err = wpEl('div', 'pd-werr');
    this.content.append(this.kindRow, this.testRow, this.mapRow, this.openRow, this.specRow, this.handRow, this.err);

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    for (const ctl of [this.kindSel, this.testSel, this.mapSel, this.openSel, this.specIn, this.handSel]) {
      ctl.addEventListener('click', (e) => e.stopPropagation());
    }
    this.kindSel.addEventListener('change', () => this._render());
    this.testSel.addEventListener('change', () => this._render());
    this.mapSel.addEventListener('change', () => this._render());
    this.openSel.addEventListener('change', () => this._render());
    this.specIn.addEventListener('input', () => this._render());
    this.handSel.addEventListener('change', () => this._render());

    const btns = wpEl('div', 'pd-wbtns');
    this.loadBtn = wpEl('button', 'apply', 'Load world');
    this.loadBtn.addEventListener('click', stop(() => this._load()));
    this.ruralBtn = wpEl('button', null, 'Back to rural');
    this.ruralBtn.addEventListener('click', stop(() => this._rural()));
    // An open world resumes where the car was: this starts the next load at the pack's start.
    this.forgetBtn = wpEl('button', null, 'Forget position');
    this.forgetBtn.title = "Start the next load at the pack's start, with the odometer at 0";
    this.forgetBtn.addEventListener('click', stop(() => this._forget()));
    btns.append(this.loadBtn, this.ruralBtn, this.forgetBtn);
    this.content.appendChild(btns);

    this.note = wpEl('div', 'pd-note');
    this.content.appendChild(this.note);
    this._applyExpanded();
  }

  /** Put the stored world into the form. */
  _loadForm() {
    const cfg = this.wr.get();
    const spec = this.wr.spec() || 'rural';
    this.kindSel.value = cfg.kind;
    this.handSel.value = cfg.hand === 'right' ? 'right' : 'left';
    if (cfg.kind === 'test') {
      const builtin = cfg.test && !cfg.pose ? 'test:' + cfg.test : null;
      this.testSel.value = builtin || WP_CUSTOM;
      if (!builtin) this.specIn.value = spec;
    }
    if (cfg.kind === 'map') this.mapSel.value = spec;
    if (cfg.kind === 'open') this.openSel.value = spec;
  }

  /** The world the form describes: a spec string, or null with no input yet. */
  _formSpec() {
    const kind = this.kindSel.value;
    const hand = this._handShown() && this.handSel.value === 'right' ? ';hand:right' : '';
    if (kind === 'map') return this.mapSel.value || null;
    if (kind === 'open') return this.openSel.value || null;
    if (kind !== 'test') return kind + hand;
    if (this.testSel.value !== WP_CUSTOM) return this.testSel.value + hand;
    const text = this.specIn.value.trim();
    return text || null;
  }

  /** Whether the form offers a traffic hand: a synthetic world or a built-in test table. */
  _handShown() {
    const kind = this.kindSel.value;
    return kind === 'highway' || kind === 'suburban' || kind === 'urban' || (kind === 'test' && this.testSel.value !== WP_CUSTOM);
  }

  _load() {
    if (this.busy) return;
    const spec = this._formSpec();
    if (!spec) return;
    // A custom spec of the stored world keeps its pose (the form has no pose).
    const stored = this.wr.get();
    const keep = stored.pose && this.wr.spec() === spec ? Object.assign(this.wr.check(spec).value || {}, { pose: stored.pose }) : spec;
    const res = this.wr.set(keep);
    if (!res.ok) {
      this.err.textContent = res.code + ': ' + res.message;
      return;
    }
    this._reload();
  }

  _forget() {
    if (this.busy || !this.wr.openForget) return;
    this.wr.openForget();
    this.forgot = true;
    this._render();
  }

  _rural() {
    if (this.busy) return;
    this.wr.reset();
    this._reload();
  }

  _reload() {
    this.busy = true;
    this.loadBtn.disabled = true;
    this.ruralBtn.disabled = true;
    this.loadBtn.textContent = 'Loading…';
    this.wr.apply();
  }

  _toggle() {
    this.expanded = !this.expanded;
    this._applyExpanded();
  }

  _applyExpanded() {
    this.cross.textContent = this.expanded ? '−' : '+';
    this.content.classList.toggle('open', this.expanded);
  }

  _render() {
    if (!this.now) return;
    const a = this.wr.active();
    const bootErr = this.wr.error();
    const synth = this.wr.synth ? this.wr.synth() : null;
    const map = this.wr.map ? this.wr.map() : null;
    const open = this.wr.open ? this.wr.open() : null;
    const extras = [
      open && open.state === 'loading' ? 'loading its pack' : null,
      open && open.state === 'failed' ? 'NOT LOADED: ' + open.error.code + (open.error.file ? ' (' + open.error.file + ')' : '') : null,
      map && map.state === 'loading' ? 'loading its corridor' : null,
      map && map.state === 'failed' ? 'NOT LOADED: ' + map.error.code + (map.error.file ? ' (' + map.error.file + ')' : '') : null,
      synth ? 'laid out from seed ' + synth.seed : null,
      a.terrain ? a.terrain + ' terrain' : null,
      a.lanes ? 'own lanes' : null,
      a.deco ? 'own roadside' : null,
      a.hand === 'right' ? 'right-hand traffic' : null,
    ].filter(Boolean);
    this.now.innerHTML =
      wpEsc(a.guided ? a.spec : 'Rural (native road)') +
      '<small>' + wpEsc(a.guided ? a.label + (extras.length ? ' · ' + extras.join(', ') : '') : 'The engine plans the road from the seed') + '</small>';

    const kind = this.kindSel.value;
    const isTest = kind === 'test';
    const isCustom = isTest && this.testSel.value === WP_CUSTOM;
    this.testRow.classList.toggle('hidden', !isTest);
    this.mapRow.classList.toggle('hidden', kind !== 'map');
    this.openRow.classList.toggle('hidden', kind !== 'open');
    this.forgetBtn.classList.toggle('hidden', !open || open.state !== 'ready' || !!this.forgot);
    this.specRow.classList.toggle('hidden', !isCustom);
    this.handRow.classList.toggle('hidden', !this._handShown());

    const spec = this._formSpec();
    const res = spec ? this.wr.check(spec) : null;
    this.err.textContent = res && !res.ok ? res.code + ': ' + res.message : '';
    this.loadBtn.disabled = this.busy || !res || !res.ok;
    this.ruralBtn.disabled = this.busy || (!a.guided && this.wr.get().kind === 'rural');

    const stored = this.wr.spec() || 'rural';
    const notes = [];
    if (bootErr) notes.push('The address bar asked for <b>' + wpEsc(bootErr.spec) + '</b>, which was refused (' + wpEsc(bootErr.code) + ').');
    if (stored !== a.spec) notes.push('Stored for the next load: <b>' + wpEsc(stored) + '</b>.');
    const synthKind = kind === 'highway' || kind === 'suburban' || kind === 'urban' ? kind : synth ? synth.kind : null;
    if (synthKind === 'highway') notes.push('The highway is endless and lays its road out from the seed: the same seed always gives the same highway, another seed (scene menu) another one.');
    if (synthKind === 'suburban') notes.push('The suburb is endless and lays its road, houses and cul-de-sacs out from the seed: the same seed always gives the same streets, another seed (scene menu) another one.');
    if (synthKind === 'urban') notes.push('The city is endless and lays its blocks, street wall and cross streets out from the seed: the same seed always gives the same streets, another seed (scene menu) another one. Set the time of day to night to see the windows lit.');
    if (kind === 'map' || map) {
      notes.push('A map world follows a pinned route through OpenStreetMap data (map data © OpenStreetMap contributors, ODbL). ' +
        'It loads only when its files match this build exactly; the seed shapes the ground, not the route. Traffic keeps to the side the map drives on.');
    }
    if (kind === 'open' || open) {
      notes.push('An open world drives every street of an OpenStreetMap pack (map data © OpenStreetMap contributors, ODbL): ' +
        'turn wherever you like. A reload resumes where the car was, odometer included; <b>Forget position</b> starts the next load at the pack\'s start. ' +
        'The autopilot drives the town by itself, choosing its own turns. No traffic yet.');
    }
    if (this.forgot) notes.push('Position forgotten: the next load starts at the pack\'s start.');
    notes.push(
      'A world is read when the page loads: <b>Load world</b> stores it and reloads. ' +
        'Seed, season and weather stay in the scene menu; a guided world takes its terrain from the seed ' +
        'but follows its own road, so road complexity has no effect. Each world keeps its own saved progress.'
    );
    this.note.innerHTML = notes.join(' ');
  }

  dispose() {
    if (this._observer) this._observer.disconnect();
    if (this._unsub) this._unsub();
    if (this._unsubMap) this._unsubMap.forEach((fn) => fn());
    if (this.header) this.header.remove();
    if (this.content) this.content.remove();
  }
}

function wpEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function wpEsc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}


/* --- three.js --- */
// Resolve the three.js classes the scenery layer builds with (worlds-plan.md
// §4.9, WP8).
//
// The engine ships its own three.js (r144) with the exports mangled to one or
// two letters (Appendix C), and no global THREE. The engine hands its module
// object over at attach (`handles.THREE`). Each class is looked up by its real
// name first, then by the letter it has in the shipped bundle, then from a
// live object of that type in the scene, and accepted only if an instance
// behaves like the class (the `isMesh`-style flags r144 sets in constructors).
// A class that cannot be found leaves the scenery layer off; it never guesses.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

// In the shipped bundle Group is `r` and `G` is Object3D (which the engine
// uses for its own containers). The scenery root only needs add / remove, so
// a plain Object3D is accepted when no Group is found.
const SC_CANDIDATES = Object.freeze({
  Mesh: ['Mesh', 'B'],
  Group: ['Group', 'r', 'Object3D', 'G'],
  BufferGeometry: ['BufferGeometry', 'g'],
  BufferAttribute: ['BufferAttribute', 'f', 'Float32BufferAttribute', 'o'],
  Lambert: ['MeshLambertMaterial', 'D'],
});

function scTry(fn) {
  try {
    return fn() === true;
  } catch (_e) {
    return false;
  }
}

// Behavioural checks: construct a throwaway instance and look at its flags.
const SC_CHECKS = Object.freeze({
  Mesh: (C) => scTry(() => {
    const m = new C();
    return m.isMesh === true && m.type === 'Mesh' && typeof m.add === 'function';
  }),
  Group: (C) => scTry(() => {
    const g = new C();
    return g.isObject3D === true && (g.type === 'Group' || g.type === 'Object3D') && typeof g.add === 'function' && typeof g.remove === 'function';
  }),
  BufferGeometry: (C) => scTry(() => {
    const g = new C();
    const ok = g.isBufferGeometry === true && g.type === 'BufferGeometry' && typeof g.setAttribute === 'function' && typeof g.setIndex === 'function';
    if (typeof g.dispose === 'function') g.dispose();
    return ok;
  }),
  BufferAttribute: (C) => scTry(() => {
    const a = new C(new Float32Array(6), 3);
    return a.isBufferAttribute === true && a.itemSize === 3 && a.count === 2 && a.array instanceof Float32Array;
  }),
  Lambert: (C) => scTry(() => {
    const m = new C();
    const ok = m.isMeshLambertMaterial === true && 'vertexColors' in m;
    if (typeof m.dispose === 'function') m.dispose();
    return ok;
  }),
});

/** Constructors of live scene objects, as candidates of last resort. */
function scSceneCandidates(root) {
  const out = { Mesh: [], Group: [], BufferGeometry: [], BufferAttribute: [], Lambert: [] };
  if (!root || typeof root.traverse !== 'function') return out;
  const add = (key, C) => {
    if (typeof C === 'function' && out[key].indexOf(C) < 0 && out[key].length < 4) out[key].push(C);
  };
  try {
    root.traverse((o) => {
      if (!o) return;
      if (o.type === 'Mesh') add('Mesh', o.constructor);
      if (o.type === 'Group' || o.type === 'Object3D') add('Group', o.constructor);
      const g = o.geometry;
      if (g && g.type === 'BufferGeometry') add('BufferGeometry', g.constructor);
      const pos = g && g.attributes && g.attributes.position;
      if (pos && pos.isBufferAttribute && !pos.isInterleavedBufferAttribute) add('BufferAttribute', pos.constructor);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.isMeshLambertMaterial) add('Lambert', m.constructor);
    });
  } catch (_e) {
    /* a partial scan is fine */
  }
  return out;
}

/**
 * Resolve the scenery classes from the engine's three.js module object.
 * Returns { ok, classes: { Mesh, Group, BufferGeometry, BufferAttribute,
 * Lambert }, sources: { <class>: 'name' | 'letter' | 'scene' }, missing }.
 */
function scResolveThree(THREE, sceneRoot) {
  const classes = {};
  const sources = {};
  const missing = [];
  let scene = null;
  for (const key of Object.keys(SC_CANDIDATES)) {
    const names = SC_CANDIDATES[key];
    let found = null;
    if (THREE) {
      for (let i = 0; i < names.length && !found; i++) {
        let C = null;
        try {
          C = THREE[names[i]];
        } catch (_e) {
          C = null;
        }
        if (typeof C === 'function' && SC_CHECKS[key](C)) {
          found = C;
          sources[key] = names[i].length > 2 ? 'name' : 'letter';
        }
      }
    }
    if (!found) {
      if (!scene) scene = scSceneCandidates(sceneRoot);
      for (const C of scene[key]) {
        if (SC_CHECKS[key](C)) {
          found = C;
          sources[key] = 'scene';
          break;
        }
      }
    }
    if (found) classes[key] = found;
    else missing.push(key);
  }
  return { ok: missing.length === 0, classes: classes, sources: sources, missing: missing };
}


/* --- env.js --- */
// Environment binding of the scenery layer (worlds-plan.md §4.9, WP8).
//
// The engine lights its scene with standard three.js lights (sun, sky and
// ambient, the headlight spots) and standard scene fog, so a Lambert material
// with fog on is lit, darkened at night, caught by the headlights and fogged
// out like the engine's own meshes with no per-frame work. This file only
// reads that environment back, for state() and the WP8 acceptance checks.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

/** The scene an object hangs from, or null while it is detached. */
function scSceneOf(obj) {
  let o = obj;
  for (let i = 0; o && o.parent && i < 64; i++) o = o.parent;
  return o && o.isScene ? o : null;
}

function scRound(v, digits) {
  const f = Math.pow(10, digits);
  return typeof v === 'number' && isFinite(v) ? Math.round(v * f) / f : null;
}

function scHex(c) {
  try {
    return c && typeof c.getHexString === 'function' ? '#' + c.getHexString() : null;
  } catch (_e) {
    return null;
  }
}

/**
 * Fog and lights of a scene: { fog: { kind, near, far, density, colour } |
 * null, lights: [{ type, intensity, colour, distance }], ambient, sun, spots }.
 * ambient sums ambient and hemisphere intensities, sun is the brightest
 * directional light and spots counts the lit spot lights (the headlights).
 */
function scEnvState(scene) {
  if (!scene) return null;
  const out = { fog: null, lights: [], ambient: 0, sun: 0, spots: 0 };
  const f = scene.fog;
  if (f) {
    out.fog = {
      kind: f.isFogExp2 ? 'exp2' : 'linear',
      near: f.isFogExp2 ? null : scRound(f.near, 2),
      far: f.isFogExp2 ? null : scRound(f.far, 2),
      density: f.isFogExp2 ? scRound(f.density, 6) : null,
      colour: scHex(f.color),
    };
  }
  try {
    scene.traverseVisible((o) => {
      if (!o || !o.isLight) return;
      const intensity = scRound(o.intensity, 4) || 0;
      out.lights.push({ type: o.type, intensity: intensity, colour: scHex(o.color), distance: o.isSpotLight || o.isPointLight ? scRound(o.distance, 2) : null });
      if (o.isAmbientLight || o.isHemisphereLight) out.ambient += intensity;
      else if (o.isDirectionalLight) out.sun = Math.max(out.sun, intensity);
      else if (o.isSpotLight && intensity > 0) out.spots += 1;
    });
  } catch (_e) {
    /* report what was read */
  }
  out.ambient = scRound(out.ambient, 4);
  return out;
}


/* --- build-highway.js --- */
// Highway kit in the scenery layer (worlds-plan.md §4.9, WP10).
//
// The kit's geometry is pure (packages/world-plan/src/hwkit.js). This file is
// what it needs from the live engine:
//
//   scRoadMaterialOf(world)  the engine's road material (asphalt texture,
//                            lane-marking shader, lights and fog), found on a
//                            live road segment, so the hard shoulders, the
//                            median paving and the mirrored carriageway look
//                            like the road the car drives on
//   scGroundSampler(world)   ground height at (x, z): the near terrain the
//                            engine renders, else its heightmap (where the
//                            overpass ramps meet the ground)
//   scHighwayPieces(...)     the overpasses, gantries and noise walls of a
//                            chunk, from the seeded layout (createHighwayFeatures)
//
// and SC_HIGHWAY_LAYOUT, the streaming range of a highway world: longer chunks,
// two meshes each (kit and paving), at most six chunks in range, so the
// layer adds at most 12 draw calls.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

/** Streaming of a highway world: 20-node chunks, 120 m behind to 880 m ahead. */
const SC_HIGHWAY_LAYOUT = Object.freeze({ chunkNodes: 20, behind: 12, ahead: 88, buildsPerPass: 1 });

/**
 * The engine's road material: the material of a road segment mesh whose
 * geometry has the laneParam attribute (the marking shader reads it).
 * Returns { material, source } or { material: null, source: why }.
 */
function scRoadMaterialOf(world) {
  try {
    const rc = world && world.roadController;
    const segs = rc ? [].concat(rc.nearSegs || [], rc.farSegs || []) : [];
    for (const seg of segs) {
      const mesh = seg && seg.mesh;
      const g = mesh && mesh.geometry;
      const mat = mesh && mesh.material;
      if (mat && !Array.isArray(mat) && g && g.attributes && g.attributes.laneParam && g.attributes.uv) {
        return { material: mat, source: 'roadController' };
      }
    }
    return { material: null, source: rc ? 'no_road_segment' : 'no_road_controller' };
  } catch (e) {
    return { material: null, source: 'error: ' + (e && e.message ? e.message : e) };
  }
}

/** Ground height at world (x, z), or null: the near terrain, else the heightmap. */
function scGroundSampler(world) {
  return function scGroundAt(x, z) {
    try {
      if (world && typeof world.getNearGridHeightAt === 'function') {
        const h = world.getNearGridHeightAt(x, z);
        if (typeof h === 'number' && isFinite(h)) return h;
      }
      const hm = world && world.heightmap;
      if (hm && typeof hm.getXZ === 'function') {
        const h = hm.getXZ(x, z);
        if (typeof h === 'number' && isFinite(h)) return h;
      }
    } catch (_e) {
      /* no ground: the caller uses the road's height */
    }
    return null;
  };
}

/**
 * Pieces of the highway kit for the chunk that covers nodes start .. end
 * (frames from start to end, the last one closing the chunk): objects whose
 * node is in [start, end) and walls that touch it. features is a
 * createHighwayFeatures, or null for none.
 */
function scHighwayPieces(features, start, end) {
  if (!features) return { objects: [], walls: [] };
  const r = features.inRange(start, end);
  const objects = [];
  for (const k of r.overpasses) if (k < end) objects.push({ type: 'overpass', node: k });
  for (const g of r.gantries) if (g.node < end) objects.push({ type: 'gantry', node: g.node, far: g.far });
  return { objects: objects, walls: r.walls.map((w) => ({ side: w.side, from: w.from, to: w.to })) };
}


/* --- atlas.js --- */
// Facade atlas of the map scenery (worlds-plan.md §4.8, WP16): one canvas
// painted at runtime, so no image ships with the build.
//
// The layout is MK_ATLAS (packages/world-plan/src/mapkit/mesh.js): horizontal
// bands one storey high, each four 3 m bays wide, repeating along u. Walls are
// painted in light greys so the buildings' vertex colours tint them; glass,
// frames and shutters keep their own shades. A second canvas of the same
// layout is the emissive map: black, with the lit windows of MK_WINDOWS warm,
// so windows glow at night when the material's emissive intensity rises (no
// lights are added). The panes are MK_WINDOWS's (WP19), so the mesh builder
// counts the windows this atlas shows. Painting is seeded, so every load
// looks the same.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.



// three.js constants (r144).
const SC_REPEAT_WRAPPING = 1000;
const SC_CLAMP_WRAPPING = 1001;

function scAtlasRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paint the atlas. Returns { map, glow } (two canvases), or null without a
 * document or a 2D context.
 */
function scPaintAtlas(doc) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  const A = MK_ATLAS;
  const map = doc.createElement('canvas');
  const glow = doc.createElement('canvas');
  map.width = glow.width = A.width;
  map.height = glow.height = A.height;
  const g = map.getContext && map.getContext('2d');
  const e = glow.getContext && glow.getContext('2d');
  if (!g || !e) return null;
  const rnd = scAtlasRng(0x51ed16);
  e.fillStyle = '#000';
  e.fillRect(0, 0, A.width, A.height);
  const B = A.bands;
  const bay = A.width / A.bays;
  const wall = (y0, col) => {
    g.fillStyle = col;
    g.fillRect(0, y0, A.width, A.band);
    // A little grain, so a wall is not a flat colour.
    for (let i = 0; i < 260; i++) {
      const v = 200 + Math.floor(rnd() * 40);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.12)';
      g.fillRect(Math.floor(rnd() * A.width), y0 + Math.floor(rnd() * A.band), 2, 2);
    }
  };
  // A window at (x, y) of size w x h (canvas px, y down), lit at night when `on`.
  const pane = (x, y, w, h, on, opts) => {
    const o = opts || {};
    g.fillStyle = o.frame || '#f2f2f0';
    g.fillRect(x - 2, y - 2, w + 4, h + 4);
    const grad = g.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, o.glass || '#3c4a57');
    grad.addColorStop(1, o.glass2 || '#26303a');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    if (o.mullion !== false) {
      g.fillStyle = o.frame || '#f2f2f0';
      g.fillRect(x + w / 2 - 1, y, 2, h);
    }
    if (o.sill !== false) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x - 3, y + h + 2, w + 6, 2);
    }
    // A lit room: warm, a little brighter or dimmer from window to window.
    const warm = 200 + Math.floor(rnd() * 55);
    if (on) {
      e.fillStyle = 'rgb(255,' + warm + ',' + Math.floor(warm * 0.55) + ')';
      e.fillRect(x, y, w, h);
    }
  };
  const shutters = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x - 12, y - 1, 9, h + 2);
    g.fillRect(x + w + 3, y - 1, 9, h + 2);
  };
  const rows = (band) => band * A.band;
  // Every pane of a band (MK_WINDOWS), lit as listed there.
  const panes = (band, y0, opts) => {
    const W = MK_WINDOWS[band];
    W.panes.forEach((p, i) => pane(p[0], y0 + p[1], p[2], p[3], W.lit[i] === 1, opts));
  };

  // Plaster, one window per bay.
  let y = rows(B.plasterA);
  wall(y, '#ececea');
  panes(B.plasterA, y);
  // Plaster, two narrower windows per bay.
  y = rows(B.plasterB);
  wall(y, '#e9e8e4');
  panes(B.plasterB, y);
  // Old town: tall windows with shutters.
  y = rows(B.oldTown);
  wall(y, '#efebe2');
  panes(B.oldTown, y);
  MK_WINDOWS[B.oldTown].panes.forEach((p, b) => shutters(p[0], y + p[1], p[2], p[3], b % 2 ? '#5d6e4a' : '#6b5440'));
  // Brick with windows.
  y = rows(B.brick);
  g.fillStyle = '#b8b2ac';
  g.fillRect(0, y, A.width, A.band);
  g.fillStyle = 'rgba(70,40,30,0.35)';
  for (let r = 0; r < A.band; r += 6) {
    g.fillRect(0, y + r, A.width, 1);
    for (let x = (r / 6) % 2 ? 0 : 8; x < A.width; x += 16) g.fillRect(x, y + r, 1, 6);
  }
  panes(B.brick, y, { frame: '#e8e4dc' });
  // Shop front: a fascia, then glass to the pavement.
  y = rows(B.shop);
  wall(y, '#e6e4e0');
  g.fillStyle = '#3a3f46';
  g.fillRect(0, y + 6, A.width, 8);
  panes(B.shop, y, { mullion: true, sill: false, glass: '#4a5a66', glass2: '#2d3843' });
  // Office: ribbon windows.
  y = rows(B.office);
  wall(y, '#e4e6e8');
  panes(B.office, y, { mullion: false, sill: false, frame: '#9aa3ab', glass: '#506676', glass2: '#34485a' });
  // Industrial cladding: ribs and a few high windows.
  y = rows(B.industrial);
  wall(y, '#e2e4e6');
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (let x = 0; x < A.width; x += 8) g.fillRect(x, y, 2, A.band);
  panes(B.industrial, y, { mullion: false, sill: false });
  // House: smaller windows, more wall.
  y = rows(B.house);
  wall(y, '#efeeea');
  panes(B.house, y);
  MK_WINDOWS[B.house].panes.forEach((p, b) => {
    if (b % 2 === 0) shutters(p[0], y + p[1], p[2], p[3], '#7a5a3e');
  });
  // Ground floor with a door (in the bay MK_WINDOWS leaves without a pane).
  y = rows(B.door);
  wall(y, '#e8e6e1');
  g.fillStyle = '#5a4130';
  g.fillRect(bay + 44, y + 14, 40, A.band - 18);
  g.fillStyle = 'rgba(255,255,255,0.15)';
  g.fillRect(bay + 48, y + 18, 32, 14);
  panes(B.door, y);
  // Plain wall (plinths, gables).
  y = rows(B.plain);
  wall(y, '#e6e5e1');
  // Roof tiles (tinted red or grey by the vertex colour).
  y = rows(B.tiles);
  g.fillStyle = '#d8d6d4';
  g.fillRect(0, y, A.width, A.band);
  for (let r = 0; r < A.band; r += 8) {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(0, y + r + 6, A.width, 2);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = (r / 8) % 2 ? 0 : 10; x < A.width; x += 20) g.fillRect(x, y + r, 1, 8);
  }
  // White: surfaces that take only their vertex colour.
  y = rows(B.white);
  g.fillStyle = '#ffffff';
  g.fillRect(0, y, A.width, A.band);
  // Church: stone, tall arched windows.
  y = rows(B.church);
  wall(y, '#e4dfd4');
  const church = MK_WINDOWS[B.church];
  for (let b = 0; b < church.panes.length; b++) {
    const p = church.panes[b];
    const x = p[0];
    pane(x, y + p[1], p[2], p[3], church.lit[b] === 1, { mullion: false, sill: false, glass: '#3e4c63', glass2: '#2a3448' });
    g.fillStyle = '#e4dfd4';
    g.beginPath();
    g.arc(x + 16, y + 14, 16, Math.PI, 0);
    g.fill();
    g.fillStyle = '#3e4c63';
    g.beginPath();
    g.arc(x + 16, y + 14, 14, Math.PI, 0);
    g.fill();
  }
  // Garages: wide doors.
  y = rows(B.garage);
  wall(y, '#e2e1de');
  for (let b = 0; b < A.bays; b++) {
    g.fillStyle = '#9a9c9e';
    g.fillRect(b * bay + 14, y + 14, 100, A.band - 18);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let r = 18; r < A.band - 4; r += 6) g.fillRect(b * bay + 14, y + r, 100, 1);
  }
  return { map: map, glow: glow };
}

/**
 * A texture class (constructor taking an image): CanvasTexture or Texture by
 * name, else an export whose instances are textures holding the image, else
 * the class of a texture already in the scene (`Texture` is not exported by
 * the engine's bundle, Appendix C). null when none is found.
 */
function scTextureClass(THREE, sceneRoot, probe) {
  const ok = (C) => {
    try {
      const t = new C(probe);
      const good = t && t.isTexture === true && t.image === probe && !t.isDataTexture && !t.isCubeTexture && !t.isVideoTexture && !t.isCompressedTexture && !t.isDepthTexture;
      if (t && typeof t.dispose === 'function') t.dispose();
      return good;
    } catch (_e) {
      return false;
    }
  };
  if (THREE) {
    for (const name of ['CanvasTexture', 'Texture']) {
      if (typeof THREE[name] === 'function' && ok(THREE[name])) return THREE[name];
    }
    for (const key of Object.keys(THREE)) {
      const C = THREE[key];
      if (typeof C === 'function' && C.prototype && C.prototype.isTexture && ok(C)) return C;
    }
  }
  let found = null;
  if (sceneRoot && typeof sceneRoot.traverse === 'function') {
    try {
      sceneRoot.traverse((o) => {
        if (found || !o) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          const t = m && m.map;
          if (!found && t && t.isTexture && typeof t.constructor === 'function' && ok(t.constructor)) found = t.constructor;
        }
      });
    } catch (_e) {
      /* none */
    }
  }
  return found;
}

/** A texture the engine already shows (any material's map in the scene), or null. */
function scSceneTexture(sceneRoot) {
  let found = null;
  if (!sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
  try {
    sceneRoot.traverse((o) => {
      if (found || !o || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!found && m && m.map && m.map.isTexture) found = m.map;
      }
    });
  } catch (_e) {
    return null;
  }
  return found;
}

/**
 * The atlas as two textures { map, emissiveMap, encoding }, or null (no
 * document, no canvas or no texture class). `like` is an engine texture whose
 * colour encoding the atlas copies, so it matches the engine's other maps.
 */
function scAtlasTextures(THREE, sceneRoot, like) {
  if (typeof document === 'undefined') return null;
  const painted = scPaintAtlas(document);
  if (!painted) return null;
  const Tex = scTextureClass(THREE, sceneRoot, painted.map);
  if (!Tex) return null;
  const make = (canvas) => {
    const t = new Tex(canvas);
    t.image = canvas;
    t.wrapS = SC_REPEAT_WRAPPING;
    t.wrapT = SC_CLAMP_WRAPPING;
    t.anisotropy = 4;
    if (like && typeof like.encoding === 'number') t.encoding = like.encoding;
    t.needsUpdate = true;
    return t;
  };
  return { map: make(painted.map), emissiveMap: make(painted.glow), encoding: like && typeof like.encoding === 'number' ? like.encoding : null };
}


/* --- source-osm.js --- */
// OpenStreetMap source of the map scenery (worlds-plan.md §4.8, WP16).
//
// A map world's pack (network.json, areas.json, checked by loader.js) holds
// the buildings and streets round the route. Once the chain has loaded, this
// file plans them once along the road the engine is about to build: the
// corridor's steer table replayed from its start pose (mapkit/plan.js
// mkCorridor; WP15 matched the live road to it exactly), with the stamped
// half-widths and the street kit's pavement of every node's decoration zone.
// The plan (mkPlanMap) keeps, shrinks or drops each building by the clearance
// rule, cuts the side streets where they meet the road, finds their junction
// mouths and the kerb gaps they need, rounds the mouths' corners with kerb
// returns (SC_MAP_RETURN, down to SC_MAP_RETURN_MIN where the larger arcs do
// not fit; a corner none fits stays square, its pavement paved up to the
// street's edge where it can be) and sorts everything into chunks
// of SC_MAP_CHUNK nodes, which the map layer (build-buildings.js) streams.
//
// The corridor runs on past the end of the route, straight, until it has
// left the pack's data by SC_MAP_REACH metres, so the run-out is cleared like
// the rest of the road.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.






/** Nodes per chunk of the map layer. */
const SC_MAP_CHUNK = 16;
/** Metres past the pack's data the corridor runs before the plan stops. */
const SC_MAP_REACH = Math.max(MK_LIMITS.buildingRange, MK_LIMITS.streetRange) + 50;
/** Run-out nodes the plan follows at most (100 km would be absurd; 20 km is plenty). */
const SC_MAP_RUNOUT_MAX = 2000;
/**
 * Kerb return radius (m) at the side streets' mouths, and the smallest the
 * plan steps down to (by MK_LIMITS.returnLadder) where a larger arc would
 * reach another street, its sidewalk or another corner (worlds-plan V.10).
 */
const SC_MAP_RETURN = 6;
const SC_MAP_RETURN_MIN = 2.5;

function scNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** Bounding box (m) of a decoded pack's buildings and edges, or null. */
function scPackBox(pack) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  const take = (flat) => {
    if (!Array.isArray(flat)) return;
    for (let i = 0; i + 1 < flat.length; i += 2) {
      const x = flat[i];
      const z = flat[i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  };
  const areas = pack && pack.areas;
  const network = pack && pack.network;
  for (const b of (areas && areas.buildings) || []) take(b && b.outer);
  for (const e of (network && network.edges) || []) take(e && e.geom);
  if (x0 === Infinity) return null;
  return { x0: x0 / 10, z0: z0 / 10, x1: x1 / 10, z1: z1 / 10 };
}

/**
 * Plan the map scenery of a loaded map world. `rt` is the runtime the loader
 * resolved (loader.js: table, stamps, decoCompiled, pose0, routeEndNode,
 * edges, pack). Returns the source the map layer reads:
 *
 *   plan            mkPlanMap's result
 *   corridor        the replayed road (mkCorridor)
 *   chunkNodes      SC_MAP_CHUNK
 *   ms              planning time
 *   gapAt(side, k)  true when the kerb on that side (-1 the driver's left,
 *                   +1 right) has a side street's mouth at fractional node k
 *   chunk(c)        { buildings, streets, k1 } of chunk c (plan indices), or null
 *   wanted(k, ahead, behind), items(c), findBuilding(id)
 *                   the map layer's contract (build-buildings.js)
 *   state()         counts for WorldRoads.scenery.state().map
 *
 * Returns null when the runtime has no pack data.
 */
function createMapSource(rt) {
  if (!rt || !rt.pack || !rt.pose0 || !Array.isArray(rt.table)) return null;
  const t0 = scNow();
  const box = scPackBox(rt.pack);
  const table = rt.table;
  const routeEnd = Number.isInteger(rt.routeEndNode) ? rt.routeEndNode : table.length;
  const reach = SC_MAP_REACH;
  const outside = (x, z) => !box || x < box.x0 - reach || x > box.x1 + reach || z < box.z0 - reach || z > box.z1 + reach;
  const profileAt = (k) => {
    const d = rt.decoCompiled ? decoAt(rt.decoCompiled, k) : null;
    return d ? d.name : null;
  };
  const cor = mkCorridor({
    pose0: rt.pose0,
    steerAt: (k) => (k < table.length ? table[k] : 0),
    widthAt: (k) => {
      const s = rt.stamps ? stampAt(rt.stamps, k) : null;
      return s ? s.w : 3;
    },
    outerAt: (k) => {
      const kit = kitForProfile(rt.decoCompiled ? decoAt(rt.decoCompiled, k) : null);
      return kit && kit.kerb ? kitOuter(kit) : 0;
    },
    profileAt: profileAt,
    nodes: routeEnd + SC_MAP_RUNOUT_MAX,
    stop: (k, x, z) => k > routeEnd && outside(x, z),
  });
  const skip = new Set((rt.edges || []).map((e) => e.id));
  const plan = mkPlanMap(rt.pack, cor, { skipEdges: skip, chunkNodes: SC_MAP_CHUNK, kerbReturn: SC_MAP_RETURN, kerbReturnMin: SC_MAP_RETURN_MIN });
  const ms = Math.round((scNow() - t0) * 10) / 10;
  let cMin = Infinity;
  let cMax = -Infinity;
  for (const c of plan.chunks.keys()) {
    if (c < cMin) cMin = c;
    if (c > cMax) cMax = c;
  }
  return {
    plan: plan,
    corridor: cor,
    chunkNodes: SC_MAP_CHUNK,
    ms: ms,
    version: MK_PLAN_VERSION,
    gapAt(side, k) {
      return mkInGap(side < 0 ? plan.gaps.left : plan.gaps.right, k);
    },
    chunk(c) {
      return plan.chunks.get(c) || null;
    },
    /** Chunks in range of the car at node k (the map layer's contract). */
    wanted(k, ahead, behind) {
      const out = [];
      for (const [c, rec] of plan.chunks) {
        if (c * SC_MAP_CHUNK > k + ahead || rec.k1 < k - behind) continue;
        out.push(c);
      }
      return out;
    },
    /** Buildings and streets of chunk c (the map layer's contract), or null. */
    items(c) {
      const rec = plan.chunks.get(c);
      if (!rec) return null;
      return { buildings: rec.buildings.map((i) => plan.buildings[i]), streets: rec.streets.map((i) => plan.streets[i]), k1: rec.k1 };
    },
    /** The planned building with OSM id `id` and its chunk { b, c }, or null. */
    findBuilding(id) {
      const i = plan.buildings.findIndex((b) => b.id === id);
      if (i < 0) return null;
      let c = null;
      for (const [cc, rec] of plan.chunks) if (rec.buildings.indexOf(i) >= 0) c = cc;
      return { b: plan.buildings[i], c };
    },
    chunkRange() {
      return cMin === Infinity ? null : [cMin, cMax];
    },
    state() {
      const s = plan.stats;
      return {
        version: MK_PLAN_VERSION,
        planMs: ms,
        corridorNodes: cor.nodes,
        chunkNodes: SC_MAP_CHUNK,
        chunks: plan.chunks.size,
        buildings: { near: s.near, kept: s.kept, shrunk: s.shrunk, dropped: s.dropped, droppedCourtyard: s.droppedCourtyard },
        streets: { streets: s.streets, pieces: s.pieces, walks: s.walks, mouths: s.mouths },
        gaps: { left: plan.gaps.left.length, right: plan.gaps.right.length },
        returns: {
          corners: s.returns || 0,
          square: Object.assign({}, s.square || {}),
          paved: s.paved || 0,
          unpaved: Object.assign({}, s.unpaved || {}),
          radius: SC_MAP_RETURN,
          radiusMin: SC_MAP_RETURN_MIN,
        },
        violations: s.violations,
      };
    },
  };
}


/* --- source-suburb.js --- */
// Suburb source of the map layer (worlds-plan.md §4.10, WP18): the detached
// houses and cul-de-sacs beside a suburban world's collector.
//
// The suburb plan (packages/world-plan/src/suburb/plan.js) works in its own
// frame, node 0 at the origin heading +z, chunk by chunk from the seed and
// the collector's steers. The live road is the same road (the same
// recurrence, the same steers) from wherever the engine put node 0, so one
// rigid motion maps the plan onto it: `align(node)` takes it from the first
// live node the facade sees after the engine starts a road. Chunks are then
// moved into world coordinates once, as they are planned, and kept until the
// car has left them SC_SUBURB_KEEP nodes behind (prune).
//
// The facade plans a chunk when the engine creates its nodes (planTo), which
// is the midline's horizon, well ahead of the terrain the engine decorates:
// every footprint and cul-de-sac is in the clear raster before a tree could
// stand in it (onChunk), and in the paving index before grass could grow on
// it (pavedAt). The map layer (build-buildings.js) streams the same chunks
// round the car (wanted, items), and the kerb kit cuts each cul-de-sac's
// mouth (gapAt).
//
// An urban world (WP19) uses the same source with its own plan
// (createUrbanSource, source-urban.js): opts.plan is the plan, and a chunk's
// cross streets come as paving capsules (`paves`) instead of a cul-de-sac's
// axis.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.



/** Grass keeps this far off a cul-de-sac's paving (m): a blade lands up to half a metre from its vertex. */
const SC_SUBURB_PAVE_PAD = 0.75;
/** Cells of the paving index (m). */
const SC_SUBURB_PAVE_CELL = 64;
/** Chunks the car has left this many nodes behind are forgotten. */
const SC_SUBURB_KEEP = 300;

function scSuburbNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

function scSuburbWrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/**
 * Suburb source for a seed. opts: { seed, steerAt(k), widthAt(k), outerAt(k)
 * } as createSuburbPlan, plus onChunk(c, chunk) called once per chunk as it
 * is moved into world coordinates (the facade marks its footprints in the
 * clear raster), and optionally plan (another plan with the suburb plan's
 * chunk / hash / gapAt / poseAt, such as the urban plan) and kind (its name
 * in state()). Returns the source the map layer and the facade read:
 *
 *   plan               the suburb plan (its own frame)
 *   chunkNodes         nodes per chunk
 *   align(node)        take the plan's placement from a live node (once)
 *   aligned()          true once placed
 *   unalign()          the engine starts another road: forget the placement
 *                      and every chunk
 *   planTo(k, from)    plan every chunk up to the one holding node k, from
 *                      the chunk holding node `from` on (the first call)
 *   prune(k)           forget chunks the car at node k has left behind
 *   gapAt(side, k)     a cul-de-sac's mouth at fractional node k on that side
 *   pavedAt(x, z)      world (x, z) lies on (or SC_SUBURB_PAVE_PAD from) a
 *                      cul-de-sac's street, sidewalk or turning circle
 *   wanted(k, ahead, behind)  chunks in range of the car at node k
 *   items(c)           { buildings, streets, k1 } of chunk c in world
 *                      coordinates, or null
 *   findBuilding(id)   { b, c } of a planned building, or null
 *   hashes(from, to)   chunk hashes of the plan (its own frame)
 *   state()            counts for WorldRoads.scenery.state().map
 */
function createSuburbSource(opts) {
  const o = opts || {};
  const plan = o.plan || createSuburbPlan(o);
  const kind = typeof o.kind === 'string' ? o.kind : 'suburb';
  const version = typeof plan.version === 'number' ? plan.version : SUBURB_PLAN_VERSION;
  const cn = plan.chunkNodes;
  // A chunk's k1 is at most this many nodes past its first node (the
  // suburb's: its window's end, 80 nodes on; the urban plan says its own).
  const reach = typeof plan.reach === 'number' && plan.reach > 0 ? plan.reach : 80;
  const S = SUBURB_RULES.stubs;
  const onChunk = typeof o.onChunk === 'function' ? o.onChunk : null;
  // world = W + R(theta) (local - L)
  let T = null;
  // c -> chunk in world coordinates.
  const chunks = new Map();
  // Paving index: cell key -> shapes { c, px, pz, qx, qz, r1, bx, bz, r2 }.
  const pave = new Map();
  let first = null;
  let last = -1;
  const stats = { aligned: 0, planned: 0, pruned: 0, planMs: 0, maxPlanMs: 0, violations: 0, houses: 0, stubs: 0, buildings: 0, streets: 0 };

  const key = (ix, iz) => (ix + 1048576) * 2097152 + (iz + 1048576);

  function toWorld(x, z) {
    const dx = x - T.lx;
    const dz = z - T.lz;
    return [T.wx + T.ca * dx - T.sa * dz, T.wz + T.sa * dx + T.ca * dz];
  }

  /** A flat [x, z, (extra...)] list moved into world coordinates. */
  function moved(list, stride) {
    const out = list.slice();
    for (let i = 0; i + 1 < out.length; i += stride) {
      const p = toWorld(list[i], list[i + 1]);
      out[i] = p[0];
      out[i + 1] = p[1];
    }
    return out;
  }

  function movedBuilding(b) {
    return Object.assign({}, b, {
      outer: moved(b.outer, 2),
      holes: (b.holes || []).map((h) => moved(h, 2)),
      tris: moved(b.tris, 2),
      form: Object.assign({}, b.form),
    });
  }

  function movedStreet(st) {
    return Object.assign({}, st, {
      pieces: st.pieces.map((p) => ({ left: moved(p.left, 3), right: moved(p.right, 3), mouths: p.mouths.map((m) => Object.assign({}, m)) })),
      walks: st.walks.map((w) => ({ side: w.side, left: moved(w.left, 3), right: moved(w.right, 3) })),
    });
  }

  function addPave(shape) {
    const r = Math.max(shape.r1, shape.r2) + SC_SUBURB_PAVE_PAD;
    const x0 = Math.floor((Math.min(shape.px, shape.qx, shape.bx) - r) / SC_SUBURB_PAVE_CELL);
    const x1 = Math.floor((Math.max(shape.px, shape.qx, shape.bx) + r) / SC_SUBURB_PAVE_CELL);
    const z0 = Math.floor((Math.min(shape.pz, shape.qz, shape.bz) - r) / SC_SUBURB_PAVE_CELL);
    const z1 = Math.floor((Math.max(shape.pz, shape.qz, shape.bz) + r) / SC_SUBURB_PAVE_CELL);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const k = key(i, j);
        let list = pave.get(k);
        if (!list) pave.set(k, (list = []));
        list.push(shape);
      }
    }
  }

  /** Plan chunk c and move it into world coordinates (once). */
  function place(c) {
    if (chunks.has(c)) return chunks.get(c);
    const t0 = scSuburbNow();
    const ch = plan.chunk(c);
    if (!ch) return null;
    const rec = {
      c,
      k0: ch.k0,
      k1: ch.k1,
      buildings: ch.buildings.map(movedBuilding),
      streets: ch.streets.map(movedStreet),
      stub: null,
      // Urban cross streets as paving capsules (world coordinates).
      paves: [],
      houses: ch.stats.houses || 0,
      violations: ch.stats.violations,
    };
    // Urban cross streets: one capsule each, from the road's edge to the far end.
    for (const pv of ch.paves || []) {
      const P = toWorld(pv.px, pv.pz);
      const Q = toWorld(pv.qx, pv.qz);
      const shape = { c, px: P[0], pz: P[1], qx: Q[0], qz: Q[1], r1: pv.r, bx: Q[0], bz: Q[1], r2: 0 };
      rec.paves.push(shape);
      addPave(shape);
      stats.streets += 1;
    }
    if (ch.axis) {
      // The cul-de-sac's paving as two shapes: the street with its sidewalks
      // (from the collector's centre to the turning circle) and the circle.
      const ax = ch.axis;
      const P = toWorld(ax.px, ax.pz);
      const Q = toWorld(ax.cx, ax.cz);
      const B = toWorld(ax.bx, ax.bz);
      rec.stub = { c, px: P[0], pz: P[1], qx: Q[0], qz: Q[1], r1: S.halfWidth + S.walk, bx: B[0], bz: B[1], r2: S.bulb + S.walk };
      addPave(rec.stub);
      stats.stubs += 1;
    }
    chunks.set(c, rec);
    stats.planned += 1;
    stats.houses += rec.houses;
    stats.buildings += rec.buildings.length;
    stats.violations += rec.violations;
    const ms = scSuburbNow() - t0;
    stats.planMs += ms;
    if (ms > stats.maxPlanMs) stats.maxPlanMs = Math.round(ms * 100) / 100;
    if (onChunk) {
      try {
        onChunk(c, rec);
      } catch (e) {
        console.error('WorldRoads: suburb chunk ' + c + ' not marked', e);
      }
    }
    return rec;
  }

  function segDist(ax, az, bx, bz, x, z) {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(ax + t * dx - x, az + t * dz - z);
  }

  return {
    plan,
    kind,
    chunkNodes: cn,
    version,
    seed: plan.seed,
    align(node) {
      if (T || !node || !node.p || !Number.isInteger(node.i) || node.i < 0) return false;
      const wx = node.p.x;
      const wz = node.p.z;
      if (!isFinite(wx) || !isFinite(wz) || !isFinite(node.a)) return false;
      const l = plan.poseAt(node.i);
      const th = scSuburbWrap(node.a - l.a);
      T = { ca: Math.cos(th), sa: Math.sin(th), lx: l.x, lz: l.z, wx, wz, node: node.i, theta: th };
      stats.aligned += 1;
      return true;
    },
    aligned: () => !!T,
    unalign() {
      T = null;
      chunks.clear();
      pave.clear();
      first = null;
      last = -1;
    },
    planTo(k, from) {
      if (!T || !(k >= 0)) return 0;
      if (first === null) {
        first = Math.max(0, Math.floor(Math.max(0, from) / cn));
        last = first - 1;
      }
      const target = Math.floor(k / cn);
      let n = 0;
      while (last < target) {
        last += 1;
        if (place(last)) n += 1;
      }
      return n;
    },
    prune(k) {
      if (!(k >= 0)) return 0;
      let removed = 0;
      for (const [c, rec] of chunks) {
        if (rec.k1 >= k - SC_SUBURB_KEEP) continue;
        chunks.delete(c);
        removed += 1;
      }
      if (removed) {
        for (const [kk, list] of pave) {
          const keep = list.filter((s) => chunks.has(s.c));
          if (keep.length) pave.set(kk, keep);
          else pave.delete(kk);
        }
        stats.pruned += removed;
      }
      return removed;
    },
    gapAt: (side, k) => plan.gapAt(side, k),
    pavedAt(x, z) {
      if (!pave.size) return false;
      const list = pave.get(key(Math.floor(x / SC_SUBURB_PAVE_CELL), Math.floor(z / SC_SUBURB_PAVE_CELL)));
      if (!list) return false;
      for (const s of list) {
        if (segDist(s.px, s.pz, s.qx, s.qz, x, z) <= s.r1 + SC_SUBURB_PAVE_PAD) return true;
        if (Math.hypot(s.bx - x, s.bz - z) <= s.r2 + SC_SUBURB_PAVE_PAD) return true;
      }
      return false;
    },
    wanted(k, ahead, behind) {
      if (!T) return [];
      const out = [];
      // A chunk's k1 is at most `reach` nodes past its start.
      // Chunks before the first planned one were never cleared of trees: left out.
      if (first === null) return out;
      const c0 = Math.max(first, Math.floor((k - behind - reach - cn) / cn));
      const c1 = Math.floor((k + ahead) / cn);
      for (let c = c0; c <= c1; c++) {
        // Planned already when the engine created its nodes; planned now otherwise.
        const rec = chunks.get(c) || place(c);
        if (!rec || rec.k1 < k - behind) continue;
        if (rec.buildings.length || rec.streets.length) out.push(c);
      }
      return out;
    },
    items(c) {
      const rec = chunks.get(c);
      return rec ? { buildings: rec.buildings, streets: rec.streets, k1: rec.k1 } : null;
    },
    findBuilding(id) {
      for (const [c, rec] of chunks) {
        const b = rec.buildings.find((x) => x.id === id);
        if (b) return { b, c };
      }
      return null;
    },
    hashes(from, to) {
      const out = [];
      for (let c = from; c <= to; c++) out.push(plan.hash(c));
      return out;
    },
    state() {
      let buildings = 0;
      let streets = 0;
      let violations = 0;
      for (const rec of chunks.values()) {
        buildings += rec.buildings.length;
        streets += rec.streets.length;
        violations += rec.violations;
      }
      return {
        kind,
        version,
        seed: plan.seed,
        chunkNodes: cn,
        aligned: T ? { node: T.node, theta: T.theta } : null,
        planned: first === null ? null : { from: first, to: last },
        chunks: chunks.size,
        buildings: { kept: buildings },
        streets: { streets },
        planMs: Math.round(stats.planMs * 10) / 10,
        maxPlanMs: stats.maxPlanMs,
        totals: { chunks: stats.planned, buildings: stats.buildings, houses: stats.houses, stubs: stats.stubs, streets: stats.streets, pruned: stats.pruned, violations: stats.violations },
        // Kept footprints closer to the road than the clearance rule, in the chunks held.
        violations,
      };
    },
  };
}


/* --- source-urban.js --- */
// Urban source of the map layer (worlds-plan.md §4.10, WP19): the street
// wall, corner buildings, cross streets and paving of an urban world.
//
// The urban plan (packages/world-plan/src/urban/plan.js) has the suburb
// plan's shape (chunk, hash, gapAt, poseAt, chunkNodes, seed), so the suburb
// source (source-suburb.js) serves it: one rigid motion onto the live road
// from the first node the facade sees, chunks planned as the engine creates
// their nodes and moved into world coordinates once, their footprints and
// cross streets marked so no tree or grass stands on them, the kerb cut at
// every cross street's mouth, and the chunks streamed round the car by the
// map layer (build-buildings.js). The plan reuses the corridor's own lattice
// walk (opts.walk), so the road and its blocks come from one set of draws.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.




/**
 * Urban source for a seed. opts: { seed, steerAt(k), widthAt(k), outerAt(k),
 * onChunk(c, chunk), walk } (walk: the urban walk of the corridor's feature
 * source, or none to draw it again from the seed). Returns the suburb
 * source's interface over the urban plan (state().kind 'urban').
 */
function createUrbanSource(opts) {
  const o = opts || {};
  const plan = createUrbanPlan({ seed: o.seed, steerAt: o.steerAt, widthAt: o.widthAt, outerAt: o.outerAt, walk: o.walk || null });
  return createSuburbSource(Object.assign({}, o, { plan, kind: 'urban' }));
}


/* --- source-open.js --- */
// Open-world source of the map layer (worlds-plan.md WP20, Appendix X).
//
// An open world drives every street of a world pack. The engine's own road
// is an idle dummy far away (registry.js WORLD_OPEN_DUMMY); this source makes
// the map layer (build-buildings.js) stream the pack round the car instead of
// along the road: its "chunks" are the tiles of packages/world-plan/src/open/
// tiles.js, wanted by where the car is and where it heads (owWanted), built
// nearest-ahead first against the layer's time budget, and dropped once they
// are more than SC_OPEN_KEEP tiles away. A tile is three meshes: its ground
// (a quad with the land use painted on a canvas texture, water included), its
// street ribbons (the engine's road material) and its buildings.
//
// Each frame (frame()) the source also keeps a horizon plane under the car
// (the ground beyond the tiles) and, every SC_OPEN_HIDE_FRAMES frames, hides
// what the engine draws round its dummy road: the road, the near and far
// terrain grids, and the scene's roadside, vegetation and sea (not the
// weather, the sky or the lights).
//
// Water (WP23, Appendix AA): a tile a water zone reaches gets its ground at
// OW_LIMITS.groundPxWater with the water cut out (alpha-tested), a water
// quad OW_LIMITS.waterDepth below the ground in the engine's own sea material
// (Zs, borrowed from the hidden sea: the engine updates its uniforms every
// frame; a copy lifted by the water's height, water.js scLiftedSea), and its
// water works (quays, decks, piers, portal frames) in the map layer's
// material. The horizon writes no depth, so it never hides the water.
//
// Top-level names carry the SC_OPEN_ / scOpen prefix: world.js shares one scope.




/** Tiles kept up to this Chebyshev distance from the car's tile (built ones; new ones to SC_OPEN_RING, plus ring + 1 ahead). */
const SC_OPEN_KEEP = 3;
const SC_OPEN_RING = 2;
/** Margin round a tile its ground's zones are clipped to before painting (m). */
const SC_OPEN_PAINT_MARGIN = 4;
/** Ring vertices painted in one ground step (WP26). */
const SC_OPEN_PAINT_BATCH = 3000;
/** Frames between checks that the engine's own visuals stay hidden. */
const SC_OPEN_HIDE_FRAMES = 60;
/**
 * A regional index forgets what lies farther than this from the car (m;
 * its tiles from 400 m nearer, well past the window and its prefetch ring,
 * so a tile is not forgotten and computed again as the car turns),
 * every SC_OPEN_EVICT_FRAMES frames, for at most SC_OPEN_EVICT_MS (WP26).
 */
const SC_OPEN_EVICT = 1800;
const SC_OPEN_EVICT_FRAMES = 10;
const SC_OPEN_EVICT_MS = 0.5;
/** Side of the horizon plane (m) and the grid its centre snaps to. */
const SC_OPEN_HORIZON = 24000;
const SC_OPEN_HORIZON_SNAP = 50;

/**
 * The map layer's source for open world `index` (owIndex). opts.profile is
 * the building profile (mkBuildingForm; default 'urban').
 */
function createOpenSource(index, opts) {
  const o = opts || {};
  const car = { x: 0, z: 0, h: 0, v: 0, set: false };
  const st = { hidden: 0, hideChecks: 0, frames: 0, horizon: false, groundTextures: 0, groundMs: 0, wanted: 0, water: 0, seaMaterial: false, works: 0 };
  // Live water meshes: they follow the engine's sea material if it is remade.
  const waters = new Set();
  let waterFallback = null;
  let horizon = null;
  let texClass = null;
  let hideCount = 0;
  let evictCount = SC_OPEN_EVICT_FRAMES;
  const T = OW_LIMITS.tile;
  const tileOfCar = () => ({ ix: Math.floor(car.x / T), iz: Math.floor(car.z / T) });

  function hideEngine(world) {
    let n = 0;
    const hide = (obj) => {
      if (obj && obj.visible) {
        obj.visible = false;
        n += 1;
      }
    };
    try {
      hide(world.roadController && world.roadController.container);
      hide(world.nearGrid && world.nearGrid.container);
      hide(world.farGrid && world.farGrid.container);
      const scene = world.scene;
      const keep = scene && scene.weatherController ? scene.weatherController.container : null;
      if (scene && scene.container && Array.isArray(scene.container.children)) {
        for (const ch of scene.container.children) if (ch !== keep) hide(ch);
      }
    } catch (_e) {
      /* the engine changed shape: nothing hidden this time */
    }
    st.hidden += n;
    st.hideChecks += 1;
    if (seaMaterial(world)) {
      for (const m of waters) {
        const want = scWaterMaterial(world, m.userData.waterY, null);
        if (want && m.material !== want) m.material = want;
      }
    }
  }

  /** The engine's sea material (Zs), or null. */
  function seaMaterial(world) {
    try {
      const sea = world && world.scene && world.scene.sea;
      const m = sea && sea.material;
      return m && m.userData && m.userData.camPos ? m : null;
    } catch (_e) {
      return null;
    }
  }

  /** A water quad over the tile, OW_LIMITS.waterDepth below the ground. */
  function waterMesh(sc, tile, y, ox, oz) {
    const C = sc.three.classes;
    const x0 = tile.x0 - ox;
    const x1 = tile.x1 - ox;
    const z0 = tile.z0 - oz;
    const z1 = tile.z1 - oz;
    const wy = y + tile.water.level;
    const g = new C.BufferGeometry();
    g.setAttribute('position', new C.BufferAttribute(new Float32Array([x0, wy, z0, x1, wy, z0, x1, wy, z1, x0, wy, z1]), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setAttribute('uv', new C.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    // The sea shader's depth below the surface (WATER_DEPTH): deep water.
    g.setAttribute('depth', new C.BufferAttribute(new Float32Array([-5, -5, -5, -5]), 1));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.computeBoundingSphere();
    let m = scWaterMaterial(sc.h && sc.h.world, wy, null);
    st.seaMaterial = !!m;
    if (!m) {
      if (!waterFallback) {
        waterFallback = new C.Lambert({ color: OW_GROUND.water });
        waterFallback.name = 'world-open-water';
      }
      m = waterFallback;
    }
    const mesh = new C.Mesh(g, m);
    mesh.name = 'world-open-water-' + tile.id;
    mesh.userData.waterY = wy;
    mesh.onBeforeRender = () => scLiftSync(mesh.material);
    waters.add(mesh);
    st.water += 1;
    return {
      mesh,
      geometry: g,
      dispose() {
        waters.delete(mesh);
      },
    };
  }

  /** The tile's water works (quays, decks, piers, portals) in the map layer's material. */
  function worksMesh(sc, layer, tile, heightAt, ox, oz) {
    const w = tile.water;
    if (!w || !(w.quays.length || w.decks.length || w.piers.length || w.portals.length)) return null;
    if (!layer.material) return null;
    const out = mkArrays();
    const dims = {
      quayFoot: OW_LIMITS.quayFoot,
      deckTop: -0.03,
      deckDepth: OW_LIMITS.deckDepth,
      waterDepth: OW_LIMITS.waterDepth,
      portalHeight: OW_LIMITS.portalHeight,
      portalPillar: OW_LIMITS.portalPillar,
      portalLintel: OW_LIMITS.portalLintel,
    };
    mkWaterWorksArrays(out, w, heightAt, { originX: ox, originZ: oz }, dims);
    if (!out.indices.length) return null;
    const C = sc.three.classes;
    const g = new C.BufferGeometry();
    g.setAttribute('position', new C.BufferAttribute(new Float32Array(out.positions), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array(out.normals), 3));
    g.setAttribute('color', new C.BufferAttribute(new Float32Array(out.colours), 3));
    g.setAttribute('uv', new C.BufferAttribute(new Float32Array(out.uvs), 2));
    g.setIndex(out.indices);
    g.computeBoundingSphere();
    const mesh = new C.Mesh(g, layer.material);
    mesh.name = 'world-open-works-' + tile.id;
    mesh.receiveShadow = true;
    st.works += 1;
    return { mesh, geometry: g, dispose() {} };
  }

  function ensureHorizon(sc, y) {
    if (horizon) return horizon;
    const C = sc.three.classes;
    const g = new C.BufferGeometry();
    const h = SC_OPEN_HORIZON / 2;
    g.setAttribute('position', new C.BufferAttribute(new Float32Array([-h, 0, -h, h, 0, -h, h, 0, h, -h, 0, h]), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.computeBoundingSphere();
    const m = new C.Lambert({ color: OW_GROUND.base });
    m.name = 'world-open-horizon';
    // Drawn first and writing no depth: it never hides what lies below the
    // ground (the water).
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = 4;
    m.polygonOffsetUnits = 8;
    const mesh = new C.Mesh(g, m);
    mesh.name = 'world-open-horizon';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    mesh.position.set(0, y - 0.05, 0);
    sc.root.add(mesh);
    horizon = { mesh, geometry: g, material: m };
    st.horizon = true;
    return horizon;
  }

  return {
    tiles: true,
    kind: 'open',
    // The open world's ground is level (the flat profile): one height per tile.
    flatGround: true,
    index,
    chunkNodes: 1,
    version: index.version,

    /** Where the car is (x, z), heads (h: forward = (sin h, cos h)) and how fast (v, m/s). */
    setCar(x, z, h, v) {
      if (![x, z, h].every((n) => typeof n === 'number' && isFinite(n))) return;
      car.x = x;
      car.z = z;
      car.h = h;
      car.v = typeof v === 'number' && isFinite(v) ? Math.abs(v) : 0;
      car.set = true;
    },

    /** Per frame, before the layer streams: the horizon follows the car; the engine's road stays hidden. */
    frame(sc, layer, yRef) {
      st.frames += 1;
      const world = sc.h && sc.h.world;
      if (world && hideCount-- <= 0) {
        hideCount = SC_OPEN_HIDE_FRAMES;
        hideEngine(world);
      }
      if (!car.set || !sc.three) return;
      if (index.lazy && evictCount-- <= 0) {
        evictCount = SC_OPEN_EVICT_FRAMES;
        index.lazy.evict(car.x, car.z, SC_OPEN_EVICT, SC_OPEN_EVICT_MS);
      }
      const hz = ensureHorizon(sc, yRef);
      const s = SC_OPEN_HORIZON_SNAP;
      hz.mesh.position.set(Math.round(car.x / s) * s, yRef - 0.05, Math.round(car.z / s) * s);
    },

    /** Tiles to build, best first (the layer builds the first it lacks). */
    wanted() {
      if (!car.set) return [];
      const list = owWanted(index, car.x, car.z, car.h, car.v, SC_OPEN_RING).map((t) => t.id);
      st.wanted = list.length;
      return list;
    },

    /**
     * The steps that compute tile `id` of a regional index before items(id)
     * (WP26; none for an index built whole or a tile computed already).
     */
    prepare(id) {
      const t = owTileOf(id);
      return owPrepTile(index, t.ix, t.iz);
    },

    /** Tiles to compute ahead of the car when nothing wanted is missing: the next ring out, best first. */
    prefetch() {
      if (!car.set || !index.lazy) return [];
      return owWanted(index, car.x, car.z, car.h, car.v, SC_OPEN_RING + 1).map((t) => t.id);
    },

    /**
     * Tiles that end the layer's warm-up (WP26): the car's own and its eight
     * neighbours in the town (the rest of the window builds at the normal budget).
     */
    warmSet() {
      if (!car.set) return [];
      const c = tileOfCar();
      const tr = index.tileRange;
      const out = [];
      for (let ix = c.ix - 1; ix <= c.ix + 1; ix++) {
        for (let iz = c.iz - 1; iz <= c.iz + 1; iz++) if (ix >= tr.ix0 && ix <= tr.ix1 && iz >= tr.iz0 && iz <= tr.iz1) out.push(owTileId(ix, iz));
      }
      return out;
    },

    /** A built tile the layer keeps although it is not wanted (up to SC_OPEN_KEEP tiles away). */
    keep(id) {
      const t = owTileOf(id);
      const c = tileOfCar();
      return Math.max(Math.abs(t.ix - c.ix), Math.abs(t.iz - c.iz)) <= SC_OPEN_KEEP;
    },

    /** Buildings, streets and ground of tile `id` (the layer's contract). */
    items(id) {
      const t = owTileOf(id);
      const tile = owTile(index, t.ix, t.iz, { profile: o.profile || 'urban' });
      return { buildings: tile.buildings, streets: tile.streets, k1: 0, origin: [tile.x0, tile.z0], ground: tile };
    },

    /**
     * The ground mesh of `tile` (its land use painted on a canvas texture),
     * with its origin at (ox, oz): { mesh, geometry, dispose() }, or null
     * without a document or a texture class. A tile with water gives a list:
     * its ground (water cut out), the water and its works.
     */
    ground(sc, layer, tile, heightAt, ox, oz) {
      const steps = this.groundSteps(sc, layer, tile, heightAt, ox, oz);
      const list = [];
      for (const f of steps) {
        const r = f();
        if (Array.isArray(r)) list.push(...r);
        else if (r) list.push(r);
      }
      if (!list.length) return null;
      return list.length === 1 ? list[0] : list;
    },

    /**
     * The ground of `tile` in steps (WP26: painting a large zone took up to
     * 13 ms): functions, each with a kind and cost for the layer's estimate,
     * run in order; each returns null or what the layer keeps ({ mesh,
     * geometry, dispose() }, or a list of them). The canvas is painted zone
     * by zone in batches of about SC_OPEN_PAINT_BATCH ring vertices, then
     * the ground quad, the water quad and the works are made.
     */
    groundSteps(sc, layer, tile, heightAt, ox, oz) {
      if (typeof document === 'undefined') return [];
      const wet = !!(tile.water && tile.water.wet);
      const px = wet ? OW_LIMITS.groundPxWater : OW_LIMITS.groundPx;
      const T0 = OW_LIMITS.tile;
      const k = px / T0;
      let canvas = null;
      let ctx = null;
      let y = 0;
      const steps = [];
      const step = (kind, cost, fn) => {
        const run = () => {
          const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
          let r = null;
          try {
            r = fn();
          } finally {
            st.groundMs += (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0;
          }
          return r;
        };
        run.kind = kind;
        run.cost = cost;
        steps.push(run);
      };
      step('ground', 1, () => {
        canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx) return null;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = OW_GROUND.base;
        ctx.fillRect(0, 0, px, px);
        return null;
      });
      // Land first, largest first, then the water cut out of it.
      const zones = tile.zones.slice().sort((p, q) => (p.kind === 'water') - (q.kind === 'water') || q.area - p.area);
      let batch = [];
      let verts = 0;
      const flush = () => {
        if (!batch.length) return;
        const part = batch;
        step('paint', verts, () => {
          if (ctx) scOpenPaintZones(ctx, tile, k, part);
          return null;
        });
        batch = [];
        verts = 0;
      };
      for (const z of zones) {
        let n = z.outer.length >> 1;
        for (const h of z.holes) n += h.length >> 1;
        if (verts > 0 && verts + n > SC_OPEN_PAINT_BATCH) flush();
        batch.push(z);
        verts += n;
      }
      flush();
      step('ground', 1, () => {
        if (!ctx) return null;
        if (!texClass) texClass = scTextureClass(sc.h && sc.h.THREE, sc.root ? scSceneOf(sc.root) : null, canvas);
        if (!texClass) return null;
        const tex = new texClass(canvas);
        tex.image = canvas;
        if (layer.atlas && typeof layer.atlas.encoding === 'number') tex.encoding = layer.atlas.encoding;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        const C = sc.three.classes;
        y = heightAt((tile.x0 + tile.x1) / 2, (tile.z0 + tile.z1) / 2);
        const x0 = tile.x0 - ox;
        const x1 = tile.x1 - ox;
        const z0 = tile.z0 - oz;
        const z1 = tile.z1 - oz;
        const g = new C.BufferGeometry();
        g.setAttribute('position', new C.BufferAttribute(new Float32Array([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1]), 3));
        g.setAttribute('normal', new C.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
        // The canvas's first row is z0; a canvas texture is flipped (v = 1 at the top).
        g.setAttribute('uv', new C.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
        g.setIndex([0, 2, 1, 0, 3, 2]);
        g.computeBoundingSphere();
        const m = new C.Lambert({ map: tex });
        m.name = 'world-open-ground';
        // The water is cut out of the ground.
        if (wet) m.alphaTest = 0.5;
        m.polygonOffset = true;
        m.polygonOffsetFactor = 1;
        m.polygonOffsetUnits = 4;
        const mesh = new C.Mesh(g, m);
        mesh.name = 'world-open-ground-' + tile.id;
        mesh.receiveShadow = true;
        st.groundTextures += 1;
        return {
          mesh,
          geometry: g,
          dispose() {
            try {
              m.dispose();
              tex.dispose();
            } catch (_e) {
              /* disposed anyway */
            }
          },
        };
      });
      if (wet) step('ground', 1, () => (ctx && texClass ? waterMesh(sc, tile, y, ox, oz) : null));
      const w = tile.water;
      if (w && (w.quays.length || w.decks.length || w.piers.length || w.portals.length)) {
        step('works', w.quays.length / 6 + w.decks.length * 20 + w.piers.length * 8 + w.portals.length * 8, () => worksMesh(sc, layer, tile, heightAt, ox, oz));
      }
      return steps;
    },

    gapAt: () => false,

    findBuilding(id) {
      const r = index.buildings.find((b) => b.src.id === id);
      if (!r) return null;
      const ix = Math.floor(r.cx / T);
      const iz = Math.floor(r.cz / T);
      const tile = owTile(index, ix, iz, { profile: o.profile || 'urban' });
      const b = tile.buildings.find((q) => q.id === id) || null;
      return b ? { b: Object.assign({ k: null, k0: null, k1: null, d: null, side: null, clip: 'none' }, b), c: owTileId(ix, iz) } : null;
    },

    /** Counts for WorldRoads.scenery.state().map. */
    state() {
      const ct = tileOfCar();
      return {
        kind: 'open',
        version: index.version,
        tile: OW_LIMITS.tile,
        ring: SC_OPEN_RING,
        keep: SC_OPEN_KEEP,
        carTile: car.set ? [ct.ix, ct.iz] : null,
        wanted: st.wanted,
        index: Object.assign({}, index.stats),
        hidden: st.hidden,
        hideChecks: st.hideChecks,
        horizon: st.horizon,
        groundTextures: st.groundTextures,
        groundMs: Math.round(st.groundMs * 10) / 10,
        water: st.water,
        waterLive: waters.size,
        seaMaterial: st.seaMaterial,
        works: st.works,
        violations: 0,
      };
    },

    dispose() {
      if (horizon) {
        if (horizon.mesh.parent) horizon.mesh.parent.remove(horizon.mesh);
        try {
          horizon.geometry.dispose();
          horizon.material.dispose();
        } catch (_e) {
          /* disposed anyway */
        }
        horizon = null;
      }
      waters.clear();
      if (waterFallback) {
        try {
          waterFallback.dispose();
        } catch (_e) {
          /* disposed anyway */
        }
        waterFallback = null;
      }
    },
  };
}

/**
 * Paint tile `tile`'s land use on a px x px canvas (row 0 at z0): the base
 * colour, then the zones that reach into it, largest first, water last (cut
 * out: transparent).
 */
function scOpenPaintZones(ctx, tile, k, zones) {
  ctx.setTransform(k, 0, 0, k, -tile.x0 * k, -tile.z0 * k);
  // Each ring clipped to the tile and a margin (WP26): a large zone (a forest,
  // the river) has thousands of vertices, nearly all of them off the canvas.
  // Clipping each ring by itself to a box keeps the even-odd fill inside it;
  // the cut runs along the margin, off the canvas.
  const m = SC_OPEN_PAINT_MARGIN;
  const bx0 = tile.x0 - m;
  const bz0 = tile.z0 - m;
  const bx1 = tile.x1 + m;
  const bz1 = tile.z1 + m;
  for (const z of zones) {
    const colour = Object.prototype.hasOwnProperty.call(OW_GROUND, z.kind) ? OW_GROUND[z.kind] : OW_GROUND.other;
    ctx.fillStyle = colour;
    // Water: cut out of the ground (the water quad lies below it).
    ctx.globalCompositeOperation = z.kind === 'water' ? 'destination-out' : 'source-over';
    ctx.beginPath();
    for (const full of [z.outer].concat(z.holes)) {
      const ring = scOpenClipRing(full, bx0, bz0, bx1, bz1);
      if (ring.length < 6) continue;
      for (let i = 0; i + 1 < ring.length; i += 2) {
        if (i === 0) ctx.moveTo(ring[0], ring[1]);
        else ctx.lineTo(ring[i], ring[i + 1]);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * Ring [x, z, ...] clipped to the box (x0, z0)-(x1, z1) (Sutherland-Hodgman,
 * one edge of the box at a time); a ring wholly inside comes back as it is.
 */
function scOpenClipRing(ring, x0, z0, x1, z1) {
  let inside = true;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    if (ring[i] < x0 || ring[i] > x1 || ring[i + 1] < z0 || ring[i + 1] > z1) {
      inside = false;
      break;
    }
  }
  if (inside) return ring;
  let pts = ring;
  // Each edge: keep the side where f(x, z) >= 0.
  const edges = [
    (x) => x - x0,
    (x) => x1 - x,
    (x, z) => z - z0,
    (x, z) => z1 - z,
  ];
  for (const f of edges) {
    const n = pts.length >> 1;
    if (n < 3) return [];
    const out = [];
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const ax = pts[2 * i];
      const az = pts[2 * i + 1];
      const bx = pts[2 * j];
      const bz = pts[2 * j + 1];
      const fa = f(ax, az);
      const fb = f(bx, bz);
      if (fa >= 0) out.push(ax, az);
      if ((fa >= 0) !== (fb >= 0)) {
        const t = fa / (fa - fb);
        out.push(ax + (bx - ax) * t, az + (bz - az) * t);
      }
    }
    pts = out;
  }
  return pts;
}


/* --- water.js --- */
// Water surfaces of a map world (WP23, route-mode half; worlds-plan
// Appendix AA.6).
//
// The engine's terrain is carved below every water zone (water/carve.js
// through the WR_carve seam in build-main.js). This layer lays a flat surface
// at the water line (the ground less WC_LIMITS.level) over each zone, in the
// engine's own sea shader (Zs: the engine updates its uniforms every frame).
// The surface is made of SC_WATER_CELL squares, only where the carve reaches
// (sampled every SC_WATER_SAMPLE metres): the engine fogs by vertex, so one
// quad kilometres wide would be fogged white all over. The ground round the
// water stands above the surface and hides it; only the carve shows it.
// Without a sea material a plain Lambert stands in.
//
// The sea shader shades by the angle the camera sees the water at, and turns
// to the sun's colour below a grazing angle. The engine's sea lies some 50 m
// below its roads; this water lies 2.5 m below the ground, so nearly all of
// it would be seen at a grazing angle and turn white. scLiftedSea gives the
// water a copy of the sea material whose camera is raised by the water's own
// height: it shades as the engine's sea does seen from its roads. The waves,
// sky and sun stay the engine's (shared uniforms). The open world's water
// (source-open.js) uses it too.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.



/** Side (m) of the squares a water surface is made of. */
const SC_WATER_CELL = 50;
/** Spacing (m) of the carve samples that decide whether a square is drawn. */
const SC_WATER_SAMPLE = 5;

/** Colour (sRGB hex) of the water when the engine's sea material is missing. */
const SC_WATER_FALLBACK = 0x5d7f99;

/** The engine's sea material (Zs) from its world manager, or null. */
function scSeaMaterial(world) {
  try {
    const sea = world && world.scene && world.scene.sea;
    const m = sea && sea.material;
    return m && m.userData && m.userData.camPos ? m : null;
  } catch (_e) {
    return null;
  }
}

// Lifted copies of a sea material, by the sea material and the lift.
const SC_LIFTED = new WeakMap();

/**
 * A copy of the engine's sea material `sea` whose camera position is raised
 * by `lift` metres (the water surface's height): one per (sea, lift). Its
 * camera follows the engine's every time a mesh drawn with it renders
 * (scLiftSync from the mesh's onBeforeRender).
 */
function scLiftedSea(sea, lift) {
  let byLift = SC_LIFTED.get(sea);
  if (!byLift) SC_LIFTED.set(sea, (byLift = new Map()));
  const key = Math.round(lift * 100) / 100;
  let m = byLift.get(key);
  if (m) return m;
  const cam = { value: sea.userData.camPos.value.clone() };
  m = new sea.constructor({ color: sea.color ? sea.color.clone() : undefined, fog: sea.fog });
  m.defines = Object.assign({}, sea.defines);
  m.name = 'world-water-sea';
  m.userData = { liftedFrom: sea, lift: key, camPos: cam };
  m.onBeforeCompile = (shader, renderer) => {
    sea.onBeforeCompile(shader, renderer);
    shader.uniforms.camPos = cam;
  };
  m.customProgramCacheKey = () => 'world-water-sea';
  byLift.set(key, m);
  return m;
}

/** Bring a lifted sea material's camera to the engine's, raised by its lift (a mesh's onBeforeRender). */
function scLiftSync(m) {
  const sea = m && m.userData && m.userData.liftedFrom;
  if (!sea) return;
  m.userData.camPos.value.copy(sea.userData.camPos.value);
  m.userData.camPos.value.y += m.userData.lift;
}

/** The material of a water surface at height y: the lifted sea, or `fallback` without one. */
function scWaterMaterial(world, y, fallback) {
  const sea = scSeaMaterial(world);
  if (!sea) return fallback;
  try {
    return scLiftedSea(sea, y);
  } catch (_e) {
    return sea;
  }
}

/**
 * The SC_WATER_CELL squares (their corners [x0, z0, ...]) on the grid over
 * box `b` where the carve lowers the ground at one of the samples, every
 * SC_WATER_SAMPLE metres, edges included.
 */
function scWaterCells(carve, b) {
  const out = [];
  const C = SC_WATER_CELL;
  const S = SC_WATER_SAMPLE;
  const i0 = Math.floor(b.x0 / C);
  const i1 = Math.floor(b.x1 / C);
  const j0 = Math.floor(b.z0 / C);
  const j1 = Math.floor(b.z1 / C);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      if (!wcTouches(carve, i * C, j * C, i * C + C, j * C + C)) continue;
      let wet = false;
      for (let dx = 0; dx <= C && !wet; dx += S) {
        for (let dz = 0; dz <= C && !wet; dz += S) if (wcDepth(carve, i * C + dx, j * C + dz) > 0) wet = true;
      }
      if (wet) out.push(i * C, j * C);
    }
  }
  return out;
}

/**
 * The water layer. `carve()` gives the active carve (wcBuild's result) or
 * null while there is none; `ground` is the terrain's height away from the
 * carve (the flat profile's offset).
 */
class ScWaterLayer {
  constructor(carve, ground) {
    this.carve = typeof carve === 'function' ? carve : () => null;
    this.ground = ground;
    this.meshes = [];
    this.built = null;
    this.fallback = null;
    this.stats = { builds: 0, seaMaterial: false, swaps: 0 };
  }

  /** Build the quads once the carve is known; follow the sea material if the engine remakes it. */
  update(sc) {
    const carve = this.carve();
    if (!carve || !carve.zones || carve.zones.length === 0) return;
    if (this.built !== carve) this._build(sc, carve);
    const world = sc.h && sc.h.world;
    if (!scSeaMaterial(world)) return;
    for (const m of this.meshes) {
      const want = scWaterMaterial(world, m.userData.waterY, null);
      if (want && m.material !== want) {
        m.material = want;
        this.stats.swaps += 1;
      }
    }
    this.stats.seaMaterial = true;
  }

  _build(sc, carve) {
    this.clear(sc);
    const C = sc.three.classes;
    const y = this.ground - carve.level;
    const world = sc.h && sc.h.world;
    this.stats.seaMaterial = !!scSeaMaterial(world);
    if (!this.stats.seaMaterial && !this.fallback) {
      this.fallback = new C.Lambert({ color: SC_WATER_FALLBACK });
      this.fallback.name = 'world-map-water';
    }
    const m = scWaterMaterial(world, y, this.fallback);
    this.cells = 0;
    for (const z of carve.zones) {
      const cells = scWaterCells(carve, z.box);
      if (cells.length === 0) continue;
      const pos = new Float32Array(cells.length * 6);
      const nrm = new Float32Array(cells.length * 6);
      const uv = new Float32Array(cells.length * 4);
      const idx = [];
      for (let q = 0; q < cells.length / 2; q++) {
        const x0 = cells[2 * q];
        const z0 = cells[2 * q + 1];
        const x1 = x0 + SC_WATER_CELL;
        const z1 = z0 + SC_WATER_CELL;
        pos.set([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], q * 12);
        nrm.set([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], q * 12);
        uv.set([0, 0, 1, 0, 1, 1, 0, 1], q * 8);
        const v = q * 4;
        idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
      }
      const g = new C.BufferGeometry();
      g.setAttribute('position', new C.BufferAttribute(pos, 3));
      g.setAttribute('normal', new C.BufferAttribute(nrm, 3));
      g.setAttribute('uv', new C.BufferAttribute(uv, 2));
      // The sea shader's depth below the surface (WATER_DEPTH): deep water.
      g.setAttribute('depth', new C.BufferAttribute(new Float32Array(cells.length * 2).fill(-5), 1));
      g.setIndex(idx);
      g.computeBoundingSphere();
      this.cells += cells.length / 2;
      const mesh = new C.Mesh(g, m);
      mesh.name = 'world-map-water-' + z.id;
      mesh.userData.waterY = y;
      mesh.onBeforeRender = () => scLiftSync(mesh.material);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      sc.root.add(mesh);
      this.meshes.push(mesh);
    }
    this.built = carve;
    this.stats.builds += 1;
  }

  /** Remove and dispose of the quads. */
  clear(sc) {
    this.cells = 0;
    for (const mesh of this.meshes) {
      try {
        if (mesh.parent) mesh.parent.remove(mesh);
        mesh.geometry.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    this.meshes = [];
    this.built = null;
  }

  state() {
    const carve = this.carve();
    return {
      surfaces: this.meshes.length,
      cells: this.cells || 0,
      level: carve ? carve.level : null,
      seaMaterial: this.stats.seaMaterial,
      builds: this.stats.builds,
      swaps: this.stats.swaps,
      carve: carve ? Object.assign({ version: carve.version, ms: carve.ms == null ? null : carve.ms }, carve.stats) : null,
    };
  }
}


/* --- build-buildings.js --- */
// Map layer of the scenery (worlds-plan.md §4.8, WP16): the buildings, side
// streets and side-street sidewalks of a map world, streamed along the road;
// a suburban world's houses and cul-de-sacs (WP18); and an urban world's
// street wall, cross streets and paving (WP19).
//
// A source sorts everything into chunks of 16 nodes and records for each the
// last node any of it is within range of (k1): a map world's plan
// (source-osm.js) by the first node that comes within range of each building
// or street, a suburban world's plan (source-suburb.js) by the stretch of
// road it lines. A chunk is in range from `ahead` nodes before its first
// node until the car is `behind` nodes past its k1, so a building the road
// passes twice stays up in between. The layer asks the source for the chunks
// in range (wanted(k, ahead, behind)) and for a chunk's buildings and streets
// in world coordinates (items(c)). A chunk is at most two meshes (two draw
// calls):
//
//   buildings and sidewalks  one Lambert material with vertex colours, the
//                            facade atlas (atlas.js) as its map and the
//                            lit-window twin as its emissive map; the
//                            emissive intensity follows the sun, so windows
//                            glow at night without adding a light
//   street ribbons           the engine's own road material, with the uv and
//                            laneParam attributes its marking shader reads,
//                            so asphalt and markings match the road
//
// Building a chunk is cut into items (one building, one street ribbon piece
// or one sidewalk each), run against a time budget of SC_MAP_BUDGET_MS per
// frame while driving (SC_MAP_WARM_MS until the first range has been built,
// while the game loads), so no frame pays for a whole chunk. An item that
// would overrun the budget, by its ground samples and the measured time per
// sample of its kind (a building, a ribbon piece, a sidewalk, a ground),
// waits for the next frame. Making a chunk's meshes is cut into steps too
// (WP26): one typed array each, then each mesh, by the measured time per
// float. A frame that still runs over SC_MAP_SLOW_MS is counted
// (stats.slow) and kept (stats.slowFrames) with what it spent its time on.
//
// A source with flat ground (an open world, sc flatGround) gives each chunk
// one height, read once at its origin: the engine's height lookups cost
// about 7.5 µs each, most of an item's time.
//
// An open world (WP20, source-open.js) streams tiles round the car instead of
// chunks along the road: its source says so (`tiles`), orders the tiles it
// wants itself, keeps built ones a little longer (keep(c)), gives each tile
// an origin and a ground (an item of its own, a third mesh with its own
// material), and lifts each street ribbon by its class (st.lift) so the more
// important street is drawn on top where two overlap. Its frame() hook runs
// before each frame's streaming. None of this applies to the other sources.
//
// Heights: the ground under each footprint (its lowest and highest point),
// read from the engine's near terrain or heightmap; map worlds are level
// (the `flat` terrain profile), so this is the road's height.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.




/** Range of the map layer in nodes: behind the car's node and ahead of it. */
const SC_MAP_LAYOUT = Object.freeze({ behind: 16, ahead: 80 });
/** Build work per frame while driving, and while the first range is built (ms). */
const SC_MAP_BUDGET_MS = 2;
const SC_MAP_WARM_MS = 40;
/** A frame of the layer longer than this (ms, once warm) is slow: counted and kept (stats.slow). */
const SC_MAP_SLOW_MS = 4;
/** Slow frames kept in stats.slowFrames, the latest last. */
const SC_MAP_SLOW_KEEP = 20;
/** First estimate of an item's time per ground sample (ms); measured per kind from then on. */
const SC_MAP_SAMPLE_MS = 0.004;
/** First estimate of a finishing step's time per float copied (ms); measured from then on. */
const SC_MAP_FLOAT_MS = 0.00002;
/** First estimate of a source's preparing step (ms); measured from then on. */
const SC_MAP_PREP_MS = 0.3;
/** Street ribbons lie this far above the ground (m), over the engine's verge. */
const SC_STREET_LIFT = 0.03;
/**
 * Sun intensity at or above which no window is lit, and at or below which
 * all lit ones glow fully. The engine's sun: midday 0.8, dusk 0.3, morning
 * 0.2, night 0 (night factor 0, 0.17, 0.5, 1).
 */
const SC_SUN_DAY = 0.35;
const SC_SUN_NIGHT = 0.05;
/** Emissive intensity of a lit window at full night. */
const SC_GLOW_MAX = 0.9;

function scNowMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** Night factor 0 (day) .. 1 (night) of a sun intensity. */
function scNightOf(sun) {
  if (typeof sun !== 'number' || !isFinite(sun)) return 0;
  if (sun >= SC_SUN_DAY) return 0;
  if (sun <= SC_SUN_NIGHT) return 1;
  return (SC_SUN_DAY - sun) / (SC_SUN_DAY - SC_SUN_NIGHT);
}

class ScMapLayer {
  /**
   * source: createMapSource's or createSuburbSource's result (suburban and
   * urban): { chunkNodes,
   * wanted(k, ahead, behind) -> [c], items(c) -> { buildings, streets, k1 }
   * or null, findBuilding(id) -> { b, c } or null, state() }.
   */
  constructor(source) {
    this.src = source;
    this.cn = source.chunkNodes;
    this.behind = SC_MAP_LAYOUT.behind;
    this.ahead = SC_MAP_LAYOUT.ahead;
    this.chunks = new Map();
    this.job = null;
    this.material = null;
    this.atlas = null;
    this.sun = null;
    this.night = 0;
    this.warm = true;
    this.range = null;
    // Running estimates of an item's time per ground sample, by kind, and of
    // a finishing step's time per float (ms).
    this.msPerSample = { b: SC_MAP_SAMPLE_MS, p: SC_MAP_SAMPLE_MS, w: SC_MAP_SAMPLE_MS, g: SC_MAP_SAMPLE_MS };
    this.msPerFloat = SC_MAP_FLOAT_MS;
    this.msPerPrep = SC_MAP_PREP_MS;
    // A source's preparing job for a tile it will want soon (prefetch).
    this.pre = null;
    this.stats = { warmAt: null, prepSteps: 0, prepMs: 0, maxPrepMs: 0, maxPrep: null, prefetched: 0, builds: 0, disposed: 0, jobs: 0, frames: 0, maxFrameMs: 0, maxFrame: null, maxItemMs: 0, maxItem: null, maxFinishMs: 0, lastFrameMs: 0, totalMs: 0, warmMs: 0, warmFrames: 0, slow: 0, slowFrames: [] };
  }

  /** Materials (once three.js is resolved): returns false when they cannot be made. */
  ensure(sc) {
    if (this.material) return true;
    const T = sc.three && sc.three.classes;
    if (!T) return false;
    const scene = (sc.root ? scSceneOf(sc.root) : null) || (sc.h && sc.h.world && sc.h.world.container) || null;
    try {
      this.atlas = scAtlasTextures(sc.h && sc.h.THREE, scene, scSceneTexture(scene));
    } catch (_e) {
      this.atlas = null;
    }
    const opts = { vertexColors: true };
    if (this.atlas) {
      opts.map = this.atlas.map;
      opts.emissiveMap = this.atlas.emissiveMap;
      opts.emissive = 0xffffff;
      opts.emissiveIntensity = 0;
    }
    this.material = new T.Lambert(opts);
    this.material.name = 'world-scenery-map';
    return true;
  }

  /** Ground height at (x, z): the engine's terrain, else `fallback`. */
  _heightFn(sc, fallback, flatAt) {
    const g = scGroundSampler(sc.h && sc.h.world);
    if (flatAt) {
      const h0 = g(flatAt[0], flatAt[1]);
      const y = typeof h0 === 'number' && isFinite(h0) ? h0 : fallback;
      return () => y;
    }
    return (x, z) => {
      const h = g(x, z);
      return typeof h === 'number' && isFinite(h) ? h : fallback;
    };
  }

  /** Chunks the car at node k needs: [c], nearest first (an open world's tiles: its own order). */
  _wanted(k) {
    if (this.src.tiles) return this.src.wanted(k, this.ahead, this.behind);
    const out = this.src.wanted(k, this.ahead, this.behind).slice();
    out.sort((a, b) => Math.abs(a * this.cn - k) - Math.abs(b * this.cn - k));
    return out;
  }

  /**
   * One frame of streaming for the car at node k with the road's height yRef
   * there: drop chunks out of range, then build within the frame's budget.
   */
  step(sc, k, yRef) {
    const t0 = scNowMs();
    if (this.src.frame) this.src.frame(sc, this, yRef);
    const tSrc = scNowMs();
    const wanted = this._wanted(k);
    const want = new Set(wanted);
    this.range = wanted.length ? [Math.min.apply(null, wanted), Math.max.apply(null, wanted)] : null;
    const keep = typeof this.src.keep === 'function' ? this.src.keep : null;
    const tWanted = scNowMs();
    // Disposing a chunk frees GPU buffers and textures: one a frame (WP26).
    let drops = 0;
    for (const [c, rec] of this.chunks) {
      if (!want.has(c) && !(keep && keep(c))) {
        this._drop(c, rec);
        drops += 1;
        break;
      }
    }
    if (this.job && !want.has(this.job.c)) this.job = null;
    const tDrop = scNowMs();
    const budget = this.warm ? SC_MAP_WARM_MS : SC_MAP_BUDGET_MS;
    let worked = false;
    // The frame's items, kept while it is short, for the slow-frame record.
    const frame = { items: 0, finishMs: 0, workMs: 0, top: null, topMs: 0, yielded: false, log: [] };
    while (!frame.yielded && scNowMs() - t0 < budget) {
      if (!this.job) {
        const c = wanted.find((x) => !this.chunks.has(x));
        if (c === undefined) {
          // Nothing wanted is missing: prepare what the source will want next.
          if (this._prefetch(t0, budget, frame)) continue;
          break;
        }
        this.job = this._startJob(sc, c, yRef);
      }
      worked = true;
      if (this.job.prep) {
        // The source's own steps first (WP26: a regional index computes the tile).
        if (this._runPrep(this.job, t0, budget, frame)) this.job = this._startJob(sc, this.job.c, yRef);
        continue;
      }
      if (this._runJob(sc, this.job, t0, budget, frame)) this.job = null;
    }
    const wasWarm = this.warm;
    // An open world is warm until its first tiles are up (it wants none before
    // the car is placed): those round the car (warmSet, WP26), else all wanted.
    const warmSet = this.warm && typeof this.src.warmSet === 'function' ? this.src.warmSet() : null;
    if (this.warm && (warmSet ? warmSet.length > 0 && warmSet.every((c) => this.chunks.has(c)) : !this.job && (wanted.length || !this.src.tiles) && wanted.every((c) => this.chunks.has(c)))) {
      this.warm = false;
      this.stats.warmMs = Math.round(this.stats.totalMs + (scNowMs() - t0));
      // When (the page's clock, ms) the first range was up: load time (WP26).
      this.stats.warmAt = Math.round(scNowMs());
    }
    const dt = scNowMs() - t0;
    if (wasWarm) this.stats.warmFrames += 1;
    else if (dt > SC_MAP_SLOW_MS) {
      // Every frame counts here, whether it built or only dropped tiles.
      const r = (x) => Math.round(x * 100) / 100;
      this.stats.slow += 1;
      this.stats.slowFrames.push({
        ms: r(dt),
        source: r(tSrc - t0),
        wanted: r(tWanted - tSrc),
        drop: r(tDrop - tWanted),
        drops: drops,
        finish: r(frame.finishMs),
        // Measured work (items and preparing steps), and the time no part of
        // the frame accounts for (a pause: the collector, the browser).
        n: frame.items,
        work: r(frame.workMs),
        gap: r(dt - (tDrop - t0) - frame.workMs - frame.finishMs),
        top: frame.top ? frame.top + ' ' + r(frame.topMs) : null,
        job: this.job ? this.job.c : null,
        items: frame.log.slice(0, 8),
      });
      if (this.stats.slowFrames.length > SC_MAP_SLOW_KEEP) this.stats.slowFrames.shift();
    }
    if (worked) {
      this.stats.frames += 1;
      this.stats.lastFrameMs = Math.round(dt * 100) / 100;
      this.stats.totalMs += dt;
      if (!wasWarm && dt > this.stats.maxFrameMs) {
        this.stats.maxFrameMs = Math.round(dt * 100) / 100;
        this.stats.maxFrame = { items: frame.items, finishMs: Math.round(frame.finishMs * 100) / 100 };
      }
    }
  }

  /**
   * Run a source's preparing steps (prepare(c): functions, each small) while
   * the frame has budget left; true when all have run. A step that would not
   * fit (by the measured time per step) waits for the next frame, unless it
   * is the frame's first.
   */
  _runPrep(job, t0, budget, frame) {
    while (job.pos < job.prep.length) {
      const ti = scNowMs();
      if (frame.items > 0 && ti - t0 + this.msPerPrep > budget) {
        frame.yielded = true;
        return false;
      }
      const f = job.prep[job.pos];
      job.pos += 1;
      frame.items += 1;
      f();
      const dt = scNowMs() - ti;
      frame.workMs += dt;
      if (dt > frame.topMs) {
        frame.topMs = dt;
        frame.top = f.label || 'prep';
      }
      this.msPerPrep = 0.9 * this.msPerPrep + 0.1 * dt;
      this.stats.prepSteps += 1;
      this.stats.prepMs += dt;
      if (dt > this.stats.maxPrepMs) {
        this.stats.maxPrepMs = Math.round(dt * 100) / 100;
        this.stats.maxPrep = f.label || null;
      }
      if (frame.log.length < 8) frame.log.push((f.label || 'prep') + ' ' + Math.round(dt * 100) / 100);
    }
    return true;
  }

  /** Prepare the first tile the source will want soon (prefetch()) that needs it; true if a step ran. */
  _prefetch(t0, budget, frame) {
    if (typeof this.src.prefetch !== 'function' || typeof this.src.prepare !== 'function') return false;
    if (!this.pre) {
      for (const c of this.src.prefetch()) {
        if (this.chunks.has(c)) continue;
        const prep = this.src.prepare(c);
        if (prep && prep.length) {
          this.pre = { c: c, prep: prep, pos: 0 };
          break;
        }
      }
      if (!this.pre) return false;
    }
    const before = this.pre.pos;
    if (this._runPrep(this.pre, t0, budget, frame)) {
      this.pre = null;
      this.stats.prefetched += 1;
    }
    return this.pre === null || this.pre.pos > before;
  }

  _startJob(sc, c, yRef) {
    // A source that must compute the tile first gives its steps (prepare(c)).
    const prep = typeof this.src.prepare === 'function' ? this.src.prepare(c) : null;
    if (prep && prep.length) return { c: c, prep: prep, pos: 0 };
    const rec = this.src.items(c) || { buildings: [], streets: [], k1: c * this.cn };
    // Items: [type, building or street, part, cost]. A street is one item per
    // ribbon piece and one per sidewalk, so no item is long; cost counts the
    // ground samples, which take most of an item's time.
    const items = [];
    // An open world's tile ground first: it is what the car stands on.
    if (rec.ground && this.src.ground) items.push(['g', rec.ground, 0, 40]);
    for (const b of rec.buildings) items.push(['b', b, 0, b.outer.length / 2]);
    for (const st of rec.streets) {
      st.pieces.forEach((p, j) => items.push(['p', st, j, (p.left.length + p.right.length) / 3]));
      st.walks.forEach((w, j) => items.push(['w', st, j, (w.left.length + w.right.length) / 3]));
    }
    // Origin: the first member's first point, rounded (float precision). An
    // urban chunk's paving is a street of sidewalks only (no pieces).
    let ox = 0;
    let oz = 0;
    if (rec.origin) {
      ox = Math.round(rec.origin[0]);
      oz = Math.round(rec.origin[1]);
    } else if (rec.buildings.length) {
      ox = Math.round(rec.buildings[0].outer[0]);
      oz = Math.round(rec.buildings[0].outer[1]);
    } else {
      for (const st of rec.streets) {
        const e = (st.pieces[0] && st.pieces[0].left) || (st.walks[0] && st.walks[0].left);
        if (e && e.length >= 2) {
          ox = Math.round(e[0]);
          oz = Math.round(e[1]);
          break;
        }
      }
    }
    this.stats.jobs += 1;
    return {
      c: c,
      items: items,
      pos: 0,
      out: mkArrays(),
      road: mkRoadArrays(),
      // Window panes of the chunk's facades, and the lit ones (MK_WINDOWS).
      opts: { originX: ox, originZ: oz, windows: { panes: 0, lit: 0 } },
      heightAt: this._heightFn(sc, yRef, this.src.flatGround ? [ox, oz] : null),
      // Meshes with their own material (an open world's ground): { mesh, geometry, dispose() }.
      extra: [],
      tris: { buildings: 0, streets: 0, walks: 0 },
      buildings: rec.buildings.length,
      streets: rec.streets.length,
    };
  }

  /**
   * Run items of `job` while the frame has budget left; true when the chunk
   * is done. An item that would not fit (by the measured time per ground
   * sample) waits for the next frame, unless it is the frame's first.
   */
  _runJob(sc, job, t0, budget, frame) {
    while (job.pos < job.items.length) {
      const [type, it, j, cost] = job.items[job.pos];
      const ti = scNowMs();
      const kind = type === 'G' ? 'G' + it.kind : type === 'b' || type === 'g' || type === 'w' ? type : 'p';
      if (!(kind in this.msPerSample)) this.msPerSample[kind] = SC_MAP_SAMPLE_MS;
      if (frame.items > 0 && ti - t0 + cost * this.msPerSample[kind] > budget) {
        frame.yielded = true;
        return false;
      }
      job.pos += 1;
      frame.items += 1;
      if (type === 'b') {
        const b = it;
        let lo = Infinity;
        let hi = -Infinity;
        for (let v = 0; v + 1 < b.outer.length; v += 2) {
          const h = job.heightAt(b.outer[v], b.outer[v + 1]);
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
        job.tris.buildings += mkBuildingArrays(job.out, b, { base: hi, low: lo }, job.opts);
      } else if (type === 'g' && typeof this.src.groundSteps === 'function') {
        // The ground in steps (WP26), each an item of its own after this one.
        const steps = this.src.groundSteps(sc, this, it, job.heightAt, job.opts.originX, job.opts.originZ);
        job.items.splice(job.pos, 0, ...steps.map((f, q) => ['G', f, q, f.cost || 1]));
      } else if (type === 'G') {
        const g = it();
        if (Array.isArray(g)) for (const e of g) job.extra.push(e);
        else if (g) job.extra.push(g);
      } else if (type === 'g') {
        const g = this.src.ground(sc, this, it, job.heightAt, job.opts.originX, job.opts.originZ);
        // A tile with water: its ground, the water and the works.
        if (Array.isArray(g)) for (const e of g) job.extra.push(e);
        else if (g) job.extra.push(g);
      } else {
        const st = it;
        const lift = SC_STREET_LIFT + (typeof st.lift === 'number' ? st.lift : 0);
        const at = (x, z) => job.heightAt(x, z) + lift;
        if (type === 'p') job.tris.streets += mkStreetArrays(job.road, { ...st, pieces: [st.pieces[j]] }, at, job.opts);
        // A street may set its kerb height (an urban world's paving up to the facades).
        else job.tris.walks += mkWalkArrays(job.out, { ...st, walks: [st.walks[j]] }, at, job.opts, typeof st.kerb === 'number' ? st.kerb : MK_LIMITS.sideKerb);
      }
      const now = scNowMs();
      const dt = now - ti;
      if (cost > 0) this.msPerSample[kind] = 0.7 * this.msPerSample[kind] + 0.3 * (dt / cost);
      const label = type === 'G' ? 'G:' + job.c + '.' + it.kind + j : type + ':' + it.id + (type === 'b' || type === 'g' ? '' : '.' + j);
      if (frame.log.length < 8) frame.log.push(label + ' ' + Math.round(dt * 100) / 100);
      frame.workMs += dt;
      if (dt > frame.topMs) {
        frame.topMs = dt;
        frame.top = label;
      }
      if (dt > this.stats.maxItemMs) {
        this.stats.maxItemMs = Math.round(dt * 100) / 100;
        this.stats.maxItem = label;
      }
      if (now - t0 >= budget) {
        frame.yielded = true;
        return false;
      }
    }
    // Making the meshes: one step at a time, each by its measured cost.
    if (!job.fin) job.fin = { steps: this._finishSteps(sc, job), pos: 0, ms: 0 };
    const fin = job.fin;
    while (fin.pos < fin.steps.length) {
      const [floats, run] = fin.steps[fin.pos];
      const ti = scNowMs();
      if (frame.items > 0 && ti - t0 + floats * this.msPerFloat > budget) {
        frame.yielded = true;
        return false;
      }
      fin.pos += 1;
      frame.items += 1;
      run();
      const dt = scNowMs() - ti;
      fin.ms += dt;
      frame.finishMs += dt;
      if (frame.log.length < 8) frame.log.push('f' + fin.pos + ' ' + Math.round(dt * 100) / 100);
      if (floats > 1000) this.msPerFloat = 0.7 * this.msPerFloat + 0.3 * (dt / floats);
      if (dt > this.stats.maxFinishMs) this.stats.maxFinishMs = Math.round(dt * 100) / 100;
      if (fin.pos < fin.steps.length && scNowMs() - t0 >= budget) {
        frame.yielded = true;
        return false;
      }
    }
    return true;
  }

  /**
   * The steps that make a finished job's meshes: [floats, run] each, floats
   * its size for the time estimate. One typed array per step, then each
   * mesh; the last step registers the chunk.
   */
  _finishSteps(sc, job) {
    const T = sc.three.classes;
    const steps = [];
    const rec = { c: job.c, meshes: [], geometries: [], extra: [], triangles: 0, vertices: 0, tris: job.tris, buildings: job.buildings, streets: job.streets, windows: job.opts.windows };
    const typed = {};
    const toFloats = (key, src) => steps.push([src.length, () => (typed[key] = new Float32Array(src))]);
    const toIndex = (key, src, verts) => steps.push([src.length, () => (typed[key] = verts > 65535 ? new Uint32Array(src) : new Uint16Array(src))]);
    const out = job.out;
    if (out.indices.length > 0) {
      toFloats('p', out.positions);
      toFloats('n', out.normals);
      toFloats('c', out.colours);
      toFloats('u', out.uvs);
      toIndex('i', out.indices, out.positions.length / 3);
      steps.push([out.positions.length, () => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(typed.p, 3));
        g.setAttribute('normal', new T.BufferAttribute(typed.n, 3));
        g.setAttribute('color', new T.BufferAttribute(typed.c, 3));
        g.setAttribute('uv', new T.BufferAttribute(typed.u, 2));
        g.setIndex(new T.BufferAttribute(typed.i, 1));
        g.computeBoundingSphere();
        const mesh = new T.Mesh(g, this.material);
        mesh.name = 'world-scenery-map-' + job.c;
        sc._place(mesh, job.opts.originX, job.opts.originZ);
        rec.meshes.push(mesh);
        rec.geometries.push(g);
        rec.triangles += out.indices.length / 3;
        rec.vertices += out.positions.length / 3;
      }]);
    }
    const road = job.road;
    if (road.indices.length > 0) {
      toFloats('rp', road.positions);
      toFloats('rn', road.normals);
      toFloats('ru', road.uvs);
      toFloats('rl', road.lanes);
      toIndex('ri', road.indices, road.positions.length / 3);
      steps.push([road.positions.length, () => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(typed.rp, 3));
        g.setAttribute('normal', new T.BufferAttribute(typed.rn, 3));
        g.setAttribute('uv', new T.BufferAttribute(typed.ru, 2));
        g.setAttribute('laneParam', new T.BufferAttribute(typed.rl, 3));
        g.setIndex(new T.BufferAttribute(typed.ri, 1));
        g.computeBoundingSphere();
        const mesh = new T.Mesh(g, sc._pavingMaterial());
        mesh.name = 'world-scenery-streets-' + job.c;
        mesh.receiveShadow = true;
        sc._place(mesh, job.opts.originX, job.opts.originZ);
        rec.meshes.push(mesh);
        rec.geometries.push(g);
        rec.triangles += road.indices.length / 3;
        rec.vertices += road.positions.length / 3;
      }]);
    }
    steps.push([0, () => this._register(sc, job, rec)]);
    return steps;
  }

  /** The chunk's own-material meshes (an open world's ground) and the chunk itself. */
  _register(sc, job, rec) {
    for (const g of job.extra) {
      sc._place(g.mesh, job.opts.originX, job.opts.originZ);
      rec.meshes.push(g.mesh);
      rec.geometries.push(g.geometry);
      rec.extra.push(g);
      rec.triangles += g.geometry.index ? g.geometry.index.count / 3 : 0;
    }
    this.chunks.set(job.c, rec);
    this.stats.builds += 1;
  }

  _drop(c, rec) {
    for (const mesh of rec.meshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    for (const g of rec.geometries) {
      try {
        g.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    for (const g of rec.extra || []) g.dispose();
    this.chunks.delete(c);
    this.stats.disposed += 1;
  }

  clear() {
    for (const [c, rec] of Array.from(this.chunks)) this._drop(c, rec);
    this.job = null;
    this.pre = null;
    this.range = null;
  }

  /** The engine regenerates its road: chunks go, the next range builds warm. */
  reset() {
    this.clear();
    this.warm = true;
    this.sun = null;
  }

  /** Follow the sun: lit windows glow as it sets. */
  updateLight(sc) {
    if (!this.material) return;
    if (!this.sun || !this.sun.parent) {
      this.sun = null;
      const scene = sc.root ? scSceneOf(sc.root) : null;
      if (scene) {
        try {
          scene.traverse((o) => {
            if (o && o.isDirectionalLight && (!this.sun || o.intensity > this.sun.intensity)) this.sun = o;
          });
        } catch (_e) {
          this.sun = null;
        }
      }
    }
    this.night = this.sun ? scNightOf(this.sun.intensity) : 0;
    // The wall gain (MK_WALL_GAIN) makes up for the overhead sun; it fades
    // with the sun, or headlit facades would stand out of the night.
    const k = 1 - (1 - 1 / MK_WALL_GAIN) * this.night;
    if (this.material.color && typeof this.material.color.setScalar === 'function') this.material.color.setScalar(k);
    if (this.atlas) this.material.emissiveIntensity = SC_GLOW_MAX * this.night;
  }

  dispose() {
    this.clear();
    for (const t of this.atlas ? [this.atlas.map, this.atlas.emissiveMap] : []) {
      try {
        t.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    try {
      if (this.material) this.material.dispose();
    } catch (_e) {
      /* disposed anyway */
    }
    this.material = null;
    this.atlas = null;
  }

  state() {
    let triangles = 0;
    let vertices = 0;
    let meshes = 0;
    let buildings = 0;
    let streets = 0;
    let panes = 0;
    let lit = 0;
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      meshes += rec.meshes.length;
      buildings += rec.buildings;
      streets += rec.streets;
      if (rec.windows) {
        panes += rec.windows.panes;
        lit += rec.windows.lit;
      }
    }
    return Object.assign(this.src.state(), {
      layout: { chunkNodes: this.cn, behind: this.behind, ahead: this.ahead, budgetMs: SC_MAP_BUDGET_MS, warmMs: SC_MAP_WARM_MS },
      range: this.range ? { from: this.range[0] * this.cn, to: (this.range[1] + 1) * this.cn } : null,
      built: this.chunks.size,
      meshes: meshes,
      triangles: triangles,
      vertices: vertices,
      inRange: { buildings: buildings, streets: streets },
      // Window panes on the facades built, and the share lit at night (MK_WINDOWS).
      windows: { panes: panes, lit: lit, share: panes ? Math.round((lit / panes) * 1000) / 1000 : null },
      building: this.job ? { c: this.job.c, done: this.job.pos, of: (this.job.items || this.job.prep).length, preparing: !!this.job.prep } : null,
      warm: this.warm,
      atlas: !!this.atlas,
      night: Math.round(this.night * 100) / 100,
      sun: this.sun ? Math.round(this.sun.intensity * 1000) / 1000 : null,
      stats: Object.assign({}, this.stats, { totalMs: Math.round(this.stats.totalMs), slowFrames: this.stats.slowFrames.slice() }),
    });
  }

  /**
   * Debug: the planned building with OSM id `id` (pack frame, metres) and,
   * when its chunk is up, the mesh vertex nearest its first corner in the
   * road's frame (the scenery root), for spot checks against the map.
   */
  _debugBuilding(id) {
    const found = this.src.findBuilding(id);
    if (!found) return null;
    const b = found.b;
    const c = found.c;
    const res = { id: b.id, k: b.k, k0: b.k0, k1: b.k1, d: b.d, side: b.side, profile: b.profile, clip: b.clip, chunk: c, outer: b.outer.slice(), mesh: null };
    const rec = c === null ? null : this.chunks.get(c);
    const mesh = rec ? rec.meshes.find((m) => /^world-scenery-map-/.test(m.name)) : null;
    if (mesh) {
      const pos = mesh.geometry.getAttribute('position');
      let best = Infinity;
      let at = null;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v) + mesh.position.x;
        const z = pos.getZ(v) + mesh.position.z;
        const d = Math.hypot(x - b.outer[0], z - b.outer[1]);
        if (d < best) {
          best = d;
          at = [x, pos.getY(v) + mesh.position.y, z];
        }
      }
      res.mesh = { name: mesh.name, nearest: at, dist: best };
    }
    return res;
  }

  _debugChunks() {
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => ({
        c: r.c,
        nodes: [r.c * this.cn, (r.c + 1) * this.cn],
        k1: (this.src.items(r.c) || { k1: null }).k1,
        buildings: r.buildings,
        streets: r.streets,
        triangles: r.triangles,
        tris: Object.assign({}, r.tris),
        meshes: r.meshes.map((m) => m.name),
      }));
  }
}


/* --- Scenery.js --- */
// Scenery layer of guided worlds (worlds-plan.md §4.9, WP8 and WP10): kerbs
// and sidewalks of street kits, and the highway kit, streamed along the
// engine's road.
//
// The road is cut into chunks of `chunkNodes` nodes. Each chunk is built from
// the live road samples (node.ps / node.ns, ten per node, the samples the
// engine's terrain projects onto) and the kit of each node's decoration zone
// (kits.js). Chunks from `behind` nodes behind the car to `ahead` nodes ahead
// are kept; the rest are disposed. The engine unlinks the road behind the car,
// so a chunk is built while its nodes lie ahead and kept as built once the car
// has passed. Neighbouring chunks share their boundary sample, so a kerb or a
// guardrail runs on with no seam; it is capped only where a kit starts or
// stops.
//
// A chunk is at most two meshes (two draw calls): the solid pieces (kerbs,
// sidewalks, guardrails, barrier, noise walls, overpasses, gantries) in one
// Lambert material with vertex colours shared by all chunks, which the
// engine's standard lights and fog light, darken and fog (env.js); and the
// highway's paving (hard shoulders, median, the mirrored carriageway) in the
// engine's own road material, so asphalt and markings match the road. A test
// box (testBox) shows the light binding in the acceptance checks.
//
// A map world (WP16) adds the map layer (build-buildings.js): the buildings,
// side streets and their sidewalks the OpenStreetMap source (source-osm.js)
// planned, streamed in their own chunks against a time budget every frame.
// A suburban world (WP18) adds the same layer over its suburb source
// (source-suburb.js): houses and cul-de-sacs. Where a side street or a
// cul-de-sac meets the road, its mouth cuts a gap into the kerb and sidewalk
// on that side (the frames' gapL / gapR).
//
// A map world whose pack has water (WP23) adds the water layer (water.js):
// one quad per water zone at the water line, in the engine's sea material,
// shown where the terrain is carved below it.
//
// The facade (WorldRoads.js) calls attach / update / reset from the engine
// seams. Nothing here may throw into the engine: a failure turns the layer
// off and is reported by state().
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.




// Streaming of street kits: 8-node chunks, 10 nodes behind to 36 ahead (about
// 360 m: the kerb is continuous 300 m ahead; at most 7 chunks in range), two
// builds per pass (a chunk is about a millisecond). A highway world streams
// with SC_HIGHWAY_LAYOUT (build-highway.js).
const SC_STREET_LAYOUT = Object.freeze({ chunkNodes: 8, behind: 10, ahead: 36, buildsPerPass: 2 });
// Seconds between streaming passes.
const SC_PERIOD = 0.1;
const SC_BOX_COLOUR = Object.freeze([0.8, 0.8, 0.8]);
// Paving colour when the engine's road material cannot be found.
const SC_PAVING_FALLBACK = 0x3a3a3a;

function scFinite(v) {
  return typeof v === 'number' && isFinite(v);
}

function scLayoutValue(layout, key) {
  const v = layout && layout[key];
  return Number.isInteger(v) && v > 0 ? v : SC_STREET_LAYOUT[key];
}

class WorldScenery {
  /**
   * opts.kitAt(k): the kit (kits.js, compared with ===) of the segment that
   * starts at node k, or null for none.
   * opts.layout: { chunkNodes, behind, ahead, buildsPerPass } (default
   * SC_STREET_LAYOUT).
   * opts.features(): the highway kit's feature layout
   * (createHighwayFeatures) for the current seed, or null.
   * opts.featuresKey(): a string that changes when that layout does (the
   * seed); chunks built with another key are rebuilt.
   * opts.hand: 1 (default) or -1 for right-hand traffic, which reflects the
   * highway kit's cross-section (kerbs and sidewalks are symmetric).
   * opts.map: the map layer's source (a map world's createMapSource, a
   * suburban world's suburb source; see build-buildings.js), or null.
   * opts.water: { carve(), ground } for a map world's water layer
   * (water.js), or null.
   */
  constructor(opts) {
    const o = opts || {};
    this.mapSource = o.map || null;
    this.mapLayer = this.mapSource ? new ScMapLayer(this.mapSource) : null;
    this.waterLayer = o.water ? new ScWaterLayer(o.water.carve, o.water.ground) : null;
    this.hand = o.hand === -1 ? -1 : 1;
    this.kitAt = typeof o.kitAt === 'function' ? o.kitAt : () => null;
    this.features = typeof o.features === 'function' ? o.features : () => null;
    this.featuresKey = typeof o.featuresKey === 'function' ? o.featuresKey : () => '';
    this.chunkNodes = scLayoutValue(o.layout, 'chunkNodes');
    this.behind = scLayoutValue(o.layout, 'behind');
    this.ahead = scLayoutValue(o.layout, 'ahead');
    this.buildsPerPass = scLayoutValue(o.layout, 'buildsPerPass');
    this.h = null;
    this.three = null;
    this.root = null;
    this.material = null;
    this.paving = null;
    this.chunks = new Map();
    this.box = null;
    this.on = true;
    this.failed = null;
    this.timer = 0;
    this.range = null;
    this.stats = { builds: 0, rebuilds: 0, disposed: 0, resets: 0 };
  }

  attach(h) {
    this.h = h || null;
    this.timer = SC_PERIOD;
    if (!this.h || this.failed) return;
    try {
      this._ensureRoot();
    } catch (e) {
      this._fail(e);
    }
  }

  update(dt) {
    if (!this.h || this.failed || !this.on) return;
    this.timer += scFinite(dt) && dt > 0 ? dt : 0;
    try {
      // The map layer works every frame, within its time budget.
      if (this.mapLayer) this._streamMap();
      if (this.timer < SC_PERIOD) return;
      this.timer = 0;
      this._stream();
      if (this.mapLayer) this.mapLayer.updateLight(this);
      if (this.waterLayer) {
        if (!this.root || !this.root.parent) this._ensureRoot();
        this.waterLayer.update(this);
      }
    } catch (e) {
      this._fail(e);
    }
  }

  /** The engine is regenerating the road: every chunk is stale. */
  reset() {
    this.stats.resets += 1;
    this._clearChunks();
    if (this.mapLayer) this.mapLayer.reset();
    this.clearTestBox();
    this.range = null;
    this.h = null;
    // The engine's road material is looked up again from the new road.
    if (this.paving && !this.paving.fallback) this.paving = null;
  }

  /** Show or hide the layer (not stored). Hidden chunks are disposed. */
  setEnabled(on) {
    this.on = on !== false;
    if (this.root) this.root.visible = this.on;
    if (!this.on) {
      this._clearChunks();
      if (this.mapLayer) this.mapLayer.clear();
    } else this.timer = SC_PERIOD;
    return this.on;
  }

  // --- streaming -------------------------------------------------------------

  _ensureRoot() {
    const h = this.h;
    const parent = h && h.world && h.world.container;
    if (!parent) throw new Error('no world container');
    if (!this.three) {
      const res = scResolveThree(h.THREE, scSceneOf(parent) || parent);
      if (!res.ok) throw new Error('three.js classes not found: ' + res.missing.join(', '));
      this.three = res;
    }
    const T = this.three.classes;
    if (!this.material) {
      this.material = new T.Lambert({ vertexColors: true });
      this.material.name = 'world-scenery';
    }
    if (!this.root) {
      this.root = new T.Group();
      this.root.name = 'world-scenery';
      this.root.visible = this.on;
    }
    if (this.root.parent !== parent) {
      if (this.root.parent) this.root.parent.remove(this.root);
      parent.add(this.root);
    }
  }

  /** One frame of the map layer: buildings and side streets round the car. */
  _streamMap() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k) || !car.p) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    if (!this.mapLayer.ensure(this)) return;
    this.mapLayer.step(this, k, scFinite(car.p.y) ? car.p.y : 0);
  }

  /** True when the kerb on `side` (-1 left, +1 right) has a side street's mouth at node k. */
  _gap(side, k) {
    return !!(this.mapSource && this.mapSource.gapAt(side, k));
  }

  _stream() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k)) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    const cn = this.chunkNodes;
    const c0 = Math.max(0, Math.floor((k - this.behind) / cn));
    const c1 = Math.floor((k + this.ahead) / cn);
    this.range = [c0, c1];
    for (const [c, rec] of this.chunks) {
      if (c < c0 || c > c1) this._dropChunk(c, rec);
    }
    // Nodes of the range by index, walked from the car.
    const first = c0 * cn;
    const last = (c1 + 1) * cn;
    const nodes = new Map();
    for (let n = car; n && n.i >= first; n = n.prev) nodes.set(n.i, n);
    for (let n = car.next; n && n.i <= last; n = n.next) nodes.set(n.i, n);
    const tail = road.discretisedTail;
    const ready = tail && Number.isInteger(tail.i) ? tail.i : -1;
    // The road starts at its head (the start node of a load): a chunk the
    // head falls in starts there.
    const head = road.head && Number.isInteger(road.head.i) ? road.head.i : 0;
    let builds = 0;
    // Nearest chunks first.
    const order = [];
    for (let c = c0; c <= c1; c++) order.push(c);
    const kc = k / cn;
    order.sort((a, b) => Math.abs(a + 0.5 - kc) - Math.abs(b + 0.5 - kc));
    for (const c of order) {
      if (builds >= this.buildsPerPass) break;
      const end = (c + 1) * cn;
      // The closing sample of a chunk (ps[0] / ns[0] of node `end`, and the
      // last normal of node end - 1) is final once node `end` is discretised.
      if (end > ready) continue;
      const start = Math.max(c * cn, head);
      if (start >= end) continue;
      const rec = this.chunks.get(c);
      // The engine unlinks the road behind the car (its head is the car's
      // node): a chunk the head has moved into keeps what it was built with.
      if (rec && start > rec.start) continue;
      const sig = this._signature(c, start, nodes);
      if (sig === null) continue;
      if (rec && rec.sig === sig) continue;
      if (rec) this.stats.rebuilds += 1;
      this._buildChunk(c, start, nodes, sig);
      builds += 1;
    }
  }

  /**
   * What a chunk's geometry depends on besides the (final) road samples: its
   * first node, each node's width, lane count and kit, and the feature
   * layout. A lane change that restamps widths ahead rebuilds the chunks it
   * touches. null while a node of the chunk is missing.
   */
  _signature(c, start, nodes) {
    const prevKit = this.kitAt(start - 1);
    let sig = start + '|' + (prevKit ? prevKit.name : '-') + '|' + this.featuresKey() + '|';
    for (let j = start; j <= (c + 1) * this.chunkNodes; j++) {
      const kit = this.kitAt(j);
      const n = nodes.get(j);
      if (!n || !scFinite(n.w)) return null;
      sig += n.w + ':' + (scFinite(n.laneTotal) ? n.laneTotal : '-') + ':' + (kit ? kit.name : '-') + '|';
    }
    return sig;
  }

  /**
   * Frames for the kit builders: every sample of nodes start .. end of chunk
   * c, plus the closing one. Each { x, y, z, nx, nz, w, lanes, k, kit }: k is
   * the sample's position in nodes (node + sample / samples per node). In a
   * map world a frame whose segment is a side street's mouth also has gapL /
   * gapR (kits.js).
   */
  _frames(c, start, nodes) {
    const frames = [];
    const j0 = start;
    const j1 = (c + 1) * this.chunkNodes;
    const lanesOf = (n) => (scFinite(n.laneTotal) && n.laneTotal > 0 ? n.laneTotal : 2);
    for (let j = j0; j < j1; j++) {
      const n = nodes.get(j);
      const next = nodes.get(j + 1);
      if (!n || !next || !Array.isArray(n.ps) || !Array.isArray(n.ns) || n.ps.length < 2 || n.ns.length < n.ps.length) return null;
      const kit = this.kitAt(j);
      const ex = next.p.x - n.p.x;
      const ez = next.p.z - n.p.z;
      const len2 = ex * ex + ez * ez;
      const la = lanesOf(n);
      const lb = lanesOf(next);
      for (let s = 0; s < n.ps.length; s++) {
        const p = n.ps[s];
        const q = n.ns[s];
        if (!p || !q || !scFinite(p.x) || !scFinite(p.y) || !scFinite(p.z) || !scFinite(q.x) || !scFinite(q.z)) return null;
        // Width where the engine's projection (ii) puts this sample: along the
        // chord from node j to node j + 1.
        let t = len2 > 0 ? ((p.x - n.p.x) * ex + (p.z - n.p.z) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const f = { x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: n.w + t * (next.w - n.w), lanes: la + t * (lb - la), k: j + s / n.ps.length, kit: kit };
        if (this.mapSource) {
          // The segment to the next sample, at its middle.
          const mid = j + (s + 0.5) / n.ps.length;
          if (this._gap(-1, mid)) f.gapL = true;
          if (this._gap(1, mid)) f.gapR = true;
        }
        frames.push(f);
      }
    }
    const end = nodes.get(j1);
    const p = end && end.ps && end.ps[0];
    const q = end && end.ns && end.ns[0];
    if (!p || !q || !scFinite(p.y) || !scFinite(q.x)) return null;
    frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: end.w, lanes: lanesOf(end), k: j1, kit: this.kitAt(j1) });
    return frames;
  }

  /** The material of the highway's paving: the engine's road material, else a plain grey. */
  _pavingMaterial() {
    if (this.paving) return this.paving.material;
    const found = scRoadMaterialOf(this.h && this.h.world);
    if (found.material) {
      this.paving = { material: found.material, source: found.source, fallback: false };
    } else {
      const T = this.three.classes;
      const m = new T.Lambert({ color: SC_PAVING_FALLBACK });
      m.name = 'world-scenery-paving';
      this.paving = { material: m, source: 'fallback (' + found.source + ')', fallback: true };
    }
    return this.paving.material;
  }

  _buildChunk(c, start, nodes, sig) {
    const old = this.chunks.get(c);
    const frames = this._frames(c, start, nodes);
    if (!frames) return;
    const j0 = start;
    const j1 = (c + 1) * this.chunkNodes;
    const ox = Math.round(frames[0].x);
    const oz = Math.round(frames[0].z);
    const caps = {
      originX: ox,
      originZ: oz,
      // Sealed where the kit changes, and at the start of the road.
      capStart: j0 > c * this.chunkNodes || this.kitAt(j0 - 1) !== this.kitAt(j0),
      capEnd: this.kitAt(j1) !== this.kitAt(j1 - 1),
    };
    if (this.mapSource) {
      // Per side: a side street's mouth across the chunk boundary seals it too.
      const half = 0.5 / 10;
      const on = (side, k, kit) => (this._gap(side, k) ? null : kit);
      caps.capStart = [-1, 1].map((side) => j0 > c * this.chunkNodes || on(side, j0 - half, this.kitAt(j0 - 1)) !== this.kitAt(j0));
      caps.capEnd = [-1, 1].map((side) => on(side, j1 + half, this.kitAt(j1)) !== this.kitAt(j1 - 1));
    }
    const kerbs = buildKerbArrays(frames, caps);
    let hw = null;
    let pieces = { objects: [], walls: [] };
    if (frames.some((f) => f.kit && f.kit.highway)) {
      pieces = scHighwayPieces(this.features(), j0, j1);
      hw = buildHighwayArrays(frames, Object.assign({}, caps, {
        hand: this.hand,
        objects: pieces.objects,
        walls: pieces.walls,
        groundAt: scGroundSampler(this.h && this.h.world),
      }));
    }
    if (old) this._dropChunk(c, old, true);
    const solid = hw ? scMergeArrays(kerbs, hw.kit) : kerbs;
    const runs = kerbs.runs.concat(hw ? hw.runs : []).map((r) => ({ kit: r.kit.name, from: j0 + r.s / 10, to: j0 + r.e / 10 }));
    const rec = {
      c: c,
      start: j0,
      sig: sig,
      meshes: [],
      geometries: [],
      triangles: solid.indices.length / 3 + (hw ? hw.road.indices.length / 3 : 0),
      vertices: solid.positions.length / 3 + (hw ? hw.road.positions.length / 3 : 0),
      runs: runs,
      objects: pieces.objects.map((p) => ({ type: p.type, node: p.node, far: !!p.far })),
      walls: pieces.walls.slice(),
    };
    const T = this.three.classes;
    if (solid.indices.length > 0) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(solid.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(solid.normals), 3));
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(solid.colours), 3));
      g.setIndex(solid.indices);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this.material);
      mesh.name = 'world-scenery-' + c;
      // Strip layout ({ run, side, face, base, count }, kits.js) for checks.
      mesh.userData.strips = kerbs.strips;
      this._place(mesh, ox, oz);
      rec.meshes.push(mesh);
      rec.geometries.push(g);
    }
    if (hw && hw.road.indices.length > 0) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(hw.road.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(hw.road.normals), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(hw.road.uvs), 2));
      g.setAttribute('laneParam', new T.BufferAttribute(new Float32Array(hw.road.lanes), 3));
      g.setIndex(hw.road.indices);
      // Shaded like the engine's road ribbon, whose normals three.js computes.
      if (typeof g.computeVertexNormals === 'function') g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this._pavingMaterial());
      mesh.name = 'world-scenery-paving-' + c;
      mesh.receiveShadow = true;
      this._place(mesh, ox, oz);
      rec.meshes.push(mesh);
      rec.geometries.push(g);
    }
    this.chunks.set(c, rec);
    this.stats.builds += 1;
  }

  _place(mesh, ox, oz) {
    mesh.position.set(ox, 0, oz);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
  }

  _dropChunk(c, rec, replacing) {
    for (const mesh of rec.meshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    for (const g of rec.geometries) {
      try {
        g.dispose();
      } catch (_e) {
        /* disposed anyway */
      }
    }
    this.chunks.delete(c);
    if (!replacing) this.stats.disposed += 1;
  }

  _clearChunks() {
    for (const [c, rec] of Array.from(this.chunks)) this._dropChunk(c, rec);
  }

  _fail(e) {
    this.failed = String(e && e.message ? e.message : e);
    console.error('WorldRoads scenery disabled: ' + this.failed);
    try {
      this._clearChunks();
      if (this.mapLayer) this.mapLayer.clear();
      if (this.waterLayer) this.waterLayer.clear(this);
      this.clearTestBox();
      if (this.root && this.root.parent) this.root.parent.remove(this.root);
    } catch (_e) {
      /* already off */
    }
  }

  // --- test box ----------------------------------------------------------------

  /**
   * Place a grey box `ahead` metres along the road from the car (to the
   * nearest node), `side` metres to the right of the centre line, standing on
   * the road surface (+ `offset` m). It uses the scenery material, so it shows
   * how the environment lights and fogs the scenery. One box at a time.
   */
  testBox(opts) {
    const o = opts || {};
    const ahead = scFinite(o.ahead) ? o.ahead : 30;
    const side = scFinite(o.side) ? o.side : 0;
    const size = scFinite(o.size) && o.size > 0 ? Math.min(o.size, 50) : 2;
    const offset = scFinite(o.offset) ? o.offset : 0;
    if (this.failed) return { ok: false, code: 'scenery_failed', message: this.failed };
    const road = this.h && this.h.roadState;
    const car = road && road.vehicleNode;
    if (!car) return { ok: false, code: 'not_attached', message: 'the engine is not attached yet' };
    try {
      this._ensureRoot();
    } catch (e) {
      this._fail(e);
      return { ok: false, code: 'scenery_failed', message: this.failed };
    }
    let n = car;
    let walked = 0;
    if (ahead >= 0) {
      while (n.next && walked + Math.hypot(n.next.p.x - n.p.x, n.next.p.z - n.p.z) <= ahead + 5) {
        walked += Math.hypot(n.next.p.x - n.p.x, n.next.p.z - n.p.z);
        n = n.next;
      }
    } else {
      while (n.prev && walked + Math.hypot(n.prev.p.x - n.p.x, n.prev.p.z - n.p.z) <= -ahead + 5) {
        walked += Math.hypot(n.prev.p.x - n.p.x, n.prev.p.z - n.p.z);
        n = n.prev;
      }
      walked = -walked;
    }
    this.clearTestBox();
    const T = this.three.classes;
    const g = new T.BufferGeometry();
    const a = scBoxArrays(size);
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(a.positions), 3));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(a.normals), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(a.colours), 3));
    g.setIndex(a.indices);
    g.computeBoundingSphere();
    const mesh = new T.Mesh(g, this.material);
    mesh.name = 'world-scenery-testbox';
    const x = n.p.x + side * n.n.x;
    const z = n.p.z + side * n.n.z;
    const y = n.p.y + size / 2 + offset;
    mesh.position.set(x, y, z);
    mesh.rotation.y = -n.a;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    this.box = { mesh: mesh, geometry: g, node: n.i, x: x, y: y, z: z, size: size, ahead: Math.round(walked * 100) / 100 };
    return { ok: true, node: n.i, x: x, y: y, z: z, size: size, ahead: this.box.ahead };
  }

  clearTestBox() {
    const b = this.box;
    if (!b) return false;
    if (b.mesh.parent) b.mesh.parent.remove(b.mesh);
    try {
      b.geometry.dispose();
    } catch (_e) {
      /* disposed anyway */
    }
    this.box = null;
    return true;
  }

  // --- state -------------------------------------------------------------------

  state() {
    let triangles = 0;
    let vertices = 0;
    let meshes = 0;
    const kits = {};
    const objects = { overpass: 0, gantry: 0 };
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      meshes += rec.meshes.length;
      for (const r of rec.runs) kits[r.kit] = (kits[r.kit] || 0) + 1;
      for (const o of rec.objects) objects[o.type] = (objects[o.type] || 0) + 1;
    }
    const scene = this.root ? scSceneOf(this.root) : null;
    const map = this.mapLayer ? this.mapLayer.state() : null;
    return {
      active: true,
      enabled: this.on,
      attached: !!this.h,
      failed: this.failed,
      three: this.three ? Object.assign({}, this.three.sources) : null,
      chunkNodes: this.chunkNodes,
      layout: { chunkNodes: this.chunkNodes, behind: this.behind, ahead: this.ahead, buildsPerPass: this.buildsPerPass },
      range: this.range ? { from: this.range[0] * this.chunkNodes, to: (this.range[1] + 1) * this.chunkNodes } : null,
      chunks: this.chunks.size,
      // Meshes in the scene: one draw call each (the map layer's included).
      meshes: meshes + (map ? map.meshes : 0) + (this.box ? 1 : 0),
      triangles: triangles + (map ? map.triangles : 0),
      vertices: vertices + (map ? map.vertices : 0),
      // Map worlds: kept buildings that come closer to the road than the
      // clearance rule allows (0 when the plan holds; none elsewhere).
      violations: map ? map.violations : 0,
      map: map,
      water: this.waterLayer ? this.waterLayer.state() : null,
      kits: kits,
      objects: objects,
      paving: this.paving ? this.paving.source : null,
      builds: this.stats.builds,
      rebuilds: this.stats.rebuilds,
      disposed: this.stats.disposed,
      resets: this.stats.resets,
      testBox: this.box ? { node: this.box.node, x: this.box.x, y: this.box.y, z: this.box.z, size: this.box.size, ahead: this.box.ahead } : null,
      env: scEnvState(scene),
    };
  }

  /**
   * Chunks for tests and debugging: [{ c, nodes: [from, to], runs, triangles,
   * vertices, mesh, meshes, objects, walls }], mesh being the name of the
   * chunk's solid mesh in the scene (null for a chunk with none), meshes the
   * names of all its meshes.
   */
  _debugChunks() {
    const cn = this.chunkNodes;
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => {
        const solid = r.meshes.find((m) => m.material === this.material);
        return {
          c: r.c,
          nodes: [r.c * cn, (r.c + 1) * cn],
          runs: r.runs.slice(),
          triangles: r.triangles,
          vertices: r.vertices,
          mesh: solid ? solid.name : null,
          meshes: r.meshes.map((m) => m.name),
          objects: r.objects.map((o) => Object.assign({}, o)),
          walls: r.walls.map((w) => Object.assign({}, w)),
        };
      });
  }

  /** Map-layer chunks for tests and debugging (empty outside map worlds). */
  _debugMapChunks() {
    return this.mapLayer ? this.mapLayer._debugChunks() : [];
  }

  _debugMapBuilding(id) {
    return this.mapLayer ? this.mapLayer._debugBuilding(id) : null;
  }
}

/** One mesh's arrays from two (positions, normals, colours, indices). */
function scMergeArrays(a, b) {
  const base = a.positions.length / 3;
  return {
    positions: a.positions.concat(b.positions),
    normals: a.normals.concat(b.normals),
    colours: a.colours.concat(b.colours),
    indices: a.indices.concat(b.indices.map((i) => i + base)),
  };
}

/** A box of edge `size` centred on the origin: 6 faces of 4 vertices, outward normals. */
function scBoxArrays(size) {
  const h = size / 2;
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  // Each face: normal axis and sign, and two in-plane axes wound so that
  // (u x v) points along the normal.
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [nn, u, v] of faces) {
    const base = positions.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(h * (nn[0] + su * u[0] + sv * v[0]), h * (nn[1] + su * u[1] + sv * v[1]), h * (nn[2] + su * u[2] + sv * v[2]));
      normals.push(nn[0], nn[1], nn[2]);
      colours.push(SC_BOX_COLOUR[0], SC_BOX_COLOUR[1], SC_BOX_COLOUR[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions: positions, normals: normals, colours: colours, indices: indices };
}


/* --- WorldRoads.js --- */
/**
 * Public facade for guided worlds, exposed as `window.WorldRoads`
 * (worlds-plan.md §4).
 *
 * The engine keeps its single linked-list road. When a guided world is
 * active, the patched midline generator asks this facade for the steering
 * scalar of every new node instead of deriving it from the heightmap feelers
 * (seam S1), for the pose of node 0 (seam S2), for the lane stamp and speed
 * limit of every new node when the world has a lane table (seam S3), for the
 * terrain profile the heightmap is built from (seam S4) and for the roadside
 * decoration of every node when the world has a decoration table (seam S5).
 * Terrain flattening, road mesh, physics, traffic, autodrive and metrics read
 * the nodes as they always do. Saved progress is keyed per world (S6) and the
 * facade follows the drive (S7).
 *
 * A test world's steers come from its table. A synthetic world (highway,
 * suburban, urban) has no table: when the engine starts a road it names its
 * seed (_engineBegin), and the steers come from a generator laid out from
 * that seed (packages/world-plan/src/synth/, corridor/steer.js), endlessly.
 *
 * Suburban worlds (WP18). Beside the collector stand detached houses and
 * cul-de-sacs, planned from the same seed chunk by chunk
 * (packages/world-plan/src/suburb/plan.js) as the engine creates the road's
 * nodes, placed on the live road from its first node
 * (scenery/source-suburb.js) and streamed by the map layer. Their footprints
 * and paving keep trees out (_builtAt, _clearAt) and the paving grass
 * (_pavedAt); a cul-de-sac's mouth cuts the kerb like a map world's side
 * street. A chunk's content does not depend on where the road lies or which
 * chunk was planned first: scenery.hashes(from, to) is the same after a
 * reload and in Node.
 *
 * Urban worlds (WP19) work the same way: the road walks a lattice of blocks
 * (synth/urban.js), and the urban plan (packages/world-plan/src/urban/
 * plan.js, scenery/source-urban.js) lines it with a street wall, chamfered
 * corner buildings, cross streets and paving up to the facades.
 *
 * The world is read once per page load. `set()` stores the intent for the next
 * load and `apply()` reloads, the same model as `LaneRoads` and the seed.
 *
 * Traffic hand (WP11). The rural road and every guided world by default keep
 * left-hand traffic. A highway or test world may set `hand: 'right'` (spec
 * suffix `;hand:right`): lane positions stay measured toward the ego's side of
 * the road, and the engine, traffic, metrics and the highway kit turn them to
 * the driver's right instead of the left (_hand()). A map world's hand is
 * pinned in the registry.
 *
 * Map worlds (WP15). A map world's road comes from a pinned corridor.json
 * (maps/<mapId>/<ver>/), which the loader (loader.js) fetches with the route
 * and the world pack's manifest and checks link by link against the pins.
 * Meanwhile the engine waits (_defer holds its generate()). When the chain
 * checks out, the corridor's steer table, lanes, roadside and start pose
 * become the active world's and the engine builds the road; the facade then
 * knows the OpenStreetMap edge under every node and the projection between
 * world coordinates and WGS84. When it does not, the engine never builds a
 * road: a blocking overlay says why, `map()` and the 'loadError' event carry
 * the error, and nothing falls back to another road.
 *
 * Map scenery (WP16). Once the chain checks out, and before the engine builds
 * the road, the pack's buildings and streets are planned along the corridor
 * (scenery/source-osm.js): buildings kept, shrunk or dropped by the clearance
 * rule, side streets cut where they meet the road, kerb gaps at their mouths.
 * The scenery layer streams them (scenery/build-buildings.js), and every
 * kept footprint clears the trees and field walls round it (_builtAt,
 * _clearAt).
 *
 * API:
 *   WorldRoads.get()              -> stored world config (applies on next load)
 *   WorldRoads.set(specOrConfig)  -> { ok, value } | { ok: false, code, message }
 *   WorldRoads.reset()            -> back to the rural road (next load)
 *   WorldRoads.apply()            -> reload so the stored world takes effect
 *   WorldRoads.check(specOrConfig)-> validate without storing: { ok, value,
 *                                    spec, id, suffix, guided, hand, lanes,
 *                                    deco } or the error set() would return
 *   WorldRoads.subscribe(fn)      -> fn(cfg) when the stored world changes
 *   WorldRoads.list()             -> { kinds, terrains, decoProfiles, maps, tests }
 *   WorldRoads.active()           -> the world this page runs (always an object;
 *                                    guided: false and terrain: null for rural;
 *                                    hand: 'left' | 'right';
 *                                    lanes: true when it stamps its own lanes;
 *                                    deco: true when it decorates its roadside)
 *   WorldRoads.hand()             -> traffic hand of this page: 'left' | 'right'
 *   WorldRoads.terrain()          -> terrain profile of the active world (a
 *                                    copy), or null for native terrain
 *   WorldRoads.segments()         -> active steer table as [count, steer] pairs
 *                                    (null for rural and synthetic worlds)
 *   WorldRoads.steerAt(k)         -> steer that creates node k + 1 (0 beyond)
 *   WorldRoads.synth()            -> a synthetic world's generator: { kind,
 *                                    version, seed, seedSource ('engine' once
 *                                    the engine has named it), features,
 *                                    laidOutMetres, corridor, rules }, or null
 *   WorldRoads.lanes()            -> active lane table as [count, { forward,
 *                                    backward, width, vmax }] pairs, or null
 *   WorldRoads.stampAt(k)         -> lane stamp of node k { laneTotal,
 *                                    laneDivRatio, laneEgoRatio, laneWidth,
 *                                    laneIsDefault, w, vmax }, or null when the
 *                                    world has no lane table (vmax in m/s)
 *   WorldRoads.stampsLanes(c?)    -> whether the stored world (or config c)
 *                                    stamps its own lanes
 *   WorldRoads.deco()             -> active decoration table as [count,
 *                                    profile] pairs, or null
 *   WorldRoads.decoAt(k)          -> decoration of node k { name, walls, signs,
 *                                    grass, trees }, or null when the world
 *                                    has no decoration table
 *   WorldRoads.clearAt(x, z)      -> true when trees and field walls are
 *                                    cleared at world (x, z), from the raster
 *                                    the engine fills as the road is generated
 *                                    (and a map world's building footprints)
 *   WorldRoads.live()             -> { attached, vehicleIndex, routeEndNode,
 *                                      routeEnded, steerErrors, edge,
 *                                      clearCells, builtCells }
 *   WorldRoads.map()              -> a map world's chain and load state:
 *                                    { state: 'loading' | 'ready' | 'failed',
 *                                    name, spec, hand, world { id, version,
 *                                    sha256 }, route, corridor (SHA-256s),
 *                                    origin { lat, lon }, nodes, routeEndNode,
 *                                    edges, junctions, licence, osmBase, ms,
 *                                    error { code, file, message }, draft },
 *                                    or null; draft is true on map:draft
 *   WorldRoads.draft()            -> the draft route stored in this browser
 *                                    (world-viewer.html), driven as map:draft:
 *                                    { map, world, worldSha256, hand, label,
 *                                    created, length, waypoints, routeSha256,
 *                                    corridorSha256 }, or null
 *   WorldRoads.roadAt(k)          -> the OpenStreetMap edge under node k of a
 *                                    loaded map world { node, edge, dir, name,
 *                                    ref, cls, junctions (OSM node ids crossed
 *                                    at k, or null) }, or null (other worlds,
 *                                    the lead-in before node 0, the run-out)
 *   WorldRoads.toLocal(lat, lon)  -> { x, z } world metres of a loaded map
 *                                    world, or null without a geographic
 *                                    reference
 *   WorldRoads.toWgs84(x, z)      -> { lat, lon } degrees, or null likewise
 *   WorldRoads.error()            -> why ?world= was rejected, or null
 *   WorldRoads.progressSuffix(c?) -> saved-progress key suffix of the stored
 *                                    world (or of config c)
 *   WorldRoads.on(type, fn)       -> 'attach' | 'routeEnd' | 'reset' |
 *                                    'steerError' (first one per load) |
 *                                    'load' (a map world's chain checked out) |
 *                                    'loadError' (it did not) | 'edge' (the
 *                                    car moved onto another map edge);
 *                                    returns an unsubscribe function
 *   WorldRoads.scenery            -> the scenery layer (WP8: kerbs and
 *                                    sidewalks of kerbed zones; WP10: the
 *                                    highway kit of motorway zones; WP16: a
 *                                    map world's buildings and side streets;
 *                                    WP18: a suburban world's houses and
 *                                    cul-de-sacs; WP19: an urban world's
 *                                    street wall and cross streets; streamed
 *                                    along the road): state() (with
 *                                    `violations` and a `map` section in map,
 *                                    suburban and urban worlds),
 *                                    enabled(on?), features(from, to)
 *                                    (overpasses, gantries and noise walls by
 *                                    node), hashes(from, to) (a suburban or
 *                                    urban world's chunk hashes), testBox({ ahead,
 *                                    side, size, offset }), clearTestBox()
 *
 * Open worlds (WP20, worlds-plan Appendix X). `open:<pack>` drives every
 * street of a pinned world pack. The pack is fetched and checked at boot
 * (loader.js loadOpenWorld) while the engine waits (_defer), then indexed
 * (packages/world-plan/src/open/tiles.js). The engine's road is an idle
 * straight dummy 25 km west of the town, hidden; the map layer streams the
 * pack's tiles round the car (scenery/source-open.js); the physics asks
 * _openGround what the wheels are on and _openPose where to put the car.
 * open() describes the load and where the car is on the network (street,
 * direction, lane, speed limit, tile, metres driven, odometer, wrong way,
 * inside the town); live().open repeats the car's part, roadAt() names the
 * car's street, locate(x, z, h) any point's, and the `edge` event fires when
 * it changes. Junction pads and sidewalks are paved (WP21, worlds-plan
 * Appendix Y): _openGround answers 3 on a sidewalk, which stands
 * _openKerb metres high. The engine's odometer and wrong-way warning follow
 * _openNode(). Where the car is is saved per pack in
 * localStorage['pd-open-pose:<pack>'] ({ v: 1, x, z, h, metres }) every few
 * seconds and when the page hides; a reload starts there (start.source
 * 'saved') unless &openStart= says otherwise, and the odometer runs on from
 * the saved metres. openForget() drops it. The autopilot and traffic stay off.
 *
 * Query parameters (persisted like ?seed=):
 *   ?world=rural | highway | suburban | urban | test:<name> |
 *          test:seg:<count>x<steer>,... | map:<id>@<ver> |
 *          open:<pack>, a highway,
 *          suburban, urban or test spec optionally ending in ;hand:right
 *          (right-hand traffic)
 *   ?map=<id>@<ver>               short for ?world=map:<id>@<ver>
 *   &worldPose=x,z,heading        pose of node 0, test worlds only
 *   &openStart=x,z,heading        start pose of an open world (heading:
 *                                 forward = (sin h, cos h)); not stored
 * A later set() / reset() removes them from the address bar, so the reload
 * that applies the new world is not overridden by the old URL.
 *
 * In a page with a document, a "world" section in the settings sidebar
 * (WorldPanel) shows the active world and stores another one.
 *
 * Engine contract (underscore members, read by patched engine code; see
 * scripts/build-main.js):
 *   _on()             boolean, constant for the page
 *   _hand()           1 left-hand traffic, -1 right-hand; constant for the
 *                     page (1 on the rural road)
 *   _steer(k)        pure function of k (the loader fast-forwards and may
 *                     restart); 0 beyond the table, the endless run-out
 *   _pose0()          { x, z, a } of node 0, or null for the native origin
 *   _lanes()          boolean, constant for the page: the world stamps every
 *                     node's lanes, so LaneRoads changes must not restamp them
 *   _stamp(k)         lane stamp of node k (a fresh object, as stampAt), or
 *                     null to keep the LaneRoads stamp
 *   _deco()           boolean, constant for the page: the world has a
 *                     decoration table, so the engine's decoration gates run
 *   _decoAt(k)        shared frozen { name, walls, signs, grass, trees } of
 *                     node k, or null where the engine decorates as usual
 *   _decoNode(node)   called with every new node once its lanes are stamped:
 *                     adds the segment two nodes back (both normals final) to
 *                     the clear raster; returns _decoAt(node.i)
 *   _clearAt(x, z)    trees and field walls cleared at world (x, z)
 *   _builtAt(x, z)    a map world's building (or a suburban world's house or
 *                     cul-de-sac, an urban world's building or cross street)
 *                     stands in the 10 m cell of world (x, z) or next to it,
 *                     or the ground there is carved for water: no near tree
 *                     there either
 *   _paves()          boolean, constant for the page: the world has paving
 *                     off the road (a suburban world's cul-de-sacs, an urban
 *                     world's cross streets) or may carve water (a map world)
 *   _pavedAt(x, z)    world (x, z) lies on, or within a grass blade's reach
 *                     of, that paving, or on carved ground: no grass there
 *   _carveOn()        boolean, constant for the page: a map world, whose
 *                     terrain may be carved for water (WP23)
 *   _carve(x, z)      metres the terrain at world (x, z) is lowered by
 *                     (water/carve.js wcDepth), 0 away from water and until
 *                     the map has loaded
 *   _bridge(node)     true when a new node of a map world's route lies on a
 *                     bridge edge of the pack (bridge=yes) over carved
 *                     ground: the engine makes it a bridge (node.bridge) with
 *                     a deck the carved ground shows under (node.wrDeck)
 *   _apron(k, w)      metres beyond the engine's verge where the terrain is
 *                     held at road level at node k of half-width w (the
 *                     pavement of its kit, or the highway kit's cross-section,
 *                     plus a margin), 0 where the engine's verge stays
 *   _walls(k, w)      { left, right } collision walls of node k of half-width
 *                     w, metres from the centre line on the driver's left and
 *                     right (the highway kit's guardrail and median barrier,
 *                     swapped in right-hand traffic), or null for none
 *   _terrain()        fresh { heightmap, roadWidth, smoothWindow } replacing
 *                     the topography's, or null to keep it (Hills scene only)
 *   _suffix()         saved-progress suffix of the active world
 *   _defer(run)       called when the engine is about to build the road (its
 *                     generate()): false to go ahead now; true while a map
 *                     world's corridor is loading (run() is called once it
 *                     checks out; only the latest run is kept) or after it
 *                     failed to load (run() is never called)
 *   _engineBegin({ seed, initial })  the engine starts a road from this seed
 *                     (each load and live regeneration, before the first
 *                     _steer), with the car at node `initial`; a synthetic
 *                     world lays its road out from the seed, a suburban or
 *                     urban one plans its buildings from a little behind
 *                     `initial`
 *   _engineAttach(h)  { roadState, ego, sceneConfig, THREE, world } once the
 *                     car is placed (THREE: the engine's three.js module,
 *                     world: its world manager, whose container the scenery
 *                     hangs from)
 *   _engineUpdate(dt) every frame while attached
 *   _engineReset()    the engine is regenerating the road
 *   _engineSteerError(k, detail)  a steer was unusable; the engine went straight
 *   _open()           boolean, constant for the page: an open world runs
 *   _openGround(x, z) 0 a carriageway or a junction pad, 1 the verge band, 2
 *                     the ground, 3 a sidewalk (open worlds)
 *   _openKerb         a sidewalk's height above the ground (m)
 *   _openNode()       { dist, wrongWay }: the odometer (m) and whether the car
 *                     drives against a one-way street, or null
 *   _openPose(x, z, h) where setPose puts the car in an open world: the start
 *                     pose the first time (and again while the car stands
 *                     within 1 m of it, not yet driven: the engine places it
 *                     twice while it starts), then the nearest street to
 *                     (x, z) in its legal direction nearest heading h;
 *                     { x, z, h }
 *   _openWall(x, z, out, cx, cz, h, wheels)  the wall a wheel at (x, z)
 *                     meets in an open world (WP22): fills the engine's wall
 *                     fields of `out` (w, wi, wd, wn, ws, and wSolid) for the
 *                     car centred at (cx, cz), heading h, with wheel geometry
 *                     `wheels` ({ length, widthHalf }); wd measures the car's
 *                     body, not the wheel, against the wall; false when no
 *                     wall is near
 *   _openLane()       { off, half }: the car's offset from its lane's centre
 *                     (+ to the driver's left, as the metrics measure it) and
 *                     the lane's half-width, or null off the streets
 *   _openDrive(x, z, h, v, dt)  the open world's autopilot (WP24): where the
 *                     car at (x, z), heading h, speed v steers to and how fast
 *                     it may go, { x, z, speed, d }, { reset: true } when the
 *                     car is lost or stuck, or null (brake) before the pack
 *                     is ready or with no street near; it drives no faster
 *                     than the network traffic's cap (WP25: follow, yield)
 *   _openTraffic      the network traffic's toolkit for RoadTraffic's
 *                     network manager (WP25, Appendix AD): ready(),
 *                     failed(), create(seed), step(dt, ego), spawnPoint,
 *                     add, remove, eventPose(x, z, h, distance, lane),
 *                     occluded(x0, z0, x1, z1), state(), sim(), limits,
 *                     version
 */






















/**
 * The seed the engine will use, read as it reads it at load (localStorage
 * 'seed', overridden by a raw ?seed=), or null. Only a fallback: the engine
 * names its seed when it starts a road (_engineBegin).
 */
function readEngineSeed() {
  let seed = null;
  try {
    seed = typeof localStorage !== 'undefined' ? localStorage.getItem('seed') : null;
  } catch (_e) {
    seed = null;
  }
  try {
    const search = typeof window !== 'undefined' && window.location ? String(window.location.search || '') : '';
    for (const part of search.substring(1).split('&')) {
      const kv = part.split('=');
      if (kv[0] === 'seed' && kv[1] !== undefined) seed = kv[1];
    }
  } catch (_e) {
    /* keep what we have */
  }
  return seed ? String(seed) : null;
}

/** Generators of the synthetic kinds: PRNG stream, feature source, rules. */
const WORLD_SYNTH_SOURCES = {
  highway: { stream: HIGHWAY_STREAM, source: highwayFeatureSource, rules: HIGHWAY_RULES },
  suburban: { stream: SUBURBAN_STREAM, source: suburbanFeatureSource, rules: SUBURBAN_RULES },
  urban: { stream: URBAN_STREAM, source: urbanFeatureSource, rules: URBAN_RULES },
};

/**
 * Steer source of a synthetic world for a seed (packages/world-plan/src/synth/build.js, inlined).
 * `feature` is the feature source (an urban one carries the lattice walk its plan reuses).
 */
function buildSynth(generator, seed, source) {
  const def = WORLD_SYNTH_SOURCES[generator.kind];
  const feature = def.source(createSynthRng(seed, def.stream));
  const profile = createCurvatureProfile(feature);
  return { kind: generator.kind, version: generator.version, seed: seed, source: source, feature: feature, profile: profile, corridor: createSteerCorridor(profile), rules: def.rules };
}

function readWorldQuery() {
  try {
    return typeof window !== 'undefined' && window.location ? new URLSearchParams(window.location.search) : null;
  } catch (_e) {
    return null;
  }
}

/** Resolve the world for this page: ?world= / ?map= (persisted) or the stored one. */
function bootWorld(store) {
  const qs = readWorldQuery();
  const mapText = qs ? qs.get('map') : null;
  let spec = qs ? qs.get('world') : null;
  const poseText = qs ? qs.get('worldPose') : null;
  let error = null;
  if (qs && qs.get('worldSpike') != null) {
    console.warn('WorldRoads: ?worldSpike= was replaced by ?world=test:<name>; ignored');
  }
  if (mapText != null) {
    if (spec == null) spec = 'map:' + mapText;
    else console.warn('WorldRoads: both ?world= and ?map= given; ?map= ignored');
  }
  if (spec != null) {
    let res = parseWorldSpec(spec);
    if (res.ok && poseText != null) {
      const pose = parsePoseText(poseText);
      if (pose) res.value.pose = pose;
      else res = worldError('bad_pose', 'worldPose must be x,z,heading');
    }
    if (res.ok) res = store.set(res.value);
    if (!res.ok) {
      error = { code: res.code, message: res.message, source: 'query', spec: spec };
      console.warn('WorldRoads: ' + (mapText != null && spec === 'map:' + mapText ? '?map=' + mapText : '?world=' + spec) + ' rejected (' + res.code + ': ' + res.message + '); keeping the stored world');
    }
  } else if (poseText != null) {
    console.warn('WorldRoads: worldPose needs ?world=test:...; ignored');
  }
  const world = resolveWorld(store.get());
  if (world.map) {
    console.log('WorldRoads: map world ' + world.map.name + (world.map.draft ? ' (a draft route from this browser, not pinned; loading it; the road waits for it)' : ' (loading its corridor; the road waits for it)'));
  } else if (world.guided && world.generator) {
    console.log('WorldRoads: guided world ' + world.id + ' (endless, laid out from the scene seed by ' + world.generator.kind + ' v' + world.generator.version + ')');
  } else if (world.guided) {
    console.log('WorldRoads: guided world ' + world.id + ' (' + world.table.length + ' table nodes, then straight' + (world.lanes ? '; lane stamps for ' + world.stamps.nodes + ' nodes' : '') + (world.deco ? '; decoration for ' + world.decoCompiled.nodes + ' nodes' : '') + ')');
  }
  return { world: world, error: error };
}

/**
 * After the stored world changes, drop ?world= / ?map= / &worldPose= from the
 * address bar. They were persisted at boot, so nothing is lost, and leaving
 * them would make the next reload (apply(), content map.apply()) re-select
 * the old world.
 */
function dropWorldQuery() {
  try {
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('world') && !url.searchParams.has('map') && !url.searchParams.has('worldPose')) return;
    url.searchParams.delete('world');
    url.searchParams.delete('map');
    url.searchParams.delete('worldPose');
    window.history.replaceState(window.history.state, '', url.toString());
  } catch (_e) {
    /* best effort */
  }
}

/** set / reset through the facade: store, then clear a stale URL override. */
function setWorld(input) {
  const res = worldStore.set(input);
  if (res.ok) dropWorldQuery();
  return res;
}

/**
 * The draft route stored in this browser (world-viewer.html), registered as
 * map 'draft' before the stored world is read; null when none is stored or
 * it cannot be read (map:draft then answers no_draft).
 */
function readWorldDraft() {
  let text = null;
  try {
    text = typeof localStorage !== 'undefined' ? localStorage.getItem(WORLD_DRAFT_KEY) : null;
  } catch (_e) {
    return null;
  }
  if (text == null) return null;
  const res = decodeWorldDraft(text);
  if (!res.ok) {
    console.warn('WorldRoads: the stored draft route cannot be read (' + res.code + ': ' + res.message + '); map:draft is unavailable');
    return null;
  }
  setWorldDraftPin(res.value);
  return res.value;
}

const worldDraft = readWorldDraft();
const worldStore = new WorldStore();
const worldBoot = bootWorld(worldStore);
const worldActive = worldBoot.world;

// Nodes of the active steer table, or null (rural, an endless synthetic world,
// or a map world whose corridor has not arrived yet).
let worldTableNodes = worldActive.guided && worldActive.table && !worldActive.open ? worldActive.table.length : null;

/** Whether a world stamps its own lanes / decorates its roadside. A map world always does (its corridor carries both). */
function worldOwnLanes(world) {
  return !!(world && world.guided && (world.lanes || world.map));
}
function worldOwnDeco(world) {
  return !!(world && world.guided && (world.deco || world.map));
}

// Steer source of a synthetic world: built for the seed the engine names when
// it starts a road (_engineBegin), or for the seed read at load until then.
const worldBootSeed = readEngineSeed();
let worldSynth = null;

function synthActive() {
  if (!worldActive.generator) return null;
  if (!worldSynth) worldSynth = buildSynth(worldActive.generator, worldBootSeed || worldActive.generator.kind, worldBootSeed ? 'storage' : 'default');
  return worldSynth;
}

function describeSynth() {
  const s = synthActive();
  if (!s) return null;
  return {
    kind: s.kind,
    version: s.version,
    seed: s.seed,
    seedSource: s.source,
    features: s.profile.count(),
    laidOutMetres: Math.round(s.profile.length()),
    corridor: s.corridor.stats(),
    rules: JSON.parse(JSON.stringify(s.rules)),
  };
}

const worldLive = {
  attached: false,
  vehicleIndex: null,
  // The table creates nodes 1..length; node `length` is the real end of the
  // route and everything after it is the straight run-out. A synthetic world
  // has no end.
  routeEndNode: worldTableNodes,
  routeEnded: false,
  steerErrors: 0,
  firstSteerError: null,
  // Map worlds: id of the edge under the car (null off the route).
  edge: null,
};
let worldHandles = null;
// Index into the map's edge list under the car; -1 before the first report.
let worldEdgeIndex = -1;

// Cells where trees and field walls are cleared (seam S5). Filled from the
// live road as nodes are created, pruned behind the car. Its content is a
// pure function of the world's geometry, so an engine reset that rebuilds
// the same road needs no clear.
const worldClear = createClearRaster();
// Cells last cleared by a node this far behind the car are dropped.
const CLEAR_KEEP_BEHIND = 300;
let worldClearPrunedAt = -Infinity;
// Cells a map world's buildings stand in (WP16), filled once when the map
// loads and never pruned: an engine reset may rebuild the road from any node.
// A suburban world's houses and cul-de-sacs (WP18) as their chunks are
// planned, pruned behind the car like worldClear and cleared when the engine
// starts another road.
const worldBuilt = createClearRaster();
// Metres round a footprint kept clear of trees.
const BUILT_PAD = 1;

const worldListeners = {
  attach: new Set(),
  routeEnd: new Set(),
  reset: new Set(),
  steerError: new Set(),
  load: new Set(),
  loadError: new Set(),
  edge: new Set(),
  // An open world: the car started or stopped driving against a one-way
  // street (the engine's own wrongWay update follows _openNode()).
  wrongWay: new Set(),
  // An open world: the autopilot reached the end of a planned route.
  driveEnd: new Set(),
};

/** Validate a spec or config without storing it (see header). */
function checkWorld(input) {
  const res = normaliseWorld(input);
  if (!res.ok) return res;
  const world = resolveWorld(res.value);
  return {
    ok: true,
    value: res.value,
    spec: worldSpec(res.value),
    id: world.id,
    suffix: world.suffix,
    guided: world.guided,
    hand: world.hand,
    lanes: worldOwnLanes(world),
    deco: worldOwnDeco(world),
  };
}

function emitWorld(type, payload) {
  for (const fn of worldListeners[type]) {
    try {
      fn(payload);
    } catch (e) {
      console.error('WorldRoads: ' + type + ' listener failed', e);
    }
  }
}

function describeActive() {
  return {
    id: worldActive.id,
    kind: worldActive.kind,
    spec: worldActive.spec,
    label: worldActive.label,
    guided: worldActive.guided,
    hand: worldActive.hand,
    nodes: worldTableNodes,
    pose0: worldActive.pose0 ? Object.assign({}, worldActive.pose0) : null,
    suffix: worldActive.suffix,
    terrain: worldActive.terrain,
    lanes: worldOwnLanes(worldActive),
    deco: worldOwnDeco(worldActive),
  };
}

function activeTerrain() {
  return worldActive.guided && worldActive.terrain ? terrainProfile(worldActive.terrain) : null;
}

function steerOf(k) {
  if (!worldActive.guided || !(k >= 0)) return 0;
  if (worldActive.generator) return synthActive().corridor.steerAt(k);
  const table = worldActive.table;
  return table && k < table.length ? table[k] : 0;
}

function stampOf(k) {
  return worldActive.guided && worldActive.stamps ? stampAt(worldActive.stamps, k) : null;
}

function copyLanes(lanes) {
  return lanes ? lanes.map((s) => [s[0], Object.assign({}, s[1])]) : null;
}

/** Shared profile of node k, or null without a decoration table. */
function decoOf(k) {
  return worldActive.guided && worldActive.decoCompiled ? decoAt(worldActive.decoCompiled, k) : null;
}

/** As decoOf, but null where the engine keeps its own decoration. */
function engineDecoOf(k) {
  const d = decoOf(k);
  return d && !isNativeDeco(d) ? d : null;
}

/**
 * Add the road segment a -> b (b = node.prev, a = b.prev) to the clear
 * raster when its zone has a tree band. The segment belongs to a's zone and
 * its band to the slab between the normal lines of a and b, as the engine
 * projects. Called for every new node; by then the normals of a and b are
 * final (a node's normal is set when the next node is created).
 */
function rasterSegment(node) {
  const b = node && node.prev;
  const a = b && b.prev;
  if (!a || !a.p || !b.p || !a.n || !b.n) return;
  const d = decoOf(a.i);
  if (!d || !(d.trees > 0)) return;
  const wa = typeof a.w === 'number' && isFinite(a.w) ? a.w : 0;
  const wb = typeof b.w === 'number' && isFinite(b.w) ? b.w : 0;
  worldClear.add({
    ax: a.p.x, az: a.p.z, bx: b.p.x, bz: b.p.z,
    w: Math.max(wa, wb),
    trees: d.trees,
    node: a.i,
    start: { x: a.p.x, z: a.p.z, nx: a.n.x, nz: a.n.z },
    end: { x: b.p.x, z: b.p.z, nx: b.n.x, nz: b.n.z },
  });
}

function copyDeco(d) {
  return d ? { name: d.name, walls: d.walls, signs: d.signs, grass: d.grass, trees: d.trees } : null;
}

/** Street kit of node k's decoration zone (kits.js), or null. */
function kitOf(k) {
  return kitForProfile(decoOf(k));
}

/** Half-width w if usable, else the stamped one of node k, else null. */
function widthAt(k, w) {
  if (typeof w === 'number' && isFinite(w) && w > 0) return w;
  const s = stampOf(k);
  return s && s.w > 0 ? s.w : null;
}

/**
 * Metres of extra flat ground beyond the engine's verge at node k (seam S5
 * apron), for a carriageway of half-width w there (the highway kit's
 * cross-section grows with it).
 */
function apronOf(k, w) {
  const kit = kitOf(k);
  if (!kit) return 0;
  if (kit.highway) {
    const hw = widthAt(k, w);
    return hw ? highwayKitApron(hw) : 0;
  }
  return kit.apron;
}

/**
 * Traffic hand of the active world as a sign: 1 left-hand traffic (rural and
 * the default), -1 right-hand. Lane positions are measured toward the ego's
 * side of the road; this sign turns them into the driver's left (+) or right.
 */
function handSign() {
  return worldActive.guided && worldActive.hand === 'right' ? -1 : 1;
}

/**
 * Collision walls at node k, metres from the centre line ({ left, right } on
 * the driver's left and right): the guardrail face on the ego's outer side,
 * the foot of the median barrier on the other (left and right in left-hand
 * traffic, swapped in right-hand), or null where the kit has none.
 */
function wallsOf(k, w) {
  const kit = kitOf(k);
  if (!kit || !kit.highway) return null;
  const hw = widthAt(k, w);
  return hw ? highwayKitWalls(hw, handSign()) : null;
}

// Scenery layer: kerbs and sidewalks (WP8) and the highway kit (WP10) along
// the road of a world with a decoration table. Built only when one of its
// zones has a kerbed or a highway kit: at load, or for a map world once its
// corridor (and with it the decoration table) has arrived.
function worldHasKit(test) {
  if (!worldActive.guided || !worldActive.deco) return false;
  return worldActive.deco.some((s) => {
    const kit = kitForProfile(s[1]);
    return !!(kit && test(kit));
  });
}
let worldHasHighway = false;

// The scene seed the engine named (_engineBegin), or the one read at load.
// The highway kit lays its overpasses, gantries and noise walls out from it.
let worldSeed = { seed: worldBootSeed || 'highway', source: worldBootSeed ? 'storage' : 'default' };
let worldFeatures = null;

function featuresActive() {
  if (!worldHasHighway) return null;
  if (!worldFeatures || worldFeatures.seed !== worldSeed.seed) {
    worldFeatures = { seed: worldSeed.seed, layout: createHighwayFeatures(createSynthRng(worldSeed.seed, HIGHWAY_KIT_STREAM)) };
  }
  return worldFeatures.layout;
}

let worldScenery = null;
// The map layer's source: a map world's scenery plan (source-osm.js), once
// its chain has loaded; a suburban world's suburb proxy (below), from load.
let worldMapSource = null;

// --- Suburban (WP18) and urban (WP19) worlds -----------------------------------
// The buildings and side streets are planned from the seed the engine names,
// in the plan's own frame, and placed on the live road from its first node
// (source-suburb.js, source-urban.js). A chunk is planned as the engine
// creates its nodes, from a little behind the start node on, so its
// footprints are in the clear raster before the engine decorates the terrain
// round them. (The names say suburb; an urban world takes the same path.)
const WORLD_URBAN = !!(worldActive.generator && worldActive.generator.kind === 'urban');
const WORLD_SUBURB = WORLD_URBAN || !!(worldActive.generator && worldActive.generator.kind === 'suburban');
// Chunks are planned from this many nodes behind the engine's start node.
const WORLD_SUBURB_BEHIND = 100;
// The engine's start node (_engineBegin), or 0 until it names it.
let worldStartNode = 0;
let worldSuburb = null;

/** A capsule (from p to q, radius r) as a box in the clear raster. */
function markCapsule(px, pz, qx, qz, r, k1) {
  const dx = qx - px;
  const dz = qz - pz;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * r;
  const nz = (dx / l) * r;
  const ex = (dx / l) * r;
  const ez = (dz / l) * r;
  worldBuilt.addRing([px + nx - ex, pz + nz - ez, qx + nx + ex, qz + nz + ez, qx - nx + ex, qz - nz + ez, px - nx - ex, pz - nz - ez], k1, BUILT_PAD);
}

/** Mark a placed chunk's buildings, cul-de-sac or cross streets in the clear raster. */
function markSuburbChunk(c, rec) {
  for (const b of rec.buildings) worldBuilt.addRing(b.outer, Math.ceil(b.k1), BUILT_PAD);
  const k1 = Math.ceil(rec.k1);
  for (const p of rec.paves || []) markCapsule(p.px, p.pz, p.qx, p.qz, p.r1, k1);
  const s = rec.stub;
  if (!s) return;
  // The street and its sidewalks as a box, the turning circle as a 16-gon.
  const dx = s.qx - s.px;
  const dz = s.qz - s.pz;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * s.r1;
  const nz = (dx / l) * s.r1;
  worldBuilt.addRing([s.px + nx, s.pz + nz, s.qx + nx, s.qz + nz, s.qx - nx, s.qz - nz, s.px - nx, s.pz - nz], k1, BUILT_PAD);
  const ring = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ring.push(s.bx + s.r2 * Math.cos(a), s.bz + s.r2 * Math.sin(a));
  }
  worldBuilt.addRing(ring, k1, BUILT_PAD);
}

/** The suburb (or urban) source of the seed the road is laid out from (rebuilt when it changes). */
function suburbActive() {
  if (!WORLD_SUBURB) return null;
  const syn = synthActive();
  if (!worldSuburb || worldSuburb.seed !== syn.seed) {
    if (worldSuburb) worldBuilt.clear();
    const corridor = syn.corridor;
    const opts = {
      seed: syn.seed,
      steerAt: (k) => corridor.steerAt(k),
      widthAt: (k) => {
        const s = stampOf(k);
        return s && s.w > 0 ? s.w : null;
      },
      outerAt: (k) => {
        const kit = kitOf(k);
        return kit && kit.kerb ? kitOuter(kit) : 0;
      },
      onChunk: markSuburbChunk,
    };
    // The urban plan walks the corridor's own lattice walk.
    if (WORLD_URBAN) opts.walk = syn.feature && syn.feature.walk;
    worldSuburb = WORLD_URBAN ? createUrbanSource(opts) : createSuburbSource(opts);
  }
  return worldSuburb;
}

// Index of the last node seen: a node at or before it means the engine
// started the road over (a retry from node 0 with another heading).
let worldSuburbLast = -1;

/** A new node of a suburban road: place the plan on the road, plan its chunk. */
function suburbNode(node) {
  const src = suburbActive();
  if (!src || !node || !Number.isInteger(node.i) || node.i < 0) return;
  if (node.i <= worldSuburbLast && src.aligned()) {
    src.unalign();
    worldBuilt.clear();
  }
  worldSuburbLast = node.i;
  if (!src.aligned() && !src.align(node)) return;
  const from = Math.max(0, worldStartNode - WORLD_SUBURB_BEHIND);
  if (node.i >= from) src.planTo(node.i, from);
}

// What the map layer and the kerbs read: always the current seed's source.
const worldSuburbProxy = WORLD_SUBURB
  ? {
    chunkNodes: WORLD_URBAN ? URBAN_CHUNK : SUBURB_CHUNK,
    gapAt: (side, k) => suburbActive().gapAt(side, k),
    wanted: (k, ahead, behind) => suburbActive().wanted(k, ahead, behind),
    items: (c) => suburbActive().items(c),
    findBuilding: (id) => suburbActive().findBuilding(id),
    state: () => suburbActive().state(),
  }
  : null;
if (worldSuburbProxy) worldMapSource = worldSuburbProxy;

/** Chunk hashes of a suburban or urban world's plan, chunks from..to (WP18, WP19 acceptance). */
function suburbHashes(from, to) {
  const src = suburbActive();
  if (!src) return { ok: false, code: 'no_suburb', message: 'only a suburban or urban world plans its buildings from the seed' };
  const a = Math.floor(Number(from));
  const b = Math.floor(Number(to));
  if (!isFinite(a) || !isFinite(b) || a < 0 || b < a) return { ok: false, code: 'bad_range', message: 'from and to must be chunk indices with 0 <= from <= to' };
  if (b - a >= 256) return { ok: false, code: 'bad_range', message: 'at most 256 chunks at a time' };
  return { ok: true, kind: src.kind, seed: src.seed, version: src.version, chunkNodes: src.chunkNodes, from: a, to: b, hashes: src.hashes(a, b) };
}

// Water (WP23, route-mode half): the pack's water zones carved into the
// terrain (water/carve.js), within WORLD_CARVE_REACH metres of the pack's
// streets and buildings, and drawn by the scenery's water layer (water.js).
// Built once the map is adopted, before the engine builds the road.
const WORLD_CARVE_REACH = 1500;
let worldCarve = null;
// Ids of the pack's bridge edges (bridge=yes), once the map is adopted.
let worldBridgeEdges = null;

/** The carve of a loaded map world's water zones, or null (no water, or it failed). */
function buildCarve(rt) {
  const zones = rt && rt.pack && rt.pack.areas && rt.pack.areas.zones;
  if (!Array.isArray(zones) || !zones.some((z) => z && z.kind === 'water')) return null;
  try {
    const t0 = scNow();
    const box = scPackBox(rt.pack);
    const R = WORLD_CARVE_REACH;
    const clip = box ? { x0: box.x0 - R, z0: box.z0 - R, x1: box.x1 + R, z1: box.z1 + R } : null;
    const carve = wcBuild(zones, clip ? { clip } : {});
    carve.ms = Math.round((scNow() - t0) * 10) / 10;
    if (!carve.box) return null;
    const st = carve.stats;
    console.log('WorldRoads: map water carved in ' + carve.ms + ' ms (' + st.zones + ' water zones, ' + st.km2 + ' km² of water)');
    return carve;
  } catch (e) {
    console.error('WorldRoads: map water not carved', e);
    return null;
  }
}

/**
 * True when node `node` of a map world's route is a bridge over water: its
 * edge is one of the pack's bridges, and the ground under its carriageway or
 * just beyond it (a bank's reach) is carved.
 */
function bridgeNode(node) {
  if (!worldCarve || !worldBridgeEdges || worldBridgeEdges.size === 0 || !node || !node.p || !Number.isInteger(node.i)) return false;
  const e = mapEdgeIndex(node.i);
  if (e < 0 || !worldBridgeEdges.has(worldMap.runtime.edges[e].id)) return false;
  if (carvedAt(node.p.x, node.p.z)) return true;
  const n = node.n;
  const r = (node.w > 0 ? node.w : 3) + WC_LIMITS.bank;
  return !!n && (carvedAt(node.p.x + n.x * r, node.p.z + n.z * r) || carvedAt(node.p.x - n.x * r, node.p.z - n.z * r));
}

/** True when the ground at world (x, z) is carved for water. */
function carvedAt(x, z) {
  return !!worldCarve && wcDepth(worldCarve, x, z) > 0;
}

/** Build the scenery layer for the active decoration table or map (once). */
function initScenery() {
  if (worldScenery) return;
  worldHasHighway = worldHasKit((kit) => kit.highway);
  if (!worldHasKit((kit) => kit.kerb || kit.highway) && !worldMapSource && !worldCarve) return;
  const terrain = activeTerrain();
  worldScenery = new WorldScenery({
    kitAt: kitOf,
    layout: worldHasHighway ? SC_HIGHWAY_LAYOUT : null,
    features: featuresActive,
    featuresKey: () => (worldHasHighway ? 'hk' + HIGHWAY_KIT_VERSION + ':' + worldSeed.seed : ''),
    hand: handSign(),
    map: worldMapSource,
    water: worldActive.map ? { carve: () => worldCarve, ground: terrain && terrain.heightmap ? terrain.heightmap.heightOffset : 0 } : null,
  });
}
initScenery();

/**
 * Plan a loaded map world's scenery (WP16) and clear trees and field walls
 * from its building footprints. null (and no map layer) if planning fails:
 * the road is drivable without it.
 */
function planMapScenery(rt) {
  let src = null;
  try {
    src = createMapSource(rt);
  } catch (e) {
    console.error('WorldRoads: map scenery not planned', e);
    return null;
  }
  if (!src) return null;
  for (const b of src.plan.buildings) worldBuilt.addRing(b.outer, Math.ceil(b.k1), BUILT_PAD);
  const s = src.plan.stats;
  console.log('WorldRoads: map scenery planned in ' + src.ms + ' ms (' + s.kept + ' buildings, ' + s.shrunk + ' shrunk, ' + s.dropped + ' dropped; ' + s.streets + ' side streets, ' + s.mouths + ' junction mouths; ' + s.violations + ' clearance violations)');
  return src;
}

// --- Map worlds (WP15) ------------------------------------------------------
// The corridor is fetched and checked (loader.js) while the page loads; the
// engine's generate() waits for it (_defer). `runtime` is the decoded chain.
const worldMap = worldActive.map
  ? { state: 'loading', name: worldActive.map.name, pin: worldActive.map.pin, runtime: null, error: null, ms: null, run: null }
  : null;

/** Make the checked corridor the active world's road, then let the engine build it. */
function adoptMap(rt) {
  worldActive.segments = rt.segments;
  worldActive.table = rt.table;
  worldActive.lanes = rt.lanes;
  worldActive.stamps = rt.stamps;
  worldActive.deco = rt.deco;
  worldActive.decoCompiled = rt.decoCompiled;
  worldActive.pose0 = rt.pose0;
  worldTableNodes = rt.table.length;
  worldLive.routeEndNode = rt.routeEndNode;
  worldMap.runtime = rt;
  worldMap.ms = rt.ms;
  worldMap.state = 'ready';
  worldCarve = buildCarve(rt);
  worldBridgeEdges = new Set((((rt.pack && rt.pack.network) || {}).edges || []).filter((e) => e && e.bridge === true).map((e) => e.id));
  worldMapSource = planMapScenery(rt);
  initScenery();
  console.log('WorldRoads: map world ' + worldMap.name + ' checked in ' + rt.ms + ' ms (' + rt.nodes + ' table nodes, route ends at node ' + rt.routeEndNode + ', ' + rt.edges.length + ' edges)');
  ldShowCredit(rt.licence, rt.draft);
  emitWorld('load', describeMap());
  const run = worldMap.run;
  worldMap.run = null;
  if (run) {
    try {
      run();
    } catch (e) {
      console.error('WorldRoads: the engine failed to start the map road', e);
    }
  }
}

/** The chain did not check out: the engine never builds a road. */
function failMap(res) {
  worldMap.state = 'failed';
  worldMap.run = null;
  worldMap.ms = res.ms == null ? null : res.ms;
  worldMap.error = { code: res.code, file: res.file || null, message: res.message };
  console.error('WorldRoads: map world ' + worldMap.name + ' not loaded (' + res.code + (res.file ? ', ' + res.file : '') + ': ' + res.message + '); the road will not be built');
  ldShowOverlay(
    { spec: worldActive.spec, code: res.code, file: res.file, message: res.message },
    {
      retry: () => {
        if (typeof location !== 'undefined') location.reload();
      },
      rural: () => {
        setWorld({ kind: 'rural' });
        if (typeof location !== 'undefined') location.reload();
      },
    },
  );
  emitWorld('loadError', Object.assign({ world: worldActive.id, map: worldMap.name }, worldMap.error));
}

if (worldMap) {
  loadMapWorld(worldMap.name, worldMap.pin).then((res) => {
    if (res.ok) adoptMap(res.map);
    else failMap(res);
  });
}

// --- Open worlds (WP20) ------------------------------------------------------
// The pack is fetched and checked (loader.js) while the page loads; the
// engine's generate() waits for it (_defer). Then it is indexed, and the map
// layer streams its tiles round the car (source-open.js).

/** ?openStart=x,z,heading: an open world's start pose for this load (not stored), or null. */
function readOpenStart() {
  const qs = readWorldQuery();
  const text = qs ? qs.get('openStart') : null;
  if (text == null) return null;
  const v = String(text).split(',').map(Number);
  if (v.length !== 3 || !v.every((n) => isFinite(n))) {
    console.warn('WorldRoads: openStart must be x,z,heading; ignored');
    return null;
  }
  return { x: v[0], z: v[1], h: v[2] };
}

// Where the car was in an open world, per pack (WP21): saved every
// OPEN_SAVE_MS and when the page hides, read at boot.
const OPEN_POSE_KEY = 'pd-open-pose:';
const OPEN_SAVE_MS = 2000;
// Wrong way on a one-way street (rad between the heading and the street's
// legal direction): on beyond OPEN_WRONG_ON at more than OPEN_WRONG_SPEED
// m/s on the carriageway, off again within OPEN_WRONG_OFF (the engine's own
// thresholds on its road).
const OPEN_WRONG_ON = 2;
const OPEN_WRONG_OFF = 1.4;
const OPEN_WRONG_SPEED = 2;
// A placement within this many metres of the start pose, before the car has
// driven as far, is the engine's second start-up placement (see openPose).
const OPEN_START_KEEP = 1;

/** The saved pose of pack `name` ({ x, z, h, metres }), or null. */
function readOpenSaved(name) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(OPEN_POSE_KEY + name);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || v.v !== 1 || ![v.x, v.z, v.h, v.metres].every((n) => typeof n === 'number' && isFinite(n))) return null;
    return { x: v.x, z: v.z, h: v.h, metres: Math.max(0, v.metres) };
  } catch (_e) {
    return null;
  }
}

const worldOpen = worldActive.open
  ? {
    state: 'loading',
    name: worldActive.open.name,
    pin: worldActive.open.pin,
    index: null,
    source: null,
    error: null,
    ms: null,
    indexMs: null,
    run: null,
    licence: null,
    osmBase: null,
    sha256: null,
    start: readOpenStart(),
    saved: readOpenSaved(worldActive.open.name),
    startPose: null,
    startSource: null,
    placed: 0,
    // Odometer: the saved metres, then metres driven since this load.
    metres0: 0,
    savedAt: 0,
    forgotten: false,
    wrongWay: false,
    // Where the car is: pose, the street under it (owLocate), metres driven.
    car: null,
    loc: null,
    metres: 0,
    tile: null,
    inside: null,
    frames: 0,
    locateMs: 0,
    // The autopilot (WP24): the planner's view of the network, the driver
    // (made the first time the autopilot drives) and what it has done.
    driveCtx: null,
    driveMs: null,
    drive: null,
    // The network traffic (WP25): its simulation, made by RoadTraffic's
    // network manager, and when it last stepped.
    traffic: null,
  }
  : null;

/** Index the checked pack, plan its tiles, then let the engine build its (dummy) road. */
function adoptOpen(res) {
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  let index = null;
  try {
    // A large pack is indexed on demand round the car (WP26).
    index = owIndex(res.world, { regional: !!(worldOpen.pin && worldOpen.pin.regional) });
  } catch (e) {
    failOpen({ code: 'bad_content', file: 'network.json', message: 'the pack could not be indexed: ' + (e && e.message ? e.message : e), ms: res.ms });
    return;
  }
  worldOpen.index = index;
  worldOpen.indexMs = Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0) * 10) / 10;
  // The autopilot's network: a pack it cannot plan on still drives by hand.
  const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  try {
    worldOpen.driveCtx = odCreate(index, res.world.network, handSign());
  } catch (e) {
    worldOpen.driveCtx = null;
    console.warn('WorldRoads: the open world autopilot cannot plan on this pack: ' + (e && e.message ? e.message : e));
  }
  worldOpen.driveMs = Math.round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t1) * 10) / 10;
  worldOpen.ms = res.ms;
  worldOpen.licence = res.licence;
  worldOpen.osmBase = res.osmBase;
  worldOpen.sha256 = res.sha256;
  // Start: &openStart=, else the saved pose (if a street is still near it),
  // else the pack's own start.
  const saved = worldOpen.saved;
  worldOpen.metres0 = saved ? saved.metres : 0;
  worldOpen.walls = { reports: 0, contacts: 0, edge: 0, water: 0, rail: 0 };
  if (worldOpen.start && !openClear(index, worldOpen.start.x, worldOpen.start.z)) {
    // Outside the town or in a building: the nearest lane where a car may stand.
    console.warn('WorldRoads: openStart is outside the town or in a building; moved to the nearest street');
    worldOpen.start = openSnapClear(worldOpen.start.x, worldOpen.start.z, worldOpen.start.h);
    worldOpen.startMoved = true;
  }
  if (worldOpen.start) {
    worldOpen.startPose = worldOpen.start;
    worldOpen.startSource = 'query';
  } else if (saved && owNearest(index, saved.x, saved.z, OW_LIMITS.reach) && openClear(index, saved.x, saved.z)) {
    worldOpen.startPose = { x: saved.x, z: saved.z, h: saved.h };
    worldOpen.startSource = 'saved';
  } else {
    worldOpen.startPose = owStartPose(index, handSign());
    worldOpen.startSource = 'pack';
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', () => saveOpenPose(true));
  }
  try {
    const o = res.world && res.world.projection && res.world.projection.origin;
    worldOpenWorld = o ? createProjection(o) : null;
    worldOpen.origin = o || null;
  } catch (_e) {
    worldOpenWorld = null;
  }
  worldOpen.source = createOpenSource(index, {});
  worldOpen.state = 'ready';
  worldMapSource = worldOpen.source;
  initScenery();
  const st = index.stats;
  console.log('WorldRoads: open world ' + worldOpen.name + ' checked in ' + res.ms + ' ms, indexed in ' + worldOpen.indexMs + ' ms (' + st.streets + ' streets, ' + st.streetKm + ' km; ' + st.buildings + ' buildings; ' + st.zones + ' land use zones, ' + st.water + ' water; ' + st.tiles + ' tiles of ' + OW_LIMITS.tile + ' m)');
  ldShowCredit(res.licence, false);
  emitWorld('load', describeOpen());
  const run = worldOpen.run;
  worldOpen.run = null;
  if (run) {
    try {
      run();
    } catch (e) {
      console.error('WorldRoads: the engine failed to start the open world', e);
    }
  }
}

/** The pack did not check out: the engine never builds a road. */
function failOpen(res) {
  worldOpen.state = 'failed';
  worldOpen.run = null;
  worldOpen.ms = res.ms == null ? null : res.ms;
  worldOpen.error = { code: res.code, file: res.file || null, message: res.message };
  console.error('WorldRoads: open world ' + worldOpen.name + ' not loaded (' + res.code + (res.file ? ', ' + res.file : '') + ': ' + res.message + '); the road will not be built');
  ldShowOverlay(
    { spec: worldActive.spec, code: res.code, file: res.file, message: res.message },
    {
      retry: () => {
        if (typeof location !== 'undefined') location.reload();
      },
      rural: () => {
        setWorld({ kind: 'rural' });
        if (typeof location !== 'undefined') location.reload();
      },
    },
  );
  emitWorld('loadError', Object.assign({ world: worldActive.id, pack: worldOpen.name }, worldOpen.error));
}

if (worldOpen) {
  loadOpenWorld(worldOpen.name, worldOpen.pin).then((res) => {
    if (res.ok) adoptOpen(res.open);
    else failOpen(res);
  });
}

/** Round to cm (positions) for reports. */
function openRound(v, f) {
  const k = f || 100;
  return typeof v === 'number' && isFinite(v) ? Math.round(v * k) / k : null;
}

/** Where the car is on the open world's network (the per-frame part of open()). */
function describeOpenCar() {
  if (!worldOpen || !worldOpen.car) return null;
  const c = worldOpen.car;
  const l = worldOpen.loc;
  return {
    x: openRound(c.x),
    z: openRound(c.z),
    heading: openRound(c.h, 1000),
    speed: openRound(c.v),
    ground: c.ground,
    onStreet: c.ground === 0,
    tile: worldOpen.tile ? worldOpen.tile.slice() : null,
    inside: worldOpen.inside,
    metres: Math.round(worldOpen.metres * 10) / 10,
    odometer: Math.round(openOdometer() * 10) / 10,
    wrongWay: worldOpen.wrongWay,
    street: l ? Object.assign({}, l) : null,
  };
}

/** Metres on the odometer: the saved metres and those driven since this load. */
function openOdometer() {
  return worldOpen ? worldOpen.metres0 + worldOpen.metres : 0;
}

/** Save where the car is (at most every OPEN_SAVE_MS unless forced), if it is near a street. */
function saveOpenPose(force) {
  if (!worldOpen || worldOpen.state !== 'ready' || worldOpen.forgotten || !worldOpen.car || !worldOpen.loc) return;
  const now = Date.now();
  if (!force && now - worldOpen.savedAt < OPEN_SAVE_MS) return;
  worldOpen.savedAt = now;
  const c = worldOpen.car;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(OPEN_POSE_KEY + worldOpen.name, JSON.stringify({ v: 1, x: openRound(c.x), z: openRound(c.z), h: openRound(c.h, 1e5), metres: Math.round(openOdometer() * 10) / 10 }));
  } catch (_e) {}
}

/**
 * Whether `along` (m from the street's start) lies on street s's own
 * carriageway, past the junction pads at its ends. In a pad the street with
 * the highest rank wins the lookup, so a car turning near the mouth of a
 * one-way street is found on it, heading against it.
 */
function openOnRibbon(s, along) {
  const t0 = s.padStart ? s.padStart.cut : 0;
  const t1 = s.length - (s.padEnd ? s.padEnd.cut : 0);
  return along >= t0 && along <= t1;
}

/**
 * Whether the car drives against a one-way street (with hysteresis, see
 * OPEN_WRONG_*). It comes on only on the street's own carriageway, never in a
 * junction pad.
 */
function openWrongWay(loc, h, v) {
  const was = worldOpen.wrongWay;
  if (!loc) return was;
  if (!loc.legal) return false;
  const s = worldOpen.index.streets[loc.street];
  const lh = loc.streetHeading + (loc.legal < 0 ? Math.PI : 0);
  const a = Math.abs(Math.atan2(Math.sin(h - lh), Math.cos(h - lh)));
  if (!was) return a > OPEN_WRONG_ON && v > OPEN_WRONG_SPEED && loc.d < s.hw && openOnRibbon(s, loc.along);
  return a >= OPEN_WRONG_OFF;
}

/**
 * The open world's autopilot (WP24). Farther than OPEN_DRIVE_LOST metres from
 * its line for OPEN_DRIVE_LOST_S seconds, or standing still for
 * OPEN_DRIVE_STUCK_S seconds while it should drive, the car is reset onto the
 * nearest street (the engine's own autopilot resets after 5 s off its road
 * and 3 s stuck).
 */
const OPEN_DRIVE_LOST = 6;
const OPEN_DRIVE_LOST_S = 3;
const OPEN_DRIVE_STUCK_S = 6;
/** A jump this long in one frame is a reset or a new start (m). */
const OPEN_DRIVE_JUMP = 20;
/** Lateral acceleration is reported from the yaw rate smoothed over about this long (s), and not for this long after a reset (s). */
const OPEN_DRIVE_YAW_S = 0.15;
const OPEN_DRIVE_SETTLE_S = 1;

function openDriveState() {
  if (!worldOpen.drive) {
    worldOpen.drive = {
      drv: odDriver(worldOpen.driveCtx, worldOpen.name),
      car: null,
      yaw: 0,
      lostS: 0,
      stuckS: 0,
      lastT: null,
      last: null,
      settleS: 0,
      resetLog: [],
      routeDone: false,
      stats: { frames: 0, seconds: 0, metres: 0, resets: 0, lost: 0, stuck: 0, offStreet: 0, wrongWay: 0, latMax: 0, latOver: 0, stepMsMax: 0 },
    };
  }
  return worldOpen.drive;
}

function openNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** One autopilot frame (the _openDrive seam): see the header. */
function openDrive(x, z, h, v, dt) {
  if (!worldOpen || worldOpen.state !== 'ready' || !worldOpen.driveCtx || !finiteArgs(x, z, h, v)) return null;
  const D = openDriveState();
  const S = D.stats;
  const sec = dt > 0 && dt < 0.5 ? dt : 1 / 60;
  if (D.car && Math.hypot(x - D.car.x, z - D.car.z) > OPEN_DRIVE_JUMP) {
    odPlace(D.drv, x, z, h);
    D.car = null;
    D.lostS = 0;
    D.stuckS = 0;
    D.settleS = OPEN_DRIVE_SETTLE_S;
  }
  D.settleS = Math.max(0, D.settleS - sec);
  const t0 = openNow();
  const t = odStep(D.drv, x, z, h, v);
  S.stepMsMax = Math.max(S.stepMsMax, openNow() - t0);
  // What the drive did this frame: on a street, the right way, how hard it turned.
  S.frames += 1;
  S.seconds += sec;
  if (D.car) {
    S.metres += Math.hypot(x - D.car.x, z - D.car.z);
    const dh = Math.atan2(Math.sin(h - D.car.h), Math.cos(h - D.car.h));
    const k = Math.min(1, sec / OPEN_DRIVE_YAW_S);
    D.yaw = D.settleS > 0 ? 0 : D.yaw * (1 - k) + (dh / sec) * k;
    const lat = Math.abs(v * D.yaw);
    if (v > 2 && D.settleS <= 0) {
      S.latMax = Math.max(S.latMax, lat);
      if (lat > 3) S.latOver += 1;
    }
  }
  if (worldOpen.car && worldOpen.car.ground !== 0) S.offStreet += 1;
  if (worldOpen.wrongWay) S.wrongWay += 1;
  D.car = { x, z, h };
  D.last = t;
  D.lastT = Date.now();
  const reset = (why) => {
    S.resets += 1;
    S[why] += 1;
    D.lostS = 0;
    D.stuckS = 0;
    D.car = null;
    D.settleS = OPEN_DRIVE_SETTLE_S;
    const at = { why, x: openRound(x), z: openRound(z), edge: worldOpen.loc ? worldOpen.loc.edge : null, name: worldOpen.loc ? worldOpen.loc.name : null, seconds: Math.round(S.seconds) };
    if (D.resetLog.length < 20) D.resetLog.push(at);
    console.warn('WorldRoads: open world autopilot ' + why + ' at (' + at.x + ', ' + at.z + ') on ' + (at.name || at.edge) + '; the car is reset onto the nearest street');
    return { reset: true };
  };
  if (!t) {
    D.lostS += sec;
    return D.lostS > OPEN_DRIVE_LOST_S ? reset('lost') : null;
  }
  D.lostS = t.d > OPEN_DRIVE_LOST ? D.lostS + sec : 0;
  if (D.lostS > OPEN_DRIVE_LOST_S) return reset('lost');
  // The traffic's cap (WP25): follow the vehicle ahead, yield at a junction.
  // Waiting behind one is not being stuck.
  let speed = t.speed;
  const cap = openTrafficCap();
  if (cap && cap.speed < speed) speed = Math.max(0, cap.speed);
  D.cap = cap && cap.speed < t.speed ? cap.why : null;
  D.stuckS = v < 0.3 && speed > 1 ? D.stuckS + sec : 0;
  if (D.stuckS > OPEN_DRIVE_STUCK_S) return reset('stuck');
  if (t.done && !D.routeDone) {
    D.routeDone = true;
    const r = D.drv.route;
    emitWorld('driveEnd', { world: worldActive.id, length: r ? Math.round(r.length) : null, x: openRound(x), z: openRound(z), edge: worldOpen.loc ? worldOpen.loc.edge : null, name: worldOpen.loc ? worldOpen.loc.name : null });
  }
  return { x: t.x, z: t.z, speed, d: t.d };
}

/** The autopilot's state for open().drive. */
function describeOpenDrive() {
  const ctx = worldOpen.driveCtx;
  if (!ctx) return null;
  const D = worldOpen.drive;
  const drv = D ? D.drv : null;
  const arc = drv ? odCurrentArc(drv) : -1;
  const st = arc >= 0 ? ctx.streetOf[arc] : null;
  const r = drv ? drv.route : null;
  const t = D ? D.last : null;
  const S = D ? D.stats : null;
  return {
    version: OPEN_DRIVE_VERSION,
    ms: worldOpen.driveMs,
    core: Object.assign({}, ctx.stats),
    active: !!(D && D.lastT && Date.now() - D.lastT < 500),
    seed: drv ? drv.seed : worldOpen.name,
    street: st ? { edge: st.id, name: st.name, cls: st.cls, core: !!ctx.core[arc] } : null,
    target: t ? { speed: openRound(t.speed), d: openRound(t.d) } : null,
    cap: D && D.cap ? D.cap : null,
    route: r ? { length: Math.round(r.length), arcs: r.arcs.length, left: t && t.left != null ? Math.round(t.left) : null, done: D.routeDone } : null,
    resets: D ? D.resetLog.slice() : [],
    stats: S ? Object.assign({}, S, { seconds: Math.round(S.seconds * 10) / 10, metres: Math.round(S.metres), latMax: openRound(S.latMax), stepMsMax: openRound(S.stepMsMax, 1000) }) : null,
    limits: { latAcc: OD_LIMITS.latAcc, decel: OD_LIMITS.decel, turnR: OD_LIMITS.turnR },
  };
}

/** Follow a planned route (planRouteFrom's waypoints), or drop it (null): see WorldRoads.openRoute. */
function openSetRoute(waypoints, options) {
  if (!worldOpen) return { ok: false, code: 'not_open', message: 'only an open world takes a planned route' };
  if (worldOpen.state !== 'ready' || !worldOpen.driveCtx) return { ok: false, code: 'not_ready', message: 'the open world is still loading its pack' };
  const D = openDriveState();
  if (D.drv.line == null && D.car == null) {
    const c = worldOpen.car;
    if (!c || !odPlace(D.drv, c.x, c.z, c.h)) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
  }
  const origin = worldOpen.origin || null;
  const res = odRoute(D.drv, waypoints, origin, options);
  if (!res.ok) return { ok: false, code: res.code, message: res.message };
  D.routeDone = false;
  return { ok: true, value: waypoints == null ? null : { length: Math.round(res.length), arcs: res.arcs, turns: res.turns, waypoints: res.waypoints } };
}

/**
 * Places on an open world's network (WP25, open/places.js): content stands at
 * `<edge id>@<metres>`, and its distance from the car is the legal way there.
 */
function openPlacesReady() {
  if (!worldOpen) return { ok: false, code: 'not_open', message: "places are an open world's" };
  if (worldOpen.state !== 'ready' || !worldOpen.driveCtx) return { ok: false, code: 'not_ready', message: 'the open world is still loading its pack' };
  return null;
}

/** A place for reports: its id, street and point. */
function openPlaceOut(p) {
  return { id: p.id, edge: p.edge, along: p.along, length: openRound(p.length), x: openRound(p.x), y: openRound(p.z), heading: openRound(p.heading, 1e4), name: p.name, cls: p.cls, core: p.core };
}

/**
 * Where searches start: on the autopilot's own arc while it drives (or when
 * `drive` asks for it, placing the drive first), else on the nearest legal
 * arc the car faces. { arc, along } or null. The drive's arc can lag the car
 * past a joint where its line runs straight on (its samples still belong to
 * the arc before), so distances measure on whichever of the next few chain
 * arcs the car is nearest; a route for the drive itself (`drive`) starts on
 * the drive's own arc, as odFollow needs.
 */
function openSearchStart(drive) {
  const ctx = worldOpen.driveCtx;
  const c = worldOpen.car;
  if (!ctx || !c) return null;
  const D = worldOpen.drive;
  const active = D && D.drv && D.drv.line && D.lastT && Date.now() - D.lastT < 500;
  if (drive || active) {
    const S = openDriveState();
    if (!S.drv.line && !odPlace(S.drv, c.x, c.z, c.h)) return null;
    const cur = odCurrentArc(S.drv);
    if (cur >= 0) {
      const own = opCarAt(ctx, c.x, c.z, c.h, cur);
      if (drive) return own;
      const ent = S.drv.line.e[S.drv.at];
      let best = own;
      for (let k = ent + 1; k < Math.min(S.drv.chain.length, ent + 4); k++) {
        const q = opCarAt(ctx, c.x, c.z, c.h, S.drv.chain[k]);
        if (q && q.d < best.d - 0.5) best = q;
      }
      return best;
    }
  }
  return opCarAt(ctx, c.x, c.z, c.h);
}

/**
 * The streets of an open world within r metres of (x, z), for the console's
 * nav and map apps (worlds-plan WP25): [{ pts (flat [x, z, ...], read only),
 * hw, cls, rank, name, oneway, lanesF, lanesB, dratio, marked }], lowest rank
 * first, so major streets draw on top. Each street's box is computed once.
 */
function openStreetsNear(x, z, r) {
  const ix = worldOpen && worldOpen.index;
  if (!ix || !isFinite(x) || !isFinite(z) || !(r > 0)) return [];
  if (!worldOpen.boxes) {
    worldOpen.boxes = ix.streets.map((s) => {
      let x0 = Infinity;
      let z0 = Infinity;
      let x1 = -Infinity;
      let z1 = -Infinity;
      for (let k = 0; k + 1 < s.pts.length; k += 2) {
        x0 = Math.min(x0, s.pts[k]);
        x1 = Math.max(x1, s.pts[k]);
        z0 = Math.min(z0, s.pts[k + 1]);
        z1 = Math.max(z1, s.pts[k + 1]);
      }
      return [x0 - s.hw, z0 - s.hw, x1 + s.hw, z1 + s.hw];
    });
  }
  const out = [];
  ix.streets.forEach((s, i) => {
    const b = worldOpen.boxes[i];
    if (b[0] > x + r || b[2] < x - r || b[1] > z + r || b[3] < z - r) return;
    out.push({ pts: s.pts, hw: s.hw, cls: s.cls, rank: s.rank, name: s.name, oneway: s.oneway, lanesF: s.lanesF, lanesB: s.lanesB, dratio: owDividerRatio(s), marked: s.marked, tunnel: s.tunnel, bridge: s.bridge });
  });
  out.sort((a, b) => a.rank - b.rank);
  return out;
}

/** Network distances (m) from the car, or from place `fromId`, to every place in `ids`. */
function openDistances(ids, fromId) {
  const bad = openPlacesReady();
  if (bad) return bad;
  const ctx = worldOpen.driveCtx;
  let start;
  if (fromId != null) {
    const p = opPlace(ctx, fromId);
    if (!p.ok) return { ok: false, code: p.code, message: p.message };
    const ai = p.arcs[0] >= 0 ? p.arcs[0] : p.arcs[1];
    const a = ctx.graph.arcs[ai];
    start = { arc: ai, along: a.dir > 0 ? p.along : a.len - p.along };
  } else {
    start = openSearchStart(false);
    if (!start) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
  }
  const search = opSearch(ctx, start.arc, start.along);
  const d = {};
  for (const id of ids || []) {
    const p = opPlace(ctx, id);
    const r = p.ok ? opReach(ctx, search, p) : null;
    d[id] = r ? Math.round(r.d * 10) / 10 : null;
  }
  const a0 = ctx.graph.arcs[start.arc];
  const edgeAlong = a0.dir > 0 ? start.along : a0.len - start.along;
  return { ok: true, value: { from: { place: opId(a0.id, edgeAlong), edge: a0.id, along: Math.round(edgeAlong * 10) / 10, dir: a0.dir > 0 ? 'forward' : 'backward' }, d } };
}

/**
 * The way from the car through the places `ids` (any via places, then the
 * end): { length, legs, line (flat [x, z, ...]), arcs }. With `drive`, the
 * autopilot follows it and stops at the last place (odFollow).
 */
function openPath(ids, options) {
  const bad = openPlacesReady();
  if (bad) return bad;
  const ctx = worldOpen.driveCtx;
  if (!Array.isArray(ids) || !ids.length || ids.length > 64) return { ok: false, code: 'bad_request', message: 'a path goes through 1-64 places' };
  const drive = !!(options && options.drive);
  const start = openSearchStart(drive);
  if (!start) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
  let arcs = [start.arc];
  let at = start;
  const legs = [];
  let length = 0;
  let endAt = start.along;
  for (let k = 0; k < ids.length; k++) {
    const p = opPlace(ctx, ids[k]);
    if (!p.ok) return { ok: false, code: p.code, message: 'place ' + k + ' (' + ids[k] + '): ' + p.message, place: k };
    const path = opPath(ctx, opSearch(ctx, at.arc, at.along), p);
    if (!path) return { ok: false, code: 'no_route', message: 'no legal way to place ' + k + ' (' + ids[k] + ')', place: k };
    arcs = arcs.concat(path.arcs.slice(1));
    legs.push(Math.round(path.length * 10) / 10);
    length += path.length;
    endAt = path.at;
    at = { arc: path.arcs[path.arcs.length - 1], along: path.at };
  }
  const line = opLine(ctx, arcs, start.along, endAt);
  let follow = false;
  if (drive) {
    const D = openDriveState();
    const f = odFollow(D.drv, arcs, endAt, length);
    if (!f.ok) return f;
    D.routeDone = false;
    follow = true;
  }
  return { ok: true, value: { length: Math.round(length * 10) / 10, legs, line: line.map((v) => Math.round(v * 100) / 100), arcs: arcs.length, drive: follow } };
}

/** How long the traffic's cap holds after its last step (ms): a stalled traffic never holds the car. */
const OPEN_TRAFFIC_STALE_MS = 500;

/** The traffic's speed cap on the autopilot, { speed, why, lead }, or null. */
function openTrafficCap() {
  const T = worldOpen && worldOpen.traffic;
  if (!T || Date.now() - T.lastT > OPEN_TRAFFIC_STALE_MS) return null;
  return T.sim.ego.cap;
}

/** The autopilot's driver while it drives (its line is the ego's path), else null. */
function openTrafficDriver() {
  const D = worldOpen && worldOpen.drive;
  return D && D.lastT && Date.now() - D.lastT < 500 && D.drv.line ? D.drv : null;
}

/** The traffic's simulation on this pack, made once (seeded), or null until the pack is ready. */
function openTrafficCreate(seed) {
  if (!worldOpen || worldOpen.state !== 'ready' || !worldOpen.driveCtx) return null;
  if (!worldOpen.traffic) worldOpen.traffic = { sim: otCreate(worldOpen.driveCtx, String(seed)), lastT: 0 };
  return worldOpen.traffic.sim;
}

/**
 * One traffic frame: the ego { x, z, h, v, length, width, cOff } (its rear
 * axle's position, as Ae.position) rides the autopilot's line while it
 * drives, else a ray ahead. Returns the fresh contacts.
 */
function openTrafficStep(dt, ego) {
  const T = worldOpen && worldOpen.traffic;
  if (!T) return [];
  const e = ego ? Object.assign({}, ego, { drv: openTrafficDriver() }) : null;
  const out = otStep(T.sim, dt, e);
  T.lastT = Date.now();
  return out;
}

/**
 * Where a stopped-vehicle event stands, `distance` metres ahead of a car at
 * (x, z, h) in lane `lane` (1 its own, outer lane, 2 ... further in, -1 ...
 * the oncoming lanes): on the autopilot's line while it drives, else on the
 * line a fresh driver plans from the car.
 */
function openTrafficEventPose(x, z, h, distance, lane) {
  const T = worldOpen && worldOpen.traffic;
  if (!T) return { ok: false, error: 'engine_rejected', message: 'the open world is still loading its pack' };
  let drv = openTrafficDriver();
  if (!drv) {
    drv = odDriver(worldOpen.driveCtx, worldOpen.name + ':event');
    drv.ahead = Math.max(OD_LIMITS.ahead, distance + 40);
    if (!odPlace(drv, x, z, h) || !odStep(drv, x, z, h, 0)) return { ok: false, error: 'bad_value', message: 'the car is not on a street' };
  }
  return otEventPose(T.sim, drv.line, drv.chain, drv.at, distance, lane);
}

/**
 * Whether a solid building stands between (x0, z0) (the camera) and (x1,
 * z1): the sight line, from 10 m past the one to 10 m short of the other,
 * passes 0.5 m or more inside one, sampled every 3 m. A traffic vehicle may
 * appear where the camera looks if a building hides it.
 */
function openOccluded(x0, z0, x1, z1) {
  const ix = worldOpen && worldOpen.index;
  if (!ix || !finiteArgs(x0, z0, x1, z1)) return false;
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  for (let s = 10; s < len - 10; s += 3) {
    const w = owWall(ix, x0 + (dx * s) / len, z0 + (dz * s) / len);
    if (w && w.building >= 0 && w.id > 0 && w.d < -0.5) return true;
  }
  return false;
}

/** The network traffic for open().traffic. */
function describeOpenTraffic() {
  const T = worldOpen.traffic;
  if (!T) return null;
  return {
    version: OPEN_TRAFFIC_VERSION,
    seed: T.sim.seed,
    vehicles: T.sim.vehicles.length,
    cap: T.sim.ego.cap ? Object.assign({}, T.sim.ego.cap) : null,
    stats: Object.assign({}, T.sim.stats),
  };
}

function describeOpen() {
  if (!worldOpen) return null;
  const ix = worldOpen.index;
  return {
    state: worldOpen.state,
    version: OPEN_VERSION,
    name: worldOpen.name,
    spec: worldActive.spec,
    hand: worldActive.hand,
    world: { id: ldSplitName(worldOpen.pin.world).id, version: ldSplitName(worldOpen.pin.world).version, sha256: worldOpen.sha256 || worldOpen.pin.worldSha256 },
    licence: worldOpen.licence ? Object.assign({}, worldOpen.licence) : null,
    osmBase: worldOpen.osmBase,
    ms: worldOpen.ms,
    indexMs: worldOpen.indexMs,
    index: ix ? Object.assign({}, ix.stats) : null,
    tile: OW_LIMITS.tile,
    town: ix ? { x0: openRound(ix.town.x0), z0: openRound(ix.town.z0), x1: openRound(ix.town.x1), z1: openRound(ix.town.z1) } : null,
    start: worldOpen.startPose ? { x: openRound(worldOpen.startPose.x), z: openRound(worldOpen.startPose.z), h: openRound(worldOpen.startPose.h, 1000), street: worldOpen.startPose.street || null, source: worldOpen.startSource, moved: !!worldOpen.startMoved } : null,
    walls: worldOpen.index ? { solid: worldOpen.index.stats.solid, open: Object.assign({}, worldOpen.index.stats.open), reports: worldOpen.walls ? worldOpen.walls.reports : 0, contacts: worldOpen.walls ? worldOpen.walls.contacts : 0, edge: worldOpen.walls ? worldOpen.walls.edge : 0, water: worldOpen.walls ? worldOpen.walls.water : 0, rail: worldOpen.walls ? worldOpen.walls.rail : 0 } : null,
    water: worldOpen.index && worldOpen.index.stats.waterWorks ? Object.assign({}, worldOpen.index.stats.waterWorks) : null,
    saved: worldOpen.saved ? { x: worldOpen.saved.x, z: worldOpen.saved.z, h: worldOpen.saved.h, metres: worldOpen.saved.metres } : null,
    placed: worldOpen.placed,
    car: describeOpenCar(),
    locateMs: openRound(worldOpen.locateMs, 1000),
    drive: describeOpenDrive(),
    traffic: describeOpenTraffic(),
    places: OPEN_PLACES_VERSION,
    error: worldOpen.error ? Object.assign({}, worldOpen.error) : null,
  };
}

/** One frame of an open world: the car's pose to the tile source, its street, metres driven, the edge event. */
function openFrame() {
  const ego = worldHandles && worldHandles.ego;
  const ix = worldOpen.index;
  if (!ego || !ego.position || !ix) return;
  const x = ego.position.x;
  const z = ego.position.z;
  const h = typeof ego.heading === 'number' ? ego.heading : 0;
  const v = typeof ego.speed === 'number' ? ego.speed : 0;
  if (!isFinite(x) || !isFinite(z)) return;
  if (worldOpen.source) worldOpen.source.setCar(x, z, h, v);
  const prev = worldOpen.car;
  if (prev) {
    const step = Math.hypot(x - prev.x, z - prev.z);
    // A reset jumps; driving moves less than 20 m a frame.
    if (step < 20) worldOpen.metres += step;
  }
  const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const before = worldOpen.loc;
  const loc = owLocate(ix, x, z, h, handSign(), before ? before.street : undefined);
  worldOpen.locateMs = 0.9 * worldOpen.locateMs + 0.1 * ((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0);
  worldOpen.loc = loc;
  worldOpen.car = { x, z, h, v, ground: owGround(ix, x, z) };
  worldOpen.tile = [Math.floor(x / OW_LIMITS.tile), Math.floor(z / OW_LIMITS.tile)];
  worldOpen.inside = owInside(ix, x, z);
  worldOpen.frames += 1;
  const wrong = openWrongWay(loc, h, v);
  if (wrong !== worldOpen.wrongWay) {
    worldOpen.wrongWay = wrong;
    emitWorld('wrongWay', { world: worldActive.id, wrongWay: wrong, edge: loc ? loc.edge : null, name: loc ? loc.name : null });
  }
  saveOpenPose(false);
  const edge = loc ? loc.edge : null;
  if (edge !== worldLive.edge) {
    const previous = worldLive.edge;
    worldLive.edge = edge;
    if (loc) emitWorld('edge', { world: worldActive.id, previous: previous, node: null, edge: loc.edge, dir: loc.dir, name: loc.name, ref: loc.ref, cls: loc.cls, junctions: null });
  }
}

/**
 * The car's body beyond its wheels (m): ahead of the front axle and behind the
 * rear one (OPEN_BODY_OVERHANG), and beside the wheels' contact points
 * (OPEN_BODY_SIDE). The engine knows only its wheels; walls are met by the body.
 */
const OPEN_BODY_OVERHANG = 0.8;
const OPEN_BODY_SIDE = 0.2;
/** The engine's own wall hysteresis (m): its testGround shifts a wall by this. */
const OPEN_WALL_HYST = 0.2;
/**
 * A wall's second id (its id + this): the engine keeps, per wheel, which side
 * of a wall it is on, from the first time it sees the wall. Our walls have one
 * allowed side, so a wheel the engine holds on the far side is handed the
 * wall again under its other id, which starts it on the allowed side.
 */
const OPEN_WALL_ALIAS = 10000000;
/**
 * The most a wall pushes a wheel in one step (m). The engine's physics turns
 * a push into speed, so this bounds the kick of a wall a wheel meets deep
 * (a step of 0.5 m is 30 m/s at 60 frames a second, more than a car drives
 * into a wall in one frame).
 */
const OPEN_WALL_STEP = 0.5;

/** Whether a car may stand at (x, z): inside the town and clear of every solid building. */
function openClear(index, x, z) {
  if (!owInside(index, x, z)) return false;
  const w = owWall(index, x, z);
  return !w || w.d > 1;
}

/**
 * The wall a wheel at (x, z) meets (see the header's _openWall). (cx, cz) is
 * the engine's car position, the middle of its rear axle. The body's reach
 * toward the wall from the wheel is the support of the wheel's quarter of the
 * car's rectangle (its half, front or rear, on its side) along the wall's
 * inward direction, measured from the wheel: a push on one wheel then moves
 * the part of the body that met the wall, never levers another part further
 * in (the whole body for every wheel spun the car up). wd is that reach less
 * the wheel's distance to the wall, shifted by the engine's hysteresis like
 * its own walls. The engine takes a wheel's side of a wall from the first wd
 * it sees (wd < 0: the road side): a wall new to the wheel is always handed
 * over on the allowed side (wd < 0), and a wheel held on the far side gets
 * the wall under its other id, so the next step pushes it back out.
 */
function openWall(x, z, out, cx, cz, h, wheels) {
  if (!worldOpen || !worldOpen.index || !out) return false;
  out.wSolid = false;
  const w = owWall(worldOpen.index, x, z);
  if (!w) return false;
  const len = wheels && typeof wheels.length === 'number' && wheels.length > 0 ? wheels.length : 2.75;
  const half = wheels && typeof wheels.widthHalf === 'number' ? wheels.widthHalf : 0.68;
  const side = half + OPEN_BODY_SIDE;
  // m: toward the wall. Forward (sin h, cos h); across (cos h, -sin h).
  const mx = -w.nx;
  const mz = -w.nz;
  const sh = Math.sin(h);
  const ch = Math.cos(h);
  const fm = sh * mx + ch * mz;
  const rm = ch * mx - sh * mz;
  let reach = 0;
  if ([cx, cz, h].every((n) => typeof n === 'number' && isFinite(n))) {
    // The wheel answers for its own quarter of the body (the engine pushes
    // only that wheel): the front or rear half, on its side of the car. In
    // the car's frame from the rear axle: a ahead, b across.
    const a = (x - cx) * sh + (z - cz) * ch;
    const b = (x - cx) * ch - (z - cz) * sh;
    const a0 = a > len / 2 ? len / 2 : -OPEN_BODY_OVERHANG;
    const a1 = a > len / 2 ? len + OPEN_BODY_OVERHANG : len / 2;
    const b0 = b < 0 ? -side : 0;
    const b1 = b < 0 ? 0 : side;
    reach = Math.max(a0 * fm, a1 * fm) + Math.max(b0 * rm, b1 * rm) - (a * fm + b * rm);
    if (!(reach > 0)) reach = 0;
    // The reach is exact against a wall's face. Near a building's corner the
    // wall is a point, not a half-plane, and the reach along the way to it
    // would count the middle of the car's side as touching a corner that
    // stands clear of it (WP24, Appendix AB.5). Unless that point lies in the
    // quarter, the quarter meets a wall only as deep as its deepest corner.
    const px = x - w.nx * w.d;
    const pz = z - w.nz * w.d;
    const pa = (px - cx) * sh + (pz - cz) * ch;
    const pb = (px - cx) * ch - (pz - cz) * sh;
    const g = OPEN_WALL_HYST;
    if (!(pa > a0 - g && pa < a1 + g && pb > b0 - g && pb < b1 + g)) {
      let deep = -Infinity;
      for (const qa of [a0, a1]) {
        for (const qb of [b0, b1]) {
          const q = owWall(worldOpen.index, cx + qa * sh + qb * ch, cz + qa * ch - qb * sh);
          deep = Math.max(deep, q ? -q.d : -OW_LIMITS.wallReach);
        }
      }
      // reach − d is how deep the quarter meets the wall; keep the shallower.
      reach = Math.min(reach, Math.max(0, deep + w.d));
    }
  }
  const raw = reach - w.d;
  // Which id the wheel knows the wall by, and on which side the engine holds it.
  const alias = out.wi === w.id ? w.id : out.wi === w.id + OPEN_WALL_ALIAS ? w.id + OPEN_WALL_ALIAS : null;
  let wi;
  let wd;
  if (alias !== null && out.insideWall === true) {
    wi = alias;
    wd = Math.min(raw + OPEN_WALL_HYST, OPEN_WALL_STEP);
  } else {
    // New to the wheel, or held beyond it: start on the allowed side.
    wi = alias === w.id ? w.id + OPEN_WALL_ALIAS : w.id;
    wd = Math.min(raw, -0.001);
  }
  // The engine pushes a wheel by wn * (wd * ws): wn * ws is the way back.
  const ws = sh * mz - ch * mx < 0 ? 1 : -1;
  out.w = true;
  out.wSolid = true;
  out.wi = wi;
  out.wd = wd;
  out.ws = ws;
  out.wn = { x: w.nx * ws, y: 0, z: w.nz * ws };
  if (worldOpen.walls) {
    worldOpen.walls.reports += 1;
    // A contact: the engine meets the wall this step (wd >= 0 on the allowed side).
    if (wd >= 0) worldOpen.walls.contacts += 1;
    if (w.id === OW_EDGE_WALL) worldOpen.walls.edge += 1;
    else if (typeof w.water === 'number') worldOpen.walls.water += 1;
    else if (w.thin === 'rail') worldOpen.walls.rail += 1;
  }
  return true;
}

/** Where setPose puts the car (see the header's _openPose). */
function openPose(x, z, h) {
  if (!worldOpen || !worldOpen.index) return null;
  worldOpen.placed += 1;
  // The engine places the car twice while it starts, the second time where
  // the first put it: until the car has driven, a placement at the start
  // pose keeps it (a saved or queried pose off a lane's centre included).
  const s0 = worldOpen.startPose;
  const atStart = s0 && worldOpen.metres < OPEN_START_KEEP && [x, z].every((n) => typeof n === 'number' && isFinite(n)) && Math.hypot(x - s0.x, z - s0.z) < OPEN_START_KEEP;
  if (s0 && (worldOpen.placed === 1 || atStart)) return { x: s0.x, z: s0.z, h: s0.h };
  if (![x, z].every((n) => typeof n === 'number' && isFinite(n))) return worldOpen.startPose ? { x: worldOpen.startPose.x, z: worldOpen.startPose.z, h: worldOpen.startPose.h } : null;
  return openSnapClear(x, z, typeof h === 'number' && isFinite(h) ? h : 0);
}

/**
 * The nearest street lane to (x, z) where a car may stand (openClear): a
 * street beyond the town edge or in a building is passed over by snapping
 * again from a point pulled into the town. { x, z, h } or null.
 */
function openSnapClear(x, z, h) {
  const ix = worldOpen.index;
  let p = owSnapPose(ix, x, z, h, handSign());
  if (p && openClear(ix, p.x, p.z)) return { x: p.x, z: p.z, h: p.h };
  const t = ix.town;
  const m = 30;
  const qx = Math.min(t.x1 - m, Math.max(t.x0 + m, x));
  const qz = Math.min(t.z1 - m, Math.max(t.z0 + m, z));
  p = owSnapPose(ix, qx, qz, h, handSign());
  if (p && openClear(ix, p.x, p.z)) return { x: p.x, z: p.z, h: p.h };
  const s0 = owStartPose(ix, handSign());
  return s0 ? { x: s0.x, z: s0.z, h: s0.h } : null;
}

function describeMap() {
  if (!worldMap) return null;
  const rt = worldMap.runtime;
  const pin = worldMap.pin;
  return {
    state: worldMap.state,
    name: worldMap.name,
    spec: worldActive.spec,
    hand: worldActive.hand,
    world: rt ? Object.assign({}, rt.world) : { id: ldSplitName(pin.world).id, version: ldSplitName(pin.world).version, sha256: pin.worldSha256 },
    route: rt ? rt.route : pin.routeSha256,
    corridor: rt ? rt.corridor : pin.corridorSha256,
    origin: rt ? Object.assign({}, rt.origin) : null,
    nodes: rt ? rt.nodes : null,
    routeEndNode: rt ? rt.routeEndNode : null,
    edges: rt ? rt.edges.length : null,
    junctions: rt ? rt.junctions : null,
    licence: rt ? Object.assign({}, rt.licence) : null,
    osmBase: rt ? rt.osmBase : null,
    ms: worldMap.ms,
    error: worldMap.error ? Object.assign({}, worldMap.error) : null,
    draft: !!worldActive.map.draft,
    water: worldCarve ? Object.assign({ version: worldCarve.version, ms: worldCarve.ms, level: WC_LIMITS.level, floor: WC_LIMITS.floor, bank: WC_LIMITS.bank }, worldCarve.stats) : null,
  };
}

/** Index of the map edge under node k, or -1 (no loaded map, lead-in, run-out). */
function mapEdgeIndex(k) {
  const rt = worldMap && worldMap.runtime;
  if (!rt || !(k >= 0) || k >= rt.routeEndNode || k >= rt.edgeOf.length) return -1;
  return rt.edgeOf[Math.floor(k)];
}

/** The OpenStreetMap edge under node k (see header), or null. */
function roadAtNode(k) {
  const e = mapEdgeIndex(k);
  if (e < 0) return null;
  const rt = worldMap.runtime;
  const edge = rt.edges[e];
  const node = Math.floor(k);
  const j = rt.junctionsAt.get(node);
  return { node: node, edge: edge.id, dir: edge.dir, name: edge.name, ref: edge.ref, cls: edge.cls, junctions: j ? j.slice() : null };
}

function mapProjection() {
  const rt = worldMap && worldMap.runtime;
  if (rt) return rt.projection;
  return worldOpenWorld;
}
// An open world's projection, made once its pack has loaded.
let worldOpenWorld = null;

function finiteArgs() {
  for (let i = 0; i < arguments.length; i++) {
    if (typeof arguments[i] !== 'number' || !isFinite(arguments[i])) return false;
  }
  return true;
}

function sceneryState() {
  if (worldScenery) {
    const st = worldScenery.state();
    if (worldHasHighway) {
      const f = featuresActive();
      st.highway = { version: HIGHWAY_KIT_VERSION, seed: worldSeed.seed, seedSource: worldSeed.source, layout: f ? f.stats() : null };
    }
    return st;
  }
  return { active: false, reason: worldActive.guided ? 'no_kit' : 'rural' };
}

function sceneryRefusal() {
  return { ok: false, code: 'no_scenery', message: worldActive.guided ? 'this world has no kerbed or highway zone, so no scenery layer' : 'the rural road has no scenery layer' };
}

/** Overpasses, gantries and noise walls of nodes from..to (the highway kit). */
function sceneryFeatures(from, to) {
  const f = featuresActive();
  if (!f) return { ok: false, code: 'no_highway', message: 'this world has no highway zone' };
  const a = Math.max(0, Math.floor(Number(from)));
  const b = Math.floor(Number(to));
  if (!isFinite(a) || !isFinite(b) || b < a) return { ok: false, code: 'bad_range', message: 'from and to must be node indices with from <= to' };
  if (b - a > 100000) return { ok: false, code: 'bad_range', message: 'at most 100000 nodes at a time' };
  const r = f.inRange(a, b);
  // Only where the node's zone has the highway kit.
  const onKit = (k) => {
    const kit = kitOf(k);
    return !!(kit && kit.highway);
  };
  return {
    ok: true,
    from: a,
    to: b,
    seed: worldSeed.seed,
    overpasses: r.overpasses.filter(onKit),
    gantries: r.gantries.filter((g) => onKit(g.node)).map((g) => ({ node: g.node, far: g.far })),
    // The layout's sides are toward the ego's outer edge (-1) or the far
    // carriageway (+1); the API reports the driver's left and right.
    walls: r.walls.map((w) => ({ side: w.side * handSign() < 0 ? 'left' : 'right', from: w.from, to: w.to })),
  };
}

const worldSceneryApi = {
  /** Streaming state, kits in range, environment the material answers to. */
  state: () => sceneryState(),
  /** Overpasses, gantries and noise walls of the highway kit between two nodes. */
  features: (from, to) => sceneryFeatures(from, to),
  /** A suburban or urban world's chunk hashes (its plan, independent of where the road lies). */
  hashes: (from, to) => suburbHashes(from, to),
  /** Show (default) or hide the layer for this page; returns whether it is shown. */
  enabled(on) {
    if (!worldScenery) return false;
    return on === undefined ? worldScenery.on : worldScenery.setEnabled(on);
  },
  /** Grey box on the road ahead, in the scenery material (acceptance checks). */
  testBox: (opts) => (worldScenery ? worldScenery.testBox(opts) : sceneryRefusal()),
  clearTestBox: () => (worldScenery ? worldScenery.clearTestBox() : false),
  _debugChunks: () => (worldScenery ? worldScenery._debugChunks() : []),
  _debugMapChunks: () => (worldScenery ? worldScenery._debugMapChunks() : []),
  _debugMapBuilding: (id) => (worldScenery ? worldScenery._debugMapBuilding(id) : null),
};

const WorldRoads = {
  get: () => worldStore.get(),
  set: (input) => setWorld(input),
  reset: () => setWorld({ kind: 'rural' }),
  apply: () => {
    if (typeof location !== 'undefined') location.reload();
  },
  check: (input) => checkWorld(input),
  subscribe: (fn) => worldStore.subscribe(fn),
  list: () => listWorlds(),
  /** Canonical spec string of the stored world (or of config / spec `input`). */
  spec(input) {
    if (input === undefined) return worldSpec(worldStore.get());
    const res = normaliseWorld(input);
    return res.ok ? worldSpec(res.value) : null;
  },
  active: () => describeActive(),
  /** Traffic hand of the running world: 'left' (rural, default) or 'right'. */
  hand: () => (handSign() < 0 ? 'right' : 'left'),
  terrain: () => activeTerrain(),
  segments:() => (worldActive.guided && worldActive.segments ? worldActive.segments.map((s) => [s[0], s[1]]) : null),
  steerAt: (k) => steerOf(k),
  /** Generator, version, seed and progress of a synthetic world, or null. */
  synth: () => describeSynth(),
  lanes: () => copyLanes(worldActive.guided ? worldActive.lanes : null),
  stampAt: (k) => stampOf(k),
  /**
   * Whether the stored world (what the next load runs), or `input`, stamps
   * its own lanes; false for an invalid `input`. The integration API uses it
   * to refuse a staged lane layout that the next load would ignore.
   */
  stampsLanes(input) {
    if (input === undefined) return worldOwnLanes(resolveWorld(worldStore.get()));
    const res = normaliseWorld(input);
    return res.ok ? worldOwnLanes(resolveWorld(res.value)) : false;
  },
  deco: () => (worldActive.guided && worldActive.deco ? worldActive.deco.map((s) => [s[0], s[1]]) : null),
  decoAt: (k) => copyDeco(decoOf(k)),
  clearAt: (x, z) => worldClear.clearedAt(x, z) || worldBuilt.clearedAt(x, z),
  live() {
    const out = Object.assign({}, worldLive);
    out.firstSteerError = worldLive.firstSteerError ? Object.assign({}, worldLive.firstSteerError) : null;
    out.clearCells = worldClear.size();
    out.builtCells = worldBuilt.size();
    // An open world: where the car is on the network (null elsewhere).
    out.open = describeOpenCar();
    return out;
  },
  /** A map world's chain and load state (see header), or null. */
  map: () => describeMap(),
  /** An open world's pack, load state and where the car is on its network (see header), or null. */
  open: () => describeOpen(),
  /** The draft route stored in this browser (see header), or null. */
  draft() {
    if (!worldDraft) return null;
    const d = worldDraft;
    return { map: d.map, world: d.world, worldSha256: d.worldSha256, hand: d.hand, label: d.label, created: d.created, length: d.length, waypoints: d.waypoints, routeSha256: d.routeSha256, corridorSha256: d.corridorSha256 };
  },
  /**
   * An open world: where (x, z), heading h (default 0), is on the network
   * (owLocate: street, edge, name, dir, lateral, lane, ...) and what the
   * ground is there; null elsewhere, before the pack is indexed, or when no
   * street is within reach.
   */
  locate(x, z, h) {
    if (!worldOpen || !worldOpen.index || !finiteArgs(x, z)) return null;
    const hh = typeof h === 'number' && isFinite(h) ? h : 0;
    const l = owLocate(worldOpen.index, x, z, hh, handSign());
    return l ? Object.assign(l, { ground: owGround(worldOpen.index, x, z) }) : null;
  },
  /**
   * An open world's autopilot (WP24): follow a planned route from the street
   * the car drives, through `waypoints` ([{ x, z } | { lat, lon } | { vertex }],
   * any via points then the end; `options` as world:route's), stopping at its
   * end; or drop the route (`waypoints` null) and drive on by the autopilot's
   * own choices. { ok, value: { length, arcs, turns, waypoints } | null } or
   * { ok: false, code, message } (not_open, not_ready, bad_request,
   * bad_waypoint, no_route).
   */
  openRoute(waypoints, options) {
    return openSetRoute(waypoints, options);
  },
  /**
   * An open world's places (WP25, `<edge id>@<metres>`): openPlace(id) puts
   * one on the map ({ ok, value: { id, edge, along, length, x, y, heading,
   * name, cls, core } }); openCarPlace() is the place under the car;
   * openDistances(ids, fromId?) gives the network distance (m, null where no
   * legal way leads) from the car or from a place; openPath(ids, { drive })
   * the way from the car through them ({ length, legs, line, arcs, drive }),
   * which the autopilot follows to the last place with `drive`. Failures:
   * not_open, not_ready, bad_request, bad_place, unknown_edge, not_routable,
   * off_edge, no_route.
   */
  /** Streets within r metres of (x, z) on an open world (for drawing; [] otherwise). */
  openStreetsNear(x, z, r) {
    return openStreetsNear(x, z, r);
  },
  openPlace(id) {
    const bad = openPlacesReady();
    if (bad) return bad;
    const p = opPlace(worldOpen.driveCtx, id);
    return p.ok ? { ok: true, value: openPlaceOut(p) } : { ok: false, code: p.code, message: p.message };
  },
  openCarPlace() {
    const bad = openPlacesReady();
    if (bad) return bad;
    const s = openSearchStart(false);
    if (!s) return { ok: false, code: 'not_ready', message: 'the car is not on a street yet' };
    const a = worldOpen.driveCtx.graph.arcs[s.arc];
    const along = a.dir > 0 ? s.along : a.len - s.along;
    return { ok: true, value: { id: opId(a.id, along), edge: a.id, along: Math.round(along * 10) / 10, dir: a.dir > 0 ? 'forward' : 'backward', x: openRound(worldOpen.car.x), y: openRound(worldOpen.car.z) } };
  },
  openDistances(ids, fromId) {
    return openDistances(ids, fromId);
  },
  openPath(ids, options) {
    return openPath(ids, options);
  },
  /** Forget an open world's saved pose and odometer (the next load starts at the pack's start); true if one was stored. */
  openForget() {
    if (!worldOpen) return false;
    let had = false;
    try {
      had = localStorage.getItem(OPEN_POSE_KEY + worldOpen.name) !== null;
      localStorage.removeItem(OPEN_POSE_KEY + worldOpen.name);
    } catch (_e) {}
    // Not saved again on this page either.
    worldOpen.saved = null;
    worldOpen.forgotten = true;
    return had;
  },
  /** The OpenStreetMap edge under node k of a loaded map world (an open world: under the car, whatever k), or null. */
  roadAt(k) {
    if (worldOpen) {
      const l = worldOpen.loc;
      return l ? { node: null, edge: l.edge, dir: l.dir, name: l.name, ref: l.ref, cls: l.cls, junctions: null } : null;
    }
    return roadAtNode(Number(k));
  },
  /** WGS84 degrees -> world { x, z } metres, or null without a geographic reference. */
  toLocal(lat, lon) {
    const pr = mapProjection();
    if (!pr || !finiteArgs(lat, lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    const p = pr.toLocal(lat, lon);
    return { x: p.x, z: p.z };
  },
  /** World { x, z } metres -> WGS84 { lat, lon } degrees, or null likewise. */
  toWgs84(x, z) {
    const pr = mapProjection();
    if (!pr || !finiteArgs(x, z)) return null;
    const g = pr.toWgs84(x, z);
    return { lat: g.lat, lon: g.lon };
  },
  error: () => (worldBoot.error ? Object.assign({}, worldBoot.error) : null),
  /**
   * Saved-progress suffix of the stored world, or of `input`; null when
   * `input` is not a valid world. The integration API uses it to stage a
   * start node for the next load.
   */
  progressSuffix(input) {
    if (input === undefined) return worldSuffix(worldStore.get());
    const res = normaliseWorld(input);
    return res.ok ? worldSuffix(res.value) : null;
  },
  on(type, fn) {
    const set = worldListeners[type];
    if (!set || typeof fn !== 'function') return () => false;
    set.add(fn);
    return () => set.delete(fn);
  },
  kinds: WORLD_KINDS.slice(),
  limits: Object.assign({}, WORLD_LIMITS),
  scenery: worldSceneryApi,

  // --- engine seam (see header) ---
  _on: () => worldActive.guided,
  _hand: () => handSign(),
  _defer(run) {
    if (worldOpen) {
      if (worldOpen.state === 'ready') return false;
      if (worldOpen.state === 'loading' && typeof run === 'function') worldOpen.run = run;
      return true;
    }
    if (!worldMap || worldMap.state === 'ready') return false;
    if (worldMap.state === 'loading' && typeof run === 'function') worldMap.run = run;
    return true;
  },
  _steer: (k) => steerOf(k),
  _pose0: () => (worldActive.pose0 ? Object.assign({}, worldActive.pose0) : null),
  _lanes: () => worldOwnLanes(worldActive),
  _stamp: (k) => stampOf(k),
  _deco: () => worldOwnDeco(worldActive),
  _decoAt: (k) => engineDecoOf(k),
  _decoNode(node) {
    if (!node) return null;
    rasterSegment(node);
    if (WORLD_SUBURB) {
      try {
        suburbNode(node);
      } catch (e) {
        console.error('WorldRoads: ' + (WORLD_URBAN ? 'urban' : 'suburb') + ' chunk not planned at node ' + node.i, e);
      }
    }
    return engineDecoOf(node.i);
  },
  _clearAt: (x, z) => worldClear.clearedAt(x, z) || worldBuilt.clearedAt(x, z) || carvedAt(x, z),
  _builtAt: (x, z) => worldBuilt.clearedAt(x, z) || carvedAt(x, z),
  _paves: () => WORLD_SUBURB || !!worldActive.map,
  _pavedAt: (x, z) => !!(worldSuburb && worldSuburb.pavedAt(x, z)) || carvedAt(x, z),
  _carveOn: () => !!worldActive.map,
  _carve: (x, z) => (worldCarve ? wcDepth(worldCarve, x, z) : 0),
  _bridge: (node) => bridgeNode(node),
  _apron: (k, w) => apronOf(k, w),
  _walls: (k, w) => wallsOf(k, w),
  _terrain: () => activeTerrain(),
  _suffix:() => worldActive.suffix,
  _engineBegin(info) {
    // The engine starts a road from this seed (every load and every live
    // regeneration). A synthetic world lays its road out from it, and the
    // highway kit its overpasses, gantries and noise walls. `initial` is the
    // node the car starts at: a suburban world plans its houses from a
    // little behind it on.
    if (!worldActive.guided || !info || info.seed == null) return;
    const seed = String(info.seed);
    worldSeed = { seed: seed, source: 'engine' };
    if (typeof info.initial === 'number' && isFinite(info.initial) && info.initial >= 0) worldStartNode = Math.floor(info.initial);
    if (!worldActive.generator) return;
    if (worldSynth && worldSynth.seed === seed) {
      worldSynth.source = 'engine';
    } else {
      worldSynth = buildSynth(worldActive.generator, seed, 'engine');
    }
    // A new road: its node 0 may lie elsewhere, so the houses are placed and
    // planned again from its first nodes.
    if (worldSuburb) {
      worldSuburb.unalign();
      worldBuilt.clear();
    }
    worldSuburbLast = -1;
  },
  _engineAttach(handles) {
    worldHandles = handles || null;
    worldLive.attached = !!worldHandles;
    if (worldScenery) worldScenery.attach(worldHandles);
    // The render panel exists by now: move the map credit into it.
    if ((worldMap && worldMap.runtime) || (worldOpen && worldOpen.index)) ldPlaceCredit();
    emitWorld('attach', describeActive());
  },
  _engineUpdate(dt) {
    const road = worldHandles && worldHandles.roadState;
    if (!road) return;
    // An open world: the car's pose to the tile source before it streams.
    if (worldOpen && worldOpen.index) openFrame();
    if (worldScenery) worldScenery.update(dt);
    const k = road.vehicleIndex;
    if (typeof k !== 'number' || !isFinite(k)) return;
    worldLive.vehicleIndex = k;
    if (k - worldClearPrunedAt >= 100) {
      worldClearPrunedAt = k;
      worldClear.prune(k - CLEAR_KEEP_BEHIND);
      // A suburban world's houses behind the car (a map world's stay).
      if (worldSuburb) {
        worldSuburb.prune(k);
        worldBuilt.prune(k - CLEAR_KEEP_BEHIND);
      }
    }
    // A map world reports the OpenStreetMap edge the car moves onto.
    if (worldMap && worldMap.runtime) {
      const e = mapEdgeIndex(k);
      if (e !== worldEdgeIndex) {
        const before = worldLive.edge;
        worldEdgeIndex = e;
        const road = e >= 0 ? roadAtNode(k) : null;
        worldLive.edge = road ? road.edge : null;
        if (road) emitWorld('edge', Object.assign({ world: worldActive.id, previous: before }, road));
      }
    }
    if (!worldOpen && !worldLive.routeEnded && worldLive.routeEndNode !== null && k >= worldLive.routeEndNode) {
      worldLive.routeEnded = true;
      emitWorld('routeEnd', { world: worldActive.id, node: k, routeEndNode: worldLive.routeEndNode });
    }
  },
  _engineReset() {
    worldHandles = null;
    worldLive.attached = false;
    if (worldScenery) worldScenery.reset();
    if (worldSuburb) worldSuburb.unalign();
    worldLive.vehicleIndex = null;
    worldLive.routeEnded = false;
    worldLive.edge = null;
    worldEdgeIndex = -1;
    if (worldOpen) worldOpen.loc = null;
    emitWorld('reset', describeActive());
  },
  _open: () => !!worldOpen,
  _openGround: (x, z) => (worldOpen && worldOpen.index ? owGround(worldOpen.index, x, z) : 2),
  _openPose: (x, z, h) => openPose(x, z, h),
  _openKerb: OW_LIMITS.kerb,
  _openWall: (x, z, out, cx, cz, h, wheels) => openWall(x, z, out, cx, cz, h, wheels),
  _openNode() {
    if (!worldOpen || !worldOpen.car) return null;
    return { dist: openOdometer(), wrongWay: worldOpen.wrongWay };
  },
  _openDrive: (x, z, h, v, dt) => openDrive(x, z, h, v, dt),
  _openTraffic: {
    version: OPEN_TRAFFIC_VERSION,
    limits: OT_LIMITS,
    ready: () => !!(worldOpen && worldOpen.state === 'ready' && worldOpen.driveCtx),
    failed: () => (worldOpen && worldOpen.state === 'failed' ? Object.assign({}, worldOpen.error) : null),
    create: (seed) => openTrafficCreate(seed),
    step: (dt, ego) => openTrafficStep(dt, ego),
    spawnPoint: (ego, hidden, oncoming) => (worldOpen && worldOpen.traffic ? otSpawnPoint(worldOpen.traffic.sim, ego, hidden, oncoming) : null),
    add: (o) => (worldOpen && worldOpen.traffic ? otAdd(worldOpen.traffic.sim, o) : null),
    remove: (id) => (worldOpen && worldOpen.traffic ? otRemove(worldOpen.traffic.sim, id) : false),
    eventPose: (x, z, h, distance, lane) => openTrafficEventPose(x, z, h, distance, lane),
    occluded: (x0, z0, x1, z1) => openOccluded(x0, z0, x1, z1),
    state: () => (worldOpen && worldOpen.traffic ? otState(worldOpen.traffic.sim) : []),
    sim: () => (worldOpen && worldOpen.traffic ? worldOpen.traffic.sim : null),
  },
  _openLane() {
    const l = worldOpen && worldOpen.loc;
    if (!l || l.laneOffset === null || !(l.d < OW_LIMITS.reach)) return null;
    return { off: -l.laneOffset, half: l.laneHalf };
  },
  _engineSteerError(k, detail) {
    worldLive.steerErrors += 1;
    if (!worldLive.firstSteerError) {
      worldLive.firstSteerError = { node: k + 1, detail: String(detail) };
      emitWorld('steerError', { world: worldActive.id, node: k + 1, detail: String(detail) });
    }
  },
};

if (typeof window !== 'undefined') {
  window.WorldRoads = WorldRoads;
}

// Settings-sidebar section (worlds-plan.md WP7). No document in Node tests.
const worldPanel = typeof document !== 'undefined' && typeof MutationObserver !== 'undefined' ? new WorldPanel(WorldRoads) : null;

})();
