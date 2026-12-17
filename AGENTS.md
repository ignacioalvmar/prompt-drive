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
| Traffic road actors | `src/traffic/` | `npm run build:traffic` |
| Guided worlds (`?world=`) | `src/world/` (+ engine seams in `scripts/build-main.js`) | `npm run build:world` (+ `build:main`) |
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
- `package.json` has **no runtime dependencies**, no dev dependencies, no
  test runner and no linter. Don't add a heavy toolchain without being asked; match the existing plain-ES-module +
  IIFE-bundle style.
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
generator needs a new `map_version`. Every registry map is pinned on the
native (rural) road: `checkLiveMap` fails with `map_mismatch` while a guided
world is active, and `map.apply` switches the stored world back to rural
before it reloads.

**Guided worlds notes** (design and status in [`worlds-plan.md`](worlds-plan.md)).
`WorldRoads` serves the engine one steering scalar per new road node, so the
single linked-list road follows a precomputed layout; everything downstream of
the midline generator is unchanged. A guided world also replaces the Hills
topography's terrain parameters with its own profile (seam S4), so the road
never meets water or steep ground. Highway, suburban and urban worlds take a
**relief ladder** rung (`TERRAIN_LADDERS` in
`packages/world-plan/src/terrain.js`): the engine passes the topography name
to `WR_terrain(topo, name)`, so road complexity changes only the hills;
bump `TERRAIN_LADDER_VERSION` when a rung changes. The Hills heightmap is
built through `WR_heightmap(seed, terrain, wi)`, the one place where height
layers wrap the engine heightmap (the terrain asks `getXZ` with two
arguments, the road's midline with three; keep that rule there).
`WR_groundAt(x, z, node)` repeats the near cells' road blend for scenery
built before the near grid reaches it (passed to scenery as
`h.groundAt`). The scene menu's entries are world kinds
(`WorldRoads._menu`); the engine's `sceneName` stays `Hills`. A world with a lane table (seam S3) stamps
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
**Journeys** (plan section D, M2; WP27, worlds-plan Appendix AF): `journey:<legs>` (`journey:country@3km>suburban@2km>urban@1km>highway`)
is one road through several scenes; a leg may name its own road complexity
(`suburban:hard@2km`). `packages/world-plan/src/journey/plan.js`
(pure, `JY_` / `jy`) compiles it per seed: each guided leg draws its
generator's features on its own stream, cuts them, turns back to the axis
heading of node 0 (axis u = world z) and ends on a whole node at the boundary
U_i; `features[i]` is a leg's feature source (an urban leg's walk). A
`country` leg is the suburban generator with `JOURNEY_COUNTRY_RULES`. A native
`rural` leg (a placeholder in the compiler: its boundary U_i is a line
across the axis) is the engine's own generator, joined to the plan at run
time by `packages/world-plan/src/journey/runtime.js` (pure, `JR_` / `jr`,
T2, worlds-plan Appendix AH): `gate(k, tail, back)` decides per tail node
whether the engine steers (`native`, `reseed` on a hand-back) or the plan
does (an `entry` arc after the latch past U_i, then `guided`, or a `bail`
back to the axis after a stall or a fence), and `map(n)` / `legStart(i)`
turn live nodes into plan nodes for stamps, decoration, scenery and the leg
event. Every journey runs the runtime (a live edit may add a rural leg), and
every journey has the building source and both street kits ready.
**Live edits** (worlds-plan Appendix AK): `editJourney` /
`journeyEditInfo` (plan.js) recompile the legs past a lock node with the
draws of the legs before it pinned and check that the road up to the lock
does not move; `runtime.replan(plan, k)` and `fixedAt(k)` follow. The
facade's `journeyEdit` asks the engine to take its road back to the
lock through `WR_retractNow` (patches `WorldRoads journey retract` and
`… retract overlap`): `WR_retractFloor` is the lowest node it may cut
(past the near grid, road meshes, far-grid lookahead and fine samples, plus
`WR_RETRACT_MARGIN`); `WR_farForget` drops the far grid's sunk road
tiles and repoints far cells holding a removed node to the tail;
`WR_regrow` catches up in bursts; `WR_farRegen` rebuilds far cells past a
changed relief band. The relief's rungs (`worldJourneyLive.profiles` /
`names`) only grow while a road runs, and bands on built ground stay.
Its seams in `build-main.js`: G1 `WR_gate(this)` instead of
`WR_on()` in the guided steer (with `WR_gateV`, `WR_reseed`), G2
`WR_floor()` on the retraction (`pl.resetIndex`), G3 the loader's *Bad
seed* restart off on gated worlds, and `WR_rawY` / `WR_rawD2` so the
bridge code reads raw heights during a load and a run alike (upstream read
smoothed ones in a run: a resume built another road). All are identity
without a rural leg. A rural leg's relief is the native Hills topography
(`TERRAIN_NATIVE_LADDER`, `terrainRung('rural', level)`), and bands next to
it are hosted in it. Bump `JOURNEY_RUNTIME_VERSION` when the runtime gives
another road for the same seed and spec. `test/world/engine-harness.js`
runs the built bundle's midline generator and heightmap in a Node VM
(nodes equal the browser's); `test/world/journey-sweep.js` is the go /
no-go sweep (`node test/world/journey-sweep.js --seeds 50 --json`) and
`journey-rural.test.js` runs a few seeds of it plus the rural pin. The facade (`WorldRoads.js`, journey section) serves the journey's
corridor as steers and writes the composed lane and
decoration tables into `worldActive` once compiled (`adoptJourney`, again
when `_engineBegin` names another seed): a slower leg's lanes and limit start
`JOURNEY_SLOW_LEAD` nodes early, and native roadside stands from
`JOURNEY_GAP_BEFORE` nodes before to `JOURNEY_GAP_AFTER` after every boundary.
`_terrain(level)` answers the first leg's rung with `journey`
(`profiles`, `origin`, `live` bands); `WR_blend` inside `WR_heightmap`
builds one engine heightmap per distinct rung and blends them by u, both
argument forms alike (keep the argument count passed through). Suburban and
urban legs plan their buildings through `scenery/source-journey.js`, which
shifts node indices into each leg's own suburb or urban source and keeps
chunk ids on the journey's chunk grid. Bump `JOURNEY_VERSION` when a (seed,
spec) gives another road; the id (`journey:v<version>-<fnv of the legs>`)
and progress key follow it. Tests: `packages/world-plan/test/journey*.test.js`
and `test/world/journey.test.js`. Each guided leg draws from its own stream
(`<generator stream>#journey/v1/leg<i>/draw<r>`), so a generator change moves
journeys too, and the golden hashes in `journey.test.js` change with it. The
500-seed proximity sweep is split over `journey-proximity-*.test.js` so the
files run in parallel.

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
either side of the axis). With a `kerbReturnMin` each corner steps down the radii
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
(recurrence, terrain profiles, lane stamps, decoration
profiles and raster, street and highway kits, synthetic generators, steer
corridors, the self-proximity check and the journey compiler) shared by tools and tests: plain ES
modules, no dependencies, no I/O. `scripts/build-world.js` also bundles
`packages/world-plan/src/terrain.js`, `stamps.js`, `deco.js`, `kits.js`,
`hwkit.js`, `synth/rng.js`, `synth/profile.js`, `synth/highway.js`,
`synth/suburban.js`, `synth/urban.js`, `corridor/steer.js`, `pack/hash.js`,
`constants.js`, `mapkit/plan.js`, `mapkit/mesh.js`, `suburb/plan.js`,
`urban/plan.js`, `recurrence.js`, `corridor/proximity.js`, `journey/plan.js`
and `journey/runtime.js` into `world.js`, in one scope with
`src/world/`, so keep those files free of imports (except of each other:
the synth generators import `synth/rng.js` and `synth/profile.js`,
`suburb/plan.js` imports `mapkit/plan.js`, `synth/rng.js`,
`synth/suburban.js` and `pack/hash.js`, `urban/plan.js` imports
`mapkit/plan.js`, `synth/rng.js`, `synth/urban.js` and `pack/hash.js`,
`journey/plan.js` imports the synth generators, `corridor/steer.js`,
`corridor/proximity.js`, `recurrence.js`, `terrain.js` and `constants.js`,
`journey/runtime.js` imports `recurrence.js`, `corridor/proximity.js` and
`constants.js`, and the build strips every import) and
their top-level names distinct
(`src/world/WorldPanel.js`, the settings-sidebar section, prefixes its names
`WP_` / `wp`; the scenery files use `SC_` / `sc`, `source-suburb.js`
`SC_SUBURB_` / `scSuburb`; `hwkit.js` uses `HK_` / `hk`; `synth/suburban.js`
uses `SU_` / `su`; `suburb/plan.js` uses `SB_` / `sb`; `synth/urban.js` uses
`UR_` / `ur`; `urban/plan.js` uses `UB_` / `ub`; `pack/` uses `pk` /
`PK_`; `mapkit/` uses `MK_` / `mk`; `journey/plan.js` uses `JY_` / `jy`; `journey/runtime.js` uses `JR_` / `jr`). The API side
(`world.*` config keys, `PromptDrive.world.*`, world events) delegates to the
facade: validation lives in `src/world/registry.js` (`WorldRoads.check`), not
in `src/api/`. `stamps.js` reproduces the engine's `laneSync` /
`laneRestampAhead` math bit for bit; its test compares the two, so change both
together. The engine seams (`WR_*` helpers and the patches after
them in `build-main.js`) must leave the rural path byte-identical: with no
world active, `content.map.check()` on `synth-town-01` must still pass. Saved
progress for a guided world lives under `<seed>_<scene>_<topo>_world-<id>_node`,
never under the rural key. Tests: `npm run test:world`.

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
`npm run test:world`, `npm run test:build`, plain `node --test`), so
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
| `maps/<id>/<ver>/` | Content maps (`road-graph.json`, `slots.json`) |
| `scripts/build-*.js` | Build pipeline (one per subsystem + `build-main.js`) |
| `scripts/lib/replace-once.js` | Strict anchored replacement used by every engine patch |
| `src-extracted/deobfuscated.js` | Deobfuscated engine; input to `build-main.js` patches |
| `static/js/*.js` | **Generated** bundles (committed; never hand-edit) |
| `api-test.html` | Local API test console |
| `README.md`, `API.md`, `*-plan.md` | Human docs, API reference, design plans |
