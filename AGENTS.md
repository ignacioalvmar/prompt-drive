# AGENTS.md

Guidance for coding agents working on **Prompt Drive**, a static, client-side web
driving simulator for AI agents. Human-facing docs are in [`README.md`](README.md);
this file is the extra context an agent needs to change the code correctly.

## The one thing to get right: never edit built bundles

`static/js/*.js` are **generated artifacts**. Do **not** hand-edit them — your
changes will be overwritten on the next build and reviewers will reject them.

Edit the **source**, then rebuild:

| To change… | Edit here | Rebuild with |
| --- | --- | --- |
| Instrument cluster UI | `src/cluster/` | `npm run build:cluster` |
| Driving metrics | `src/metrics/` | `npm run build:metrics` |
| Dynamic lanes | `src/lanes/` | `npm run build:lanes` |
| Traffic road actors (rural, guided and open worlds) | `src/traffic/` (+ `packages/world-plan/src/open/traffic.js` via `build:world`) | `npm run build:traffic` |
| Guided worlds (`?world=`) | `src/world/` (+ engine seams in `scripts/build-main.js`) | `npm run build:world` (+ `build:main`) |
| World viewer (`world-viewer.html`) | `tools/world-viewer/` (imports `packages/world-plan/` and `src/world/registry.js` as they are) | nothing (served as is) |
| Integration API | `src/api/` | `npm run build:api` |
| Cabin feedback features (Cabina Abierta) | `src/feedback/` (one file per feature in `features/`) | `npm run build:feedback` |
| Content layer / vehicle-tools runtime | `src/content/` + shared `packages/vehicle-content/` | `npm run build:content` |
| Game-engine behavior | `scripts/build-main.js` (patches `src-extracted/deobfuscated.js`) | `npm run build:main` |

The built files **are committed to the repo**, so after editing source you must
rebuild and commit the regenerated `static/js/*.js` too.

**Caching (`vercel.json`).** Everything under `/static` is served
`must-revalidate`; only upstream files whose name ends in an 8-hex content hash
before the extension (`static/css|media/<name>.<hash>.<ext>`) are `immutable`.
Our bundles keep fixed names (`main.ca6b3355.chunk.js` is re-patched on every
build under the same name), so never add a per-file `immutable` rule, and give
new unhashed assets plain names — they will be revalidated automatically.

## Dev environment

- No install step for running: it's a static site. `npm run dev` serves it on
  [http://localhost:3000](http://localhost:3000) (via `npx serve`). Any static
  file server works.
- `package.json` has **no runtime dependencies** and (currently) no dev
  dependencies, test runner, or linter. Don't add a heavy toolchain without being
  asked; match the existing plain-ES-module + IIFE-bundle style.
- Node is used only for the build scripts (plain `fs`/`path`, no bundler).
- Windows/CRLF: `.gitattributes` forces `eol=lf`. Keep it that way —
  `scripts/build-main.js` matches multi-line patch anchors written with `\n`, so
  CRLF files silently break the build. Author files with LF endings.

## Architecture (read before touching the engine)

Prompt Drive is the upstream game, deobfuscated into
`src-extracted/deobfuscated.js` and **patched at build time**. Three first-party
subsystems are layered on top as separate IIFE bundles, each exposed as a
`window.*` global and loaded by `<script>` tags in `index.html`:

| Subsystem | Source | Bundle | Global |
| --- | --- | --- | --- |
| Instrument cluster | `src/cluster/` | `static/js/cluster.js` | `InstrumentCluster` |
| Driving metrics | `src/metrics/` | `static/js/metrics.js` | `DrivingMetrics` |
| Dynamic lanes | `src/lanes/` | `static/js/lanes.js` | `LaneRoads` |
| Traffic road actors | `src/traffic/` | `static/js/traffic.js` | `RoadTraffic` |
| Guided worlds | `src/world/` | `static/js/world.js` | `WorldRoads` |
| Integration API | `src/api/` | `static/js/api.js` | `PromptDrive` (+ `PromptDriveBridge`) |
| Cabin feedback | `src/feedback/` | `static/js/feedback.js` | `CabinFeedback` (+ `PromptDrive.feedback`) |
| Content layer | `src/content/` + `packages/vehicle-content/` | `static/js/content.js` | `VehicleContent` (+ `PromptDrive.content`) |

**Content layer notes.** `packages/vehicle-content/` is the single shared copy of
the resolver, tool schemas, validator and labeler (WorlDrive imports it): keep it
plain dependency-free ES modules with no I/O, and bump `src/version.js` /
the synonym `version` on any behavior change (thresholds are frozen within 1.x).
`scripts/build-content.js` keeps one scope per module (unlike the other build
scripts). After editing tool schemas run `npm run gen:tools` in the package (a
drift test fails otherwise). Tests: `npm run test:content` (package unit tests +
acceptance tests against the built bundle). Map geometry is pinned in
`src/content/maps.js` + `maps/<id>/<version>/`; any engine change to the midline
generator needs a new `map_version`. A registry map is pinned on the native
(rural) road or, with a `world` field, on one map world (`ingolstadt-01`,
worlds-plan Appendix T): `checkLiveMap` fails with `map_mismatch` while any
other world is active, and `map.apply` stores the entry's world before it
reloads. A map-world entry repeats that world's `WORLD_MAPS` pins
(`pins.world_sha256`, `pins.corridor_sha256`); `checkLiveMap` answers
`map_pending` while it loads, `map_load_failed` if it failed and
`map_mismatch` if its hashes differ. Rebuilding the chain changes them: update
`src/content/maps.js` and `src/world/registry.js` in the same commit
(`test/content/map-world.test.js` compares both with the committed files).

**Guided worlds notes** (design and status in [`worlds-plan.md`](worlds-plan.md)).
`WorldRoads` serves the engine one steering scalar per new road node, so the
single linked-list road follows a precomputed layout; everything downstream of
the midline generator is unchanged. A guided world also replaces the Hills
topography's terrain parameters with its own profile (seam S4), so the road
never meets water or steep ground. A world with a lane table (seam S3) stamps
every node's lanes, width and speed limit (`vmax`, m/s) itself: the engine then
ignores the `LaneRoads` intent, and the API answers `world_controlled` for
lanes. A world with a decoration table (seam S5) marks every node with its
zone's profile (`node.wrDeco`), and gates in the engine drop walls, signs,
grass and trees there; far terrain asks a 10 m clear raster that `WorldRoads`
fills as nodes are created. Kerbed zones (urban, suburban, industrial) also
get the scenery layer (`src/world/scenery/`): kerbs and sidewalks of the
zone's street kit (`packages/world-plan/src/kits.js`), built per 8-node chunk
from the live `node.ps` / `ns` samples and streamed from `_engineUpdate`; the
apron patch widens the engine's flattened verge under the pavement
(`node.wrApron`). The scenery gets the engine's three.js module object
(`handles.THREE`, the `r` import) and `world` (`zl`) at `_engineAttach`, and
resolves each class by name, then by its mangled letter, then from a live
scene object, accepting it only by behaviour (`scenery/three.js`). In the
shipped bundle `G` is **Object3D** and `r` is **Group** (worlds-plan Appendix
C). Motorway zones get the highway kit instead (`packages/world-plan/src/hwkit.js`
for the pure geometry and the seeded overpass / gantry / noise-wall layout,
`scenery/build-highway.js` for the engine glue): 20-node chunks of two meshes,
the kit in a Lambert material and its paving in the engine's own road material
(found on a live `roadController` segment with `laneParam`). Its guardrail and
median barrier set `node.lWallDist` / `rWallDist` through the `_walls(k, w)`
seam in `WR_stamp`. While a guided world sets a limit above the autopilot's
native target, `WR_cruiseTop` / `WR_VMAX_HOLD` let it cruise at that limit.
**Traffic hand** (worlds-plan WP11, Appendix N): node normal `n` is the
driver's right, and the lane stamps (`laneDivRatio`, `laneEgoRatio`, traffic
`lat`) measure + toward the ego's side, which is −n in left-hand traffic (the
engine's own) and +n in a right-hand world (`;hand:right`, highway, suburban,
urban and test only). Keep stamps in that frame and multiply by the hand sign H (+1 / −1)
only where a frame value becomes a physical position: `WR_hand()` in the
engine patches (autopilot `adSide`, reset pose, `_egoTarget`, metrics
`_moff`, shader uniform `uHand`, warning-sign side and `WR_mirrorSign`),
`WorldRoads._hand()` read once by `TrafficManager.readHand` and the nav app,
and `hand` in `buildHighwayArrays` / `highwayKitWalls`, which reflect the
kit about the midline. `stamps.js`, `LaneRoads` intent and the steer table
do not change with the hand. A right-hand world gets id `/rh` and progress
suffix `-rh`; a left-hand world keeps its old id, so the rural path and
`synth-town-01` stay untouched.
A synthetic kind (`highway`, `suburban`, `urban`) has no table: `WorldRoads` builds its steers
from the scene seed with `packages/world-plan/src/synth/` (seeded integer
PRNG, curvature profile, highway, suburban or urban rules) and `corridor/steer.js` (quantised
steers in memoised 1,024-node chunks, a pure function of the node index). The
engine names its seed when it starts a road: the `WR_begin` seam in
`reset(e, t)` calls `WorldRoads._engineBegin({ seed, initial })` (`initial`:
the car's start node) before the first steer, and a new seed rebuilds the
corridor. A change to a generator's output needs a new `HIGHWAY_VERSION` /
`SUBURBAN_VERSION` / `URBAN_VERSION` (and stream name), and the golden hashes in
`packages/world-plan/test/synth.test.js` / `suburban.test.js` / `urban.test.js`
change with it.
**Journeys** (WP27, worlds-plan Appendix AF; stage T0a, not wired into the
runtime yet): `packages/world-plan/src/journey/plan.js` compiles a spec such
as `journey:rural@4km>suburban@3km>urban@2km>highway;hand:right` and a seed
into legs, boundary lines `U_i` (across node 0's heading), one curvature
profile and one steer corridor. Each guided leg draws from its own stream
(`<generator stream>#journey/v1/leg<i>/draw<r>`), so a generator change moves
journeys too. A change to what a (seed, spec) produces needs a new
`JOURNEY_VERSION`, and the golden hashes in
`packages/world-plan/test/journey.test.js` change with it. The 500-seed
proximity sweep is split over `journey-proximity-*.test.js` so the files run
in parallel.
**Suburban worlds** (WP18, worlds-plan Appendix U): beside the collector
(`synth/suburban.js`, which replays every curve on the engine's nodes and
redraws it if it comes back near the road) stand detached houses and
cul-de-sacs from `packages/world-plan/src/suburb/plan.js`, planned in
16-node chunks that are a pure function of the seed and the chunk index
(the road 64 nodes either side, seeded draws, precedence over *drawn*
neighbours), whatever order they are planned in. `src/world/scenery/
source-suburb.js` aligns the plan to the live road by one rigid motion from
its first node, plans each chunk as `_decoNode` sees its nodes (from 100
nodes behind the start node), marks footprints and cul-de-sacs in the
`worldBuilt` raster and the paving index (`_pavedAt`, read by the
`WR_pavedAt` seam in `WR_vegNear`, so no grass grows on them), and serves
the WP16 map layer (`build-buildings.js` reads any source through
`wanted` / `items` / `findBuilding`). `WorldRoads.scenery.hashes(from, to)`
gives the chunk hashes: bump `SUBURB_PLAN_VERSION` and update the golden
hashes in `suburb-plan.test.js` and `test/world/synthetic.test.js` when a
seed's chunks change.
**Kerb returns** (worlds-plan Appendix V.9) round the corners of a side
street's mouth: `mkKerbReturn` in `mapkit/plan.js` fits an arc tangent to
the road's kerb line and the street's edge, and gives a fill (road
material) and a paved corner (a sidewalk), both marked `corner: true`; the
kerb kit's gap ends on a road sample (`kS`). `mkPlanMap`'s `kerbReturn`
option (a radius) adds them to every mouth: the suburb's stubs use 6 m, the
urban plan calls `mkKerbReturn` itself for its cross streets (4 m, gap 7 m
either side of the axis), and map worlds pass 6 m with `kerbReturnMin`
2.5 m (`SC_MAP_RETURN` / `SC_MAP_RETURN_MIN` in `source-osm.js`, V.10).
With a `kerbReturnMin` each corner steps down the radii
(`MK_LIMITS.returnLadder`). It takes the first radius whose return stays
off other streets as drawn and their sidewalks (registries of every
street's ribbons and walks, not centre lines), and off the other corners.
Otherwise it stays square, and `stats.square`
counts the reason: `short`, `arc`, `acute`, `bent`, `blocked` or
`crowded`. A paved corner that no sidewalk of its own street joins runs on
to the pavement's outer edge. The kit gap ends at `kS` on a returned side. A square corner is
paved up to the street's edge (`mkSquareCorners`, worlds-plan V.11): a
fan-shaped walk marked `square: true` with `caps`, the street's edge
straightened to its chord across the pavement, and the gap ending on the
first sample past that chord, one more in a bend's outer wedge.
`stats.paved` and `stats.unpaved` (by reason, `open` and `end`
included) account for every square corner. Map-only steps change nothing
for straight stubs: an edge refit when T2 misses a bending street's edge,
a corner run on along a slanted street, the street edge straightened to
the corner's line, and square paving (the suburb keeps only stubs with two
returns). Keep it that way, or the suburb's hashes change.
**Urban worlds** (WP19, worlds-plan Appendix V): `synth/urban.js` walks a
lattice of blocks (columns and rows on a 10 m phase) that never heads south,
so it avoids itself by construction; every turn is the same four-node corner
(`URBAN_CORNER`, 25 m along and 25 m across). `packages/world-plan/src/urban/
plan.js` lines the legs with a street wall, chamfered corner buildings, cross
streets one block long (through or closed; scenery, not drivable) and paving
up to the facades, in 16-node chunks built on the corridor's own walk and
moved by the live road's drift at each item's anchor node.
`src/world/scenery/source-urban.js` hands that plan to the suburb source
(`source-suburb.js` takes any plan with the same interface and its `kind`),
so it streams and rasterises like a suburb; `scenery.hashes()` names the
`kind`. Bump `URBAN_PLAN_VERSION` and update the golden hashes in
`urban-plan.test.js` and `test/world/synthetic.test.js` when a seed's chunks
change. Windows at night come from `MK_WINDOWS` in `mapkit/mesh.js` (each
atlas band's panes and which are lit) and `mkStoreyShift`: the atlas painter
(`scenery/atlas.js`) draws exactly those panes, so change the table and the
atlas together (`mapkit.test.js` checks the panes against the bands).
`packages/world-plan/` holds the pure math
(recurrence, WGS84 projection, terrain profiles, lane stamps, decoration
profiles and raster, street and highway kits, synthetic generators, steer
corridors, the self-proximity check and the journey compiler) shared by tools and tests: plain ES
modules, no dependencies, no I/O. `scripts/build-world.js` also bundles
`packages/world-plan/src/terrain.js`, `stamps.js`, `deco.js`, `kits.js`,
`hwkit.js`, `synth/rng.js`, `synth/profile.js`, `synth/highway.js`,
`synth/suburban.js`, `synth/urban.js`, `corridor/steer.js`, `pack/hash.js`,
`pack/pack.js`, `chain/draft.js`, `projection.js`, `constants.js`,
`route/graph.js`, `route/router.js`, `mapkit/plan.js`,
`mapkit/mesh.js`, `suburb/plan.js`, `urban/plan.js`, `open/tiles.js`, `open/drive.js`, `open/places.js`, `open/traffic.js` and `water/carve.js` into `world.js`, in one scope with
`src/world/`, so keep those files free of imports (except of each other:
`pack/pack.js` and `chain/draft.js` import `pack/hash.js`, `suburb/plan.js` imports
`mapkit/plan.js`, `synth/rng.js` and `pack/hash.js`, `synth/urban.js` imports
`synth/rng.js`, `urban/plan.js` imports `mapkit/plan.js`, `synth/rng.js`,
`synth/urban.js` and `pack/hash.js`, `open/tiles.js` imports `mapkit/plan.js` and
`projection.js`, `route/router.js` imports `constants.js` and `projection.js`,
`open/drive.js` imports `route/graph.js`, `route/router.js`, `constants.js`,
`synth/rng.js` and `open/tiles.js`, `open/places.js` imports `open/drive.js`
and `open/tiles.js`, `open/traffic.js` imports `open/drive.js`,
`open/tiles.js` and `synth/rng.js`, and the build strips every import) and
their top-level names distinct
(`src/world/WorldPanel.js`, the settings-sidebar section, prefixes its names
`WP_` / `wp`; the scenery files use `SC_` / `sc`, `source-suburb.js`
`SC_SUBURB_` / `scSuburb`, `source-open.js` `SC_OPEN_` / `scOpen`; `hwkit.js` uses `HK_` / `hk`; `synth/suburban.js`
uses `SU_` / `su`; `suburb/plan.js` uses `SB_` / `sb`; `synth/urban.js` uses
`UR_` / `ur`; `urban/plan.js` uses `UB_` / `ub`; `journey/plan.js` uses `JY_` / `jy` (not bundled yet); `pack/` uses `pk` /
`PK_`; `chain/draft.js` uses `DR_` / `dr`; `mapkit/` uses `MK_` / `mk`; `open/tiles.js` uses `OW_` / `ow`; `open/drive.js` uses `OD_` / `od`; `open/places.js` uses `OP_` / `op`; `open/traffic.js` uses `OT_` / `ot`; `water/carve.js` uses `WC_` / `wc`; `src/world/loader.js` uses `LD_` / `ld`). The API side
(`world.*` config keys, `PromptDrive.world.*`, world events) delegates to the
facade: validation lives in `src/world/registry.js` (`WorldRoads.check`), not
in `src/api/`. `stamps.js` reproduces the engine's `laneSync` /
`laneRestampAhead` math bit for bit; its test compares the two, so change both
together. The engine seams (`WR_*` helpers and the patches after
them in `build-main.js`) must leave the rural path byte-identical: with no
world active, `content.map.check()` on `synth-town-01` must still pass. Saved
progress for a guided world lives under `<seed>_<scene>_<topo>_world-<id>_node`,
never under the rural key. Tests: `npm run test:world`.

**Map worlds** (WP15, worlds-plan Appendix R) drive a committed map chain in
the engine. `map:<id>@<ver>` (`?map=`) loads only if `WORLD_MAPS` in
`src/world/registry.js` pins it by three SHA-256 hashes: `corridorSha256`
(the LF text of `corridor.json`), `routeSha256` (canonical JSON of
`route.json`) and `worldSha256` (the pack id). **Rebuilding a map or its pack
changes them: update the pin in the same commit** (`test/world/map.test.js`
compares pins with the committed files). `src/world/loader.js` fetches the
chain at boot, checks every hash and link, decodes the corridor and never
rejects: it resolves to `{ ok:false, code, file, message }` instead. The
engine waits through the `WR_defer` seam at the top of the road generator's
`generate()`: `WorldRoads._defer(run)` holds the run while the map loads
(the latest only), runs it once the map is adopted, and drops it after a
failure, so a failed map never builds a road. It shows a blocking overlay
and emits `loadError` (the API's `worldError`, `kind:'load'`; `health()`
says `engine:'error'`). Everything the engine asks before `generate()`
(`_hand`, `_lanes`, `_deco`, `_on`, the progress suffix) is known from the
pin, synchronously. The same fetch brings the pack's `network.json` and
`areas.json`, decoded with `decodeWorldPack` against the pinned pack id
(WP16); they fail closed like the chain. The map credit lives in
`#game-main` (z-index 50, below the HUD bars).

**World viewer and draft routes** (worlds-plan Appendix W).
`world-viewer.html` with `tools/world-viewer/` (plain ES modules served as
they are, no build; `scene.js` is pure and tested by
`test/world/viewer.test.js`) draws a pack, builds routes in the browser with
`chain/chain.js` and opens the game on a chosen node. It imports
`WORLD_MAPS`, `setWorldDraftPin` and `worldSuffix` from
`src/world/registry.js` (the `world.js` build strips their `export`). A
**draft** is a map world the build does not pin: the viewer stores its
`route.json` and `corridor.json` in `localStorage['pd-world-draft']`
(`chain/draft.js`), `?map=draft` drives it, and the facade registers its own
pin at boot. The loader takes the chain from the pin and still fetches and
checks the pack, so a draft fails closed like any map. Its id
(`map:draft-<12 hex>`) and progress suffix follow the corridor hash, so no
content map matches it and drafts never share saved progress. The viewer
opens the game at `./?map=…`, not `./index.html?…`: `npx serve` redirects
`/index.html` and drops the query. On a pack pinned in `WORLD_OPEN_PACKS`
it also opens the open world (`./?world=open:<pack>`), on a start picked
on the map and snapped to a street with `owSnapPose` (`&openStart=x,z,h`).

**Open worlds** (WP20 spike, worlds-plan Appendix X; WP21 open core,
Appendix Y; WP22 walls, Appendix Z; WP23 water and bridges,
Appendix AA; WP24 network autopilot, Appendix AB; WP25 content and
traffic, Appendices AC-AD; WP26 scale, Appendix AE):
`open:<pack>` (`?world=open:ingolstadt-01@2026.12`) drives every street of a
world pack instead of one route. Only packs pinned in `WORLD_OPEN_PACKS`
(`src/world/registry.js`, by the pack id) load; `test/world/open.test.js`
compares the pin with the committed pack, so re-importing the pack means
updating it in the same commit. The engine's own road is an idle straight
dummy 25 km west of the town (`WORLD_OPEN_DUMMY`, the world's `pose0`),
which `source-open.js` hides (road, near and far grids, roadside, vegetation
and sea; not the weather). `loader.js` `loadOpenWorld` fetches and checks
the pack only, failing closed like a map, while `_defer` holds `generate()`.
`packages/world-plan/src/open/tiles.js` is pure: `owIndex` (streets,
tunnels included, buildings, zones, an 8 m segment grid, the town box, junction pads
and sidewalks), `owTile` (250 m tiles: ribbon pieces by segment midpoint,
buildings by centroid, pads and walks, the zones reaching in; every segment
and building in exactly one tile), `owWanted`, `owGround`, `owLocate`,
`owStartPose`, `owSnapPose` and `owDividerRatio`. **Junction pads**
(WP21): at every vertex where two or more streets end (but two that run on
straight at one width) a paved polygon of each street's cross-section at its
setback and, between neighbouring streets, a kerb return (6 m, 3 m with a
service street), a sharp corner, the outside of a bend or a straight side;
each ribbon is trimmed to its pads (`rs` / `cum` start at the setback, so
dashes run on) and its end sections are the pad's. **Sidewalks** (2 m,
`MK_LIMITS.sideWalk`) line a street's side where a building's centroid
stands within 40 m, end at the kerb returns and go round them; `owGround`
answers 3 there. A street's lane divider follows its OSM lanes
(`owDividerRatio`, read as `st.dratio` by `mkStreetArrays`; map worlds
pass none and are unchanged). **Walls** (WP22): `owWall(index, x, z)`
gives the nearest wall within `OW_LIMITS.wallReach` (4 m): a solid
building (id = its index + 1) or the town edge (`OW_EDGE_WALL`, −1), with
a signed distance `d` (+ on the side a car may be) and the unit normal
toward that side. A building is open (not solid) if it is a roof or a
carport, or if a carriageway runs more than `openDepth` (1 m) into it
(`owOpenBuildings`; `stats.solid`, `stats.open`). Each tile that the
town box crosses carries the edge barrier as a record `cls: 'edge'`
(0.5 m wide, 0.9 m high, just outside the box). The ground seam calls
`_openWall` for every wheel first: it fills the engine's wall fields
(`w`, `wi`, `wd`, `ws`, `wn`) and `wSolid`, which patch `WorldRoads
open walls solid` makes a wall whatever the Barriers option, so the
engine's own contact (`collideWallEdge`, the guardrail's) does the
rest. Two things the engine assumes matter here. `Ae.position` is the
middle of the **rear axle**, and each wheel answers only for its own
quarter of the body (front or rear half, on its side). If a wheel answers
for the whole body, a push on it levers another part of the body further
in and spins the car up. Second, the engine keeps a wheel's side of a
wall from the first `wd` it sees. So a wall new to a wheel is always
handed over on the allowed side, and a wheel held beyond it gets the wall
under a second id (`+10000000`). Near a building's corner the quarter's reach toward the nearest wall point overstates the contact, so unless that point lies in the quarter a wheel meets a wall only as deep as the quarter's deepest corner (WP24, Appendix AB.5; it only ever removes contacts). A start pose in a building or outside
the town moves to the nearest clear street (`open().start.moved`).
**Water and bridges** (WP23): water zones lie `OW_LIMITS.waterDepth`
(2.5 m) below the ground behind quay walls, and their shores are walls
(`OW_WATER_WALL` less the zone's index) except on a bridge's span. A
`bridge=true` street's stretch over water (`owWaterWorks`) gets a deck,
piers and a parapet either side: a one-sided thin wall (`OW_THIN_WALL`
less its index), none where it would stand on another bridge's
carriageway. Tunnels are drivable streets with a portal frame (drawn
only). `owTile` gives `tile.water` (`wet`, quays, decks, piers, portals)
and a `rail` record; `mkWaterWorksArrays` (`mapkit/mesh.js`) draws the
works, and `source-open.js` cuts the water out of a wet tile's ground
(alpha-tested), lays a water quad in the engine's sea material (taken
from the hidden `world.scene.sea`, as the lifted copy of
`scenery/water.js`) and keeps the horizon from writing
depth. `ground()` may return a list of meshes.
Bump `OPEN_VERSION` (now 4) and the counts
pinned in `packages/world-plan/test/open.test.js` when they give other
content for the same pack. `ScMapLayer` streams a tile source (`src.tiles`) in its own
order with `keep(c)`, a per-tile origin, a ground item (a third mesh with a
canvas texture of the land use, water included) and a ribbon lift per class
rank. The engine seams ask `WR_openC()` (constant per page) and do nothing
otherwise: `testGround`'s heightmap fallback takes the street code from
`_openGround` (road grip and `onRoad` on a carriageway or pad, the verge
band beside it, the ground raised by `_openKerb` on a sidewalk), `setPose`
takes `_openPose` (the start pose, then the nearest street on Reset), the
HUD odometer (`Bh.dist`) and the engine's wrong-way warning follow
`_openNode()` (patch `WorldRoads open odometer and wrong way`; the
warning comes on only on a street's own ribbon, never in a junction pad,
where `owNearest` gives the highest class rank), and the far-grid achievement stays off (the traffic tick runs the network traffic, below); the metrics' lane
offset comes from `_openLane` and they log no node index. Where the car is
is saved per pack in `localStorage['pd-open-pose:<pack>']` (`{ v: 1, x, z,
h, metres }`, every 2 s and on `pagehide`); the next load starts there
(`open().start.source` `'saved'`) unless `&openStart=` says otherwise, and
the odometer runs on. `WorldRoads.openForget()` (the panel's *Forget
position*) drops it; remove the key after browser tests. The API answers on
the network: `world.position()` (`node` null; `street`, `edge`,
`lateral`, `ground`, `odometer`, `wrongWay`), `world.road()` and
`road({ x, z, heading })` (`WorldRoads.locate`), `toLocal` / `toWgs84`,
telemetry `road`, `info().open` and `health()` on a failed pack. The
`Heightmap cache access guard` patch is the one change on every path: the
engine's heightmap cache threw once it overflowed without ever visiting
cell (0, 0), which only a road far from the origin does. It adds the missing
access record and is a no-op wherever the engine did not throw before.
**Network autopilot** (WP24, Appendix AB): the engine's autopilot drives
the network. Patch `WorldRoads open autopilot` returns early from its
`update(e)` through `WR_openAuto`, which asks
`WorldRoads._openDrive(x, z, heading, speed, dt)` for a target point and
speed, steers to it with the engine's own pure-pursuit formula and steering
lerp, and holds the speed with its accelerator and brake (no synthetic
keys). `packages/world-plan/src/open/drive.js` (pure) builds the drive's
network once per pack (`odCreate`: the route graph, so one-ways,
`THETA_MAX`, no U-turns and turn restrictions hold, and its *core*, the
largest strongly connected set of through-street arcs inside the town, so
there is no dead end and no way out), draws each next arc from a seeded
generator (the pack name; weighted to straight on and the same street),
and lays the line: the outer lane's offset, eased toward the smaller lane
at a joint and toward the kerb on a kerb-side turn, filleted, sampled every
metre, with speeds under `OD_LIMITS.latAcc` (2.4 m/s²) and braked back at
`decel`. `planRouteFrom` (`route/router.js`) plans a route from the arc
the car is on; `WorldRoads.openRoute(waypoints, options)` (API
`world.route`) follows it to its end, stops and emits `driveEnd`
(`worldDriveEnd`). The facade resets the car onto the nearest street after
3 s more than 6 m off its line or 6 s stuck, and counts `open().drive.stats`
(resets, off-street and wrong-way frames, the peak lateral acceleration).
Bump `OPEN_DRIVE_VERSION` (now 3) when the drive changes for the same pack,
seed and start. A driver takes a lane preference (`odDriver(ctx, seed,
lane)`, 0 the outer lane), and on a two-way street its line never comes
nearer the divider than `OD_LIMITS.centreClear` beyond the body
(`odLaneFloor`; a joint's easing and the wall shift both). Known gap:
tunnels have no roof.
**Open-world content** (WP25, worlds-plan Appendix AC): a content map of kind
`open` (`ingolstadt-01-open@2026.12` in `src/content/maps.js`) is pinned to
the pack id (`pins.world_sha256`, equal to `WORLD_OPEN_PACKS`) and has no
fingerprint or start node. A place is `<edge id>@<metres from the edge's first
point>` in `location.road_node_id` (`open/places.js`, pure: `opPlace`,
`opCarAt`, `opSearch` (Dijkstra over the drive's legal successors), `opPath`,
`opLine`). Its `road-graph.json` (`topology: 'network'`, the routable edges)
and `slots.json` (beside core edges) come from the pack:
`npm run world:open-content -- --pack ingolstadt-01@2026.12`
(`packages/world-plan/src/open/content.js`, Node only), and `world:check`
rebuilds them byte for byte; bump `OPEN_CONTENT_VERSION` when they change for
the same pack. The session asks the facade (`openPlace`, `openCarPlace`,
`openDistances`, `openPath`; `src/content/NetPlaces.js`): distances are
network metres, `navigate_to` hands the way to the autopilot (`odFollow`,
which stops at the place), and the rural and map-world paths do not change.
The console's nav and map apps draw the pack's streets round the car
(`WorldRoads.openStreetsNear`, `src/console/apps/OpenRoads.js`, `or` names;
the map's layer is cached world-space `Path2D`s).
**Open-world traffic** (WP25, worlds-plan Appendix AD): `open/traffic.js`
(pure, `OT_` / `ot`) simulates every vehicle as a driver of the network
autopilot with its own seeded turns and lane, following along its own line
(time headway, never faster than it could stop behind the lead) and taking
junctions by class, then turns across oncoming traffic yield, then from the
right (left in a left-hand world), with a deadlock breaker and no signals.
The facade owns the simulation (`WorldRoads._openTraffic`: `create`, `step`,
`spawnPoint`, `add`, `remove`, `eventPose`, `occluded`, `state`); the
traffic bundle's `NetTrafficManager` (`src/traffic/NetTrafficManager.js`)
draws the vehicles, spawns them out of view or behind a building, recycles
them past 450 m, applies contacts to the ego and fires the usual events.
`RoadTraffic` picks it at `_engineAttach` when `WorldRoads._open()`, and
`RoadTraffic._manager` names whichever manager is active (the API and the
console read it). The autopilot drives no faster than `sim.ego.cap`
(`follow` or `yield`) while the traffic stepped within 500 ms, and waiting
behind one is not being stuck; a stopped event is not seen by it, as on the
rural road. A failed pack has no traffic (`spawnStopped` answers
`engine_rejected`). Bump `OPEN_TRAFFIC_VERSION` when the traffic changes for
the same pack, seed and drive. Tests: `packages/world-plan/test/traffic.test.js`
and the facade test in `test/world/open.test.js`.
**Scale** (WP26, worlds-plan Appendix AE): a pack pinned with `regional:
true` (`ingolstadt-10k@2026.12`, 10 × 10 km, committed with its gzipped
source, so `world:check` re-imports it, with its content map
`ingolstadt-10k-open`) gets a regional index,
`owIndex(world, { regional: true })`. At load it builds only the global
part (streets, buildings, zones, ends by vertex, and coarse 64 m block
lists of segments, junctions, solid buildings and shores); the rest is
computed when first asked: a street's pads, ribbon, sidewalks and bridge
works and a building's open test are getters (`OwStreet`, `OwBuilding`),
each cell list (`grid`, `pgrid`, `wgrid`, `bwall`, `wwall`, `twall`,
`sgrid`) is an `OwCells` built per block, and `tiles.get(id)` memoises a
tile's record. Every answer equals the whole index's (the regional tests
in `packages/world-plan/test/open.test.js`); a pad's, sidewalk's,
railing's, span's and portal's id differs, never their order, so never
compare those ids across the two. `owPrepTile(index, ix, iz)` gives the
small steps that compute a tile ahead of the car; the map layer runs them
within its budget (`src.prepare(c)` before `items(c)`, and `src.prefetch()`,
the next ring out, once nothing wanted is missing). A cell list or tile
built outside them counts in `stats.lazy.miss`. `index.lazy.evict(x, z,
r, ms)` forgets what lies farther than `r` (tiles from `r −
OW_REGION.evictTile`) in one resumable pass, `ms` a call; `source-open.js`
calls it every 10 frames with 1.8 km and 0.5 ms. Anything forgotten is
computed again, equal. Ingolstadt
keeps the whole index, unchanged. The layer's warm-up ends once
`src.warmSet()` (the car's 3 × 3 tiles) is built (`stats.warmAt`, the
page's clock: the load time), the open ground is built in steps
(`src.groundSteps`), and `stats.slow` / `slowFrames` record layer frames
over 4 ms once warm, with their measured work and the time nothing in the
frame accounts for (`gap`: a pause). The open loader hashes the pack's
files with `crypto.subtle` and hands the digests to
`decodeWorldPack(files, { expect, hashes })`; map worlds hash in JS as
before. `odCreate`'s search is a binary-heap Dijkstra (same result).

**Map scenery** (WP16, worlds-plan Appendix S): a map world's buildings, side
streets and junction mouths. The plan is pure, in
`packages/world-plan/src/mapkit/` (`plan.js`: corridor replay, clearance,
side streets, chunks; `mesh.js`: building, street and sidewalk arrays and the
atlas layout; `MK_` / `mk` names). It replays the corridor instead of reading
live nodes (WP15 showed they are equal). `src/world/scenery/source-osm.js`
plans once in `adoptMap`, `build-buildings.js` (`ScMapLayer`) streams 16-node
chunks of two meshes against `SC_MAP_BUDGET_MS` per frame, and `atlas.js`
paints the facade atlas at runtime. Every kept footprint goes into the
`worldBuilt` raster: `_builtAt` (the `WR_builtAt` seam in `WR_nearTreeOk`) and
`_clearAt` keep trees out of buildings. Side-street mouths cut the kerb kit
through the frames' `gapL` / `gapR`, and their corners get kerb returns
(6 m down to 2.5 m, worlds-plan V.10) or, left square, paved pieces (V.11;
both in `state().map.returns`).
`state().violations` must stay 0, and `mapkit.test.js` pins Ingolstadt's
plan counts (pieces, walks, gaps, returns, square corners by reason,
paved and unpaved corners, the radius histogram, and a ground-cover check
of every return and square piece with no hole and no overlap): bump
`MK_PLAN_VERSION` (now 3) and update those counts,
and the bundle check in `test/world/map.test.js`, when the plan's output
changes. Map worlds use the `flat` terrain profile.

**Map water** (WP23 route half, worlds-plan AA.6): `adoptMap` builds a
carve of the pack's water zones (`packages/world-plan/src/water/carve.js`,
`WC_` / `wc`, pure: a sparse 2 m raster of signed shore distances, clipped
1.5 km round the pack, `WORLD_CARVE_REACH`). The `WR_carve` seam wraps the
S4 heightmap only when `WorldRoads._carveOn()` is true (a map world):
`getXZ` subtracts `_carve(x, z)` for two-argument (terrain) calls only. The
road's midline calls pass a third argument and keep the road's height,
so never route a terrain call through three arguments or a road call
through two. `WR_stamp` marks a node on a `bridge=true` edge over carved
ground `node.bridge` + `node.wrDeck` (`_bridge`); the two `WorldRoads
bridge deck` patches let the terrain stay below the road there.
`scenery/water.js` (`ScWaterLayer`, `SC_` / `sc`) draws 50 m squares at
the water line in a lifted copy of the engine's sea material
(`scLiftedSea`). They are squares, not one big quad, because the engine
fogs by vertex. The carve changes no file and no pin; bump `WC_VERSION`
and the stats pinned in `packages/world-plan/test/carve.test.js` when its
output changes.

**OSM import and world packs** (WP12, worlds-plan Appendix O) are Node-only so
far, in `packages/world-plan/src/`: `osm/` (Overpass query, parse, tag rules
with provenance, network, areas, `importOsm`), `geom/` (polygon helpers and
the ear-clipping triangulator; buildings are triangulated at import) and
`pack/` (`encodeWorldPack` / `decodeWorldPack`, fail closed; the pack id is the
SHA-256 of the canonical manifest). `pack/hash.js` is a copy of
`vehicle-content`'s canonical JSON and SHA-256 with `pk` names, kept equal by
a parity test. Bump `WORLD_IMPORTER_VERSION` when the importer's output for
the same input changes, and `WORLD_PACK_FORMAT_VERSION` when the file format
changes. The fixtures `test/fixtures/*.osm.json` are synthetic (not OSM data)
and generated: edit `test/fixtures/make-fixtures.js` and rerun it, or a test
fails on the stale file. Never commit a real Overpass response outside a
`worlds/<id>/<ver>/` pack with its ODbL `LICENSE` and `NOTICE.md`. Only
`pack/hash.js`, `pack/pack.js` (and `projection.js`) are bundled so far, for
the map loader; if more of these files are bundled, the `poly` / `tri` / `pk`
/ `PK_` prefixes keep their top-level names distinct.

**Routes, corridors and map chains** (WP13, worlds-plan Appendix P) are
Node-only too: `route/` (route graph and edge-based A*: one-ways, no U-turns,
turns up to `THETA_MAX`, validated restrictions), `corridor/reference.js`
(lead-in, merged and filleted corners, run-out), `corridor/march.js` (the
engine road marched along it, one quantised steer per node) and
`corridor/route-corridor.js` (tracking and self-proximity checks, lane and
decoration stamps per node), and `chain/chain.js` (`route.json` +
`corridor.json`, canonical JSON, pinned to the world pack's SHA-256). The world viewer imports
`chain/chain.js` and everything behind it in the browser, so keep them free
of Node built-ins. Bump
`WORLD_ROUTE_VERSION` whenever the router or corridor output for the same input
changes; `world:check` then reports every committed map as built by an old
router until it is rebuilt. The CLIs in `packages/world-plan/cli/` do the I/O:
`npm run world:import -- …` (Overpass fetch with retries and a generic client
name, or `--input`; `--keep-raw` keeps `source.osm.json`, `--keep-raw --gzip`
keeps it as `source.osm.json.gz`), `npm run world:route -- …` and `npm run
world:check`, which re-imports every `worlds/*/*` pack that keeps its source
(plain or gzipped) and rebuilds every `maps/*/*` chain, byte for byte and
offline. The CLIs compare a gzipped file by its text, never its bytes (gzip
output differs between zlib builds), and `.gitattributes` marks `*.gz`
binary. Committed: `worlds/ingolstadt-01/2026.12/` (WP14, worlds-plan
Appendix Q: 3 × 3 km round Ingolstadt's old town, real OSM data under ODbL
with its `LICENSE`, `NOTICE.md` and gzipped source) with the route
`maps/ingolstadt-01/2026.12/`, and the synthetic sample (MIT)
`worlds/fixture-town/2026.12/` (the `town` fixture) with
`maps/fixture-town-01/2026.12/`. Re-importing a real pack by hand needs the
exact options recorded in worlds-plan Appendix Q (the query text, including
`--timeout`, is pinned in the manifest). Map directories without a `route.json` (content
maps such as `synth-town-01`) are not chains and are skipped. The splash
credits the map data ("Map data © OpenStreetMap contributors (ODbL)", the
`OSM attribution` patches in `build-main.js`): keep it while any OSM pack
is shipped.

**Map content** (WP17, worlds-plan Appendix T): a map chain also holds the
content layer's `road-graph.json` (the corridor replay, nodes 0 to the route
end) and `slots.json` (zone types from the pack's land use; no slot near a
junction, in a building or on a street). They are derived, never captured:
`world:route` writes them with the chain (`packages/world-plan/src/chain/
content.js`, slot rules in `chain/slots.js`, shared with
`scripts/content/export-slots.js`) and `world:check` rebuilds them byte for
byte. They are not chain files, so they change no pin; bump
`MAP_CONTENT_VERSION` when their output changes for the same chain. The rural
`synth-town-01/2026.11/slots.json` must stay byte-identical
(`content.test.js`).

**Script load order matters** (see `index.html`): `cluster → metrics → lanes →
traffic → world → … → api → content → feedback → main`. The API bundle must
load after `lanes.js` and `traffic.js` (it delegates lane changes to
`LaneRoads` and traffic calls to `RoadTraffic`) and before the main bundle (so
`PromptDriveBridge` exists when the patched engine attaches handles).
`world.js` must load before the main bundle, which reads `WorldRoads` while
the engine module initialises (the saved-progress key). Preserve this order.

### The extension pattern

Every subsystem follows the same contract — mirror it for new work:

- A **facade** owns *user intent* + validation + persistence (`localStorage`) +
  its own settings-panel UI.
- The **engine reads/polls** the facade during generation or per frame.
- **Live state is published back** onto the facade for tools to read (e.g.
  `LaneRoads._resolved` / `._applied`; `PromptDriveBridge.handles`).

`src/lanes/LaneRoads.js` is the reference implementation.

### How engine patches work (`scripts/build-main.js`)

Patches are **anchored string replacements** via `replaceOnce(src, needle,
replacement, label)` (`scripts/lib/replace-once.js`). Rules:

- The `needle` must appear **exactly once** and match the source verbatim
  (whitespace included). If it's missing, the build throws
  `Patch failed: could not find anchor for "<label>"`; if it appears more than
  once, `Patch failed: anchor for "<label>" matched N times` — both are
  intentional, so a drifted or ambiguous anchor fails loudly instead of
  silently no-op'ing or patching the wrong place. The replacement is inserted
  literally (`$&` is not special). `npm run test:build` covers the helper and
  checks that rebuilding reproduces the committed main bundle.
- Before adding a patch, open `src-extracted/deobfuscated.js`, find a **stable,
  unique** anchor, and copy it precisely. Prefer multi-line anchors with
  surrounding context; verify uniqueness first.
- Keep patched-in code defensive (`try/catch`, `typeof X !== "undefined"`
  guards) — it runs inside the minified engine and must never break the game if
  a global is absent.

### Minified engine symbol map

The deobfuscated engine keeps the upstream's short names. The ones subsystems
hook into:

| Symbol | What it is |
| --- | --- |
| `Ae` | Ego vehicle controller (position, speed, steer, heading, `onRoad`, `setHeadlights`) |
| `Fe` / `We` | `VehicleConfig` (type, mode, grip/speed, seat, …); `.set(key, val)` |
| `jh` / `Nh` | `SceneConfig` (seed, scene, topography, skin, weatherIndex, LOD, FOV); guarded `.set` |
| `ce` | Autodrive observable; `.set(bool)` |
| `ie` / `te` | Units / `GameConfig`; `.set("Units", n)` |
| `zl` | World/scene manager (skins, weather, topography, generation) |
| `Ks` | Day-night cycle length |
| `Vl` | Speed control / cruise |
| `Y` | Input signals (`Y.signal.*`, read each frame) |
| `r` | THREE.js module import (in scope inside the controller class) |

These are registered on `PromptDriveBridge` at controller init (see the
`PromptDrive bridge attach` patch in `build-main.js`) — read from there rather
than re-deriving them when possible.

## Build & validate

There is no linter and only targeted test suites (`npm run test:content`,
`npm run test:world`, `npm run test:build`, plain `node --test`; `npm run
world:check` re-derives the committed world packs and map chains), so
**validation is: the build succeeds, the relevant suite passes, then the change
is verified in the browser.**

1. **Build.** Run the specific `build:*` for what you changed, then a full
   `npm run build` before finishing (it rebuilds everything in dependency order
   and will surface any broken patch anchor).
2. **Verify in the browser.** `npm run dev`, open the app, click **begin**, and
   confirm your change. Watch the devtools console for errors.
   - For API/agent-facing changes, use the test console at
     [`/api-test.html`](api-test.html) — it exercises static + dynamic config,
     metrics, and the live telemetry/event feed over `postMessage`.
   - To skip the *begin* splash for headless checks, load with `?autostart=1`
     (see [`API.md`](API.md)). Note: world generation is `requestAnimationFrame`-
     driven, so a **hidden/background tab pauses generation** — keep the tab in
     the foreground when verifying.
3. **Don't leave the app broken.** After browser testing that wrote to
   `localStorage` (e.g. a bad seed via static config), clear it so a fresh load
   works. A guided world persists in `pd-world-config` until you load
   `?world=rural` or call `WorldRoads.reset()`.

## Code style

- Plain ES modules in `src/*` (the build strips `import`/`export` and wraps each
  subsystem in one IIFE). No TypeScript, JSX, or framework.
- Match the surrounding file's conventions: comment density, naming, and the
  small-observable-store idiom used across `src/*`.
- Keep new engine-facing code defensive and side-effect-free until the relevant
  global is confirmed present.

## PR / commit instructions

- **Only commit or push when the user asks.** When you do:
  - Rebuild first (`npm run build`) and **include the regenerated
    `static/js/*.js`** in the same commit as the source change — source and
    built output must stay in sync.
  - Keep line endings LF (never introduce CRLF).
  - Don't edit `static/js/main.ca6b3355.chunk.original.js` (the minified upstream
    input for re-extraction) unless you are deliberately replacing the upstream
    bundle via `npm run extract`.
- Write focused commits; describe *what changed in source* and note that bundles
  were regenerated.
- Update docs alongside behavior changes: `README.md` for human-facing features,
  [`API.md`](API.md) for the integration API, and the relevant
  `*-plan.md` when the design shifts.

## Key files

| Path | Purpose |
| --- | --- |
| `index.html` | Runtime entry; `<script>` load order for all bundles |
| `src/*/` | Editable subsystem sources |
| `packages/*/` | Shared dependency-free packages (`vehicle-content`, `world-plan`) |
| `worlds/<id>/<ver>/` | World packs (`manifest.json`, `network.json`, `areas.json`, licence files, optional `source.osm.json`) |
| `maps/<id>/<ver>/` | Content maps (`road-graph.json`, `slots.json`) and map chains (`route.json`, `corridor.json`) |
| `scripts/build-*.js` | Build pipeline (one per subsystem + `build-main.js`) |
| `scripts/lib/replace-once.js` | Strict anchored replacement used by every engine patch |
| `src-extracted/deobfuscated.js` | Deobfuscated engine; input to `build-main.js` patches |
| `static/js/*.js` | **Generated** bundles (committed; never hand-edit) |
| `api-test.html` | Local API test console |
| `world-viewer.html`, `tools/world-viewer/` | World viewer: packs on a map, draft routes, the car's start node |
| `README.md`, `API.md`, `*-plan.md` | Human docs, API reference, design plans |
