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
export const TERRAIN_BOUNDS = Object.freeze({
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

export const TERRAIN_PROFILES = Object.freeze({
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
export function terrainProfile(name) {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(TERRAIN_PROFILES, name)) return null;
  const p = TERRAIN_PROFILES[name];
  const heightmap = Object.assign({}, p.heightmap, { resolutions: p.heightmap.resolutions.slice() });
  return { name: name, label: p.label, heightmap: heightmap, roadWidth: p.roadWidth, smoothWindow: p.smoothWindow };
}

/** True when `p` has everything the engine reads, with finite values. */
export function isTerrainProfile(p) {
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
export const TERRAIN_LADDER_VERSION = 2;

/** The five stored topography names, gentlest first (engine `Sh`). */
export const TERRAIN_LEVELS = Object.freeze(['straight', 'casual', 'easy', 'normal', 'hard']);

/** Level used when the stored topography is not one of TERRAIN_LEVELS. */
export const TERRAIN_DEFAULT_LEVEL = 'normal';

/** Menu labels for the levels of a guided scene ("straight" does not straighten it). */
export const TERRAIN_LEVEL_LABELS = Object.freeze(['FLAT', 'GENTLE', 'ROLLING', 'HILLY', 'STEEP']);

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

export const TERRAIN_LADDERS = Object.freeze({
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
export const TERRAIN_NATIVE_LADDER = ladder('Native hills', 0.25, { resolutions: [3, 12, 24], depthHeightFactor: 1 }, [
  [190, 80, { resolutions: [3, 7], depthHeightFactor: 0.6 }],
  [160, 110, { resolutions: [5], depthHeightFactor: 0.9 }],
  [180, 110, { resolutions: [3, 12], depthHeightFactor: 0.9 }],
  [160, 95, { resolutions: [3, 12, 24], depthHeightFactor: 1 }],
  [165, 120, { resolutions: [3, 12, 24, 36], depthHeightFactor: 0.98 }],
]);

/** Index of `level` in TERRAIN_LEVELS, or that of the default level. */
export function terrainLevelIndex(level) {
  const i = TERRAIN_LEVELS.indexOf(level);
  return i >= 0 ? i : TERRAIN_LEVELS.indexOf(TERRAIN_DEFAULT_LEVEL);
}

/**
 * A fresh, mutable terrain profile (terrainProfile's shape) for ladder `name`
 * (a kind's ladder, or 'rural': TERRAIN_NATIVE_LADDER) at topography
 * `level`, or null if the ladder is unknown. An unknown level takes the
 * default level.
 */
export function terrainRung(name, level) {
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
