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
  // Level ground (heightScale 0: every bump is 0 and the ground is
  // heightOffset) at the gentle profile's mean height, for a street wall
  // beside the road (the urban world's flat rung).
  flat: Object.freeze({
    label: 'Level ground, no water',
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

// ---------------------------------------------------------------------------
// Relief ladders (road complexity for guided worlds). The scene menu's "road
// complexity" row stores one of five topography names; a guided road cannot
// change its plan view with it (the generators and their golden hashes stay
// as they are), so the level only changes the hills. One ladder per kind keeps
// a fixed layer set and draws its bumps in the same order for a seed, so a
// seed keeps the same hills at every level: only `heightScale` (and, where
// needed, `heightOffset`) changes, and grades scale with it.
//
// Rungs were set by scanning the engine's own heightmap class over 8 seeds
// and 17 km of corridors (test/world/terrain.test.js repeats a smaller scan):
// ground under and beside the road stays above 29 m, and the smoothed grade
// stays under the kind's ceiling. Measured steepest / typical (95th
// percentile) grade and the largest climb within 2 km, per rung:
//
//   highway   1.4/0.6/12   3.1/1.4/27   4.8/2.1/41   6.1/2.8/53   7.5/3.4/65   (% / % / m)
//   suburban  1.3/0.5/8    5.8/2.1/33   10.7/3.9/62  15.6/5.8/91  21.4/7.9/124
//   urban     flat         4.0/1.7/40   8.1/3.4/81   12.1/5.1/122 16.2/6.8/164
//
// Version 1 stopped at a third of this (urban 4.7 %, suburban 8.6 %, highway
// 5.6 % at their steepest), too little to see from the car; the rural road
// climbs 200 m with grades past 20 %. A motorway keeps to 8 % (a mountain
// motorway's grade): its climb is limited by that, not by the terrain.
// ---------------------------------------------------------------------------

/** Bumped when a rung changes (the road's height at a seed changes with it). */
const TERRAIN_LADDER_VERSION = 2;

/** The five stored topography names, gentlest first (engine `Sh`). */
const TERRAIN_LEVELS = Object.freeze(['straight', 'casual', 'easy', 'normal', 'hard']);

/** Level used when the stored topography is not one of TERRAIN_LEVELS. */
const TERRAIN_DEFAULT_LEVEL = 'normal';

/** Menu labels for the levels of a guided scene ("straight" does not straighten it). */
const TERRAIN_LEVEL_LABELS = Object.freeze(['FLAT', 'GENTLE', 'ROLLING', 'HILLY', 'STEEP']);

const ladder = (label, ceiling, base, rungs) =>
  Object.freeze({
    label: label,
    // Largest smoothed grade any rung may reach (rise / run).
    ceiling: ceiling,
    base: Object.freeze(Object.assign({ compound: false, squared: true }, base, { resolutions: Object.freeze(base.resolutions.slice()) })),
    // [heightScale, heightOffset] per level, in TERRAIN_LEVELS order, and
    // optionally the rung's own layers ({ resolutions, depthHeightFactor }).
    rungs: Object.freeze(rungs.map((r) => Object.freeze(r.length > 2 ? [r[0], r[1], Object.freeze(Object.assign({}, r[2], { resolutions: Object.freeze(r[2].resolutions.slice()) }))] : r.slice()))),
  });
const TERRAIN_LADDERS = Object.freeze({
  // Long waves (3 km, 1 km and 333 m cells): open crests and sags a motorway
  // can take at speed.
  highway: ladder('Motorway hills', 0.08, { resolutions: [1, 3, 9], depthHeightFactor: 0.8 }, [
    [10, 85],
    [22, 85],
    [34, 85],
    [44, 90],
    [54, 95],
  ]),
  // The gentle profile's layers (its height is `casual`), up to a hill
  // village's lanes.
  suburban: ladder('Village hills', 0.23, { resolutions: [2, 6], depthHeightFactor: 0.5 }, [
    [8, 50],
    [35, 50],
    [65, 67],
    [95, 84],
    [130, 103],
  ]),
  // Broad slopes (3 km and 750 m cells) under the blocks; `straight` is the
  // level ground urban worlds had before.
  urban: ladder('Town on slopes', 0.18, { resolutions: [1, 4], depthHeightFactor: 0.7 }, [
    [0, 50],
    [35, 58],
    [70, 86],
    [105, 114],
    [140, 142],
  ]),
});

/**
 * The native hills as a ladder (plan section D, T2): a journey's rural legs
 * stand on the Hills scene's own topographies (engine Ms.topography), each
 * with its own layers, on the smoothing window every journey uses. Not a
 * relief ladder of a guided kind: the engine's generator finds its own way
 * through it, so it has water and steep ground, and its ceiling is nominal.
 * terrainRung('rural', level) gives its rungs.
 */
const TERRAIN_NATIVE_LADDER = ladder('Native hills', 0.25, { resolutions: [3, 12, 24], depthHeightFactor: 1 }, [
  [190, 80, { resolutions: [3, 7], depthHeightFactor: 0.6 }],
  [160, 110, { resolutions: [5], depthHeightFactor: 0.9 }],
  [180, 110, { resolutions: [3, 12], depthHeightFactor: 0.9 }],
  [160, 95, { resolutions: [3, 12, 24], depthHeightFactor: 1 }],
  [165, 120, { resolutions: [3, 12, 24, 36], depthHeightFactor: 0.98 }],
]);

/** Index of `level` in TERRAIN_LEVELS, or that of the default level. */
function terrainLevelIndex(level) {
  const i = TERRAIN_LEVELS.indexOf(level);
  return i >= 0 ? i : TERRAIN_LEVELS.indexOf(TERRAIN_DEFAULT_LEVEL);
}

/**
 * A fresh, mutable terrain profile (terrainProfile's shape) for ladder `name`
 * (a kind's ladder, or 'rural': TERRAIN_NATIVE_LADDER) at topography
 * `level`, or null if the ladder is unknown. An unknown level takes the
 * default level.
 */
function terrainRung(name, level) {
  const native = name === 'rural';
  if (!native && (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(TERRAIN_LADDERS, name))) return null;
  const l = native ? TERRAIN_NATIVE_LADDER : TERRAIN_LADDERS[name];
  const i = terrainLevelIndex(level);
  const own = l.rungs[i][2] || null;
  const heightmap = Object.assign({}, l.base, own || {}, { resolutions: (own ? own.resolutions : l.base.resolutions).slice(), heightScale: l.rungs[i][0], heightOffset: l.rungs[i][1] });
  return {
    name: name + ':' + TERRAIN_LEVELS[i],
    label: l.label + ' (' + TERRAIN_LEVEL_LABELS[i].toLowerCase() + ')',
    ladder: name,
    level: TERRAIN_LEVELS[i],
    ceiling: l.ceiling,
    heightmap: heightmap,
    roadWidth: 3,
    smoothWindow: 7,
  };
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
   * a diagonal plus `pad` of its edge. A suburban or urban world's building footprints
   * keep trees and field walls out this way. `node` as for add.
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
    /**
     * Forget cells last cleared by a node after `maxNode` (a live journey
     * edit took the road back there). A cell cleared by an earlier node too
     * goes with them: clear those nodes again.
     */
    truncate(maxNode) {
      let removed = 0;
      for (const [key, node] of cells) {
        if (node > maxNode) {
          cells.delete(key);
          removed++;
        }
      }
      return removed;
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


/* --- plan.js --- */
// Scenery plan (worlds-plan.md §4.8): what stands beside a guided world's
// road (the suburban and urban plans build on it), decided offline-exact
// from the corridor.
//
// The engine road of a guided world is its steer table run through the
// recurrence from its start pose (matched live nodes exactly), so the plan
// replays it here instead of waiting for live nodes:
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
// Side streets are scenery: every street the road does not follow is
// drawn as a ribbon along its own geometry, cut where it meets the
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
// Frame: the world's (x east, z south, metres); a node normal is the driver's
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

// Height classes of building kinds (OpenStreetMap's names): storeys when untagged.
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
  let roofFlat = pick(MK_ROOFS_FLAT, 13);
  let roofTile = pick(MK_ROOFS_TILE, 17);
  // A building's optional dressing (b.dress): its colours, its band and
  // whether its ground floor is a shopfront override the picks. Without one
  // nothing changes.
  const d = b.dress;
  if (d) {
    if (d.band && Object.prototype.hasOwnProperty.call(B, d.band)) {
      upper = B[d.band];
      ground = d.band === 'house' || d.band === 'garage' || d.band === 'church' || d.band === 'industrial' ? upper : ground === B.shop ? B.shop : B.door;
    }
    if (d.shopfront === true) ground = B.shop;
    else if (d.shopfront === false && ground === B.shop) ground = upper === B.house ? B.house : B.door;
    if (d.facade) colour = d.facade;
    if (d.roof) {
      roofFlat = d.roof;
      roofTile = d.roof;
    }
  }
  return { upper, ground, colour, roofFlat, roofTile, u0: ((h >>> 5) % 97) / 97 };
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
  // An optional passage (b.passage, m): the building starts that
  // high over its ground, with a ceiling under it and no plinth.
  const lift = b.passage > 0 ? b.passage : 0;
  const base = ground.base + lift;
  const low = lift > 0 ? base : Math.min(ground.low, base);
  const top = ground.base + b.form.height;
  const plinthTop = lift > 0 ? base : base + 0.3;
  const storeys = Math.max(1, b.form.storeys);
  const fh = (top - plinthTop) / storeys;
  const bands = lift > 0 ? [] : [{ band: MK_ATLAS.bands.plain, y0: low - 0.6, y1: plinthTop, colour: MK_COLOURS.plinth }];
  for (let s = 0; s < storeys; s++) {
    const band = s === 0 ? style.ground : style.upper;
    const w = MK_WINDOWS[band];
    // Whole bays, so windows stay one above another (MK_WINDOWS).
    const shift = w ? mkStoreyShift(b.form.hash >>> 0, s, w.step) / MK_ATLAS.bays : 0;
    bands.push({ band, y0: plinthTop + s * fh, y1: plinthTop + (s + 1) * fh, shift });
  }
  mkWalls(out, b.outer, 1, bands, ox, oz, style.u0, style.colour, windows);
  for (const h of b.holes || []) mkWalls(out, h, -1, bands, ox, oz, style.u0, style.colour, windows);
  if (lift > 0) {
    // The passage's ceiling: the footprint facing down.
    const wv = mkBandV(MK_ATLAS.bands.plain);
    const dn = [0, -1, 0];
    const t = b.tris;
    for (let i = 0; i + 5 < t.length; i += 6) {
      const a = mkVert(out, t[i] - ox, base, t[i + 1] - oz, dn, MK_COLOURS.plinth, 0.5, (wv[0] + wv[1]) / 2);
      const c = mkVert(out, t[i + 2] - ox, base, t[i + 3] - oz, dn, MK_COLOURS.plinth, 0.5, (wv[0] + wv[1]) / 2);
      const d = mkVert(out, t[i + 4] - ox, base, t[i + 5] - oz, dn, MK_COLOURS.plinth, 0.5, (wv[0] + wv[1]) / 2);
      mkTri(out, a, c, d, dn);
    }
  }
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
    // A street may set its own divider ratio (st.dratio).
    lp = [st.hw, total, typeof st.dratio === 'number' ? st.dratio : st.oneway ? -1 : 0];
  }
  for (const p of st.pieces) {
    const marked = st.marked && !p.corner;
    const lq = marked ? lp : MK_PLAIN;
    const pairs = mkPairs(p.left, p.right);
    const base = road.positions.length / 3;
    // A piece may set its lane parameters by station (p.lp: a taper, lines
    // blended at a joint): [t, hw, lanes, dratio, ...].
    const lpk = marked && Array.isArray(p.lp) && p.lp.length >= 4 ? p.lp : null;
    let kn = 0;
    for (let i = 0; i < pairs.length; i++) {
      const q = pairs[i];
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      road.positions.push(q[0] - ox, yl, q[1] - oz, q[3] - ox, yr, q[4] - oz);
      road.normals.push(0, 1, 0, 0, 1, 0);
      // 16 v per 100 m, as the engine's ribbon (its dashes repeat every 2 v).
      const vl = q[2] * 0.16;
      const vr = q[5] * 0.16;
      if (marked) road.uvs.push(0, vl, 1, vr);
      else road.uvs.push(0.3, vl, 0.4, vr);
      if (lpk) {
        const v = mkLaneAt(lpk, (q[2] + q[5]) / 2, kn);
        kn = v[3];
        road.lanes.push(v[0], v[1], v[2], v[0], v[1], v[2]);
      } else road.lanes.push(lq[0], lq[1], lq[2], lq[0], lq[1], lq[2]);
    }
    for (let i = 0; i + 1 < pairs.length; i++) {
      const a = base + 2 * i;
      mkRoadQuad(road, a, a + 1, a + 3, a + 2);
    }
  }
  return (road.indices.length - tri0) / 3;
}

/**
 * Lane parameters at station t from knots [t, hw, lanes, dratio, ...]
 * (sorted by t), straight between knots, the end ones beyond:
 * [hw, lanes, dratio, k] with k the knot to start the next search from.
 */
function mkLaneAt(knots, t, from) {
  const n = knots.length >> 2;
  let k = Math.max(0, Math.min(n - 1, from || 0));
  while (k > 0 && knots[4 * k] > t) k--;
  while (k + 1 < n && knots[4 * (k + 1)] <= t) k++;
  const a = 4 * k;
  if (k + 1 >= n || t <= knots[a]) return [knots[a + 1], knots[a + 2], knots[a + 3], k];
  const b = a + 4;
  const u = (t - knots[a]) / (knots[b] - knots[a] || 1);
  return [knots[a + 1] + (knots[b + 1] - knots[a + 1]) * u, knots[a + 2] + (knots[b + 2] - knots[a + 2]) * u, knots[a + 3] + (knots[b + 3] - knots[a + 3]) * u, k];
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
 * A walk may say more: colour (its top's,
 * linear rgb), flat (a top only: paint on the paving), kerb (its own
 * height) and hv ([[v, h], ...]: its height by its points' v, eased from
 * node to node).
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
    const top = Array.isArray(w.colour) ? w.colour : MK_COLOURS.paving;
    const own = typeof w.kerb === 'number' ? w.kerb : h;
    const hv = Array.isArray(w.hv) && w.hv.length ? w.hv : null;
    const hAt = (v) => {
      if (!hv) return own;
      if (v <= hv[0][0]) return hv[0][1];
      for (let i = 0; i + 1 < hv.length; i++) {
        if (v > hv[i + 1][0]) continue;
        const d = hv[i + 1][0] - hv[i][0];
        const t = d > 1e-9 ? (v - hv[i][0]) / d : 1;
        return hv[i][1] + (hv[i + 1][1] - hv[i][1]) * t * t * (3 - 2 * t);
      }
      return hv[hv.length - 1][1];
    };
    // The street lies on the walk's right when it is on the street's left.
    const innerIsRight = w.side < 0;
    const P = pairs.map((q) => {
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      return { lx: q[0] - ox, lz: q[1] - oz, ly: yl, rx: q[3] - ox, rz: q[4] - oz, ry: yr, h: hAt(q[2]) };
    });
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i];
      const b = P[i + 1];
      // Top.
      const up = [0, 1, 0];
      const t0 = mkVert(out, a.lx, a.ly + a.h, a.lz, up, top, 0.5, vm);
      const t1 = mkVert(out, a.rx, a.ry + a.h, a.rz, up, top, 0.5, vm);
      const t2 = mkVert(out, b.rx, b.ry + b.h, b.rz, up, top, 0.5, vm);
      const t3 = mkVert(out, b.lx, b.ly + b.h, b.lz, up, top, 0.5, vm);
      mkWalkQuad(out, t0, t1, t2, t3, up);
      if (w.flat) continue;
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
        const s2 = mkVert(out, bx, by + b.h, bz, n, colour, 0.5, vm);
        const s3 = mkVert(out, ax, ay + a.h, az, n, colour, 0.5, vm);
        mkWalkQuad(out, s0, s1, s2, s3, n);
      }
    }
    if (w.flat) continue;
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
      const s2 = mkVert(out, a.rx, a.ry + a.h, a.rz, n, colour, 0.5, vm);
      const s3 = mkVert(out, a.lx, a.ly + a.h, a.lz, n, colour, 0.5, vm);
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


/* --- plan.js --- */
// Suburb plan (worlds-plan.md §4.10, WP18): the detached houses and the
// cul-de-sacs beside a suburban world's collector, chunk by chunk, as a pure
// function of the seed.
//
// The collector (synth/suburban.js) is endless, so its scenery cannot be
// planned once. It is planned in chunks of SUBURB_CHUNK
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
// side street's junction (gapAt), with kerb returns of 6 m radius at its two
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
//                 into the kit's kerb (gapAt) like any side street.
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


/* --- recurrence.js --- */
// The engine's midline recurrence, replicated operation for operation.
//
// The tail of `extendMidline()` turns one steering scalar `bT` into a node:
//
//   bDir = wrap(tail.a - bT * RL)
//   c    = tail.p + LEG * dir(tail.a)       (control point, stored on the tail)
//   p    = c      + LEG * dir(bDir)
//
// with dir(a) = (cos a, sin a) in world (x, z). The centreline is therefore a
// uniform quadratic B-spline whose control points are STEP apart and whose
// nodes are the side midpoints. +normal = (-sin a, cos a) is the driver's
// right; bT > 0 turns left.
//
// Keep the arithmetic in exactly this order: the live engine and this module
// must agree to floating-point precision so corridors can be pinned offline.



/** The engine's single wrap of a heading into (-PI, PI]. */
function wrapAngle(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/**
 * Advance one node.
 * @param {{i:number,x:number,z:number,a:number}} tail
 * @param {number} bT steer that creates node tail.i + 1
 * @returns {{i:number,x:number,z:number,a:number,da:number,t:number,cx:number,cz:number}}
 *   the new node; (cx, cz) is the control point the engine stores on the tail.
 */
function stepNode(tail, bT) {
  const a = wrapAngle(tail.a - bT * RL);
  const cx = Math.cos(tail.a) * LEG + tail.x;
  const cz = Math.sin(tail.a) * LEG + tail.z;
  const x = Math.cos(a) * LEG + cx;
  const z = Math.sin(a) * LEG + cz;
  return { i: tail.i + 1, x, z, a, da: bT * RL, t: bT, cx, cz };
}

/**
 * Run the recurrence from a start pose.
 * @param {{x:number,z:number,a:number,i?:number}} origin pose of the first node
 * @param {(k:number)=>number} steerAt steer that creates node k + 1
 * @param {number} count number of nodes to create after the origin
 * @returns {Array<{i:number,x:number,z:number,a:number}>} origin plus `count` nodes
 */
function runCorridor(origin, steerAt, count) {
  let node = { i: origin.i || 0, x: origin.x, z: origin.z, a: origin.a };
  const out = [node];
  for (let n = 0; n < count; n++) {
    const bT = steerAt(node.i);
    node = stepNode(node, Number.isFinite(bT) ? bT : 0);
    out.push(node);
  }
  return out;
}

/** Steer that takes heading a0 to heading a1 in one node. */
function steerBetween(a0, a1) {
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return -d / RL;
}

/** Lateral normal at heading `a` (the driver's right). */
function normalAt(a) {
  return { x: -Math.sin(a), z: Math.cos(a) };
}

/**
 * Expand run-length steer segments [[count, bT], ...] into a flat table.
 * Beyond the table the steer is 0 (a straight run-out).
 */
function expandSegments(segments) {
  const table = [];
  for (const [count, bT] of segments) {
    for (let n = 0; n < count; n++) table.push(bT);
  }
  return table;
}


/* --- proximity.js --- */
// Self-proximity check of a corridor (worlds-plan.md §5, Appendix A, WP9).
//
// The engine builds terrain only in cells along its one road, and a cell
// keeps the node of the pass that built it. A road that comes back within
// `distance` of itself before `minNodes` nodes have passed meets cells still
// shaped for its first pass: the terrain covers the road (Appendix E.8). Two
// rules follow (SELF_PROXIMITY in constants.js): closer than 40 m needs 120
// nodes in between (hard), closer than 70 m needs 320 (cosmetic: distant
// terrain may pop over the road).
//
// Nodes up to `localNodes` apart along the road are the same pass, not a
// return: by default ceil(distance / STEP), the nodes a straight road needs
// to cover the distance. That suits gentle roads (highway). Corner-heavy
// roads (map routes, WP13) add the turn-aware rule `excursion`: a close pair
// is a return only when the road between them first went farther from the
// earlier node than the later node is, by more than excursionTol +
// excursionRel * distance, that is, when it went away and came back. A corner
// of up to 90 degrees moves steadily away from the nodes before it, and one of
// 105 degrees (THETA_MAX) comes back by at most 3.4 % of the distance, so its
// two legs are one pass; a hairpin, a loop or a block that the road goes
// round is a return.
//
// This file is free of imports and I/O.

/**
 * nodes: array of { x, z } (index = node index - first), rule: { distance,
 * minNodes, localNodes? }, opts: { first = 0, step = 10, report = 10,
 * excursion = false, excursionTol = 1, excursionRel = 0.1 }. Returns { ok, checked, violations,
 * worst: { i, j, d } | null, sample: [...], nearest: { i, j, d } | null }
 * where nearest is the closest pair that is not the same pass, at any
 * separation. With `excursion`, nearest only counts pairs below minNodes.
 */
function checkSelfProximity(nodes, rule, opts) {
  const o = opts || {};
  const first = o.first || 0;
  const step = o.step || 10;
  const report = o.report == null ? 10 : o.report;
  const excursion = !!o.excursion;
  const tol = o.excursionTol == null ? 1 : o.excursionTol;
  const rel = o.excursionRel == null ? 0.1 : o.excursionRel;
  const D = rule.distance;
  const D2 = D * D;
  const local = rule.localNodes != null ? rule.localNodes : Math.ceil(D / step);
  // Did the road between nodes n and m get farther from n than m is?
  const wentAway = (n, m, d) => {
    const p = nodes[n];
    const r = d + tol + rel * d;
    const lim = r * r;
    for (let k = n + 1; k < m; k++) {
      const ex = nodes[k].x - p.x;
      const ez = nodes[k].z - p.z;
      if (ex * ex + ez * ez > lim) return true;
    }
    return false;
  };
  const cell = D;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 + cz * 19349663;
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const k = key(Math.floor(p.x / cell), Math.floor(p.z / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(n);
  }
  let violations = 0;
  let checked = 0;
  let worst = null;
  let nearest = null;
  const sample = [];
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const cx = Math.floor(p.x / cell);
    const cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (let t = 0; t < list.length; t++) {
          const m = list[t];
          if (m - n <= local) continue;
          const q = nodes[m];
          const ex = q.x - p.x;
          const ez = q.z - p.z;
          const d2 = ex * ex + ez * ez;
          if (d2 >= D2) continue;
          const d = Math.sqrt(d2);
          if (excursion && (m - n >= rule.minNodes || !wentAway(n, m, d))) continue;
          checked += 1;
          if (!nearest || d < nearest.d) nearest = { i: first + n, j: first + m, d: d };
          if (m - n < rule.minNodes) {
            violations += 1;
            if (!worst || d < worst.d) worst = { i: first + n, j: first + m, d: d };
            if (sample.length < report) sample.push({ i: first + n, j: first + m, d: d });
          }
        }
      }
    }
  }
  return { ok: violations === 0, checked: checked, violations: violations, worst: worst, sample: sample, nearest: nearest };
}


/* --- plan.js --- */
// Journey compiler (plan section D, stage T0a): one continuous road that moves
// from scene to scene, compiled from a seed and a spec string such as
//
//   journey:rural@4km>suburban@3km>urban@2km>highway;hand:right
//
// A journey is an ordered list of legs { kind, length, level }. Every leg but
// the last has a length (`@4km`, `@800m`); the last leg is endless. A leg
// may name its road complexity (`urban:hard@1km`, one of TERRAIN_LEVELS):
// its relief rung, nothing else (the road in plan view is the same at every
// level); a leg without one takes the scene's. Kinds are
// rural (the engine's native generator) and the guided kinds highway,
// suburban, urban (synth/) and country (T1.5: a winding two-lane road drawn
// by the suburban generator with country rules, JOURNEY_COUNTRY_RULES). Options follow a `;`: `hand:left|right`.
//
// Geometry. The axis frame has `u` along the heading of node 0 and `v` to its
// left (the engine's positive steer turns left). Leg i ends at the boundary
// line u = U_i, a pure function of (seed, spec), so terrain can stay a pure
// function of (x, z) even next to a rural leg whose path only exists by
// running the engine. Every leg starts on the axis heading (node 0, the end
// of a guided leg, or a rural leg's entry arc, T2).
//
// A guided leg draws its generator's features from its own random stream
// (createSynthRng on `<generator stream>#journey/v1/leg<i>/draw<r>`, so a
// leg's road does not depend on the legs before it), cuts them at the first
// feature boundary past the requested road length where the curvature is
// zero, adds an exit arc back to the axis heading (highway R = 600 m,
// suburban 80 m; urban cuts only on a north leg and needs none) and a
// lead-out straight to U_i. The lead-out is at least JOURNEY_RULES.leadOut
// metres and carries U_i at least `clearance` metres past the farthest point
// of the leg (suburban can regress in u), and it ends on a whole node so the
// next leg starts on one. U_i is read off the engine's own nodes (the
// recurrence over the quantised steers the corridor serves).
//
// A rural leg is a placeholder here (T2 drives it): U_i = U_{i-1} + its
// length (axis distance), and in the journey profile it is a straight of that
// length rounded up to a whole node.
//
// Self-proximity is checked, never assumed: each guided leg is replayed
// together with the guided leg before it (if any) and checked with both
// SELF_PROXIMITY rules (turn-aware, `excursion`); the last leg over
// JOURNEY_RULES.horizon nodes. A failing leg is drawn again on the next
// stream, up to `redraws` times; if every draw fails the last one is used and
// counted (`forced`).
//
// All the legs make one curvature profile (thetaAt / kappaAt / features over
// the journey's arc length s; Θ restarts at exactly 0 at each leg) and one
// steer corridor over it. Each leg's local road is a rigid translation of the
// journey's, because legs start on whole nodes and on the axis heading.
//
// Top-level names other than the exports carry the JY_ / jy prefix.












/** Bump when the road a (seed, spec) produces changes. */
const JOURNEY_VERSION = 1;

/** Leg kinds, and which of them are guided (drawn by a synth generator). */
const JOURNEY_KINDS = Object.freeze(['rural', 'highway', 'suburban', 'urban', 'country']);
const JOURNEY_GUIDED = Object.freeze(['highway', 'suburban', 'urban', 'country']);

/**
 * Country legs (T1.5): the suburban generator with longer straights, wider
 * arcs and gentler turns (its self-avoidance unchanged).
 */
const JOURNEY_COUNTRY_STREAM = 'country/layout/v1';
const JOURNEY_COUNTRY_RULES = Object.freeze(Object.assign({}, SUBURBAN_RULES, {
  straight: Object.freeze({ min: 150, max: 500 }),
  radius: Object.freeze({ min: 120, max: 400 }),
  turn: Object.freeze({ min: (10 * Math.PI) / 180, max: (70 * Math.PI) / 180 }),
  drift: (80 * Math.PI) / 180,
}));
const JOURNEY_RULES = Object.freeze({
  // Shortest leg (m): road length for guided legs, axis distance for rural.
  minLength: Object.freeze({ highway: 2000, suburban: 1000, urban: 600, rural: 1500, country: 1500 }),
  // Longest leg (m).
  maxLength: 200000,
  maxLegs: 12,
  // Legs a journey may grow to by live edits (editJourney).
  maxLegsLive: 64,
  // Radius of the exit arc back to the axis heading (m); urban needs none.
  exitRadius: Object.freeze({ highway: 600, suburban: 80, country: 200 }),
  // Shortest lead-out straight after the exit (m).
  leadOut: Object.freeze({ highway: 200, suburban: 60, urban: 30, country: 80 }),
  // U_i lies at least this far past the farthest point of the leg (m).
  clearance: 70,
  // Draws of a guided leg after the first when the proximity check fails.
  redraws: 8,
  // Nodes of the endless last leg checked (a pair closer than a rule's
  // minNodes cannot straddle more than 320 nodes of it).
  horizon: 400,
  // Rules the legs are checked with (turn-aware).
  proximity: SELF_PROXIMITY,
});

const JY_SOURCES = {
  highway: { stream: HIGHWAY_STREAM, source: highwayFeatureSource },
  suburban: { stream: SUBURBAN_STREAM, source: suburbanFeatureSource },
  urban: { stream: URBAN_STREAM, source: urbanFeatureSource },
  country: { stream: JOURNEY_COUNTRY_STREAM, source: (rng) => suburbanFeatureSource(rng, JOURNEY_COUNTRY_RULES) },
};

const JY_HANDS = ['left', 'right'];
const JY_ORIGIN = Object.freeze({ x: 0, z: 0, a: NATIVE_HEADING0 });
// Heading offsets below this count as the axis heading (rad).
const JY_FLAT = 1e-9;

function jyIsGuided(kind) {
  return JOURNEY_GUIDED.indexOf(kind) >= 0;
}

function jyFormatLength(m) {
  return m % 1000 === 0 ? m / 1000 + 'km' : m + 'm';
}

function jyLegString(l) {
  return l.kind + (l.level ? ':' + l.level : '') + (l.length == null ? '' : '@' + jyFormatLength(l.length));
}

function jyParseLength(text, where) {
  const m = /^(\d+(?:\.\d+)?)(km|m)$/.exec(text);
  if (!m) throw new Error('journey: bad length "' + text + '" in ' + where + ' (use e.g. 4km or 800m)');
  const v = Number(m[1]) * (m[2] === 'km' ? 1000 : 1);
  return Math.round(v * 1000) / 1000;
}

/**
 * Parse and validate a journey spec. Returns { legs: [{ kind, length,
 * level }], hand } (length in metres, null on the last leg; level null when
 * the leg names none; hand null when not given). Throws an Error naming the
 * problem.
 */
function parseJourneySpec(text, opts) {
  if (typeof text !== 'string') throw new Error('journey: spec must be a string');
  const raw = text.trim();
  if (raw.slice(0, 8) !== 'journey:') throw new Error('journey: spec must start with "journey:"');
  const parts = raw.slice(8).split(';');
  const body = parts[0].trim();
  let hand = null;
  for (let i = 1; i < parts.length; i++) {
    const opt = parts[i].trim();
    if (!opt) continue;
    const kv = opt.split(':');
    if (kv.length !== 2) throw new Error('journey: bad option "' + opt + '"');
    const key = kv[0].trim();
    const val = kv[1].trim();
    if (key === 'hand') {
      if (JY_HANDS.indexOf(val) < 0) throw new Error('journey: hand must be left or right, not "' + val + '"');
      if (hand !== null) throw new Error('journey: hand given twice');
      hand = val;
    } else {
      throw new Error('journey: unknown option "' + key + '"');
    }
  }
  if (!body) throw new Error('journey: no legs');
  const tokens = body.split('>').map((t) => t.trim());
  const maxLegs = opts && opts.maxLegs > 0 ? opts.maxLegs : JOURNEY_RULES.maxLegs;
  if (tokens.length > maxLegs) throw new Error('journey: at most ' + maxLegs + ' legs, not ' + tokens.length);
  const legs = tokens.map((tok, i) => {
    const where = 'leg ' + (i + 1) + ' "' + tok + '"';
    const bits = tok.split('@');
    const head = bits[0].split(':');
    const kind = head[0].trim();
    if (JOURNEY_KINDS.indexOf(kind) < 0) throw new Error('journey: unknown kind in ' + where + ' (one of ' + JOURNEY_KINDS.join(', ') + ')');
    if (head.length > 2) throw new Error('journey: too many ":" in ' + where);
    let level = null;
    if (head.length === 2) {
      level = head[1].trim();
      if (TERRAIN_LEVELS.indexOf(level) < 0) throw new Error('journey: unknown road complexity in ' + where + ' (one of ' + TERRAIN_LEVELS.join(', ') + ')');
    }
    if (bits.length > 2) throw new Error('journey: too many "@" in ' + where);
    const last = i === tokens.length - 1;
    if (last) {
      if (bits.length > 1) throw new Error('journey: the last leg is endless and takes no length (' + where + ')');
      return { kind: kind, length: null, level: level };
    }
    if (bits.length < 2) throw new Error('journey: ' + where + ' needs a length (only the last leg is endless)');
    const length = jyParseLength(bits[1].trim(), where);
    const min = JOURNEY_RULES.minLength[kind];
    if (!(length >= min)) throw new Error('journey: ' + where + ' is shorter than the ' + kind + ' minimum of ' + jyFormatLength(min));
    if (length > JOURNEY_RULES.maxLength) throw new Error('journey: ' + where + ' is longer than ' + jyFormatLength(JOURNEY_RULES.maxLength));
    return { kind: kind, length: length, level: level };
  });
  return { legs: legs, hand: hand };
}

/** Canonical spec string of a parsed journey ({ legs, hand }). */
function journeySpecString(parsed) {
  return 'journey:' + parsed.legs.map(jyLegString).join('>') + (parsed.hand ? ';hand:' + parsed.hand : '');
}

function jyStream(kind, index, draw) {
  return JY_SOURCES[kind].stream + '#journey/v' + JOURNEY_VERSION + '/leg' + index + '/draw' + draw;
}

// Profile over a fixed list of features, then a straight for ever.
function jyListProfile(list) {
  let i = 0;
  return createCurvatureProfile(() => (i < list.length ? list[i++] : { len: 1e7, k0: 0, k1: 0, kind: 'straight' }));
}

// Exit features turning heading offset theta back to 0 (none for urban).
function jyExit(kind, theta, rules) {
  const turn = Math.abs(theta);
  if (kind === 'urban' || turn < JY_FLAT) return [];
  const sign = theta > 0 ? -1 : 1;
  const R = rules.exitRadius[kind];
  const lt = kind === 'highway' ? highwayTransition(R) : suburbanTransition(R, turn);
  const arc = turn * R - lt;
  if (arc > 0) {
    const k = sign / R;
    return [
      { len: lt, k0: 0, k1: k, kind: 'exit-transition' },
      { len: arc, k0: k, k1: k, kind: 'exit-arc' },
      { len: lt, k0: k, k1: 0, kind: 'exit-transition' },
    ];
  }
  // Too small a turn for an arc: two transitions, peak curvature below 1 / R.
  const k = (sign * turn) / lt;
  return [
    { len: lt, k0: 0, k1: k, kind: 'exit-transition' },
    { len: lt, k0: k, k1: 0, kind: 'exit-transition' },
  ];
}

// Draw a finite guided leg: generator features cut past `length`, the exit.
function jyDrawLeg(kind, source, length) {
  const feats = [];
  let s = 0;
  let theta = 0;
  let corner = 0;
  for (;;) {
    const f = source({ s: s, theta: theta, count: feats.length });
    if (!(f.len > 0)) continue;
    feats.push({ len: f.len, k0: f.k0, k1: f.k1, kind: f.kind });
    theta += (f.k0 + f.k1) * 0.5 * f.len;
    s += f.len;
    corner = f.kind === 'corner' ? corner + 1 : 0;
    if (s < length) continue;
    // A boundary with zero curvature (urban: a whole corner, heading north).
    if (kind === 'urban') {
      if (corner % 4 === 0 && Math.abs(theta) < JY_FLAT) break;
    } else if (f.k1 === 0) {
      break;
    }
  }
  return { feats: feats, cut: s, theta: theta };
}

// Replay the engine from the origin over `profile` for `count` nodes.
function jyReplay(profile, count) {
  const corridor = createSteerCorridor(profile);
  const nodes = runCorridor(JY_ORIGIN, corridor.steerAt, count);
  return { nodes: nodes, clamped: corridor.stats().clamped };
}

// u and v of a node (node 0 at the origin heading +z, left = +x).
const jyU = (p) => p.z - JY_ORIGIN.z;

/**
 * Journey profile over legs [{ s0, s1, profile | null }] (s1 = Infinity on
 * the last): thetaAt / kappaAt / features over journey arc length s. A leg
 * without a profile (rural placeholder) is straight.
 */
function jyComposite(segs) {
  function segAt(s) {
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    return segs[lo];
  }
  return {
    thetaAt(s) {
      if (!(s > 0)) return 0;
      const g = segAt(s);
      return g.profile ? g.profile.thetaAt(s - g.s0) : 0;
    },
    kappaAt(s) {
      if (!(s >= 0)) return 0;
      const g = segAt(s);
      return g.profile ? g.profile.kappaAt(s - g.s0) : 0;
    },
    /** Features overlapping [from, to), in journey s, each with its `leg`. */
    features(from, to) {
      const out = [];
      for (let i = 0; i < segs.length; i++) {
        const g = segs[i];
        const a = Math.max(from, g.s0);
        const b = Math.min(to, g.s1);
        if (!(b > a)) continue;
        if (!g.profile) {
          out.push({ s0: g.s0, len: g.s1 - g.s0, k0: 0, k1: 0, th0: 0, kind: 'placeholder', leg: i });
          continue;
        }
        for (const f of g.profile.features(a - g.s0, b - g.s0)) {
          const s0 = f.s0 + g.s0;
          const len = Math.min(f.len, g.s1 - s0);
          out.push({ s0: s0, len: len, k0: f.k0, k1: f.k1, th0: f.th0, kind: f.kind, leg: i });
        }
      }
      return out;
    },
  };
}

// Check the nodes of the previous guided leg (if any) followed by this one.
function jyCheck(prev, local, nodeCount, rules) {
  const segs = [];
  let s = 0;
  if (prev) {
    segs.push({ s0: 0, s1: prev.sLen, profile: prev.local });
    s = prev.sLen;
  }
  segs.push({ s0: s, s1: Infinity, profile: local });
  const count = s / STEP + nodeCount;
  const run = jyReplay(jyComposite(segs), count);
  const out = { ok: run.clamped === 0, clamped: run.clamped };
  for (const name of Object.keys(rules.proximity)) {
    const r = checkSelfProximity(run.nodes, rules.proximity[name], { excursion: true });
    out[name] = { ok: r.ok, violations: r.violations, worst: r.worst };
    if (!r.ok) out.ok = false;
  }
  return out;
}

// Build one guided leg on draw r: its local profile and finite geometry.
function jyBuildLeg(seed, index, kind, length, draw, rules) {
  const stream = jyStream(kind, index, draw);
  const source = JY_SOURCES[kind].source(createSynthRng(seed, stream));
  if (length == null) {
    // The endless last leg: the generator's own road.
    return { stream: stream, feature: source, local: createCurvatureProfile(source), sLen: Infinity, endless: true };
  }
  const R = rules;
  const d = jyDrawLeg(kind, source, length);
  const exit = jyExit(kind, d.theta, R);
  const list = d.feats.concat(exit);
  const local = jyListProfile(list);
  let exitEnd = d.cut;
  for (const f of exit) exitEnd += f.len;
  // Nodes up to the end of the exit: the farthest u, and u at the exit's end.
  const kExit = Math.ceil(exitEnd / STEP);
  const pre = jyReplay(local, kExit).nodes;
  let uMax = -Infinity;
  let uMin = Infinity;
  for (const p of pre) {
    const u = jyU(p);
    if (u > uMax) uMax = u;
    if (u < uMin) uMin = u;
  }
  const uExit = jyU(pre[kExit]) - (kExit * STEP - exitEnd);
  let lead = Math.max(R.leadOut[kind], uMax + R.clearance - uExit);
  // End on a whole node.
  const sLen = Math.ceil((exitEnd + lead) / STEP - 1e-9) * STEP;
  lead = sLen - exitEnd;
  const nodes = sLen / STEP;
  const run = jyReplay(local, nodes);
  const end = run.nodes[nodes];
  return {
    stream: stream,
    feature: source,
    local: local,
    sLen: sLen,
    nodes: nodes,
    endless: false,
    cut: d.cut,
    cutTheta: d.theta,
    exit: { turn: Math.abs(d.theta), length: exitEnd - d.cut, radius: exit.length ? R.exitRadius[kind] : null },
    leadOut: lead,
    features: list.length,
    progress: jyU(end),
    uMin: uMin,
    uMax: uMax,
    endHeading: end.a - JY_ORIGIN.a,
    endV: end.x - JY_ORIGIN.x,
  };
}

/**
 * Compile a journey for a seed. `spec` is a spec string or a parsed spec;
 * opts: { level } (stamped on every leg that names none, default null;
 * `draws`: per leg, the draw a guided leg keeps (an integer from 0), without
 * redraws, so a leg the engine has built keeps its road when the legs after
 * it change (editJourney); `rules` merges over JOURNEY_RULES, tests only).
 * Returns
 *
 *   { version, seed, spec, hand, legs, boundaries, profile, corridor, stats }
 *
 * legs[i]: { index, kind, guided, placeholder, endless, length, level, own
 * (the leg named its level), u0, u1, s0, s1, node0, node1, stream, draws
 * (how many were drawn; the road is draw draws - 1), forced, proximity } and, on a
 * finite guided leg, { cut, exit, leadOut, uMin, uMax, endHeading, endV }
 * (u in the axis frame relative to node 0; uMin / uMax over the leg before
 * its lead-out; endHeading and endV the heading offset (rad) and left offset
 * (m) of its last node from its first; s1, u1 and node1 null on the last leg;
 * the s positions of rural legs are placeholders). boundaries = [U_0, ...], one per leg but the last. profile
 * and corridor are the journey's curvature profile and steer corridor.
 * features[i] is leg i's feature source (null on a rural leg): an urban one
 * carries the lattice walk its building plan reuses.
 */
function compileJourney(seed, spec, opts) {
  const popts = opts && opts.maxLegs > 0 ? { maxLegs: opts.maxLegs } : null;
  const parsed = typeof spec === 'string' ? parseJourneySpec(spec, popts) : parseJourneySpec(journeySpecString(spec), popts);
  const level = opts && opts.level != null ? opts.level : null;
  const pinned = opts && Array.isArray(opts.draws) ? opts.draws : [];
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const legs = [];
  const segs = [];
  const boundaries = [];
  const features = [];
  const stats = { draws: 0, redraws: 0, forced: 0 };
  let u = 0;
  let s = 0;
  let prev = null;
  parsed.legs.forEach((l, i) => {
    const out = {
      index: i,
      kind: l.kind,
      guided: jyIsGuided(l.kind),
      placeholder: !jyIsGuided(l.kind),
      endless: l.length == null,
      length: l.length,
      level: l.level || level,
      own: !!l.level,
      u0: u,
      u1: null,
      s0: s,
      s1: null,
      node0: s / STEP,
      node1: null,
      stream: null,
      draws: 0,
      forced: false,
    };
    if (!out.guided) {
      // Rural placeholder: axis distance only; a straight in the profile.
      const sLen = out.endless ? Infinity : Math.ceil(l.length / STEP - 1e-9) * STEP;
      segs.push({ s0: s, s1: s + sLen, profile: null });
      if (!out.endless) {
        out.u1 = u + l.length;
        out.s1 = s + sLen;
        out.node1 = out.s1 / STEP;
        out.uMin = u;
        out.uMax = out.u1;
      }
      prev = null;
      features.push(null);
    } else {
      let leg = null;
      let check = null;
      const pin = pinned[i];
      const first = Number.isInteger(pin) && pin >= 0 ? pin : 0;
      const last = Number.isInteger(pin) && pin >= 0 ? pin : R.redraws;
      for (let r = first; r <= last; r++) {
        leg = jyBuildLeg(seed, i, l.kind, l.length, r, R);
        stats.draws += 1;
        out.draws = r + 1;
        check = jyCheck(prev, leg.local, leg.endless ? R.horizon : leg.nodes, R);
        if (check.ok) break;
      }
      stats.redraws += out.draws - 1 - first;
      if (!check.ok) {
        out.forced = true;
        stats.forced += 1;
      }
      out.stream = leg.stream;
      out.proximity = check;
      features.push(leg.feature);
      segs.push({ s0: s, s1: s + leg.sLen, profile: leg.local });
      if (!leg.endless) {
        out.u1 = u + leg.progress;
        out.s1 = s + leg.sLen;
        out.node1 = out.s1 / STEP;
        out.cut = leg.cut;
        out.exit = leg.exit;
        out.leadOut = leg.leadOut;
        out.uMin = u + leg.uMin;
        out.uMax = u + leg.uMax;
        out.endHeading = leg.endHeading;
        out.endV = leg.endV;
      }
      prev = leg.endless ? null : leg;
    }
    if (!out.endless) {
      boundaries.push(out.u1);
      u = out.u1;
      s = out.s1;
    }
    legs.push(Object.freeze(out));
  });
  const profile = jyComposite(segs);
  return {
    version: JOURNEY_VERSION,
    seed: String(seed),
    spec: journeySpecString(parsed),
    hand: parsed.hand,
    legs: Object.freeze(legs),
    boundaries: Object.freeze(boundaries),
    profile: profile,
    corridor: createSteerCorridor(profile),
    features: features,
    stats: stats,
  };
}

/** Index of the leg holding journey arc length s (m) of a compiled journey. */
function journeyLegAt(plan, s) {
  const legs = plan.legs;
  for (let i = legs.length - 1; i > 0; i--) if (s >= legs[i].s0) return i;
  return 0;
}

/**
 * Change the legs of a journey while it is driven. The engine has built the
 * road up to plan node `edit.lock`, so that road stays: the legs before the
 * one holding the lock keep kind, level, length and draw; that leg (the
 * lock leg) keeps kind, level and draw and may take another length, as long
 * as its road up to the lock stays the same (a guided leg's cut, past
 * which it turns back to the axis, lies past the lock; a rural leg's
 * boundary lies past edit.uMin, the axis distance its live road has
 * reached). The legs after it are replaced by `edit.legs`.
 *
 * edit: {
 *   lock     plan node the road stays the same up to
 *   uMin     on a rural lock leg: the axis distance (m) its boundary must
 *            pass (default: its start plus the lock's distance in the leg)
 *   length   the lock leg's new length (its own unit: road metres on a
 *            guided leg, axis metres on a rural one); undefined keeps it,
 *            or, on an endless lock leg, takes the shortest it can take
 *   fixed    the lock leg's end is decided already (a rural leg whose road
 *            has turned into the next leg): its length cannot change
 *   legs     [{ kind, level, length }] after the lock leg, the last endless
 *            (length null); [] makes the lock leg the last (endless)
 * }
 * opts: as compileJourney's (level, rules).
 *
 * Returns { ok: true, plan, spec, lockLeg, minLength } (plan compiled with
 * the kept legs' draws pinned; its steers up to the lock are checked equal
 * to the old plan's) or { ok: false, code, message, lockLeg, minLength }:
 * code bad_edit (the edit's shape), bad_spec (the legs do not parse),
 * too_short (the lock leg would end before the lock: minLength is the
 * shortest it can take) or too_late (the lock leg's end is built already:
 * only the legs after it can change).
 */
/**
 * What an edit at plan node `lock` may change, without compiling it:
 * { lockLeg, minLength, open } (see editJourney; open: the lock leg may
 * take another length at all), or null for a bad lock.
 */
function journeyEditInfo(plan, lock, uMin, opts) {
  if (!plan || !Array.isArray(plan.legs) || !(Number.isInteger(lock) && lock >= 0)) return null;
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const i = journeyLegAt(plan, lock * STEP);
  const L = plan.legs[i];
  // The shortest the lock leg can be and still hold its road up to the lock.
  let need;
  if (L.guided) {
    need = (lock + 1 - L.node0) * STEP;
  } else {
    const u = typeof uMin === 'number' && isFinite(uMin) ? uMin : L.u0 + (lock - L.node0) * STEP;
    need = u - L.u0;
  }
  const minLength = Math.max(R.minLength[L.kind], Math.ceil(need / STEP - 1e-9) * STEP);
  // Is the old leg's road (up to the lock) the one any length past need keeps?
  const open = L.endless || (L.guided ? L.cut >= need : L.length >= need);
  return { lockLeg: i, minLength: minLength, open: open };
}
function editJourney(plan, edit, opts) {
  const e = edit || {};
  const fail = (code, message, extra) => Object.assign({ ok: false, code: code, message: message }, extra || {});
  if (!plan || !Array.isArray(plan.legs)) return fail('bad_edit', 'journey: no plan to edit');
  if (!(Number.isInteger(e.lock) && e.lock >= 0)) return fail('bad_edit', 'journey: edit.lock must be a plan node');
  if (!Array.isArray(e.legs)) return fail('bad_edit', 'journey: edit.legs must be a list of legs');
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const at = journeyEditInfo(plan, e.lock, e.uMin, opts);
  const i = at.lockLeg;
  const L = plan.legs[i];
  const minLength = at.minLength;
  const open = at.open;
  const info = { lockLeg: i, minLength: minLength };
  let length = e.length;
  if (e.legs.length === 0) {
    length = null;
  } else if (length === undefined) {
    length = L.endless ? minLength : L.length;
  } else if (!(typeof length === 'number' && isFinite(length) && length > 0)) {
    return fail('bad_edit', 'journey: the lock leg needs a length in metres while legs follow it', info);
  }
  const same = length === L.length;
  if (!same) {
    if (!open || e.fixed) return fail('too_late', 'journey: leg ' + (i + 1) + ' (' + L.kind + ') ends on road already built; only the legs after it can change', info);
    if (length !== null && length < minLength) {
      return fail('too_short', 'journey: leg ' + (i + 1) + ' (' + L.kind + ') can end no sooner than ' + jyFormatLength(minLength) + ' from its start', info);
    }
  }
  const legs = [];
  for (let j = 0; j < i; j++) legs.push({ kind: plan.legs[j].kind, level: plan.legs[j].own ? plan.legs[j].level : null, length: plan.legs[j].length });
  legs.push({ kind: L.kind, level: L.own ? L.level : null, length: length });
  for (const l of e.legs) {
    if (!l || typeof l !== 'object') return fail('bad_edit', 'journey: every leg is { kind, level, length }', info);
    legs.push({ kind: l.kind, level: l.level || null, length: l.length == null ? null : l.length });
  }
  let spec;
  try {
    spec = journeySpecString(parseJourneySpec(journeySpecString({ legs: legs, hand: plan.hand }), { maxLegs: R.maxLegsLive }));
  } catch (err) {
    return fail('bad_spec', err.message, info);
  }
  const draws = plan.legs.slice(0, i + 1).map((l) => (l.guided ? l.draws - 1 : null));
  const next = compileJourney(plan.seed, spec, Object.assign({}, opts, { draws: draws, maxLegs: R.maxLegsLive }));
  // The road up to the lock must not move.
  for (let j = 0; j <= i; j++) {
    if (next.legs[j].node0 !== plan.legs[j].node0 || next.legs[j].u0 !== plan.legs[j].u0) {
      return fail('edit_unsafe', 'journey: leg ' + (j + 1) + ' would start elsewhere', info);
    }
  }
  for (let k = L.node0; k <= e.lock; k++) {
    if (next.corridor.steerAt(k) !== plan.corridor.steerAt(k)) return fail('edit_unsafe', 'journey: the road would change at plan node ' + k, info);
  }
  return Object.assign({ ok: true, plan: next, spec: spec }, info);
}


/* --- runtime.js --- */
// Journey runtime (plan section D, stage T2): native rural legs.
//
// A rural leg is driven by the engine's own midline generator, so where it
// ends is known only while the engine builds it. The compiler (plan.js)
// leaves a straight placeholder for it, ending on the boundary line u = U_i
// of the axis frame; this module joins the live road to the plan. The engine
// asks it once per extendMidline() call, before the steering decision
// (`gate`, seam G1): native steering or a guided steer.
//
// The live road is a list of segments, each steering from its first tail
// node k0 on:
//
//   native   the engine's generator (a rural leg). Its tail may retract, but
//            never below k0 (the floor, seam G2).
//   entry    a rural leg's way into the next leg once its tail has crossed
//            U_i (the latch): an arc of equal steers back to the axis
//            heading and a straight, `entry` nodes at least. Precomputed, so
//            the road it makes is known when the latch is decided.
//   guided   the plan's steers: node n stands for plan node p0 + (n - k0).
//            A guided segment runs on through every guided leg after it.
//   bail     a native stretch that keeps retracting to its floor (`floorHits`
//            times: the generator cannot get away from a hand-back, or from
//            the road's start, where the engine alone would restart), turns
//            back behind its hand-back (`fenceBack` metres in u) or makes no
//            new farthest node for `stall` calls (a safety net: the
//            generator's own retractions of hundreds of nodes take about a
//            thousand) is steered back to the axis heading for `bailNodes`
//            nodes, then the generator takes over again.
//
// A guided leg followed by a rural one hands back on its last node (the end
// of its lead-out, on the axis heading). The latch waits while the
// generator bridges, while the heading is more than `latchMaxTurn` off the
// axis, and while the entry and the next leg's first `checkNodes` nodes
// would come back near the road behind (both SELF_PROXIMITY rules, turn
// aware); after `latchWait` nodes it no longer waits for the heading, after
// `latchForce` it no longer waits at all (counted: stats.forced).
//
// Lanes, roadside and the leg under the car are the plan's (`map`): a rural
// leg's live nodes stand for its placeholder's nodes, held short of the
// last `entry` ones, which the entry stands for (the next leg's lanes and the
// gap in the roadside begin there, as the compiler's tables say).
//
// Pure: no I/O, no engine. Every answer is a function of the calls so far,
// and the engine's calls are a function of the seed, so a road is rebuilt
// the same at any resume node. Top-level names carry the JR_ / jr prefix.





/** Bump when a (seed, spec) gives another road. */
const JOURNEY_RUNTIME_VERSION = 1;
const JOURNEY_RUNTIME_RULES = Object.freeze({
  // Nodes of a rural leg's entry (arc and straight), at least.
  entry: 30,
  // Largest steer of the entry arc (radius STEP / (btMax * RL) = 180 m).
  entryBtMax: 0.12,
  // Heading off the axis (rad) above which the latch waits.
  latchMaxTurn: 1.2,
  // Nodes past the boundary after which the latch takes any heading.
  latchWait: 60,
  // Nodes past the boundary after which it no longer checks proximity.
  latchForce: 240,
  // Nodes between two proximity checks of a waiting latch.
  latchCheckEvery: 4,
  // Guided nodes after the entry replayed for the proximity check.
  checkNodes: 160,
  // Road behind the tail the check compares with (nodes).
  checkBehind: 320,
  // Retractions to a floor (within floorNear nodes of it) before a bail-out.
  floorHits: 8,
  floorNear: 2,
  // The lowest node the engine retracts to at the road's start (it keeps its
  // first ft - 1 = 6 nodes). There the engine would restart the road at
  // another heading (its "Bad seed" branch, off on journeys: the plan needs
  // node 0's heading), so retractions back to it count as floor hits too.
  startFloor: 6,
  // Gate calls without a new farthest tail before a bail-out.
  stall: 5000,
  // Nodes of a bail-out and its largest steer.
  bailNodes: 40,
  bailBtMax: 0.25,
  // Metres in u behind the hand-back node that call a bail-out.
  fenceBack: 20,
});

const JR_AXIS = NATIVE_HEADING0;

// Steers of an entry from heading a: equal steers back to the axis heading
// (none above btMax), then straight, `min` nodes at least.
function jrEntrySteers(a, R) {
  const d = wrapAngle(a - JR_AXIS);
  const n = Math.max(1, Math.ceil(Math.abs(d) / (R.entryBtMax * RL) - 1e-9));
  const steers = [];
  let left = d;
  for (let j = 0; j < n; j++) {
    // The last steer takes what is left, so the arc ends on the axis.
    const b = j + 1 === n ? left / RL : d / (n * RL);
    steers.push(b);
    left -= b * RL;
  }
  while (steers.length < R.entry) steers.push(0);
  return steers;
}

/**
 * Runtime of a compiled journey (compileJourney). opts: { rules } (merged
 * over JOURNEY_RUNTIME_RULES; tests). Methods:
 *
 *   reset(origin)       a new road from node 0 at origin { x, z } (heading
 *                       the axis); every earlier answer is forgotten
 *   gate(k, tail, back) the steering of node k + 1: { native: true } or
 *                       { native: false, steer }, with `reseed: true` on the
 *                       call that hands the road (back) to the generator.
 *                       tail: { x, z, a, bridging }; back(n) the last n live
 *                       nodes ({ x, z }, oldest first, the tail last), for
 *                       the latch's check
 *   floor()             lowest tail node the generator may retract to
 *   steerOf(k)          steer that made live node k + 1 where the journey
 *                       steered, else NaN
 *   map(n)              { leg, p, seg } of live node n: its leg and plan node
 *   legStart(i)         live node of leg i's first node, or null (not yet)
 *   replan(plan, k)     a live edit (editJourney): the journey's legs from
 *                       now on are plan's, and the engine's tail goes back to
 *                       node k (its road up to k is plan's as well). Drops
 *                       what was decided past k and a pending latch
 *   fixedAt(k)          whether the rural leg under tail node k can no
 *                       longer change its length: an entry or a bail steers
 *                       it, or its tail has already crossed the leg's end
 *                       at or before k (false on a guided segment)
 *   segments(), stats()
 */
function createJourneyRuntime(plan, opts) {
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RUNTIME_RULES, opts.rules) : JOURNEY_RUNTIME_RULES;
  let legs = plan.legs;
  let corridor = plan.corridor;
  const steerAt = (p) => corridor.steerAt(p);
  let origin = { x: 0, z: 0 };
  let segs = [];
  let stats = null;

  function uOf(x, z) {
    // u along the axis heading (+z for NATIVE_HEADING0).
    return (x - origin.x) * Math.cos(JR_AXIS) + (z - origin.z) * Math.sin(JR_AXIS);
  }

  function fresh() {
    stats = { latches: 0, waited: 0, forced: 0, handbacks: 0, bails: { floor: 0, stall: 0, fence: 0 }, checks: 0, idleMax: 0 };
  }

  function nativeSeg(k0, leg, extra) {
    return Object.assign({ mode: 'native', k0: k0, at: k0, leg: leg, top: k0, calls: 0, last: k0, hits: 0, cross: null, nextCheck: 0 }, extra || {});
  }

  function reset(o) {
    origin = { x: o && isFinite(o.x) ? o.x : 0, z: o && isFinite(o.z) ? o.z : 0 };
    fresh();
    segs = [legs[0].guided ? { mode: 'guided', k0: 0, at: 0, p0: 0 } : nativeSeg(0, 0)];
  }
  reset(null);

  function segAt(k) {
    for (let s = segs.length - 1; s > 0; s--) if (segs[s].k0 <= k) return s;
    return 0;
  }

  // Would the entry and the next leg's first nodes come back near the road
  // behind the tail? Compared with what that road already does by itself.
  function latchClear(tail, steers, next, back) {
    stats.checks += 1;
    const behind = (back ? back(R.checkBehind + 1) : [tail]).map((p) => ({ x: p.x, z: p.z }));
    const cand = [];
    let node = { i: 0, x: tail.x, z: tail.z, a: tail.a };
    for (let j = 0; j < steers.length; j++) {
      node = stepNode(node, steers[j]);
      cand.push(node);
    }
    const p0 = legs[next].node0;
    const count = legs[next].node1 == null ? R.checkNodes : Math.min(R.checkNodes, legs[next].node1 - p0);
    for (let j = 0; j < count; j++) {
      node = stepNode(node, steerAt(p0 + j));
      cand.push(node);
    }
    const all = behind.concat(cand);
    for (const name of Object.keys(SELF_PROXIMITY)) {
      const rule = SELF_PROXIMITY[name];
      const base = checkSelfProximity(behind, rule, { excursion: true, report: 0 }).violations;
      if (checkSelfProximity(all, rule, { excursion: true, report: 0 }).violations > base) return false;
    }
    return true;
  }

  function bail(k, s, why) {
    const seg = segs[s];
    stats.bails[why] += 1;
    segs.length = s + 1;
    segs.push({ mode: 'bail', k0: k, at: k, leg: seg.leg, end: k + R.bailNodes, why: why, steers: [] });
    segs.push(nativeSeg(k + R.bailNodes, seg.leg, { at: k, uFence: seg.uFence, back: seg.back, reseed: true }));
  }

  function gate(k, tail, back) {
    // Segments decided beyond the tail belong to a road that was retracted.
    while (segs.length > 1 && segs[segs.length - 1].at > k) segs.pop();
    const s = segAt(k);
    const seg = segs[s];
    if (seg.mode === 'guided') {
      const p = seg.p0 + (k - seg.k0);
      const i = legOfPlan(p);
      if (!legs[i].guided) {
        // Hand back on the guided leg's last node (its lead-out's end), the
        // rural leg's first.
        stats.handbacks += 1;
        segs.push(nativeSeg(k, i, { uFence: uOf(tail.x, tail.z) - R.fenceBack, back: true }));
        return { native: true, reseed: true };
      }
      return { native: false, steer: steerAt(p) };
    }
    if (seg.mode === 'entry') return { native: false, steer: seg.steers[k - seg.k0] };
    if (seg.mode === 'bail') {
      if (k >= seg.end) return { native: true, reseed: true };
      const d = wrapAngle(tail.a - JR_AXIS) / RL;
      const out = { native: false, steer: Math.max(-R.bailBtMax, Math.min(R.bailBtMax, d)) };
      if (k === seg.k0) out.enter = true;
      seg.steers[k - seg.k0] = out.steer;
      return out;
    }
    // Native. Its first call after a bail-out reseeds the generator, once: a
    // tail retracted back to the floor keeps the generator's own state (its
    // growing retractions and emergency bridge get it away; a reseed there
    // would replay the same road for ever).
    const first = seg.reseed && !seg.reseeded && k === seg.k0;
    if (first) seg.reseeded = true;
    const nat = first ? { native: true, reseed: true } : { native: true };
    if (k > seg.top) {
      seg.top = k;
      seg.calls = 0;
    } else {
      if (++seg.calls > stats.idleMax) stats.idleMax = seg.calls;
      if (seg.calls > R.stall) {
        bail(k, s, 'stall');
        return gate(k, tail, back);
      }
    }
    // Back at a floor once more: one the journey set, or the road's start.
    const retracted = k < seg.last;
    seg.last = k;
    const floorAt = seg.k0 > 0 ? seg.k0 : R.startFloor;
    if (retracted && k <= floorAt + R.floorNear && ++seg.hits > R.floorHits) {
      bail(k, s, 'floor');
      return gate(k, tail, back);
    }
    const u = uOf(tail.x, tail.z);
    if (seg.back && k > seg.k0 + 2 && u < seg.uFence) {
      bail(k, s, 'fence');
      return gate(k, tail, back);
    }
    const leg = legs[seg.leg];
    if (leg.u1 == null || seg.leg + 1 >= legs.length) return nat;
    if (u < leg.u1) return nat;
    // Past the boundary: latch.
    if (seg.cross === null) seg.cross = k;
    const past = k - seg.cross;
    if (tail.bridging && past < R.latchForce) return nat;
    const turn = Math.abs(wrapAngle(tail.a - JR_AXIS));
    if (turn > R.latchMaxTurn && past < R.latchWait) return nat;
    const steers = jrEntrySteers(tail.a, R);
    if (past < R.latchForce) {
      if (k < seg.nextCheck) return nat;
      if (!latchClear(tail, steers, seg.leg + 1, back)) {
        seg.nextCheck = k + R.latchCheckEvery;
        return nat;
      }
    } else {
      stats.forced += 1;
    }
    if (past > 0) stats.waited += 1;
    stats.latches += 1;
    segs.length = s + 1;
    segs.push({ mode: 'entry', k0: k, at: k, leg: seg.leg, steers: steers });
    segs.push({ mode: 'guided', k0: k + steers.length, at: k, p0: legs[seg.leg + 1].node0 });
    return { native: false, steer: steers[0], latched: true };
  }

  function legOfPlan(p) {
    for (let i = legs.length - 1; i > 0; i--) if (p >= legs[i].node0) return i;
    return 0;
  }

  // Plan node of live node n in a rural leg's segment: held short of the
  // nodes its entry stands for.
  function ruralPlan(leg, off) {
    const L = legs[leg];
    const p = L.node0 + Math.max(0, off);
    return L.node1 == null ? p : Math.min(p, L.node1 - R.entry - 1);
  }

  /** { leg, p, seg } of live node n (the segment that made it). */
  function map(n) {
    // Node n was made by the tail n - 1; node 0 belongs to the first segment.
    const s = n > 0 ? segAt(n - 1) : 0;
    const seg = segs[s];
    if (seg.mode === 'guided') {
      const p = seg.p0 + (n - seg.k0);
      return { leg: legOfPlan(p), p: p, seg: 'guided' };
    }
    if (seg.mode === 'entry') {
      // The entry's last node is the next leg's first (its node0).
      const L = legs[seg.leg];
      const p = Math.max(L.node0, L.node1 - (seg.k0 + seg.steers.length - n));
      return { leg: n >= seg.k0 + seg.steers.length ? seg.leg + 1 : seg.leg, p: p, seg: 'entry' };
    }
    // Native or bail: the rural leg, counted from the segment's leg start.
    let first = seg.k0;
    for (let t = s; t >= 0 && segs[t].leg === seg.leg && segs[t].mode !== 'guided'; t--) first = segs[t].k0;
    return { leg: seg.leg, p: ruralPlan(seg.leg, n - first), seg: seg.mode };
  }

  /** Live node of leg i's first node, or null while the road has not reached it. */
  function legStart(i) {
    if (i === 0) return 0;
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      if (seg.mode === 'guided') {
        const n = seg.k0 + (legs[i].node0 - seg.p0);
        const end = s + 1 < segs.length ? segs[s + 1].k0 : Infinity;
        if (n >= seg.k0 && n <= end) return n;
      } else if (seg.mode === 'native' && seg.leg === i && (s === 0 || segs[s - 1].leg !== i || segs[s - 1].mode === 'guided')) {
        return seg.k0;
      }
    }
    return null;
  }

  /** Steer that made live node k + 1 where the journey steered it, else NaN. */
  function steerOf(k) {
    const seg = segs[segAt(k)];
    if (seg.mode === 'guided') return steerAt(seg.p0 + (k - seg.k0));
    if (seg.mode === 'entry' || seg.mode === 'bail') {
      const v = seg.steers[k - seg.k0];
      return typeof v === 'number' ? v : NaN;
    }
    return NaN;
  }

  function replan(next, k) {
    legs = next.legs;
    corridor = next.corridor;
    if (!(typeof k === 'number' && isFinite(k))) return;
    while (segs.length > 1 && segs[segs.length - 1].at > k) segs.pop();
    const seg = segs[segs.length - 1];
    if (seg.mode !== 'native') return;
    // The tail starts over from k: a crossing or a farthest node past it
    // belongs to the road that is gone.
    if (seg.cross !== null && seg.cross > k) seg.cross = null;
    seg.nextCheck = 0;
    if (seg.top > k) seg.top = k;
    seg.calls = 0;
    if (seg.last > k) seg.last = k;
  }

  function fixedAt(k) {
    const seg = segs[segAt(k)];
    if (seg.mode === 'guided') return false;
    if (seg.mode !== 'native') return true;
    return seg.cross !== null && seg.cross <= k;
  }

  function floor() {
    const seg = segs[segs.length - 1];
    return seg.mode === 'native' ? seg.k0 : 0;
  }

  return {
    reset: reset,
    replan: replan,
    fixedAt: fixedAt,
    gate: gate,
    floor: floor,
    steerOf: steerOf,
    map: map,
    legStart: legStart,
    uOf: uOf,
    segments: () => segs.map((s) => ({ mode: s.mode, k0: s.k0, leg: s.leg == null ? null : s.leg, p0: s.p0 == null ? null : s.p0, nodes: s.end != null ? s.end - s.k0 : s.steers ? s.steers.length : null, why: s.why || null })),
    stats: () => JSON.parse(JSON.stringify(stats)),
    rules: R,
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
 * rural road is left-hand traffic.
 *
 * A journey (plan section D, M2) is one continuous road through several
 * scenes: { kind: 'journey', journey: 'country@3km>suburban@2km>urban@1km>highway' },
 * string form 'journey:country@3km>suburban@2km>urban@1km>highway' (and
 * ';hand:right'). Legs are highway, suburban, urban or country (a winding
 * two-lane road with the native roadside) or rural (the native road); every leg but the last has a
 * length, the last is endless (packages/world-plan/src/journey/plan.js).
 * A rural leg (T2) is the engine's own road: its generator steers it
 * through the native hills until it crosses the leg's boundary, then the
 * next leg joins it (journey/runtime.js). The road, lanes, roadside and relief
 * of each leg are laid out from the seed by the facade (WorldRoads.js); the
 * descriptor carries each leg kind's tables.
 */









/** Every kind the design knows about (worlds-plan.md §4.4). */
const WORLD_KINDS = ['rural', 'highway', 'suburban', 'urban', 'journey', 'test'];

/** Traffic hands: the side of the road traffic keeps to (see header). */
const WORLD_HANDS = ['left', 'right'];

/** Kinds this build can load (every kind since WP19). */
const WORLD_AVAILABLE = { rural: true, highway: true, suburban: true, urban: true, journey: true, test: true };

/**
 * Journey legs: lanes, roadside and relief ladder per leg kind. Country legs
 * (T1.5) are one 3 m lane each way at 80 km/h with the native roadside on
 * the suburban relief ladder. Rural legs (T2) are the native road: one 3 m
 * lane each way at 100 km/h, the native roadside and the native hills.
 */
const WORLD_JOURNEY_LEGS = {
  highway: { lanes: HIGHWAY_LANES, deco: 'motorway', ladder: 'highway' },
  suburban: { lanes: SUBURBAN_LANES, deco: 'suburban', ladder: 'suburban' },
  urban: { lanes: URBAN_LANES, deco: 'urban', ladder: 'urban' },
  country: { lanes: Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3, vmax: 22.2 })]]), deco: 'rural', ladder: 'suburban' },
  rural: { lanes: Object.freeze([[1, Object.freeze({ forward: 1, backward: 1, width: 3, vmax: 27.8 })]]), deco: 'rural', ladder: 'rural', native: true },
};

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

const WORLD_KIND_LABELS = {
  rural: 'Rural',
  highway: 'Highway',
  suburban: 'Suburban',
  urban: 'Urban',
  journey: 'Journey (one road through several scenes)',
  test: 'Test steer table (development)',
};

/**
 * Terrain profile per kind (packages/world-plan/src/terrain.js). Rural keeps
 * the topography the player picked; a guided road cannot steer round hills or
 * water, so every guided kind gets ground with no water and grades under 8%.
 * So do urban worlds (WP19): blocks, corner plazas and cross streets.
 */
const WORLD_KIND_TERRAIN = {
  rural: null,
  highway: 'gentle',
  suburban: 'gentle',
  urban: 'flat',
  // A journey's legs stand on their kinds' relief ladders (the facade blends
  // them); this is the fallback without one.
  journey: 'gentle',
  test: 'gentle',
};

/**
 * Relief ladder per kind (road complexity, packages/world-plan/src/terrain.js
 * TERRAIN_LADDERS): the scene menu's level picks a rung, so the hills change
 * and the plan view does not. Kinds without one keep their fixed profile
 * (test tables: gentle).
 */
const WORLD_KIND_LADDER = {
  highway: 'highway',
  suburban: 'suburban',
  urban: 'urban',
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
  if (kind === 'journey') {
    if (!rest.trim()) return worldError('bad_spec', 'use journey:<kind>@<length>>...><kind>, e.g. journey:country@3km>suburban@2km>urban');
    return { ok: true, value: { kind: 'journey', journey: rest.trim() } };
  }
  if (kind !== 'test') {
    // An unknown kind is refused as such (unknown_kind), with or without a parameter.
    if (rest && WORLD_KINDS.indexOf(kind) >= 0) return worldError('bad_spec', 'world "' + kind + '" takes no parameter');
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
 * kind_unavailable, unknown_test, bad_table, bad_lanes,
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
  if (cfg.journey != null && kind !== 'journey') {
    return worldError('bad_config', 'only a journey takes journey');
  }
  if (cfg.hand != null && WORLD_HANDS.indexOf(cfg.hand) < 0) {
    return worldError('bad_config', 'hand must be "left" or "right"');
  }
  // Canonical configs carry hand only for right-hand traffic.
  const right = cfg.hand === 'right';
  if (!WORLD_AVAILABLE[kind]) {
    return worldError('kind_unavailable', 'world kind "' + kind + '" is not available in this build yet');
  }
  if (kind === 'rural') {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the rural world takes no test, segments, lanes, deco or pose');
    }
    if (right) return worldError('bad_config', 'the rural road is left-hand traffic; right-hand traffic needs a guided world (highway, suburban, urban or test)');
    return { ok: true, value: { kind: 'rural' } };
  }
  if (kind === 'journey') {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'a journey is laid out from the scene seed; it takes no test, segments, lanes, deco or pose');
    }
    const legs = checkJourney(cfg.journey);
    if (!legs.ok) return legs;
    return { ok: true, value: right ? { kind: 'journey', journey: legs.value, hand: 'right' } : { kind: 'journey', journey: legs.value } };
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

/** Traffic hand of a config: 'right' or 'left'. */
function worldHand(cfg) {
  return cfg && cfg.hand === 'right' ? 'right' : 'left';
}

/** Canonical config -> spec string (pose not included; see `worldPose`). */
function worldSpec(cfg) {
  const hand = worldHand(cfg) === 'right' ? ';hand:right' : '';
  if (!cfg || cfg.kind === 'rural') return 'rural';
  if (cfg.test) return 'test:' + cfg.test + hand;
  if (cfg.segments) return 'test:seg:' + customText(cfg) + hand;
  if (cfg.kind === 'journey') return 'journey:' + cfg.journey + hand;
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
  const hand = worldHand(cfg) === 'right' ? '/rh' : '';
  // A synthetic world is a function of the seed, which the progress key
  // already holds.
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) return cfg.kind + hand;
  // So is a journey, given its legs (and the compiler's version).
  if (cfg.kind === 'journey') return 'journey:v' + JOURNEY_VERSION + '-' + fnv1a(cfg.journey) + hand;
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

/** Name of the relief ladder a kind runs on, or null for a fixed profile. */
function worldLadderName(kind) {
  const name = hasOwn(WORLD_KIND_LADDER, kind) ? WORLD_KIND_LADDER[kind] : null;
  return name && hasOwn(TERRAIN_LADDERS, name) ? name : null;
}

/**
 * Check a journey's legs ('country@3km>suburban@2km>urban'): the canonical
 * legs text, or an error.
 */
function checkJourney(text) {
  if (typeof text !== 'string' || !text.trim()) return worldError('bad_config', 'a journey needs journey "<kind>@<length>>...><kind>"');
  let parsed;
  try {
    parsed = parseJourneySpec('journey:' + text.trim());
  } catch (e) {
    return worldError('bad_spec', String(e && e.message ? e.message : e));
  }
  if (parsed.hand) return worldError('bad_spec', 'give the traffic hand as ;hand:right after the legs, or as hand');
  const unknown = parsed.legs.findIndex((l) => !hasOwn(WORLD_JOURNEY_LEGS, l.kind));
  if (unknown >= 0) return worldError('bad_spec', 'journey leg ' + (unknown + 1) + ': unknown kind ' + parsed.legs[unknown].kind);
  return { ok: true, value: journeySpecString({ legs: parsed.legs, hand: null }).slice(8) };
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
    return { id: id, kind: 'rural', spec: 'rural', label: WORLD_KIND_LABELS.rural, guided: false, hand: 'left', generator: null, segments: null, table: null, lanes: null, stamps: null, deco: null, decoCompiled: null, pose0: null, suffix: '', terrain: null, ladder: null };
  }
  const terrain = worldTerrainName(cfg.kind);
  const hand = worldHand(cfg);
  const handLabel = hand === 'right' ? ' (right-hand traffic)' : '';
  if (cfg.kind === 'journey') {
    // Leg node counts depend on the seed: the facade composes the lane and
    // decoration tables once it has the journey compiled (WorldRoads.js
    // adoptJourney). Until then they hold one node per leg, in order, so the
    // descriptor already names every kit and lane layout the journey uses.
    const legs = parseJourneySpec('journey:' + cfg.journey).legs.map((l) => ({ kind: l.kind, length: l.length, level: l.level || null }));
    const lanes = checkLaneSegments(legs.map((l) => [1, Object.assign({}, WORLD_JOURNEY_LEGS[l.kind].lanes[0][1])])).value;
    const deco = checkDecoSegments(legs.map((l) => [1, WORLD_JOURNEY_LEGS[l.kind].deco])).value;
    return {
      id: id,
      kind: 'journey',
      spec: worldSpec(cfg),
      label: 'Journey: ' + legs.map((l) => (l.kind === 'country' ? 'Country' : WORLD_KIND_LABELS[l.kind])).join(' > ') + ' (one road laid out from the scene seed)' + handLabel,
      guided: true,
      hand: hand,
      generator: { kind: 'journey', version: JOURNEY_VERSION, journey: cfg.journey, legs: legs },
      segments: null,
      table: null,
      lanes: lanes,
      stamps: compileStamps(lanes, worldLaneWidth(terrain)),
      deco: deco,
      decoCompiled: compileDeco(deco),
      pose0: null,
      suffix: worldSuffix(cfg),
      terrain: terrain,
      ladder: null,
      journey: { legs: legs, kinds: WORLD_JOURNEY_LEGS },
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
      ladder: worldLadderName(cfg.kind),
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
    ladder: null,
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
      // Relief ladder the road complexity level picks a rung of, or null.
      ladder: worldLadderName(kind),
      // Laid out from the scene seed, endless (no table, no route end).
      synthetic: hasOwn(WORLD_SYNTHETIC, kind) && !!WORLD_AVAILABLE[kind],
    })),
    // Traffic hands a guided world may take (`hand`); 'left' is the default.
    hands: WORLD_HANDS.slice(),
    terrains: Object.keys(TERRAIN_PROFILES).map((name) => ({ name: name, label: TERRAIN_PROFILES[name].label })),
    // Road complexity for guided kinds: one rung per topography level.
    ladders: {
      version: TERRAIN_LADDER_VERSION,
      levels: TERRAIN_LEVELS.slice(),
      labels: TERRAIN_LEVEL_LABELS.slice(),
      kinds: Object.keys(TERRAIN_LADDERS).map((name) => ({ name: name, label: TERRAIN_LADDERS[name].label, ceiling: TERRAIN_LADDERS[name].ceiling })),
    },
    decoProfiles: Object.keys(DECO_PROFILES).map((name) => Object.assign({ name: name }, DECO_PROFILES[name])),
    // Journeys: leg kinds (the last leg is endless), their shortest and
    // longest legs (metres: road length, a rural leg's along the axis) and the
    // road complexity a leg may take as its own (kind:level@length).
    journey: {
      version: JOURNEY_VERSION,
      kinds: Object.keys(WORLD_JOURNEY_LEGS),
      example: 'journey:country@3km>suburban:hard@2km>urban@1km>highway',
      minLength: Object.assign({}, JOURNEY_RULES.minLength),
      maxLength: JOURNEY_RULES.maxLength,
      maxLegs: JOURNEY_RULES.maxLegs,
      // Legs a journey may grow to by live edits (WorldRoads.journeyEdit).
      maxLegsLive: JOURNEY_RULES.maxLegsLive,
      levels: TERRAIN_LEVELS.slice(),
      levelLabels: TERRAIN_LEVEL_LABELS.slice(),
    },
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
  set(input, opts) {
    const res = normaliseWorld(input);
    if (!res.ok) return res;
    const changed = JSON.stringify(res.value) !== JSON.stringify(this._cfg);
    this._cfg = res.value;
    if (changed) {
      // { persist: false }: this page only (the world viewer's 3D pane).
      if (!(opts && opts.persist === false)) this._save();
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
 * reloads. The seed, season, weather and road complexity stay in the engine's
 * scene menu, which also switches between the rural road, highway, suburban
 * and urban worlds. A guided world keeps its road at every complexity level:
 * the level only changes its hills (relief ladders, worlds plan section C).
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
#${WP_CONTENT_ID} .pd-legs.hidden{display:none}
#${WP_CONTENT_ID} .pd-leg{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:12px}
#${WP_CONTENT_ID} .pd-leg .pd-li{width:14px;color:#888;text-align:right}
#${WP_CONTENT_ID} .pd-leg select{max-width:none;flex:1 1 50%}
#${WP_CONTENT_ID} .pd-leg input{flex:0 0 58px;width:58px}
#${WP_CONTENT_ID} .pd-leg .pd-lend{flex:0 0 58px;color:#8aa0a0;font-size:11px}
#${WP_CONTENT_ID} .pd-leg button,#${WP_CONTENT_ID} .pd-ladd{font:600 12px Jura,system-ui;background:#2a2a2a;
  color:#cfe9e6;border:1px solid #3a3a3a;border-radius:5px;padding:3px 7px;cursor:pointer}
#${WP_CONTENT_ID} .pd-leg button:disabled,#${WP_CONTENT_ID} .pd-ladd:disabled{opacity:.35;cursor:default}
#${WP_CONTENT_ID} .pd-ladd{margin-top:4px}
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

    // A journey's legs (plan section D, T3): kind and length per row, the
    // last leg endless. The spec field below mirrors them as text.
    this.legsBox = wpEl('div', 'pd-legs');
    this.legRows = wpEl('div');
    this.legAdd = wpEl('button', 'pd-ladd', '+ leg');
    this.legAdd.title = 'Add a leg before the last one';
    this.legsBox.append(this.legRows, this.legAdd);
    this.legKinds = (list.journey && list.journey.kinds) || ['rural', 'country', 'highway', 'suburban', 'urban'];
    this.legMin = (list.journey && list.journey.minLength) || {};
    this.legMax = (list.journey && list.journey.maxLegs) || 12;
    this.legs = [{ kind: 'rural', km: 3 }, { kind: 'suburban', km: 2 }, { kind: 'urban', km: 1 }, { kind: 'highway', km: null }];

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
    this.content.append(this.kindRow, this.testRow, this.legsBox, this.specRow, this.handRow, this.err);

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    for (const ctl of [this.kindSel, this.testSel, this.specIn, this.handSel]) {
      ctl.addEventListener('click', (e) => e.stopPropagation());
    }
    this.kindSel.addEventListener('change', () => this._render());
    this.testSel.addEventListener('change', () => this._render());
    this.specIn.addEventListener('input', () => {
      // Typed legs refill the rows (when they parse).
      if (this.kindSel.value === 'journey') {
        const legs = wpParseLegs(this.specIn.value);
        if (legs) {
          this.legs = legs;
          this._buildLegs();
        }
      }
      this._render();
    });
    this.legsBox.addEventListener('click', (e) => e.stopPropagation());
    this.legAdd.addEventListener('click', stop(() => {
      if (this.legs.length >= this.legMax) return;
      const before = this.legs[this.legs.length - 2] || { kind: 'rural' };
      const kind = before.kind === 'rural' ? 'suburban' : 'rural';
      this.legs.splice(this.legs.length - 1, 0, { kind: kind, km: wpDefaultKm(kind, this.legMin) });
      this._legsChanged();
    }));
    this.handSel.addEventListener('change', () => this._render());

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
    this.handSel.value = cfg.hand === 'right' ? 'right' : 'left';
    if (cfg.kind === 'test') {
      const builtin = cfg.test && !cfg.pose ? 'test:' + cfg.test : null;
      this.testSel.value = builtin || WP_CUSTOM;
      if (!builtin) this.specIn.value = spec;
    }
    if (cfg.kind === 'journey') {
      this.specIn.value = cfg.journey;
      const legs = wpParseLegs(cfg.journey);
      if (legs) this.legs = legs;
    }
    this._buildLegs();
  }

  /** The world the form describes: a spec string, or null with no input yet. */
  _formSpec() {
    const kind = this.kindSel.value;
    const hand = this._handShown() && this.handSel.value === 'right' ? ';hand:right' : '';
    if (kind === 'journey') {
      // The legs, typed: country@3km>suburban@2km>urban@1km>highway.
      const legs = this.specIn.value.trim().replace(/^journey:/, '');
      return legs ? 'journey:' + legs + hand : null;
    }
    if (kind !== 'test') return kind + hand;
    if (this.testSel.value !== WP_CUSTOM) return this.testSel.value + hand;
    const text = this.specIn.value.trim();
    return text || null;
  }

  /** Whether the form offers a traffic hand: a synthetic world or a built-in test table. */
  _handShown() {
    const kind = this.kindSel.value;
    return kind === 'highway' || kind === 'suburban' || kind === 'urban' || kind === 'journey' || (kind === 'test' && this.testSel.value !== WP_CUSTOM);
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

  /** One row per leg: kind, length in km (none for the last), remove. */
  _buildLegs() {
    if (!this.legRows) return;
    this.legRows.textContent = '';
    const n = this.legs.length;
    this.legs.forEach((leg, i) => {
      const row = wpEl('div', 'pd-leg');
      row.appendChild(wpEl('span', 'pd-li', String(i + 1)));
      const sel = wpEl('select');
      for (const k of this.legKinds) {
        const o = wpEl('option', null, k);
        o.value = k;
        sel.appendChild(o);
      }
      sel.value = leg.kind;
      sel.addEventListener('change', () => {
        leg.kind = sel.value;
        if (leg.km != null) leg.km = Math.max(leg.km, wpDefaultKm(leg.kind, this.legMin, true));
        this._legsChanged();
      });
      row.appendChild(sel);
      if (i < n - 1) {
        const len = wpEl('input');
        len.type = 'number';
        len.min = String(wpDefaultKm(leg.kind, this.legMin, true));
        len.step = '0.1';
        len.value = String(leg.km);
        len.title = 'Length in km (at least ' + len.min + ' km for ' + leg.kind + ')';
        len.addEventListener('input', () => {
          const v = parseFloat(len.value);
          if (isFinite(v) && v > 0) {
            leg.km = v;
            this._legsChanged(true);
          }
        });
        row.appendChild(len);
      } else {
        row.appendChild(wpEl('span', 'pd-lend', 'endless'));
      }
      const del = wpEl('button', null, '×');
      del.title = 'Remove this leg';
      del.disabled = n <= 2;
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.legs.length <= 2) return;
        this.legs.splice(i, 1);
        // The last leg is endless.
        this.legs[this.legs.length - 1].km = null;
        this._legsChanged();
      });
      row.appendChild(del);
      this.legRows.appendChild(row);
    });
    this.legAdd.disabled = n >= this.legMax;
  }

  /** The rows changed: the text follows (rows rebuilt unless typing a length). */
  _legsChanged(typing) {
    for (let i = 0; i < this.legs.length - 1; i++) {
      if (this.legs[i].km == null) this.legs[i].km = wpDefaultKm(this.legs[i].kind, this.legMin);
    }
    this.specIn.value = wpLegsText(this.legs);
    if (!typing) this._buildLegs();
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
    const extras = [
      synth ? 'laid out from seed ' + synth.seed : null,
      a.terrain ? a.terrain + ' terrain' : null,
      a.lanes ? 'own lanes' : null,
      a.deco ? 'own roadside' : null,
      a.hand === 'right' ? 'right-hand traffic' : null,
    ].filter(Boolean);
    this.now.innerHTML =
      wpEsc(a.guided ? a.spec : 'Rural') +
      '<small>' + wpEsc(a.guided ? a.label + (extras.length ? ' · ' + extras.join(', ') : '') : 'The engine plans the road from the seed') + '</small>';

    const kind = this.kindSel.value;
    const isTest = kind === 'test';
    const isCustom = isTest && this.testSel.value === WP_CUSTOM;
    this.testRow.classList.toggle('hidden', !isTest);
    this.specRow.classList.toggle('hidden', !isCustom && kind !== 'journey');
    this.legsBox.classList.toggle('hidden', kind !== 'journey');
    if (kind === 'journey' && !this.specIn.value.trim()) this.specIn.value = wpLegsText(this.legs);
    this.specIn.placeholder = kind === 'journey' ? 'country@3km>suburban@2km>urban@1km>highway' : 'test:seg:40x0,3x-1.13;lanes:20x1+1;hand:right';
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
    if (kind === 'journey' || (synth && synth.kind === 'journey')) {
      notes.push('A journey is one road through several scenes, laid out from the seed; the last leg is endless. ' +
        'A <b>rural</b> leg is the engine\'s own road: its length counts straight-line progress, so it drives longer. ' +
        'A <b>country</b> leg is a planned road with the rural look.');
    }
    notes.push(
      'A world is read when the page loads: <b>Load world</b> stores it and reloads. ' +
        'Seed, season, weather and road complexity stay in the scene menu, which also switches between ' +
        'Rural, Highway, Suburban and Urban. For a highway, suburban or urban world road complexity changes only the hills ' +
        '(flat to steep); the road stays the same. Each world keeps its own saved progress.'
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

/** 'rural@3km>suburban@1500m>urban' as rows { kind, km }, or null. */
function wpParseLegs(text) {
  const parts = String(text || '').trim().replace(/^journey:/, '').replace(/;.*$/, '').split('>');
  if (parts.length < 2) return null;
  const legs = [];
  for (let i = 0; i < parts.length; i++) {
    const m = /^\s*([a-z]+)\s*(?:@\s*([0-9]*\.?[0-9]+)\s*(km|m))?\s*$/.exec(parts[i]);
    if (!m) return null;
    const last = i === parts.length - 1;
    if (!last && !m[2]) return null;
    legs.push({ kind: m[1], km: last ? null : m[3] === 'm' ? +m[2] / 1000 : +m[2] });
  }
  return legs;
}

/** Rows as a journey's legs text. */
function wpLegsText(legs) {
  return legs.map((l, i) => (i === legs.length - 1 ? l.kind : l.kind + '@' + Math.round(l.km * 1000) / 1000 + 'km')).join('>');
}

/** A new leg's length in km: its kind's shortest leg rounded up to half a km (at least 1), or with bare the shortest itself. */
function wpDefaultKm(kind, minLength, bare) {
  const min = (minLength && minLength[kind]) || 1000;
  return bare ? min / 1000 : Math.max(1, Math.ceil(min / 500) / 2);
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
 *   adopt(other, k)    a live journey edit: take over another source's
 *                      placement and its chunks ending before node k (their
 *                      road is the same), calling onChunk for each again;
 *                      chunks after them are planned anew from this source's
 *                      plan (which sees the edited road). Returns the count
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
    _snapshot: () => ({ T: T, chunks: chunks, first: first, last: last }),
    adopt(other, k) {
      const snap = other && typeof other._snapshot === 'function' ? other._snapshot() : null;
      if (!snap || !snap.T) return 0;
      T = Object.assign({}, snap.T);
      chunks.clear();
      pave.clear();
      first = snap.first;
      last = first === null ? -1 : first - 1;
      let n = 0;
      const kept = [...snap.chunks.entries()].filter(([, rec]) => rec.k1 < k).sort((a, b) => a[0] - b[0]);
      for (const [c, rec] of kept) {
        chunks.set(c, rec);
        if (rec.stub) addPave(rec.stub);
        for (const p of rec.paves) addPave(p);
        if (c > last) last = c;
        n += 1;
        if (onChunk) {
          try {
            onChunk(c, rec);
          } catch (e) {
            console.error('WorldRoads: suburb chunk ' + c + ' not marked', e);
          }
        }
      }
      return n;
    },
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


/* --- source-journey.js --- */
// Journey source of the map layer (plan section D, M2): the buildings of a
// journey's suburban and urban legs.
//
// Each such leg gets its own suburb or urban source (source-suburb.js,
// source-urban.js) in the leg's own frame: its node 0 is the leg's first node
// (the compiler starts every leg on a whole node, on the axis heading), its
// steers are the journey's from there on, and its plan seed names the leg, so
// two suburban legs do not repeat each other. This source moves node indices
// between the journey and the legs, keeps every leg's chunks inside the leg
// (none in its first chunk, none within `gapBefore` nodes of its end, an
// urban leg none past the cut where its lattice walk ends), and gives the map
// layer chunk ids on the journey's own chunk grid (the leg's first chunk
// index plus the local one; legs never share an id because their chunks stay
// apart).
//
// It offers the suburb source's interface (align once per leg as the engine
// reaches the leg, planTo, prune, gapAt, pavedAt, wanted, items,
// findBuilding, state), so the facade drives it as it drives one suburb.
// A live edit (WorldRoads journeyEdit) builds a new journey source for the
// edited legs and has it adopt the old one's chunks that end before the
// road it takes back (adopt), so the buildings round the car stay.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

/**
 * Journey source. opts: {
 *   seed        the journey's seed
 *   chunkNodes  nodes per chunk (SUBURB_CHUNK = URBAN_CHUNK)
 *   legs        [{ index, kind ('suburban' | 'urban'), node0, node1 (null on
 *               the last leg), cut (node of an urban leg's last corner, or
 *               null), walk (an urban leg's lattice walk) }]
 *   startOf(index, node0)  live node of a leg's first node, or null while
 *               the road has not reached it (a leg after a native rural
 *               leg, T2: its start is known only once the road joins it);
 *               default: node0
 *   steerAt(k), widthAt(k), outerAt(k)  over journey nodes
 *   onChunk(c, rec)  as the suburb source's, with journey node indices
 *   gapBefore   nodes before a leg's end without buildings
 * }
 */
function createJourneySource(opts) {
  const o = opts || {};
  const cn = o.chunkNodes;
  const gapBefore = o.gapBefore > 0 ? o.gapBefore : 0;
  const startOf = typeof o.startOf === 'function' ? o.startOf : (i, n) => n;
  const legs = o.legs.map((l) => {
    // Last local node a chunk may hold, or Infinity on an endless leg.
    let hi = l.node1 == null ? Infinity : l.node1 - gapBefore - l.node0;
    if (l.cut != null) hi = Math.min(hi, l.cut - l.node0);
    // The leg's first live node (its frame's node 0), or null.
    const start = () => {
      const n = startOf(l.index, l.node0);
      return typeof n === 'number' && isFinite(n) ? n : null;
    };
    const shift = (k) => k + start();
    const sub = {
      seed: String(o.seed) + '/leg' + l.index,
      steerAt: (k) => o.steerAt(k + start()),
      widthAt: (k) => o.widthAt(k + start()),
      outerAt: (k) => o.outerAt(k + start()),
      onChunk: (c, rec) => {
        if (!o.onChunk) return;
        o.onChunk(c, {
          buildings: rec.buildings.map((b) => ({ outer: b.outer, k1: shift(b.k1) })),
          paves: rec.paves,
          stub: rec.stub,
          k1: shift(rec.k1),
        });
      },
    };
    if (l.kind === 'urban') sub.walk = l.walk || null;
    const src = l.kind === 'urban' ? createUrbanSource(sub) : createSuburbSource(sub);
    return {
      index: l.index,
      kind: l.kind,
      hi,
      src,
      get n0() {
        return start();
      },
      get base() {
        const n = start();
        return n === null ? null : Math.floor(n / cn);
      },
    };
  });
  // Legs the road has reached (their start is known).
  const live = () => legs.filter((L) => L.n0 !== null);

  /** The leg whose chunk id `id` is, with its local chunk, or null. */
  function legOfId(id) {
    const ls = live();
    for (let i = ls.length - 1; i >= 0; i--) {
      const L = ls[i];
      if (id >= L.base + 1) return { L, c: id - L.base };
    }
    return null;
  }

  /** The leg holding journey node k inside its building window, or null. */
  function legAt(k) {
    const ls = live();
    for (let i = ls.length - 1; i >= 0; i--) {
      const L = ls[i];
      if (k >= L.n0) return k - L.n0 <= L.hi ? L : null;
    }
    return null;
  }

  return {
    kind: 'journey',
    chunkNodes: cn,
    version: legs.length ? legs[0].src.version : 0,
    seed: String(o.seed),
    align(node) {
      if (!node || !Number.isInteger(node.i)) return false;
      let any = false;
      for (const L of live()) {
        if (L.src.aligned()) {
          any = true;
          continue;
        }
        if (node.i < L.n0) continue;
        if (L.src.align({ i: node.i - L.n0, p: node.p, a: node.a })) any = true;
      }
      return any;
    },
    // Aligned when every leg the road has reached is placed: a leg ahead is
    // aligned from the first of its nodes the facade sees.
    aligned: () => false,
    // Some leg is placed: a node at or before the last one seen then means
    // the engine started the road over.
    started: () => legs.some((L) => L.src.aligned()),
    unalign() {
      for (const L of legs) L.src.unalign();
    },
    planTo(k, from) {
      let n = 0;
      for (const L of live()) {
        if (!L.src.aligned()) continue;
        const lk = Math.min(k - L.n0, L.hi);
        if (lk < cn) continue;
        n += L.src.planTo(lk, Math.max(cn, from - L.n0));
      }
      return n;
    },
    prune(k) {
      let n = 0;
      for (const L of live()) n += L.src.prune(k - L.n0);
      return n;
    },
    gapAt(side, k) {
      const L = legAt(Math.floor(k));
      return L ? L.src.gapAt(side, k - L.n0) : false;
    },
    pavedAt(x, z) {
      for (const L of legs) if (L.src.pavedAt(x, z)) return true;
      return false;
    },
    wanted(k, ahead, behind) {
      const out = [];
      for (const L of live()) {
        if (!L.src.aligned()) continue;
        const lk = k - L.n0;
        // Ahead no further than the leg's window, so no chunk past it is planned.
        const a = Math.min(ahead, L.hi - lk);
        if (lk + a < cn || lk - behind > L.hi + 80) continue;
        for (const c of L.src.wanted(lk, a, behind)) if (c >= 1) out.push(L.base + c);
      }
      return out;
    },
    items(id) {
      const r = legOfId(id);
      const rec = r && r.L.src.items(r.c);
      return rec ? { buildings: rec.buildings, streets: rec.streets, k1: rec.k1 + r.L.n0 } : null;
    },
    findBuilding(id) {
      for (const L of live()) {
        const f = L.src.findBuilding(id);
        if (f) return { b: f.b, c: L.base + f.c };
      }
      return null;
    },
    _legs: () => legs,
    /**
     * Take over the placement and chunks of an older journey source's legs
     * (same index, kind and start) that end before live node k. Returns the
     * chunks kept.
     */
    adopt(other, k) {
      const old = other && typeof other._legs === 'function' ? other._legs() : [];
      let n = 0;
      for (const L of legs) {
        const O = old.find((x) => x.index === L.index && x.kind === L.kind);
        if (!O || !O.src.aligned() || O.n0 === null || O.n0 !== L.n0) continue;
        n += L.src.adopt(O.src, k - L.n0);
      }
      return n;
    },
    hashes(from, to) {
      // The first building leg's chunk hashes, in its own frame.
      return legs.length ? legs[0].src.hashes(from, to) : [];
    },
    state() {
      const per = legs.map((L) => Object.assign({ leg: L.index, node0: L.n0 }, L.src.state()));
      let chunks = 0;
      let kept = 0;
      let streets = 0;
      let violations = 0;
      for (const s of per) {
        chunks += s.chunks;
        kept += s.buildings.kept;
        streets += s.streets.streets;
        violations += s.violations;
      }
      return {
        kind: 'journey',
        seed: String(o.seed),
        chunkNodes: cn,
        chunks,
        buildings: { kept },
        streets: { streets },
        legs: per,
        violations,
      };
    },
  };
}


/* --- build-buildings.js --- */
// Map layer of the scenery (worlds-plan.md §4.8): a suburban world's houses
// and cul-de-sacs (WP18) and an urban world's street wall, cross streets and
// paving (WP19), streamed along the road.
//
// A source sorts everything into chunks of 16 nodes and records for each the
// last node any of it is within range of (k1): a suburban or urban world's
// plan (source-suburb.js, source-urban.js) by the stretch of road it lines. A chunk is in range from `ahead` nodes before its first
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
// sample of its kind (a building, a ribbon piece, a sidewalk), waits for the
// next frame. Making a chunk's meshes is cut into steps too
// (WP26): one typed array each, then each mesh, by the measured time per
// float. A frame that still runs over SC_MAP_SLOW_MS is counted
// (stats.slow) and kept (stats.slowFrames) with what it spent its time on.
//
// Heights: the ground under each footprint (its lowest and highest point),
// read from the engine's near terrain or heightmap (the engine's height
// lookups cost about 7.5 µs each, most of an item's time).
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
/** Deepest a building's floor may stand under the ground at its uphill side (m). */
const SC_MAP_BURY = 2.5;
/** First estimate of an item's time per ground sample (ms); measured per kind from then on. */
const SC_MAP_SAMPLE_MS = 0.004;
/** First estimate of a finishing step's time per float copied (ms); measured from then on. */
const SC_MAP_FLOAT_MS = 0.00002;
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

// Longest step (m) between ribbon samples on relief: a 5 m chord across the
// near terrain's blend would sag ~0.1 m below the ground it crosses.
const SC_RELIEF_STEP = 2;

/**
 * The engine node `k` nodes along the road, walked from the car's node (or
 * the nearest built one), or null without a road.
 */
function scNodeAt(sc, k) {
  const road = sc.h && sc.h.roadState;
  let n = road && road.vehicleNode;
  const k0 = road && road.vehicleIndex;
  if (!n || !Number.isInteger(k0) || !Number.isInteger(k)) return null;
  for (let d = k - k0, steps = 0; d !== 0 && steps < 4000; steps++) {
    const next = d > 0 ? n.next : n.prev;
    if (!next) break;
    n = next;
    d += d > 0 ? -1 : 1;
  }
  return n;
}

/**
 * Both edges of a ribbon ([x, z, arc] triples) with every step split to at
 * most `step` metres, pair by pair, so the edges keep matching samples.
 * Edges of different lengths are returned as they are.
 */
function scDensifyEdges(left, right, step) {
  if (!left || !right || left.length !== right.length || left.length < 6) return { left, right };
  const L = [];
  const R = [];
  for (let i = 0; i + 3 < left.length; i += 3) {
    const dl = Math.hypot(left[i + 3] - left[i], left[i + 4] - left[i + 1]);
    const dr = Math.hypot(right[i + 3] - right[i], right[i + 4] - right[i + 1]);
    const m = Math.max(1, Math.ceil(Math.max(dl, dr) / step));
    for (let q = 0; q < m; q++) {
      const t = q / m;
      for (let c = 0; c < 3; c++) {
        L.push(left[i + c] + (left[i + 3 + c] - left[i + c]) * t);
        R.push(right[i + c] + (right[i + 3 + c] - right[i + c]) * t);
      }
    }
  }
  const e = left.length - 3;
  L.push(left[e], left[e + 1], left[e + 2]);
  R.push(right[e], right[e + 1], right[e + 2]);
  return { left: L, right: R };
}

class ScMapLayer {
  /**
   * source: createSuburbSource's, createUrbanSource's or createJourneySource's
   * result: { chunkNodes,
   * wanted(k, ahead, behind) -> [c], items(c) -> { buildings, streets, k1 }
   * or null, findBuilding(id) -> { b, c } or null, state() }.
   */
  constructor(source) {
    this.src = source;
    this.cn = source.chunkNodes;
    // A synthetic town on hills (suburban, urban: relief ladders): ground is
    // asked road-aware from a node of the chunk, and ribbons are densified.
    this.relief = !!source.relief;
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
    this.msPerSample = { b: SC_MAP_SAMPLE_MS, p: SC_MAP_SAMPLE_MS, w: SC_MAP_SAMPLE_MS };
    this.msPerFloat = SC_MAP_FLOAT_MS;
    this.stats = { warmAt: null, builds: 0, disposed: 0, jobs: 0, frames: 0, maxFrameMs: 0, maxFrame: null, maxItemMs: 0, maxItem: null, maxFinishMs: 0, lastFrameMs: 0, totalMs: 0, warmMs: 0, warmFrames: 0, slow: 0, slowFrames: [] };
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

  /**
   * Ground height at (x, z): the engine's terrain, else `fallback`. With an
   * anchor node (relief), ground the near grid has not built yet is the
   * height it will have there (the engine's road blend, sc.h.groundAt).
   */
  _heightFn(sc, fallback, anchor) {
    const g = scGroundSampler(sc.h && sc.h.world);
    const world = sc.h && sc.h.world;
    const ga = anchor && sc.h && typeof sc.h.groundAt === 'function' ? sc.h.groundAt : null;
    if (ga) {
      return (x, z) => {
        try {
          if (world && typeof world.getNearGridHeightAt === 'function') {
            const h = world.getNearGridHeightAt(x, z);
            if (typeof h === 'number' && isFinite(h) && h !== 0) return h;
          }
          const h = ga(x, z, anchor);
          if (typeof h === 'number' && isFinite(h)) return h;
        } catch (_e) {
          /* fall through to the terrain */
        }
        const h = g(x, z);
        return typeof h === 'number' && isFinite(h) ? h : fallback;
      };
    }
    return (x, z) => {
      const h = g(x, z);
      return typeof h === 'number' && isFinite(h) ? h : fallback;
    };
  }

  /** Chunks the car at node k needs: [c], nearest first. */
  _wanted(k) {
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
    const tSrc = t0;
    const wanted = this._wanted(k);
    const want = new Set(wanted);
    this.range = wanted.length ? [Math.min.apply(null, wanted), Math.max.apply(null, wanted)] : null;
    const tWanted = scNowMs();
    // Disposing a chunk frees GPU buffers and textures: one a frame (WP26).
    let drops = 0;
    for (const [c, rec] of this.chunks) {
      if (!want.has(c)) {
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
        if (c === undefined) break;
        this.job = this._startJob(sc, c, yRef);
      }
      worked = true;
      if (this._runJob(sc, this.job, t0, budget, frame)) this.job = null;
    }
    const wasWarm = this.warm;
    if (this.warm && !this.job && wanted.every((c) => this.chunks.has(c))) {
      this.warm = false;
      this.stats.warmMs = Math.round(this.stats.totalMs + (scNowMs() - t0));
      // When (the page's clock, ms) the first range was up: load time (WP26).
      this.stats.warmAt = Math.round(scNowMs());
    }
    const dt = scNowMs() - t0;
    if (wasWarm) this.stats.warmFrames += 1;
    else if (dt > SC_MAP_SLOW_MS) {
      // Every frame counts here, whether it built or only dropped chunks.
      const r = (x) => Math.round(x * 100) / 100;
      this.stats.slow += 1;
      this.stats.slowFrames.push({
        ms: r(dt),
        source: r(tSrc - t0),
        wanted: r(tWanted - tSrc),
        drop: r(tDrop - tWanted),
        drops: drops,
        finish: r(frame.finishMs),
        // Measured work (items), and the time no part of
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

  _startJob(sc, c, yRef) {
    const rec = this.src.items(c) || { buildings: [], streets: [], k1: c * this.cn };
    // Items: [type, building or street, part, cost]. A street is one item per
    // ribbon piece and one per sidewalk, so no item is long; cost counts the
    // ground samples, which take most of an item's time.
    const items = [];
    for (const b of rec.buildings) items.push(['b', b, 0, b.outer.length / 2]);
    for (const st of rec.streets) {
      st.pieces.forEach((p, j) => items.push(['p', st, j, (p.left.length + p.right.length) / 3]));
      st.walks.forEach((w, j) => items.push(['w', st, j, (w.left.length + w.right.length) / 3]));
    }
    // Origin: the first member's first point, rounded (float precision). An
    // urban chunk's paving is a street of sidewalks only (no pieces).
    let ox = 0;
    let oz = 0;
    if (rec.buildings.length) {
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
      heightAt: this._heightFn(sc, yRef, this.relief ? scNodeAt(sc, Number.isInteger(rec.k1) ? rec.k1 : c * this.cn) : null),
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
      const kind = type === 'b' || type === 'w' ? type : 'p';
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
        // On a slope the floor stands halfway up the footprint, its uphill
        // side in the ground by at most SC_MAP_BURY, and the plinth runs down
        // to the lowest point: a house steps into the hill instead of
        // standing on its highest corner over a storey-high bare wall.
        // Level ground (hi = lo) is unchanged.
        const base = Math.max((hi + lo) / 2, hi - SC_MAP_BURY);
        job.tris.buildings += mkBuildingArrays(job.out, b, { base, low: lo }, job.opts);
      } else {
        const st = it;
        let part = type === 'p' ? st.pieces[j] : st.walks[j];
        const at = (x, z) => job.heightAt(x, z) + SC_STREET_LIFT;
        if (this.relief && part) part = Object.assign({}, part, scDensifyEdges(part.left, part.right, SC_RELIEF_STEP));
        if (type === 'p') job.tris.streets += mkStreetArrays(job.road, { ...st, pieces: [part] }, at, job.opts);
        // A street may set its kerb height (an urban world's paving up to the facades).
        else job.tris.walks += mkWalkArrays(job.out, { ...st, walks: [part] }, at, job.opts, typeof st.kerb === 'number' ? st.kerb : MK_LIMITS.sideKerb);
      }
      const now = scNowMs();
      const dt = now - ti;
      if (cost > 0) this.msPerSample[kind] = 0.7 * this.msPerSample[kind] + 0.3 * (dt / cost);
      const label = type + ':' + it.id + (type === 'b' ? '' : '.' + j);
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
    const rec = { c: job.c, meshes: [], geometries: [], triangles: 0, vertices: 0, tris: job.tris, buildings: job.buildings, streets: job.streets, windows: job.opts.windows };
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
    steps.push([0, () => {
      this.chunks.set(job.c, rec);
      this.stats.builds += 1;
    }]);
    return steps;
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
    this.chunks.delete(c);
    this.stats.disposed += 1;
  }

  clear() {
    for (const [c, rec] of Array.from(this.chunks)) this._drop(c, rec);
    this.job = null;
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
      building: this.job ? { c: this.job.c, done: this.job.pos, of: this.job.items.length } : null,
      warm: this.warm,
      atlas: !!this.atlas,
      night: Math.round(this.night * 100) / 100,
      sun: this.sun ? Math.round(this.sun.intensity * 1000) / 1000 : null,
      stats: Object.assign({}, this.stats, { totalMs: Math.round(this.stats.totalMs), slowFrames: this.stats.slowFrames.slice() }),
    });
  }

  /**
   * Debug: the planned building with id `id` (world frame, metres) and,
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
// A suburban world (WP18) adds the map layer (build-buildings.js) over its
// suburb source (source-suburb.js): houses and cul-de-sacs, streamed in
// their own chunks against a time budget every frame; an urban world (WP19)
// its street wall and cross streets. Where a cul-de-sac or a cross street
// meets the road, its mouth cuts a gap into the kerb and sidewalk on that
// side (the frames' gapL / gapR).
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
   * opts.map: the map layer's source (a suburban or urban world's suburb
   * source; see build-buildings.js), or null.
   */
  constructor(opts) {
    const o = opts || {};
    this.mapSource = o.map || null;
    this.mapLayer = this.mapSource ? new ScMapLayer(this.mapSource) : null;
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
   * suburban or urban world a frame whose segment is a cul-de-sac's or cross
   * street's mouth also has gapL / gapR (kits.js).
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
      // Suburban and urban worlds: buildings that come closer to the road than
      // the clearance rule allows (0 when the plan holds; none elsewhere).
      violations: map ? map.violations : 0,
      map: map,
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

  /** Map-layer chunks for tests and debugging (empty without a map layer). */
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
 * (_pavedAt); a cul-de-sac's mouth cuts the kerb like a side
 * street. A chunk's content does not depend on where the road lies or which
 * chunk was planned first: scenery.hashes(from, to) is the same after a
 * reload and in Node.
 *
 * Urban worlds (WP19) work the same way: the road walks a lattice of blocks
 * (synth/urban.js), and the urban plan (packages/world-plan/src/urban/
 * plan.js, scenery/source-urban.js) lines it with a street wall, chamfered
 * corner buildings, cross streets and paving up to the facades.
 *
 * Journeys (plan section D, M2). A journey is one road through several
 * scenes, compiled from the seed (packages/world-plan/src/journey/plan.js):
 * its steers come from the journey's corridor, its lane and decoration
 * tables are composed per leg (adoptJourney: a slower leg's lanes and limit
 * begin JOURNEY_SLOW_LEAD nodes early; a short stretch of native roadside
 * stands at every boundary), each leg stands on its kind's relief ladder,
 * blended across boundaries in the engine's heightmap (journeyTerrain,
 * WR_heightmap), and suburban and urban legs plan their buildings through a
 * composite of per-leg sources (scenery/source-journey.js). journey()
 * describes the plan and the leg under the car; the 'leg' event fires when
 * the car enters another leg.
 *
 * The world is read once per page load. `set()` stores the intent for the next
 * load and `apply()` reloads, the same model as `LaneRoads` and the seed.
 *
 * Traffic hand (WP11). The rural road and every guided world by default keep
 * left-hand traffic. A highway or test world may set `hand: 'right'` (spec
 * suffix `;hand:right`): lane positions stay measured toward the ego's side of
 * the road, and the engine, traffic, metrics and the highway kit turn them to
 * the driver's right instead of the left (_hand()).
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
 *   WorldRoads.list()             -> { kinds, hands, terrains, ladders,
 *                                    decoProfiles, journey, tests }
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
 *                                    (and a suburban or urban world's building
 *                                    footprints)
 *   WorldRoads.live()             -> { attached, vehicleIndex, routeEndNode,
 *                                      routeEnded, steerErrors,
 *                                      firstSteerError, clearCells,
 *                                      builtCells }
 *   WorldRoads.error()            -> why ?world= was rejected, or null
 *   WorldRoads.progressSuffix(c?) -> saved-progress key suffix of the stored
 *                                    world (or of config c)
 *   WorldRoads.on(type, fn)       -> 'attach' | 'routeEnd' | 'reset' |
 *                                    'steerError' (first one per load) |
 *                                    'terrain' (road complexity picked
 *                                    another relief rung: { ladder, level }) |
 *                                    'leg' (the car entered another journey
 *                                    leg: { index, kind, node, from }) |
 *                                    'journeyEdit' (a live edit is on the
 *                                    road); returns an unsubscribe function
 *   WorldRoads.journey()          -> a journey's plan for the running seed: {
 *                                    spec, seed, version, legs [{ index, kind,
 *                                    node0, node1, u0, u1, length, draws,
 *                                    forced }], boundaries, leg (index under
 *                                    the car, or null), stats, runtime (rural
 *                                    legs: segments, starts, stats) }, or null
 *   WorldRoads.journeyLeg()       -> { index, kind } of the leg under the car
 *                                    on a journey, else null
 *   WorldRoads.scenery            -> the scenery layer (WP8: kerbs and
 *                                    sidewalks of kerbed zones; WP10: the
 *                                    highway kit of motorway zones; WP18: a
 *                                    suburban world's houses and
 *                                    cul-de-sacs; WP19: an urban world's
 *                                    street wall and cross streets; streamed
 *                                    along the road): state() (with
 *                                    `violations` and a `map` section in
 *                                    suburban and urban worlds),
 *                                    enabled(on?), features(from, to)
 *                                    (overpasses, gantries and noise walls by
 *                                    node), hashes(from, to) (a suburban or
 *                                    urban world's chunk hashes), testBox({ ahead,
 *                                    side, size, offset }), clearTestBox()
 *
 * Query parameters (persisted like ?seed=):
 *   ?world=rural | highway | suburban | urban | journey:<legs> |
 *          test:<name> | test:seg:<count>x<steer>,...; a highway, suburban,
 *          urban, journey or test spec optionally ending in ;hand:right
 *          (right-hand traffic)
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
 *   _builtAt(x, z)    a suburban world's house or cul-de-sac (an urban
 *                     world's building or cross street) stands in the 10 m
 *                     cell of world (x, z) or next to it: no near tree there
 *                     either
 *   _paves()          boolean, constant for the page: the world has paving
 *                     off the road (a suburban world's cul-de-sacs, an urban
 *                     world's cross streets)
 *   _pavedAt(x, z)    world (x, z) lies on, or within a grass blade's reach
 *                     of, that paving: no grass there
 *   _apron(k, w)      metres beyond the engine's verge where the terrain is
 *                     held at road level at node k of half-width w (the
 *                     pavement of its kit, or the highway kit's cross-section,
 *                     plus a margin), 0 where the engine's verge stays
 *   _walls(k, w)      { left, right } collision walls of node k of half-width
 *                     w, metres from the centre line on the driver's left and
 *                     right (the highway kit's guardrail and median barrier,
 *                     swapped in right-hand traffic), or null for none
 *   _terrain(level)   fresh { heightmap, roadWidth, smoothWindow } replacing
 *                     the topography's, or null to keep it (Hills scene
 *                     only). level is the topography name the scene uses
 *                     (road complexity): a kind with a relief ladder answers
 *                     that level's rung and records it (a 'terrain' event
 *                     when it changes)
 *   _suffix()         saved-progress suffix of the active world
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
 *   _gateOn(), _gate(k, tail, back), _floor()  a journey's rural legs: who
 *                     steers node k (the engine's own generator or the plan)
 *                     and the node the engine may not retract past
 *   _retractWant(), _retractDone(res)  a live journey edit's cut: the node
 *                     to take the road back to (NaN: none), and the
 *                     engine's answer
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
  if (generator.kind === 'journey') {
    // A journey: its legs compiled for the seed, one corridor over them all.
    const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    const plan = compileJourney(seed, 'journey:' + generator.journey, null);
    const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    return { kind: 'journey', version: generator.version, seed: seed, source: source, feature: null, profile: plan.profile, corridor: plan.corridor, rules: JOURNEY_RULES, journey: plan, ms: Math.round((t1 - t0) * 10) / 10 };
  }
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

/** Resolve the world for this page: ?world= (persisted) or the stored one. */
function bootWorld(store) {
  const qs = readWorldQuery();
  const spec = qs ? qs.get('world') : null;
  const poseText = qs ? qs.get('worldPose') : null;
  let error = null;
  if (qs && qs.get('worldSpike') != null) {
    console.warn('WorldRoads: ?worldSpike= was replaced by ?world=test:<name>; ignored');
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
      console.warn('WorldRoads: ?world=' + spec + ' rejected (' + res.code + ': ' + res.message + '); keeping the stored world');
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
 * After the stored world changes, drop ?world= / &worldPose= from the
 * address bar. They were persisted at boot, so nothing is lost, and leaving
 * them would make the next reload (apply(), content map.apply()) re-select
 * the old world.
 */
function dropWorldQuery() {
  try {
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    const url = new URL(window.location.href);
    const names = ['world', 'worldPose'];
    if (!names.some((n) => url.searchParams.has(n))) return;
    for (const n of names) url.searchParams.delete(n);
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

// Nodes of the active steer table, or null (rural or an endless synthetic world).
let worldTableNodes = worldActive.guided && worldActive.table ? worldActive.table.length : null;

/** Whether a world stamps its own lanes / decorates its roadside. */
function worldOwnLanes(world) {
  return !!(world && world.guided && world.lanes);
}
function worldOwnDeco(world) {
  return !!(world && world.guided && world.deco);
}

// Steer source of a synthetic world: built for the seed the engine names when
// it starts a road (_engineBegin), or for the seed read at load until then.
const worldBootSeed = readEngineSeed();
let worldSynth = null;

function synthActive() {
  if (!worldActive.generator) return null;
  if (!worldSynth) {
    worldSynth = buildSynth(worldActive.generator, worldBootSeed || worldActive.generator.kind, worldBootSeed ? 'storage' : 'default');
    if (worldSynth.journey) adoptJourney(worldSynth);
  }
  return worldSynth;
}

// --- Journeys (plan section D, M2) ---------------------------------------------
const WORLD_JOURNEY = !!(worldActive.generator && worldActive.generator.kind === 'journey');
// Every journey runs the runtime (journey/runtime.js): on native rural legs
// (T2) the engine's generator drives, and the runtime joins its road to the
// plan, deciding who steers each node and mapping live nodes onto plan nodes
// for every table; on guided legs it serves the plan's steers as they are.
// (A live edit may add a rural leg to any journey.)
let worldJourneyRt = null;
// Nodes of native roadside before and after every boundary: the kits end
// and start there, and the rural verge reads as the edge of town.
const JOURNEY_GAP_BEFORE = 15;
const JOURNEY_GAP_AFTER = 5;
// A slower leg's lanes and limit begin this many nodes before its boundary,
// so the car has slowed down when the scene changes (a faster leg's begin at
// its boundary).
const JOURNEY_SLOW_LEAD = 30;
// Metres over which two legs' relief blends at least, inside the leg that
// holds the longer band (at most half its length along the axis), longer
// where the rungs' base levels differ: their step adds at most
// JOURNEY_BAND_GRADE to the grade.
const JOURNEY_BAND = 600;
const JOURNEY_BAND_GRADE = 0.015;
// What the engine's heightmap reads while it blends (WR_heightmap): the rungs
// the relief has used (profiles: heightmap parameters, names: rung names;
// append-only, the engine builds a heightmap for each as it is first asked),
// the first leg's index into them and the bands, updated in place when the
// seed changes or a live edit changes the legs ahead. origin is node 0's
// pose ({ x, z, a, cx, cz }), set when the engine starts the road; null
// until then (the relief of the first leg only).
const worldJourneyLive = { first: 0, bands: [], origin: null, profiles: [], names: [] };
// The rungs behind worldJourneyLive.names (full terrain profiles), and the
// level the bands were laid out for (null: not yet).
const worldJourneyRungs = [];
let worldJourneyBandsLevel = null;
// The leg under the car (index), or -1 before the car is placed.
let worldJourneyLeg = -1;

// Live edits (journeyEdit, plan section D): the engine has built the road
// some 20 km ahead, so an edit takes it back to a node k past everything
// built from it (the engine's retract floor plus JOURNEY_EDIT_MARGIN) and
// builds the edited legs from there. The road up to k stays; a leg's lane
// and roadside stamps change JOURNEY_EDIT_LEAD nodes before its end, so the
// edit is checked from that many nodes past k. Edits live in the page only:
// a reload drives the journey as configured.
const JOURNEY_EDIT_MARGIN = 10;
const JOURNEY_EDIT_LEAD = 35;
// A cut refused (a bridge at k, or a floor that moved past it) is asked
// again this many nodes further on, at most this many times.
const JOURNEY_EDIT_STEP = 30;
const JOURNEY_EDIT_TRIES = 8;
// Metres of terrain the engine may have built round the road it keeps: a
// relief band after an edit starts past them.
const JOURNEY_EDIT_PAD = 300;
// The edit waiting for its cut ({ input, k, r, tries, t }), and those applied.
let worldJourneyEdit = null;
const worldJourneyEdits = [];

/** Leg kind tables of the active journey (registry WORLD_JOURNEY_LEGS). */
function journeyKind(kind) {
  return worldActive.journey && worldActive.journey.kinds[kind];
}

/**
 * Compose a compiled journey's lane and decoration tables (they depend on
 * the seed: leg lengths in nodes) and make them the active world's.
 */
function adoptJourney(syn) {
  journeyTables(syn.journey);
  journeyBands(worldTerrainLevel);
  worldJourneyRt = createJourneyRuntime(syn.journey);
  if (worldJourneyLive.origin) worldJourneyRt.reset(worldJourneyLive.origin);
  worldJourneyEdit = null;
  worldJourneyEdits.length = 0;
}

/** The lane and decoration tables of a compiled journey, made the active world's. */
function journeyTables(plan) {
  const legs = plan.legs;
  const lanes = [];
  const deco = [];
  let laneAt = 0;
  let decoNext = 0;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const def = journeyKind(leg.kind);
    const next = i + 1 < legs.length ? legs[i + 1] : null;
    const lane = def.lanes[0][1];
    if (!next) {
      lanes.push([1, Object.assign({}, lane)]);
      deco.push([1, def.deco]);
      break;
    }
    const nextLane = journeyKind(next.kind).lanes[0][1];
    const end = leg.node1;
    const laneEnd = Math.max(laneAt + 1, nextLane.vmax < lane.vmax ? end - JOURNEY_SLOW_LEAD : end);
    lanes.push([laneEnd - laneAt, Object.assign({}, lane)]);
    laneAt = laneEnd;
    const decoEnd = Math.max(decoNext + 1, end - JOURNEY_GAP_BEFORE);
    deco.push([decoEnd - decoNext, def.deco]);
    deco.push([Math.max(1, end + JOURNEY_GAP_AFTER - decoEnd), 'rural']);
    decoNext = Math.max(decoEnd + 1, end + JOURNEY_GAP_AFTER);
  }
  worldActive.lanes = lanes;
  worldActive.stamps = compileStamps(lanes, 3);
  worldActive.deco = deco;
  worldActive.decoCompiled = compileDeco(deco);
}

/** Plan node of live node k: the same node, unless rural legs shift it. */
function journeyPlanNode(k) {
  return worldJourneyRt && k >= 0 ? worldJourneyRt.map(k).p : k;
}

/**
 * The road complexity a leg stands on: its own (`urban:hard@1km`), else
 * `level` (the scene's; the default level when null).
 */
function journeyLegLevel(l, level) {
  const own = l.own !== undefined ? (l.own ? l.level : null) : l.level || null;
  return own || level;
}

/** The relief rung of every leg at `level` (the default level when null). */
function journeyRungs(level) {
  const plan = worldSynth && worldSynth.journey;
  const legs = plan ? plan.legs : worldActive.journey.legs;
  return legs.map((l) => terrainRung(journeyKind(l.kind).ladder, journeyLegLevel(l, level)));
}

/** Index of a rung in worldJourneyLive.profiles (added when new). */
function journeyProfile(r) {
  const live = worldJourneyLive;
  let j = live.names.indexOf(r.name);
  if (j < 0) {
    live.names.push(r.name);
    live.profiles.push(Object.assign({}, r.heightmap));
    worldJourneyRungs.push(r);
    j = live.names.length - 1;
  }
  return j;
}

/** Metres a band between two rungs takes: JOURNEY_BAND, longer for a step in base level. */
function journeyBandWant(r0, r1) {
  return Math.max(JOURNEY_BAND, Math.abs(r1.heightmap.heightOffset - r0.heightmap.heightOffset) / JOURNEY_BAND_GRADE);
}

/**
 * Bands where the relief of two legs blends, into worldJourneyLive: one per
 * boundary between legs on different rungs, smoothstepped over JOURNEY_BAND
 * metres of the axis on the wilder leg's side. Returns the distinct
 * profiles (the first leg's first).
 */
function journeyBands(level, keep) {
  // A new road (another seed or level: the engine builds a new heightmap)
  // starts the list of rungs over; a live edit only adds to it.
  if (!keep) {
    worldJourneyLive.profiles.length = 0;
    worldJourneyLive.names.length = 0;
    worldJourneyRungs.length = 0;
  }
  const rungs = journeyRungs(level);
  const idx = rungs.map(journeyProfile);
  // A live edit keeps the bands of the road it keeps (keep: { bands, lock,
  // uBuilt }): every band of a boundary before the lock leg's end, and the
  // band of its end when it started on ground already built (uBuilt) and
  // still leads to the next leg's rung. The bands after them follow the
  // edited legs, none of them on built ground, each after the last.
  const bands = keep
    ? keep.bands.filter((b) => b.b < keep.lock || (b.b === keep.lock && b.a < keep.uBuilt && b.to === idx[keep.lock + 1]))
    : [];
  let end = -Infinity;
  let cur = idx[0];
  let start = 0;
  for (const b of bands) {
    end = Math.max(end, b.a + b.len);
    cur = b.to;
    start = Math.max(start, b.b + 1);
  }
  if (keep) start = Math.max(start, keep.lock);
  const plan = worldSynth && worldSynth.journey;
  const floor = keep ? keep.uBuilt : -Infinity;
  const push = (a, len, to, b) => {
    a = Math.max(a, end, floor);
    bands.push({ a: a, len: len, from: cur, to: to, b: b });
    end = a + len;
    cur = to;
  };
  // After kept bands the relief may stand on a rung other than its leg's:
  // one band (at once) brings it back.
  if (plan && cur !== idx[start]) push(-Infinity, journeyBandWant(worldJourneyRungs[cur], rungs[start]), idx[start], start - 1);
  if (plan) {
    const legs = plan.legs;
    for (let i = start; i + 1 < legs.length; i++) {
      if (cur === idx[i + 1]) continue;
      const U = legs[i].u1;
      // Long enough that the step between the rungs' base levels adds at
      // most JOURNEY_BAND_GRADE, and at most half the hosting leg.
      const want = journeyBandWant(worldJourneyRungs[cur], rungs[i + 1]);
      const h0 = worldJourneyRungs[cur].heightmap;
      const h1 = rungs[i + 1].heightmap;
      const spanOf = (l) => (l.u1 == null ? Infinity : l.u1 - l.u0);
      const lenPrev = Math.min(want, spanOf(legs[i]) / 2);
      const lenNext = Math.min(want, spanOf(legs[i + 1]) / 2);
      // The leg that holds the longer band hosts it; on a tie the wilder one.
      // A rural leg always hosts it: the native relief has water and steep
      // ground, which a guided road would drive through.
      const ruralPrev = legs[i].kind === 'rural';
      const ruralNext = legs[i + 1].kind === 'rural';
      // (After a live edit push() starts no band on built ground: there the
      // relief stays as it was, and past it the road is the edited journey's.)
      const next = ruralNext !== ruralPrev ? ruralNext : lenNext > lenPrev || (lenNext === lenPrev && h1.heightScale >= h0.heightScale);
      const len = Math.max(1, next ? lenNext : lenPrev);
      push(next ? U : U - len, len, idx[i + 1], i);
    }
  }
  worldJourneyLive.first = idx[0];
  worldJourneyLive.bands = bands;
  worldJourneyBandsLevel = level;
  return idx;
}

/**
 * Terrain of a journey at `level`: the first leg's rung (the engine builds
 * its base heightmap from it) with `journey`, what WR_heightmap needs to
 * blend in the other legs' rungs: their heightmap parameters, the axis
 * (node 0's pose, the compiler's origin) and the live bands.
 */
function journeyTerrain(level) {
  // The bands stay as laid out (a live edit keeps the built ones) until the
  // level changes, which rebuilds the whole road.
  if (worldJourneyBandsLevel !== level || !worldJourneyRungs.length) journeyBands(level);
  const base = worldJourneyRungs[worldJourneyLive.first];
  if (!base) return null;
  const used = journeyRungs(level);
  return Object.assign({}, base, {
    name: 'journey:' + base.level,
    label: 'Journey (' + base.label + ')',
    ladder: 'journey',
    ceiling: Math.max.apply(null, used.map((p) => p.ceiling)),
    journey: {
      origin: { x: 0, z: 0, a: Math.PI / 2 },
      profiles: worldJourneyLive.profiles.map((p) => Object.assign({}, p)),
      names: worldJourneyLive.names.slice(),
      live: worldJourneyLive,
    },
  });
}

/** Index of the journey leg holding node k (the last leg runs on). */
function journeyLegOf(k) {
  const plan = worldSynth && worldSynth.journey;
  if (!plan || !(k >= 0)) return -1;
  if (worldJourneyRt) return worldJourneyRt.map(k).leg;
  const legs = plan.legs;
  for (let i = legs.length - 1; i > 0; i--) if (k >= legs[i].node0) return i;
  return 0;
}

function describeJourney() {
  if (!WORLD_JOURNEY) return null;
  const s = synthActive();
  const plan = s.journey;
  return {
    spec: plan.spec,
    seed: plan.seed,
    seedSource: s.source,
    version: plan.version,
    ms: s.ms,
    legs: plan.legs.map((l) => ({
      index: l.index,
      kind: l.kind,
      node0: l.node0,
      node1: l.node1,
      u0: Math.round(l.u0 * 100) / 100,
      u1: l.u1 == null ? null : Math.round(l.u1 * 100) / 100,
      length: l.length,
      roadMetres: l.s1 == null ? null : l.s1 - l.s0,
      draws: l.draws,
      forced: l.forced,
    })),
    boundaries: plan.boundaries.map((u) => Math.round(u * 100) / 100),
    bands: worldJourneyLive.bands.map((b) => ({ a: Math.round(b.a), len: Math.round(b.len), from: b.from, to: b.to })),
    leg: worldJourneyLeg >= 0 ? worldJourneyLeg : null,
    stats: Object.assign({}, plan.stats),
    // Rural legs (T2): the live road's stretches and where each leg began.
    runtime: worldJourneyRt
      ? { segments: worldJourneyRt.segments(), starts: plan.legs.map((l, i) => worldJourneyRt.legStart(i)), stats: worldJourneyRt.stats() }
      : null,
  };
}

/** Road complexity a journey leg stands on (its own, else the scene's). */
function journeyLevelOf(l) {
  const r = terrainRung(journeyKind(l.kind).ladder, journeyLegLevel(l, worldTerrainLevel));
  return r ? r.level : l.level || null;
}

/** The engine's road nodes from live node k back to node `from` (calls fn(node)). */
function journeyWalk(k, from, fn) {
  const road = worldHandles && worldHandles.roadState;
  let n = road && road.tail;
  while (n && n.i > k) n = n.prev;
  while (n && n.i >= from) {
    if (n.p) fn(n);
    n = n.prev;
  }
}

/** Farthest axis distance the live road reaches from node `from` to k. */
function journeyUMax(from, k) {
  let u = -Infinity;
  journeyWalk(k, from, (n) => {
    const v = worldJourneyRt.uOf(n.p.x, n.p.z);
    if (v > u) u = v;
  });
  return u;
}

/** A journey edit's legs from the API: [{ kind, level, length }] or a spec text after the lock leg. */
function journeyEditInput(input) {
  const o = input && typeof input === 'object' ? input : null;
  if (!o) return { error: 'journeyEdit takes { legs, length }' };
  let legs = o.legs;
  if (typeof legs === 'string') {
    const t = legs.trim();
    legs = t ? t.split('>').map((x) => {
      const m = /^\s*([a-z]+)(?::([a-z]+))?(?:@\s*([0-9.]+)\s*(km|m)?)?\s*$/i.exec(x);
      if (!m) return { kind: x.trim() };
      return { kind: m[1].toLowerCase(), level: m[2] ? m[2].toLowerCase() : null, length: m[3] ? Number(m[3]) * (m[4] && m[4].toLowerCase() === 'm' ? 1 : 1000) : null };
    }) : [];
  }
  if (legs === undefined) legs = null;
  if (legs !== null && !Array.isArray(legs)) return { error: 'journeyEdit: legs is a list of { kind, level, length }' };
  const out = { legs: legs, length: o.length };
  if (o.length !== undefined && o.length !== null && !(typeof o.length === 'number' && isFinite(o.length) && o.length > 0)) {
    return { error: 'journeyEdit: length is metres (> 0) or null (endless)' };
  }
  return out;
}

/** Where an edit asked now would start: { k (live node), p (plan node), uMin, fixed, info }. */
function journeyEditPoint(k) {
  const plan = worldSynth.journey;
  const rt = worldJourneyRt;
  const m = rt.map(k);
  const p = m.p + JOURNEY_EDIT_LEAD;
  const lock = journeyLegAt(plan, p * STEP);
  // A rural lock leg: its boundary past what its live road has reached.
  let uMin;
  let fixed = false;
  if (lock === m.leg && !plan.legs[lock].guided) {
    const start = rt.legStart(lock);
    uMin = journeyUMax(start == null ? 0 : start, k) + JOURNEY_EDIT_LEAD * STEP;
    fixed = rt.fixedAt(k);
  }
  return { k: k, p: p, uMin: uMin, fixed: fixed, info: journeyEditInfo(plan, p, uMin, null) };
}

/** Check an edit at live node k: editJourney's answer. */
function journeyEditAt(e, k) {
  const pt = journeyEditPoint(k);
  const plan = worldSynth.journey;
  const L = plan.legs[pt.info.lockLeg];
  // Without legs the lock leg ends the journey (endless); without a length it keeps its own.
  const legs = e.legs === null ? plan.legs.slice(pt.info.lockLeg + 1).map((l) => ({ kind: l.kind, level: l.own ? l.level : null, length: l.length })) : e.legs;
  let length = e.length;
  if (length === undefined && legs.length && L.endless) length = pt.info.minLength;
  return editJourney(plan, { lock: pt.p, uMin: pt.uMin, length: length, fixed: pt.fixed, legs: legs }, null);
}

function journeyEdit(input) {
  const fail = (code, message, extra) => Object.assign({ ok: false, code: code, message: message }, extra || {});
  if (!WORLD_JOURNEY || !worldActive.guided) return fail('no_journey', 'the running world is not a journey');
  const syn = synthActive();
  const floor = worldHandles && typeof worldHandles.retractFloor === 'function' ? worldHandles.retractFloor() : Infinity;
  if (!syn || !syn.journey || !worldJourneyRt || !isFinite(floor)) return fail('not_ready', 'the journey has not started yet');
  if (worldJourneyEdit) return fail('edit_pending', 'an edit is still being applied');
  const e = journeyEditInput(input);
  if (e.error) return fail('bad_edit', e.error);
  const k = Math.floor(floor) + JOURNEY_EDIT_MARGIN;
  const r = journeyEditAt(e, k);
  if (!r.ok) return Object.assign({ editable: journeyEditable() }, r);
  worldJourneyEdit = { input: e, k: k, r: r, tries: 0 };
  return { ok: true, pending: true, spec: r.spec, leg: r.lockLeg, node: k };
}

/** The engine's answer to a cut (WR_retractNow): apply the edit, ask again further on, or give up. */
function journeyRetracted(res) {
  const e = worldJourneyEdit;
  if (!e) return;
  if (!res.ok) {
    if (e.tries < JOURNEY_EDIT_TRIES) {
      e.tries += 1;
      const k = Math.max(e.k + (res.bridge ? JOURNEY_EDIT_STEP : 0), isFinite(res.floor) ? Math.floor(res.floor) + JOURNEY_EDIT_MARGIN : -Infinity);
      const r = journeyEditAt(e.input, k);
      if (r.ok) {
        e.k = k;
        e.r = r;
        return;
      }
      worldJourneyEdit = null;
      emitWorld('journeyEdit', { ok: false, code: r.code, message: r.message });
      return;
    }
    worldJourneyEdit = null;
    emitWorld('journeyEdit', { ok: false, code: 'not_applied', message: 'the engine could not take its road back (' + (res.bridge ? 'a bridge' : res.error || 'the car moved on') + ')' });
    return;
  }
  try {
    journeyApply(e, typeof res.k === 'number' && isFinite(res.k) ? res.k : e.k, res.cut || 0);
  } catch (err) {
    console.error('WorldRoads: journey edit not applied', err);
    emitWorld('journeyEdit', { ok: false, code: 'not_applied', message: String(err && err.message) });
  }
  worldJourneyEdit = null;
}

/** Put an edit on the road: the engine's tail is at live node kCut. */
function journeyApply(e, kCut, cut) {
  const plan = e.r.plan;
  const syn = worldSynth;
  syn.journey = plan;
  syn.corridor = plan.corridor;
  syn.profile = plan.profile;
  journeyTables(plan);
  worldJourneyRt.replan(plan, kCut);
  // The relief: bands of the road kept stay, the rest follow the new legs,
  // and far cells past the first band that changed are built again.
  const old = worldJourneyLive.bands;
  const veh = worldLive.vehicleIndex >= 0 ? worldLive.vehicleIndex : 0;
  const uBuilt = journeyUMax(Math.max(0, veh - 200), kCut) + JOURNEY_EDIT_PAD;
  journeyBands(worldTerrainLevel, { bands: old, lock: e.r.lockLeg, uBuilt: uBuilt });
  const now = worldJourneyLive.bands;
  let from = Infinity;
  for (const b of now) if (old.indexOf(b) < 0) from = Math.min(from, b.a);
  for (const b of old) if (now.indexOf(b) < 0) from = Math.min(from, b.a);
  let cells = 0;
  if (isFinite(from) && worldJourneyLive.origin && worldHandles && typeof worldHandles.farRegen === 'function') {
    cells = worldHandles.farRegen(Math.max(from, uBuilt - JOURNEY_EDIT_PAD), worldJourneyLive.origin);
  }
  // Scenery: what was marked for the road taken back goes; the buildings
  // already planned before the cut stay (a new source adopts them).
  worldClear.truncate(kCut);
  worldBuilt.truncate(kCut);
  if (worldSuburb) {
    const prev = worldSuburb;
    worldSuburb = journeySuburb(syn);
    worldSuburb.adopt(prev, kCut);
  }
  worldSuburbLast = Math.min(worldSuburbLast, kCut);
  const rec = { spec: plan.spec, leg: e.r.lockLeg, node: kCut, cut: cut, cells: cells, at: veh };
  worldJourneyEdits.push(rec);
  emitWorld('journeyEdit', Object.assign({ ok: true }, rec, { status: journeyStatus() }));
}

/** Where an edit asked now would start, for the status and the editor. */
function journeyEditable() {
  if (!worldJourneyRt || !worldSynth || !worldSynth.journey) return null;
  const floor = worldHandles && typeof worldHandles.retractFloor === 'function' ? worldHandles.retractFloor() : Infinity;
  if (!isFinite(floor)) return null;
  const k = Math.floor(floor) + JOURNEY_EDIT_MARGIN;
  const pt = journeyEditPoint(k);
  const plan = worldSynth.journey;
  const L = plan.legs[pt.info.lockLeg];
  const veh = worldLive.vehicleIndex >= 0 ? worldLive.vehicleIndex : 0;
  return {
    // The first leg an edit can touch: its length (from minLength on, if
    // lengthOpen) and every leg after it.
    leg: pt.info.lockLeg,
    kind: L.kind,
    lengthOpen: pt.info.open && !pt.fixed,
    minLength: pt.info.minLength,
    // Road metres from the car to where the edited road starts.
    ahead: Math.max(0, (k - veh) * STEP),
    node: k,
  };
}

function journeyStatus() {
  if (!WORLD_JOURNEY || !worldActive.guided) return null;
  const s = synthActive();
  const plan = s && s.journey;
  if (!plan) return null;
  const rt = worldJourneyRt;
  const veh = worldLive.vehicleIndex >= 0 ? worldLive.vehicleIndex : null;
  const cur = veh !== null ? journeyLegOf(veh) : -1;
  const legs = plan.legs.map((l, i) => {
    const start = rt ? rt.legStart(i) : l.node0;
    return {
      index: i,
      kind: l.kind,
      level: journeyLevelOf(l),
      ownLevel: !!l.own,
      // Metres asked (road metres; a rural leg's are along the journey's
      // axis), or null for the endless last leg.
      length: l.endless ? null : l.length,
      measure: l.guided ? 'road' : 'axis',
      start: start == null ? null : start,
    };
  });
  let current = null;
  if (cur >= 0) {
    const L = plan.legs[cur];
    const start = legs[cur].start;
    const driven = start == null ? 0 : Math.max(0, (veh - start) * STEP);
    let left = null;
    if (!L.endless) {
      if (L.guided) {
        left = Math.max(0, (L.node1 - rt.map(veh).p) * STEP);
      } else {
        const node = journeyNodeAt(veh);
        left = node ? Math.max(0, L.u1 - rt.uOf(node.p.x, node.p.z)) : null;
      }
    }
    current = Object.assign({}, legs[cur], { driven: Math.round(driven), left: left === null ? null : Math.round(left) });
  }
  return {
    spec: plan.spec,
    seed: plan.seed,
    leg: cur >= 0 ? cur : null,
    current: current,
    next: cur >= 0 && cur + 1 < legs.length ? legs[cur + 1] : null,
    legs: legs,
    editable: journeyEditable(),
    pending: !!worldJourneyEdit,
    edits: worldJourneyEdits.length,
    limits: { minLength: Object.assign({}, JOURNEY_RULES.minLength), maxLegs: JOURNEY_RULES.maxLegsLive, levels: TERRAIN_LEVELS.slice(), labels: TERRAIN_LEVEL_LABELS.slice() },
  };
}

/** The engine's node k, or null. */
function journeyNodeAt(k) {
  let out = null;
  journeyWalk(k, k, (n) => {
    out = n;
  });
  return out;
}

function describeSynth() {
  const s = synthActive();
  if (!s) return null;
  if (s.journey) {
    return { kind: s.kind, version: s.version, seed: s.seed, seedSource: s.source, legs: s.journey.legs.length, corridor: s.corridor.stats(), rules: JSON.parse(JSON.stringify(s.rules)) };
  }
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
// Cells a suburban world's houses and cul-de-sacs (WP18), or an urban
// world's buildings and cross streets (WP19), stand in, as their chunks are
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
  // A guided world with a relief ladder built its terrain at another level.
  terrain: new Set(),
  // A journey: the car entered another leg.
  leg: new Set(),
  journeyEdit: new Set(),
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
    relief: describeRelief(),
    lanes: worldOwnLanes(worldActive),
    deco: worldOwnDeco(worldActive),
    journey: WORLD_JOURNEY ? worldActive.generator.journey : null,
  };
}

// Road complexity level the engine last built a ladder world's terrain at
// (one of TERRAIN_LEVELS), or null before it has.
let worldTerrainLevel = null;

/**
 * Terrain profile of the active world. A kind with a relief ladder answers
 * the rung of `level` (the engine passes its topography name) and records
 * it; without a level it answers the recorded one, or the default level.
 */
function activeTerrain(level) {
  if (!worldActive.guided) return null;
  if (worldActive.ladder || WORLD_JOURNEY) {
    if (typeof level === 'string' && TERRAIN_LEVELS.indexOf(level) >= 0 && level !== worldTerrainLevel) {
      const first = worldTerrainLevel === null;
      worldTerrainLevel = level;
      if (!first) emitWorld('terrain', { ladder: worldActive.ladder || 'journey', level: level });
    }
    // A journey: every leg on its kind's ladder, blended at the boundaries.
    const rung = WORLD_JOURNEY ? journeyTerrain(worldTerrainLevel) : terrainRung(worldActive.ladder, worldTerrainLevel);
    if (rung) return rung;
  }
  return worldActive.terrain ? terrainProfile(worldActive.terrain) : null;
}

/** Relief of the active world: { ladder, level, label, ceiling }, or null. */
function describeRelief() {
  if (WORLD_JOURNEY) {
    const rungs = journeyRungs(worldTerrainLevel);
    return {
      ladder: 'journey',
      level: rungs[0].level,
      label: TERRAIN_LEVEL_LABELS[TERRAIN_LEVELS.indexOf(rungs[0].level)],
      ceiling: Math.max.apply(null, rungs.map((r) => r.ceiling)),
      built: worldTerrainLevel !== null,
      legs: rungs.map((r) => r.name),
    };
  }
  const t = worldActive.guided && worldActive.ladder ? terrainRung(worldActive.ladder, worldTerrainLevel) : null;
  return t ? { ladder: t.ladder, level: t.level, label: t.label, ceiling: t.ceiling, built: worldTerrainLevel !== null } : null;
}

function steerOf(k) {
  if (!worldActive.guided || !(k >= 0)) return 0;
  if (worldJourneyRt) {
    const v = worldJourneyRt.steerOf(k);
    return isFinite(v) ? v : 0;
  }
  if (worldActive.generator) return synthActive().corridor.steerAt(k);
  const table = worldActive.table;
  return table && k < table.length ? table[k] : 0;
}

function stampOf(k) {
  return worldActive.guided && worldActive.stamps ? stampAt(worldActive.stamps, journeyPlanNode(k)) : null;
}

function copyLanes(lanes) {
  return lanes ? lanes.map((s) => [s[0], Object.assign({}, s[1])]) : null;
}

/** Shared profile of node k, or null without a decoration table. */
function decoOf(k) {
  return worldActive.guided && worldActive.decoCompiled ? decoAt(worldActive.decoCompiled, journeyPlanNode(k)) : null;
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
// zones has a kerbed or a highway kit.
function worldHasKit(test) {
  // A journey has both kits ready: a live edit may add any leg.
  if (WORLD_JOURNEY && worldActive.guided) return test({ kerb: true }) || test({ highway: true });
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
// The map layer's source: a suburban or urban world's suburb proxy (below).
let worldMapSource = null;

// --- Suburban (WP18) and urban (WP19) worlds -----------------------------------
// The buildings and side streets are planned from the seed the engine names,
// in the plan's own frame, and placed on the live road from its first node
// (source-suburb.js, source-urban.js). A chunk is planned as the engine
// creates its nodes, from a little behind the start node on, so its
// footprints are in the clear raster before the engine decorates the terrain
// round them. (The names say suburb; an urban world takes the same path.)
const WORLD_URBAN = !!(worldActive.generator && worldActive.generator.kind === 'urban');
// A journey with suburban or urban legs plans their buildings the same way,
// through a composite of per-leg sources (source-journey.js).
// (Every journey: a live edit may add such a leg.)
const WORLD_SUBURB = WORLD_URBAN || !!(worldActive.generator && worldActive.generator.kind === 'suburban') || WORLD_JOURNEY;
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
    if (syn.journey) {
      worldSuburb = journeySuburb(syn);
      return worldSuburb;
    }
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

/** The composite building source of a journey's suburban and urban legs. */
function journeySuburb(syn) {
  const plan = syn.journey;
  const legs = [];
  plan.legs.forEach((l, i) => {
    if (l.kind !== 'suburban' && l.kind !== 'urban') return;
    // An urban leg's lattice walk ends at its cut: no blocks past it.
    const cut = l.kind === 'urban' && l.cut != null ? l.node0 + Math.floor(l.cut / 10) : null;
    legs.push({ index: i, kind: l.kind, node0: l.node0, node1: l.node1, cut: cut, walk: l.kind === 'urban' && plan.features[i] ? plan.features[i].walk : null });
  });
  return createJourneySource({
    seed: syn.seed,
    chunkNodes: SUBURB_CHUNK,
    legs: legs,
    gapBefore: JOURNEY_GAP_BEFORE + 5,
    // After a rural leg a leg starts where the live road joined it.
    startOf: (i, node0) => (worldJourneyRt ? worldJourneyRt.legStart(i) : node0),
    steerAt: (k) => (worldJourneyRt ? steerOf(k) : syn.corridor.steerAt(k)),
    widthAt: (k) => {
      const s = stampOf(k);
      return s && s.w > 0 ? s.w : null;
    },
    outerAt: (k) => {
      const kit = kitOf(k);
      return kit && kit.kerb ? kitOuter(kit) : 0;
    },
    onChunk: markSuburbChunk,
  });
}

// Index of the last node seen: a node at or before it means the engine
// started the road over (a retry from node 0 with another heading).
let worldSuburbLast = -1;

/** A new node of a suburban road: place the plan on the road, plan its chunk. */
function suburbNode(node) {
  const src = suburbActive();
  if (!src || !node || !Number.isInteger(node.i) || node.i < 0) return;
  // (A journey retracts its tail on rural legs and on live edits: it starts
  // over only through _engineBegin.)
  if (!WORLD_JOURNEY && node.i <= worldSuburbLast && (src.started ? src.started() : src.aligned())) {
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
    // (A journey's chunks are SUBURB_CHUNK nodes too: URBAN_CHUNK is the same.)
    // Both kinds stand on a relief ladder: the map layer asks road-aware ground.
    relief: true,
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

//** Build the scenery layer for the active decoration table (once). */
function initScenery() {
  if (worldScenery) return;
  // A journey's tables come from its plan: compile it for the boot seed first.
  if (WORLD_JOURNEY) synthActive();
  worldHasHighway = worldHasKit((kit) => kit.highway);
  if (!worldHasKit((kit) => kit.kerb || kit.highway) && !worldMapSource) return;
  worldScenery = new WorldScenery({
    kitAt: kitOf,
    layout: worldHasHighway ? SC_HIGHWAY_LAYOUT : null,
    features: featuresActive,
    featuresKey: () => (worldHasHighway ? 'hk' + HIGHWAY_KIT_VERSION + ':' + worldSeed.seed : ''),
    hand: handSign(),
    map: worldMapSource,
  });
}
initScenery();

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

// ---------------------------------------------------------------------------
// Scene menu (worlds plan, section B). The engine's scene row offers RURAL,
// HIGHWAY, SUBURBAN and URBAN: a UI mapping onto world kinds, while the
// engine's own scene stays Hills (its tables are keyed by scene name). A
// journey or test world shows as a fifth, read-only entry. Switching kind stores
// the world and reloads, as the World panel does: page-constant caches (hand,
// decoration, lane lock, scenery) cannot change under a running road.
// ---------------------------------------------------------------------------

const MENU_KINDS = ['rural', 'highway', 'suburban', 'urban'];
const MENU_LABELS = { rural: 'RURAL', highway: 'HIGHWAY', suburban: 'SUBURBAN', urban: 'URBAN' };
const MENU_EXTRA_LABELS = { test: 'TEST TABLE', journey: 'JOURNEY' };
// Thumbnails (280 x 60) beside the engine's Hills one, plain names.
const MENU_THUMBS = { highway: 'loc_highway.png', suburban: 'loc_suburban.png', urban: 'loc_urban.png' };

/** Menu key of the running world: its kind, or its spec when not offered. */
function menuCurrent() {
  return MENU_KINDS.indexOf(worldActive.kind) >= 0 ? worldActive.kind : worldActive.spec;
}

function menuKeys() {
  const c = menuCurrent();
  return MENU_KINDS.indexOf(c) >= 0 ? MENU_KINDS.slice() : MENU_KINDS.concat([c]);
}

function menuLabels() {
  return menuKeys().map((k) => MENU_LABELS[k] || MENU_EXTRA_LABELS[worldActive.kind] || 'WORLD');
}

/** Backgrounds per key, beside the engine's Hills thumbnail `hills`. */
function menuBgs(hills) {
  const h = typeof hills === 'string' ? hills : '';
  const at = h.indexOf('static/media/');
  const base = at >= 0 ? h.slice(0, at) + 'static/media/' : 'static/media/';
  return menuKeys().map((k) => (MENU_THUMBS[k] ? base + MENU_THUMBS[k] : h));
}

/**
 * Store the world the menu picked: true when a different, offered kind was
 * stored (the caller persists seed and level, then calls menuReload). A
 * synthetic world keeps its traffic hand; rural and the read-only entry do
 * not take one.
 */
function menuSwitch(key) {
  if (typeof key !== 'string' || key === menuCurrent() || MENU_KINDS.indexOf(key) < 0) return false;
  if (key === 'rural') return setWorld({ kind: 'rural' }).ok === true;
  const keepHand = MENU_KINDS.indexOf(worldActive.kind) >= 0 && worldActive.hand === 'right';
  return setWorld(keepHand ? { kind: key, hand: 'right' } : { kind: key }).ok === true;
}

/** Reload into the stored world without ?seed=, ?topo= or ?node= overriding it. */
function menuReload() {
  try {
    if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
      const url = new URL(window.location.href);
      let changed = false;
      for (const k of ['seed', 'topo', 'node']) {
        if (url.searchParams.has(k)) {
          url.searchParams.delete(k);
          changed = true;
        }
      }
      if (changed) window.history.replaceState(window.history.state, '', url.toString());
    }
  } catch (_e) {
    /* best effort */
  }
  if (typeof location !== 'undefined') location.reload();
}

/** Labels of the road complexity row for menu key `key` (null: the engine's own). */
function menuLevelLabels(key) {
  return MENU_KINDS.indexOf(key) > 0 ? TERRAIN_LEVEL_LABELS.slice() : null;
}

const worldMenuApi = {
  keys: () => menuKeys(),
  labels: () => menuLabels(),
  bgs: (hills) => menuBgs(hills),
  current: () => menuCurrent(),
  levelLabels: (key) => menuLevelLabels(key),
  switchTo: (key) => menuSwitch(key),
  reload: () => menuReload(),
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
  /** A journey's plan for the running seed and the leg under the car, or null. */
  journey: () => describeJourney(),
  journeyLeg: () => (WORLD_JOURNEY && worldJourneyLeg >= 0 && worldSynth && worldSynth.journey
    ? { index: worldJourneyLeg, kind: worldSynth.journey.legs[worldJourneyLeg].kind, level: journeyLevelOf(worldSynth.journey.legs[worldJourneyLeg]) }
    : null),
  /**
   * The journey as it is driven: the leg under the car (kind, road
   * complexity, length, metres driven and left), every leg, and where an
   * edit can start (see journeyEdit). null off a journey.
   */
  journeyStatus: () => journeyStatus(),
  /**
   * Change the legs ahead while the journey is driven: { legs: [{ kind,
   * level, length }] } replaces every leg after the first one that can
   * still change (status().editable.leg), and { length } gives that leg
   * another length (null: endless, as the last leg). The road the engine
   * has built up to the edit stays. Answers { ok, pending: true } and emits
   * journeyEdit when the edit is on the road, or { ok: false, code,
   * message }. Edits last until the page reloads.
   */
  journeyEdit: (input) => journeyEdit(input),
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
  /** The engine scene menu's mapping onto world kinds (see worldMenuApi). */
  _menu: worldMenuApi,

  // --- engine seam (see header) ---
  _on: () => worldActive.guided,
  _hand: () => handSign(),
  _steer: (k) => steerOf(k),
  _gateOn: () => !!(WORLD_JOURNEY && worldActive.guided),
  _gate(k, tail, back) {
    synthActive();
    return worldJourneyRt ? worldJourneyRt.gate(k, tail, back) : { native: false, steer: steerOf(k) };
  },
  _floor: () => (worldJourneyRt ? worldJourneyRt.floor() : -Infinity),
  // A live edit's cut (WR_retractNow): the node to take the road back to, or NaN.
  _retractWant: () => (worldJourneyEdit ? worldJourneyEdit.k : NaN),
  _retractDone: (res) => journeyRetracted(res || {}),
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
  _clearAt: (x, z) => worldClear.clearedAt(x, z) || worldBuilt.clearedAt(x, z),
  _builtAt: (x, z) => worldBuilt.clearedAt(x, z),
  _paves: () => WORLD_SUBURB,
  _pavedAt: (x, z) => !!(worldSuburb && worldSuburb.pavedAt(x, z)),
  _apron: (k, w) => apronOf(k, w),
  _walls: (k, w) => wallsOf(k, w),
  _terrain: (level) => activeTerrain(level),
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
    if (WORLD_JOURNEY) {
      // Node 0's pose: the journey's axis starts there.
      const o = info.origin && isFinite(info.origin.x) && isFinite(info.origin.z) ? info.origin : { x: 0, z: 0 };
      const a = Math.PI / 2;
      worldJourneyLive.origin = { x: o.x, z: o.z, a: a, cx: Math.cos(a), cz: Math.sin(a) };
    }
    if (worldSynth && worldSynth.seed === seed) {
      worldSynth.source = 'engine';
      if (worldJourneyRt) worldJourneyRt.reset(worldJourneyLive.origin);
    } else {
      worldSynth = buildSynth(worldActive.generator, seed, 'engine');
      if (worldSynth.journey) adoptJourney(worldSynth);
      worldJourneyLeg = -1;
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
    emitWorld('attach', describeActive());
  },
  _engineUpdate(dt) {
    const road = worldHandles && worldHandles.roadState;
    if (!road) return;
    if (worldScenery) worldScenery.update(dt);
    const k = road.vehicleIndex;
    if (typeof k !== 'number' || !isFinite(k)) return;
    worldLive.vehicleIndex = k;
    if (WORLD_JOURNEY) {
      const leg = journeyLegOf(k);
      if (leg >= 0 && leg !== worldJourneyLeg) {
        const from = worldJourneyLeg;
        worldJourneyLeg = leg;
        const L = worldSynth.journey.legs[leg];
        emitWorld('leg', { index: leg, kind: L.kind, level: journeyLevelOf(L), length: L.endless ? null : L.length, node: k, from: from >= 0 ? from : null });
      }
    }
    if (k - worldClearPrunedAt >= 100) {
      worldClearPrunedAt = k;
      worldClear.prune(k - CLEAR_KEEP_BEHIND);
      // A suburban world's houses behind the car.
      if (worldSuburb) {
        worldSuburb.prune(k);
        worldBuilt.prune(k - CLEAR_KEEP_BEHIND);
      }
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
    if (worldSuburb) worldSuburb.unalign();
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
