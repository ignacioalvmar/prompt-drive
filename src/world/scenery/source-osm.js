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

import { mkCorridor, mkPlanMap, mkInGap, MK_LIMITS, MK_PLAN_VERSION } from '../../../packages/world-plan/src/mapkit/plan.js';
import { kitForProfile, kitOuter } from '../../../packages/world-plan/src/kits.js';
import { stampAt } from '../../../packages/world-plan/src/stamps.js';
import { decoAt } from '../../../packages/world-plan/src/deco.js';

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
