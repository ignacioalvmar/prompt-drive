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

import { terrainProfile } from '../../packages/world-plan/src/terrain.js';
import { stampAt } from '../../packages/world-plan/src/stamps.js';
import { decoAt, isNativeDeco, createClearRaster } from '../../packages/world-plan/src/deco.js';
import { kitForProfile, kitOuter } from '../../packages/world-plan/src/kits.js';
import { HIGHWAY_KIT_VERSION, HIGHWAY_KIT_STREAM, createHighwayFeatures, highwayKitApron, highwayKitWalls } from '../../packages/world-plan/src/hwkit.js';
import { createSynthRng } from '../../packages/world-plan/src/synth/rng.js';
import { createCurvatureProfile } from '../../packages/world-plan/src/synth/profile.js';
import { HIGHWAY_STREAM, HIGHWAY_RULES, highwayFeatureSource } from '../../packages/world-plan/src/synth/highway.js';
import { SUBURBAN_STREAM, SUBURBAN_RULES, suburbanFeatureSource } from '../../packages/world-plan/src/synth/suburban.js';
import { URBAN_STREAM, URBAN_RULES, urbanFeatureSource } from '../../packages/world-plan/src/synth/urban.js';
import { SUBURB_CHUNK } from '../../packages/world-plan/src/suburb/plan.js';
import { URBAN_CHUNK } from '../../packages/world-plan/src/urban/plan.js';
import { createSteerCorridor } from '../../packages/world-plan/src/corridor/steer.js';
import { WORLD_DRAFT_KEY, decodeWorldDraft } from '../../packages/world-plan/src/chain/draft.js';
import { OPEN_VERSION, OW_LIMITS, OW_EDGE_WALL, owIndex, owGround, owNearest, owLocate, owStartPose, owSnapPose, owInside, owWall, owDividerRatio } from '../../packages/world-plan/src/open/tiles.js';
import { OPEN_DRIVE_VERSION, OD_LIMITS, odCreate, odDriver, odStep, odPlace, odRoute, odCurrentArc, odFollow } from '../../packages/world-plan/src/open/drive.js';
import { OPEN_PLACES_VERSION, opPlace, opId, opCarAt, opSearch, opReach, opPath, opLine } from '../../packages/world-plan/src/open/places.js';
import { OPEN_TRAFFIC_VERSION, OT_LIMITS, otCreate, otAdd, otRemove, otStep, otSpawnPoint, otEventPose, otState } from '../../packages/world-plan/src/open/traffic.js';
import { createProjection } from '../../packages/world-plan/src/projection.js';
import { WC_LIMITS, wcBuild, wcDepth } from '../../packages/world-plan/src/water/carve.js';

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

export default WorldRoads;
