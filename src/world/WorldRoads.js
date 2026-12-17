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

import { terrainProfile, terrainRung, TERRAIN_LEVELS, TERRAIN_LEVEL_LABELS } from '../../packages/world-plan/src/terrain.js';
import { stampAt, compileStamps } from '../../packages/world-plan/src/stamps.js';
import { decoAt, isNativeDeco, createClearRaster, compileDeco } from '../../packages/world-plan/src/deco.js';
import { JOURNEY_RULES, compileJourney, editJourney, journeyEditInfo, journeyLegAt } from '../../packages/world-plan/src/journey/plan.js';
import { STEP } from '../../packages/world-plan/src/constants.js';
import { createJourneyRuntime } from '../../packages/world-plan/src/journey/runtime.js';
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

export default WorldRoads;
