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
