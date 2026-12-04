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
 *                                    error { code, file, message } }, or null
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
 *                                    streamed along the road): state() (with
 *                                    `violations` and a `map` section in map
 *                                    worlds), enabled(on?), features(from, to)
 *                                    (overpasses, gantries and noise walls by
 *                                    node), testBox({ ahead, side, size,
 *                                    offset }), clearTestBox()
 *
 * Query parameters (persisted like ?seed=):
 *   ?world=rural | highway | test:<name> | test:seg:<count>x<steer>,... |
 *          map:<id>@<ver>, a highway or test spec optionally ending in
 *          ;hand:right (right-hand traffic)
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
 *   _builtAt(x, z)    a map world's building stands in the 10 m cell of
 *                     world (x, z) or next to it: no near tree there either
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

import { terrainProfile } from '../../packages/world-plan/src/terrain.js';
import { stampAt } from '../../packages/world-plan/src/stamps.js';
import { decoAt, isNativeDeco, createClearRaster } from '../../packages/world-plan/src/deco.js';
import { kitForProfile } from '../../packages/world-plan/src/kits.js';
import { HIGHWAY_KIT_VERSION, HIGHWAY_KIT_STREAM, createHighwayFeatures, highwayKitApron, highwayKitWalls } from '../../packages/world-plan/src/hwkit.js';
import { createSynthRng } from '../../packages/world-plan/src/synth/rng.js';
import { createCurvatureProfile } from '../../packages/world-plan/src/synth/profile.js';
import { HIGHWAY_STREAM, HIGHWAY_RULES, highwayFeatureSource } from '../../packages/world-plan/src/synth/highway.js';
import { createSteerCorridor } from '../../packages/world-plan/src/corridor/steer.js';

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
  if (world.map) {
    console.log('WorldRoads: map world ' + world.map.name + ' (loading its corridor; the road waits for it)');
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

const worldStore = new WorldStore();
const worldBoot = bootWorld(worldStore);
const worldActive = worldBoot.world;

// Nodes of the active steer table, or null (rural, an endless synthetic world,
// or a map world whose corridor has not arrived yet).
let worldTableNodes = worldActive.guided && worldActive.table ? worldActive.table.length : null;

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
// A map world's scenery plan (source-osm.js), once its chain has loaded.
let worldMapSource = null;

/** Build the scenery layer for the active decoration table or map (once). */
function initScenery() {
  if (worldScenery) return;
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
  worldMapSource = planMapScenery(rt);
  initScenery();
  console.log('WorldRoads: map world ' + worldMap.name + ' checked in ' + rt.ms + ' ms (' + rt.nodes + ' table nodes, route ends at node ' + rt.routeEndNode + ', ' + rt.edges.length + ' edges)');
  ldShowCredit(rt.licence);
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
  return rt ? rt.projection : null;
}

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
    return out;
  },
  /** A map world's chain and load state (see header), or null. */
  map: () => describeMap(),
  /** The OpenStreetMap edge under node k of a loaded map world, or null. */
  roadAt: (k) => roadAtNode(Number(k)),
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
    return engineDecoOf(node.i);
  },
  _clearAt: (x, z) => worldClear.clearedAt(x, z) || worldBuilt.clearedAt(x, z),
  _builtAt: (x, z) => worldBuilt.clearedAt(x, z),
  _apron: (k, w) => apronOf(k, w),
  _walls: (k, w) => wallsOf(k, w),
  _terrain: () => activeTerrain(),
  _suffix:() => worldActive.suffix,
  _engineBegin(info) {
    // The engine starts a road from this seed (every load and every live
    // regeneration). A synthetic world lays its road out from it, and the
    // highway kit its overpasses, gantries and noise walls.
    if (!worldActive.guided || !info || info.seed == null) return;
    const seed = String(info.seed);
    worldSeed = { seed: seed, source: 'engine' };
    if (!worldActive.generator) return;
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
    // The render panel exists by now: move the map credit into it.
    if (worldMap && worldMap.runtime) ldPlaceCredit();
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
    worldLive.edge = null;
    worldEdgeIndex = -1;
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

export default WorldRoads;
