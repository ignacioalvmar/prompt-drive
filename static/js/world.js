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
  motorway: Object.freeze({
    label: 'Motorway: no engine walls or signs; grass from 1.5 m, trees from 10 m',
    walls: false, signs: false, grass: 1.5, trees: 10,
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

  return {
    cell: cell,
    add: add,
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
// engine's own verge stays. `motorway` has no kerb; its guardrails and verge
// come with the highway kit (WP10).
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
    label: 'Motorway: no kerb (guardrails and verge come with the highway kit)',
    kerb: false, verge: 0, sidewalk: 0,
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
 * a frozen { name, label, kerb, verge, sidewalk, apron, faces }, or null.
 * The same object is returned for the same kit, so callers may compare kits
 * with ===.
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
 *   next one.
 * opts: { originX, originZ, capStart, capEnd } — positions are relative to the
 *   origin; capStart / capEnd seal a run that touches the first / last frame
 *   (false when the neighbouring stretch continues the same kit).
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

  // Runs: frames s .. e-1 share a kit; the run's geometry spans s .. e.
  let s = 0;
  while (s < n - 1) {
    const kit = frames[s].kit || null;
    let e = s + 1;
    while (e < n - 1 && (frames[e].kit || null) === kit) e++;
    if (kit && kit.kerb) runs.push({ kit, s, e });
    s = e;
  }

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
      const capStart = run.s > 0 || o.capStart !== false;
      const capEnd = run.e < n - 1 || o.capEnd !== false;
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
// HIGHWAY_LANES and HIGHWAY_DECO are the cross-section the facade stamps
// until the highway kit (WP10) brings its own.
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

/** Lanes of the highway until WP10: 2+2 at 3.5 m, 130 km/h (36.1 m/s). */
const HIGHWAY_LANES = Object.freeze([[1, Object.freeze({ forward: 2, backward: 2, width: 3.5, vmax: 36.1 })]]);

/** Roadside of the highway: the motorway profile everywhere. */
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
 * table (worlds-plan.md §4.10): { kind: 'highway' }, string form 'highway'.
 * Its steers come from packages/world-plan/src/synth/highway.js through
 * corridor/steer.js; the facade builds them once the engine names the seed.
 * It brings its own lanes and decoration (HIGHWAY_LANES, HIGHWAY_DECO) and
 * takes no table, lanes, deco or pose.
 *
 * A map world names a pinned route through an OpenStreetMap pack,
 * '<mapId>@<version>' like the content maps under maps/<mapId>/<version>/:
 * { kind: 'map', map: 'ingolstadt-01@2027.01' }, string form
 * 'map:ingolstadt-01@2027.01' (`?map=ingolstadt-01@2027.01`). No map world
 * ships yet (WORLD_MAPS is empty), so a well-formed name answers unknown_map.
 */






/** Every kind the design knows about (worlds-plan.md §4.4). */
const WORLD_KINDS = ['rural', 'highway', 'suburban', 'urban', 'map', 'test'];

/** Kinds this build can load. The rest arrive with WP15-WP19. */
const WORLD_AVAILABLE = { rural: true, highway: true, test: true };

/**
 * Synthetic kinds: laid out from the scene seed by a generator, endless, with
 * their own lanes and decoration (see header).
 */
const WORLD_SYNTHETIC = {
  highway: {
    version: HIGHWAY_VERSION,
    label: 'Highway: endless, laid out from the scene seed; 2+2 lanes at 130 km/h, motorway roadside',
    lanes: HIGHWAY_LANES,
    deco: HIGHWAY_DECO,
  },
};

/**
 * Map worlds this build can load, by '<mapId>@<version>' (worlds-plan.md
 * WP12-WP15). Content maps pinned on the native road (synth-town-01) are not
 * map worlds: PromptDrive.content.map.apply loads them.
 */
const WORLD_MAPS = {};

/** '<mapId>@<version>': lower-case id, version of letters, digits and . _ - */
const WORLD_MAP_NAME = /^[a-z0-9][a-z0-9-]{0,63}@[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;

const WORLD_KIND_LABELS = {
  rural: 'Rural (native road)',
  highway: 'Highway',
  suburban: 'Suburban',
  urban: 'Urban',
  map: 'Map (OpenStreetMap pack)',
  test: 'Test steer table (development)',
};

/**
 * Terrain profile per kind (packages/world-plan/src/terrain.js). Rural keeps
 * the topography the player picked; a guided road cannot steer round hills or
 * water, so every guided kind gets ground with no water and grades under 8%.
 * Urban and map worlds may move to a flatter profile once buildings arrive.
 */
const WORLD_KIND_TERRAIN = {
  rural: null,
  highway: 'gentle',
  suburban: 'gentle',
  urban: 'gentle',
  map: 'gentle',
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
  const spec = String(text == null ? '' : text).trim();
  if (!spec) return worldError('bad_spec', 'empty world spec');
  const colon = spec.indexOf(':');
  const kind = (colon < 0 ? spec : spec.slice(0, colon)).toLowerCase();
  const rest = colon < 0 ? '' : spec.slice(colon + 1);
  if (kind === 'map' && rest) return { ok: true, value: { kind: 'map', map: rest.trim() } };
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
        return worldError('bad_spec', 'after the steer table only ;lanes:<count>x<forward>+<backward>,... and ;deco:<count>x<profile>,... may follow, each once');
      }
    }
    return { ok: true, value: value };
  }
  if (rest.indexOf(';') >= 0) return worldError('bad_spec', 'built-in test tables carry their own lanes and decoration; use test:seg:...;lanes:...;deco:...');
  return { ok: true, value: { kind: 'test', test: rest } };
}

/**
 * Turn a spec string or a config object into a canonical config, or an error
 * { ok: false, code, message } with code one of bad_spec, unknown_kind,
 * kind_unavailable, unknown_map, unknown_test, bad_table, bad_lanes,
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
  // A named map is looked up before the kind's availability, so a caller
  // learns that this map is missing rather than that no map loads at all.
  if (kind === 'map' && cfg.map != null) {
    if (typeof cfg.map !== 'string') return worldError('bad_config', 'map must be a string "<mapId>@<version>"');
    if (!WORLD_MAP_NAME.test(cfg.map)) {
      return worldError('bad_spec', 'a map is named <mapId>@<version>, e.g. ingolstadt-01@2027.01');
    }
    if (!hasOwn(WORLD_MAPS, cfg.map)) {
      const known = Object.keys(WORLD_MAPS);
      return worldError('unknown_map', 'no map world ' + cfg.map + ' in this build (' +
        (known.length ? 'known: ' + known.join(', ') : 'none ships yet') +
        '); content maps on the native road load with PromptDrive.content.map.apply');
    }
  }
  if (!WORLD_AVAILABLE[kind]) {
    return worldError('kind_unavailable', 'world kind "' + kind + '" is not available in this build yet');
  }
  if (kind === 'rural') {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the rural world takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: 'rural' } };
  }
  if (hasOwn(WORLD_SYNTHETIC, kind)) {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the ' + kind + ' world is laid out from the scene seed; it takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: kind } };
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
  return { ok: true, value: out };
}

/** Canonical config -> spec string (pose not included; see `worldPose`). */
function worldSpec(cfg) {
  if (!cfg || cfg.kind === 'rural') return 'rural';
  if (cfg.test) return 'test:' + cfg.test;
  if (cfg.segments) return 'test:seg:' + customText(cfg);
  return String(cfg.kind);
}

/**
 * Stable id of a canonical config. Different geometry, lane stamps or
 * decoration, different id (a custom table without lanes or decoration keeps
 * its pre-WP5 id, one without decoration its WP5 id).
 */
function worldId(cfg) {
  if (!cfg || cfg.kind === 'rural') return 'rural';
  // A synthetic world is a function of the seed, which the progress key
  // already holds.
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) return cfg.kind;
  let id = cfg.test ? 'test:' + cfg.test : 'test:seg:' + fnv1a(customText(cfg));
  if (cfg.pose) id += '@' + fnv1a(cfg.pose.x + ',' + cfg.pose.z + ',' + cfg.pose.a);
  return id;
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
    return { id: id, kind: 'rural', spec: 'rural', label: WORLD_KIND_LABELS.rural, guided: false, generator: null, segments: null, table: null, lanes: null, stamps: null, deco: null, decoCompiled: null, pose0: null, suffix: '', terrain: null };
  }
  const terrain = worldTerrainName(cfg.kind);
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) {
    const syn = WORLD_SYNTHETIC[cfg.kind];
    const lanes = checkLaneSegments(syn.lanes).value;
    const deco = checkDecoSegments(syn.deco).value;
    return {
      id: id,
      kind: cfg.kind,
      spec: worldSpec(cfg),
      label: syn.label,
      guided: true,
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
    label: cfg.test ? WORLD_TEST_TABLES[cfg.test].label : 'Custom steer table' + (extras.length ? ' with ' + extras.join(' and ') : ''),
    guided: true,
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
    terrains: Object.keys(TERRAIN_PROFILES).map((name) => ({ name: name, label: TERRAIN_PROFILES[name].label })),
    decoProfiles: Object.keys(DECO_PROFILES).map((name) => Object.assign({ name: name }, DECO_PROFILES[name])),
    maps: Object.keys(WORLD_MAPS).map((name) => ({ spec: 'map:' + name, map: name, label: WORLD_MAPS[name].label })),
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

    this.specRow = wpEl('label', 'pd-wrow');
    this.specIn = wpEl('input');
    this.specIn.type = 'text';
    this.specIn.spellcheck = false;
    this.specIn.placeholder = 'test:seg:40x0,3x-1.13;lanes:20x1+1';
    this.specRow.appendChild(this.specIn);

    this.err = wpEl('div', 'pd-werr');
    this.content.append(this.kindRow, this.testRow, this.specRow, this.err);

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    for (const ctl of [this.kindSel, this.testSel, this.specIn]) {
      ctl.addEventListener('click', (e) => e.stopPropagation());
    }
    this.kindSel.addEventListener('change', () => this._render());
    this.testSel.addEventListener('change', () => this._render());
    this.specIn.addEventListener('input', () => this._render());

    const btns = wpEl('div', 'pd-wbtns');
    this.loadBtn = wpEl('button', 'apply', 'Load world');
    this.loadBtn.addEventListener('click', stop(() => this._load()));
    this.ruralBtn = wpEl('button', null, 'Back to rural');
    this.ruralBtn.addEventListener('click', stop(() => this._rural()));
    btns.append(this.loadBtn, this.ruralBtn);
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
    if (cfg.kind === 'test') {
      const builtin = cfg.test && !cfg.pose ? 'test:' + cfg.test : null;
      this.testSel.value = builtin || WP_CUSTOM;
      if (!builtin) this.specIn.value = spec;
    }
  }

  /** The world the form describes: a spec string, or null with no input yet. */
  _formSpec() {
    const kind = this.kindSel.value;
    if (kind !== 'test') return kind;
    if (this.testSel.value !== WP_CUSTOM) return this.testSel.value;
    const text = this.specIn.value.trim();
    return text || null;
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
    const extras = [
      synth ? 'laid out from seed ' + synth.seed : null,
      a.terrain ? a.terrain + ' terrain' : null,
      a.lanes ? 'own lanes' : null,
      a.deco ? 'own roadside' : null,
    ].filter(Boolean);
    this.now.innerHTML =
      wpEsc(a.guided ? a.spec : 'Rural (native road)') +
      '<small>' + wpEsc(a.guided ? a.label + (extras.length ? ' · ' + extras.join(', ') : '') : 'The engine plans the road from the seed') + '</small>';

    const kind = this.kindSel.value;
    const isTest = kind === 'test';
    const isCustom = isTest && this.testSel.value === WP_CUSTOM;
    this.testRow.classList.toggle('hidden', !isTest);
    this.specRow.classList.toggle('hidden', !isCustom);

    const spec = this._formSpec();
    const res = spec ? this.wr.check(spec) : null;
    this.err.textContent = res && !res.ok ? res.code + ': ' + res.message : '';
    this.loadBtn.disabled = this.busy || !res || !res.ok;
    this.ruralBtn.disabled = this.busy || (!a.guided && this.wr.get().kind === 'rural');

    const stored = this.wr.spec() || 'rural';
    const notes = [];
    if (bootErr) notes.push('The address bar asked for <b>' + wpEsc(bootErr.spec) + '</b>, which was refused (' + wpEsc(bootErr.code) + ').');
    if (stored !== a.spec) notes.push('Stored for the next load: <b>' + wpEsc(stored) + '</b>.');
    if (kind === 'highway' || synth) notes.push('The highway is endless and lays its road out from the seed: the same seed always gives the same highway, another seed (scene menu) another one.');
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


/* --- Scenery.js --- */
// Scenery layer of guided worlds (worlds-plan.md §4.9, WP8): kerbs and
// sidewalks streamed along the engine's road.
//
// The road is cut into chunks of SC_CHUNK_NODES nodes. Each chunk is one mesh
// (one draw call) built from the live road samples (node.ps / node.ns, ten per
// node, the samples the engine's terrain projects onto) and the kit of each
// node's decoration zone (kits.js). Chunks from SC_BEHIND nodes behind the car
// to SC_AHEAD nodes ahead are kept; the rest are disposed. The engine unlinks
// the road behind the car, so a chunk is built while its nodes lie ahead and
// kept as built once the car has passed. Neighbouring chunks
// share their boundary sample, so a kerb runs on with no seam; it is capped
// only where a kit starts or stops.
//
// All chunks share one Lambert material with vertex colours: the engine's
// standard lights and fog light, darken and fog it (env.js). A test box
// (testBox) shows that binding in the acceptance checks.
//
// The facade (WorldRoads.js) calls attach / update / reset from the engine
// seams. Nothing here may throw into the engine: a failure turns the layer
// off and is reported by state().
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.



const SC_CHUNK_NODES = 8;
// Nodes kept behind / built ahead of the car. 36 nodes is about 360 m: the
// kerb is continuous 300 m ahead. The range spans at most 7 chunks.
const SC_BEHIND = 10;
const SC_AHEAD = 36;
// Seconds between streaming passes, and chunks built per pass (a chunk is
// about a millisecond).
const SC_PERIOD = 0.1;
const SC_BUILDS_PER_PASS = 2;
const SC_BOX_COLOUR = Object.freeze([0.8, 0.8, 0.8]);

function scFinite(v) {
  return typeof v === 'number' && isFinite(v);
}

class WorldScenery {
  /**
   * opts.kitAt(k): the kit (kits.js, compared with ===) of the segment that
   * starts at node k, or null for none.
   */
  constructor(opts) {
    this.kitAt = opts && typeof opts.kitAt === 'function' ? opts.kitAt : () => null;
    this.h = null;
    this.three = null;
    this.root = null;
    this.material = null;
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
    if (this.timer < SC_PERIOD) return;
    this.timer = 0;
    try {
      this._stream();
    } catch (e) {
      this._fail(e);
    }
  }

  /** The engine is regenerating the road: every chunk is stale. */
  reset() {
    this.stats.resets += 1;
    this._clearChunks();
    this.clearTestBox();
    this.range = null;
    this.h = null;
  }

  /** Show or hide the layer (not stored). Hidden chunks are disposed. */
  setEnabled(on) {
    this.on = on !== false;
    if (this.root) this.root.visible = this.on;
    if (!this.on) this._clearChunks();
    else this.timer = SC_PERIOD;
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

  _stream() {
    const road = this.h.roadState;
    const car = road && road.vehicleNode;
    const k = road && road.vehicleIndex;
    if (!car || !Number.isInteger(k)) return;
    if (!this.root || !this.root.parent) this._ensureRoot();
    const c0 = Math.max(0, Math.floor((k - SC_BEHIND) / SC_CHUNK_NODES));
    const c1 = Math.floor((k + SC_AHEAD) / SC_CHUNK_NODES);
    this.range = [c0, c1];
    for (const [c, rec] of this.chunks) {
      if (c < c0 || c > c1) this._dropChunk(c, rec);
    }
    // Nodes of the range by index, walked from the car.
    const first = c0 * SC_CHUNK_NODES;
    const last = (c1 + 1) * SC_CHUNK_NODES;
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
    const kc = k / SC_CHUNK_NODES;
    order.sort((a, b) => Math.abs(a + 0.5 - kc) - Math.abs(b + 0.5 - kc));
    for (const c of order) {
      if (builds >= SC_BUILDS_PER_PASS) break;
      const end = (c + 1) * SC_CHUNK_NODES;
      // The closing sample of a chunk (ps[0] / ns[0] of node `end`, and the
      // last normal of node end - 1) is final once node `end` is discretised.
      if (end > ready) continue;
      const start = Math.max(c * SC_CHUNK_NODES, head);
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
   * first node, each node's width and kit. A lane change that restamps widths
   * ahead rebuilds the chunks it touches. null while a node of the chunk is
   * missing.
   */
  _signature(c, start, nodes) {
    const prevKit = this.kitAt(start - 1);
    let sig = start + '|' + (prevKit ? prevKit.name : '-') + '|';
    for (let j = start; j <= (c + 1) * SC_CHUNK_NODES; j++) {
      const kit = this.kitAt(j);
      const n = nodes.get(j);
      if (!n || !scFinite(n.w)) return null;
      sig += n.w + ':' + (kit ? kit.name : '-') + '|';
    }
    return sig;
  }

  /** Frames for buildKerbArrays: every sample of nodes start .. end of chunk c, plus the closing one. */
  _frames(c, start, nodes) {
    const frames = [];
    const j0 = start;
    const j1 = (c + 1) * SC_CHUNK_NODES;
    for (let j = j0; j < j1; j++) {
      const n = nodes.get(j);
      const next = nodes.get(j + 1);
      if (!n || !next || !Array.isArray(n.ps) || !Array.isArray(n.ns) || n.ps.length < 2 || n.ns.length < n.ps.length) return null;
      const kit = this.kitAt(j);
      const ex = next.p.x - n.p.x;
      const ez = next.p.z - n.p.z;
      const len2 = ex * ex + ez * ez;
      for (let s = 0; s < n.ps.length; s++) {
        const p = n.ps[s];
        const q = n.ns[s];
        if (!p || !q || !scFinite(p.x) || !scFinite(p.y) || !scFinite(p.z) || !scFinite(q.x) || !scFinite(q.z)) return null;
        // Width where the engine's projection (ii) puts this sample: along the
        // chord from node j to node j + 1.
        let t = len2 > 0 ? ((p.x - n.p.x) * ex + (p.z - n.p.z) * ez) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: n.w + t * (next.w - n.w), kit: kit });
      }
    }
    const end = nodes.get(j1);
    const p = end && end.ps && end.ps[0];
    const q = end && end.ns && end.ns[0];
    if (!p || !q || !scFinite(p.y) || !scFinite(q.x)) return null;
    frames.push({ x: p.x, y: p.y, z: p.z, nx: q.x, nz: q.z, w: end.w, kit: this.kitAt(j1) });
    return frames;
  }

  _buildChunk(c, start, nodes, sig) {
    const old = this.chunks.get(c);
    const frames = this._frames(c, start, nodes);
    if (!frames) return;
    const j0 = start;
    const j1 = (c + 1) * SC_CHUNK_NODES;
    const ox = Math.round(frames[0].x);
    const oz = Math.round(frames[0].z);
    const arrays = buildKerbArrays(frames, {
      originX: ox,
      originZ: oz,
      // Sealed where the kit changes, and at the start of the road.
      capStart: j0 > c * SC_CHUNK_NODES || this.kitAt(j0 - 1) !== this.kitAt(j0),
      capEnd: this.kitAt(j1) !== this.kitAt(j1 - 1),
    });
    if (old) this._dropChunk(c, old, true);
    const rec = { c: c, start: j0, sig: sig, mesh: null, geometry: null, triangles: arrays.triangles, vertices: arrays.positions.length / 3, runs: arrays.runs.map((r) => ({ kit: r.kit.name, from: j0 + r.s / 10, to: j0 + r.e / 10 })) };
    if (arrays.triangles > 0) {
      const T = this.three.classes;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(arrays.positions), 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(arrays.normals), 3));
      g.setAttribute('color', new T.BufferAttribute(new Float32Array(arrays.colours), 3));
      g.setIndex(arrays.indices);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, this.material);
      mesh.name = 'world-scenery-' + c;
      // Strip layout ({ run, side, face, base, count }, kits.js) for checks.
      mesh.userData.strips = arrays.strips;
      mesh.position.set(ox, 0, oz);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      rec.mesh = mesh;
      rec.geometry = g;
    }
    this.chunks.set(c, rec);
    this.stats.builds += 1;
  }

  _dropChunk(c, rec, replacing) {
    if (rec.mesh && rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    if (rec.geometry) {
      try {
        rec.geometry.dispose();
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
    for (const rec of this.chunks.values()) {
      triangles += rec.triangles;
      vertices += rec.vertices;
      if (rec.mesh) meshes += 1;
      for (const r of rec.runs) kits[r.kit] = (kits[r.kit] || 0) + 1;
    }
    const scene = this.root ? scSceneOf(this.root) : null;
    return {
      active: true,
      enabled: this.on,
      attached: !!this.h,
      failed: this.failed,
      three: this.three ? Object.assign({}, this.three.sources) : null,
      chunkNodes: SC_CHUNK_NODES,
      range: this.range ? { from: this.range[0] * SC_CHUNK_NODES, to: (this.range[1] + 1) * SC_CHUNK_NODES } : null,
      chunks: this.chunks.size,
      meshes: meshes + (this.box ? 1 : 0),
      triangles: triangles,
      vertices: vertices,
      kits: kits,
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
   * vertices, mesh }], mesh being the name of the chunk's mesh in the scene
   * (null for a chunk with no kerb).
   */
  _debugChunks() {
    return Array.from(this.chunks.values())
      .sort((a, b) => a.c - b.c)
      .map((r) => ({ c: r.c, nodes: [r.c * SC_CHUNK_NODES, (r.c + 1) * SC_CHUNK_NODES], runs: r.runs.slice(), triangles: r.triangles, vertices: r.vertices, mesh: r.mesh ? r.mesh.name : null }));
  }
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
 * A test world's steers come from its table. A synthetic world (highway)
 * has no table: when the engine starts a road it names its seed
 * (_engineBegin), and the steers come from a generator laid out from that
 * seed (packages/world-plan/src/synth/, corridor/steer.js), endlessly.
 *
 * The world is read once per page load. `set()` stores the intent for the next
 * load and `apply()` reloads, the same model as `LaneRoads` and the seed.
 *
 * API:
 *   WorldRoads.get()              -> stored world config (applies on next load)
 *   WorldRoads.set(specOrConfig)  -> { ok, value } | { ok: false, code, message }
 *   WorldRoads.reset()            -> back to the rural road (next load)
 *   WorldRoads.apply()            -> reload so the stored world takes effect
 *   WorldRoads.check(specOrConfig)-> validate without storing: { ok, value,
 *                                    spec, id, suffix, lanes, deco } or the
 *                                    error set() would return
 *   WorldRoads.subscribe(fn)      -> fn(cfg) when the stored world changes
 *   WorldRoads.list()             -> { kinds, terrains, decoProfiles, maps, tests }
 *   WorldRoads.active()           -> the world this page runs (always an object;
 *                                    guided: false and terrain: null for rural;
 *                                    lanes: true when it stamps its own lanes;
 *                                    deco: true when it decorates its roadside)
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
 *   WorldRoads.live()             -> { attached, vehicleIndex, routeEndNode,
 *                                      routeEnded, steerErrors, clearCells }
 *   WorldRoads.error()            -> why ?world= was rejected, or null
 *   WorldRoads.progressSuffix(c?) -> saved-progress key suffix of the stored
 *                                    world (or of config c)
 *   WorldRoads.on(type, fn)       -> 'attach' | 'routeEnd' | 'reset' |
 *                                    'steerError' (first one per load); returns
 *                                    an unsubscribe function
 *   WorldRoads.scenery            -> the scenery layer (WP8: kerbs and
 *                                    sidewalks of kerbed zones, streamed along
 *                                    the road): state(), enabled(on?),
 *                                    testBox({ ahead, side, size, offset }),
 *                                    clearTestBox()
 *
 * Query parameters (persisted like ?seed=):
 *   ?world=rural | test:<name> | test:seg:<count>x<steer>,... | map:<id>@<ver>
 *   ?map=<id>@<ver>               short for ?world=map:<id>@<ver>
 *   &worldPose=x,z,heading        pose of node 0, test worlds only
 * A later set() / reset() removes them from the address bar, so the reload
 * that applies the new world is not overridden by the old URL.
 *
 * In a page with a document, a "world" section in the settings sidebar
 * (WorldPanel) shows the active world and stores another one.
 *
 * Engine contract (underscore members, read by patched engine code; see
 * scripts/build-main.js):
 *   _on()             boolean, constant for the page
 *   _steer(k)         pure function of k (the loader fast-forwards and may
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
 *   _apron(k)         metres beyond the engine's verge where the terrain is
 *                     held at road level at node k (the pavement of its kit
 *                     plus a margin), 0 where the engine's verge stays
 *   _terrain()        fresh { heightmap, roadWidth, smoothWindow } replacing
 *                     the topography's, or null to keep it (Hills scene only)
 *   _suffix()         saved-progress suffix of the active world
 *   _engineBegin({ seed })  the engine starts a road from this seed (each
 *                     load and live regeneration, before the first _steer);
 *                     a synthetic world lays its road out from it
 *   _engineAttach(h)  { roadState, ego, sceneConfig, THREE, world } once the
 *                     car is placed (THREE: the engine's three.js module,
 *                     world: its world manager, whose container the scenery
 *                     hangs from)
 *   _engineUpdate(dt) every frame while attached
 *   _engineReset()    the engine is regenerating the road
 *   _engineSteerError(k, detail)  a steer was unusable; the engine went straight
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

/** Steer source of a synthetic world for a seed (packages/world-plan/src/synth/build.js, inlined). */
function buildSynth(generator, seed, source) {
  const profile = createCurvatureProfile(highwayFeatureSource(createSynthRng(seed, HIGHWAY_STREAM)));
  return { kind: generator.kind, version: generator.version, seed: seed, source: source, profile: profile, corridor: createSteerCorridor(profile) };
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
  if (world.guided && world.generator) {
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

const worldStore = new WorldStore();
const worldBoot = bootWorld(worldStore);
const worldActive = worldBoot.world;

// Nodes of the active steer table, or null (rural, or an endless synthetic world).
const worldTableNodes = worldActive.guided && worldActive.table ? worldActive.table.length : null;

// Steer source of a synthetic world: built for the seed the engine names when
// it starts a road (_engineBegin), or for the seed read at load until then.
const worldBootSeed = readEngineSeed();
let worldSynth = null;

function synthActive() {
  if (!worldActive.generator) return null;
  if (!worldSynth) worldSynth = buildSynth(worldActive.generator, worldBootSeed || 'highway', worldBootSeed ? 'storage' : 'default');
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
    rules: JSON.parse(JSON.stringify(HIGHWAY_RULES)),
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
};
let worldHandles = null;

// Cells where trees and field walls are cleared (seam S5). Filled from the
// live road as nodes are created, pruned behind the car. Its content is a
// pure function of the world's geometry, so an engine reset that rebuilds
// the same road needs no clear.
const worldClear = createClearRaster();
// Cells last cleared by a node this far behind the car are dropped.
const CLEAR_KEEP_BEHIND = 300;
let worldClearPrunedAt = -Infinity;

const worldListeners = { attach: new Set(), routeEnd: new Set(), reset: new Set(), steerError: new Set() };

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
    lanes: !!world.lanes,
    deco: !!world.deco,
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
    nodes: worldTableNodes,
    pose0: worldActive.pose0 ? Object.assign({}, worldActive.pose0) : null,
    suffix: worldActive.suffix,
    terrain: worldActive.terrain,
    lanes: !!worldActive.lanes,
    deco: !!worldActive.deco,
  };
}

function activeTerrain() {
  return worldActive.guided && worldActive.terrain ? terrainProfile(worldActive.terrain) : null;
}

function steerOf(k) {
  if (!worldActive.guided || !(k >= 0)) return 0;
  if (worldActive.generator) return synthActive().corridor.steerAt(k);
  return k < worldActive.table.length ? worldActive.table[k] : 0;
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

/** Metres of extra flat ground beyond the engine's verge at node k (seam S5 apron). */
function apronOf(k) {
  const kit = kitOf(k);
  return kit ? kit.apron : 0;
}

// Scenery layer (WP8): kerbs and sidewalks along the road of a world with a
// decoration table. Built only when one of its zones has a kerbed kit.
function worldHasKerbs() {
  if (!worldActive.guided || !worldActive.deco) return false;
  return worldActive.deco.some((s) => {
    const kit = kitForProfile(s[1]);
    return !!(kit && kit.kerb);
  });
}
const worldScenery = worldHasKerbs() ? new WorldScenery({ kitAt: kitOf }) : null;

function sceneryState() {
  if (worldScenery) return worldScenery.state();
  return { active: false, reason: worldActive.guided ? 'no_kerbed_zone' : 'rural' };
}

function sceneryRefusal() {
  return { ok: false, code: 'no_scenery', message: worldActive.guided ? 'this world has no kerbed zone, so no scenery layer' : 'the rural road has no scenery layer' };
}

const worldSceneryApi = {
  /** Streaming state, kits in range, environment the material answers to. */
  state: () => sceneryState(),
  /** Show (default) or hide the layer for this page; returns whether it is shown. */
  enabled(on) {
    if (!worldScenery) return false;
    return on === undefined ? worldScenery.on : worldScenery.setEnabled(on);
  },
  /** Grey box on the road ahead, in the scenery material (acceptance checks). */
  testBox: (opts) => (worldScenery ? worldScenery.testBox(opts) : sceneryRefusal()),
  clearTestBox: () => (worldScenery ? worldScenery.clearTestBox() : false),
  _debugChunks: () => (worldScenery ? worldScenery._debugChunks() : []),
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
    if (input === undefined) return !!resolveWorld(worldStore.get()).lanes;
    const res = normaliseWorld(input);
    return res.ok ? !!resolveWorld(res.value).lanes : false;
  },
  deco: () => (worldActive.guided && worldActive.deco ? worldActive.deco.map((s) => [s[0], s[1]]) : null),
  decoAt: (k) => copyDeco(decoOf(k)),
  clearAt: (x, z) => worldClear.clearedAt(x, z),
  live() {
    const out = Object.assign({}, worldLive);
    out.firstSteerError = worldLive.firstSteerError ? Object.assign({}, worldLive.firstSteerError) : null;
    out.clearCells = worldClear.size();
    return out;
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
  _steer: (k) => steerOf(k),
  _pose0: () => (worldActive.pose0 ? Object.assign({}, worldActive.pose0) : null),
  _lanes: () => !!(worldActive.guided && worldActive.lanes),
  _stamp: (k) => stampOf(k),
  _deco: () => !!(worldActive.guided && worldActive.deco),
  _decoAt: (k) => engineDecoOf(k),
  _decoNode(node) {
    if (!node) return null;
    rasterSegment(node);
    return engineDecoOf(node.i);
  },
  _clearAt: (x, z) => worldClear.clearedAt(x, z),
  _apron: (k) => apronOf(k),
  _terrain: () => activeTerrain(),
  _suffix:() => worldActive.suffix,
  _engineBegin(info) {
    // The engine starts a road from this seed (every load and every live
    // regeneration). A synthetic world lays its road out from it.
    if (!worldActive.generator || !info || info.seed == null) return;
    const seed = String(info.seed);
    if (worldSynth && worldSynth.seed === seed) {
      worldSynth.source = 'engine';
      return;
    }
    worldSynth = buildSynth(worldActive.generator, seed, 'engine');
  },
  _engineAttach(handles) {
    worldHandles = handles || null;
    worldLive.attached = !!worldHandles;
    if (worldScenery) worldScenery.attach(worldHandles);
    emitWorld('attach', describeActive());
  },
  _engineUpdate(dt) {
    const road = worldHandles && worldHandles.roadState;
    if (!road) return;
    if (worldScenery) worldScenery.update(dt);
    const k = road.vehicleIndex;
    if (typeof k !== 'number' || !isFinite(k)) return;
    worldLive.vehicleIndex = k;
    if (k - worldClearPrunedAt >= 100) {
      worldClearPrunedAt = k;
      worldClear.prune(k - CLEAR_KEEP_BEHIND);
    }
    if (!worldLive.routeEnded && worldLive.routeEndNode !== null && k >= worldLive.routeEndNode) {
      worldLive.routeEnded = true;
      emitWorld('routeEnd', { world: worldActive.id, node: k, routeEndNode: worldLive.routeEndNode });
    }
  },
  _engineReset() {
    worldHandles = null;
    worldLive.attached = false;
    if (worldScenery) worldScenery.reset();
    worldLive.vehicleIndex = null;
    worldLive.routeEnded = false;
    emitWorld('reset', describeActive());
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
