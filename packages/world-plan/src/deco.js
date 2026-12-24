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
export const DECO_PROFILES = Object.freeze({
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

export const DECO_LIMITS = Object.freeze({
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
export function checkDecoSegments(segments) {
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
export function compileDeco(segments) {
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
export function decoAt(compiled, k) {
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
export function isNativeDeco(profile) {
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
export function createClearRaster(cellSize) {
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
