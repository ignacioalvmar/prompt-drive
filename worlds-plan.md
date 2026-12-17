# Worlds plan — highway, suburban, urban and OpenStreetMap map worlds

**Status:** design approved; WP0 (feasibility spike) done on 2026-12-03, results in Appendix E. WP1-WP3 (build hygiene, world-plan core, facade and guided road) done on 2026-12-03, results in Appendix F. WP4 (terrain) done on 2026-12-03, results in Appendix G. WP5 (stamps and lanes) done on 2026-12-03, results in Appendix H. WP6 (decoration gates) done on 2026-12-03, results in Appendix I. WP7 (API and panel) done on 2026-12-03, results in Appendix J. WP8 (scenery base) done on 2026-12-03, results in Appendix K. WP9 (synthetic framework and highway corridor) done on 2026-12-03, results in Appendix L. WP10 (highway kit, **Milestone A**) done on 2026-12-04, results in Appendix M. WP11 (right-hand traffic) done on 2026-12-04, results in Appendix N. WP12 (OSM importer and world packs) done on 2026-12-04, results in Appendix O. WP13 (router and corridor) done on 2026-12-04, results in Appendix P. WP14 (Ingolstadt pack) done on 2026-12-04, results in Appendix Q. WP15 (map runtime) done on 2026-12-04, results in Appendix R. WP16 (map scenery, **Milestone B**) done on 2026-12-04, results in Appendix S. WP17 (content integration) done on 2026-12-04, results in Appendix T. WP18 (suburban) done on 2026-12-04, results in Appendix U. WP19 (urban, **Milestone C**) done on 2026-12-04, results in Appendix V. Every scheduled WP is done. After WP19: the world viewer and draft routes (2026-12-04), in Appendix W. WP20 (open-world spike: drive every street of a pack) done on 2026-12-05, results in Appendix X. WP21 (open core) done on 2026-12-05, results in Appendix Y. WP22 (edges and collisions) done on 2026-12-05, results in Appendix Z. WP23 (water and bridges) done on 2026-12-05 in both modes, results in Appendix AA. WP24 (network autopilot) done on 2026-12-05, results in Appendix AB. WP25's content half (content and the console apps on the open network) done on 2026-12-05, results in Appendix AC. WP25's traffic half (traffic on the open network) done on 2026-12-05, results in Appendix AD. WP26 (scale) done on 2026-12-06 except its frame target, results in Appendix AE. WP27 (seamless journeys) stage T0a (the journey compiler) done on 2026-12-06, results in Appendix AF.
**Scope of this build:** this branch ships the guided worlds (WP0-WP11), the suburban and urban worlds (WP18, WP19) and journeys (WP27, plan section D). The OpenStreetMap map and open worlds (WP12-WP17, WP20-WP26, WP28, WP29, plan section E), the world viewer and draft routes (Appendix W), the Map Editor, the Scenario Builder and their local service are not in it; their sections below stay as the design record for that work, which continues separately. Files, commands and API members they name (`worlds/`, `world:*` scripts, `world.map`, `open:` specs, `studio/`, `tools/world-viewer/`, …) do not exist here.
**Audience:** AI coding agents implementing and verifying the work packages in §6. Every claim is anchored to a file (and line where load-bearing). `D` = `src-extracted/deobfuscated.js`. Verify anchors before patching — line numbers drift.

Companion docs: [`AGENTS.md`](AGENTS.md) (build pipeline, extension pattern, engine symbol map), [`API.md`](API.md) (integration API), [`docs/plans/worldrive-spec-content-packs-and-shared-vehicle-tools-v1.0-contract.md`](docs/plans/worldrive-spec-content-packs-and-shared-vehicle-tools-v1.0-contract.md) (content packs; names `wgs84` / OSM as the future extension point).

---

## 1. Purpose & scope

Prompt Drive generates one kind of world: a single endless rural road (Hills; the engine's Off-world scene is not offered, §4.4) grown node by node from a seeded heightmap. This plan adds

1. **synthetic highway, suburban and urban worlds**, endless and seeded like the rural ones, and
2. **map worlds** built from an OpenStreetMap extract, so the generated road follows a real layout and the surroundings follow real building footprints and land use (first target: Ingolstadt, Germany).

**Decisions already taken:**

| Decision | Choice |
| --- | --- |
| Junctions | The drivable road follows a planned route (turns included). Side streets are visible, not drivable. Branch choice at junctions is a later phase |
| OSM source | Pinned, versioned packs built by a Node CLI and committed. An in-app picker comes later and reuses the importer |
| Order | Foundation → highway → Ingolstadt → suburban / urban |

**Out of scope:** free roaming on a road graph; drivable or trafficked side streets; pedestrians; stateful traffic lights; elevation data (since added: Appendix AG), tunnels and grade separation; runtime calls to Overpass or Nominatim; Web Workers; new npm dependencies; new engine scene or topography names.

---

## 2. Prompt Drive today (what the design has to live with)

### 2.1 The road is one chain, grown by a steering walk

- Road state `si` (D:3219): `{head, tail, vehicleNode, vehicleIndex, discretisedTail}`; a doubly linked list with contiguous integer `i`.
- Generator `ul` (D:13637). `ul.update()` (D:14547) adds at most one node per frame; the loader (D:13764) pre-generates until `tail.i ≥ initialNode + mt`, and `mt` is 2000 nodes at every LOD (D:2866-2916).
- `extendMidline()` (D:14004) has two halves:
  - D:14013-14344 decide **one scalar**, the steer `cl.bT`, from heightmap feelers, slope limits, a pull toward the start heading, four turn trackers that retract the tail, and water / bridge logic.
  - D:14345-14425 turn `cl.bT` into a node. With `rl = 0.463`:
    `bDir = wrap(tail.a − bT·rl)`, `c = tail.p + 5·dir(tail.a)`, `p = c + 5·dir(bDir)`, where `dir(a) = (cos a, sin a)` in `(x, z)`.
- So the centreline is a **uniform quadratic B-spline**: control points `c_k` 10 m apart, nodes at the side midpoints, 10 fine samples per node (`ps` / `ns`, D:13908-13993).
- The `straight` topography simply forces `cl.bT = 0` (D:14342). That is the native precedent for overriding the steer.
- Node fields: `i, p, a, da, t, c, n, w, g, gfa, h, ps, ns, bridge, o`, lane stamps `laneTotal, laneDivRatio, laneEgoRatio, laneWidth, laneIsDefault`, and later `lWallDist, rWallDist`.
- Frame: `+n` is the driver's **right** (D:13997-14001). `bT > 0` turns **left**.

### 2.2 Everything else hangs off that chain

| Consumer | Dependency | Where |
| --- | --- | --- |
| Projection `ii`, closest node `ti` | Walk `prev` / `next` from a hint node | D:3304, D:3228 |
| Near terrain | 10 m cells spawned along road nodes; each vertex flattened by projecting onto the road with the cell's `originNode` | D:15015-15458, D:3694-3747, `lerpHeight` D:3595 |
| Far terrain | Raw heightmap tiles, streamed by node index; a trench is cut 1000 nodes ahead | D:15466+, D:15694 |
| Physics / on-road | `testGround` → `ii` with the cell's `originNode`; analytic heightmap off-corridor | D:15150-15210 |
| Walls, signs, bridges, cat's eyes | Keyed by node index and per-node gradients | D:7338, D:7501, D:7814, D:7897 |
| Trees, grass, bushes | Per near cell, by distance to the road edge | D:9380-9559, D:10322 |
| Lanes | Global `LaneRoads` intent stamped on every new node; `laneRestampAhead` rewrites everything 60 nodes ahead on a config change | D:3006-3150 |
| Autodrive | Follows `targetNode.ps[]`, speed from summed `da` | D:18165-18460 |
| Traffic | Arc position `node.i + t`, walks `next` / `prev`, spawn lane from the **global** layout | `src/traffic/TrafficManager.js` |
| Metrics | Lane centre from the **global** `LaneRoads._resolved` | `scripts/build-main.js:283-338` |
| Map / Nav apps, HUD worm | Walk `vehicleNode → next`; assume 10 m per node | `src/console/apps/MapApp.js:36`, `NavApp.js:349`, D:22964 |
| Content layer | Pins a map as scene config + geometry fingerprint; `road-graph.json` is exported **from** the engine and only verified against it | `src/content/maps.js`, `src/content/RoadGraph.js` |

### 2.3 Facts that shape the design

- **No hook supplies road geometry today.** `maps/synth-town-01/2026.11/road-graph.json` is output, not input.
- **Multi-lane roads are left-hand traffic.** The ego / forward side is the positive signed-lat side, applied along `−n`, i.e. visually left (`laneSync` D:3056; `src/traffic/TrafficManager.js:140-145`).
- **The heightmap is a pure function** of `(x, z, seed, params)` (`wi`, D:4295). The engine only calls `getXZ`, `getXZLayer` and reads `midlineDepth`. A hidden `flat` topography exists (D:4872-4882).
- **Lighting is stock three.js**: ambient + hemisphere + directional lights, two headlight spotlights, `scene.fog` (D:2974-2976, D:1945-1958, D:2955). A plain Lambert material is lit, darkened at night, fogged and headlight-lit correctly. Shadows cover only the ego.
- **three.js is r144 with 50 mangled one-letter exports** (Appendix C). `Shape`, `ExtrudeGeometry`, earcut, `BufferGeometryUtils`, `CanvasTexture` are not exported.
- **No building, kerb or facade assets exist.** Models are a handful of OBJ files; trees are billboards.
- **The site is 100% static**, zero dependencies, no bundler, no workers, no service worker (`vercel.json`, `package.json`).
- **Name-keyed engine tables break on new topography names** (autodrive bendiness `Qd` / `Hd`, fastest-mile records, the menu). The unmerged branch `origin/claude/procedural-map-generation-expansion-4tqv5w` needed nine patches for that.
- **`src/integration/bridge.js` (`sim_*` postMessage fields) is dead code**: no build script lists it (`scripts/build-api.js:18`).
- **`replaceOnce` does not check uniqueness** (`scripts/build-main.js:17-22` tests `includes` and replaces the first match).

---

## 3. Review of the earlier analysis (`writing-block.md`)

**Kept:** the diagnosis (one ordered centreline that every subsystem walks); the route-corridor idea; one shared representation for synthetic and OSM data; raw OSM node ids for topology; lane-tag provenance; committed fixtures; local metric projection; ODbL attribution.

**Changed or rejected:**

| # | Earlier claim | Finding |
| --- | --- | --- |
| 1 | Build `WorldGraph` / `LaneGraph` / `RoadReferenceService` first, then "get graph driving correct" | Front-loads the riskiest work. The engine is not a renderer of a road model: terrain, physics and decoration are all built by projecting onto the one chain (§2.2) |
| 2 | Wrap the legacy generator as a provider | It is a greedy backtracking walk; it cannot emit a graph, and touching it invalidates the pinned map (`AGENTS.md`: generator changes need a new `map_version`) |
| 3 | Sample the route into engine nodes | Nodes must satisfy the B-spline recurrence. Steer the generator instead (§4.1) |
| 4 | East → X, North → Z | Mirrors the map. Must be North → −Z |
| 5 | (not mentioned) | Left-hand traffic today; right-hand needed for Germany |
| 6 | (not mentioned) | Highway needs no graph at all |
| 7 | Extend the `sim_*` bridge | Dead code; use `src/api/config.js` + `src/api/PromptDriveApi.js` |
| 8 | Overpass / Nominatim at run time | Not reproducible, leaks participant IPs, unreliable. Pin packs instead |
| 9 | Workers, PMTiles, Planetiler, `polygon-clipping`, `earcut`, `osmtogeojson` | Out of proportion for a zero-dependency static site |
| 10 | New `scene.sceneName` values | Use a separate `world.*` domain on top of Hills (§4.4) |

---

## 4. Target architecture

### 4.1 Principle: keep the single road, steer it

A new subsystem supplies `cl.bT` from a precomputed table instead of the heightmap feelers. Every downstream system keeps working because nodes are still produced by the engine's own tail code. The recurrence is pure math, so a corridor (node `x, z, heading, arc`) is computed and tested in Node. Replaying it over the committed `synth-town-01` graph reproduces all 1,485 steps within 2.2 cm (limited by the graph's rounding).

```
OSM extract ─ import CLI ─► worlds/<id>/<ver>/   network + areas (ODbL)
synthetic generator (seed) ─┐        │ route (waypoints, A*)
                            ▼        ▼
                  reference polyline ─► corridor builder (fillet + march)
                                                │  steer table bT[k], stamps, origin
                    maps/<mapId>/<ver>/corridor.json  (+ road-graph.json, slots.json)
                                                ▼
   window.WorldRoads (src/world/) ──► engine seams S1-S7 ──► existing single-road engine
            └── scenery (src/world/scenery/): kerbs, side streets, junction patches,
                buildings, highway kit; streamed in 80 m chunks along the road
```

### 4.2 Parts

| Part | Location | Role |
| --- | --- | --- |
| World-plan core | `packages/world-plan/` — ES modules, no dependencies, no I/O in `src/` (mirrors `packages/vehicle-content/`) | `constants`, `recurrence`, `projection`, `geom`, `osm/*`, `route/*`, `corridor/*`, `chain/*`, `synth/*`, `pack/*`, `cli/*`, `test/*` |
| Runtime facade | `src/world/` → `static/js/world.js`, global `WorldRoads`, loaded after `traffic.js` and before `api.js` | Intent + validation + `localStorage` + panel (the `LaneRoads` pattern); pack loader; steer / stamp / terrain providers; scenery |
| Engine seams | `scripts/build-main.js` `replaceOnce` patches | §4.3. With no world active the engine path is unchanged, so pinned maps keep their fingerprint |

Seams are build-time patches, not in-place edits of `D`: `scripts/extract.js` regenerates `src-extracted/`, and a patch fails loudly on anchor drift.

### 4.3 Engine seams

Helpers `WR_on()`, `WR_steer(k)`, `WR_stamp(node)` … are injected once (typeof-guarded, try / catch) before `const laneNextWidth = prevW => {` (D:3138).

| Seam | Anchor | Change |
| --- | --- | --- |
| **S1 steer** | After `cl.gradLon /= dl;` + `cl.bT = 0;` (D:14035-14036); before `if (this.isStraight) {` (D:14342) | Wrap the native steer logic in `if (!WR_on()) { … }`, then `if (WR_on()) cl.bT = WR_steer(si.tail.i);`. Feelers still run, so `gradLat` / `gradLon` stay meaningful. Trackers, retraction and bridging are skipped. `WR_steer(k)` returns the steer that creates node `k+1`; non-finite becomes 0 |
| **S2 origin** | `getOriginPose(e = 0) {` (D:16334); `a: Math.PI / 2,` (D:13877) | Plan origin and heading. Also avoids `while (n < 20 || o > 0.5)`, which never ends on low terrain. First 6 steers must be 0 (the car spawns at head + 5) |
| **S3 stamps** | After `laneStampNode(i);` (D:14386) and `laneStampNode(si.head);` (D:13890); early return in `laneRestampAhead` (D:3110) | `WR_stamp(node)` may set `w`, lane fields, `vmax`, `lWallDist` / `rWallDist`, decoration flags, road class, junction flag, edge id. Map worlds lock lanes (`lanes` returns `world_controlled`); synthetic kinds just set the default `LaneRoads` intent. *Done in WP5* (Appendix H) for the lane fields, `w` and `vmax`: any world with a lane table locks lanes, and `laneSync` (D:3036) also ignores the stored intent there, so the global half-width `Yt` stays the topography's |
| **S4 terrain** | `this.heightmap = new wi(e, Vs.topography[s].heightmap);` + `bt(…)` + `Vt(…)` (D:10693-10705) | Build the heightmap, smooth window and road width from the world's terrain profile (`WR_terrain`) instead of the topography's. *Done in WP4 as parameter substitution* (Appendix G): the heightmap is a pure function of (seed, parameters), so no wrapper is needed yet. A wrapper (O(1), allocation-free, above 6 m near the road) comes with DEM or river carving |
| **S5 decoration** | Walls D:6030-6069; `addObject` D:6346; flatten D:3600 and D:3717-3728; near trees D:9426; grass / bushes D:9495; far trees D:10322; cat's eyes D:10908 | Per-node flags, apron (flatten) width, `veg(x, z)` returning 0 none / 1 grass only / 3 all. Called about 7k times per second: band rule from a corridor spatial hash. *Done in WP6* (Appendix I) as a per-node profile (`node.wrDeco`) from a decoration table, gates at each placement site, and a 10 m clear raster for far terrain. The apron moves to WP8 |
| **S6 keys** | `getConfigKey() {` (D:13329) and `src/api/PromptDriveApi.js:487-500` | Append `WorldRoads.progressSuffix()`; rural has no suffix. Gate `checkRecordBreak` (D:17465) in world mode |
| **S7 lifecycle** | Beside `trafficTick` (D:20948); `pregenerate` (D:20586) | `_engineAttach(handles)` lazily from the per-frame tick once `si.vehicleNode` exists (the `RoadTraffic` pattern, not the bridge attach), `_engineUpdate(dt)` every frame, `_engineReset()` on regenerate. *WP9:* `_engineBegin({ seed })` from the midline's `reset(e, t)`, right after `this.rand = new window.alea(e);`, before the first steer (`WR_begin`, L.1). Only called while a guided world is active |

First-party changes that go with S3: the metrics patch reads `vehicleNode.laneEgoRatio * w` and `.laneWidth` (as autodrive does, D:18251-18262); `TrafficManager._trySpawn` (`:298-343`) picks from `_laneCount(node, dir)`; autodrive and traffic honour per-node `vmax`. *As built in WP5* (H.1): the metrics interpolate the lane fields along the segment like `w`; traffic counts whole lanes (`_fullLanes`), holds a vehicle whose lane ends at the carriageway edge and zip-merges it into the next lane.

### 4.4 Config and API

- New **static** domain: `world.kind` = `rural | highway | suburban | urban | map`, `world.map` = `"<mapId>@<ver>"` (implies `kind = map`). `scene.sceneName` stays `Hills`, so seasons, time of day and weather keep working. `scene.topography` is ignored for non-rural kinds; `scene.seed` seeds synthetic kinds and does not affect map geometry; `scene.startNode` is clamped to the route.
- Registration: `FIELDS` in `src/api/config.js:73`; `snapshot` (`PromptDriveApi.js:82-130`); `commitStagedField` (`:410-483`) delegates to `WorldRoads.set` (key `pd-world-config`); `progressNodeKey` (`:487-500`).
- `PromptDrive.world = { get, set, apply, list, info, position, toLocal, toWgs84 }`. It must not duplicate `PromptDrive.content.map.*` (`src/content/VehicleContent.js:115-158`). Events: `worldReady`, `worldError`, `worldEdge`, `worldRouteEnd`.
- Telemetry gains `road = { node, edge, name, maxspeedKmh, junction, lat, lon }`.
  *As built (WP15, R.4):* map worlds fill `edge`, `name`, `junction`, `lat` and `lon`. `world.position()` gains `edge`, `lat` and `lon`. `world.toLocal` and `toWgs84` answer on a loaded map world. A third call, `world.road(k)`, gives the OSM edge under any node. `worldEdge` fires when the car moves onto another edge, and `worldError` gains `kind:'load'`.
- Query params `?world=` and `?map=`, persisted like `?seed` / `?topo`.
- Panel: `src/world/WorldPanel.js`, injected like `src/lanes/LanePanel.js`. It replaces the engine's scene menu (scene, road complexity, seed) as the place to pick a world.
- **Hills is the only scene.** The engine's Off-world scene (`Planet`) was removed on 2026-12-03: its meshes and textures (`marsrock.obj`, `marsmarker.obj`, `marsbarrier.obj`, `earthrise.webp`, the `mars_*` / `venus_*` / `moon_*` textures, `road_offworld.webp`, …) are not in `static/media/`, so its loader waited forever and the engine showed "Critical Error" (`LOAD ERROR: Stuck at progress scene, 0.32`). The choice was saved and the error screen's reload only changes the seed, so every later load failed too. `scripts/build-main.js` now offers Hills only in the scene menu, loads a stored `Planet` as Hills and refuses a live switch to it; `scene.sceneName` accepts `Hills` only.
- **`api-test.html` map controls** (requested while testing WP4), on the Static tab: seed with a random-seed button, road complexity, guided world (kind, test table or custom spec, map pack), start node, a "load map now" button that applies only these fields and reloads, and a "recover" button that resets the scene and world and reloads. Recover must work while the sim shows "Critical Error": `config.set` and `config.apply` need no engine, but the console only counts the sim as connected once `get` returns a scene. Seeds should be validated at stage time (the engine rejects empty seeds and seeds containing `?` or a space).

### 4.5 Data

| Directory | Contents | Licence |
| --- | --- | --- |
| `worlds/<worldId>/<ver>/` | `manifest.json` (projection, per-file sha256 of canonical JSON, `osm_base`, query text, importer version, provenance counts), `network.json`, `areas.json`, `LICENSE`, `NOTICE.md` | ODbL 1.0 |
| `maps/<mapId>/<ver>/` | `route.json`, `corridor.json` (origin, heading, int16 steer table `round(bT·1e4)`, run-length stamps, minimal edge table, building exclusions), `road-graph.json`, `slots.json` | ODbL when OSM-derived |

- Coordinates: WGS84 → ECEF → ENU at a pinned origin. `x = east`, `map_local y = world z = south` (north is `−z`). Compass bearing = `a + 90°`.
- Encoding: JSON, integer decimetres, delta-encoded arrays, string table for names. Budget 5 MB per file; central Ingolstadt (3 × 3 km) is estimated at 2-3 MB total.
- One world can serve several maps; a map is exactly one pinned chain, which is what the content layer already expects (`src/content/maps.js:40-42`).
- The loader fails closed (blocking overlay + `worldError`); it never falls back silently.
- *As built (WP12, O.2):* a text file's hash covers its LF-normalised text; the pack's identity is the SHA-256 of the canonical manifest, which pins every file. Maps pin a world by that id. Packs from a test fixture carry an MIT `LICENSE` instead of ODbL.
- *As built (WP13, P.4):* `route.json` holds the request (waypoints, router options, hand) and the route found; `corridor.json` pins `route.json` by its hash and holds the start pose, the steer table as runs of `[count, round(bT·1e4)]`, lane and decoration runs, edges and junctions per node, and a report. Both are canonical JSON, so `world:check` rebuilds them byte for byte. A pack may keep its Overpass response as `source.osm.json` (not in the manifest) so it can be re-imported offline. Building exclusions come with WP16, `road-graph.json` and `slots.json` with WP17.
- *As built (WP14, Q.2):* central Ingolstadt (3 × 3 km) measures 2.52 MB (network 1.43 MB, areas 1.09 MB), 0.36 MB gzipped in transit. A real pack keeps its response gzipped, as `source.osm.json.gz` (6.66 MB → 0.89 MB).
- *As built (WP15, R.2):* the build pins a map by `corridor.json`'s text hash, `route.json`'s canonical hash and the pack id (`WORLD_MAPS` in `src/world/registry.js`). The runtime fetches `corridor.json`, `route.json`, `manifest.json`, `LICENSE` and `NOTICE.md` (about 15 KB) and checks them as a chain. Any failure blocks the load with a dialog and `worldError` (`kind:'load'`). `network.json` and `areas.json` (2.5 MB) wait for the scenery that needs them (WP16).
- *As built (WP16, S.2):* the runtime now fetches `network.json` and `areas.json` with the chain and decodes them with `decodeWorldPack` against the pinned pack id; they fail closed like the rest. The corridor carries no building exclusions: the browser replays the corridor and applies the clearance rule itself (§4.8), so `corridor.json` and `WORLD_ROUTE_VERSION` are unchanged.
- *As built (WP17, T.2):* `road-graph.json` and `slots.json` are derived from the chain, not captured from the sim. `npm run world:route` writes them beside `route.json` and `corridor.json`, and `world:check` rebuilds all four byte for byte. They are not chain files (`MAP_CHAIN_FILES`), so they change no pin. The graph covers nodes 0 to the route end; the content layer appends live nodes past it as the car drives on. Ingolstadt's graph is 55 KB and its slots 8 KB.

### 4.6 Corridor builder

1. Reference polyline: route edges (map worlds) or a seeded generator (synthetic).
2. Fillet every corner at `R_FILLET`, reject deflections over `THETA_MAX`.
3. March 10 m chords along the filleted reference (control points lie on it).
4. `bT = −wrap(a_des − a_k) / 0.463`, clamp to `±BT_MAX`, quantise to 1e-4, advance with the shared `recurrence.js`. Closed loop, so quantisation error does not accumulate.
5. Emit stamps as run-length segments and apply the engine's 9-node smoothstep taper (D:3122-3129) so offline `half_width` equals live.
6. Append an endless synthetic run-out.

Fillet at the minimum R = 15 m: a 60° corner sets back 8.7 m and cuts 2.3 m; 90° sets back 15 m and cuts 6.2 m; 105° sets back 19.5 m and cuts 9.6 m. At the preferred R = 20 m: 11.5 / 3.1 m, 20 / 8.3 m and 26.1 / 12.9 m. WP0 measured the autopilot within 0.6 m of its lane centre at 20 m and within 0.9 m at 15 m (Appendix E.5), so the builder uses 20 m where the junction has room and falls back to 15 m.

*As built (WP13, P.3):* before filleting, kinks of one hand that are too close for R = 15 m merge into one corner (a chamfered corner, a curve drawn in short pieces), and a jog between opposite kinks is smoothed away if that moves the line at most `JOG_TOL` = 1.5 m, else rejected. Small kinks (≤ 20°) take longer fillets so drawn curves come out even. On a straight piece the march holds the straight's heading while the road is within 2 cm of it, instead of aiming every node (which made the steer chatter ±1 quantum). The road must stay within `TRACK_BOUND` = 1 m of the reference. The run-out is the facade's own: after the steer table the road runs straight; the reference has 300 m of run-out to aim along, and self-proximity is checked 320 nodes past the table.

### 4.7 OSM import rules (v1)

- One bbox Overpass query: drivable `highway` ways with node ids (topology), restriction relations (stored, not enforced), buildings / landuse / water / parks with inline geometry.
- Vertex = node used by two or more highway ways, or a way end. Split there, merge degree-2 vertices with equal attributes. Edge id `e<way>_<k>`.
- Routable: `motorway` … `living_street`. `service` is scenery only. `access = no | private` is not routable.
- `oneway = -1` flips geometry at import. `lanes:forward / backward` are stored relative to the way and swapped when traversed against it.
- Lanes and width carry provenance `explicit | derived | heuristic`, clamped to engine limits (1-5 forward, 0-5 backward, 2.4-3.75 m; `src/lanes/config.js`).
- Roundabouts under 25 m radius collapse to one junction vertex.
- Dual carriageways stay as two one-way edges; the corridor follows one, the other is scenery.
- Flat world: tunnels flattened, `layer` stored, engine `bridge` flag not used in v1.
- Buildings: height from `height`, else `building:levels × 3 m`, else a kit default with hashed variation. Footprints are simplified and **pre-triangulated by the importer** (holes included), so the browser needs no triangulator.
- Zones for slots: landuse polygon at the slot → `residential | commercial | highway | rural`.
- *As built (WP12, O.1):* access is read from the most specific of `motorcar`, `motor_vehicle`, `vehicle`, `access`, and `agricultural`, `forestry`, `emergency` and `military` also block a route. A roundabout's size is the radius of a circle of equal area. Restriction `via` nodes, collapsed roundabouts and mini roundabouts are never merged away. Signals, stop and give-way signs are kept as points. Zones keep a finer kind (`residential`, `commercial`, `industrial`, `rural`, `forest`, `green`, `water`, `other`); WP17 maps them to slot zones. A building without a height gets `h: null`, and its default is picked by the scenery (WP16).
- *As built (WP17, T.3):* a slot on a motorway or trunk edge (or their links) is `highway`. Otherwise the smallest land-use zone under the slot decides: `residential` → `residential`, `commercial` or `industrial` → `commercial`, `rural`, `forest`, `green` or `water` → `rural`. Where no zone covers the slot (or only `other`), 3 or more buildings within 50 m make it `residential`, else `rural`.

### 4.8 Scenery

- `src/world/scenery/`: `three.js` (export resolver with behavioural asserts), `env.js` (lights, fog, night factor, `groundY`, road-material clone), `geom.js`, `rng.js`, `kits.js`, `plan.js`, `source-synth.js`, `source-osm.js`, `atlas.js`, `build-ground.js`, `build-buildings.js`, `build-highway.js`, `props.js`, `Scenery.js`.
- Chunk = 8 corridor nodes (about 80 m), one `Group` per chunk with merged static meshes. Buildings live in `[i−16, i+80]` nodes (capped by fog), ground in `[i−16, i+32]`. Builds are time-sliced on the main thread. *Highway as built (WP10, M.1):* 20-node chunks in `[i−12, i+88]`, two meshes each (the kit, and its paving in the engine's road material), one build per pass.
- Road-adjacent geometry (kerbs, junction patches) is built from **live** node `ps / ns / w`; everything else from `env.groundY`, a replica of `lerpHeight` (D:3595-3622).
- Junction patch: an unmarked quad over the engine ribbon using a clone of the engine road material, so colours match at every time of day. Decals use `polygonOffset` and a distance cap (depth precision is about 2 cm at 330 m).
- Buildings: per-floor wall bands, plinth below ground, flat or gable roofs, one Lambert material with a runtime canvas facade atlas and an emissive map for lit windows. No new lights.
- Props: global `InstancedMesh` pools. Street trees reuse the engine tree material.
- Budget over the measured baseline (89 draw calls, about 743k triangles at default LOD): +40 draw calls, +80k triangles, ≤ 2 ms build work per frame while moving.
- Clearance: a footprint closer than `sidewalk + 0.3 m` to the corridor is shrunk along the corridor normal (≤ 2.5 m), otherwise dropped and paved. `state().violations` must be 0.
- *Map worlds as built (WP16, S.1-S.4):* the plan is pure and lives in `packages/world-plan/src/mapkit/` (`plan.js`, `mesh.js`); the runtime files are `source-osm.js`, `build-buildings.js` and `atlas.js`. The plan replays the corridor instead of reading live nodes, because WP15 showed the live road equals the replay. Chunks are 16 nodes, in range from 80 nodes ahead to 16 behind the last node that comes within range, two meshes each (buildings and sidewalks in one Lambert material with the facade atlas, street ribbons in the engine's road material). Junction patches are the side streets' own ribbons, run 0.6 m onto the carriageway, with a gap in the kerb and sidewalk on that side. Building work is cut into items (one building, one ribbon piece or one sidewalk) against the 2 ms budget. Map worlds stand on level ground (the `flat` terrain profile). Props (`props.js`) are not built yet.

### 4.9 Kits (shared by synthetic and map worlds)

| Kit | Cross-section outward | Frontage | Vegetation clear, grass / trees (m) |
| --- | --- | --- | --- |
| motorway | Guardrail, verge 8 m, optional noise wall | None within 15 m | 1.5 / 10 |
| arterial.urban | Kerb, optional parking 2.2 m, sidewalk 3.0 m | Street wall, 4-7 floors, shop band | 25 / 120 |
| street.urban | Kerb, sidewalk 2.2 m | Street wall, 3-5 floors | 25 / 120 |
| street.suburban | Kerb, verge 1.0 m, sidewalk 1.6 m | Detached, setback 6-9 m, lot 16-22 m, gable | 12 / 45 |
| industrial | Kerb, sidewalk 2 m | Boxes 30-60 m, setback 10-20 m | 20 / 80 |
| rural | Engine default | None | Engine default |

OSM supplies geometry, class and zone; the kit fills widths, heights, style and props.

*Motorway as built (WP10, Appendix M):* the engine carriageway is one-way. Outward on the driver's left: a 2.5 m hard shoulder, a W-beam guardrail, and a noise wall where one is placed. On the driver's right: a 4 m paved median with a concrete barrier, then the mirrored carriageway (as wide as the engine's, with as many lanes), its hard shoulder, guardrail and noise walls. Overpasses, gantries and noise walls are laid out from the scene seed. The guardrail and the median barrier stop the car (node wall distances). Grass grows from 20.5 m, trees from 27 m (M.1).

### 4.10 Synthetic kinds

Each kind is a seeded, index-addressable generator of reference-polyline chunks (1,024 nodes, memoised) fed to the same corridor builder. It must be a pure function of the node index, because the loader fast-forwards and the engine can restart.

| Kind | Reference shape | Self-avoidance |
| --- | --- | --- |
| highway | 0.5-3 km straights, arcs R 600-2,000 m | Heading within ±60° of the drift direction |
| suburban | 80-300 m straights, arcs R 40-200 m, junction every 80-200 m | Heading within ±100° |
| urban | Lattice walk, 60-150 m blocks, 90° turns | Never heads back; no E↔W reversal without a N step |

*Highway as built (WP9, Appendix L):* each curve turns 12-45° on an arc of R 600-2,000 m between two clothoid transitions of R/8 (80-250 m); curves near the ±60° limit turn back toward the drift direction. The layout is a curvature profile, quantised straight to steers, with no reference polyline in between (L.4).

*Suburban as built (WP18, Appendix U):* the collector uses the highway's machinery (curvature profile, steer corridor) with its own rules: straights of 80-300 m, curves turning 15-90° on arcs of R 40-200 m between clothoid transitions of R/3 (20-60 m). ±100° does not keep the road off itself, so every curve is replayed on the engine's own nodes before it is used and redrawn if it comes back within 70 m inside 64 nodes, or within 240 m from 65 to 1,000 nodes back (U.2). There are no junctions on the road itself: cul-de-sacs leave it as scenery, at most one per 16-node chunk, and the houses are planned beside it in the same chunks (U.3).

*Urban as built (WP19, Appendix V):* the lattice has columns 60-150 m apart and rows 80-150 m apart, both in 10 m steps. The road never heads south, so it meets every row once and two legs on different rows are at least 80 m apart: it avoids itself by construction, with nothing to check or redraw. Every turn is the same four-node corner, which advances exactly 25 m and moves exactly 25 m sideways, so the road lands back on the lattice's 10 m phase after each one (V.2). The cross streets are scenery, like the suburb's cul-de-sacs: one block long, joining two crossings of the road or ending in a closed dead end (V.3).

---

## 5. Limits and how they are handled

| Limit | Evidence | Handling |
| --- | --- | --- |
| Turns are widened to about 14-15 m radius | 5 m + 5 m legs. At `|bT| = 1.5` the mean radius is 14.4 m and the tightest point 12.2 m; above 1.5 the autopilot leaves its lane (Appendix E.4, E.5) | Fillet, `THETA_MAX`, clearance rule, per-node `vmax` |
| A route may not cross or touch itself inside 120 nodes; the rule is written as "within 40 m" (70 m / 320 nodes to avoid distant terrain popping over the road) | Near cells keep the `originNode` of the pass that built them; horizons `Gt + Bt`, `Lt + Bt` at LOD 4. Measured at LOD 2: a crossing 13 or 25 nodes later destroys the road, 64 nodes later is clean, parallel legs 38 m apart are clean (Appendix E.8) | Route validator (`checkSelfProximity`, WP9). The highway meets it by construction (L.2). "Round the block" is impossible in v1 |
| Guided roads ignore slope | The native generator steers around steep ground; a steer table does not. Measured 44 % grade on `normal` topography (Appendix E.7) | WP4 terrain profile is required for every guided world, including highway. *Done:* `gentle` keeps the grade under 6.6 % (Appendix G) |
| The road may never end | Loader needs 2,000 nodes; `initialiseOverlapMap` never advances on a null `next`; far grid throws | Endless run-out; `worldRouteEnd` marks the real end |
| Branch choice cannot be rebuilt live | `handleMidlineReset` handlers only log or throw (D:7393, 7560, 14758, 15145, 15569) | Later phase: persist the choice, reload at the junction |
| Side streets are scenery | Terrain mesh and physics exist only along the chain | Kerbs / barriers via `lWallDist` / `rWallDist` |
| Flat terrain in map worlds | OSM has no elevation | DEM and river carving later through S4 (elevation since added as a pinned sidecar: Appendix AG) |
| Left-hand traffic | §2.3 | WP11 before Ingolstadt. *Done:* guided worlds take `;hand:right`; the rural road stays left-hand (Appendix N) |

---

## 6. Work packages

Sizes are T-shirt sizes. Every WP ends with `npm run build`, the tests, and the regression gate in §8.

### WP0 — Feasibility spike — **S**

- **Goal:** prove the guided-steer mechanism in the real engine and measure its limits before committing to the rest.
- **Files (new):** `packages/world-plan/{package.json,src/constants.js,src/recurrence.js}`, `src/world/WorldRoads.js` (active only with `?worldSpike=<name>`), `scripts/build-world.js`. **Modified:** `scripts/build-main.js` (S1, then S2), `package.json`, `index.html`.
- **Test table** (`T[k]` creates node `k+1`): straight; 90° at R = 300 m (`bT` 0.072 × 47); 90° in 3 nodes (`bT` 1.13); S-bend (`±0.6` × 5); 90° in 2 nodes (`bT` 1.70); straight run-out.
- **Acceptance:**
  1. Live `x, z, a` for nodes 0-400 match the offline recurrence within 1e-6 m.
  2. Identical across two reloads and with a different lane config.
  3. No "Midline stuck", "Bad seed" or NaN; loader time comparable to baseline.
  4. No folded ribbon or wall edge at the tight turns.
  5. On-road flag stays true when driven through every feature; autopilot lateral offset logged per feature.
  6. Negative test: a loop returning within 30 m after 60 nodes buries the road (confirms the self-proximity rule).
  7. With the flag off, `PromptDrive.content.map.check()` still passes on `synth-town-01@2026.11`.
- **Output:** Appendix E, which fixes `BT_MAX`, `R_FILLET` and the self-proximity constants.

### WP1 — Build hygiene — **S** — done (F.1)

- **Goal:** `replaceOnce` asserts exactly one match; `WR_*` helper preamble.
- **Files:** `scripts/build-main.js`. **Depends on:** WP0.
- **Acceptance:** a duplicated anchor fails the build; existing patches still apply; pinned fingerprint unchanged.

### WP2 — World-plan core — **S** — done (F.2)

- **Goal:** `constants`, `recurrence`, `projection`; `npm run test:world`.
- **Files (new):** `packages/world-plan/src/*`, `packages/world-plan/test/*`. **Modified:** `package.json`. **Depends on:** WP0.
- **Acceptance:** golden replay of `synth-town-01` within 2.5 cm; projection round trip under 1 mm; north gives `y < 0`, east gives `x > 0`; a drift guard greps `D` for `const rl = 0.463;`.

### WP3 — Facade and guided road — **M** — done (F.3)

- **Goal:** `WorldRoads` facade, bundle, S1, S2, S6, S7, endless run-out.
- **Files (new):** `src/world/{store,registry,WorldRoads}.js`, `scripts/build-world.js`. **Modified:** `scripts/build-main.js`, `index.html`, `package.json`, `AGENTS.md`. **Depends on:** WP1, WP2.
- **Acceptance:** a 5,000-node corridor matches offline within 1e-6 m; a non-finite steer logs and continues straight; saved progress does not collide between a world and rural on the same seed.
- **Note from WP0:** the collision is real. A spike drive writes `<seed>_Hills_normal_node`, the next rural load resumes there and `content.map.check()` returns `map_start_offset` (Appendix E.11). S6 lands in the same change that makes a world selectable without the development switch.

### WP4 — Terrain wrapper — **M** — done (G)

- **Goal:** S4; gentle terrain parameters per kind. Required by every guided world: without it the road climbs whatever the heightmap holds (Appendix E.7).
- **Files (new):** `packages/world-plan/src/terrain.js`, `packages/world-plan/test/terrain.test.js`, `test/world/terrain.test.js`. **Modified:** `src/world/{registry,WorldRoads}.js`, `scripts/build-world.js`, `scripts/build-main.js`, `index.html`. **Depends on:** WP3.
- **Acceptance:** load time within 20% of baseline; no water, sea walls or bridges on a test world; grade along a 2,000-node test corridor stays under 8 %.

### WP5 — Stamps and lanes — **M** — done (H)

- **Goal:** S3, lane lock, per-node metrics lane centre, per-node traffic spawn, per-node `vmax` in autodrive and traffic.
- **Files (new):** `packages/world-plan/src/stamps.js`, `packages/world-plan/test/stamps.test.js`. **Modified:** `scripts/build-main.js`, `scripts/build-world.js`, `src/world/{registry,WorldRoads}.js`, `src/traffic/{TrafficManager,config}.js`, `src/lanes/{LaneRoads,LanePanel,config}.js`, `src/api/PromptDriveApi.js`, `test/world/facade.test.js`, `index.html`. **Depends on:** WP3.
- **Acceptance:** a 2-to-4-lane taper mid-route survives a lane-config change; lane metrics and traffic spawns match the per-node stamps; autopilot holds its lane through a 3-node 90° turn.

### WP6 — Decoration gates — **M** — done (I)

- **Goal:** S5.
- **Files (new):** `packages/world-plan/src/deco.js`, `packages/world-plan/test/deco.test.js`. **Modified:** `scripts/build-main.js`, `scripts/build-world.js`, `packages/world-plan/index.js`, `src/world/{registry,WorldRoads}.js`, `test/world/facade.test.js`, `index.html`. **Depends on:** WP5.
- **Acceptance:** an urban flag gives zero walls, signs, trees and grass inside the footprint; rural worlds are unchanged.
- **Note from WP5:** drystone walls (`getDistFromGradient` = `Yt + 1`, D:6151), their caps (`Yt + 1.1`, D:6114) and the wall segment distance (`Lo = Yt + 1.25`, fixed at 4.25 m when the module loads, D:9775) use the global half-width, not the node's `w`. On a stamped section wider than the topography's road (a 2+2 at 6.4 m) a drystone wall would stand inside the carriageway, and traffic clamps to `rWallDist`. A check after loading `test:lanes` found no drystone segment near the car, but walls were not watched during the drives. The same holds for rural multi-lane roads today. S5 must place walls from the node's `w`.

### WP7 — API and panel — **M** — done (J)

- **Goal:** §4.4.
- **Files (modified):** `src/api/config.js`, `src/api/PromptDriveApi.js`, `api-test.html`, `API.md`, `README.md`. **New:** `src/world/WorldPanel.js`. **Depends on:** WP3.
- **Acceptance:** `PromptDrive.config.set({ 'world.kind': 'highway' })` + `apply()` loads the world; `PromptDrive.world.position()` is correct; unknown map returns `unknown_map` at stage time; the `api-test.html` map controls (§4.4) load a chosen seed and world in one click, and recover a sim stuck on "Critical Error".
- **Note:** highway ships in WP9/WP10, so `world.kind: 'highway'` answers `kind_unavailable` at stage time; the same staging and apply path was verified with test worlds (J.3). *Since WP9* `config.set({ 'world.kind': 'highway' })` + `apply()` loads the highway (L.3).

### WP8 — Scenery base — **M** — done (K)

- **Goal:** resolver, environment binding, streaming, kerbs and sidewalks; the apron (a flattened verge wider than the engine's, moved here from S5, I.3).
- **Files (new):** `src/world/scenery/{three,env,geom,rng,kits,build-ground,Scenery}.js`. **Depends on:** WP5, WP6.
- **Acceptance:** a test box is lit at midday, near-black at night, shows the headlight cone within 80 m and fogs out; continuous kerb 300 m ahead with no gap over 2 cm in bends; no grass through pavement; +≤ 8 draw calls; five regenerations return the geometry count to baseline.
- **As built:** `src/world/scenery/{three,env,Scenery}.js` and `packages/world-plan/src/kits.js` (the kit table and the kerb mesh builder, pure and tested in Node); no `geom.js`, `rng.js` or `build-ground.js` yet (K.4).

### WP9 — Synthetic framework and highway corridor — **M** — done (L)

- **Goal:** chunked index-addressable generator; highway rules.
- **Files (new):** `packages/world-plan/src/synth/*`, `packages/world-plan/src/corridor/*`. **Depends on:** WP3.
- **Acceptance:** 100k nodes satisfy the self-proximity rule; chunks are deterministic.
- **As built:** `synth/{rng,profile,highway,build}.js` and `corridor/{steer,poses,proximity}.js`; `?world=highway` is selectable, laid out from the engine's own seed through a new seam (`WR_begin`, L.1). The highway steers straight from its curvature profile; the fillet-and-march builder stays with WP13 (L.4).

### WP10 — Highway kit — **M** — *Milestone A* — done (M)

- **Goal:** one-way engine carriageway, median, mirrored carriageway as scenery, guardrails, overpasses, gantries, noise walls.
- **Files (new):** `src/world/scenery/build-highway.js`. **Depends on:** WP4, WP8, WP9.
- **Acceptance:** endless highway drive; guardrails continuous; overpass every 1.2-2.5 km; autopilot holds its lane at top speed; +≤ 12 draw calls.
- **As built:** the geometry and the seeded feature layout are pure and tested in Node (`packages/world-plan/src/hwkit.js`); `build-highway.js` holds the engine glue (road material, ground sampler, streaming layout). The highway carries 3+0 lanes. Two engine changes go with it: node wall distances from the kit (`_walls`), and an autopilot that cruises at a guided world's limit (`WR_cruiseTop`, `WR_VMAX_HOLD`, M.1).

### WP11 — Right-hand traffic — **L** — done (N)

- **Goal:** a handedness flag across the lanes block, marking shader, autodrive, traffic, metrics, nav apps, slot sides.
- **Depends on:** WP5.
- **Acceptance:** ego, traffic and API semantics mirror in a right-hand world; left-hand worlds are unchanged; pinned fingerprint unchanged.
- **As built:** a world-level `hand` (`;hand:right`, `world.hand`), highway and test worlds only. Lane stamps keep one frame (+ toward the ego's side); a hand sign H multiplies them only where they become physical positions (`WR_hand()` in the engine, `_hand()` for traffic and the nav app, `hand` in the highway kit, N.1). The marking shader had a mirror bug of its own, fixed here for every road (N.2). Slot sides stay with WP17 (N.4).

### WP12 — OSM importer — **L** — done (O)

- **Goal:** §4.7; pack write / read / hash; fixtures.
- **Files (new):** `packages/world-plan/src/{osm,pack}/*`, `packages/world-plan/test/fixtures/*.osm.json`. **Depends on:** WP2.
- **Acceptance:** fixture suite green (T-junction, 4-way, small and large roundabout, one-way pair, asymmetric lanes both ways, `oneway=-1`, courtyard multipolygon, layer crossing, private access); pack round-trips; a tampered file is rejected.
- **As built:** pure modules in `src/osm/` (query, parse, tags, network, areas, import), `src/geom/` (polygon helpers, ear-clipping triangulation) and `src/pack/` (hash, write and read). The ten fixtures are synthetic, generated by `test/fixtures/make-fixtures.js`. A 0.56 × 0.59 km box of central Ingolstadt imports in 31 ms into a 192 KB pack (O.4). Fetching and the CLI are WP13's.

### WP13 — Router and corridor — **L** — done (P)

- **Goal:** A* honouring one-ways, route validation, fillet-and-march, stamps, chain export, CLIs (`import-osm`, `build-route`, `check`).
- **Files (new):** `packages/world-plan/src/{route,corridor,chain}/*`, `packages/world-plan/cli/*`. **Depends on:** WP12.
- **Acceptance:** deflection × phase test stays within the tracking bound with `|bT| ≤ BT_MAX`; infeasible turns and self-proximity are rejected with clear messages; `npm run world:check` re-derives every committed map byte-identically without network access.
- **As built:** `route/` (graph, edge-based A*), `corridor/{reference,march,route-corridor}.js`, `chain/chain.js` and three CLIs with `npm run world:import`, `world:route`, `world:check`. The tracking bound is 1 m; 2,320 single corners and 7,920 corner pairs stay within it (worst 0.64 m and 0.86 m), or are rejected with a reason. A synthetic sample (`worlds/fixture-town`, `maps/fixture-town-01`) is committed for `world:check` (P.6). On the real old-town extract, 52 routes build and their worst tracking is 0.84 m (P.7). Nothing runs in the engine yet (WP15).

### WP14 — Ingolstadt pack — **M** — done (Q)

- **Goal:** `worlds/ingolstadt-01/<ver>/`, first route, licence files, attribution.
- **Files (new):** `worlds/…`, `maps/…`. **Modified:** `scripts/build-main.js` (Attributions panel, D:21075), `README.md`. **Depends on:** WP13.
- **Acceptance:** under 3 MB; validator clean; "Map data © OpenStreetMap contributors (ODbL)" visible on the splash and in-game.
- **As built:** `worlds/ingolstadt-01/2026.12/`, 3 × 3 km round the old town, is 2.52 MB and keeps its Overpass response gzipped (0.89 MB; `--keep-raw --gzip`, Q.1). The first route, `maps/ingolstadt-01/2026.12/`, runs 3.05 km from Neuburger Straße round the north of the old-town ring to Goethestraße, with tracking 0.64 m and no warnings (Q.3). The splash credits the map data under its licence line and in Attributions; Esc brings the splash back while driving (Q.4). `world:check` re-imports the pack and rebuilds the route byte for byte. No engine change beyond the splash: the route is not driven until WP15.

### WP15 — Map runtime — **M** — done (R)

- **Goal:** pack loader, hash verification, fail-closed overlay, `?map=`.
- **Files (new):** `src/world/loader.js`. **Depends on:** WP3, WP13.
- **Acceptance:** live nodes match `corridor.json`; a wrong hash blocks the load with `worldError`.
- **As built:** `map:ingolstadt-01@2026.12` (`?map=`) loads. The registry pins the chain by three SHA-256 hashes (corridor, route, pack). `loader.js` fetches five files and checks every hash and link, then decodes the corridor. One new seam, `WR_defer`, holds the engine's `generate()` until the check passes (about 20-250 ms). In the Browser pane, 2,001 live nodes match the corridor replay exactly. A tampered `corridor.json` stops the load: a blocking dialog, `worldError` `kind:'load'`, `health()` `engine:'error'`, and the engine never attaches (R.3). The API gains `world.toLocal`, `toWgs84` and `road`, the `worldEdge` event and the telemetry fields `edge`, `name`, `junction`, `lat` and `lon`. A corner credit shows while a map world runs. `network.json` and `areas.json` are not fetched until WP16.

### WP16 — Map scenery — **L** — *Milestone B* — done (S)

- **Goal:** buildings, side streets, junction patches, OSM source, clearance.
- **Files (new):** `src/world/scenery/{plan,atlas,build-buildings,source-osm,props}.js`. **Depends on:** WP8, WP14, WP11.
- **Acceptance:** a pinned Ingolstadt route is drivable end to end; blocks match osm.org at five spot checks and the map is not mirrored; `state().violations` is 0; within +40 draw calls and +80k triangles.
- **As built:** the Ingolstadt route has its buildings, side streets and junction mouths (S.1). The loader also fetches and checks `network.json` and `areas.json`. The plan (`packages/world-plan/src/mapkit/plan.js`) replays the corridor in 117 ms and keeps 768 of the 774 buildings in range: none needed a cut, 6 were dropped, and there are 0 violations. It also cuts 319 side streets where they meet the road and opens 66 junction mouths (S.2). The map layer streams 16-node chunks of two meshes each, with at most 2 ms of work per frame while driving (S.3). The autopilot drove the whole route, from node 0 past the route end at node 311, with 0 violations and 0 steer errors. Whole frames used 75-115 draw calls and at most 684k triangles, within the 129 / 823k budget. Five buildings match their OpenStreetMap outlines within 6 cm, each on the same side of the road as in reality, so the map is not mirrored (S.5). Windows glow at night, and the facades dim with the sun (S.4). Not built yet: lamp posts and other props (`props.js`), and paving between the sidewalks and the buildings (S.6, S.7).

### WP17 — Content integration — **S-M** — done (T)

- **Goal:** `CONTENT_MAPS` entries with a world identity; offline `road-graph.json` and `slots.json` with zone types.
- **Files (modified):** `src/content/maps.js`, `scripts/content/export-slots.js`, `test/content/*`. **Depends on:** WP13, WP14.
- **Acceptance:** a content session on the map world reaches `ready`; a wrong world fails closed.
- **As built:** `ingolstadt-01@2026.12` is a content map. Its registry entry names the map world and repeats its two pins (corridor and pack, T.1). `world:route` derives `road-graph.json` from the corridor replay and `slots.json` from the pack. The Ingolstadt route has 51 slots: 18 residential, 1 commercial and 32 rural. Slots keep 15 m from the corridor's junctions and stay clear of buildings, side streets and the road (T.2, T.3). `world:check` rebuilds both files byte for byte. In the Browser pane a session on the map world reached `ready`. `search_poi` and `navigate_to` worked, the 40 POI signs stood on their slots, and a 500 m drive kept 0 mismatches. Every wrong world failed closed: the rural road, the rural pack, another corridor, a failed or loading map world (T.5). With no world the rural pin still passes.

### WP18 — Suburban — **M** — done (U)

- **Goal:** curvy collector, cul-de-sac stubs, detached lots.
- **Files (new):** `packages/world-plan/src/synth/suburban.js`, `packages/world-plan/src/suburb/plan.js`, `src/world/scenery/source-suburb.js`. **Depends on:** WP9, WP16.
- **Acceptance:** same seed gives the same chunk hash after reload; gabled houses visible to 600 m.
- **As built:** `?world=suburban` (or `world.kind: 'suburban'`, optionally `;hand:right`) is an endless collector laid out from the scene seed: one 3.25 m lane each way at 50 km/h, the suburban street kit, on `gentle` terrain (U.2). Beside it the suburb plan (`suburb/plan.js`) lays out 16-node chunks of detached houses on 20 m lots, about 80% gabled, some with a garage, and a cul-de-sac in about half the chunks, each a pure function of the seed and the chunk index (U.3). The facade plans a chunk when the engine creates its nodes and places it on the live road by one rigid motion from the first live node; the map layer of WP16 streams the chunks, the kerb opens at each cul-de-sac's mouth, and trees and grass keep off the houses and the paving (U.4). In the Browser pane chunks 0-40 hashed the same as in Node on the first load and after a reload from storage, and houses stood on screen up to 772 m from the camera, each of them visible against the sky from 500 m out (U.5). 70 draw calls in all; 0 violations; the rural pin still passes. Not built: street trees, lamp posts and other props; the cul-de-sacs are scenery, not drivable (U.7).

### WP19 — Urban — **M** — *Milestone C* — done (V)

- **Goal:** lattice route, street wall, cross streets, night look.
- **Files (new):** `packages/world-plan/src/synth/urban.js`, `packages/world-plan/src/urban/plan.js`, `src/world/scenery/source-urban.js`. **Depends on:** WP18.
- **Acceptance:** at least 30% of windows lit at night; light count stays 5; a time-of-day switch causes no hitch over 50 ms.
- **As built:** `?world=urban` (or `world.kind: 'urban'`, optionally `;hand:right`) is an endless walk through a lattice of city blocks laid out from the scene seed. It has one 3.25 m lane each way at 50 km/h, the urban street kit, and `flat` terrain. Every turn is a four-node, 25 m corner that lands the road back on the lattice (V.2). The urban plan (`urban/plan.js`) lines both sides of every leg with an unbroken street wall of 3-6 storey blocks, 12% of them offices. Each corner has a chamfered corner building. Cross streets run one block to the next crossing or to a closed dead end, and paving fills the ground from the sidewalk to the facades. Chunks are 16 nodes long, each a pure function of the seed and the chunk index (V.3). The suburb's runtime source serves the plan, so it streams like a suburb (V.4). Window panes now come from one fixed table (`MK_WINDOWS`), and the mesh builder counts them. In the Browser pane 56.4% of the panes built were lit at night; the scene kept its 5 lights, and no shader recompiled on any time-of-day switch (V.5, V.6). The autopilot took four corners at 13.8 m/s with 0 frames off the road. 0 violations; the rural pin still passes. Not built: props, crossings the car can turn into, and corner slow-down (V.8).

### WP20 — Open-world spike — **M** — done (X)

- **Goal:** drive any street of a world pack, not one route. Every street round the car is built and drivable, the tiles ahead load before the car needs them, buildings and land use stand everywhere, and the pack's water is drawn. Then stop and report, as WP0 did.
- **Files (new):** `packages/world-plan/src/open/tiles.js`, `src/world/scenery/source-open.js`, `packages/world-plan/test/open.test.js`, `test/world/open.test.js`. **Modified:** `src/world/{registry,loader,WorldRoads,WorldPanel}.js`, `src/world/scenery/build-buildings.js`, `packages/world-plan/src/mapkit/plan.js` (exports only), `scripts/build-main.js`, `scripts/build-world.js`. **Depends on:** WP15, WP16.
- **Acceptance:** the table in X.5: errors, share of frames on a street, cost of tile crossings, loading ahead, render budget, memory, load time and the regression gates.
- **As built:** `?world=open:ingolstadt-01@2026.12` drives all 2,800 streets (166 km) of the Ingolstadt pack. The engine's own road becomes a hidden, idle straight 25 km west of the town (X.3). The map layer streams 250 m tiles round the car, each with a ground textured with the land use (water included), the street ribbons in the engine's road material and the buildings. It builds the tiles ahead of the car first and drops tiles more than three away. Two physics seams give streets road grip and place the car on a street (X.3). Over 10 km of automated driving with 52 turns, every tile the car entered was already built, the nearest of them finished 931 m ahead. CPU per frame was p99 13.9 ms, against 80.1 ms on the route. Draw calls peaked at 144, triangles at 99k and heap growth at 31 MB, all within budget. 94.7% of frames were on a street, short of the 95% target; the shortfall comes from the test driver cutting junction corners, which have no paving yet. Each tile layer frame took at most 2.9 ms, except one frame of 37.8 ms caused by a single large building. Long tasks over 50 ms occurred in both modes in the hidden test page (X.5). One engine bug was found and fixed: the heightmap cache crashed away from the origin (X.6). **Verdict:** proceed to WP21-WP26, with the caveats in X.1.

### WP21 — Open core — **L** — done (Y)

- **Goal:** make the open world a complete drive. Junction areas: the corners between crossing ribbons are paved and drivable. Sidewalks and kerbs from the street kits, with the kerb height in the ground seam. Lane markings by OSM lanes on every street, including asymmetric ones. Odometer and saved pose (`_suffix` already names the world). A wrong-way warning on one-way streets (`owLocate` already reports `wrongWay`). The API: `world.position()`, `world.road()`, `toLocal` / `toWgs84`, telemetry, `health()` on a failed pack, all on the network instead of the dummy road. Metrics. A pack choice in the panel. A "start here" for open worlds in the world viewer.
- **Files:** `src/world/{WorldRoads,WorldPanel}.js`, `src/world/scenery/source-open.js`, `packages/world-plan/src/open/tiles.js` (junctions; bump `OPEN_VERSION`), `src/api/PromptDriveApi.js`, `tools/world-viewer/`, `scripts/build-main.js` (odometer, saved pose). **Depends on:** WP20.
- **Acceptance:** an automated driver that turns at every junction stays on a street on at least 99% of frames over 10 km. `world.position()` agrees with `owLocate` within 5 cm. A reload restores the saved pose within 1 m. The odometer matches the metres driven within 1%. `health()` reports `engine:'error'` for a pack that fails its check. Rural pin and map world unchanged.
- **As built:** junction pads pave every vertex where streets meet: each street's cross-section at its setback, and between neighbours a kerb return (6 m, or 3 m with a service street), a sharp corner, the outside of a bend or a straight side. Ribbons are trimmed to their pads (Y.2). Ingolstadt has 1,573 pads. Sidewalks 2 m wide line the walk-class streets where a building stands within 40 m, and go round the kerb returns: 3,649 sidewalks, 153.6 km. `owGround` answers 3 on a sidewalk, and the ground seam raises the car 10 cm there (Y.3). Every marked street now has its OSM lanes, the asymmetric ones included (68; Y.4). The facade adds an odometer, a pose saved per pack and restored at the next load, and a wrong-way warning on one-way streets. The engine's HUD distance and its own U-turn warning follow them (Y.5). The API answers on the network (`world.position()`, `world.road()`, `toLocal` / `toWgs84`, telemetry `road`, `info().open`, `health()` on a failed pack). The metrics log no node index. The panel lists the pinned packs and can forget the saved position. The world viewer picks an open world's start on the map (Y.6). Over 10.1 km an automated driver turning at 53 junctions stayed on a street on 99.3% of frames, `world.position()` matched `owLocate` exactly, a reload restored the pose exactly and the odometer was within 0.003% (Y.7). Three bugs were found and fixed: the engine's second start-up placement moved a saved pose to its lane's centre, the wrong-way warning came on in junction pads, and the failure overlay named a map world (Y.8). `source-open.js` did not change (Y.9).

### WP22 — Edges and collisions — **M** — done (Z)

- **Goal:** the car meets building walls and stays inside the town. Walls come from the footprints in the tile index, through the engine's wall-contact path (as the highway kit's guardrail, `_walls`) or a collider of our own. The town edge is the pack box inset by `OW_LIMITS.inset` and is closed by barriers. Dead ends at the pack border are closed the same way.
- **Depends on:** WP21.
- **Acceptance:** over 10 km with a driver that aims at walls, no frame has the car inside a footprint and none outside the town box. The contact response feels like the highway guardrail. No more than 2 ms per frame added.
- **As built:** solid buildings and a fenced town, through the engine's own wall contact (Z.2, Z.3). `owWall` gives the nearest wall within 4 m: a solid building or the town edge. 5,752 of Ingolstadt's buildings are solid. 76 stay open: 36 roofs and carports, and 40 that a carriageway runs more than 1 m into. A 0.5 m × 0.9 m barrier is drawn just outside the town box. The ground seam hands each wheel the wall its quarter of the body meets, and a patch makes those walls solid whatever the Barriers option. A second patch keeps the engine's wall-end bounce off them (Z.4). A start in a building or outside the town moves to the nearest clear street. In 2.32 km of the final run, a driver aiming at walls hit 124 times, 18 of them at the town edge. No frame had the body in a footprint or outside the town. Wall lookups cost p99 0.2 ms and at most 1.7 ms per frame (Z.5). The automated run was stopped short of the 10 km target. The user then verified the 10 km run and the comparison with a highway guardrail hit by hand (Z.6).

### WP23 — Water and bridges — **L**

- **Goal:** water as water, in both modes. In open worlds, water zones get surfaces (try the engine's sea material, `Zs`) and banks lowered through a height seam (`_openHeight`, which the spike did not need). Streets on `bridge=true` edges get decks, railings and piers, and tunnels a portal. Route mode gets the same water: the `flat` profile lowered by a few metres, rivers carved below y = 0 through the S4 wrapper (the engine's water draws there), and `node.bridge` on bridge edges. Every pin is re-checked.
- **Depends on:** WP21 (open half); WP15, WP16 (route half).
- **Acceptance:** the Danube reads as water from the road in both modes, and the three bridges over it are drivable with railings. No z-fighting at 200 m. Corridor and pack pins are unchanged, or rebuilt and re-pinned in one commit.
- **As built (open half):** water zones lie 2.5 m below the ground behind 15.1 km of quay walls, in the engine's own sea material. Their shores are walls, except on a bridge's span (AA.2). The four spans over the Danube get a deck, 10 piers and parapets that act as one-sided walls, with no parapet in the Schillerbrücke's median (AA.3). The Danube reads as water from the bridges and the bank streets. The Konrad-Adenauer-Brücke and the Schillerbrücke were driven end to end, and a swerve into a parapet was held. No z-fighting was seen. No pin changed (AA.1). **Change from plan:** banks are vertical quays and the shore is a wall, so no height seam was needed. Tunnels became drivable streets with a portal frame, not closed mouths, because several are routable passages, one of them on the Südliche Ringstraße (AA.3). `OPEN_VERSION` 4.
- **As built (route half):** a map world's terrain is carved under every water zone (`water/carve.js`: a sparse 2 m raster, banks 2.5 m wide, the water line 2.5 m and the bed 5 m below the ground). The carve works through a wrapper on the engine's heightmap that the road's own calls bypass, so the route keeps its height. The water is drawn in 50 m squares of the sea material at the water line. A route node on a `bridge=true` edge over carved ground gets the engine's `node.bridge` (side walls, supports), and a deck patch keeps the terrain under it from rising to the road. The Danube reads as water on a draft route over the Konrad-Adenauer-Brücke, which was driven across. No pin changed (AA.6). **Change from plan:** the terrain is lowered by a few metres, not below y = 0, so the engine's own water and bridging stay off. The pinned Ingolstadt route never comes within 144 m of deep water, so it gets the water as scenery and no bridge.

### WP24 — Network autopilot — **L**

- **Goal:** the default drive needs no input. Successors come from `route/graph.js`, which applies one-ways, `THETA_MAX` and turn restrictions. The autopilot keeps to its street through junctions and makes no U-turns. It avoids dead ends, stays inside the town, and follows a planned route when given one. It steers through the engine's autopilot target, its lateral offset and speed, not synthetic keys. WP20's driver showed that the keyboard steering path is a first-order lag, too slow at speed (X.9).
- **Depends on:** WP21.
- **Acceptance:** 30 minutes unattended with 0 resets, 0 frames off a street and 0 wrong-way frames. Lateral acceleration in turns stays at or below 3 m/s². A planned route is followed to its end.
- **As built:** the engine's autopilot drives the network through a planner in `open/drive.js` (AB.2-AB.4). It runs on the route graph's largest strongly connected core of through streets inside the town: 1,173 arcs, 79.1 km. Each next arc is a seeded draw, weighted to straight on and the same street. The line follows the outer lane, eases toward the kerb at turns, is filleted to 9 m and moves aside from walls. Its speeds keep 2.4 m/s² in curves. A patch on the autopilot's `update` steers to its target with the engine's own pure-pursuit formula and holds the speed with the accelerator and brake, with no synthetic keys (AB.5). `world.route({ waypoints })` (`planRouteFrom`) follows a planned route to its end, then stops and fires `worldDriveEnd`. In the browser, 30 minutes (15.9 km) ran with 0 resets, 0 frames off a street, 0 wrong-way frames and 0 wall contacts, at a peak of 2.77 m/s². A 2 km route was followed to its end (AB.1). **Change from plan:** the first run kept stopping at one corner on Regerstraße. That exposed a phantom contact in WP22's wall answer near building corners, which is now refined (only removing contacts). The planner also learned to keep clear of walls (AB.5).

### WP25 — Traffic and content — **L**

- **Goal:** traffic actors on the network, with lanes per edge and yielding at junctions. Content sessions, slots and the nav and map apps on an open world.
- **Depends on:** WP24, WP17.
- **Acceptance:** as WP17 and the traffic acceptance of the rural road, on the network; a wrong world still fails closed.
- **Scope agreed:** content first, then traffic, as two pushes. Junctions: class first, then priority to the right (from the left in left-hand worlds); left turners yield to oncoming traffic; a deadlock breaker lets one car go; no signals. The ego autopilot yields at junctions and follows (a `spawnStopped` vehicle is still not seen by it). Content places are edge positions (`<edge id>@<metres>`) with network distances, in a new content map pinned to the pack.
- **As built (content half):** a content map of kind `open` (`ingolstadt-01-open@2026.12`) pinned to the pack id, derived from the pack (`world:open-content`, rebuilt by `world:check`): 1,686 edges and 954 slots. Places, network distances and paths are in `open/places.js`. The session's distances are metres by road, and `navigate_to` hands the way to the autopilot, which stops at the place (`odFollow`). The nav and map apps draw the pack's streets. Every content check passed in the browser, and a wrong world fails closed (AC.1). **Change from plan:** a WP24 bug in the line's chain entries at straight joints was fixed (`OPEN_DRIVE_VERSION` 2, AC.5).
- **As built (traffic half):** `open/traffic.js` (pure) simulates each vehicle as a driver of the network autopilot, with its own seeded turns and a lane of its own (AD.2). Vehicles follow along their own lines and take junctions by the agreed rules, with a queue rule and a deadlock breaker (AD.3). The traffic bundle's `NetTrafficManager` draws them, spawns them out of view or behind a building, and applies contacts to the ego (AD.4). The autopilot drives under the traffic's cap, following and yielding (AD.5). The drive takes a lane preference and keeps clear of the divider (`OPEN_DRIVE_VERSION` 3, AD.6). The rural acceptance held on the network, and a failed pack has no traffic (AD.1). **Change from plan:** the wall shift that might cross the centre line (AB.6) turned out to cross it only in turn fillets. It is now measured from the divider between the two directions and capped there, as is a joint's easing.

### WP26 — Scale — **M-L**

- **Goal:** a window sized by view distance. Large building items split, so none takes more than 4 ms: WP20 found one building taking 36.5 ms, and route mode has the same single-item peak (28.5 ms). Building plans moved to a Worker. Far tiles merged or drawn as impostors. Larger packs, up to 10 × 10 km.
- **Depends on:** WP21.
- **Acceptance:** no layer frame over 4 ms over 10 km, in either mode. A 10 × 10 km pack loads within route mode's time plus 1 s, with heap growth of at most 50 MB over 10 km.
- **As built:** a 10 × 10 km pack (`ingolstadt-10k@2026.12`, 15,140 edges, 34,709 buildings) is committed and pinned `regional`. Its index is computed by region as the car comes near, in small steps the map layer runs within its budget, and is forgotten 1.8 km away (AE.3, AE.4). It loads as fast as the route (5.7-7.0 s), and over 10.13 km the heap stayed within +44 MB. The open ground is built in steps (AE.4). **Not met:** while the page was visible, 8 layer frames went over 4 ms in 3.5 km, items of 4-6 ms and pauses (AE.5). **Not built, by need:** the window by view distance with far tiles (the fog hides them), a Worker, and splitting buildings (the largest takes 0.53 ms); AE.1 says why.

### WP27 — Seamless journeys — **L** — T0a done (AF)

- **Goal:** one continuous road that moves from scene to scene with no loading pause: a guided world kind `journey`, an ordered list of legs `{ kind: rural | highway | suburban | urban, length }`, spec `journey:rural@4km>suburban@3km>urban@2km>highway[;hand:right]`. Leg boundaries are lines `u = U_i` across the heading of node 0, a pure function of (seed, spec), so terrain stays a pure function of (x, z).
- **Stages:** T0a pure compiler and tests; T0b browser spike `test:journey` (highway > suburban, kerbs only, no engine patch); T1 guided ↔ guided with a composite scenery source and a terrain blend; T1.5 "country" legs (a guided road with rural decoration); T2 native rural legs (gates G1-G3, an offline harness first); T3 leg editor, API, `worldLeg` event, `road.leg` telemetry, docs.
- **Files (new):** `packages/world-plan/src/journey/plan.js` (T0a); later `src/world/scenery/source-journey.js`. **Modified later:** `scripts/build-main.js` (G1-G4), `src/world/{WorldRoads,WorldPanel,registry}.js`, `src/api/{config,PromptDriveApi}.js`. **Depends on:** WP9, WP18, WP19.
- **Acceptance (T0a):** `U_i` strictly increasing; the heading at every boundary within 1e-4 rad of the axis; self-proximity holds over 500 seeds for every guided pair; golden hashes for two fixed specs; the existing goldens and `test:world` unchanged.
- **As built (T0a):** `compileJourney(seed, spec)` turns a spec into legs, boundaries `U_i`, one curvature profile and one steer corridor. A guided leg draws its generator's features from its own random stream, is cut at the first straight boundary past the length asked for, turns back to the axis heading on an exit arc (highway R 600 m, suburban 80 m, urban none) and runs a lead-out to `U_i`, ending on a whole node. Rural legs are placeholders (axis distance only) until T2 (AH). Over 500 seeds × 9 guided pairs no leg needed a redraw; the boundary heading is within 1e-14 rad (AF).
- **As built (T2, T3):** a rural leg is the engine's own generator, joined to the plan at run time by `packages/world-plan/src/journey/runtime.js`: a latch past `U_i` with a proximity-checked entry arc back to the axis, a hand-back on a guided leg's last node with a retraction floor, and bail-outs back to the axis. Seams G1-G3 plus raw bridge heights; G4 was already built in T1. The 900-run sweep on the offline engine harness passes every T2 gate. T3: `world.journey`, `world.journey()`, `worldLeg`, `road.leg` and the panel's leg editor (AH).

### WP28 — OSM clean-up and the map inspector — **L**

- **Goal:** open worlds built from OSM look and drive clean: no ground or water over the paving, sidewalks off buildings and other streets, streets through buildings that pass under them, railings on every bridge. A map inspector in the world viewer finds what is left, and a pinned corrections file fixes the data, the elevation and the surfaces without editing OSM.
- **Stages:** C1 audit (`open/audit.js`, `world:audit`); C2 automatic clean-up in the open world (paving, water, sidewalks, railings, passages); C3 corrections (`corrections.json`, pinned, applied before the index and the elevation solver); C4 the inspector in the world viewer (issues, overlay, actions, draft corrections tried in the game); C5 both relief packs audited, corrected and driven.
- **Files (new):** `packages/world-plan/src/open/audit.js`, `open/corrections.js`, `cli/audit.js`, `tools/world-viewer/inspect.js`. **Modified:** `open/tiles.js`, `open/relief.js`, `mapkit/mesh.js`, `src/world/scenery/source-open.js`, `src/world/{loader,registry,WorldRoads}.js`, `cli/elevation.js`, `tools/world-viewer/`. **Depends on:** WP21-WP26, plan section E.
- **Acceptance:** see Appendix AL.10.

### WP29 — Clean roads and the world editor — **XL**

- **Goal:** every street of an open world is smooth, unobstructed and drives as drawn, after heavy automatic post-processing of the OSM network. The world viewer becomes an editor in the spirit of a road-authoring tool: inspect the map in 2D and 3D, edit roads, junctions, elevation, buildings, land use and vegetation, and save the edits as the pack's pinned corrections.
- **Stages:** R0 drawn = driven (done, AM.1); R1 centreline smoothing (done, AM.3); R2 junction clustering (done, AM.3); R3 overlap resolution (done, AM.3); R4 widths and lanes (done, AM.3); V1 editor geometry (done, AM.4); V4 3D preview (done, AM.7); V2 editor buildings, areas and vegetation (done, AM.5); V3 elevation editing (done, AM.6); V5 acceptance drives. Details in Appendix AM.
- **Files (new):** `packages/world-plan/src/open/clean.js`, `open/vegetation.js`, `tools/world-viewer/edit.js`, `tools/world-viewer/preview.js`. **Modified:** `open/tiles.js`, `open/relief.js`, `open/corrections.js`, `open/audit.js`, `cli/elevation.js`, `src/world/scenery/source-open.js`, `src/world/WorldRoads.js`, `scripts/build-main.js` (free camera), `tools/world-viewer/`. **Depends on:** WP28.
- **Acceptance:** see Appendix AM.9.

### Later (not scheduled)

Junction choice by reload (open worlds, WP20-WP24, turn anywhere without one); position-based ground conform (relaxes the self-proximity rule); DEM through S4 (water and bridges are WP23); in-app location picker (researcher-only, off in sessions); functional signals (a red light as a virtual stopped vehicle); OSM amenity POIs and `wgs84` pack locations; ghost traffic on the opposite carriageway.

---

## 7. Execution order

```
WP0 ─► WP1 ─┐
       WP2 ─┴► WP3 ─┬► WP4 ───────────────┐
                    ├► WP5 ─► WP6 ─► WP8 ─┤
                    ├► WP7                ├► WP10 (Milestone A)
                    └► WP9 ───────────────┘
WP2 ─► WP12 ─► WP13 ─► WP14 ─┬► WP15
WP5 ─► WP11 ─────────────────┼► WP16 (Milestone B) ─► WP18 ─► WP19 (Milestone C)
                             └► WP17
WP15 + WP16 ─► WP20 (open spike) ─► WP21 ─┬► WP22
                                          ├► WP23
                                          ├► WP24 ─► WP25
                                          └► WP26
```

WP12-WP13 are pure Node work and can run in parallel with WP3-WP10. WP27 builds on the three synthetic kinds (WP9, WP18, WP19); its T0a is pure Node work. WP23's route-mode half needs only WP15 and WP16; WP25 also needs WP17.

---

## 8. Global verification

1. **Regression gate (every WP):** with no world active, `PromptDrive.content.map.check()` passes on `synth-town-01@2026.11` and `content.map.info().mismatches` is 0. This proves the inactive path is unchanged.
2. **Offline equals live:** for any world, live node positions equal the offline corridor within 1e-6 m.
3. `npm run build` (surfaces drifted anchors), `npm run test:content`, `npm run test:world`, `npm run world:check`.
4. **Browser:** `npm run dev`, `?autostart=1`. Generation is `requestAnimationFrame`-driven and pauses in hidden tabs; keep the tab in front, or drive rAF with a batched pump from a temporary copy of `index.html` (delete it afterwards).
5. Clear `localStorage` test keys after each browser run.

---

## Appendix A — Constants

| Name | Value | Source |
| --- | --- | --- |
| `RL` | 0.463 rad per unit steer | D:13628 |
| `STEP` | 10 m (two 5 m legs) | D:13629 |
| `BT_MAX` | 1.5 (confirmed by WP0, Appendix E.5) | Engine clamp, D:14125 |
| `R_FILLET`, `R_FILLET_MIN` | 20 m preferred, 15 m minimum (WP0, Appendix E.5). A corner whose legs lack room for 20 m is scaled down, never below 15 m | §4.6, WP13 (P.3) |
| `THETA_MAX` | 105°: no route turn and no merged corner may be sharper | §4.6, WP13 |
| `TRACK_BOUND` | 1 m: largest distance of the engine road (nodes and spline) from the reference | WP13 (P.3) |
| Corridor reference | 60 m lead-in (`CORRIDOR_LEAD`), 300 m run-out (`CORRIDOR_RUNOUT`), arcs in chords of ≤ 0.5 m and 2°; jogs smoothed up to `JOG_TOL` = 1.5 m; kinks ≤ 20° (`SMOOTH_KINK_MAX`) may take up to `SMOOTH_T` = 15 m more setback | `corridor/reference.js`, WP13 |
| `MARCH_STRAIGHT_TOL` | 0.02 m: on a straight piece the march holds the straight's heading while the road is this close | `corridor/march.js`, WP13 |
| Router | Turn penalty 20 m per 90°, positions snap to a vertex within 100 m (`ROUTE_DEFAULTS`); headings over 15 m of an edge | `route/`, WP13 |
| Self-proximity, excursion | Turn-aware same-pass rule for map routes: a close pair is a return only if the road between went farther from the earlier node than `d + 1 m + 0.1·d` | `checkSelfProximity({ excursion })`, WP13 (P.3) |
| Route stamps | Lane runs shorter than `LANE_RAMP` and decoration runs shorter than 8 nodes (`DECO_MIN_RUN`) fold into the run before; ≥ 3 buildings within 50 m make an unzoned street urban | `corridor/route-corridor.js`, WP13 |
| `mt` | 2000 nodes look-ahead | D:2866-2916 |
| Self-proximity, hard | < 40 m apart needs ≥ 120 nodes along the route | `Gt + Bt + 30` at LOD 4. WP0 bracketed the LOD 2 threshold between 25 and 64 nodes (`Gt + Bt` = 50) |
| Self-proximity, cosmetic | < 70 m apart needs ≥ 320 nodes | `Lt + Bt + 30` at LOD 4. Not exercised by WP0 |
| Self-proximity, same pass | Pairs fewer than `ceil(D / STEP)` nodes apart (4 for 40 m, 7 for 70 m) are one pass, not a return | `SELF_PROXIMITY`, `checkSelfProximity` (WP9, L.4) |
| `STEER_QUANT` | 1e4: steers are whole multiples of 1e-4 (int16 in chunks) | WP9, L.1 |
| Synthetic chunk | 1,024 nodes, 16 chunks kept (LRU) | `CORRIDOR_CHUNK_NODES`, WP9 |
| Highway features | First overpass at node 60-110, then every 120-250 nodes; a gantry per carriageway between two overpasses with chance 0.7 / 0.5, at least 15 nodes from both; a noise wall per side with chance 0.35, 30-110 nodes long | `HIGHWAY_FEATURE_RULES`, WP10 (M.1) |
| Highway scenery range | 20-node chunks, 12 nodes behind to 88 ahead, 1 build per pass | `SC_HIGHWAY_LAYOUT`, WP10 |
| Map scenery plan | Clearance `w + kitOuter + 0.3 m`, cut ≤ 2.5 m, else drop (also below 12 m² or 30 % of the footprint); buildings within 150 m, streets within 120 m; junction mouths 0.6 m onto the carriageway; side-street sidewalks 2 m; kerb returns from 6 m down to 2.5 m in 0.5 m steps, none turning more than 120°, T2 at most 0.1 m off the street's edge; a square corner paved where the street's edge leaves the pavement within 15 m and strays at most 0.5 m from its chord | `MK_LIMITS`, `SC_MAP_RETURN`, `SC_MAP_RETURN_MIN`, `MK_PLAN_VERSION` 3, WP16 (S.2), V.10, V.11 |
| Map scenery range | 16-node chunks, 80 nodes ahead to 16 behind; 2 ms of work per frame while driving, 40 ms while the game loads | `SC_MAP_CHUNK`, `SC_MAP_LAYOUT`, `SC_MAP_BUDGET_MS`, `SC_MAP_WARM_MS`, WP16 (S.3) |
| Map lighting | Wall colours × 2 by day, faded to × 1 at night; windows lit below sun 0.35, fully at 0.05 (emissive 0.9) | `MK_WALL_GAIN`, `SC_SUN_DAY`, `SC_SUN_NIGHT`, `SC_GLOW_MAX`, WP16 (S.4) |
| Autopilot at a limit | Straight-road target raised to `min(1.1·vmax, 0.95·topSpeed)`; throttle fades over the last 2 % below a binding limit (native: 20 % of its target) | `WR_cruiseTop`, `WR_VMAX_HOLD`, WP10 (M.1) |
| `LANE_LOOKAHEAD`, `LANE_RAMP` | 60, 9 nodes | D:3028, D:3031 |

## Appendix B — Horizons by view LOD (nodes)

| LOD | `wt` fine | `Lt` near fwd | `Bt` rear | `Gt` LOD1 fwd |
| --- | --- | --- | --- | --- |
| 0 | 100 | 40 | 10 | 15 |
| 1 | 100 | 90 | 15 | 25 |
| 2 (default) | 110 | 180 | 20 | 30 |
| 3 | 125 | 250 | 30 | 40 |
| 4 | 150 | 250 | 40 | 50 |

## Appendix C — three.js exports (r144, mangled)

Obtained from `PromptDriveBridge.handles.THREE`. Resolve once and assert by behaviour (for example `new T.D().isMeshLambertMaterial`); a wrong letter fails silently otherwise.

| Need | Letter |
| --- | --- |
| Mesh, Object3D, Group | `B`, `G`, `r` (verified in WP8: `new G()` has type `Object3D`, `new r()` type `Group`; the engine's own containers are `G`) |
| BufferGeometry, BufferAttribute, Float32BufferAttribute | `g`, `f`, `o` |
| InstancedMesh, InstancedBufferAttribute | `u`, `t` |
| MeshBasic / Lambert / Phong / Standard / ShaderMaterial | `C`, `D`, `E`, `F`, `Q` |
| Box / Plane / Sphere geometry | `e`, `J`, `S` |
| Vector2, Vector3 | `V`, `W` |
| Texture | Not exported; use `material.map.constructor` (`src/content/PoiSigns.js:202-208`) |

## Appendix D — Open questions

1. Does WorlDrive still send `INIT` / `PROMPT_ACTIVE` to `src/integration/bridge.js`? If so they are ignored today; it should move to `config.set` / `config.apply`.
2. The engine splash states CC BY-NC-ND 4.0 (D:21040-21046) while `LICENSE` is MIT. Committed OSM-derived data adds ODbL. The README should state "code MIT, map data ODbL". *WP14:* the README now says so, and the splash credits the map data under the CC line. The CC line itself is unchanged and still open.
3. The unmerged MapGen branch (extra heightmap presets) is independent of this plan. Decide whether to rebase or drop it; it conflicts with current `main`.
4. Does WorlDrive tolerate additive keys in `road-graph.json` (`junction`, `edge`, `georef`)? *WP17:* a map world's graph adds only top-level keys (`world`, `corridor_sha256`, `hand`, `route_end_node`, `georef`) and `scene.world`. Nodes and edges keep the rural graph's fields, and per-node `junction` / `edge` were left out. `slots.json` adds `exported_by`, `hand`, `world`, `options.sign_reach_m`, `excluded.blocked` and `zones`, and `zone_type` is now set. Whether WorlDrive's placer accepts the extra keys is still to be checked on its side.
5. Each world version adds 2-3 MB to git history. Acceptable, or host packs outside the repo? *WP14 measured it:* `ingolstadt-01@2026.12` adds 3.41 MB (2.52 MB pack + 0.89 MB gzipped source). Keeping the source gzipped was the user's choice (raw it would be 9.2 MB). Whether later versions move outside the repo is still open.

## Appendix E — WP0 results

Run on 2026-12-03 against `main` at `b516949` plus the WP0 patches. Settings: seed `3b2f86cd`, Hills, `normal` topography, view LOD 2, Roadster, lanes 1+1 unless stated. Harness: the Browser preview on a temporary copy of `index.html` that drives `requestAnimationFrame` from a timer and captures the console (deleted afterwards).

Development switches added by the spike: `?worldSpike=basic | loop | seg:<count>x<steer>,…` and `&worldPose=x,z,heading`. Nothing is persisted and there is no panel. WP3 replaced `?worldSpike=` with the persisted `?world=test:<name>` (Appendix F).

### E.1 Verdict

| # | Check (§6, WP0) | Result |
| --- | --- | --- |
| 1 | Live nodes equal the offline recurrence | **Pass**, bit for bit (target was 1e-6 m) |
| 2 | Same across reloads and lane configs | **Pass** |
| 3 | No generator errors; loader time comparable | **Pass** |
| 4 | No folded ribbon at tight turns | **Pass** for the road surface up to 16 m wide; walls on the inside of a turn not inspected |
| 5 | On-road through every feature; autopilot offset logged | **Pass** up to `|bT|` 1.5; at 1.7 the autopilot crosses the centreline |
| 6 | Self-crossing destroys the road | **Confirmed**, but the test as written (64 nodes) passes at view LOD 2; it fails at 13 and 25 nodes |
| 7 | Rural unchanged with the switch off | **Pass**, bit for bit against the committed engine; `content.map.check()` ok |

The mechanism works. The steer table alone is enough to make the engine road follow an external layout.

### E.2 Geometry and determinism

Method: SHA-256 over the `Float64Array` of `x, z, a` for nodes 5-2005 (the engine trims nodes behind the car and keeps 2,000 ahead), compared with `runCorridor` from `packages/world-plan` run in Node.

| Corridor | Hash (live = offline) |
| --- | --- |
| `basic` | `a00981f2…d86b733a` |
| Drive table (`seg:14x0,3x-1.13,12x0,5x0.6,5x-0.6,12x0,2x-1.7,12x0,3x1.13,12x0,2x1.7,12x0,20x0.072`) | `09c9f74b…3f8fa519` |
| `basic` with `worldPose=1200,-800,0.6` | `1cb43c98…507bd270` |

- Every node's `t` equals its table entry. No non-finite `x, y, z, a` in any run.
- `basic` gave identical node data on seven loads, including one with lanes 3+2 at 3.2 m (`w` = 8 on every node).
- A load that resumed from saved node 127 attached normally, so the loader fast-forward works with a steer table. Its hash window was not compared offline.
- `worldPose`: node 5 sits at (1241.2668, −771.7679) with heading 0.6, the car spawns on it with the on-road flag set.

### E.3 Loader

Three alternating loads each. CPU time is the time spent inside `requestAnimationFrame` callbacks until "Loading complete"; wall-clock time in this harness ranged from 0.9 s to 9 s for both and was not used.

| | Rural (native) | Guided (`basic`) |
| --- | --- | --- |
| CPU ms to "Loading complete" | 1887, 2240, 2123 | 2809, 2028, 1961 |
| Engine "Topography initialised in" (ms) | 619, 512, 593 | 491, 456, 333 |
| Frames to complete | 26, 25, 25 | 29, 23, 22 |

No "Midline stuck" or "Bad seed" in any guided load. The rural load on this seed prints "Max revert; allowing emergency bridge" twice; the guided load never does.

### E.4 Turn geometry

For a steer held over two or more nodes the heading changes by `θ = |bT| · 0.463` per node. Mean radius is `10 / θ`; the tightest point of the spline is `R_min = 5 · cos³(θ/2) / sin(θ/2)`. "Edge collapses at" is measured from the engine's own 1 m sub-samples (`ps`, `ns`): the offset at which the inside edge stops advancing. The advance ratio is 1 on a straight, 0 where the edge collapses and negative where it folds back.

| `|bT|` | θ per node | Mean R | `R_min` (formula) | Inside edge collapses at (measured) | Advance ratio at 3 m / 8 m offset |
| --- | --- | --- | --- | --- | --- |
| 0.6 | 15.9° | 36.0 m | 35.1 m | about 35 m (extrapolated) | — / 0.77 |
| 1.13 | 30.0° | 19.1 m | 17.4 m | 18 m | 0.83 / 0.56 |
| 1.5 | 39.8° | 14.4 m | 12.2 m | 13 m | 0.77 / 0.39 |
| 1.7 | 45.1° | 12.7 m | 10.3 m | 11 m | 0.73 / 0.28 |

On a 16 m road (lanes 3+2) the lane markings stay continuous through the 3-node and 2-node 90° turns. The engine adds chevron signs and a guardrail on the outside of tight turns by itself. Anything placed farther than `R_min` on the inside of a turn folds; the scenery layer must clamp inside offsets to `R_min`.

### E.5 Driving

Autopilot on, runs of 0.5 to 1.2 km on four tables (lanes 1+1, plus 3+2 for the drive table): **0 off-road frames, 0 wrong-way frames, 0 non-finite positions.** The failing self-crossing cases are in E.8.

- The autopilot chooses its own speed: 12.5-14.5 m/s through 80-90° turns, 19.5 m/s through the S-bend, 23-29 m/s on straights and the R = 300 m curve.
- On 1+1 the ego lane centre is 1.5 m **left** of the centreline. This confirms left-hand traffic (§2.3).

Deviation from the lane centre on the 6 m road, uninterrupted runs (+ is toward the driver's right; "inside" means the ego lane is on the inside of the turn):

| Feature | Steer | Deviation (m) |
| --- | --- | --- |
| R = 300 m | 0.072 | −0.10 … −0.01 |
| S-bend | ±0.6 × 5 | −0.41 … +0.47 |
| 90° in 3 nodes, outside | −1.13 | −0.09 … +0.59 |
| 90° in 3 nodes, inside | +1.13 | −0.49 … +0.13 |
| 80° in 2 nodes, outside | −1.5 | −0.11 … +0.87 |
| 80° in 2 nodes, inside | +1.5 | −0.66 … +0.43 |
| 90° in 2 nodes, outside | −1.7 | −0.13 … +0.90 |
| 90° in 2 nodes, inside | +1.7 | −0.69 … +1.82 and −0.68 … +2.39 (two runs) |

At +1.7 on the inside lane the steering saturates at 0.48 rad and the car swings 0.3 to 0.9 m past the centreline for about 1.5 nodes. It stays on the road surface.

### E.6 Regression

- Switch off, same seed: the committed engine (`HEAD` bundle) and the patched engine produce the same SHA-256 over `x, y, z, a, t, w` for nodes 5-2005 (`b504421f…d22d5111`).
- Switch off, seed `b4e6eba7`: `PromptDrive.content.map.check('synth-town-01', '2026.11')` returns `{ ok: true }`.
- Switch on, seed `b4e6eba7`: the same call returns `map_mismatch` at `n_50`. A guided world cannot pass as the pinned map.
- `npm run build`, `npm run test:world` (9 tests) and `npm run test:content` pass.

### E.7 Terrain under a guided road

The rural generator steers around steep ground. A steer table does not. `basic` from pose (1200, −800) reaches a 44 % grade at node 295, and 181 of the first 395 nodes are steeper than 15 %. The road is still drivable and the engine cuts it into the hillside, but it does not look like a road anyone would build. WP4 therefore gates Milestone A.

### E.8 Self-proximity

View LOD 2 (`Bt` 20, `Gt` 30, `Lt` 180 nodes).

| Case | Gap | Nodes between passes | Result |
| --- | --- | --- | --- |
| 270° loop, R = 95 m, right-angle crossing (`loop`) | 0 m | 64 | Clean. 0 off-road frames, lane offset steady, crossing renders normally |
| Three left turns round a block, right-angle crossing (`seg:20x0,3x1.13,3x0,3x1.13,3x0,3x1.13,30x0`) | 1.7 m | 25 | Fails. Terrain covers the road before the crossing, the car is thrown about 70 m upward, 2,180 off-road frames, the drive does not recover |
| Cloverleaf, 270° in 9 nodes (`seg:20x0,9x1.13,30x0`) | about 1 m | 13 | Fails. Grass over the road, the car sinks into the surface of the first pass, 223 off-road frames, speed drops to 6.6 m/s |
| Hairpin, parallel legs (`seg:20x0,6x1.13,30x0`) | 38 m | 8-44 | Clean. 0 off-road samples, both legs render |

The threshold at LOD 2 lies between 25 and 64 nodes, consistent with `Gt + Bt` = 50. The LOD 4 figure (90, 120 with margin) follows from the same formula and was not measured. Distance matters less than expected: 38 m between parallel legs is already clean.

### E.9 Decisions

| Constant | Decision |
| --- | --- |
| `BT_MAX` | 1.5, hard cap in the corridor builder |
| `R_FILLET` | 20 m preferred (steer about 1.08, deviation within 0.6 m), 15 m minimum (steer about 1.44, within 0.9 m) |
| Self-proximity, hard | Unchanged: under 40 m needs 120 nodes. Validated at LOD 2 only |
| Self-proximity, cosmetic | Unchanged, unverified |
| Inside offsets | Scenery clamps any inside offset to `R_min` of the local steer (E.4) |

### E.10 What this changes in later work packages

1. **WP3, S6 is not optional.** A spike drive saves its progress under the rural key (`<seed>_Hills_normal_node`). The next rural load on that seed resumes mid-road and `content.map.check()` returns `map_start_offset`. Until S6 lands, clear that key after using the development switch.
2. **WP4 gates Milestone A** (E.7). §7 and WP10 are updated.
3. **WP5:** the autopilot already slows for curvature, so per-node `vmax` is for speed limits, not for turn safety. *Confirmed in WP5* (H.3): the curvature target already holds the car under the 2+2 section's limit, which binds only ahead of a lower one.
4. **WP6:** the engine places chevrons and guardrails on tight turns on its own. The decoration gate must cover them in urban worlds. *Done:* chevrons are warning signs and guardrails are road walls, both gated per zone (I.2).
5. **WP8:** `ps` / `ns` exist only for about 110 nodes ahead of the car at LOD 2 (`wt`). Scenery that needs the smooth centreline farther out evaluates the spline from `packages/world-plan`.
6. **WP5:** `LaneRoads.set` on a live road clamps to ±1 lane per direction per apply. World stamps must not go through the live setter. *Done in WP5:* stamps are written by `WR_stamp` straight onto each new node; `LaneRoads` only stores intent while a world with a lane table runs.
7. **WP1:** `scripts/build-main.js` now has a `replaceUnique` helper (throws unless the anchor matches exactly once). The WP0 patches use it; WP1 moves the older patches onto it. *Done in WP1:* the strict helper is `replaceOnce` in `scripts/lib/replace-once.js` and every patch uses it (Appendix F.1).

### E.11 Not verified

- Self-proximity thresholds at view LOD 0, 1, 3 and 4, and the cosmetic rule.
- Walls and barriers on the inside of tight turns.
- Corners over 90° as a single fillet (`THETA_MAX`).
- `straight` and `flat` topography and the Planet scene. The guided steer is applied after the `straight` override in the patch, but that path was not run.
- Traffic actors on a guided road (traffic was off).
- Frame rate. The harness does not pace frames like a real display.

### E.12 Harness notes

- `npx serve` redirects `/zz-test.html?…` to `/zz-test` and drops the query string. Open `/zz-test?…` directly.
- Vehicle physics runs on wall-clock time, so a timer-driven frame pump does not change driving speed.
- Driving writes `<seed>_<scene>_<topography>_node`, `has-autodrive`, `no_prompt_fps` and `seen-boost` to `localStorage`; `LaneRoads.apply()` writes `pd-lane-config` and reloads the page. Remove them after a run.

## Appendix F — WP1-WP3 results

Done on 2026-12-03, same harness and settings as Appendix E.

### F.1 WP1 — build hygiene

- `scripts/lib/replace-once.js` throws on a missing anchor, on an anchor that matches more than once (`matched N times`) and on an empty anchor, and inserts the replacement literally. Every patch in `scripts/build-main.js` uses it; the WP0 `replaceUnique` is gone.
- Every existing anchor already matched exactly once: switching to the strict helper rebuilt a byte-identical main bundle.
- `npm run test:build` (6 tests): the helper cases, plus a check that rebuilding reproduces the committed main bundle.
- The `WR_*` preamble (before `const laneNextWidth`, D:3138) now holds `WR_get`, `WR_on`, `WR_steer` (+ `WR_badSteer`), `WR_pose0`, `WR_suffix`, `WR_tick` and `WR_reset`.

### F.2 WP2 — world-plan core

- `packages/world-plan/src/projection.js`: `createProjection({ lat, lon, h })` returns `toLocal(lat, lon, h) → { x, y, z }` (x east, z south, y up) and `toWgs84(x, z, y)`; plus `headingToBearing` / `bearingToHeading` (bearing = a + 90°). WGS84 → ECEF → ENU on the exact ellipsoid.
- Tests (`npm run test:world`, 16 in the package): origin maps to 0; north gives z < 0, east gives x > 0; 0.01° is 1,112.1 m of latitude and 734.4 m of longitude at 48.77° N; round trip under 1 mm over a 6 km square; stepping the recurrence at bearing 0 moves north and +normal points east.

### F.3 WP3 — facade and guided road

Runtime (`src/world/` → `static/js/world.js`, loaded after `traffic.js`, before `api.js` and the main bundle):

- `registry.js`: kinds `rural | highway | suburban | urban | map | test`. This build loads `rural` and `test`; the others return `kind_unavailable`. `test` is a development kind for steer tables: built-ins `basic` (162 nodes, the WP0 table), `turns` (114, the WP0 drive table), `loop` (85) and `long` (5,000), or `test:seg:<count>x<steer>,…`. Tables are validated (|steer| ≤ 2.5, at most 100,000 nodes, first 6 steers 0) and so is the pose (finite, within ±1e6 m). World ids are `rural`, `test:<name>` or `test:seg:<fnv1a>`, plus `@<fnv1a>` for a pose.
- `store.js`: `localStorage['pd-world-config']`, absent for rural. Unreadable or invalid → rural with a warning.
- `WorldRoads.js`: the facade (`get / set / reset / apply / subscribe / list / active / segments / steerAt / live / error / progressSuffix / on`) and the engine contract. `?world=` and `&worldPose=` are persisted at load; an invalid `?world=` keeps the stored world and is reported by `error()`. API reference: `API.md`, "Guided worlds (preview)".

Engine seams added to WP0's S1 / S2 (`scripts/build-main.js`):

- S6: `getConfigKey()` appends `WR_suffix()` (`_world-<id>`, empty for rural). `checkRecordBreak` returns false and `submitRecord` sends nothing while a guided world is active.
- S7: `WR_tick(e)` after `trafficTick` attaches lazily once the car sits on a node and then calls `_engineUpdate` every frame; `WR_reset()` at the top of `pregenerate()`. Both return at once on the rural road.
- `WR_steer` logs the first unusable steer and reports every one to `_engineSteerError`.

First-party changes: `progressNodeKey()` in `src/api/PromptDriveApi.js` appends `WorldRoads.progressSuffix()`, so `config.set({'scene.startNode': n})` stages the stored world's key. `checkLiveMap` (`src/content/maps.js`) returns `map_mismatch` when the loaded world differs from the map's (`rural` for every registry map), and `content.map.apply()` sets the stored world back to rural.

Changes from the plan:

- `world.kind` in `PromptDrive.config` and `PromptDrive.world` stay in WP7; until then `?world=` and `window.WorldRoads` are the interface.
- Found in verification: `content.map.apply()` stored rural, but its reload kept `?world=test:basic` in the URL and re-selected the test world. `WorldRoads.set()` / `reset()` now remove `world` and `worldPose` from the address bar (they were persisted at load, so nothing is lost).

Verification (Browser preview, seed `3b2f86cd`, `test:long` from pose (1200, −800, 0.6) unless stated):

| Check | Result |
| --- | --- |
| 5,000-node corridor matches offline (target 1e-6 m) | **Pass.** Nodes 5-2005: max deviation 0 m and 0 rad, SHA-256 of `x, z, a` equal to the Node `runCorridor` (`179b6e9e…2f9bfc29`). After `config.set({'scene.startNode': 3000})` + `apply()`, nodes 3005-5005: max deviation 0 m. Node 3005 depends on every earlier steer, so the loader's fast-forward reproduced the nodes in between too |
| Non-finite steer logs and continues straight | **Pass.** NaN injected at k = 3995 (table steer −0.003) during the fast-forward: one warning, "non-finite steer for node 3996 (NaN); continuing straight", `steerErrors` 1, no non-finite node. The live road equals the replay with that steer set to 0 (0 m) and differs from the unmodified table by up to 41.9 m 2,000 nodes later |
| Saved progress does not collide | **Pass.** A 25-node drive wrote only `3b2f86cd_Hills_normal_world-test-long-a1ee9ef3_node`. A rural load on the same seed used key `3b2f86cd_Hills_normal` and started at node 0 while the world key held 5006 |
| Route end | `routeEnd` fired once, at node 5000; the autopilot drove on into the run-out with 0 off-road frames |
| Rural unchanged | `?world=rural`, same seed: SHA-256 of `x, y, z, a, t, w` for nodes 5-2005 is `b504421f…d22d5111`, identical to the committed engine (E.6) |
| Content map | `test:basic` on seed `b4e6eba7`: `content.map.check()` → `map_mismatch` ("expected world "rural", loaded world "test:basic""). `content.map.apply()` → reload on rural → `{ ok: true }` |
| Build and tests | `npm run build` (bundles unchanged by a second build); `test:world` 30, `test:build` 6, `test:content` 35, all pass |

Not verified:

- Record gating. It needs a timed 160-node run on a guided world; the patch was only reviewed.
- `pregenerate` without a reload (an in-game scene or topography change) on a guided world. `_engineReset` is unit-tested only.
- Traffic on a guided road, other topographies, the Planet scene (as E.11).
- Every load in the harness requests `GET /null` (an `<img>` with a null `src`, about 1.1 s after load) and gets a 404. `world.js` creates no DOM, so it is not from this work; not traced further.

## Appendix G — WP4 results

Done on 2026-12-03, same harness and settings as Appendix E.

### G.1 What changed

- `packages/world-plan/src/terrain.js`: `TERRAIN_PROFILES` (one profile, `gentle`), `terrainProfile(name)` (a fresh mutable copy in the topography-table shape), `isTerrainProfile(p)` and `TERRAIN_BOUNDS` (water level 2 m, water feelers 6 m, origin search 20 m, grade 8 %). It is the first package module in the browser bundle: `scripts/build-world.js` puts it ahead of `src/world/`.
- `src/world/registry.js`: `WORLD_KIND_TERRAIN` maps rural to `null` (native terrain) and every guided kind to `gentle`. `active()` and `list()` report it; `WorldRoads.terrain()` and the engine's `_terrain()` return a copy of the active profile, or `null` on rural.
- S4 (`scripts/build-main.js`): `WR_terrain(topo)` returns the world's profile when a guided world is active and the profile is complete (finite height scale and offset, non-empty resolutions, positive road width, integer smooth window); otherwise it returns the topography entry unchanged. The Hills `initialise()` passes its result to `new wi(…)`, `bt(…)` and `Vt(…)`.

`gentle` = `{ heightScale: 35, heightOffset: 50, resolutions: [2, 6], compound: false, squared: true, depthHeightFactor: 0.5 }`, road width 3, smooth window 7.

Changes from the plan:

- **Parameter substitution, not a wrapper.** The heightmap is a pure function of (seed, parameters), so a different parameter set is all S4 needs today. The wrapping object in §4.3 waits for DEM or river carving.
- **One profile for every guided kind.** Urban and map worlds may move to a flatter profile when buildings arrive (WP8, WP16); the per-kind table is the switch.
- **The smooth window stays at 7.** `nl = Math.floor(ft / 2)`, the generator's pre-roll, is computed once from the window when the engine module loads, so a profile cannot change it safely.
- **Hills only.** The Planet scene builds its own heightmap class (`Xo`, `Fr.topography`, D:12781) and is not patched. Since then the Planet (Off-world) scene has been removed altogether (its assets are not shipped and its loader hangs; see §4.4), so Hills is the only scene.

### G.2 Choosing the parameters (offline)

The engine's heightmap code (`var ui = class {` up to the grass texture import, D:4213-4740) runs in Node with the vendored `alea.min.js`, so heights are the game's own. Per seed: the `long` table from pose (1200, −800, 0.6), the `basic` table (2,000 nodes) and eight straight rays of 3,000 nodes, 31,000 nodes in all. Ground is sampled under the road and 20 m and 60 m to each side; grade is the rise between nodes after the engine's 7-node moving average. Worst case over 27 seeds:

| Profile | Height scale / offset | Resolutions | Lowest ground (m) | Highest road (m) | Max grade | 99th pct grade |
| --- | --- | --- | --- | --- | --- | --- |
| native `normal` | 160 / 95 | 3, 12, 24 | −90.7 | 308.4 | 117.4 % | 58.8 % |
| A | 30 / 45 | 3, 9 | 26.4 | 63.4 | 7.5 % | 4.2 % |
| B | 40 / 50 | 3 | 3.5 | 95.5 | 17.2 % | 11.0 % |
| C | 25 / 40 | 3 | 10.9 | 68.5 | 10.8 % | 6.9 % |
| E | 35 / 45 | 2, 6 | 25.1 | 66.0 | 6.4 % | 3.4 % |
| F | 30 / 40 | 3, 8 | 25.9 | 54.3 | 5.6 % | 3.4 % |
| **G = `gentle`** | **35 / 50** | **2, 6** | **29.9** | **71.0** | **6.5 %** | **3.4 %** |

A, E, F and G use `depthHeightFactor` 0.5 (F 0.4). A single coarse grid (B, C) is too steep. `gentle` has the most margin above water and the origin search (20 m) of the profiles that stay under 8 %, and 40 m of relief, so the ground still rolls. On six further seeds it gives a lowest ground of 29.4 m and a max grade of 5.9 %. `test/world/terrain.test.js` repeats the scan on four seeds and six corridors (15,000 nodes) on every `npm run test:world`, with the native profile as a control.

### G.3 Verification in the browser

Live nodes after load (`roadState.head` to `tail`), seed `3b2f86cd`. Grade is between consecutive live nodes (`n.p.y`, already smoothed by the engine). Sea walls need a node at or below 3 m (`Ta.waterThreshold`, D:7288); bridges set `n.bridge`.

| World | Nodes | Road height (m) | Max grade | 99th pct | Lowest ground ±60 m | Bridges | Nodes ≤ 3 m |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `test:long` @ (1200, −800, 0.6) | 5-2005 | 32.0-65.3 | 3.8 % | 3.4 % | 31.9 | 0 | 0 |
| `test:basic`, native origin | 5-2005 | 33.7-63.3 | 3.0 % | 2.9 % | 33.5 | 0 | 0 |
| `test:long`, native origin | 0-2001 | 39.1-63.0 | 2.3 % | 2.1 % | 38.9 | 0 | 0 |
| *Control:* `test:long` with S4 disabled | 0-2001 | 2.0-240.0 | 58.8 % | 45.1 % | −20.8 | 0 | 109 |
| *Control:* rural | 5-2005 | 3.3-215.3 | 18.5 % | 18.0 % | −15.2 | 0 | 0 |

Without S4 a guided road runs straight through the sea at water level (109 nodes at 2 m) and gets no bridge, because bridging is native steering logic that S1 skips. The wall controller only builds segments near the car; on `gentle` they were drystone or none, never sea wall or bridge wall.

| Check | Result |
| --- | --- |
| No water, sea walls or bridges | **Pass.** Table above: lowest road node 32.0 m, lowest ground within 60 m 31.9 m, no bridge flag, no wall of type sea wall (1) or bridge (3) |
| Grade along a 2,000-node corridor under 8 % | **Pass.** 3.8 % max on `test:long` from the pose, 3.0 % and 2.3 % from the native origin |
| Load time within 20 % of rural | **Pass.** CPU time inside frame callbacks until "Loading complete": rural 2.4-3.5 s over 6 loads (median 3.0 s), guided 2.2-3.7 s over 5 loads (median 2.6 s). Back to back, rural then `test:long`: +11 %, +12 %, 0 %. Building the terrain takes less time on a guided world; the far grid takes more (about 1.5 s against 1.1-1.3 s). The same route on native terrain loads in 1.5 s, probably because sea cells carry no vegetation while `gentle` ground is land everywhere |
| Road layout unchanged by terrain | `test:long` from the pose: nodes 5-2005 match the offline recurrence at 0 m and 0 rad |
| Native origin search | Ends on its first probe: node 0 at (0, 63.1, 0) |
| Driving | Autopilot from node 5 to 48.5 (about 435 m) on `test:long`: 0 off-road frames, no NaN, the car within 0.21 m of the road node height |
| Rural unchanged | Committed bundle and WP4 bundle, `?world=rural`, nodes 5-2000: SHA-256 of `x, z, a` (`24000b3cac852576…`) and of `y` (`4a9946d1c59a468d…`) identical. Content map on seed `b4e6eba7`: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }` |
| Build and tests | `npm run build` (only `world.js` and the main bundle change); `test:world` 38, `test:build` 6, `test:content` 35, all pass |

Not verified:

- Screenshots. Checks are numeric; how the ground looks from the car was not inspected.
- Frame time while driving (only load CPU was measured). The Planet scene with a guided world is moot: the scene was removed later (§4.4).
- Live nodes beyond 2,005; the offline scan covers 5,000-node corridors.

## Appendix H — WP5 results

Done on 2026-12-03, same harness and settings as Appendix E (seed `3b2f86cd`).

### H.1 What changed

**Lane tables** (`packages/world-plan/src/stamps.js`, bundled into `world.js` after `terrain.js`, no imports):

- A world may carry `lanes: [[count, { forward, backward, width?, vmax? }], …]`: forward 1-5, backward 0-5, `width` 2.4-3.75 m (null or absent: the terrain profile's road width, 3 m on `gentle`), `vmax` 1-70 m/s (absent: no limit). The last segment runs on into the run-out.
- `compileStamps(segments, defaultWidth)` and `stampAt(compiled, k)` give each node the fields the engine's `laneSync` would resolve for that layout: `laneTotal`, `laneDivRatio`, `laneEgoRatio`, `laneWidth`, `laneIsDefault: false`, `w = laneTotal × laneWidth / 2`. A layout change tapers over the first 9 nodes of the new segment with the smoothstep of `laneRestampAhead` (`LANE_RAMP`), so a world taper and a rural taper look alike. `vmax` steps at the segment start.
- `packages/world-plan/test/stamps.test.js` (8 tests) checks every node against a direct port of the engine code with `Object.is`.

**Registry and facade** (`src/world/`):

- String form: `test:seg:<steer table>;lanes:<count>x<forward>+<backward>[w<width>][v<vmax>],…`. A `+` that a URL query turns into a space is accepted. A custom world's id hashes the lane table too; a table without lanes keeps its pre-WP5 id.
- Built-in `test:lanes` (276 nodes): 1+1 for 60 nodes; a 2+2 at 3.2 m and 25 m/s with a right and a left 90° turn in 3 nodes (91-93, 134-136); a 1+1 at 13.9 m/s from node 180; 2+1 at 3.5 m from node 240.
- Errors: `bad_lanes` for an invalid table; `bad_config` for lanes on rural or on a built-in table.
- `WorldRoads.lanes()`, `stampAt(k)`, `stampsLanes(input?)` (does the stored or given world stamp lanes); `active().lanes`; `list()` marks test tables with `lanes`. Engine contract: `_lanes()`, `_stamp(k)`.

**Engine** (seam S3, `scripts/build-main.js`):

- `WR_stamp(node)` after `laneStampNode` for the head and every new node writes the stamp (a non-finite stamp is logged once and the `LaneRoads` stamp kept).
- `WR_lanes()` returns early from `laneRestampAhead` and makes `laneSync` ignore the stored `LaneRoads` intent, so `Yt` stays the topography's half-width.
- Autopilot: `WR_vmaxAhead(node, x, z)` is the lowest `√(vmax² + 2·2·d)` over the next 40 nodes, `d` measured from the car. The target speed is capped to it. While it binds, braking starts 1 % over the target and is at least 8 × the relative overspeed (the native gain is 1).
- Metrics: the ego-lane centre and lane half-width come from the node behind the car and the next, interpolated by the segment fraction like `w`. The default single carriageway keeps the original formula.

**Traffic** (`src/traffic/`):

- `_fullLanes(node, forward)`: whole lanes on a side. `_laneCount` is fractional inside a taper.
- Spawns pick from the whole lanes at the spawn point. On a uniform road the random sequence is unchanged. Spawn speed and cruise are capped by `_limit(node, t, dir, speed)`, the same curve with `limitDecel` 2 and `limitNodes` 40, measured from the vehicle.
- A vehicle whose lane ends is held at the carriageway edge. It takes the outermost remaining lane once it sits on that lane's centre, and is recycled if its side has no lane left.
- `_senseLane` (`mergeNodes` 12, about 120 m): within that window of a lane drop, a vehicle in the ending lane queues with the lane it will merge into. `_sense` follows any vehicle that shares either lane, so merges zip in road order.

**Lanes and API:**

- `LaneRoads.locked()` returns `{ by: 'world', world }` while a world with a lane table runs.
- `set()` then stores the intent without the live ±1 clamp. It applies to the next road without a table.
- The panel is read-only and says why.
- `dynamic.lanes` / `dynamic.set({ lanes })` and `config.apply({ mode: 'ahead' })` return `world_controlled` when the active world stamps lanes; `config.set({ lanes })` does when the stored world does.

### H.2 Changes from the plan, and what verification found

1. **Who locks.** Any world with a lane table locks lanes. §4.3 split it by kind (map worlds lock, synthetic kinds set the default intent); that is now a property of the table, decided per kind when the kinds arrive.
2. **Intent leaked into `Yt`.** The first build kept the stamps but `laneSync` still resolved the stored intent. A stored 3+1 at 3.5 m set `Yt` to 7 m, which would move drystone walls and their caps to 8 m from the centre on the world's 1+1 stretch. Fixed (H.1). As a result `LaneRoads.resolved()` reports the topography's single carriageway on such a world.
3. **Speed limit overshoot.** The first build entered the 13.9 m/s zone at 16.1 m/s (+16 %). The native brake is `v / target − 1`, so following a 2 m/s² curve takes about 15 % overspeed. Also, the distance was counted from the node behind the car, up to 10 m too long. Measuring from the car and raising the gain gives 14.2 m/s at node 180 (+2 %). Traffic got the same distance fix.
4. **Fractional lane counts.** Inside a taper `_laneCount` returned 1.07-1.52 forward lanes. The spawn pick and the merge hand-off could have produced lane 1.07. `_fullLanes` replaces it in both.
5. **Merges piled up.** With 14 vehicles, six crashed into each other at nodes 190-193, just past the 4→2 merge. They blocked lane 1 and the ego stopped behind them ("Autodrive stuck; forcing a reset"). Cause: a merging vehicle and the cars in the lane it merged into could not see each other. Fixed by the zip merge.
6. **Metrics stepped in a taper.** The lane centre used the node-behind ratio times the interpolated `w`, which steps 0.1-0.3 m at every node of a taper. Now interpolated: the 2→4 taper matches the stamps within 3.7 mm and changes at most 1.6 mm per frame.

### H.3 Verification in the browser

| Check | Result |
| --- | --- |
| Live nodes match the stamps | **Pass.** Nodes 5-2005 on `test:lanes`: every lane field, `w` and `vmax` equal `WorldRoads.stampAt(i)` bit for bit (0 of 2,001 differ). Taper nodes 60-68: `w` 3.11 → 6.28, 6.4 from node 68 |
| Taper survives a lane-config change | **Pass.** `dynamic.lanes({ forward: 3, backward: 1, width: 3.5 })` and `config.set({ lanes })` return `world_controlled` and stage nothing. `LaneRoads.set` stores 3+1 at 3.5 m. Nodes 55-250 are unchanged after it (196 nodes, 0 differences). After a reload with that intent stored: 0 of 2,001 nodes differ, and `resolved().halfWidth` is 3 |
| Autopilot holds its lane through a 3-node 90° turn | **Pass.** Nodes 10-262: 0 off-road frames, no NaN, no wrong-way frame. Deviation from the ego-lane centre: straights within 0.08 m; right turn (91-93) −0.65 to +0.09 m; left turn (134-136) −0.12 to +0.58 m. The lane half-width is 1.6 m, so the car body stays inside its lane |
| Lane metrics match the stamps | **Pass.** `lateralOffset` against `−lat − laneEgoRatio·w` from the stamps (both interpolated): 1+1 0 m, 2→4 taper ≤ 3.7 mm, turns ≤ 13 mm. `laneHalfL` / `laneHalfR` equal `laneWidth / 2` (1.5, 1.6, 1.75 m; ≤ 0.8 mm in the taper) |
| Autopilot speed limits | **Pass.** 2+2 (25 m/s): 23.2 m/s at most; the curvature target is lower. Braking for the 13.9 m/s zone starts at node 170. Speed is 14.2 m/s at node 180, 13.4 at 181, then 13.2-13.3 through node 239, and back to 24.7 in the 2+1 without a limit |
| Traffic spawns match the stamps | **Pass.** Density 14, cruise 28 m/s, oncoming on: 47 spawns logged, each on a whole lane at its spawn node (±2 only in the 2+2; −1 / 1 / 2 in the 2+1). Spawn speed 25 in the 2+2, 13.9 in the zone, 28 elsewhere. Every vehicle not merging sits on `_laneCenter` exactly |
| Traffic merges and limits | **Pass.** 9 merges finished, all still driving: 5 forward 2 → 1 over nodes 180-187, and 4 oncoming −2 → −1 over nodes 67-60. 0 collisions, every vehicle in `driving` mode. Max speed on limited nodes 13.9 and 25.0 m/s, 0 samples over the limit. The slowest vehicle while queuing to merge did 5.5 m/s |
| Rural unchanged | **Pass.** `?world=rural`, nodes 5-2000: SHA-256 of `x, z, a` (`24000b3cac852576…`) and of `y` (`4a9946d1c59a468d…`) identical to WP4 (G.3); every node keeps the default lane fields and no `vmax`. Seed `b4e6eba7`: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }` |
| Build and tests | `npm run build`; `test:world` 50 (8 new stamp tests, 4 new facade tests), `test:build` 6, `test:content` 35, all pass |

### H.4 Not verified

- Screenshots. Markings, tapers and merging traffic were checked numerically only.
- Rural `LaneRoads` tapers with traffic. The edge hold and zip merge apply there too but ran only on `test:lanes`.
- One-way layouts (backward 0), and an oncoming side that ends (`laneEnded` recycling).
- Deviation in the 4→2 and 2+1 tapers with the interpolated metric. The 2→4 taper was re-driven after the fix (H.2.6); the others were measured with the stepped metric (within 0.51 m, steps included).
- Drystone walls on stamped wide sections (WP6 note). *Done in WP6* (I.1, I.2).
- A manual driver: `vmax` is a target for the autopilot and traffic, not a governor. Telemetry exposure is WP7 (`road.maxspeedKmh`).
- Load and frame time. The stamp lookup is a binary search per new node.

### H.5 Harness notes

- A drive saves `<seed>_Hills_normal_world-test-lanes_node`, and the next load restores the car there. Clear it between drives.
- `RoadTraffic.set` applies on reload.
- `content.map.apply()` changes the stored seed, scene, topography and start node. Restore them after the check.

## Appendix I — WP6 results

Done on 2026-12-03, same harness and settings as Appendix E (seed `3b2f86cd`).

### I.1 What changed

**Decoration tables** (`packages/world-plan/src/deco.js`, bundled into `world.js` after `stamps.js`, no imports):

- A world may carry `deco: [[count, profile], …]`, run-length over nodes like the lane table. The last segment runs on into the run-out. A profile says what the engine may put beside the road; distances are metres outside the carriageway edge (the node's `w`):

  | Profile | Walls, fences, guardrails, caps, end markers, drystone | Warning signs (turn, gradient, chevron) | Grass and bushes from | Trees and field walls from |
  | --- | --- | --- | --- | --- |
  | `rural` | yes | yes | 0 | 0 |
  | `motorway` | no | no | 1.5 | 10 |
  | `suburban` | no | no | 12 | 45 |
  | `urban` | no | no | 25 | 120 |
  | `industrial` | no | no | 20 | 80 |

- `checkDecoSegments` (canonical copy or `bad_deco`), `compileDeco`, `decoAt(compiled, k)` (binary search; one shared frozen profile object per profile, so a node keeps a reference without allocating), `isNativeDeco`.
- `createClearRaster(cell)`: 10 m cells, each remembering the newest node that cleared it. `add(seg)` clears every cell that may lie in the segment's slab between its two node normal lines (centre at most half a diagonal outside either line) and within `w + trees` of the segment (plus half a diagonal). The band is never smaller than the profile's and spills at most half a diagonal into the next zone. Also `clearedAt(x, z)`, `prune(minNode)`, `clear()`.
- `packages/world-plan/test/deco.test.js` (8 tests): profiles, validation, lookups, the raster band both ways, slab clipping against round caps, pruning, bad input, and a zone band through an 80° turn on `runCorridor` geometry (footprint ⇒ cleared; cleared ⇒ within two half-diagonals of a zone slab).

**Registry and facade** (`src/world/`):

- String form: `;deco:<count>x<profile>,…` after the steer table, with or without `;lanes:`, each once, in either order. A custom world's id hashes the decoration table too; a table without one keeps its WP5 id.
- Built-in `test:deco` (702 nodes): rural 0-159 (2+2 at 3.2 m), urban 160-379 (2+2), suburban 380-519 (1+1), rural from 520 (1+1). Each zone has an 80° turn in 2 nodes at the steer cap 1.5, where the engine puts up chevrons: 81-82 right, 241-242 left, 431-432 right, 561-562 left.
- Errors: `bad_deco` for an invalid table; `bad_config` for `deco` on rural or on a built-in table.
- `WorldRoads.deco()`, `decoAt(k)`, `clearAt(x, z)`; `active().deco`; `list()` gives `decoProfiles` and marks test tables with `deco`; `live().clearCells`. Engine contract: `_deco()`, `_decoAt(k)`, `_decoNode(node)` (adds the segment two nodes back, whose normals are final, to the raster, and returns the node's profile), `_clearAt(x, z)`. Every 100 nodes the car prunes cells last cleared more than 300 nodes behind it. The raster is a pure function of the road, so an engine reset that rebuilds the same road needs no clear.

**Engine** (seam S5, `scripts/build-main.js`). Every gate runs only when the world has a decoration table (`WR_decoC()`, fixed for a page); on the rural road and on guided worlds without a table the engine decorates as before.

- `WR_stamp` also sets `node.wrDeco` (the shared profile, or `null`).
- Roadside objects: `addObject` drops `WarningSign` where the zone's `signs` is false, and `WallCap` / `VergeMarker` where its `walls` is false. Bridge supports stay.
- Road walls (Hills wall controller): `addLeftSegment` / `addRightSegment` trim each segment to the first run of nodes whose zone allows walls (a trimmed copy, so the generator's own record is untouched) and drop it if less than one node is left. This covers guardrails and fences, including those the engine puts on tight turns.
- Drystone: the marks where field walls meet the road (`dswl` / `dswr`) are not set on nodes whose zone has no walls, so the drystone generator places no run and no cap there.
- Near terrain cells: once per vertex, `WR_vegNear` stores a level in `cell.wrVeg` (0 nothing, 1 grass only, 3 grass and trees). Grass placement (`placeGrassRow`) skips level 0, and the near tree mask is 0 below level 3. Near trees and the trees at wall ends ask `WR_nearTreeOk` for their own position.
- Far trees (`computeTreeRow`, one 10 m cell at a time) and field walls ask the clear raster. A cleared tree cell gets no trees; a field-wall vertex in a cleared cell is treated like one by water (no wall), and the near field wall there is skipped.
- Walls from the node's `w`, in every guided world (`WR_onC()`, with or without a table): drystone distance `w + 1` (native `Yt + 1`), caps `w + 1.1`, drystone marks and field-wall ends `w + 1.25` (native `Lo = Yt + 1.25`), and a road wall's collision distance at least `w + Ut` (0.4 m, `WR_wallMag`), the rule `laneRestampAhead` applies on the rural road. The rural road keeps `Yt` and `Lo`.

### I.2 Verification in the browser

| Check | Result |
| --- | --- |
| No walls, signs or drystone in urban and suburban zones | **Pass.** Autopilot over `test:deco` nodes 5-717, and again over 145-560: 0 roadside objects, 0 wall segments and 0 drystone marks on all 220 urban and 140 suburban nodes, including the 80° turns at 241-242 and 431-432 |
| Rural zones keep the engine's decoration | **Pass.** First drive, both rural zones (turns at 81-82 and 561-562): 8 warning signs, 2 verge markers and 2 wall caps; road walls of two types (engine types 0 and 2); right walls on 11 nodes, left on 2, drystone on 10. The re-run over 500-560 alone (the rural 1+1 from node 520): 4 warning signs, 1 verge marker, 2 wall caps, walls of types 0 and 2 |
| Walls stand outside the node's carriageway | **Pass.** Every node with a wall in those drives: wall distance ≥ `w + 0.4` m (0 nodes closer, on the 2+2 at `w` = 6.4 m and on the 1+1) |
| No trees or grass inside the bands | **Pass.** Every visible tree and grass or bush instance was surveyed (world position from the instance matrices; owner segment by the engine's slab rule): 24 surveys over nodes 145-490 and 8 over 500-556. Tolerance 0.5 m; 0 instances inside their zone's band. Closest: urban trees 123.9 m (band 120), urban grass 134.6 m (band 25); suburban trees 51.4 m (band 45; 79.0 m just before the suburban/rural line), suburban grass 12.16 m (band 12); rural trees 2 m and grass 0.05 m, as the engine places them |
| Zone lines | **Pass.** Rural/urban (160), urban/suburban (380) and suburban/rural (520) crossed with 0 violations. The rural zone after 520 has its grass back at 0.05 m from the edge |
| Driving | **Pass.** 0 off-road frames apart from one spawn sample after a reload (offset 0 before the car is placed), no NaN, no wrong-way frame. Mean lateral offset: urban 2+2 −1.60 m (ego lane centre −1.6), suburban 1+1 −1.50 m, rural 1+1 −1.50 m |
| Rural unchanged | **Pass.** `?world=rural` at load (head 0, tail 2001), nodes 5-2000: SHA-256 of `x, z, a` (`24000b3cac852576…`) and of `y` (`4a9946d1c59a468d…`) identical to WP4 and WP5; no node has `wrDeco`, `active().deco` is false. Seed `b4e6eba7`: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }` |
| Build and tests | `npm run build` (only `world.js` and the main bundle change); `test:world` 62 (8 new decoration tests, 4 new facade tests), `test:build` 6, `test:content` 35, all pass |

### I.3 Changes from the plan, and what verification found

1. **The apron moved to WP8.** S5 listed an apron (a flattened verge wider than the engine's, D:3600 / D:3717). Nothing stands on it until WP8 brings kerbs, pavements and buildings, and its width comes from the WP8 kit table. Changing the flatten now would change the terrain mesh and the physics ground for no visible gain. Until then the cleared ground is the engine's own terrain, without walls, signs or vegetation.
2. **The `veg(x, z)` mask has two parts.** Near the road the gate is exact for each grass vertex and tree: it uses the engine's own projection and is stored as one byte per cell vertex. Farther out it is the 10 m raster the facade fills as nodes are created. A single function of `(x, z)` would have to project every point onto the road again, which the engine's near cells already do.
3. **Zone ownership follows the engine.** A point belongs to the segment whose two node normal lines bracket it, and that segment to the zone of its first node. The first raster gave each segment round caps, which spilled each zone's band about 130 m back into the previous zone at the urban line. Every segment is now clipped at both node normal lines.
4. **Grass jitter.** The engine moves each grass blade up to 0.5 m per axis from its vertex. The first build left blades up to 0.71 m inside the band. The grass gate now widens the band by √½ m, and a vertex within that distance of a zone line takes the stricter zone.
5. **Tight turns.** On the inside of a 2-node 80° turn the node normals cross, and the engine's distance (`ii`) comes out up to about 1 m too large; grass sat 0.4 m inside the band there. The gates take the smaller of that and the distance to the chords of the two segments on either side (`WR_edgeNear`). This only ever makes a gate stricter.
6. **Walls follow `w` in every guided world**, not only in decorated zones (the WP5 note in H.4). On a stamped 2+2 (`w` = 6.4 m) on `gentle` ground (`Yt` = 3 m), drystone stood at 4 m, inside the carriageway; it now stands at 7.4 m.
7. **Signs and walls are separate flags**, so a later profile can keep chevrons without guardrails, or the reverse. Every non-rural profile drops both today.

### I.4 Not verified

- Screenshots. The gates were checked from the scene graph and the instance matrices, not looked at.
- The `motorway` and `industrial` profiles: unit tests only; no built-in table uses them.
- Field walls. They share the raster with far trees, which the surveys covered, but field-wall vertices in cleared cells were not counted.
- Traffic in decorated zones, where no road wall bounds the carriageway (traffic clamps to `rWallDist` where there is one).
- Load and frame time. Single loads only (`test:deco`: 3.6 s; `?world=rural`: 4.3-4.6 s with the harness pump). The near gate runs once per cell vertex; the raster scans about 800 cells per new node in an urban zone.
- An engine reset in the middle of a decorated drive.

### I.5 Pre-existing findings (not WP6)

1. **Far trees on the carriageway.** Far-tile tree instances stand on the road, mostly 450-600 m ahead of the car. On `?world=rural`, with no table, a drive over nodes 5-126 counted 78, up to 2.9 m inside the edge at nodes 60-75, one of them at the car's own node. The same showed on `test:lanes` and in the rural zone of `test:deco`. They are absent at load, and the far-tree shader has no distance cull. Whether fog or the near terrain hides them was not checked.
2. **Left wall sign on the rural road.** `laneRestampAhead` (D:3131) sets `lWallDist = -(node.w + Ut)` when a lane change widens the road past a left wall. Every generator stores the left distance as a positive magnitude (`-e.distance` of a segment built with `side = −1`, D:7461), and physics reads it as one (`a.d - lWallDist`, D:15166-15172). With the negative value the left wall at those nodes stops colliding. Guided worlds return early from `laneRestampAhead` and are not affected.

### I.6 Harness notes

- A saved-progress key set before a reload is overwritten when the page unloads. Set it from a `pagehide` / `beforeunload` listener added after the game's.
- The rural hashes are taken when loading completes (head 0, tail 2001). Once the pump runs on, the tail grows to 2005 and node heights near the old tail change, so pause the pump on "Loading complete" before hashing.
- The wall controller's staged segment lists can hold entries without a start node; skip them when sampling.

## Appendix J — WP7 results

Done on 2026-12-03, same harness as Appendix E. The main bundle is unchanged: WP7 adds no engine patch.

### J.1 What changed

**Config domain** (`src/api/config.js`, `src/api/PromptDriveApi.js`):

- Static keys `world.kind` (`rural | highway | suburban | urban | map | test`), `world.test` (implies `test`), `world.map` (`<mapId>@<version>`, implies `map`) and `world.spec` (the whole spec string, given alone). The keys of one `config.set` call describe one world: they are validated together at stage time by `WorldRoads.check`, every given key gets the same verdict, and a new world replaces any staged before. Errors carry the world's own code (`unknown_map`, `kind_unavailable`, `unknown_test`, `bad_spec`, `bad_config`, …).
- `config.apply()` commits the staged world through `WorldRoads.set`. The saved-progress key and `scene.startNode` follow the staged world. `config.apply({ mode: 'ahead' })` with a world staged answers `requires_apply`. Staging a world with a lane table after staged `lanes` adds a `warning`; staging `lanes` after it answers `world_controlled`.
- `config.clear()` drops everything staged.
- `scene.seed` is refused at stage time when the engine would refuse it (empty, `?`, whitespace), with a `message`.
- The engine prefers `?seed=`, `?node=` and `?topo=` over `localStorage` (D:2753, D:13172), so a stale query parameter undid a staged seed on the reload and kept a bad seed stuck. `config.apply()` now removes the parameters of the fields it commits (`history.replaceState`) and lists them in `droppedQuery`.
- `get()` gains `world: { active, stored, pending }`.

**`PromptDrive.world`**: `get`, `set`, `reset`, `apply`, `check`, `list`, `info`, `position`, `toLocal`, `toWgs84`. It does not touch `content.map.*`. `position()` finds the nearest 1 m road sub-sample (`ps`) over the car's node −4 … +5, refines it along the local tangent (±½ sample) and returns `node`, `t`, `s = node + t`, `x, y, z`, `heading`, `lateral` (along `ns`, + = driver's right), `onRoad`, `routeEndNode`, `onRunout`, and `edge`, `lat`, `lon` as `null`.

**Telemetry** `road = { node, edge, name, maxspeedKmh, junction, lat, lon }`: `node` and `maxspeedKmh` (from the node's `vmax`, else `null`) are live; the rest stay `null` until map worlds.

**Events**: `worldReady` (rural: on attach; guided: on `WorldRoads` `attach`), `worldError` (`kind: 'rejected'` for a refused `?world=` / `?map=`, emitted on attach; `kind: 'steer'`, `code: 'bad_steer'` for the first unusable steer, from the new `WorldRoads` `steerError` event), `worldRouteEnd`.

**Engine health**: `PromptDrive.health()` → `{ engine: 'loading' | 'running' | 'error', attached, error, loadError }`. A 1 s watch spots the engine's error screen (`#game-error-title`), records title and message, emits `simError` once and stops. `loadError` keeps the first uncaught page error before the engine attaches.

**Facade** (`src/world/`): `map:<mapId>@<version>` specs and `?map=` (short for `?world=map:…`; with both, `?map=` is ignored and logged). `WORLD_MAPS` is empty, so every map answers `unknown_map`, which also points to `content.map.apply` for content maps on the native road. `WorldRoads.check(spec)` validates without storing; `list()` gains `maps`; `set` / `reset` also drop `?map=`.

**Panel** (`src/world/WorldPanel.js`, bundled before `WorldRoads.js`, names prefixed `WP_` / `wp`): a **world** section in the settings sidebar with the running world, a kind picker for the next load (kinds this build cannot load greyed out, "(later)"), the test tables plus a custom spec field with live validation, **Load world** and **Back to rural**, and a note when the stored world differs from the running one or a `?world=` was refused. Keys typed in the section do not reach the game.

**Test console** (`api-test.html`): a **Map & world** group (seed with a random button, start node, road complexity, world: keep / rural / test table / custom spec / map, with highway, suburban and urban greyed out), **Load map now** (`config.clear`, `config.set` of these fields only, `config.apply`; a rejected field is shown and nothing reloads), **Recover** (rural, Hills, `normal`, a new random seed, start node 0), **World info**, **Position**, and a line with the running world. The other launch fields moved to a **Launch** group. The console counts the sim as reachable when it answers at all (any reply but a timeout), polls `health()` every 3 s, and shows `sim error: use Recover` or `sim answers, engine not running` in the badge. Telemetry rows for the road node and its limit.

**Tests**: `test/world/api.test.js` (10 tests: the built `world.js` and `api.js` in one VM with a stub bridge) covers staging and apply (stored config, progress key, `droppedQuery`), `world.spec` alone, error codes, seed refusal, lanes against a lane-stamping world, `config.clear`, calls before attach, `position()` on a synthetic road (including across a node boundary), telemetry `road`, the events and `get('world')`. `test/world/facade.test.js` gains the map cases, `check()`, `?map=` and the `steerError` event.

### J.2 Acceptance

| Criterion | Result |
| --- | --- |
| `config.set({ 'world.kind': … })` + `apply()` loads the world | **Pass with a test world.** `config.set({ 'world.kind': 'test', 'world.test': 'basic' })` + `apply()` reloaded into `test:basic` (162 nodes, gentle terrain). `'highway'` answers `kind_unavailable` at stage time until WP9/WP10 |
| `world.position()` correct | **Pass** (J.3) |
| Unknown map → `unknown_map` at stage time | **Pass.** `config.set({ 'world.map': 'ingolstadt-01@2027.01' })` → `unknown_map` on path `world.map`; nothing staged |
| Console loads a chosen seed and world in one click | **Pass.** World = test, table = lanes, random seed, *Load map now*: the sim reloaded into `test:lanes` on seed `2ffe77e8`, `health()` running, badge `live feed ✓`, running-world line updated |
| Console recovers a sim stuck on "Critical Error" | **Pass.** See J.3 |

### J.3 Verification in the browser

| Check | Result |
| --- | --- |
| Stage-time refusals | `world.map` unknown → `unknown_map`; `world.kind: 'highway'` → `kind_unavailable`; `scene.seed: 'a b'` → `bad_value` "a seed must not contain spaces"; `pending()` stays empty after each |
| `position()` over an autopilot drive on `test:basic` to node 175 (4,842 frames) | Against an independent projection onto the node polyline: max \|Δs\| 0.0051 node, max \|Δlateral\| 0.019 m. `ns` matches the polyline's right normal (min dot 0.9991). `node` = `live().vehicleIndex` in 4,839 frames (±1 at node boundaries in 3). `onRunout` false before node 162 and true after. Mean lateral −1.42 m (left-hand traffic). 0 off-road frames, 0 NaN |
| `worldRouteEnd` | Fired once: `{ world: 'test:basic', node: 162, routeEndNode: 162 }` |
| `worldReady` | Logged by the console for `test:basic` and for rural |
| Real "Critical Error" | Reproduced by making the world's grid and scene loaders throw, then changing the topography live. `health()` went from `running` to `error` (title "Critical Error", the engine's message); the console logged `simError` and showed `sim error: use Recover`. *Load map now* (test:lanes, random seed) loaded a working sim from there |
| Blank-page failure | A bogus stored topography on the rural road throws at engine init (uncaught `TypeError`), with no error screen and no attach. The console showed `sim answers, engine not running`; *Recover* reloaded into rural, Hills, `normal`, a new seed, node 0, and loading completed |
| Panel | Injected into a `.settings-input-list`; highway, suburban, urban and map greyed out; test tables and custom spec listed; an invalid custom spec shows the `bad_table` message and disables **Load world**, a valid one enables it; a keydown in the spec field does not reach `document` |
| Rural unchanged | Seed `b4e6eba7`, no world: `content.map.check('synth-town-01', '2026.11')` → `map_pending` right after load, then `{ ok: true }` within 262 ms |
| Build and tests | `npm run build` (only `api.js` and `world.js` change; the main bundle is byte-identical); `test:world` 75 (13 new), `test:build` 6, `test:content` 35, all pass |

### J.4 Changes from the plan

1. **Highway is not loadable yet**, so the first acceptance criterion was checked with test worlds; `highway` answers `kind_unavailable` (as do `suburban` and `urban`).
2. **Two more keys**: `world.test` and `world.spec`, so the API reaches every world the facade can load. `world.kind` also takes `test`.
3. **`worldEdge` is not emitted.** There are no edges until map worlds carry a road network (WP15); the same holds for `road.edge` / `name` / `junction` / `lat` / `lon` and `position().edge` / `lat` / `lon`.
4. **`toLocal` / `toWgs84` answer `no_geo`.** No world has a geographic reference yet; map worlds bring one.
5. **`scene.startNode` is not clamped to the route.** Every route ends in an endless run-out, so every node exists; the start node is kept per world.
6. **The panel adds a world section; it does not replace the engine's scene menu.** Seed and road complexity stay where they are. Taking them over can come with the WP16 picker.
7. **Added:** `config.clear()`, `world.check()`, `health()` and `simError`, query-parameter dropping on apply (`droppedQuery`), and `WorldRoads` `steerError`. The console needed the health check: after a Critical Error the API keeps answering and the last telemetry stays in place, so the console showed `live feed ✓` on a dead sim.

### J.5 Not verified

- Screenshots of the panel in the game sidebar and of the console; both were checked through the DOM.
- The `postMessage` and WebSocket transports with `world.*` and the world events; only the in-page facade and the console's `BroadcastChannel` were used.
- `worldError` in the browser: the steer and rejected forms are covered by unit tests only.
- `position()` on multi-lane roads and tight turns: only `test:basic` was driven.
- A `?world=` refused at load, shown in the panel's note.

### J.6 Pre-existing findings (not WP7)

1. **A bogus stored topography breaks the rural road** with an uncaught error at init and a blank page, not the error screen (J.3). A guided world is not affected (S4 replaces the terrain). `health().loadError` records it; the console's *Recover* fixes it.
2. **A weather index past the skin's list is stored and tolerated** (99 loaded without an error).

### J.7 Harness notes

- To reproduce "Critical Error": replace `PromptDriveBridge.handles.world.{farGridLoader, nearGridLoader, postGridLoader, sceneLoader}` with functions that throw, then `handles.sceneConfig.set('topography', …)`; the error screen appears within a few seconds.
- Restore `localStorage` from a non-engine page on the same origin (e.g. `/README.md`) after closing the engine tab: the engine writes saved progress when its page unloads.
- The Browser `navigate` tool sometimes fails with a "denied or failed" error page; retrying works.

## Appendix K — WP8 results

Done on 2026-12-03, same harness as Appendix E (seed `3b2f86cd`). Worlds used: `test:deco` and a custom urban world, `test:seg:30x0,2x1.5,400x0;deco:500xurban` (urban from node 0, an 80° turn in 2 nodes at nodes 30-31).

### K.1 What changed

- **Kits** (`packages/world-plan/src/kits.js`, bundled into `world.js`): `KIT_KERB` (12 cm high, 15 cm wide, 10 cm footing); the kit table (`street.urban` 2.2 m sidewalk, `street.suburban` 1 m verge + 1.6 m sidewalk, `industrial` 2 m sidewalk, `motorway` without a kerb until WP10); `kitForProfile` (one frozen kit per decoration profile, compared with `===`); `kitApron` (pavement + 0.6 m: urban 2.95 m, suburban 3.35 m, industrial 2.75 m); the cross-section faces (kerb face, kerb top, pavement, an outer skirt 0.3 m into the ground); and `buildKerbArrays(frames, opts)`: positions, normals, colours and indices for both sides, caps where a run starts or ends, and `strips` (where each face strip lies in the arrays).
- **Resolver** (`scenery/three.js`): Mesh, Group, BufferGeometry, BufferAttribute and MeshLambertMaterial by name, then by letter, then from live scene objects, each accepted only by behaviour. Live: all five by letter (`B`, `r`, `g`, `f`, `D`).
- **Environment** (`scenery/env.js`): `state().env` reports the scene's fog (kind, near, far, colour) and lights. The binding itself is three.js's own: one shared `MeshLambertMaterial` with vertex colours under the engine's ambient, hemisphere, sun and two headlight spots, with the scene fog.
- **Streaming** (`scenery/Scenery.js`): a chunk is 8 nodes and one mesh, kept from 10 nodes behind the car to 36 ahead (at most 7 chunks). A pass every 0.1 s builds at most 2 chunks, nearest first. A chunk is built only once all its nodes are discretised (`ps` / `ns` exist), rebuilt when a node's width or kit changes, kept as built once the car is past it (the engine unlinks the road behind the car), and disposed when it leaves the range or the road regenerates. Frames come from each node's live `ps` / `ns`, with the half-width interpolated along the node chord as the engine's projection does; neighbouring chunks share their boundary sample. The first chunk starts at the road head (the spawn node) and is capped there.
- **Facade** (`WorldRoads.js`): the layer exists only in a guided world whose decoration table has a kerbed zone. `WorldRoads.scenery` = `state()`, `enabled(on?)`, `testBox(opts)`, `clearTestBox()` (API.md, *Kerbs and sidewalks*). `_engineAttach` now also receives `THREE` and `world`; `_engineUpdate` streams; `_engineReset` disposes everything.
- **Apron** (seam S5, `scripts/build-main.js`): `WR_stamp` stores `node.wrApron` (`WorldRoads._apron(k)`, at most 20 m). A new patch after the engine's `i.w += Ut + i.ga;` in the terrain projection adds `WR_apron(i)`, interpolated between the node and the next, when the world has a decoration table. On the rural road `WR_decoC()` is false and nothing changes.
- **Tests:** `packages/world-plan/test/kits.test.js` (6) and `test/world/scenery.test.js` (12) cover kit mapping, the cross-section, a straight road (kerb at |d| = w), an 80° turn in 2 nodes (no fold, the outer edge advances), identical chunk joins, kit-change runs, streaming range and order, width-change rebuilds, the discretisation gate, the road unlinked behind the car, the partial head chunk, five regenerations, the test box, enable / disable, the resolver by name, letter and scene, and a safe failure when classes are missing.

### K.2 Acceptance

| Criterion | Result |
| --- | --- |
| Test box lit at midday, near-black at night | **Pass.** 2 m box 30 m ahead, camera-facing face, luma: midday 66, morning 50, dusk 90, night 17 (headlights off) |
| Headlight cone within 80 m | **Pass.** Night, headlights on: 255 at 30 m, 170 at 60 m, 17 at 120 m (beyond the spots' 80 m) |
| Fogs out | **Pass.** Fog weather (linear 0-462 m, colour (240, 255, 255)): 65 at 30 m, 85 at 100 m, 133 at 200 m, 205 at 330 m |
| Continuous kerb 300 m ahead, no gap over 2 cm in bends | **Pass, with one note.** Chunk seams 0 cm (40-48 joins per check); no node of a kerbed zone within 36 nodes lacks a chunk. Kerb face against the engine's own projection (`ii`): 0 cm on straights, and 0 cm over 1,558 samples on the live road ahead after the bend. At the inner apex of an 80° turn in 2 nodes, 3 of 439 samples exceed 2 cm (3.46 cm at `test:deco` node 240, 2.70 cm at node 31 of the custom world). Against the sampled road polyline the face is within 0.42 cm everywhere: the excess is `ii` measuring the apex against an extended neighbouring sub-segment (K.5) |
| No grass through pavement | **Pass.** Rendered ground (near-cell heights) under the pavement on both sides: at most 0.5 cm above the road and 11.5-12.8 cm below the sidewalk top (8,100 and 6,480 samples). No grass instances in urban or suburban zones; the first trees stand 54 m (suburban) and 127 m (urban) from the road |
| +≤ 8 draw calls | **Pass.** 76 per frame with the layer off, 82 with it on (6 chunks): +6 |
| Five regenerations return geometry to baseline | **Pass for the scenery.** Its GPU buffers stay at 24 (6 meshes × 4) after each of five live topography changes; `resets` 1 → 5, `disposed` 6 → 48. The engine's own buffer count grows on every regeneration, on the rural road too (K.5) |

### K.3 Verification in the browser

| Check | Result |
| --- | --- |
| Resolver | All five classes by letter; `state().three` reports `letter` for each |
| Drive through the bend (custom world, autopilot to node 33.5) | 7 chunks built, 0 rebuilt, 0 disposed, at most 7 meshes, 0 off-road frames; seams 0 cm over 48 joins; no missing node |
| Kerb at spawn | Starts at the car. Before the head chunk was built from the road head, the kerb started 30 m ahead |
| Ground | K.2. Without the apron the analytic `lerpHeight` came within 2 cm of the pavement top on this gentle terrain (raw terrain up to 0.3 m above the road); with it, 12.8 cm below at worst |
| Screenshots | Kerb and sidewalk on both sides, along the straight and through the bend |
| Rural unchanged | Seed `b4e6eba7`, `normal`, no world: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }` after one `map_pending` retry. The console's 404 for `GET /null` also appears on the rural road with the layer inactive: pre-existing |
| Build and tests | `npm run build` changes `world.js` and the main bundle (the apron patch); `test:world` 93 (18 new), `test:build` 6, `test:content` 35, all pass |

### K.4 Changes from the plan

1. **Kits live in `packages/world-plan/src/kits.js`**, not `src/world/scenery/kits.js`: the mesh builder is pure, so Node tests check it against the recurrence, and later tools can share it.
2. **No `geom.js`, `rng.js`, `build-ground.js`, `env.groundY` or road-material clone yet.** Kerbs follow the live road samples, so they need no ground replica, and nothing random is placed. These come with the first layer that needs them (buildings, junction patches).
3. **A chunk is one mesh, not a Group.** The root is a single Group (`world-scenery`) in the world container.
4. **The kerb has no collision.** The car can drive over it; the physics knows only the engine road. Follow-up: a kerb strike or a lateral limit.
5. **`arterial.urban` and parking lanes** wait for map worlds; `motorway` has no kerb, and its guardrails come with WP10. *Done in WP10 (M.1).*
6. **The apron covers the pavement plus 0.6 m**, not a building setback; buildings (WP16, WP18, WP19) widen it per kit.
7. **Range:** 36 nodes ahead (at least 360 m) instead of `[i−16, i+32]`, to meet the 300 m kerb criterion; 2 chunks per pass at about 1 ms each.

### K.5 Not verified, known limits

- **`ii`'s apex artefact:** at an 80° turn in 2 nodes the engine's projection reports up to 3.5 cm between the kerb face and the road edge at 3 samples, while the face is within 0.42 cm of the sampled road. It is the engine's measure, not a visible gap; not changed.
- **Engine buffers grow on each live regeneration:** 383 → 601 → 739 → 873 → 1,007 → 1,141 in the custom world, and 425 → 762 → 991 → 1,249 on the rural road with no world. Upstream, not the scenery.
- Industrial and motorway zones were not driven (no test table has them); unit tests cover the industrial kit.
- Kerbs along a lane table wider than the stock road: covered by the width-change unit test only.
- Build time per chunk was not profiled frame by frame; streaming showed no hitches in the pumped harness.

### K.6 Harness notes

- The renderer is not reachable from the bridge handles. Draw calls and live buffers were counted by wrapping the `WebGLRenderingContext` / `WebGL2RenderingContext` prototype methods before the engine created its context; pixels were read with `gl.readPixels` right after the frame was drawn, at the projected box centre.
- The engine's ticker runs on real time, so streaming in the pumped harness needs real-time waits; keep each `javascript_tool` call under about 40 s.
- Checking kerbs behind the car with `ii` is meaningless: the engine has unlinked those nodes, and `ii` clamps to the head.

## Appendix L — WP9 results

Done on 2026-12-03, same harness as Appendix E. Seeds: `3b2f86cd` (the stored seed), `b4e6eba7` (the content-map seed) and `x` / `prompt drive` in Node.

### L.1 What changed

- **Seeded numbers** (`synth/rng.js`, bundled): `createSynthRng(seed, stream)` hashes `seed + NUL + stream` with cyrb128 and draws with sfc32 after 12 warm-up draws. Integer arithmetic only, so every engine gives the same sequence; each generator uses its own stream (`highway/layout/v1`).
- **Curvature profile** (`synth/profile.js`, bundled): features `{ len, k0, k1, kind }` with curvature linear along each feature, grown on demand from a `next(state)` source and found by cursor or binary search. `thetaAt(s)` is the exact heading offset, `k0·u + (k1 − k0)·u² / 2L` within a feature, so lookups in any order agree.
- **Highway rules** (`synth/highway.js`, bundled): straight 500-3,000 m, then a curve: transition, arc, transition. The arc radius is 600-2,000 m, the turn 12-45°, and each transition is R/8 rounded to 10 m (80-250 m). The curve turns back toward the drift direction with probability ½ + ½·|offset|/60°. When it turns away, the turn is cut to the room left inside ±60°; below 12° of room it turns back. Four draws per curve, in a fixed order. Cross-section until WP10: 2+2 lanes of 3.5 m at 36.1 m/s (130 km/h), `motorway` decoration; `HIGHWAY_VERSION` 1.
- **Steer corridor** (`corridor/steer.js`, bundled): the steer of node k is `round(Θ(10(k+1)) / RL · 1e4) − round(Θ(10k) / RL · 1e4)`, in units of 1e-4. Two consecutive targets set it, so the engine's heading stays within half a quantum (2.3e-5 rad) of the profile at every node, however far along. Steers sit in `Int16Array` chunks of 1,024 nodes, 16 kept (LRU), a pure function of the node index; |steer| is clamped at 1.5, and clamps are counted.
- **Node-only tools:** `corridor/poses.js` (chunked replay of node poses with the engine's recurrence), `corridor/proximity.js` (`checkSelfProximity`, a spatial hash with cell D) and `synth/build.js` (`createSynthCorridor(kind, seed)`).
- **Registry** (`src/world/registry.js`): `highway` is available as a synthetic kind. It takes no test, segments, lanes, deco or pose (`bad_config`); id and spec are `highway`, the progress suffix is `_world-highway`, terrain is `gentle`, and its lanes and decoration come from the kind. `list()` marks it `synthetic`.
- **Facade** (`src/world/WorldRoads.js`): a synthetic world builds its corridor from the seed the engine reads (`localStorage.seed`, overridden by a raw `?seed=`, as the engine reads them; `'highway'` if neither is set). It is rebuilt when the engine names another seed in `_engineBegin`. New `synth()`: `{ kind, version, seed, seedSource, features, laidOutMetres, corridor, rules }`. `active().nodes` and `live().routeEndNode` are `null` (no table, no end).
- **Seam** (`scripts/build-main.js`): `WR_begin(e)` after `this.rand = new window.alea(e);` in the midline's `reset(e, t)` calls `WorldRoads._engineBegin({ seed: e })` on every load and regeneration, before the first steer. On the rural road `WR_on()` is false and nothing else runs.
- **API, console, panel:** `world.info().synth`. In `api-test.html`, the highway option is enabled and staged as `world.kind`. The panel note says the highway is laid out from the seed and shows `laid out from seed …` while it runs.
- **Tests:** `packages/world-plan/test/synth.test.js` (11) and `test/world/synthetic.test.js` (8). `facade.test.js` and `api.test.js` now use suburban as the unavailable kind.

### L.2 Acceptance

| Criterion | Result |
| --- | --- |
| 100k nodes satisfy the self-proximity rule | **Pass.** Three seeds, 100,000 nodes each, both rules: no pair of nodes closer than 70 m outside the same-pass window (`checked` 0, `nearest` none). Heading offsets peak at 59.46° / 59.79° / 59.67°. The road ends 887 / 889 / 875 km from its start after 1,000 km. Mechanism: within ±60° of the drift direction, two nodes s metres apart along the road are at least s/2 apart in the plane, so the highway cannot come back. The checker itself catches the WP0 loop (crossing 6.6 m apart, 65 nodes later) and the hairpin (legs 36 m apart) |
| Chunks are deterministic | **Pass.** Golden SHA-256 of chunks 0-3 for `3b2f86cd`: `454332c5…87803cdf`. A fresh corridor asked for chunks 59 → 0 backwards, a corridor that keeps one chunk (recomputing every time), and 2,000 random node lookups all match the sequential chunks. Pose chunks match in any order and agree with a full replay at chunk edges |
| Highway rules hold | **Pass** over 100k nodes × 3 seeds: every straight 500-3,000 m, radius 600-2,000 m, turn 12-45°, transitions R/8 in 80-250 m. The first 50 steers are 0 (the first non-zero steer is number 57-194). Max |steer| 0.0359 (R 600 m), max change between nodes 46 quanta (0.0046), 0 clamps. Generation takes 29-57 ms per 100k nodes |
| Heading follows the profile | **Pass.** Every node within 2.3e-5 rad of Θ, at node 100,000 as at node 1 |

### L.3 Verification in the browser

| Check | Result |
| --- | --- |
| `?world=highway`, seed `3b2f86cd` | Loading complete in 3.45 s (pumped harness). `synth().seedSource` is `engine`: the seam handed over the seed. Nodes 5-2,005 equal an offline replay of the steers exactly (0 m, 0 rad, 0 steer mismatches) |
| Live = package | Checksums of the live steers equal `createSynthCorridor('highway', seed)` in Node: 239710680 (nodes 5-2,005), 789493091 (0-2,001, after `apply`) |
| Lanes, limit | Every live node 4 lanes, `w` 7, `vmax` 36.1; telemetry `road.maxspeedKmh` 130, `lane` 2+2 |
| Autopilot drive, nodes 0-330 | 0 off-road, 0 wrong-way, 0 NaN frames. Through the first curve (right, R 1,862 m, nodes 195-313) the car held −1.739 to −1.750 m from the midline: its lane centre, within 1.2 cm. It cruised at 24.7 m/s (89 km/h), the autopilot's own speed, below the 130 km/h limit (L.5) |
| Live seed change | The scene menu stored seed `b4e6eba7` but its live regeneration stopped on an upstream error (L.5, fixed in L.7). A live topography change, which regenerates, then ran the seam under the new seed: `synth().seed` `b4e6eba7`, `seedSource` `engine`, nodes 5-2,005 exact against the replay, checksum 617559463 = Node. After the fix, the menu itself switched the highway live (L.7) |
| `config.set({ 'world.kind': 'highway' })` + `apply()` | Staged, reloaded into the highway at node 0; `world.position()` with `routeEndNode: null`. `{ 'world.kind': 'highway', 'world.test': 'basic' }` → `bad_config`; `config.set({ lanes })` with the highway staged → `world_controlled` |
| Saved progress | The drive wrote `3b2f86cd_Hills_normal_world-highway_node`, never the rural key |
| Panel | Highway listed and selectable; the note shows when it is picked |
| Rural unchanged | Seed `b4e6eba7`, `normal`, no world: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }`. `synth()` is `null` |
| Build and tests | `npm run build` changes `world.js`, `api.js` and the main bundle (the `WR_begin` patch); `test:world` 112, `test:build` 6, `test:content` 35, all pass |

### L.4 Changes from the plan

1. **No reference polyline, no fillet-and-march for the highway.** Its curvature (at most 1/600 m⁻¹) is far below what the steer recurrence can follow, so the profile is quantised straight to steers. The heading error is bounded at half a quantum for ever, with no drift. The fillet-and-march corridor builder for OSM routes and tight synthetic kinds stays with WP13.
2. **Clothoid transitions and a turn range** (12-45°) were added to §4.10's rules. Without transitions, the steer would jump from 0 to 0.036 at an arc entry. With them, the steer changes by at most 0.0046 per node.
3. **The engine's seed is handed over by a new seam** (`WR_begin`, part of S7). The seed lives in a module variable (`Ze`) that `WorldRoads` cannot read, and a live seed change regenerates without reloading the page.
4. **The self-proximity rule needs a same-pass window.** Neighbouring nodes are always close, so pairs fewer than `ceil(D / STEP)` nodes apart do not count as a return. That is exact for gentle roads; corner-heavy kinds (WP13, WP18) need a turn-aware window.
5. **Interim cross-section.** The single engine carriageway carries 2+2 lanes at 130 km/h with a `motorway` roadside. WP10 makes it one-way with a mirrored carriageway as scenery, and adds guardrails, median, overpasses and gantries. No guardrails yet: the `motorway` kit has no kerb. *Done in WP10: 3+0 lanes and the highway kit (M.1).*
6. **The highway starts at the engine's origin** (no `pose0`), straight for at least 500 m.

### L.5 Not verified, known limits

- **The autopilot cruises at 89 km/h** on a 130 km/h road. It holds its lane there, but WP10's "holds its lane at top speed" needs the autopilot to reach the limit. *Fixed in WP10: 128 km/h (M.1, M.3).*
- **The live drive covered 3.3 km and one curve.** The 100k-node claims are offline. The live checks covered chunks 0-1 only; Node tests cover random access to chunk 59.
- **Upstream: the scene menu's seed change never regenerated live**, on any road. Its `jh` "seed" listener calls `el.recordSeed`, which reads `playerProfile.seeds`. `playerProfile` stays `{}` because `loadPlayerProfile()` is never called (the analytics socket is absent), so the call threw before `regenerateAll()`. `Ve` had already stored the seed, so only the next load, or another regeneration, used it. *Fixed after WP9 (L.7).*
- Traffic on the highway was not driven; WP5 covers per-node `vmax` for traffic.
- The console's 404 for `GET /null` also appears here; it is pre-existing (K.3).

### L.6 Harness notes

- `__t.compare(pose)` takes node 0's pose, not the head's: after a load the head may be node 5. On the highway, node 0 is the engine origin, `(0, 0)` heading π/2.
- `content.map.check` returns `{ ok: false, code: 'map_pending' }` while the road is being generated; retry on `code`, not on `error`.
- The scene menu's seed field and **apply changes** work with real clicks (`computer`): the globe icon at the bottom left opens the menu. A topography change through `handles.sceneConfig.set('topography', …)` also regenerates live.

### L.7 Follow-up: live seed change from the scene menu

- **Fix** (`scripts/build-main.js`, patch `recordSeed without an analytics profile`): `recordSeed` records the seed only when the analytics profile has a seed list, so the scene menu's seed listener reaches `regenerateAll()`. The profile is otherwise untouched, so no `analytics_seeds` key appears in storage.
- **Rural, `3b2f86cd` → `b4e6eba7` from the menu:** the road regenerated with no error, starting at node 0 (no saved progress for the new seed). Nodes 5-1,900 (positions, heights, headings) hash to `463bd6760809f114`, identical to a fresh load of `b4e6eba7`. On that fresh load, `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }`.
- **Highway, `b4e6eba7` → `3b2f86cd` from the menu:** regenerated live with `synth().seed` `3b2f86cd`, `seedSource` `engine`. Nodes 5-2,005 are exact against the replay, and their checksum, 239710680, equals Node's.
- **Known limit (content layer, pre-existing):** `RoadGraph` records the road once per page load and never resets, so after a live regeneration `content.map.check` still compares the old road. Right after the rural switch above it answered `map_mismatch` at node 50, reporting the previous seed's position, although the live node 50 matched the pin. Live topography changes did the same before this fix. Reload before checking a map again (API.md, *Content layer*). Teaching `RoadGraph` to reset on regeneration is a separate change.
- `npm run build` changes only the main bundle; `test:build` 6, `test:world` 112, `test:content` 35 pass.

## Appendix M — WP10 results (Milestone A)

Done on 2026-12-04, same harness as Appendix E. Seeds: `3b2f86cd` (the stored seed, browser) and `b4e6eba7` (the content-map seed, Node and the rural gate).

### M.1 What changed

- **Lanes** (`synth/highway.js`): the engine carriageway is one-way, 3+0 lanes of 3.5 m at 36.1 m/s (130 km/h), so `w` is 5.25. With no oncoming lanes the autopilot drives the lane next to the +n edge (the driver's right), 3.5 m from the midline, so the median and the mirrored carriageway go on that side. Lanes are not steers: `HIGHWAY_VERSION` stays 1 and the steer golden hash is unchanged.
- **Kit table and geometry** (`packages/world-plan/src/hwkit.js`, new, bundled, names `HK_` / `hk`). Offsets are measured from the carriageway edge `w`; from the mirrored carriageway outward, add its width `2w`:

  | Side | Cross-section |
  | --- | --- |
  | Driver's left (−n) | hard shoulder to 2.5 m; W-beam guardrail (0.45-0.76 m, posts every 4 m), face at 3 m; noise wall face at 4.5 m where placed |
  | Driver's right (+n) | inner shoulder to 0.75 m; concrete step barrier 0.85 m high, centred at 2 m; paving to 4 m; the mirrored carriageway, `2w` wide with the same lane count; hard shoulder to 6.5 m + `2w`; guardrail face at 7 m + `2w`; noise wall face at 8.5 m + `2w` |

  - Noise walls are 5 m panels (1 m buried) between posts every 4 m.
  - An overpass is a single-span deck, 1.3 m deep and 12 m wide, with parapets. It clears the road by 5.3 m and rests on abutments 1 m behind the noise-wall line. 60 m earth ramps run down to the ground on both sides.
  - A gantry stands over one carriageway: a post behind the guardrail, a post in the median, a box beam at 6.7-7.5 m, and two blue signs of 4.6 × 2.6 m facing the traffic.
  - `buildHighwayArrays(frames, opts)` sweeps the pieces along the live road samples (`node.ps` / `ns`), like the street kit, in two sets of arrays. The *kit* arrays (one Lambert material with vertex colours) hold rails, posts, barrier, walls, overpasses and gantries. The *road* arrays hold the shoulders, the median and the mirrored carriageway.
  - The road arrays carry the engine's `laneParam` attribute. The mirrored carriageway gets `[w, lanes, −1]` and real `uv`s, so it shows the engine's own markings, dashes in phase across chunks. Unmarked paving gets a one-lane parameter with `uv.x` kept inside the lane.
  - Runs end in caps only where the kit starts or stops.
- **Features** (`createHighwayFeatures(rng)` on stream `highway/kit/v1` of the scene seed):
  - Layout: the first overpass comes at node 60-110, then one every 120-250 nodes (1.2-2.5 km).
  - Each block between two overpasses draws eleven numbers in a fixed order. They place at most one gantry per carriageway (chance 0.7 near, 0.5 far, at least 15 nodes from either overpass) and at most one noise wall per side (chance 0.35, 30-110 nodes long).
  - Blocks are laid out lazily, so the layout is a pure function of the seed whatever order it is asked in.
  - Constants: `HIGHWAY_KIT_VERSION` 1, `HIGHWAY_FEATURE_RULES`.
- **Scenery** (`src/world/scenery/`):
  - `build-highway.js` (new) holds the engine glue:
    - `scRoadMaterialOf(world)`, the road material of a live `roadController` segment with `laneParam`;
    - `scGroundSampler(world)`, the near-grid height, else the heightmap, for the ramps;
    - `scHighwayPieces`;
    - `SC_HIGHWAY_LAYOUT`: 20-node chunks from 12 nodes behind to 88 ahead (120 m behind, 880 m ahead), one build per pass.
  - `Scenery.js` is generalised. It takes a kit lookup, a layout and a feature source, merges the kerb and highway-kit arrays into one Lambert mesh per chunk, and adds a second mesh, `world-scenery-paving-<c>`, in the engine's road material (fallback: plain grey `0x3a3a3a`). It reports `layout`, `objects` and `paving` in `state()`.
  - At most 6 chunks × 2 meshes = 12 draw calls.
- **Facade** (`src/world/WorldRoads.js`):
  - The scenery layer is built when a zone has a kerbed *or* a highway kit; the inactive reason is now `no_kit` (was `no_kerbed_zone`).
  - The feature layout follows the seed the engine names (`_engineBegin`, now in every guided world) and rebuilds when it changes.
  - New `scenery.features(from, to)` (codes `no_highway`, `bad_range`), and `state().highway` `{ version, seed, seedSource, layout }`.
  - Engine contract: `_apron(k, w)` now gets the node width, and the new `_walls(k, w)` returns `{ left, right }` for motorway nodes. Left is the guardrail face, `w` + 3 (8.25 m). Right is the foot of the median barrier, `w` + 1.68 (6.93 m). The apron is `2w` + 9.35 (19.85 m, under the stamp's 20 m cap).
- **Decoration** (`deco.js`, `kits.js`): the `motorway` profile clears grass to 20.5 m and trees to 27 m (was 1.5 / 10), so nothing grows through the median, the far carriageway or the walls. The `motorway` kit gains `highway: true`, and `kitForProfile` reports it.
- **Engine** (`scripts/build-main.js`). The rural road is unaffected: every change below is gated on an active guided world.
  - **Walls.** `WR_stamp` writes `_walls` into `node.lWallDist` / `rWallDist` (only finite values wider than `w`) before the engine's wall generators run. The terrain's ground test, the autopilot's steer damping and traffic then treat the guardrail and the median barrier as the road's walls.
  - **Cruise target.** `WR_cruiseTop(native, node, topSpeed)` raises the autopilot's straight-road target (in the two bend-lookahead patches) to `min(1.1·vmax, 0.95·topSpeed)` where the car's node has a limit above the native target. The native target is `topSpeed · 0.6`, 97 km/h for the Roadster. The limit then binds through `WR_vmaxAhead`.
  - **Limit hold.** New patch *WorldRoads autopilot limit hold*: while a limit binds, the throttle fades over the last `WR_VMAX_HOLD` = 2 % below it instead of the native 20 %. The car cruises just under the limit instead of 11 % below it. This also tightens the cruise of test worlds whose limit is below the native target, such as `test:lanes` at 90 km/h.
- **Docs and UI:** registry label (3 lanes each way, median, guardrails, overpasses, gantries), API.md, README, AGENTS.md (bundle list, `HK_` prefix, `_walls`).
- **Tests:**
  - `packages/world-plan/test/hwkit.test.js` (8, new): the cross-section, feature spacing and determinism, finite and correctly wound geometry, seamless chunk joins with dashes in phase, overpass clearance and ramps, which way gantries and walls face, and kit runs with caps.
  - `test/world/scenery.test.js` (+3): the 12-draw-call layout with the road material, features by seed with walls and apron, and the fallback paving.
  - Updated for 3+0 lanes and the new motorway bands: `synthetic.test.js`, `synth.test.js`, `facade.test.js`, `kits.test.js`.

### M.2 Acceptance

| Criterion | Result |
| --- | --- |
| Endless highway drive | **Pass.** One autopilot drive over nodes 1,019-1,927 (9.1 km), with no console error and `scenery.state().failed` null at every sample from 1,019 to 1,686; the drive went on to 1,927 without trouble. Scenery stayed in range: 6 chunks, 12 meshes, about 52k triangles. The kit layout is drawn lazily to any node (Node: 100k nodes) |
| Guardrails continuous | **Pass.** At 203 samples (nodes 1,019-1,686, one a second), every chunk in range was one unbroken motorway run over all its nodes. In Node, two chunks meet with the same triangles as one chunk and no caps, and caps appear only where the kit starts or stops. Every live node carries the wall distances (8.25 / 6.93 m over 300 nodes ahead) |
| Overpass every 1.2-2.5 km | **Pass.** Seed `3b2f86cd`, nodes 0-5,000: 29 overpasses, the first at node 73, then gaps of 127-246 nodes (mean 1.74 km). The drive passed overpasses at 1,048, 1,208, 1,386, 1,632 and 1,787 |
| Autopilot holds its lane at top speed | **Pass**, taking "top speed" as the road's limit (130 km/h; the Roadster could do 162 km/h). Nodes 1,019-1,686: speed 127.9-128.4 km/h, lateral offset 3.46-3.54 m against a lane centre of 3.5 m. Through a curve of about R 1,000 m (heading change 0.01 rad per node) it held 128 km/h at 3.46-3.48 m |
| +≤ 12 draw calls | **Pass.** +10 to +12 per frame with the layer shown against hidden (draw calls counted between default-framebuffer clears; baseline 82-92). The layout caps it at 12 (6 chunks × 2 meshes; Node test) |

### M.3 Verification in the browser

| Check | Result |
| --- | --- |
| Load `?world=highway`, seed `3b2f86cd` | Every live node is 3+0 at `w` 5.25 with `vmax` 36.1. `lWallDist` 8.25, `rWallDist` 6.93 and `wrApron` 19.85 on all 300 nodes ahead of the car. `state().paving` is `roadController`: the paving uses the engine's road material |
| Look | Shoulders, median and mirrored carriageway match the road's asphalt and markings. Guardrails both sides, the median barrier, and noise walls on both sides at 1,433-1,505. An overpass from 60 m (abutments beyond both guardrails, deck over both carriageways) and a two-sign gantry over the ego carriageway at 1,933 |
| Streaming | `builds` 60 and `disposed` 54 at node 1,391: chunks are built ahead and dropped behind. `rebuilds` 0, `resets` 0 |
| Features API | `scenery.features(0, 5000)` lists the overpasses, gantries (`far` for the mirrored carriageway) and walls (`left` / `right`) of the seed. `state().highway` is `{ version: 1, seed: '3b2f86cd', seedSource: 'engine', layout: { laidOut, overpasses, gantries, walls } }` |
| Rural unchanged | Seed `b4e6eba7`, `normal`, no world: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }`. `scenery.state()` is `{ active: false, reason: 'rural' }` |
| Build and tests | WP10 changes `world.js` and the main bundle (`_walls`, the cruise and limit-hold patches); a final full `npm run build` reproduces every bundle byte for byte. `test:world` 123, `test:build` 6, `test:content` 35, all pass |

### M.4 Changes from the plan

1. **The kit is mostly a package.** Geometry and feature layout are pure (`hwkit.js`) and tested in Node. `build-highway.js` holds only what needs the live engine.
2. **3+0 lanes on the engine road.** The plan's "one-way engine carriageway" is three lanes. The ego drives the lane next to the median: the engine's one-way lane rule puts it there, and handedness is WP11's.
3. **Collision through node wall distances**, not engine guardrail objects. The engine's own walls stay off (`motorway` decoration), and its ground test, autopilot and traffic read the kit's distances.
4. **The autopilot had to change.** Reaching the limit needed a higher straight-road target and a tighter throttle fade (`WR_cruiseTop`, `WR_VMAX_HOLD`). Both are inert on the rural road.
5. **Highway chunks are 20 nodes** with two meshes each, so a draw-call budget of 12 covers 880 m ahead. Street kits keep 8-node chunks.
6. **The motorway vegetation bands moved** from 1.5 / 10 m to 20.5 / 27 m, to clear the mirrored carriageway.
7. **No junctions or ramps; overpasses carry no road traffic; signs carry no text.** The mirrored carriageway has no traffic (ghost traffic stays under *Later*).

### M.5 Not verified, known limits

- **The guardrail collision was not driven into.** The node values and the engine paths that read them are verified; a deliberate crash was not.
- **The hard shoulders and the median are scenery.** The engine treats them as off the road (`onRoad` false, verge grip), as it does any verge.
- **The ego cruises in the lane next to the median**, the overtaking lane of a left-hand motorway (WP11).
- **The kit ends about 880 m ahead.** Fog is linear from 700 to 1,400 m, so on a long straight the far end of the kit appears about a quarter fogged.
- **The cross-section fits the apron cap for `w` ≤ 5.325 m**, and the far wall stays inside the grass band for `w` ≤ 5.875 m. The highway's `w` is fixed at 5.25.
- **The vegetation band is symmetric.** Beyond the left noise wall about 15 m of ground has no grass blades. The ground colour is green, so it reads as mown verge.
- **Kit meshes cast no shadows**; the paving receives them.
- **A `motorway` zone in a custom spec gets the whole kit**, mirrored carriageway included, even if its engine carriageway is two-way.
- **Traffic on the highway was not driven** (as L.5). The console's 404 for `GET /null` is pre-existing (K.3).

## Appendix N — WP11 results (right-hand traffic)

Done on 2026-12-04, same harness as Appendix E. Seeds: `3b2f86cd` (browser) and `b4e6eba7` (the content-map seed, rural gate).

### N.1 What changed

- **One frame, one sign.** The node normal `n` is the driver's right. Lane stamps (`laneDivRatio`, `laneEgoRatio`) and traffic `lat` measure + toward the ego's side: −n in left-hand traffic, +n in right-hand traffic. Stamps, `stamps.js`, `LaneRoads` intent and steer tables stay in that frame and do not change with the hand. A hand sign H (+1 left-hand, −1 right-hand) multiplies a frame value only where it becomes a physical position. H is constant for a page.
- **World config** (`src/world/registry.js`):
  - `hand: 'left' | 'right'` (`WORLD_HANDS`), stored only when right.
  - String form `;hand:<left|right>`, last and at most once, on any highway or test spec (`bad_spec` otherwise).
  - The rural road refuses `right` (`bad_config`), and a map world refuses any hand (`bad_config`, checked before the map lookup), since a map will bring its own.
  - A right-hand world's id gains `/rh` (`highway/rh`, `test:turns/rh`), its progress suffix `-rh`, and its label " (right-hand traffic)". Left-hand ids are unchanged, so existing progress keys are kept.
  - `list().hands`.
- **Facade** (`src/world/WorldRoads.js`):
  - `hand()` returns `'left'` or `'right'`; the engine contract gets `_hand()`, which returns 1 or −1.
  - `active()` and `check()` report `hand`.
  - `_walls` and the scenery take the hand, and `scenery.features()` names walls by the driver's side.
- **Engine** (`scripts/build-main.js`). `WR_hand()` reads `_hand()` once per page and caches it; with no guided world it is 1, so every product below is unchanged on the rural road.
  - Autopilot target offset `adSide` and the reset pose: `WR_hand() × (trafficLaneCentred() ? −1 : autodriveSide)`.
  - Traffic's ego target `_egoTarget` × H.
  - Metrics lane centre `_moff = d·s − H · laneEgoRatio · w`.
  - Marking shader: new uniform `uHand`, set from `WR_hand()` where the lane uniforms are bound. The lateral coordinate is `S = (0.5 − vUv.x) · 2 · hw · uHand` (N.2).
  - Turn and gradient warning signs (D:7584, D:7659):
    - the engine puts a sign on the near verge (−n), and on the far verge where the road at the sign already bends toward that side (`da < −0.1`);
    - in a right-hand world the test becomes `da · H < −0.1`, and `WR_mirrorSign` then reflects the placement through the node's midline point, so both cases land on the mirrored side;
    - the sign's rotation, face and pictogram are not touched.
  - `laneResolved.hand` (`LaneRoads.resolved().hand`).
- **Traffic** (`src/traffic/TrafficManager.js`):
  - `TrafficManager.readHand(handles)` reads the hand at attach: `laneGeometry().hand`, else `WorldRoads._hand()`.
  - `_roadPoint` places `lat × hand` along −n.
  - `ego.lat` is measured × hand.
  - The wall clamp bounds the ego side by `rWallDist` and the far side by `lWallDist` in a right-hand world.
- **Highway kit** (`packages/world-plan/src/hwkit.js`). `buildHighwayArrays(frames, { hand })` and `highwayKitWalls(w, hand)` reflect the left-hand kit about the midline:
  - every side sign × h, and `hkLocal` mirrors the local normal;
  - right-hand walls are `{ left: w + 1.68, right: w + 3 }`, i.e. 6.93 / 8.25 m;
  - gantry signs still face their own traffic;
  - `Scenery.js` passes `hand` through.
- **Nav app** (`src/console/apps/NavApp.js`): `navLatPoint` places lane points × H (`WorldRoads._hand()`, read once).
- **API:**
  - static field `world.hand` (enum `left`, `right`); given alone, it re-stages the staged or stored world with that hand;
  - `;hand:right` in `world.spec`;
  - `hand` in `world.check()`, `world.position()` and `telemetry.state().road`.
  - The test console (`api-test.html`) and the world panel (`WorldPanel.js`) get a **Traffic** choice for the highway and built-in tests.
- **Tests:**
  - `packages/world-plan/test/hwkit.test.js` (+2): the right-hand kit is the left-hand one reflected (positions to 1e-9, normals, colours, uvs, lane params, a bend), with swapped walls; gantry signs face their traffic.
  - `test/world/hand.test.js` (6, new): spec parsing and ids, refused hands, the right-hand highway facade (walls, mirrored features, suffix), rural and left-hand worlds at hand 1, traffic `readHand` and `_roadPoint`, and API staging and schema for `world.hand`.
  - `api.test.js`, `synthetic.test.js`, `facade.test.js`: expect the new `hand: 'left'` fields.
- **Bundles:** `api.js`, `console.js`, `lanes.js`, `traffic.js`, `world.js` and the main bundle are regenerated; `index.html` cache versions are bumped.

### N.2 The marking shader was mirrored for asymmetric layouts

The road ribbon has `uv.x` = 1 on its +n edge. The shader measured its lateral coordinate as `S = (vUv.x − 0.5) · 2 · hw`, + toward +n. The divider and lane lines, however, are laid out in the stamp frame, + toward −n in left-hand traffic. So any asymmetric two-way layout was painted mirrored. Symmetric (1+1, 2+2) and one-way layouts look the same either way, which is why this went unseen.

- **Before (HEAD bundles, rural, `LaneRoads` 2+1, traffic on):** the yellow divider ran left of the car, between its two forward lanes, while oncoming traffic drove at `lat` −3, on the physical right.
- **After:** the yellow line runs right of the car, the dashed line left of it, and an oncoming car passes right of the yellow line.

The fix changes only the paint, not the geometry, so the rural pin is unaffected (N.3).

### N.3 Acceptance

| Criterion | Result |
| --- | --- |
| Ego mirrors | **Pass.** `test:turns;hand:right` with `LaneRoads` 2+1: the stamps are those of the left-hand world (`div` −0.333, `ler` 0, 3 lanes, `w` 4.5). Autopilot over nodes 10-75 holds its lane (straight: mean 0.07 m, max 0.62 m from the lane centre; R 300 m bend: max 0.61 m; S-bend: max 0.46 m; the 2- and 3-node 90° turns: −0.71 to +0.82 m), with 0 off-road frames, 0 wrong-way and no NaN. The right-hand highway puts the ego at −3.50 m (left of the midline, next to the median, now on the left) at 128 km/h |
| Traffic mirrors | **Pass.** In the same drive, traffic's world positions measured along `n`: forward lane 1 at 0 m, lane 2 at +3 m (right), oncoming lane −1 at −3 m (left). Ten vehicles, no bad or fractional lanes. `RoadTraffic._manager.hand` −1 |
| Markings and signs mirror | **Pass.** Screenshot at the start of `test:turns;hand:right`: yellow divider left of the car, dashed line to its right, the first bend's warning sign on the right verge, facing the car |
| Metrics mirror | **Pass.** Right-hand highway, 2,025 samples with the ego at −3.5 m: `lateralOffset` within 0.00023 m of 0, lane half-widths 1.75 / 1.75 m |
| API semantics | **Pass** (Node and browser). `world.check`, `world.position`, `telemetry.state().road` and `LaneRoads.resolved()` carry `hand`. `world.hand` stages through `config.set`, alone or with `world.kind`. Ids `highway/rh` and `test:turns/rh` wrote progress keys `3b2f86cd_Hills_normal_world-highway-rh_node` and `…_world-test-turns-rh_node` |
| Left-hand worlds unchanged | **Pass** in Node: the 8 existing kit tests, `_walls` `{ left: 8.25, right: 6.93 }` and every left-hand id are unchanged, and every engine product is × 1 without a right-hand world. The left-hand highway was not re-driven in the browser |
| Pinned fingerprint unchanged | **Pass.** Seed `b4e6eba7`, `normal`, no world: `content.map.check('synth-town-01', '2026.11')` → `{ ok: true }`, with `hand` left on the facade, `LaneRoads.resolved()` and traffic |
| Build and tests | Full `npm run build` clean. `test:world` 131 (was 123), `test:build` 6, `test:content` 35, all pass |

### N.4 Changes from the plan

1. **Slot sides are not changed.** Content slots belong to maps pinned on the rural road, which stays left-hand. Map worlds bring their own slots and their own hand (WP17).
2. **The hand is a world setting, not a lanes setting.** `LaneRoads` intent (`forward`, `backward`) already counts the ego's direction, so it is the same in both hands. Only a guided world can be right-hand: the rural road refuses it, which keeps `synth-town-01` and every rural progress key untouched.
3. **One frame plus a sign**, instead of mirrored stamps. Stamps, the stamp test against the engine's `laneSync`, and the steer corridor are hand-free; the sign is applied at the few frame-to-world points listed in N.1.
4. **The shader fix (N.2) applies to every road**, including rural: asymmetric `LaneRoads` layouts were painted mirrored before WP11.
5. **The *Autodrive lane* setting is read relative to the hand.** Left is the ego's own lane, None the road centre, Right the oncoming lane, so in a right-hand world Left drives on the physical right.
6. **The driver's seat (`vehicle.side`) does not follow the hand.** The cabin stays as the user set it.

### N.5 Not verified, known limits

- **The left-hand highway was not re-driven in the browser** after WP11; its kit, walls and engine products are unchanged in Node (N.3).
- **The ego still drives the lane next to the median** in both hands: the engine's one-way lane rule puts it there (M.5). In either hand that is the overtaking lane.
- **Warning signs are moved, not reflected.** Their pictogram still matches the bend; gantry signs carry no text (M.4), so nothing needs reflecting there.
- **A right-hand custom spec with a `motorway` zone** gets the mirrored kit like the highway. Its engine carriageway may be two-way (M.5).
- **Chevrons, physics and `lWallDist` / `rWallDist` are physical** and need no hand. I.5's negative `lWallDist` from `laneRestampAhead` is unchanged by WP11.
- **The `GET /null` 404** shows on the rural road too and is pre-existing (K.3).

### N.6 Harness notes

- In the shim, `__t.lat()` is physical (+ = driver's right), and `__t.metricsSummary`'s expected column uses the left-hand formula. For a right-hand world, read `lateralOffset` (`mrows[i][1]`) directly.
- Traffic positions were measured as `(group.position − node.p) · n`, independent of the manager's own `lat`.

---

## Appendix O — WP12 results (OSM importer and world packs)

WP12 is pure Node work. No engine file and no bundle changed, so the rural pin is untouched.

### O.1 What changed

All new files are in `packages/world-plan/`, exported from `index.js`, free of I/O and dependencies.

| File | Role |
| --- | --- |
| `src/osm/query.js` | `overpassQuery(bbox)`: the one query of §4.7 (road ways `out body`, their nodes with tags, restrictions on them, buildings, land use, water, woods, parks with `out geom`). `checkBbox` caps a side at 0.1°. The query text goes into the manifest |
| `src/osm/parse.js` | `readOverpass`: Overpass JSON into id maps. Duplicates are merged field by field, and everything downstream iterates in id order, so element order does not matter |
| `src/osm/tags.js` | Tag rules with provenance: class defaults, one-way (`explicit`, `implied` for roundabouts and motorways, `default`), access, lanes (`lanes`, `:forward`, `:backward`, `:both_ways`), width (`width`, `est_width`), speed (numbers, mph, `none`, `walk`, zone codes such as `DE:urban` and `DE:zone30`), layer, bridge, tunnel, height, zones, points |
| `src/osm/network.js` | Vertices, edges, merges, roundabouts, restrictions, points (rules below) |
| `src/osm/areas.js` | Building footprints and zones from closed ways and multipolygon relations |
| `src/osm/import.js` | `importOsm(response, { id, version, source, bbox, origin, query })`: projection at the origin (default: the box centre to 1e-6°), integer decimetres, network, areas, report |
| `src/geom/polygon.js` | Up-area, orientation, clean, Douglas-Peucker on rings, point in polygon |
| `src/geom/triangulate.js` | Ear clipping with hole bridges. The result is checked before it is returned: every triangle faces up, and the triangle areas add up exactly to outer minus holes |
| `src/pack/hash.js` | Canonical JSON and SHA-256, copied from `vehicle-content` with `pk` names. A test checks the copy against `vehicle-content` and `node:crypto` |
| `src/pack/pack.js` | `encodeWorldPack(world)` and `decodeWorldPack(files, { expect })` |
| `test/fixtures/make-fixtures.js` + 10 `*.osm.json` | Synthetic fixtures written in local metres. A test fails when a committed file differs from the generator |

**Network rules as built.**

- A vertex is a node used twice or more by the kept ways, or a way end. Piece k of way W is edge `e<W>_<k>`.
- Edge geometry always starts and ends exactly at its vertices' positions.
- `oneway=-1` ways are reversed at import, and their directional tags swap with them. `reversible` and `alternating` count as two-way.
- A degree-2 vertex goes when both edges agree on all 21 edge attributes (`EDGE_ATTRS`) once they run the same way. One-way edges merge only in through one and out through the other. The merged edge keeps the smaller id, that edge's direction, and every way it covers, in travel order.
- These vertices are never merged away:
  - restriction `via` nodes;
  - collapsed roundabouts;
  - mini roundabouts.
- **Roundabouts.**
  - Ways with `junction=roundabout|circular` are grouped by shared nodes. Each group is chained into a ring.
  - A ring with an equal-area radius under 25 m collapses to vertex `−<smallest way id>` at its centroid. Every road that touched the ring now ends there.
  - Larger rings stay as one-way edges. A ring that does not close (cut by the box) stays as edges and counts as `open`.
- **Routing.** Routable classes are `motorway` … `living_street`. `service` is scenery. The most specific access tag decides; blocking values are `no`, `private`, `agricultural`, `forestry`, `emergency`, `military`.
- **Lanes and width.** Lanes are clamped to 1-5 forward and 1-5 backward on two-way roads. Lane width is the carriageway width divided by the lane count before clamping, then clamped to 2.4-3.75 m.
- **Speed.** Speeds are in km/h; `null` means no limit. When nothing is tagged, the class default applies: German urban values, motorway `null`.

**Areas.**

- Rings are cleaned of repeated and collinear points, then simplified: 0.2 m for buildings, 1 m for zones.
- Rings below the smallest kept area are dropped and counted: 2 m² for buildings, 1 m² for holes, 25 m² for zones.
- Outer rings run counter-clockwise seen from above, holes clockwise. Each hole goes to the smallest outer ring that contains it.
- Buildings carry `kind`, `h` in dm (`height`, else `building:levels` × 3 m, else `null`), `hSrc`, `levels`, `roof` (from `roof:shape`) and `tri`. Zones carry `kind`, the source `tag` and their rings.
- Drops are counted by reason: `missing_geometry`, `open_ring`, `no_outer`, `orphan_inner`, `small_building`, `small_zone`, `triangulation_<reason>`.

### O.2 Pack format (`prompt-drive/world`, format version 1)

| File | Contents |
| --- | --- |
| `manifest.json` | `format`, `format_version`, `id`, `version`, `importer` (name, version), `source` (`overpass` or `fixture`, OSM base timestamp, generator, copyright line, box, query), `projection` (origin, unit `dm`, axes), `licence`, `files` (`sha256` and `bytes` per file), `report` |
| `network.json` | `strings`, `vertices`, `edges` (`name` and `ref` as string-table indices, `geom` delta-encoded), `roundabouts`, `restrictions`, `points` |
| `areas.json` | `strings` (building kinds, roof shapes), `buildings` (`outer` and `holes` delta-encoded, `tri`), `zones` |
| `LICENSE`, `NOTICE.md` | ODbL 1.0 and DbCL text, with an attribution and provenance note (OSM base, box, what the importer did). Fixture packs say they are synthetic and MIT |

**Encoding.**

- JSON files are written as canonical JSON (sorted keys, no whitespace) plus a newline.
- A JSON file's hash is taken over its canonical form, so a reformatted or CRLF copy still verifies. A text file's hash is taken over its text with CRLF read as LF.
- The pack id is the SHA-256 of the canonical manifest, and maps pin a world by it.

**Reading fails closed.** The manifest is checked first, including the pin, and then each file. Error codes:

| Code | When |
| --- | --- |
| `missing_file` | A file is missing |
| `bad_json` | A file is not valid JSON |
| `bad_format` | Wrong format, a missing file entry, no decimetre origin, or a bad id or version |
| `unsupported_version` | Any other `format_version` |
| `pinned_mismatch` | The pack id differs from `expect` |
| `hash_mismatch` | A file does not match its hash |
| `bad_content` | The content fails a structural check the writer always satisfies (below) |

The structural check covers:

- known vertices, whose positions match every edge's ends;
- unique ids;
- lanes, widths and flags within range;
- string indices in range;
- triangle indices in range.

Files the manifest does not list are ignored and returned in `extra`. `encodeWorldPack` refuses a file over the 5 MB budget (`too_large`).

### O.3 Acceptance

| Criterion | Result |
| --- | --- |
| T-junction | **Pass.** 3 edges, vertex 2 of degree 3. `lanes=2` on a two-way road is 1 + 1 `derived`. East is +x and south +z, at exact decimetres |
| 4-way | **Pass.** Degree 4 at the signalled node, which is kept as a point. Two restrictions stored. 203 + 206 merge. The `via` node 11 and the 30 / 50 km/h join at 22 stay vertices |
| Small roundabout | **Pass.** The 12 m ring (equal-area radius 11.4 m) becomes vertex −301 at (0, 0), with four approaches and no ring edges. A mini roundabout downstream stays a degree-2 vertex |
| Large roundabout | **Pass.** A 40 m ring drawn as two ways becomes 3 one-way ring edges between the 3 approaches, joined across both seams, counter-clockwise |
| One-way pair | **Pass.** Each carriageway runs its own direction with 2 + 0 explicit lanes; the cross street splits at both |
| Asymmetric lanes, both ways | **Pass.** 601 (forward 2 / backward 1) and 602 drawn the other way (forward 1 / backward 2) merge into one edge of 2 / 1 with 3.2 m lanes. Totals only give 2 / 1 `derived`. `lanes:forward=6` clamps to 5, and a 4 m carriageway clamps to 2.4 m lanes; both are flagged |
| `oneway=-1` | **Pass.** Reversed. `lanes:backward=2` and `maxspeed:backward=30` become the edge's forward values |
| Courtyard multipolygon | **Pass.** The outer ring, drawn as two ways, is joined; the 16 m courtyard is a clockwise hole; 8 triangles; 1,344 m². A clockwise footprint is reversed. A repeated point and a midpoint are dropped. Two broken outlines and a 1 m² shed are dropped and counted. Zones: park, water, residential relation |
| Layer crossing | **Pass.** A bridge (layer 1) and a tunnel (layer −1) cross a street without a shared node: 3 edges, all vertices of degree 1 |
| Private access | **Pass.** `access=private` and `motor_vehicle=private` are blocked. `access=no` + `motor_vehicle=yes` is routable, and so is `access=destination`. `service` is blocked by class |
| Order independence | **Pass.** Shuffled elements give the same world for every fixture, and so does the real extract reversed |
| Pack round trip | **Pass.** `decode(encode(world))` deep-equals the world for every fixture, in memory and from disk. Encoding is byte-identical across runs |
| Tampered file rejected | **Pass.** A changed speed, an added zone or an edited `LICENSE` gives `hash_mismatch`. A changed manifest gives a new pack id (`pinned_mismatch` when pinned). Eight content edits with re-computed hashes give `bad_content` |
| Tests | `test:world` 169 (was 131), all pass: `geom.test.js` 8 (including 300 seeded star polygons up to 400 points, with and without a hole), `osm.test.js` 18, `pack.test.js` 12 |

### O.4 A real extract

One Overpass query (2026-12-04, OSM base `2026-12-04T05:33:34Z`) covered the box 48.7625-48.7675 N, 11.4205-11.4285 E. That is 0.56 × 0.59 km of the old town.

| | |
| --- | --- |
| Response | 673 KB. The first try on overpass-api.de returned 502; a mirror (kumi.systems) answered with an internal error page and HTTP 200; the retry worked |
| Network | 127 road ways → 132 vertices and 140 edges; 13 merges. 108 edges are routable, 56 one-way. 12 restrictions, 4 points. Degrees: 48 × 1, 26 × 2, 52 × 3, 6 × 4. Classes: 67 residential, 27 unclassified, 21 living street, 25 service |
| Provenance | Lanes: 26 explicit, 18 derived, 96 heuristic. Width: 7 explicit. Speed: 91 explicit. 2 lane clamps and 6 width clamps |
| Areas | 663 buildings, with 2,537 triangles and no triangulation failure. The largest footprint has 77 points. 9 zones with 9 holes. Heights: 10 explicit, 92 from levels, 561 none. One zone dropped as too small |
| Timing (Node) | Import 31 ms, encode 22 ms, decode 15 ms |
| Pack | 192 KB in total: network 71 KB, areas 118 KB. It round-trips deep-equal from disk |

At this density, a 3 × 3 km pack of central Ingolstadt (27 times the area) would be about 5 MB in total. That is about 3.2 MB of areas and 1.9 MB of network, so each file stays under the 5 MB budget. The total is above §4.5's 2-3 MB estimate. The old town is the densest part, so scaling it up overestimates. WP14 measures the real figure. The response and pack stayed in a scratch folder: no OSM data is committed by WP12.

### O.5 Changes from the plan

1. **Fixtures are synthetic,** written in metres and converted at one Ingolstadt origin, not cut from OSM. They test exact decimetre positions and carry no ODbL obligations. WP14 brings the first real pack.
2. **Hashing is copied, not imported,** so the package stays dependency-free and the file can join the browser bundle in WP15. The copy has a parity test.
3. **Only buildings are triangulated.** Zones keep rings: WP17 needs point-in-polygon tests on them, not meshes.
4. **Text files hash over LF text,** so a Windows checkout with CRLF still verifies (`.gitattributes` forces LF anyway).
5. **World id and version rules (`WORLD_ID_RE`, `WORLD_VERSION_RE`) live in `pack.js`,** because the reader checks them too. The importer imports them.
6. **The merge pass tries both orders at a vertex.** Two pieces of a closed one-way way meet head to tail in either order. The first version tried one order only; the gap showed up while designing the large-roundabout fixture, which now covers it.

### O.6 Not verified, known limits

- **No CLI and no fetch with retries yet.** WP13's `import-osm` needs retries, a mirror list, and a check that the body is JSON: the mirror above returned an HTML error with HTTP 200. It should also keep the raw response so a pack can be rebuilt offline.
- **Bus and PSV lanes are not subtracted** (`lanes:psv`, `lanes:bus`), and `turn:lanes` is not read. A road with a bus lane gets one lane too many.
- **Restrictions are stored unchecked.** A restriction with a `via` way, or whose ways do not meet at the `via` node, is kept as tagged. The router (WP13) must validate it before use.
- **Zones that reach past the box are kept whole.** A large land-use relation can extend far outside the pack's box. Nothing clips it.
- **Self-intersecting footprints** fail the triangulation check and are dropped, counted as `triangulation_<reason>`. The real extract had none.
- **The 0.1° box cap was not tried against Overpass's limits.** A 3 × 3 km box is about 0.027° × 0.041°.

---

## Appendix P — WP13 results (router and corridor)

WP13 is pure Node work. No engine file and no bundle changed (`npm run build:world` leaves `static/js/world.js` byte-identical), so the rural pin is untouched. The first two items of O.6 (no CLI, no fetch; restrictions unchecked) are resolved here.

### P.1 What changed

All new modules are in `packages/world-plan/src/`, exported from `index.js`, free of I/O and dependencies. None of them is bundled.

| File | Role |
| --- | --- |
| `route/graph.js` | `createRouteGraph(network)`: two directed arcs per two-way edge and one per one-way edge, with headings over the first and last 15 m. Validates restrictions (below) |
| `route/router.js` | `planRoute(graph, { waypoints, options }, origin)`: edge-based A* per leg, legs chained at the arriving arc |
| `corridor/reference.js` | `buildReference(polyline)`: lead-in, merged corners, smoothed jogs, fillets, run-out (P.3) |
| `corridor/march.js` | `marchReference`: the engine road along the reference, one quantised steer per node; `trackRoad`: distance of nodes and spline from the reference |
| `corridor/route-corridor.js` | `buildRouteCorridor(world, graph, route, { hand })`: reference, march, tracking and self-proximity checks, stamps, edges and junctions per node, report |
| `corridor/proximity.js` | Gains the turn-aware `excursion` option (P.3) |
| `chain/chain.js` | `buildMapChain` and `checkMapChain`: `route.json` + `corridor.json` (P.4) |
| `constants.js` | `R_FILLET`, `R_FILLET_MIN`, `THETA_MAX`, `TRACK_BOUND` |
| `cli/io.js`, `cli/import-osm.js`, `cli/build-route.js`, `cli/check.js` | The CLIs (P.5); root scripts `world:import`, `world:route`, `world:check` |
| `test/fixtures/make-fixtures.js` | A `town` fixture (a 600 m grid with a one-way street, a turn restriction, a dead end, a chamfered corner, a curve drawn every 5°, zones and buildings) and `buildWith` for ad-hoc networks in tests |
| `worlds/fixture-town/2026.12/`, `maps/fixture-town-01/2026.12/` | The committed sample: the `town` fixture as a pack (MIT, with `source.osm.json`) and one route through it |

### P.2 Router as built

- **Graph.** Vertices and edges as imported. Only routable edges get arcs: arc `2i` runs edge `i` forward, arc `2i + 1` backward (two-way edges only).
- **Search.** Edge-based A* over arcs, so the cost of a turn and the restriction that forbids it are known at the arc pair. No U-turns, and no turn sharper than `THETA_MAX`. Cost = length + `turnPenalty` (20 m per 90°). The heuristic is the straight-line distance. Ties are broken by arc index, so a route is deterministic.
- **Restrictions.** A restriction is used only if it is simple: one `from` way, one `via` node that is a vertex, one `to` way, a `no_*` or `only_*` type, and ways that really end and start at the via vertex. Anything else is ignored with a warning (`restriction_ignored`, reason `unknown_type`, `via_way`, `not_simple`, `via_not_vertex` or `ways_not_at_via`). Warnings for restrictions on the route go into `route.json`. When the `to` way runs on through the via vertex, the turn type picks the direction: the leftmost exit for `*_left_turn`, the rightmost for `*_right_turn`, the straightest for `*_straight_on`. The first version blocked both directions of 202 at the four-way fixture's node 12.
- **Waypoints.** `{ vertex }`, `{ lat, lon }` (projected at the world origin) or `{ x, z }`. A position snaps to the nearest vertex its role can use (a start must have a way out, an end a way in, a via point both), within `snapMax` (100 m). Two to 64 waypoints.
- **Errors.** `bad_request`, `bad_waypoint` (naming the waypoint and its role), `no_route` with a reason: "not connected by routable roads", "can only be reached against a one-way street", or "every way there needs a U-turn, a turn sharper than 105 degrees or a turn a restriction forbids".

### P.3 Corridor as built

1. **Polyline.** The route's arcs joined at their vertices, in metres.
2. **Reference.**
   - Start and end headings are measured over 15 m. A 60 m straight lead-in goes before the start (nodes 0-6 must be straight, and the car spawns on node 5) and a 300 m run-out after the end.
   - Neighbouring kinks of one hand that do not fit two R 15 fillets merge into one corner at their legs' intersection. A merged corner over 105° is `turn_too_sharp`.
   - Kinks of opposite hands that do not fit are a jog. The kink whose removal moves the line least is dropped if that is at most 1.5 m. Otherwise it is `turn_too_tight`, with the distance the two corners need.
   - Every corner gets a circular fillet at R 20, scaled down per leg where the legs lack room. Merging guarantees at least R 15.
   - A kink of at most 20° (mostly a curve drawn as a polyline) also takes up to 15 m of the room its legs have left. Without this, the town's Bogenstraße (R 200 drawn every 5°) marched as short arcs between straights, with steers swinging between 480 and 1,800 quanta. Now they stay between 980 and 1,150.
3. **March.**
   - From each control point the march aims at the reference point 10 m ahead: `bT = −wrap(a_des − a) / RL`, clamped to ±1.5, then quantised. It advances with the shared `stepNode`, so it is a closed loop.
   - Nodes 0-6 are forced straight.
   - On a straight piece (the control point and the aim point on one segment) it holds the straight's heading while the road is within 2 cm. A straight generally lies between two quantised headings, so aiming every node made the steer chatter ±1 quantum. A dead band on the steer, tried first, left a limit cycle of ±11-21 quanta. Holding the heading gives a pair of ±44-quantum corrections about every 90 nodes, and drift stays ≤ 2 cm.
   - The table ends after its last non-zero steer; the facade runs straight after it.
4. **Checks.**
   - Tracking: the road (nodes and the spline at quarter steps) must stay within `TRACK_BOUND` = 1 m of the reference, with no clamped steer. Otherwise the result is `turn_too_tight`, naming the node, the place and the edge.
   - Self-proximity runs over the table plus 320 nodes of run-out, with the **excursion** rule. Pairs closer than D count as a return only if the road between them first went farther from the earlier node than `d + 1 m + 0.1·d`. Up to 90° a corner moves steadily away from the nodes before it; at 105° it comes back by at most 3.4 % of the distance. So the two legs of a corner are one pass, and a hairpin, a loop or a block is a return. The plain rule (`ceil(D / STEP)` nodes) flags a 105° corner's legs. A hard violation is the error `self_proximity`; a cosmetic one is a warning.
5. **Stamps.**
   - Nodes are projected in order onto the route polyline (monotone, at most 40 m ahead of the last projection), which gives each node an edge.
   - Lanes come from that edge in the travel direction (a two-way edge run backwards swaps forward and backward). Width is the lane width in metres, clamped to the stamp limits: packs store decimetres, so a 3.75 m clamp reads 3.8 m, which the stamp validator rejected for 25 real routes before the clamp. `vmax` is km/h ÷ 3.6, in m/s to 0.01.
   - Decoration comes from the class, then the zone, then nearby buildings (`decoProfileFor`): motorway and trunk (and their links) are `motorway`, an industrial zone `industrial`, commercial `urban`, residential `suburban`. Otherwise a street is `urban` with ≥ 3 buildings within 50 m, else `rural`. These are provisional; WP16 refines them.
   - Lane runs shorter than 9 nodes and decoration runs shorter than 8 fold into the run before. Stamps cover nodes 0 to max(table end, route end).
6. **Report.**
   - `length`, `corners` (≥ 10°), `minRadius`, `maxSteer`, `tracking`;
   - `offset`: the largest distance of a node from the route's centreline, before the route end. This is the corner cut that WP16's clearance must allow for;
   - `selfProximity` counts, `turns`, `sharpestTurn`.

### P.4 Map chain format (`prompt-drive/route` and `prompt-drive/corridor`, format version 1)

| File | Contents |
| --- | --- |
| `route.json` | `format`, `format_version`, `map` (id, version), `world` (id, version, pack sha256), `builder` (`@hcis/world-plan`, `WORLD_ROUTE_VERSION` = 1), `request` (waypoints as given, options normalised, hand), `route` (arcs as `[edge, dir]`, vertices, snapped waypoints, length, turns as `[vertex, degrees]`), `warnings` |
| `corridor.json` | `format`, `format_version`, `map`, `world`, `route` (sha256 of the canonical `route.json`), `origin`, `hand`, `pose0`, `spawnNode` 5, `startNode` 6, `routeEndNode`, `nodes` (steer table length), `steer` (`quant` 1e4, `runs` `[count, quanta]`), `lanes` and `deco` (validated run tables), `edges` (`list` of `[id, dir, name, ref, class]`, `runs` of list indices per node), `junctions` (`[node, vertex]` for vertices of degree ≥ 3 or roundabouts), `report` |

- Both files are canonical JSON plus a newline. `checkMapChain` re-plans the route from the request in `route.json`, rebuilds both files and compares their bytes. It fails with:
  - `bad_chain`: an unreadable `route.json`, or one pinned to another world;
  - `mismatch`: the files differ, or the builder version is older;
  - `rebuild_failed`: the request no longer builds.
- The default hand of a map is `right` (Germany).

### P.5 CLIs

| Command | What it does |
| --- | --- |
| `npm run world:import -- --id <id> --version <ver> (--bbox s,w,n,e \| --input <file>) [--origin lat,lon] [--source overpass\|fixture] [--keep-raw] [--force]` | Fetches the §4.7 query from Overpass, or reads a saved response, and writes `worlds/<id>/<ver>/`. The fetch tries overpass-api.de, then overpass.kumi.systems (or `--endpoint`), twice each. It backs off on 429 and 5xx (honouring `Retry-After`, at most 60 s) and stops at once on 400. It accepts only a JSON body with an `elements` list and no error remark. The client name is the generic `prompt-drive-world-plan`. `--keep-raw` writes the response as `source.osm.json`. An existing different pack is kept unless `--force` |
| `npm run world:route -- --world <id>@<ver> --map <id>@<ver> --wp <waypoint>... [--hand] [--turn-penalty] [--snap-max] [--dry-run] [--force]` | Builds the chain and prints the report. A waypoint is `v<vertex>`, `<lat>,<lon>` or `xz:<x>,<z>`; `--request <file>` takes a JSON request instead |
| `npm run world:check [-- --root <dir>] [--json]` | Every `worlds/*/*` pack must decode and sit in its own directory. A pack with `source.osm.json` is re-imported and must match file for file. Every `maps/*/*` with a `route.json` is rebuilt and must match byte for byte. Content maps without a `route.json` are skipped. No network |

Exit codes: 0 done, 1 rejected or mismatched (with the reason), 2 usage.

### P.6 Acceptance

| Criterion | Result |
| --- | --- |
| Deflection × phase within the tracking bound, `\|bT\| ≤ BT_MAX` | **Pass.** One corner of 1-105°, both hands, at 40 phases of the node spacing (2,320 cases): none rejected, none clamped, worst raw `\|bT\|` 1.092, worst distance 0.636 m (the R 20 cut of a 105° corner, plus a little). Two corners of 5-90° each, both hands, 1-60 m apart, 10 phases (7,920 cases): 850 `turn_too_tight` and 610 `turn_too_sharp`; the rest worst raw `\|bT\|` 1.469 and 0.860 m, at a 90° + 90° pair whose fillets shrink to R 15. The test runs all single corners and 3,168 of the pairs |
| Infeasible turns rejected with clear messages | **Pass.** For example: "the route turns 120 degrees right at (100.0, 0.0); the engine road takes at most 105 degrees in one corner"; "the route turns 45 degrees left and 45 degrees right only 8.0 m apart at (…); the engine road needs 12.4 m between them (radius 15 m), and smoothing the jog would move it 5.7 m"; the router's "no route … every way there needs a U-turn, a turn sharper than 105 degrees or a turn a restriction forbids". Messages from a route name the edge |
| Self-proximity rejected with a clear message | **Pass.** Round a 150 m block: "the road comes back within 3.3 m of itself after 57 nodes: node 26 near (0.0, 0.0) on edge e2_0 and node 83 near (-0.0, 3.3) on edge e5_0. Within 40 m it may only return 120 nodes (1.2 km) later; otherwise the terrain covers the road". Round a 600 m block (237 nodes): built, with the cosmetic warning |
| `world:check` byte-identical offline | **Pass.** `fixture-town@2026.12` re-imports from its `source.osm.json` identically; `fixture-town-01@2026.12` rebuilds identically. Tampering with a steer, a lane, a request or a pack file fails the check (exit 1). The CLI round trip is tested in a temp directory |
| Town route (`fixture-town-01`) | Waypoints 11001 → 11020 → 11031 → 11012 → 11010: 9 arcs, 2,414 m, 8 turns (sharpest 92.6°). Steer table 197 nodes; route ends at node 244. 4 corners, min radius 16.0 m, max `\|bT\|` 1.369, tracking 0.80 m, offset 4.31 m, no close pairs. 5 lane runs (2 + 2 at 50 km/h, then 1 + 1 at 50, 30, 70 and 30 km/h, 2.8-3.3 m lanes). Decoration suburban → urban → rural → industrial → rural, and 7 junctions. `route.json` 959 B, `corridor.json` 2.2 KB. Replaying the steer runs through the recurrence gives the checked road exactly |
| Router | One-ways, restriction direction, collapsed and mini roundabouts, access, snapping, validation, via-point chaining and determinism are tested on the WP12 fixtures and on small `buildWith` networks |
| Tests | `test:world` 197 (was 169), all pass: `route.test.js` 10, `corridor.test.js` 13, `chain.test.js` 5. `test:build` 6 and `test:content` 35 pass |

### P.7 A real extract

The O.4 response (old town, 0.56 × 0.59 km, kept in a scratch folder, not committed) was imported with `world:import --input --keep-raw`. `world:check` re-imported it identically. One of its 12 restrictions is ignored (`ways_not_at_via`).

Routes between 534 vertex pairs (every third vertex to every fifth):

| Outcome | Count |
| --- | --- |
| No route: not connected | 325. The routable network falls into 4 parts (55, 23, 13 and 11 vertices), split by the pedestrian zone and service roads |
| No route: only against a one-way | 79 |
| Under 150 m, skipped | 32 |
| `turn_too_sharp` | 20 (old-town corners over 105°) |
| `turn_too_tight` | 26 (offset junctions closer than two R 15 fillets) |
| Built | 52, worst tracking 0.84 m, worst `\|bT\|` 1.44 |

The whole sweep takes 150-280 ms. The longest route built is 721 m with 15 arcs and 14 turns: 3 corners, min radius 17.1 m, tracking 0.75 m, offset 5.7 m, 13 junctions. It builds in 12 ms; `route.json` is 1.2 KB and `corridor.json` 2.7 KB.

The fetch path ran once against Overpass with a 170 × 150 m box. overpass-api.de answered on the first try in 40 s with 68 KB: 10 vertices, 9 edges, 58 buildings. `world:check` re-imported that pack identically. Nothing from either run is committed.

### P.8 Changes from the plan

1. **Corners are merged and jogs smoothed before filleting.** §4.6 fillets every corner as drawn. Real geometry has chamfered corners and curves drawn in short pieces, which do not fit one R 15 fillet each. Offset junctions are rejected rather than bent into the road.
2. **The tracking bound is 1 m.** The plan named no value. 1 m holds every feasible single corner and pair, and stays under half a lane.
3. **The march holds straights** (P.3 step 3) instead of aiming at every node.
4. **A turn-aware self-proximity window** (`excursion`) for map routes. WP9's `ceil(D / STEP)` window called a corner's two legs a return (L.4 foresaw this).
5. **The run-out is the facade's straight continuation,** not a synthetic generator. Self-proximity covers 320 nodes of it.
6. **The steer table is stored as runs,** not as an int16 array. Straights and arcs compress well: 197 nodes take 54 runs on the town route.
7. **Stamps are run tables, not per-node half-widths.** The facade's `stampAt` and the engine's ramp do the 9-node taper, as for test worlds (WP5).
8. **A synthetic sample is committed** (`worlds/fixture-town`, `maps/fixture-town-01`, MIT), so `world:check` has a chain to verify before WP14 brings real data.
9. **Junction-level checks the plan did not list:** restriction validation and direction, snapping by role, and a reason for every `no_route`.

### P.9 Not verified, known limits

- **Nothing has run in the engine.** WP15 loads `corridor.json`. The march uses the shared `stepNode`, which WP3 matched to the live engine within 1e-6 m (F.3), and replaying the stored runs gives the checked road exactly. Whether the facade reads a corridor that way is WP15's acceptance.
- **The lead-in and run-out run straight off the route,** through whatever is there: buildings, water, other streets. WP16's clearance must handle them, and the route's start and end should be chosen on straights.
- **Corners cut up to the fillet's sagitta** (5.7 m on the real route, 4.3 m in the town). Buildings in that area are not excluded yet (WP16).
- **Only the engine road is checked against itself.** Side streets are scenery (§5), so a route passing near another street is never rejected.
- **Decoration and lane rules are provisional.** Bus lanes are still counted (O.6), and zones beyond the box are not clipped.
- **The Overpass fetch was tried once,** with a tiny box. Retries and the mirror were not exercised against a live failure.
- **No user waypoint UI.** Routes are chosen by vertex id or position on the command line; WP14 picks the first real route.

## Appendix Q — WP14 results (Ingolstadt pack)

WP14 commits the first real OpenStreetMap pack and the first real route, and credits the map data on the splash. The splash is the only engine change, so the rural road is untouched: `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### Q.1 What changed

| File | Change |
| --- | --- |
| `worlds/ingolstadt-01/2026.12/` (new) | The pack: `manifest.json`, `network.json`, `areas.json`, `LICENSE` (ODbL 1.0, DbCL for contents), `NOTICE.md` (credit, source, box, importer), and `source.osm.json.gz`, the Overpass response |
| `maps/ingolstadt-01/2026.12/` (new) | The first route: `route.json` (3.0 KB) and `corridor.json` (8.3 KB) |
| `packages/world-plan/cli/io.js` | Gzip storage. `readDirFiles` reads `<name>.gz` gunzipped as `<name>`; `writeFiles(dir, files, { gzip })` writes the named texts as `.gz` and removes the other form; `compareDir` compares texts and the storage form; `storedName`. A `.gz` that does not gunzip, or a name stored both ways, is an error (`unreadable` in the check) |
| `packages/world-plan/cli/import-osm.js` | `--gzip` (with `--keep-raw`) keeps the response as `source.osm.json.gz`; `--input` reads a `.gz`; the report lists files as stored |
| `packages/world-plan/cli/check.js` | Re-imports from `source.osm.json` or `source.osm.json.gz` and says which |
| `.gitattributes` | `*.gz binary` |
| `scripts/build-main.js` | Two `OSM attribution` patches (Q.4) |
| `packages/world-plan/test/chain.test.js` | A gzip test: storage, a gzipped `--input`, switching between plain and gzipped, the check, a changed source, a broken `.gz`, a name stored twice |
| `README.md`, `AGENTS.md` | World packs, licences ("code MIT, map data ODbL"), the gzip option |

Gzip output differs between zlib builds, so the CLIs compare a gzipped file by its text, never its bytes. A pack imported again on another machine is "unchanged" even if its `.gz` would come out different.

### Q.2 The pack

- **Box:** 48.7516-48.7786 N, 11.4033-11.4441 E (3.00 × 2.99 km), origin 48.7651, 11.4237 at its centre. It covers the old town, the ring and the Glacis park belt, the Danube banks and the inner districts.
- **Fetch:** overpass-api.de answered the §4.7 query (`--timeout 300`) on the first try: 16,348 elements, 6.66 MB, OSM base 2026-12-04T06:39:06Z, Overpass API 0.7.62.11.
- **Reproducing:** the same command fetches today's data, which is a different pack (and is refused without `--force`):

  ```
  npm run world:import -- --id ingolstadt-01 --version 2026.12 --bbox 48.7516,11.4033,48.7786,11.4441 --origin 48.7651,11.4237 --timeout 300 --keep-raw --gzip
  ```

  This pack rebuilds from its kept response, which is what `world:check` does: the same options with `--input worlds/ingolstadt-01/2026.12/source.osm.json.gz`. The query text, and so `--timeout`, is part of the manifest.
- **Network:** 2,243 vertices and 2,819 edges, of which 1,686 are routable. By class: residential 749, tertiary 341, secondary 198, primary 160, unclassified 138, living street 44, links 56. There are 677 one-way edges, 192 merged ways, 12 loops, 1 collapsed roundabout and 382 turn restrictions.
- **Tag provenance:**
  - lanes: explicit 702, derived 447, heuristic 1,670;
  - lane width: explicit 134, heuristic 2,685;
  - speed: explicit 1,580, derived 8, heuristic 1,231;
  - clamped: 29 lane counts and 37 widths.
- **Route graph:** it ignores 96 of the 382 restrictions with a warning: 51 have a via way and 45 have ways that do not meet at the via (P.2). None is on the first route.
- **Areas:** 5,828 buildings (heights: 81 tagged, 607 from levels), with 79 holes and 19,254 triangles, and 418 zones. Dropped: 36 small zones and 1 open ring.
- **Sizes:**

  | File | Bytes |
  | --- | --- |
  | `manifest.json` | 2,550 |
  | `network.json` | 1,432,958 |
  | `areas.json` | 1,085,205 |
  | `LICENSE`, `NOTICE.md` | 456, 541 |
  | **Pack** | **2,521,710 (2.52 MB); 355,877 gzipped in transit** |
  | `source.osm.json.gz` | 889,849 (6,657,700 unzipped) |
  | **Directory, added to git history** | **3.41 MB** |

  O.4 scaled the old-town density up to about 5 MB. That overestimated, as O.4 expected, because the old town is the densest part.
- **Time (Node, this machine):** import 267 ms, decode and hash check 189 ms.

### Q.3 The first route (`maps/ingolstadt-01/2026.12/`)

- **Waypoints:**
  - start `v243636066` on Neuburger Straße (48.768594, 11.406844);
  - via `v267517523` on Nördliche Ringstraße (48.773252, 11.423432);
  - end `v1315532866` on Goethestraße (48.771979, 11.440553).

  Each is a vertex, so snapping is 0 m.
- **Streets:** Neuburger Straße → Westliche Ringstraße → Nördliche Ringstraße → Östliche Ringstraße → Heydeckstraße → Goethestraße. The road enters the ring from the west and follows it round the north of the old town to the east.
- **Route:** 52 arcs, 3,052.5 m, 51 turns, the sharpest 32.7°. Right-hand traffic (the default for maps).
- **Corridor:**
  - steer table of 310 nodes in 279 runs (real roads curve, so they compress little); route end at node 311;
  - 23 corners, minimum radius 20 m, maximum `|bT|` 0.9135;
  - tracking 0.635 m and centre-line offset 1.38 m (both at node 98);
  - no close pairs, no warnings, 46 junctions;
  - spawn pose x −1,298.9, z −383.7, 60 m before the start.
- **Lanes:** 12 runs, all 50 km/h and 3.3 m (the heuristic width; few ways tag a width). Two-way stretches are 1+1 to 2+2. The ring's one-way carriageways are 2+0 to 4+0.
- **Decoration:** 13 runs alternating `urban` and `rural`. Along the Glacis park belt fewer than 3 buildings stand within 50 m, so P.3's provisional rule says `rural`. WP16 refines the rule.
- **Why this route:**
  - it is the city's main arterial;
  - it is 3 km long and gentle, with no corner over 33°;
  - it stays well inside the box.
- **Other candidates:**
  - `v8236736737 → v267517523 → v7628024124` (2,787 m) builds too.
  - A start further south on Westliche Ringstraße failed with `turn_too_tight` (a jog onto Probierlweg).
  - Extending east along Schloßlände gave `no_route`.
- **Map id:** the map is named after the world (`ingolstadt-01`), as in WP7's `world.map` example (J).

### Q.4 Attribution

- **Licence line** (bottom right of the splash, `#splash-license`): a second line, "Map data © OpenStreetMap contributors (ODbL)", under the CC line. "OpenStreetMap contributors" links to <https://www.openstreetmap.org/copyright>.
- **Attributions list:** "Map data - © OpenStreetMap contributors (ODbL)", after three.js, with the same link.
- **Links:** both open in a new tab, so a running drive is not lost.
- **Always shown:** the build ships OSM data, and until WP15 no world is known to use it.
- **In game:** Esc pauses and brings the splash back (button "return") with both credits.
- **Patches:** two anchored `replaceOnce` patches at D:21044-21047 and D:21081-21083, labelled `OSM attribution splash licence line` and `OSM attribution splash Attributions entry`. The splash text uses `©`, so the bundle stays ASCII there.

### Q.5 Acceptance

| Criterion | Result |
| --- | --- |
| Under 3 MB | **Pass.** The pack is 2.52 MB (0.36 MB gzipped in transit). The kept source adds 0.89 MB to the repo; the sim never loads it |
| Validator clean | **Pass.** The pack decodes (hashes, format, content). `world:check` re-imports it from `source.osm.json.gz` file for file and rebuilds the map byte for byte: "2 worlds, 2 maps checked, all identical". The route has no warnings, its stamps validate, and it has no close pairs |
| Credit on the splash and in game | **Pass** (Browser pane). The licence line reads "This work is licensed under a CC BY-NC-ND 4.0 International License" / "Map data © OpenStreetMap contributors (ODbL)". The third Attributions line is "Map data - © OpenStreetMap contributors (ODbL)". After *begin* and Esc, the "return" splash shows both. The only console error is a 404 for `/null`, which the committed bundle gives too |
| Rural pin | **Pass.** After `content.map.apply('synth-town-01', '2026.11')`, `content.map.check('synth-town-01', '2026.11')` gives `{ ok: true }`. No console errors. `localStorage` was restored afterwards |
| Tests | `test:world` 198, all pass (was 197; the gzip test is new). `test:build` 6 and `test:content` 35 pass. A full `npm run build` changes only the main bundle |

### Q.6 Changes from the plan

1. **The pack keeps its Overpass response, gzipped** (`--keep-raw --gzip`). The user chose this so `world:check` can re-import the pack offline (D Q5). It needed gzip support in the CLIs and `*.gz binary`.
2. **The credit is shown for every world.** It is visible in game through the pause splash, not through a corner overlay while driving.
3. **README "Licences"** states code MIT and map data ODbL. The CC BY-NC-ND line on the splash is unchanged (D Q2).

### Q.7 Not verified, known limits

- **The route has not been driven.** WP15 loads `corridor.json`. Its 46 junctions and its lane changes (1+1 up to 4+0) are untested in the engine.
- **Not compared with osm.org here.** The projection axes were tested in WP2 (F). WP16's five spot checks compare blocks with the map.
- **Lane widths are heuristic** (3.3 m) almost everywhere; speeds come from tags where they exist.
- **Driving-time credit.** The credit appears on rural and synthetic worlds too, and no credit is visible while driving. A corner credit for map worlds fits WP15, when the facade knows a map world is running.
- **The data is a snapshot** of 2026-12-04. Newer data means a new `<ver>` directory and rebuilt routes.
- **Repo size:** each version adds about 3.4 MB to git history (D Q5).

## Appendix R — WP15 results (map runtime)

WP15 drives the first map world in the engine. `?map=ingolstadt-01@2026.12` (or `world.map`, or the panel's map picker) fetches the route's chain, checks it against hashes pinned in the build, and only then lets the engine build the road. With no map world the new seam returns at once, so the rural road is untouched: `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### R.1 What changed

| File | Change |
| --- | --- |
| `src/world/loader.js` (new, `LD_` / `ld` names) | `loadMapWorld(name, pin)`: fetches the chain, checks it (`ldVerifyChain`), decodes the corridor (`ldDecodeCorridor`), and resolves to `{ ok:true, map }` or `{ ok:false, code, file, message }`. It never rejects. Also the blocking dialog (`ldShowOverlay`) and the map credit (`ldShowCredit`, `ldPlaceCredit`) |
| `src/world/registry.js` | `map` is an available kind. `WORLD_MAPS` pins `ingolstadt-01@2026.12` (label, hand, world, and three hashes). A map takes no table, lanes, decoration, pose or hand (`bad_config`). Its id is `map:<name>`, its hand the pin's. `resolveWorld` gives a descriptor with no tables, which the facade fills in. `list().maps` lists the pins |
| `src/world/WorldRoads.js` | Map runtime. It starts the load at boot; `adoptMap` makes the decoded corridor the active world's tables and runs the held `generate()`; `failMap` shows the dialog and emits `loadError`. `_defer(run)` is the engine contract (R.2). New: `map()`, `roadAt(k)`, `toLocal(lat, lon)`, `toWgs84(x, z)`, `live().edge`, and the events `load`, `loadError` and `edge` |
| `src/world/WorldPanel.js` | A map picker (from `list().maps`). The status says "loading its corridor" or "NOT LOADED: code (file)". A note on the data, its licence and the pinned files |
| `scripts/build-world.js` | Bundles `packages/world-plan/src/pack/hash.js`, `projection.js` and `src/world/loader.js` into `world.js` |
| `scripts/build-main.js` | The `WR_defer` helper and the patch `WorldRoads map corridor wait` at the top of the road generator's `generate()` (D:20663-20665) |
| `src/api/PromptDriveApi.js` | `world.toLocal`, `toWgs84` and `road`; `world.info().map`; telemetry `road.edge` / `name` / `junction` / `lat` / `lon`; `world.position()` `edge` / `lat` / `lon`; the `worldEdge` event and `worldError` `kind:'load'`; `health()` reports a failed map |
| `index.html` | Cache-busting versions of `world.js` and `api.js` |
| `test/world/map.test.js` (new) | 11 tests (R.3) |
| `test/world/api.test.js`, `facade.test.js` | `map` is available; `list().maps` has Ingolstadt; map config errors |
| `API.md`, `README.md`, `AGENTS.md` | Map worlds, the API additions, the pins and the seam |

`world.js` grew from 184 KB to 231 KB. The main bundle gained 15 lines.

### R.2 Loading a map world

- **Pins.** `WORLD_MAPS['ingolstadt-01@2026.12']` holds `corridorSha256` (the LF text of `corridor.json`), `routeSha256` (canonical JSON of `route.json`, which the corridor pins too) and `worldSha256` (the pack id: canonical JSON of `manifest.json`). A rebuilt map or pack needs new pins in the same commit. `map.test.js` compares the pins with the committed files.
- **Fetch.** At boot, before the engine module runs, the loader fetches `maps/ingolstadt-01/2026.12/{corridor,route}.json` and `worlds/ingolstadt-01/2026.12/{manifest.json,LICENSE,NOTICE.md}` in parallel (14.9 KB). The 2.5 MB of `network.json` and `areas.json` are not fetched (R.6).
- **Check.** It checks, in order:
  1. the corridor hash against the pin;
  2. format and version;
  3. map id, world, route hash and hand against the pin;
  4. the route's canonical hash against the corridor;
  5. the route's format and world;
  6. the manifest's canonical hash against the pin, its format, id and version;
  7. `LICENSE` and `NOTICE.md` against the manifest;
  8. the corridor's origin against the manifest's.

  The first failure stops the load.
- **Decode.** The decoder rebuilds, and validates with the facade's own checks:
  - the steer runs into a steer table;
  - the lane and decoration runs into stamps;
  - the start pose;
  - spawn, start and route-end nodes (start must be node 6, spawn before it);
  - the projection from the origin;
  - an edge index per node;
  - junctions per node.

  Anything out of range is `bad_content`.
- **Codes:** `fetch_failed`, `hash_mismatch`, `bad_json`, `bad_format`, `unsupported_version`, `bad_chain`, `bad_content`, each with the `file` it concerns.
- **Engine wait.** The engine starts its road in `generate()` (topography, heightmap, pose, steers). The patch puts `if (WR_defer(() => this.generate())) return;` first. While the map loads, `_defer` keeps the latest run and returns true. Once adopted, the facade fills in the world's tables and calls the run. After a failure it drops the run and keeps returning true, so no road is ever built. The calls the engine makes earlier come from the pin and the descriptor, synchronously: `_hand`, `_lanes`, `_deco`, `_on` and the progress suffix (`_world-map-ingolstadt-01-2026-12`). Terrain is `gentle`, as for every guided world.
- **Failure.** `console.error` names the file and the reason. A blocking dialog (`#pd-world-load-error`) shows the spec, code, file and message, and offers **Drive the rural road instead** (stores rural, drops `?map=`, reloads) and **Try again** (reloads). The dialog swallows key, mouse and wheel events. `loadError` becomes the API's `worldError` (`kind:'load'`), also when the check failed before the API script ran. `health()` reports `engine:'error'`, title "Map world not loaded". `world.toLocal`, `toWgs84` and `road` answer `no_geo`.
- **Credit.** "Map data © OpenStreetMap contributors (ODbL)", with a link to osm.org/copyright, at the top left of `#game-main`. z-index 50 puts it above the canvas and below the HUD bars (100), the pause screen and the update alert. Until that panel exists it waits in the body, just above the panel's stacking context, and `_engineAttach` moves it in. The bottom corners hold the menu bars and the odometer and speedometer.

### R.3 Acceptance

| Criterion | Result |
| --- | --- |
| Live nodes match `corridor.json` | **Pass** (Browser pane). Nodes 5 to 2,005 (2,001) as the engine built them match an offline replay of the corridor's steer table from its pose exactly: largest position difference 0 m, heading 0 rad, with 0 lane-count and 0 speed-limit mismatches against the corridor's stamps. In Node, `map.test.js` replays the steers and stamps bit for bit through the built bundle |
| A wrong hash blocks the load with `worldError` | **Pass** (Browser pane). With `corridor.json` changed in transit (`"forward":2` → `"forward":3`), `worldError` came 139 ms after page start: `{ kind:'load', code:'hash_mismatch', file:'corridor.json', message:'corridor.json is 3ea25819…; this build pins 99072e1a…' }`. The dialog showed and `health()` gave `engine:'error'`. The engine never attached and never generated terrain. In Node, every file of the chain is tampered in turn (all `hash_mismatch`), and a reformatted `route.json` or manifest still loads, because those are pinned by canonical JSON |
| Rural pin | **Pass.** After *Drive the rural road instead*, the page loaded rural: no pack fetches, no credit, no stored world. After `content.map.apply('synth-town-01', '2026.11')`, `content.map.check` gave `{ ok: true }` |
| Tests | `test:world` 209, all pass (was 198; `map.test.js` adds 11). `test:build` 6 and `test:content` 35 pass. `world:check`: "2 worlds, 2 maps checked, all identical". A full `npm run build` changes only `world.js`, `api.js` and the main bundle |

`map.test.js` covers:
- the pins against the committed files;
- the engine held until the check, then served (steers, lanes, decoration, scenery, apron);
- the edge, name and junctions per node, and the geography;
- `edge` and `routeEnd` events;
- a wrong hash in each file;
- missing files, failed fetches and bad JSON;
- a bundle that pins broken corridors (`bad_content`, `bad_chain`, `bad_format`, `unsupported_version`);
- map configs;
- a failed load's rural choice;
- the API (geography, edges, telemetry, events, the failure report).

### R.4 The API on a map world

- **`world.position()`** at the spawn: `{ node: 5, edge: 'e1581559284_0', lat: 48.76859, lon: 11.40671, hand: 'right', … }`. The spawn is 10 m before the route's start vertex (48.768594, 11.406844), and the two are 9.8 m apart.
- **Telemetry** at node 29: `road = { node: 29, hand: 'right', edge: 'e233675413_4', name: 'Neuburger Straße', maxspeedKmh: 50, junction: null, lat, lon }`. `junction` is the first junction the node crosses; node 55 crosses two, and `world.road(55).junctions` lists both.
- **`world.road(k)`** gives `{ node, edge, dir, name, ref, cls, junctions }`. At node 132 that is `{ edge: 'e726514442_0', name: 'Nördliche Ringstraße', ref: 'B 13', cls: 'secondary', junctions: [371775459] }`. The lead-in lies along the first street, so it reports that edge. The run-out (node ≥ 311) gives `null`.
- **`worldEdge`** fires for the edge the car starts on (`previous: null`) and for each change. On the drive to node 29 the changes came at nodes 5, 16, 20, 21, 22 and 26, as the corridor's edge runs give.
- **`world.toLocal(lat, lon)`** returns `{ x, z }`, and **`world.toWgs84(x, z)`** returns `{ lat, lon }`. Both also take an object. They give `not_ready` while loading, `no_geo` on other worlds or after a failure, and `bad_value` for bad arguments.

### R.5 Browser results (Browser pane, rAF pump, `?autostart=1`)

- **Timing:**
  - all five fetches started 27 ms after page start;
  - the check took 252 ms on a cold load and 22 ms from cache;
  - "Loading complete" came at 3,309 ms and `worldReady` at 3,344 ms.

  A rural load was not timed for comparison.
- **Autopilot from the spawn to node 29:** 0 frames off the road, 0 NaN, 0 wrong-way. The car keeps right of the yellow centre line. Kerbs and pavements line the urban stretches, and no trees stand near the road.
- **Resuming:** a reload resumed at node 130 on Nördliche Ringstraße from saved progress (`3b2f86cd_Hills_normal_world-map-ingolstadt-01-2026-12_node`). The credit showed at the top left.
- **Console:** the only error is a 404 for `/null`. The rural road gives it too.
- **Clean-up:** `localStorage` was restored to its 36 baseline keys and the seed `3b2f86cd`.

### R.6 Changes from the plan

1. **`network.json` and `areas.json` are not fetched.** The road needs only the corridor, which carries its own edges and junctions. The pack id pins both files through the manifest, so WP16 can check them when its buildings and side streets need them.
2. **The engine waits in `generate()`**, not in its loading screen. The first steer the engine reads is already the map's, so nothing has to be rebuilt after the check.
3. **`world.road(k)` and `WorldRoads.roadAt(k)` are new.** They answer "which street is node k on" without driving there. WP16 and WP17 need it.
4. **Edges cover the lead-in.** The corridor's edge runs start at node 0, so the spawn already reports Neuburger Straße.
5. **The corner credit** (Q.7) is in WP15: top left, inside the render panel.
6. **A map world takes no hand** (`bad_config`). The hand belongs to the route (`route.json`) and is checked against the pin.

### R.7 Not verified, known limits

- **The whole route has not been driven in the browser.** The autopilot drove to node 29. The geometry and stamps of 2,001 nodes were compared, and a reload resumed at node 130. The ring's corners at speed, `worldRouteEnd` at node 311 and the run-out were checked in Node only.
- **Lane-count steps have no taper.** At node 130 the ring drops from 4+0 to 2+0 lanes in one node, and the markings jump sideways there. The corridor stamps lanes per OSM edge (WP13). A taper changes the corridor output, so it needs a new `WORLD_ROUTE_VERSION`. Decide with WP16.
- **Traffic on a map world was not checked.**
- **Saved progress keys include the scene seed**, which a map world ignores. Changing the seed starts the map from its spawn again.
- **Not checked on a deployment.** Vercel serves `maps/` and `worlds/` as static files (`outputDirectory: "."`), but no deployed load was tried.
- **Buildings, side streets and junction patches** come with WP16. Until then the urban stretches have kerbs and pavements but no buildings.

## Appendix S — WP16 results (map scenery)

WP16 adds the city to the map world. The pack's buildings and side streets now stand along `map:ingolstadt-01@2026.12`, and side streets meet the road at junction mouths with gaps in the kerb. The scenery is planned once, when the chain has loaded, and streamed in chunks while the car drives. The road is unchanged: same corridor, same pins, same live nodes. With no map world nothing new runs, and `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### S.1 What changed

| File | Change |
| --- | --- |
| `packages/world-plan/src/mapkit/plan.js` (new, `MK_` / `mk` names) | The plan, pure and offline-exact. `mkCorridor` replays the steer table through the recurrence into dense spline samples, with fine and coarse grids and a set of coarse cells near the road. `mkNodeReach`, `mkNearest` and `mkClearance` answer distance queries. `mkBuildingForm` picks height, storeys and roof. `mkPlanMap` returns buildings, side streets with their mouths, kerb gaps per side, chunks and statistics. `MK_PLAN_VERSION` 1, `MK_LIMITS` (Appendix A) |
| `packages/world-plan/src/mapkit/mesh.js` (new) | Vertex arrays: `mkBuildingArrays` (a plinth, one wall band per storey, a flat, gabled or hipped roof, courtyards), `mkStreetArrays` (uv and `laneParam` for the engine's marking shader), `mkWalkArrays`. Also the atlas layout `MK_ATLAS` and `MK_WALL_GAIN` |
| `src/world/scenery/source-osm.js` (new) | `createMapSource(rt)`. It replays the corridor with the stamped half-widths and every zone's kit pavement, and runs past the route end until it is 200 m outside the pack's data. Then it plans, and answers `gapAt(side, k)`, `chunk(c)` and `state()` |
| `src/world/scenery/build-buildings.js` (new) | `ScMapLayer`: streams 16-node chunks of at most two meshes each against a per-frame time budget, fades the lighting with the sun, and reports `state()` |
| `src/world/scenery/atlas.js` (new) | The facade atlas, painted on a seeded canvas at runtime (512 × 1024, 14 bands one storey high), and its lit-window twin as the emissive map |
| `src/world/scenery/Scenery.js` | Runs the map layer every frame. Opens kerb and sidewalk gaps at mouths (frames' `gapL` / `gapR`) and seals them per side. `state()` adds the map layer's meshes, `violations` and a `map` section |
| `src/world/WorldRoads.js` | `planMapScenery` runs in `adoptMap`, before the engine builds the road. Every kept footprint goes into a second clear raster (`worldBuilt`, 1 m pad, never pruned). New: `_builtAt`, `clearAt` / `_clearAt` include the footprints, `live().builtCells`, and `scenery._debugMapChunks()` / `_debugMapBuilding(id)` |
| `src/world/loader.js` | Fetches `network.json` and `areas.json` with the chain and decodes them with `decodeWorldPack` against the pinned pack id (`ldDecodePack`). The runtime gains `pack` |
| `packages/world-plan/src/pack/pack.js` | `pkHashJson`: a JSON file is first hashed as stored; only if that misses is canonical JSON rebuilt. Its helpers carry `pk` names, since the file is now bundled |
| `packages/world-plan/src/terrain.js`, `src/world/registry.js` | The `flat` profile (`heightScale` 0, level at 50 m), used by map worlds |
| `packages/world-plan/src/kits.js` | Frames may carry `gapL` / `gapR`; `capStart` / `capEnd` may be `[left, right]` |
| `packages/world-plan/src/deco.js` | `createClearRaster().addRing(ring, node, pad)` clears the cells a footprint touches |
| `scripts/build-main.js` | `WR_builtAt` in `WR_nearTreeOk`: no near tree in a building's cell |
| `scripts/build-world.js` | Bundles `pack/pack.js`, `mapkit/plan.js`, `mapkit/mesh.js`, `atlas.js`, `source-osm.js` and `build-buildings.js` |
| `index.html` | Cache key of `world.js` |
| Tests | `packages/world-plan/test/mapkit.test.js` (new, 13 tests); `test/world/map.test.js` (+3); `kits.test.js` (+2); `deco.test.js` (+1); `facade.test.js` (map terrain) |
| `API.md`, `README.md`, `AGENTS.md` | The map layer, its state and the pack check |

`world.js` grew from 232 KB to 354 KB. The main bundle gained 10 lines (`WR_builtAt`).

### S.2 The plan

- **Why a replay.** WP15 showed the live road equals the corridor replayed from its pose (R.3). The plan therefore works on the replay, before the engine has built a node. It knows the whole road up front and does not depend on how far the engine has generated.
- **Clearance.** A footprint must keep `w + kitOuter + 0.3 m` from the road. `w` is the stamped half-width and `kitOuter` the kerb kit's pavement (0 where the engine keeps its own verge). A footprint that comes closer is cut along the road's normal at its worst point, up to four times as the road curves. If the cut is deeper than 2.5 m, the rest is under 12 m² or under 30 % of the footprint, or the cut reaches a courtyard, the building is dropped. A cut building gets a flat roof. `violations` counts kept footprints that still come closer (by an independent `mkClearance`).
- **Side streets.** Every network edge the route does not follow, within 120 m, is drawn as a ribbon along its OSM geometry. Where a street reaches the carriageway its ribbon runs 0.6 m onto the road, over the edge line: that is the junction patch. The kerb and sidewalk on that side get a gap the street's width plus 1 m each way. A street that reaches the pavement but not the carriageway is cut at the pavement's outer edge. A street that crosses the road gets a mouth on each side. Since plan version 2 the mouth's corners have kerb returns where they fit, and the gap ends where the returns start (V.10). Since version 3 a square corner is paved up to the street's edge, and its gap ends on the first road sample past it (V.11). Bridges and tunnels are not told apart yet (§4.7: the world is flat). Streets of the classes primary to living street that meet a kerbed road get 2 m sidewalks of their own, cut where they cross another street; service roads get none. Tertiary and larger streets keep lane markings if they are one-way or have as many lanes each way; other ribbons are plain asphalt.
- **Buildings.** Buildings within 150 m are kept. Height comes from the tagged height, else `building:levels × 3 m`, else a default for the building kind and the road's zone, varied by a hash of the id. Roofs are the tagged shape where the builder has it, gables on houses and churches, and a share of untagged blocks; the rest are flat.
- **Ingolstadt** (Node, from the committed files):

  | | |
  | --- | --- |
  | Corridor | 432 nodes: route end at 311, then the run-out until 200 m outside the pack's data |
  | Buildings in range | 774: 768 kept, 0 cut, 6 dropped, 0 violations. The closest kept footprint clears its limit by 0.41 m |
  | Dropped | All 6 stand in the run-out (nodes 321-343, cuts of 2.6-5.9 m). The run-out runs straight off the map through them. Along the route itself nothing had to be cut |
  | Kept buildings | 541 on the driver's left, 227 on the right; 504 in urban zones, 264 in rural ones. Heights: 744 default, 22 from levels, 2 tagged. Roofs: 512 flat, 255 gabled, 1 hipped. 1 has a courtyard |
  | Side streets | 319 streets in 324 pieces, with 274 sidewalks and 66 junction mouths. Kerb gaps: 37 on the left, 23 on the right. Classes: 89 service, 73 residential, 57 tertiary, 53 secondary, 21 primary, 14 unclassified, 12 links |
  | Chunks | 22 of 16 nodes |

  These are plan version 1. Version 2's kerb returns (V.10) bring the pieces to 398, the sidewalks to 343 and the kerb gaps to 36 and 22. Version 3's paved square corners and drawn-street checks (V.11) bring the pieces to 402, the sidewalks to 354 and the gaps to 36 and 21. Buildings and chunks stay the same.

- **Time.** Planning took 117 ms in the Browser pane. The first version took 209-745 ms; a Node profile put most of it in node lookups, which fell from 283 to 48 ms once a point far from every road cell skips its scan (`cor.near`). The plan's output did not change: a 62,000-point comparison against the old lookup found 0 differences.
- **Pack data.** `network.json` and `areas.json` (2.5 MB, 0.36 MB gzipped in transit) come in the same parallel fetch as the chain. Most of a decode was spent rebuilding canonical JSON to hash it. The importer writes canonical JSON plus a newline, so the stored text is hashed first, and canonical JSON is built only if that hash misses. A reformatted file therefore still loads, and a changed one still fails. In Node this roughly halves the decode.

### S.3 Streaming and budget

- **Range.** A chunk holds what first comes within range at its nodes, and keeps the last node anything in it is in range of (`k1`). It is built 80 nodes before its first node and dropped 16 nodes after `k1`, so a building the road passes twice stays up in between.
- **Two meshes per chunk.**
  - Buildings and sidewalks share one Lambert material: vertex colours, the atlas as `map`, its twin as `emissiveMap`.
  - Street ribbons use the engine's own road material, found on a live road segment as for the highway kit (WP10).
- **Items.** A chunk is built as a list of items: one building, one ribbon piece or one sidewalk.
  - The budget is 2 ms per frame while driving and 40 ms while the game loads (until the first range is built).
  - Before each item, its ground samples times a running estimate of the time per sample predict whether it still fits. If not, it waits for the next frame.
  - Making the chunk's meshes also waits once half the frame's budget is spent.
  - The first version built a whole street per item, and one frame took 8.3 ms.
- **Measured** (Browser pane, rAF pump, a full drive):
  - The frames that built map scenery took at most 2.8 ms in one run and 3.3 ms in another (93 frames).
  - Making a chunk's meshes took at most 4.2 ms while driving.
  - While the game loads, the first range takes 70-124 ms over a few frames, the largest single step 24.9 ms.

### S.4 Look

- **Facades.** The atlas is painted once per load from a fixed seed, so every load looks the same.
  - Bands are one storey high, each four 3 m bays wide: plaster, old town, brick, shop, office, industrial, house, door, plain, tiles, white, church and garage.
  - Walls repeat every 12 m along u. Vertex colours tint the light-grey walls.
  - Storey bands keep floors aligned with the windows.
- **Light.** The engine's sun shines straight down, so walls see only the ambient and hemisphere lights, about a third of what roofs get.
  - Wall colours carry a gain of 2, so facades read as lit plaster beside the engine's scenery.
  - At night the gain would make walls glow in the dark. The map layer fades it to 1 with the night factor.
  - The night factor comes from the sun's intensity: 0 at or above 0.35, 1 at or below 0.05. The engine's sun is 0.8 at midday, 0.3 at dusk, 0.2 in the morning and 0 at night, so the factors are 0, 0.17, 0.5 and 1.
- **Windows.** Lit windows glow through the emissive map (intensity up to 0.9 at night). No light is added.
- **Checked in the Browser pane:** at midday the look is unchanged by the fade. At night, windows and shop fronts glow and facades are dim.

### S.5 Acceptance

| Criterion | Result |
| --- | --- |
| A pinned Ingolstadt route is drivable end to end | **Pass** (Browser pane, autopilot, `?map=ingolstadt-01@2026.12` from the spawn). Nodes 0 to 320: `worldRouteEnd` fired, `routeEnded` true, 0 steer errors, no console errors beyond the upstream 404s (`/null`, an ambience mp3 and a cloud texture), and `health()` stayed ok |
| Blocks match osm.org at five spot checks; the map is not mirrored | **Pass**, see the table below |
| `state().violations` is 0 | **Pass**: 0 throughout the drive, 0 in the plan. `mapkit.test.js` also checks the plan by brute force: more than 10,000 footprint points (12,365) against every road sample |
| Within +40 draw calls and +80k triangles | **Pass** (WebGL counters). The whole frame used 75-115 draw calls and at most 684k triangles over the drive. The budget over the rural baseline is 129 and 823k. At the spawn the map layer added 18 draw calls and 42.2k triangles; its own meshes never held more than 41k triangles |
| Rural pin | **Pass.** After `content.map.apply('synth-town-01', '2026.11')`, `content.map.check` gave `{ ok: true }`, and there is no map layer |
| Tests | `test:world` 229 tests, all pass (was 209). `test:build` 6 and `test:content` 35 pass. `world:check`: "2 worlds, 2 maps checked, all identical" |

**Spot checks.** Five buildings along the route were fetched from the OpenStreetMap API by way id and compared in two ways.
- **Outline.** Their real outlines were projected with the pack's origin and compared corner by corner with the pack.
- **Side.** The side of the road each stands on, from the real coordinates, was compared with the side the plan puts it on (side +1 is the driver's right).

| Way | Node | Zone | Distance (m) | Real side | Plan side | Corners | Worst corner (m) | Centroid |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| w208115389 | 8 | urban | 23.2 | right | right | 8 / 8 | 0.06 | 48.768402, 11.407081 |
| w208115293 | 30 | urban | 26.6 | right | right | 4 / 4 | 0.04 | 48.768031, 11.409751 |
| w206150426 | 73 | urban | 26.4 | left | left | 4 / 4 | 0.05 | 48.769208, 11.413715 |
| w87396497 | 156 | rural | 30.9 | left | left | 4 / 4 | 0.04 | 48.773367, 11.422543 |
| w73420452 (retail) | 301 | urban | 24.0 | right | right | 10 / 11 | 0.05 | 48.771547, 11.439246 |

- **Not mirrored.** All five stand on their real side. A mirrored map would swap at least the sides.
- **Corners.** They agree within 4-6 cm, the decimetre rounding of the pack.
- **Back to WGS84.** At runtime, `world.toWgs84` on each plan centroid lands 3-5 cm from the real one. w73420452 is the exception at 1.92 m, an artefact of averaging vertices: the importer dropped one collinear node of its 11.
- **Meshes.** For the three buildings in chunks that were built, the mesh vertex nearest the plan's first corner lies on it (0 m, `_debugMapBuilding`).

`map.test.js` adds:
- the plan once the chain checks out: state counts, `builtCells`, `_builtAt` / `_clearAt` at a footprint and not on the road, `toWgs84` of a building;
- no map scenery on the rural road;
- pack data that fails closed: a changed `network.json` or `areas.json` gives `hash_mismatch`, a truncated one `bad_json`, a missing one `fetch_failed`, and a reformatted one still loads.

### S.6 Changes from the plan

1. **The plan is in `packages/world-plan/src/mapkit/`**, not `src/world/scenery/plan.js`. It is pure, so Node tests check it bit for bit against the corridor; the runtime files bundle it.
2. **No building exclusions in `corridor.json`** (§4.5, P.4). The runtime applies the clearance rule to the replayed road, so the corridor, its pins and `WORLD_ROUTE_VERSION` did not change.
3. **Junction patches are the side streets' own ribbons**, run 0.6 m onto the carriageway in the engine's road material, not separate quads. A marked street keeps its markings up to the mouth.
4. **Map worlds stand on level ground** (the `flat` terrain profile). Buildings and side streets need the ground beside the road at road height, and OSM has no elevation. (Since plan section E, a map pinned with `elevationSha256` follows real elevation: Appendix AG.)
5. **`props.js` is not built.** There are no lamp posts, street trees or other furniture yet. They fit WP18 / WP19, which need them too.
6. **Decoration rules are unchanged** (P.3 called them provisional). They come from the pinned corridor, and changing them means a new `WORLD_ROUTE_VERSION`.
7. **Lane-count steps still have no taper** (R.7). This, too, needs a new corridor version, and it is left for a later route rebuild.

### S.7 Not verified, known limits

- **Green ground between the sidewalks and the buildings.** The engine's terrain stays grass beyond the apron. A paved ground layer fits WP19 (urban).
- **The worst streaming frame is about 3.3 ms**, above the 2 ms target. The excess comes from the per-sample estimate and GC pauses, not from any one item.
- **Loading has larger steps:** up to 24.9 ms in one step while the game loads, within its 40 ms budget.
- **Heights come from the ground under each footprint.** On level ground that is the road's height; on a DEM (later) the plinth would have to cover slopes.
- **Traffic on a map world was not checked** (as in R.7).
- **Not checked on a deployment**, nor at other view LODs than the default.
- **Only Ingolstadt and the fixture town were planned.** A pack with dense buildings right at the kerb would cut or drop more; the fixture tests cover cutting.

## Appendix T — WP17 results (content integration)

WP17 makes the map world a content map. `ingolstadt-01@2026.12` is now in `CONTENT_MAPS`, pinned on the map world `map:ingolstadt-01@2026.12`, so a study session with POIs can run on the Ingolstadt route. Its `road-graph.json` and `slots.json` are not captured from the sim. They are derived from the chain, and `world:check` rebuilds them byte for byte. The engine and the world runtime are unchanged: of the bundles only `content.js` changed. With no world, `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### T.1 What changed

| File | Change |
| --- | --- |
| `packages/world-plan/src/chain/slots.js` (new) | The slot exporter, moved out of `scripts/content/export-slots.js` so the chain builder can share it. It is unchanged for the rural maps: without a context it writes `synth-town-01`'s `slots.json` byte for byte. A context (`ctx`) adds junction features, header keys and options, a `blockedAt(x, y)` rule with counted reasons, `zoneAt(x, y)` and a summary |
| `packages/world-plan/src/chain/content.js` (new) | `mapRoadGraph` (the graph from the corridor replay), `mapSlotContext` (the map rules for slots), `buildMapContent` and `checkMapContent`; `slotZoneType`, `MAP_SLOT_OPTIONS`, `MAP_CONTENT_VERSION` 1, `MAP_CONTENT_FILES` |
| `packages/world-plan/src/corridor/route-corridor.js` | Exports the zone lookup, the building counter and the motorway classes it already used for decoration. Its output is unchanged |
| `packages/world-plan/cli/build-route.js` | Writes `road-graph.json` and `slots.json` after the chain and prints a `content` line. `--force` guards the chain files only: the content files are rewritten whenever they differ |
| `packages/world-plan/cli/check.js` | Rebuilds the content files too and compares them byte for byte |
| `scripts/content/export-slots.js` | Uses `chain/slots.js`. On a map world's graph (one with a `world` pin) it rebuilds the slots from `corridor.json` and the pinned pack instead, refuses rule flags (exit 2), and fails if the committed graph differs from its corridor |
| `maps/ingolstadt-01/2026.12/`, `maps/fixture-town-01/2026.12/` | `road-graph.json` and `slots.json` (new) |
| `src/content/maps.js` | The `ingolstadt-01` entry: `world`, `pins` (`world_sha256`, `corridor_sha256`, equal to `WORLD_MAPS`), `hand`, a scene with no seed or topography, and a fingerprint of the graph's own nodes 0-300. `checkLiveMap` checks a pinned map world's state and pins (T.4) |
| `src/content/ContentService.js` | `map_load_failed` ends the session as `map_not_loaded` at once, without the 90 s wait for a loading map |
| `src/content/RoadGraph.js` | `seed()` keeps the nodes already recorded past the committed graph's last node, so positions carry on past a map's route end |
| `src/content/VehicleContent.js` | `map.list()` adds `world`, `hand` and `pins`. `map.apply()` stores the entry's world (a map world, or rural) and stages only the scene fields the entry pins |
| `index.html` | Cache key of `content.js` |
| Tests | `packages/world-plan/test/content.test.js` (new, 6 tests); `chain.test.js` (the CLI round trip writes and checks the content files); `test/content/map-world.test.js` (new, 7 tests); `test/content/harness.js` (any graph, a run-out, a `WorldRoads` stub) |
| `API.md`, `README.md`, `AGENTS.md` | Content maps on map worlds |

`content.js` grew from 188 KB to 192 KB.

### T.2 The road graph

- **Derived, not captured.** WP15 showed the live road equals the corridor's steer table run through the recurrence from its start pose (R.3). `mapRoadGraph` does exactly that offline. Half-widths come from the corridor's lane stamps, at the flat profile's width as the loader uses it.
- **Format.** The rural graph's format: nodes `n_<i>` with `x`, `y` (map_local, `y` = south), `heading`, `half_width`, `normal` (the driver's right) and `arc_m`, and chain edges with their lengths.
- **Header.** `scene` is `{ sceneName: 'Hills', world: 'map:<id>@<ver>' }`, and `start_node` is the corridor's spawn node (`n_5`). Added at the top level only:
  - `world` (the pack pin) and `corridor_sha256`;
  - `hand`;
  - `route_end_node`;
  - `georef`, the origin of the local frame (WGS84, ENU, `x` east, `y` south).
- **Extent.** Nodes 0 to the route end (Ingolstadt: 312 nodes to `n_311`; the fixture town: 245 to `n_244`). The run-out is left out: it runs straight off the pack's data, so it has no map to place POIs on. The content layer appends the live nodes it has recorded past the graph (T.4), so the vehicle's position stays defined after the route end.
- **Fingerprint.** The `CONTENT_MAPS` entry pins nodes 0, 50, … 300 of the committed graph at 0.5 m, as for the rural map. The graph is the replay, so the live road matches it exactly (T.5: 0 mismatches over 1,486 recorded nodes).

### T.3 Slots

- **Rules shared with the rural maps.** A slot every 5 nodes on each side, 9 m beyond the carriageway edge. Slots stay clear of bridge ends and bends of more than 0.6 rad over ±3 nodes. The first 300 m are left free, and only nodes from the start node forward are used. Sides stay geometric: `left` is −normal in either traffic hand, and the header names the hand (N.4).
- **Rules for map worlds** (`MAP_SLOT_OPTIONS`):
  - **Junctions.** Slots keep 15 m along the road from the corridor's real junctions. The rural maps use 40 m, but a town has a junction every few nodes, and 40 m left almost no slot.
  - **Sign ground.** A POI sign is a 4.2 m board turned 0.44 rad from the road, so it reaches 1.9 m across and 0.9 m along. A slot needs 2.5 m of free ground round it. It is blocked if a building footprint is within 2.5 m, if it is on another street (the street's half-width plus 2.5 m), or if it is on any pass of the road (half-width plus 2.5 m). `excluded.blocked` counts each reason.
  - **Zone types** (§4.7). From the road class at the node, then the smallest land-use zone under the slot, then the buildings within 50 m. The rule text is in the header (`zones.rule`), with the counts.
- **Ingolstadt** (`maps/ingolstadt-01/2026.12/slots.json`):

  | | |
  | --- | --- |
  | Candidates | 63 nodes × 2 sides; 2 behind the start, 14 in the first 300 m |
  | Left out | 34 near junctions; 10 at a building, 15 on a side street, 0 on the road |
  | Slots | 51: 16 left, 35 right, from `s_60_L` (549 m) to `s_290_R` (2,848 m) |
  | Zones | 18 residential, 1 commercial, 0 highway, 32 rural |

  Of the 32 rural slots, 26 stand in `forest` zones, 2 in `green` ones and 4 outside any zone with fewer than 3 buildings near. 16 residential slots lie in `residential` zones and 2 outside any zone among buildings; the commercial one is in an `industrial` zone. The route is primary and secondary roads only, so there are no highway slots.
- **Fixture town:** 62 slots (9 residential, 38 commercial, 15 rural); 18 left out near junctions and 2 at a building.
- **Time** (Node): loading the Ingolstadt pack takes 92 ms, then building both files 12-43 ms. The fixture town takes about 1 ms.

### T.4 Content sessions on a map world

`checkLiveMap` runs its checks in order:
1. The scene: only the keys the entry pins, so a map world ignores the seed and topography.
2. The world id: `map_mismatch` if the active world is not the entry's.
3. For a pinned map world:
   - `map_pending` while it loads;
   - `map_load_failed` if it failed (the loader's code and file in the message, its error as `detail`);
   - `map_mismatch` if its corridor or pack hash differs from the pins (`detail: { expected, live }`).
4. The road fingerprint and the recorded nodes.

A session waits for `map_pending` (up to 90 s, as for a road still generating). It fails at once with `map_not_loaded` on `map_load_failed`: a failed map world never builds a road.

`content.map.apply('ingolstadt-01', '2026.12')` stores the map world (`WorldRoads.set`) and stages the scene name and start node, then reloads. Applying `synth-town-01` stores the rural world again. Without `WorldRoads`, a map-world entry answers `unavailable` instead of loading the wrong road.

### T.5 Acceptance

| Criterion | Result |
| --- | --- |
| A content session on the map world reaches `ready` | **Pass** (Browser pane, rAF pump, `?map=ingolstadt-01@2026.12`). The pack was the starter pack with its 40 POIs moved onto the first 40 slots and the hash recomputed. It validated against the committed graph, and the session loaded: phase `ready`, header `n_5`, `map.info().live` ingolstadt-01, 0 mismatches over nodes 0-1,485. `search_poi` (pharmacy, 5 km) found the three pharmacies at 549, 699 and 2,099 m by road, and `navigate_to` gave a 549 m route. All 40 signs were built; the six nearest stood 14.7-15.6 m from the centre line at road height, and a screenshot showed them beside the buildings, not in them. The autopilot drove 500 m to node 50 with the session `ready` and 0 mismatches |
| A wrong world fails closed | **Pass.** In the browser: the rural session on the map world gave `map_mismatch` (the seed check comes first), and so did a map session with the rural pack (the pack's map). On the rural road, `check('ingolstadt-01')` gave `map_mismatch` (`expected world "map:ingolstadt-01@2026.12"`). With `WorldRoads.map()` stubbed, another corridor gave `map_mismatch` with `expected` and `live`, a failed load `map_load_failed`, and a loading one `map_pending`. In Node (`map-world.test.js`), every case ends the session `failed`: the map session on the rural road, the rural session on the map world, another world (`highway/rh`), a wrong corridor or pack hash, the rural pack, a node moved 3 m, and a failed load (`map_not_loaded` at once) |
| `map.apply` | **Pass.** From the rural road, `content.map.apply('ingolstadt-01', '2026.12')` stored the map world and reloaded, and `check` then gave `{ ok: true }` |
| Rural pin | **Pass.** `?seed=b4e6eba7&node=0&topo=normal` with no world: `content.map.check('synth-town-01', '2026.11')` gave `{ ok: true }` with 0 mismatches. `synth-town-01`'s `slots.json` is unchanged, and `content:slots --check` passes |
| Tests | `test:world` 235 tests, all pass (was 229). `test:content` 42 (was 35) and `test:build` 6 pass. `world:check`: "2 worlds, 2 maps checked, all identical", now naming `road-graph.json` and `slots.json` too |

`content.test.js` checks, among other things:
- the rural exporter byte for byte;
- the graph against an independent replay;
- every slot by brute force against every building, street and road segment, and every zone type against a direct lookup;
- that a changed or missing content file fails `checkMapContent`, and that `export-slots.js` handles both kinds of graph.

`chain.test.js` checks that a stale `slots.json` fails `world:check` and that `world:route` rewrites it without `--force`.

### T.6 Changes from the plan

1. **The content files are not chain files.** They sit beside `route.json` and `corridor.json` but are not in `MAP_CHAIN_FILES`, so they add no pin and `WORLD_ROUTE_VERSION` did not change. They have their own version, `MAP_CONTENT_VERSION`.
2. **The slot rules moved into `packages/world-plan`.** `scripts/content/export-slots.js` is now a thin CLI over `chain/slots.js`.
3. **The registry entry repeats the map world's pins** instead of reading them from `src/world/registry.js`: the content bundle does not depend on the world bundle. `map-world.test.js` fails if the two disagree with the committed files.
4. **Junction clearance is 15 m on map worlds** (40 m on the rural maps), and slots also need free ground for the sign (T.3).
5. **No per-node `junction` or `edge` keys** in the graph (Appendix D, question 4). The corridor already holds them, and `world.road(k)` answers them at runtime.

### T.7 Not verified, known limits

- **WorlDrive's placer** was not run on the new files. Its schema may reject the additive keys (Appendix D, question 4).
- **Only the starter pack, re-placed, was tried.** No real Ingolstadt pack exists yet. Its POIs keep their Colombian names, and the 40 POIs filled the first 40 slots in arc order, whatever their zone type.
- **Signs ignore the zone.** A sign looks the same in a park as in a shopping street; the zone type is for the placer.
- **`search_poi` distances run along the chain** (the third pharmacy, on `s_215_R`, was 2,099 m away: that slot's `arc_m`). Side streets are scenery, so no route leads into them.
- **Traffic on a map world** was still not checked with a session running (S.7).
- **The route end.** Past node 311 the car drives the run-out and the session keeps working, but no POI stands there. A route that ends at a POI needs a later WP.

## Appendix U — WP18 results (suburban)

WP18 adds the second synthetic kind. `?world=suburban` (or `world.kind: 'suburban'`) is an endless, curvy collector laid out from the scene seed, lined with detached houses and cul-de-sacs that are planned from the same seed. The road reuses WP9's machinery (curvature profile, steer corridor) with its own rules. The houses reuse WP16's map layer, meshes and clearance rule, through a new source that plans them chunk by chunk instead of once. The engine gained two small seams: `WR_begin` now passes the car's start node, and `WR_pavedAt` keeps grass off the cul-de-sacs. With no world, `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### U.1 What changed

| File | Change |
| --- | --- |
| `packages/world-plan/src/synth/suburban.js` (new) | `SUBURBAN_RULES`, `suburbanFeatureSource(rng)` (with `stats()`), `suburbanTransition`, `SUBURBAN_LANES`, `SUBURBAN_DECO`, `SUBURBAN_VERSION` 1, `SUBURBAN_STREAM` `suburban/layout/v1`. Bundled, import-free, `SU_` / `su` names |
| `packages/world-plan/src/suburb/plan.js` (new) | `createSuburbPlan`: `poseAt(k)`, `chunk(c)`, `gapAt(side, k)`, `hash(c)`, `stats()`; `SUBURB_RULES`, `SUBURB_CHUNK` 16, `SUBURB_PLAN_VERSION` 1. Imports only `mapkit/plan.js`, `synth/rng.js` and `pack/hash.js`; `SB_` / `sb` names |
| `packages/world-plan/src/synth/build.js`, `index.js` | `createSynthCorridor('suburban', seed)`, which also returns the feature `source`; `SYNTH_KINDS` is `['highway', 'suburban']` |
| `src/world/scenery/source-suburb.js` (new) | `createSuburbSource`: aligns the plan to the live road, places chunks in world coordinates, keeps the paving index, prunes behind the car, and serves the map layer's contract (`wanted`, `items`, `findBuilding`, `gapAt`, `state`). `SC_SUBURB_` / `scSuburb` names |
| `src/world/scenery/build-buildings.js`, `source-osm.js`, `Scenery.js` | The map layer reads its source through `wanted(k, ahead, behind)`, `items(c)` and `findBuilding(id)` instead of the OSM plan's arrays, so both sources serve it. `source-osm.js` gained those three; its output is unchanged |
| `src/world/registry.js` | `suburban` is available and synthetic, with its lanes and decoration; `;hand:right` is allowed |
| `src/world/WorldRoads.js` | The suburban section: suburb source per seed, planning in `_decoNode`, clear raster marks, `_paves()` / `_pavedAt(x, z)`, pruning in `_engineUpdate`, `scenery.hashes(from, to)`; `_engineBegin({ seed, initial })` |
| `src/world/WorldPanel.js` | Suburban in the kind list, the traffic-hand selector and a note on the seed |
| `scripts/build-main.js` | `WR_begin(e, jh.initialNode)`; `WR_pavedAt` in `WR_vegNear` (U.4) |
| `scripts/build-world.js` | Bundles `synth/suburban.js`, `suburb/plan.js` and `source-suburb.js` |
| `api-test.html` | Suburban is selectable, with the traffic hand |
| Tests | `packages/world-plan/test/suburban.test.js` (new), `suburb-plan.test.js` (new, 9 tests), `synth.test.js` (`urban` is now the unknown kind); `test/world/synthetic.test.js` (5 new tests), `facade.test.js`, `api.test.js` |
| `API.md`, `README.md`, `AGENTS.md` | The suburban world |

`world.js` grew by about 1,900 lines (the plan, the collector rules and the source).

### U.2 The collector

- **Shape** (`SUBURBAN_RULES`): a straight of 80-300 m, then a curve turning 15-90° in all on an arc of R 40-200 m, between two clothoid transitions of R/3 rounded to 10 m, 20-60 m long and at most half the curve. The heading stays within ±100° of node 0's (the drift direction), and a curve prefers to turn back toward it the further the road has strayed. Each attempt draws four numbers in a fixed order (straight, radius, turn, direction) from the seed's `suburban/layout/v1` stream.
- **Self-avoidance.** ±100° alone lets two legs meet, so each curve is checked before it is used. The source replays the recurrence over the quantised steers the corridor will serve, from the curve's straight to 300 m of straight beyond it, and rejects the curve if:
  - **near:** a node comes within 70 m of one fewer than 64 nodes back after the road went away and came back (the turn-aware rule of `corridor/proximity.js`);
  - **far:** a node comes within 240 m of one 64 to 1,000 nodes back. This keeps two passes far enough apart that houses and cul-de-sacs planned round one (up to about 110 m out) never reach the other, and it rules out U-turns.

  A rejected curve is drawn again, up to 12 times; then the road turns home on the widest arc. If even that were rejected it would be used anyway and counted (`stats().forced`).
- **Lanes and roadside:** one 3.25 m lane each way at 50 km/h (`vmax` 13.9 m/s), and the `suburban` decoration profile with its street kit (kerb, 1 m verge, 1.6 m sidewalk) on every node. Terrain is `gentle`, like the highway's.
- **Measured** over 100,000 nodes (1,000 km) for three seeds (`3b2f86cd`, `b4e6eba7`, `prompt drive`): 2,990-3,003 curves, 0 rejected, 0 fallbacks, 0 forced. Arc radii run from 40 m (median 119-122 m). Laying out the 100,000 nodes takes 296-405 ms in Node.

### U.3 The suburb plan

- **Chunks.** 16 nodes (160 m). A chunk depends only on the seed, the chunk index and the road 64 nodes either side of it (its *window*: one `mkCorridor` replay from a pose cache with a 64-node stride), and on seeded draws per chunk, lot and house. Any order of planning gives the same chunk.
- **Lots.** 8 lots of 20 m per side per chunk. A lot is empty (10%) or holds one house, set back 6-9 m behind the sidewalk:
  - ridge along the street (65%: 11-14 m wide, 8-10 m deep) or gable to it (8-10 m wide, 11-13 m deep);
  - one or two storeys (55% two), height `storeys × 3 + 0.5` m; gabled roof, or hipped (20%);
  - a garage (3.5 × 6.5 m, flat roof, 2.8 m high, 1 m from the house) where the rule draws one (45%) and the lot has room for it. About 27% of houses keep one.
- **Cul-de-sacs.** From chunk 2, a chunk has a stub with chance 0.55: a 6 m street that leaves the collector at node 2-13 of the chunk, 10° off the normal, and runs 35-75 m beyond the sidewalk (shortened in 10 m steps to 25 m until it clears the road) to a turning circle of 9 m radius with a 2 m sidewalk round it. Houses stand on 18 m lots along both sides, set back 4-6 m, and three round the end (at −75°, 0° and 75°). The stub is planned by `mkPlanMap` as a side street, so its mouth cuts the collector's kerb exactly like a map world's junction (`gapAt`). The turning circle is a fan of the same ribbon, and its sidewalk a ring.
- **Precedence**, which keeps chunks independent of each other:
  - a lot's house is dropped if it overlaps the *drawn* (not the kept) house of one of the six lots before it on its side;
  - a stub is dropped if it comes near the drawn stub of one of the 4 chunks before it;
  - a stub's house is dropped if it overlaps a kept lot house within 4 chunks either way, or a drawn stub house of an earlier chunk within 4.

  Every house must also clear the road by the clearance rule plus 1 m (`mkClearance` on the window), and every stub's street, sidewalks and turning circle within 4 chunks either way, plus 2 m. The 4-chunk reach (the window's 64 nodes) covers a hairpin; beyond it the far rule keeps the road 240 m away.
- **Ids.** Lot houses are `ml<lot>` / `mr<lot>` (lot = 8c + index), stub houses `s<c>:<side><metres>`, and a garage adds `:g`.
- **Hash.** `hash(c)` is the SHA-256 of the canonical JSON of the chunk's content with coordinates in centimetres: plan version, chunk index, each building's id, class, storeys, roof, form hash and outline, the stub's ribbon pieces and sidewalks, and the kerb gaps (in thousandths of a node). Seed `3b2f86cd`, chunks 0-3 (plan version 1; version 2's kerb returns change them, V.9):
  - `e8c0e925073d7bf720d112403d63c565f6e31ec63642e23a841a85fdc515757f`
  - `e02e5ef826fdbaf576d6cef47fbdb4cb1e45c6ca947a699028a1fb509592d83c`
  - `31c36cd1fa6d046890986965cbdaeb8b4494f4f1361376acb764ebd79327033e`
  - `62c655b372a831f9f89e83e4e39d8cced7c0d64f298e794aface1b8fcd8e45e7`

  Chunks 0-40 joined by commas hash to `4e1197178ec3320cbd045e9e086d6bca09192523c676618f687854e0e909bc0a`.
- **Measured** over 250 chunks (40 km) for the three seeds:

  | | |
  | --- | --- |
  | Houses per chunk | 15.7-15.9 (lots and stubs), plus 4.2-4.4 garages |
  | Roofs, storeys | 80-80.4% gabled; 54.5-56.3% two-storey |
  | Lots | 3,585-3,614 drawn, 3,306-3,324 kept; 119-144 dropped for an earlier lot's house, 142-165 for a stub, 0 for the road |
  | Stubs | in 47-54% of chunks from chunk 2; 35-75 m long (mean 54-57 m); 594-665 stub houses |
  | Clearance | the worst footprint clears the whole road (not only its window) by 1.79 m beyond the rule |
  | Time | 2.05-2.77 ms per chunk in Node, planned in order |

### U.4 Runtime

- **Placement.** The plan works in its own frame (node 0 at the origin, heading +z). The live road is the same road from wherever the engine put node 0, so `align(node)` takes one rigid motion from the first live node the facade sees: world = W + R(θ)(local − L), with θ = `node.a` − `poseAt(i).a`. Chunks are moved into world coordinates once, as they are planned.
- **Planning at node creation.** `_decoNode` plans every chunk up to the one holding the new node, from 100 nodes behind the engine's start node on (`_engineBegin` now receives `initial`). Nodes are created at the midline's horizon, well before the engine decorates the terrain round them, so each chunk is planned before a tree or a blade of grass could stand in it. Loading plans about 126-132 chunks.
- **Trees and grass.** Each placed chunk adds its footprints, the stub's street box and its turning circle (a 16-gon) to the `worldBuilt` clear raster, which `_builtAt` and `_clearAt` read (no trees). The paving index (64 m cells) answers `_pavedAt(x, z)` within 0.75 m of a stub's street, sidewalks or turning circle. The new seam `WR_pavedAt` in `WR_vegNear` sets the grass level to 0 there. It asks `_paves()` once per page, so other worlds never call it.
- **Pruning.** Every 100 nodes the source forgets chunks the car has left 300 nodes behind, and the clear raster drops their cells.
- **A new road.** `_engineBegin` (each load, retry and live regeneration) and a node index that goes back both unalign the source and clear its chunks and cells. The next node places the plan again. A new seed builds a new source.
- **Streaming.** The facade hands the map layer a proxy of the current source, so `build-buildings.js` streams suburb chunks exactly as it streams a map world's: 16-node chunks of two meshes (houses and sidewalks with the facade atlas; the stub's ribbon in the engine's road material), from 16 nodes behind to 80 ahead, within 2 ms of work per frame while driving. The kerb kit reads `gapAt` for the mouths.
- **API.** `WorldRoads.scenery.hashes(from, to)` gives `{ ok, seed, version, chunkNodes, from, to, hashes }` (at most 256 chunks; `no_suburb` in other worlds, `bad_range`). `scenery.state().map` has `kind: 'suburb'`, `aligned`, `planned`, `chunks`, `planMs`, `maxPlanMs`, `totals` (`chunks`, `houses`, `stubs`, `pruned`, `violations`) and the layer's fields.

### U.5 Acceptance

| Criterion | Result |
| --- | --- |
| Same seed gives the same chunk hash after reload | **Pass.** In the Browser pane (rAF pump, seed `3b2f86cd`), `scenery.hashes(0, 40)` joined and hashed gave `4e1197…bc0a`, the Node value (U.3), on the first load and again after a reload from storage. `synthetic.test.js` plans on a live road at another origin (x 1,234.5, z −876.25, heading π/2 + 0.7) and gets the golden hashes; after a reload at start node 640 (chunks planned from 33 on) the hashes are the same, and another seed gives others. `suburb-plan.test.js` gets the same hashes planned forward, backward, scattered and after eviction |
| Gabled houses visible to 600 m | **Pass.** Houses were streamed up to 772 m from the camera (camera far plane 1,400 m, no scene fog). At car nodes 33-45, for every house on screen at 500 m or more, the pixel at its centre was read with the layer shown and hidden: all differed (500-600 m: 4 of 4; 600-700 m: 7 of 7 to 10 of 10; 700 m+: 2 of 2). Screenshots show gabled and hipped houses, a garage and a cul-de-sac mouth |
| Budget | **Pass.** 70 draw calls for the whole frame; the scenery about 17k triangles, 3.7k of them the map layer. Within +40 draw calls and +80k triangles |
| Clearance | `state().violations` 0 in every run; the plan's own check is 0 over 750 chunks in Node |
| Drive | Two autopilot drives of about 22 s each: 0 frames off the road, 0 NaN, 0 wrong-way, 0 console errors, cruising at 13.8 m/s under the 13.9 m/s limit |
| Planning cost (browser) | Per chunk: median 2.3 ms, p90 5.9 ms, max 12.3 ms; one cold seek 57 ms. Loading plans 126-132 chunks in 470-950 ms; the load completes in 5.3-11 s (the highway: 5.7 s) |
| Rural pin | **Pass.** `?seed=b4e6eba7` with no world: `content.map.check('synth-town-01', '2026.11')` gives `{ ok: true }` |
| Tests | `test:world` 257 tests, all pass (was 235). `test:content` 42 and `test:build` 6 pass. `world:check`: "2 worlds, 2 maps checked, all identical" |

Whole-frame spikes under the rAF pump (p99 about 230 ms) are the engine's own road and terrain generation: the highway shows the same (p99 304 ms, max 585 ms), and the suburb's planning is at most 12 ms per chunk.

### U.6 Changes from the plan

1. **No junctions on the road.** §4.10 planned "a junction every 80-200 m". The engine has one road, so the junctions are cul-de-sacs: scenery stubs, at most one per 160 m chunk, in about half of them.
2. **Self-avoidance is checked, not only bounded.** ±100° does not keep the road off itself, so every curve is replayed on the engine's nodes before it is used (near and far rules, U.2). The far rule also bounds the plan's window to 64 nodes.
3. **The plan is chunked and independent of order** instead of planned once like a map world's, because the road is endless and the loader may start anywhere. Precedence between chunks uses drawn, not kept, neighbours (U.3).
4. **Fewer garages than drawn.** The rule draws a garage for 45% of houses; one is kept only where the lot has room, about 27%.
5. **Planning prewarm.** A chunk first plans the lot houses 4 chunks ahead. Planned in order, each chunk then builds about one road window, instead of a stub's chunk building up to eight at once. Outputs are unchanged; the browser's worst chunk fell to 12 ms.
6. **The map layer reads a source contract** (`wanted`, `items`, `findBuilding`) instead of the OSM plan's arrays, so map and suburban worlds share it.

### U.7 Not verified, known limits

- **No props.** No street trees, lamp posts, fences, driveways or parked cars; lots are bare ground between houses.
- **Garages have flat roofs only**, and every house is a box with one roof; no annexes or L-shapes.
- **Cul-de-sacs are scenery.** The car cannot turn into them (§5).
- **Pruning was checked in Node only.** The browser drives were too short to leave a chunk 300 nodes behind (`totals.pruned` 0).
- **A right-hand suburb** passes the facade tests but was not driven in the browser.
- **Traffic** was not checked against the stubs: oncoming cars drive the collector only.

## Appendix V — WP19 results (urban, Milestone C)

WP19 adds the third synthetic kind and closes Milestone C. `?world=urban` (or `world.kind: 'urban'`) is an endless walk through a lattice of city blocks laid out from the scene seed. A street wall lines both sides, with cross streets one block long and paving up to the facades. At night the windows light. The walk is a new feature source for WP9's curvature profile and steer corridor. The plan reuses WP16's meshes and clearance rule and WP18's runtime source. No engine patch changed (`scripts/build-main.js` is untouched), so the rural path is byte-identical by construction. With no world, `content.map.check('synth-town-01', '2026.11')` still gives `{ ok: true }`.

### V.1 What changed

| File | Change |
| --- | --- |
| `packages/world-plan/src/synth/urban.js` (new) | `URBAN_RULES`, `URBAN_CORNER`, `createUrbanWalk(rng)` (`colX`, `rowZ`, `ensureNode`, `ensureRow`, `pieces`, `pieceAt`, `site`, `idealAt`, `stats`), `urbanFeatureSource(rng)` (with `.walk` and `stats()`), `urbanTurnSign`, `URBAN_LANES`, `URBAN_DECO`, `URBAN_VERSION` 1, `URBAN_STREAM` `urban/layout/v1`. Bundled, import-free, `UR_` / `ur` names |
| `packages/world-plan/src/urban/plan.js` (new) | `createUrbanPlan({ seed, steerAt, widthAt, outerAt, walk })`: `poseAt(k)`, `driftAt(k)`, `chunk(c)`, `gapAt(side, k)`, `hash(c)`, `stats()`; `URBAN_PLAN_RULES`, `URBAN_CHUNK` 16, `URBAN_PLAN_VERSION` 1. Imports only `mapkit/plan.js`, `synth/rng.js`, `synth/urban.js` and `pack/hash.js`; `UB_` / `ub` names |
| `packages/world-plan/src/synth/build.js`, `index.js` | `createSynthCorridor('urban', seed)`; `SYNTH_KINDS` is `['highway', 'suburban', 'urban']` |
| `packages/world-plan/src/mapkit/mesh.js` | `MK_WINDOWS` (each band's panes, which of them are lit at night, and the step a storey may shift by) and `mkStoreyShift(h, s, step)`. `mkBuildingArrays` shifts each storey of a building by whole bays and counts the panes its facades show into `opts.windows` |
| `packages/world-plan/src/mapkit/plan.js` | `mkKerbReturn(cor, o)` and `mkPlanMap`'s `kerbReturn` option: rounded corners at a side street's mouth (V.9). `MK_LIMITS.returnStep` 0.5 m. Without the option the plan is unchanged |
| `packages/world-plan/src/suburb/plan.js` | Kerb returns of 6 m at every stub's mouth; `SUBURB_PLAN_VERSION` 2 (V.9) |
| `src/world/scenery/atlas.js` | Paints exactly the panes and lit windows of `MK_WINDOWS` (they were lit at random) |
| `src/world/scenery/build-buildings.js` | Counts each chunk's windows; `state().map.windows` is `{ panes, lit, share }`. A street's own `kerb` height; the mesh origin of a street with no ribbon (the paving) comes from its sidewalks |
| `src/world/scenery/source-suburb.js` | Takes any plan with the suburb plan's interface, and its `kind`; adds a chunk's paving capsules (`paves`) to the paving index; looks back `reach` + one chunk for chunks that reach ahead; totals count buildings and streets |
| `src/world/scenery/source-urban.js` (new) | `createUrbanSource`: the suburb source over the urban plan |
| `src/world/WorldRoads.js` | The urban source per seed, sharing the corridor's walk; capsules in the clear raster and the paving index; `scenery.hashes()` names the `kind` |
| `src/world/registry.js` | `urban` is available and synthetic, with its lanes and decoration, on `flat` terrain; `;hand:right` is allowed. Every kind is now available |
| `src/world/WorldPanel.js`, `api-test.html` | Urban is selectable, with the traffic hand and a note on the seed and the night |
| `scripts/build-world.js`, `index.html` | Bundles the three new files; the `world.js` cache key |
| Tests | `packages/world-plan/test/urban.test.js` (new, 9 tests), `urban-plan.test.js` (new, 9 tests), `mapkit.test.js` (windows; 2 kerb-return tests), `suburb-plan.test.js` (version 2, the corners); `test/world/synthetic.test.js` (2 new tests, 2 extended), `facade.test.js`, `api.test.js`, `suburban.test.js`, `synth.test.js` (no kind is unavailable any more) |
| `API.md`, `README.md`, `AGENTS.md` | The urban world |

`world.js` grew by about 1,470 lines.

### V.2 The walk

- **Lattice** (`URBAN_RULES`).
  - Columns run north-south 60-150 m apart, in 10 m steps, with column 0 through node 0 (x ≡ 0 mod 10).
  - Rows run east-west. The first is 85-145 m north of node 0, then they are 80-150 m apart, also in 10 m steps (z ≡ 5 mod 10).
  - Each gap is a hash of the line's index and a key drawn first from the seed's `urban/layout/v1` stream. Looking a line up ahead of the walk therefore never shifts the walk's own draws.
- **Decisions.**
  - Heading north, the road meets each row and turns there with chance 0.55, east or west.
  - Heading east or west, it meets each column and turns north there with chance 0.45.
  - It never heads south, so it meets every row exactly once, and an east or west leg always turns north next.
  - A turn off a north leg prefers the side back toward column 0: 50% at column 0, rising to 90% at 500 m out.
  - One draw per decision, plus one for the side of a north leg's turn.
- **The corner.**
  - Every turn takes four nodes with headings 0, θ1, 45°, 90° − θ1 and 90°, where cos θ1 + sin θ1 = 2 − √2 / 2 (θ1 = 21.09°). The steers are 0.795, 0.901, 0.901 and 0.795.
  - The engine moves a node 5 m along its old heading and 5 m along its new one. The corner therefore advances exactly 25 m and moves exactly 25 m sideways: it starts 25 m before the crossing and ends 25 m past it, on the new line.
  - Every node of a leg lies on the lattice's 10 m phase (north legs at z ≡ 0, east and west legs at x ≡ 5 mod 10), and each crossing falls halfway between two nodes.
  - The feature source hands the profile a straight, then the corner's four 10 m steps of constant curvature. The profile's heading at every node is the corner's exactly.
- **Drift.** The corridor quantises steers like any synthetic world, and ±90° is not a whole number of quanta. The live road therefore drifts off the lattice, about 1e-5 m per metre of travel (seed `b4e6eba7`: 0.08 m after 10 km, 1.9 m after 200 km), changing by at most 2.25e-4 m from one node to the next. Its heading stays within 2.25e-5 rad (half a quantum). The plan follows the live road, not the lattice (V.3).
- **Self-avoidance** comes by construction: no curve is replayed or redrawn. Two legs on different rows are at least 80 m apart, and a leg's own corners are 60 m or more apart.
- **Lanes and roadside:** one 3.25 m lane each way at 50 km/h (`vmax` 13.9 m/s), and the `urban` decoration profile with its street kit (kerb and 2.2 m sidewalk; grass from 25 m, trees from 120 m) on every node. Terrain is `flat`, like the map worlds'.
- **Measured** over 100,000 nodes (1,000 km) for three seeds (`3b2f86cd`, `b4e6eba7`, `prompt drive`):

  | | |
  | --- | --- |
  | Decisions | 9,144-9,670; 49.2-49.6% turns (4,537-4,745 corners) |
  | Columns used | −16 to +19 (the road keeps within about 1.5 km of column 0) |
  | Steers | at most 0.9012; 0 clamped; the first 8 are 0 |
  | Self-proximity | the hard and cosmetic rules pass with turn-aware windows |
  | Progress | 473-505 km north |
  | Time | 90-168 ms to lay out and replay the 100,000 nodes in Node |

### V.3 The urban plan

The plan lays everything out on the lattice, then moves each item by the live road's drift D(k) = live − lattice at the item's anchor node. Everything is axis-aligned except at the corners.

- **Street wall.**
  - Both sides of every leg are lined with abutting buildings, 10-24 m wide, 12-18 m deep and 3-6 storeys tall.
  - About 12% are offices with glass upper floors. A quarter of the other blocks have a gabled roof.
  - The fronts stand at F = w + kit outer + 0.4 m from the centre line (6.0 m on the urban kit), 0.1 m beyond the clearance rule (w + outer + 0.3).
  - A leg's wall runs from corner to corner. It stops 5 m either side of a cross street's axis (the street's half-width plus its sidewalk). The buildings beside a mouth are 18 m deep, so the cross street's own wall starts behind them.
  - Widths come from the leg's own seeded stream (`urban/wall/v1/<leg>/<side>`), so a leg's wall is the same whichever chunk asks for it.
- **Corners.**
  - On the inside of a turn stands one building 24 m deep. Its street corner is chamfered (u − v ≤ 31 m in the corner's frame) to clear the fillet: a five-cornered footprint.
  - On the outside, the incoming leg's wall runs on to meet the outgoing leg's, its last building 18 m deep.
- **Cross streets.**
  - Where the road goes straight over a lattice line, a cross street leaves it on each side: 6 m wide with 2 m sidewalks, one block long, its mouth cut into the kit's kerb (`gapAt`) 7 m either side of its axis, with kerb returns of 4 m radius at both corners (V.9).
  - Each lattice edge is drawn once, by the earlier crossing:
    - **through:** the far end is another straight crossing of the road (within 100 nodes); the street joins the two, with a mouth at each end;
    - **dead end:** a sidewalk runs across the end and closing buildings (4-6 storeys) stand behind it; the first edge to reach a lattice point claims it;
    - **none:** the far end is a corner of the road, a crossing too far along the road, or already claimed.
  - A cross street's own wall lines both its sides.
- **Paving.** From the kit's pavement (w + outer) out to the facades, on both sides, there is a 0.4 m strip along the legs, plus the corner plazas the fillet leaves. It is one footway record per chunk (`up<c>`), 0.09 m high (0.12 m with the layer's lift, the kit pavement's height). Where the facade line turns, a vertex is inserted by bisection, so the paving meets the wall exactly.
- **Chunks.** 16 nodes. A chunk holds the buildings anchored in it (the road node level with each; a cross street's items at its crossing) and its own nodes' paving. Which cross streets exist is decided crossing by crossing, in the road's order, once. Chunk c is therefore the same whichever chunk is asked for first, and `hash(c)` is the acceptance check. A chunk's `k1` reaches at most 132 nodes past its first node (`plan.reach`): its 64-node corridor window, or a through street's far crossing plus 16.
- **Clearance.** Every footprint is checked against the chunk's corridor window by the clearance rule (`mkClearance`). A footprint that failed would be dropped and counted; none does.
- **Ids.** Wall buildings `uw<leg><l|r><i>`, corner buildings `uc<piece>`, cross streets `ux<piece><l|r>`, their buildings `…<l|r><i>` and closing buildings `…z<i>`.
- **Hash.** `hash(c)` is the SHA-256 of the canonical JSON of the chunk with coordinates in centimetres: plan version, chunk index, each building's id, class, storeys, roof, form hash and outline, the streets' ribbons and sidewalks, and the kerb gaps (in thousandths of a node). Seed `3b2f86cd`, chunks 0-3:
  - `633bb7d182c872effeea4698149119bf315eb8e95f6140a192edeef1b3ae51b0`
  - `c896c0307eae08790b84a7ba63312ab487b0ba7daf6cde46cb10391af22a1890`
  - `164039a6f16a0190c5b6fea19949e2063bd14a96c54fbb309d06c5a2cfb3a4a8`
  - `cf90d888b2c0cacd30644975ee8930d47db9e8a593d4096249c4b2912e01d847`
- **Measured** over 250 chunks (40 km) for the three seeds:

  | | |
  | --- | --- |
  | Buildings | 8,351-8,747 (33.4-35.0 per chunk); 11.2-11.9% offices; 24.2-24.6% of the other blocks gabled |
  | Cross streets | 9-13 through, 264-304 dead ends; 18-23 edges not drawn at a corner, 48-55 at a claimed point |
  | Clearance | 0 violations, 0 dropped; the nearest facade clears the whole road (not only its window) by 0.096 m beyond the rule |
  | Overlaps | 0 between footprints; 0 footprints on a street, sidewalk or the paving; 0 paving points on the kit pavement |
  | Windows | 56.4-56.7% of panes lit at night |
  | Time | 2.9-3.4 ms per chunk in Node, planned in order |

### V.4 Runtime

- **One source for both kinds.** `createUrbanSource` hands the urban plan to WP18's suburb source. That source aligns the plan to the live road by one rigid motion from the first live node, plans each chunk as `_decoNode` sees its nodes (from 100 nodes behind the start node), places chunks in world coordinates, prunes them 300 nodes behind the car, and serves the map layer's contract. The facade builds the urban plan on the corridor's own walk, so the lattice is decided once.
- **Cross streets in the rasters.** A chunk's `paves` are capsules from the road's edge to each cross street's far end, with a radius of half-width plus sidewalk. They are marked in the `worldBuilt` clear raster (no trees) and in the paving index (`_pavedAt`: no grass).
- **Lookback.** The source asks back `reach` + 16 nodes for chunks whose items reach ahead (a through street), so a street planned with an earlier crossing still streams when the car nears its far end.
- **Facade.** `scenery.state().map` reports `kind: 'urban'`, and `scenery.hashes(from, to)` adds `kind` (`'suburb'` or `'urban'`); `no_suburb` still answers in other worlds. A right-hand urban world (`urban;hand:right`) keeps the progress suffix `-rh`.

### V.5 Night look

- **Fixed windows.** `MK_WINDOWS` lists, for every atlas band that has windows, its panes in canvas pixels and which of them are lit at night:

  | Band | Lit |
  | --- | --- |
  | Plaster A / B, old town, brick, industrial, house | 1 in 2 |
  | Shop | 3 in 4 |
  | Office | 10 in 16 |
  | Door (ground floor) | 2 in 3 |
  | Church | 1 in 4 |

  The painter (`atlas.js`) draws exactly these panes and lights exactly these windows, so the share lit is known without reading pixels.
- **No repeating floors.** Each storey shifts its band by whole bays: `mkStoreyShift(building hash, storey, step)`, with a step of 2 bays where shutters or windows repeat every other bay. The lit pattern changes floor by floor and building by building, and windows stay one above another.
- **Counting.** `mkBuildingArrays` counts the pane centres each facade shows (and the lit ones) as it lays out the band's u range. The map layer sums them per chunk into `state().map.windows`.
- **The glow** is WP16's: an emissive map, intensity 0.9 × the night factor of the sun's intensity, with the wall gain faded at night. No light is added.
- **Every world with buildings** (map worlds and suburbs too) now lights the same fixed pattern.

### V.6 Acceptance

| Criterion | Result |
| --- | --- |
| At least 30% of windows lit at night | **Pass.** In the Browser pane (rAF pump, seed `3b2f86cd`), the chunks built at load showed 27,219 panes, 15,345 of them lit at night: **56.4%**. In Node, 56.4-56.7% over 120 chunks for three seeds (`urban-plan.test.js` asserts at least 30%). A night screenshot shows lit windows along both walls |
| Light count stays 5 | **Pass.** The scene holds the engine's 5 lights (ambient, hemisphere, the sun, two headlight spots) at midday and at night; nothing in `src/world` creates a light |
| A time-of-day switch causes no hitch over 50 ms | **Pass for what the switch adds; not measurable as whole frames in the pane.** Over 12 switches between midday, dusk, morning and night in the urban world: the `timeOfDay` call itself took 0.2-10.6 ms; no shader compiled or linked; the map layer uploaded no texture; the world's per-frame update stayed under 1 ms; the first frames after a switch took 2-9 ms of CPU outside GL calls, except one switch to midday (87 and 109 ms) and one to morning (31 ms). Whole frames in the pane are not a fair measure: single GL calls blocked for 120-165 ms (GPU back-pressure), and the unmodified rural world showed CPU frames of 140-580 ms with no switch at all and 41-43 ms after a switch to midday |
| Rural pin | **Pass.** `?seed=b4e6eba7` with no world: `content.map.check('synth-town-01', '2026.11')` gives `{ ok: true }` |
| Same seed, same chunks | `synthetic.test.js` plans on a live road at another origin (x −321.5, z 456.75, heading π/2 − 0.4) and gets the golden hashes, and again after a reload from storage; `urban-plan.test.js` plans them forward, backward, scattered and on a shared walk |
| Clearance | `state().violations` 0 and `totals.violations` 0 in every run (4,382 buildings, 142 cross streets planned at load) |
| Drive | The autopilot drove nodes 5 to 78 (four corners, two each way, the first two a 20 m jog) at 13.8 m/s under the 13.9 m/s limit: 0 frames off the road, 0 NaN, 0 wrong-way. Lateral offset 1.62-1.63 m on the straights (lane centre 1.625 m) and 1.19-2.02 m in the corners. Saved progress went to `3b2f86cd_Hills_normal_world-urban_node` |
| Tests | `test:world` 280 tests, all pass (was 257). `test:content` 42 and `test:build` 6 pass. `world:check`: "2 worlds, 2 maps checked, all identical" |

### V.7 Changes from the plan

1. **The road never heads south.** §4.10 asked for "never heads back; no E↔W reversal without a N step". The walk is stricter, so it meets every row once and keeps away from itself by construction, with nothing replayed or redrawn (unlike the suburb).
2. **Corners are four-node, 25 m fillets**, and the lattice's phase (x ≡ 0 and z ≡ 5 mod 10) is chosen so that every leg's nodes land 10 m apart on it and every crossing falls between two nodes.
3. **No junctions on the road.** As in the suburb, the engine has one road: cross streets are scenery, one block long, through or closed.
4. **3-6 storeys**, not §4.9's 3-5 for `street.urban`, and 12% offices.
5. **Windows are a fixed table**, not lit at random, so the lit share is counted rather than sampled (V.5). This also changes the look of map worlds and suburbs at night, though not their plans or hashes.
6. **Paving up to the facades.** WP16 left green ground between the sidewalk and the buildings (S.7); urban chunks pave it.
7. **The plan follows the live road's drift**, about a metre per 100 km of road, item by item.
8. **Rounded kerbs at every mouth**, added after a first look at the city (V.9). The suburb's cul-de-sacs got them too, so its plan is now version 2.

### V.8 Not verified, known limits

- **No props.** No lamp posts, street trees, traffic lights, crossings or parked cars.
- **No slow-down at corners.** The autopilot takes a 25 m corner at 13.8 m/s, about 0.75 g sideways. A lower per-node `vmax` round the corners would be more realistic.
- **Cross streets are scenery.** The car cannot turn into them, and no traffic crosses at them.
- **The hitch criterion** was checked on what the switch adds, not on whole frames (V.6). A visible browser tab at 60 fps would give a cleaner reading.
- **Pruning** was checked in Node only; the browser drive covered 730 m.
- **A right-hand city** passes the facade tests but was not driven in the browser.
- **Traffic** was not checked in the urban world.
- **Map worlds kept square mouths** at first. Their side streets meet the road at any angle and often at junctions close together. They now have kerb returns where those fit (V.10), and their square corners are paved up to the street's edge (V.11).

### V.9 Kerb returns

Added after a first look at the city. The kit's kerb ended square at a cross street's mouth, and a strip of ground showed between its end and the cross street's sidewalk. Every mouth of a cross street or a cul-de-sac now has rounded corners.

- **Geometry** (`mkKerbReturn` in `mapkit/plan.js`).
  - At each corner an arc of radius R is tangent to the road's kerb line (the carriageway's edge) at T1 and to the street's edge at T2.
  - Its centre C lies R beyond the carriageway's edge and R from the street's edge. It is solved along the edge on the live corridor (Illinois regula falsi), so it holds on curves and at a slant.
  - The kerb kit stops at the road sample next to T1, away from the street (`kS`). Where T1 falls between samples, the return starts with a short straight along the kerb from `kS`.
- **What it adds.** Two ribbons per corner, both laid out on rays from C through the arc, and both marked `corner: true`:
  - a **fill** in the engine's road material, unmarked, from the arc out to 0.6 m over the carriageway's edge or to the street's edge, whichever comes first;
  - a **paved corner** (a sidewalk with its kerb face on the arc), from the arc toward C until it has left both the kit's pavement and the street's sidewalk.

  Where either outer edge turns a corner between two rays, a ray through that point is added (by bisection), so the pieces meet without slivers.
- **The gap and the sidewalks.** The kerb gap runs from one corner's `kS` to the other's, with no pad. The street's sidewalks start at T2.
- **Urban** (R 4 m, `URBAN_PLAN_RULES.cross.radius`).
  - With the street's 3 m half-width the gap runs 7 m (0.7 node) either side of the axis. Crossings fall halfway between nodes, so the bounds land on samples and no straight lead is needed.
  - The leg's street wall still stops 5 m either side of the axis; its buildings stand behind the paved corners.
  - A through street gets two returns at each end. `chunk(c).streets[i].returnKs` lists where the kit stops; `stats()` adds `returns` and `returnsFailed`.
- **Suburb** (R 6 m, `SUBURB_RULES.stubs.returnRadius`; `SUBURB_PLAN_VERSION` 2). The stub is planned by `mkPlanMap` with `kerbReturn: 6`, and kept only with both corners. The same stubs are kept as in version 1 (117, 128 and 135 in 250 chunks for the three seeds).
- **Map worlds** passed no `kerbReturn` at first. Since V.10 they pass 6 m, stepping down to 2.5 m (`MK_PLAN_VERSION` 2; 3 since V.11 paves the square corners).
- **Measured** over 250 chunks for the three seeds:

  | | |
  | --- | --- |
  | Urban | 580-630 corners: exactly two at every mouth (9-13 through streets, 264-297 dead ends), none that did not fit; 0 violations, 0 dropped |
  | Suburb | 234-270 corners, two per stub; 0 violations |
  | Time | urban 3.1-4.7 ms per chunk in Node, planned in order (V.3 measured 2.9-3.4 without returns); suburb 1.9-2.6 ms (version 1 in the same run: 1.6-1.9 ms) |
  | Browser | Seed `3b2f86cd` in the Browser pane: the city's first crossing (node 12.5, both sides) and the suburb's first cul-de-sac (node 109) show four and two rounded corners, the kit's kerb running into each return with no ground between; `state().violations` 0 in both; no console error from the change |
  | Ground cover | Sampled every 0.2 m up to 12 m along the road from each mouth's centre and 9 m out (urban: 91 mouths, 528,528 points; suburb: 52 mouths, 302,016 points, the kit band only, since lawn lies beyond it). No point was left uncovered by road, kit, fill, corner, sidewalk, paving or building, and no two paved surfaces overlap |

- **Hashes.** Urban as in V.3. Suburb (version 2), seed `3b2f86cd`, chunks 0-3:
  - `09ad4cc56718aa7190e101b73dd89cbf8652de5d3abffe979bd71a5db7649f50`
  - `ac0dcc56846f9f5daef576cfad5b19b13c373e8ca1299b173929bbeef53305d2`
  - `7e3acda78d1e6033d9c3ecfcc14a3c8b99fc381095a85e16f3489ec5a6c8acec`
  - `c9bc7dfc34babd599dd3c3b4bf0ea046f3f7d48c452e10c089a134b7a9c8d6bf`

  Chunks 0-40 joined by commas hash to `4958873e12719d985fd57758ee813d1fd65f79eac51daa97e3f693131674ff77`.

### V.10 Kerb returns on map worlds

Map worlds now round their mouths too. `source-osm.js` passes `kerbReturn: 6` and `kerbReturnMin: 2.5` (`SC_MAP_RETURN`, `SC_MAP_RETURN_MIN`) to `mkPlanMap`; `MK_PLAN_VERSION` is 2. OSM side streets are harder than the suburb's stubs. They meet the road at any angle, often bend right at it, and often leave it a few metres from another street. So a corner that cannot take 6 m tries smaller radii, and a corner that takes none stays square, with its reason recorded.

- **Radii.** 6 m, as the suburb's residential stubs: most Ingolstadt side streets are service, residential and tertiary streets. Each corner then steps down by 0.5 m (`MK_LIMITS.returnLadder`) to 2.5 m, the first step above the 2 m sidewalk that a paved corner has to fit inside the arc. It takes the first radius that passes every check.
- **Checks, per radius, in order** (`mkStreetReturns`). The reason kept is the last radius's, except that `bent` only replaces `arc`, and `acute` ends the ladder at once, since the turn depends on the angle and not on the radius.
  - `short`: the street's edges run less than 4 m past the mouth (both corners).
  - `arc`: no arc fits, as at the road's first node.
  - `bent`: T2 stays more than 0.1 m (`returnFit`) off the street's real edge after a refit (below).
  - `acute`: the arc would turn more than 120° (`returnTurn`). The street meets the road at under 60° on that side, and the return would run far along both.
  - `blocked`: the paved corner reaches onto another street's carriageway, or the corner (its fill or its paved corner) onto another street's sidewalk. Every street is planned before any return, and their sidewalks go into a registry (`mkCornerRegistry`, by street id) for this check. In version 2 the carriageway was a street's centre line widened by its half-width plus 0.25 m; version 3 checks the ribbons as drawn (V.11).
  - `crowded`: the corner covers ground another mouth's corner already covers (a second registry shared by all mouths). Ingolstadt has none: the sidewalk check catches close streets first.
- **Bending streets.** The street's direction is the mean of its two edges' directions, each taken from the edge's end to its first point at least 4 m away. Where a street bends near the road, or its two edges leave at different angles, T2 lands off the real edge. If it is more than 1 cm off, the edge line is aimed at the edge's point as far from the edge's end as T2 is, and the return is solved again.
- **Slanted streets.** On the obtuse side the arc can end inside the road's pavement. There the paved corner runs on along the street's edge in 0.5 m sections until a 2 m sidewalk would reach out of the pavement (`mkExtendCorner`). The street's sidewalk starts at that point, S, which is T2 itself where no run-on is needed.
- **Sidewalk join.** A sidewalk on that side whose end lies within 10 m beyond S (`returnJoin`) is cut along S's cross line. Its edges are led to S and to S + 2 m, unless that would cross another street. Its two edges may keep different numbers of points; `mesh.js` pairs them as for a cut ribbon.
- **Straightened edges.** At a returned corner, the street ribbon's edge from its end to S becomes the corner's straight edge line wherever it strays from it by more than 1 mm. This closes two kinds of gap with no ground between ribbon and fill. One is the sliver where a street curves away from that line. The other is the notch where `mkCutRibbon` narrows a section to the pavement's edge. Before this, a grass wedge showed at one corner (street `e22716069_0`) in the Browser pane.
- **Streets without sidewalks** (service roads) get paved corners only as wide as the road's pavement, and just the fill where the road has no pavement.
- **Fills are plain.** A corner's fill has no lane markings even on a marked street (`mesh.js`), so the markings do not run round the arc.
- **The gap** ends at `kS` on a returned side, and keeps the square end (the edge's crossing plus `gapPad`) on the other. Two pairs of close mouths now share a gap: left, nodes 18.8 to 21.4, and right, nodes 128.8 to 131.7. So there are 36 gaps on the left and 22 on the right (37 and 23 in version 1).
- **Cost.** Map returns place their extra rays with 20 halvings (`returnRefine`, about 1 µm on a 6 m arc), not 40; urban keeps 40.
- **Unchanged.** The suburb plans with `kerbReturn: 6` and no minimum. Its perpendicular stubs never trigger a refit, a run-on or a straightened edge, so its hashes are unchanged. The urban plan is unchanged too. Chains, `road-graph.json` and `slots.json` are untouched, and `world:check` finds them identical.

**Measured** (Ingolstadt, Node, the committed files):

| | |
| --- | --- |
| Corners | 66 mouths, 132 corners: 74 rounded, 58 square |
| Mouths | 24 with both corners rounded, 26 with one, 16 with none |
| Radii | 60 at 6 m; 14 smaller: 5.5 m 1, 5 m 1, 4.5 m 3, 4 m 2, 3.5 m 2, 3 m 3, 2.5 m 2 |
| Square, by reason | `blocked` 30, `bent` 11, `acute` 10, `short` 4, `arc` 3, `crowded` 0 |
| 6 m only, no steps down | 60 rounded; `blocked` 32, `bent` 30, `acute` 2, `arc` 4, `short` 4. Smaller radii round 14 more. They also show that many 6 m `bent` corners are really sharp angles (`acute`) |
| Fixture town | 7 mouths: 13 of 14 corners rounded, all at 6 m; 1 `blocked` |
| Plan | 398 street pieces, 343 sidewalks (version 1: 324 and 274); buildings unchanged (768 kept, 6 dropped); `violations` 0 |
| Corner cover | For every corner, points every 0.2 m along the road from T1 to the corner's far end, and every 0.2 m across the pavement band: 16,728 points, 0 holes, 0 overlaps (`mapkit.test.js`). An overlap is two raised surfaces, or a raised surface on asphalt |
| Mouth cover | The probe of V.9, every 0.2 m for 12 m either way from each mouth's centre, from 0.5 m inside the carriageway's edge to 9 m out. Holes fell from 5,564 to 1,465, overlapping raised surfaces from 860 to 700, and raised surfaces on asphalt from 512 to 232. Mouths with a hole fell from 33 to 16. At mouths with both corners rounded only 123 holes are left. They are a neighbour's `gapPad` strip near node 20 and the run-out junction past the route end. The rest lie at square corners, see below |
| Time | Planning took 300 ms in the Browser pane (S.2: 117 ms), and 0.2-0.6 s in Node against about 0.1 s without returns. Most of it is `mkKerbReturn`'s rays, tried at up to 8 radii per corner. It runs once, when the map loads |
| Browser | `?map=ingolstadt-01@2026.12&autostart=1`, seen from above. Rounded returns showed at the mouths of nodes 5-7 and 14-22, the kit's kerb running into each. `state().map.returns` matched Node. A 20 s autopilot drive kept `violations` at 0. The console showed only the old `GET /null` 404 |
| Tests | `test:world` 282 pass, `test:build` 6, `test:content` 42; `world:check` all identical |

`mapkit.test.js` adds two tests and extends two:
- new, a synthetic case: a street at 40°, a fork, and two streets 12 m apart. It checks the expected radii and reasons, T2 on the slanted edge, the gaps, and plain fill vertices on a marked street;
- new, Ingolstadt's radius histogram, its corner cover, and the 6 m-only counts;
- the fixture-town test adds the returns and their corner cover;
- the pinned Ingolstadt counts now include `returns` and `square`.

`test/world/map.test.js` checks `state().map.returns` in the bundle.

**Not done, known limits.**
- **Square corners kept their old faults** in version 2. At a square corner the kit still ended `gapPad` past the street's edge, which left a strip of ground. Where `mkCutRibbon` narrowed a section to the pavement's edge, it left a notch, and the street's sidewalk could overlap the kit. These faults made up most of the 1,465 holes and 700 overlaps above. Version 3 closes them (V.11).
- **A folded OSM way.** At the first side street, the way folds back on itself near the road, and its lower corner shows a small step in the Browser pane.
- **Only Ingolstadt and the fixture town were planned.** A denser network would leave more corners `blocked`.

### V.11 Paved square corners

A corner without a return used to keep version 1's square end. The kit stopped `gapPad` (1 m) past the street's edge and left a strip of ground. Where `mkCutRibbon` narrowed the street's last section to the pavement's edge it left a notch, and the street's sidewalk could overlap the kit. Plan version 3 paves those corners (`mkSquareCorners`, run after every return is placed; `MK_PLAN_VERSION` 3).

- **Chord** (`mkSquareChord`). The street's edge is taken as straight from its end (0.6 m onto the carriageway) to its first point beyond the pavement. That point must lie within 15 m of the end (`MK_LIMITS.squareReach`), or the corner counts as `reach`. A (on the kerb line) and B (on the pavement's outer line) are solved on that chord. The edge's points in between may stray at most 0.5 m from it (`squareBend`), or the corner counts as `bent`. Points that `mkCutRibbon` moved onto the pavement's edge are left out of that test. The edge is then straightened to the chord (`mkSetChord`), so the ribbon and the piece share it.
- **Where the kit takes over.** As on a returned side, the gap ends on a road sample: the first one past the chord. The kit's segment ends on that sample's normal line. Outside a bend, though, a whole wedge of points has the sample itself as nearest road point. So the sample steps on while A or B lies past that line. Without this, one corner in the 6 m-only plan overlapped the kit by 1.3 cm (street `e858876474_0`, node 24.8).
- **Neighbours.** If a facing corner of another mouth on the same side comes before that sample, the piece ends there. Against a return it ends at that return's `kS`. Against another square corner, one piece covers both, from chord to chord, with a skirt across each street's edge. Ingolstadt has one such piece (`e449057061_0` and `e449059691_0`, node 292).
- **The piece** is a sidewalk in the street's `walks`, marked `corner: true` and `square: true`.
  - Its kerb face runs up the street's edge from B to A, then along the kerb line to the gap's end, or up the other street's edge.
  - Its outer edge is one point on the pavement's outer line, repeated, so the piece is a fan of triangles.
  - `caps` puts a skirt across the street's end (and across the other street's) and nothing where the kit's own kerb takes over.
  - In `mesh.js` a square piece's side faces take a normal across each face, not away from the other edge, because its kerb face turns corners.
- **Checks.** A piece is refused if it would:
  - reach onto another street's ribbon or sidewalk as drawn (`blocked`). Raw centre lines are not used: they flagged pieces beside a parallel carriageway;
  - reach onto a corner already placed (`crowded`);
  - span a change in pavement width (`zone`).
  A piece under 0.01 m² draws nothing, but its gap still ends on the sample.
- **Counts.** Every square corner is either paved or counted in `stats.unpaved` by reason. Besides the refusals above, two reasons mean there is nothing to pave: `open` (the road has no pavement there) and `end` (the street meets the road beside the corridor's first node). `state().map.returns` adds `paved` and `unpaved`.
- **Sidewalk joins.** The probe found two faults on the returned side, both fixed. A sidewalk's lead to S is now checked against the drawn ribbons as well. Before the edge is led to S, the trailing points that `mkCutRibbon` moved onto the pavement's edge are trimmed. That closed triangle holes at slanted returned corners.
- **Returns check other streets as drawn.** A return's paved corner was `blocked` within a street's half-width plus 0.25 m of another street's centre line, drawn there or not. Beside a parallel carriageway that `mkCutRibbon` has cut back at the pavement's edge, that refused returns that fit, as it refused square pieces. The return now checks the ribbons registry, as the square pieces do. Its overlap test samples only the middle of each quad, so points 5 %, 50 % and 95 % across each of the paved corner's sections are tested too (`covers`): without them two new corners grazed a neighbour's ribbon by about 10 cm.
- **A corner no sidewalk joins.** A paved corner stops where a 2 m sidewalk would take over (S), and the street's sidewalk paves the pavement beyond. Where the street has no sidewalk of its own at that mouth and side (none, or one another street cut back), the corner now runs on to the pavement's outer edge, as on a street without sidewalks, and is just the fill where the road has no pavement. Without this, one corner the drawn-street check let through (`e85564606_0`, node 316, a slip road that joins a parallel carriageway just beyond the pavement) left bare ground: 28 probe points, 53 with the denser check. Run on, it reaches that carriageway, so it stays square and is paved. Two isolated paved corners on roads without pavement (`e836209363_0`, `e1302300626_0`) become plain fills, and one corner (`e449057061_0`, node 291) runs on to the pavement's edge.
- **Unchanged.** The suburb keeps a stub only with two returns, so a square piece never reaches a kept stub. Its stubs have no other street to check and keep their sidewalks at both corners. The urban plan does not call `mkPlanMap`. Both sets of golden hashes are unchanged. `world:check` finds the chains, `road-graph.json` and `slots.json` identical.

**Measured** (Ingolstadt, Node, the committed files):

| | |
| --- | --- |
| Returns | 78 of 132 corners rounded (74 in version 2): `blocked` 26 (30), `bent` 11, `acute` 10, `short` 4, `arc` 3. Radii: 63 at 6 m; 15 smaller: 5 m 1, 4.5 m 4, 4 m 1, 3.5 m 3, 3 m 5, 2.5 m 1. Four corners that were `blocked` are rounded (two of `e816813502_0`, `e323248171_0`, `e836209360_0`), and two take a larger radius (`e24587482_0`, `e449057061_0`) |
| Square corners | 54: 13 paved in 12 pieces (one between two streets), 39 `open`, 1 `reach` (`e64464399_0`, whose edge runs on along the pavement), 1 `end` |
| 6 m only | 63 rounded (60 in version 2); 69 square: `blocked` 28, `bent` 30, `acute` 2, `arc` 4, `short` 4, `crowded` 1; 20 paved, 45 `open`, 2 `end`, 1 `reach`, 1 `bent` |
| Fixture town | All 14 corners rounded. Its one `blocked` corner of version 2 was the centre-line false alarm |
| Plan | 402 street pieces and 354 sidewalks (398 and 343 in version 2). Gaps: 36 on the left and 21 on the right, since one more pair of mouths shares a gap (node 292) |
| Corner cover | `returnCover` now also walks every square piece. 0 holes and 0 overlaps, with the smaller radii and at 6 m only |
| Mouth cover | The probe of V.9 (319,666 points). Holes fell from 1,465 to 5, overlapping raised surfaces from 700 to 586, and raised surfaces on asphalt from 232 to 212. Mouths with a hole fell from 16 to 1. The drawn-street check leaves all four totals as they were with centre lines. All but 8 of the overlapping points lie beyond the pavement band, where two streets' sidewalks or a sidewalk and a ribbon meet; those overlaps predate the returns |
| Time | Node, best of 5: 346 ms against 328 ms for version 2; the ribbon registry and the square corners take about 16 ms. Browser pane, loads alternated with a version-2 bundle: 678-1,886 ms against 440-641 ms. The machine was busy: Node's own runs ranged from 328 to 1,065 ms. The drawn-street check costs nothing measurable: best of 6, on a quieter machine, 164 ms against 163 ms |
| Browser | `?map=ingolstadt-01@2026.12&autostart=1`, the pieces outlined from the plan, seen from above and from the road. Two pieces form one raised surface with the kit and the neighbouring return: node 20 (`e885795056_0`, beside its neighbour's return) and nodes 34.5-35.2 (the acute wedge of the slip street `e1164249660_1`). Each has a kerb face along the street's edge and no strip of ground. With the drawn-street check (`?node=214` and `?node=265`, seen from above), the new returns of `e836209360_0` (node 221.6) and `e323248171_0` (node 271.8) round into their streets with no strip of ground, the second beside the parallel carriageway whose centre line had blocked it. `state().map` matched Node. The console showed only the old `GET /null` 404 |
| Tests | `test:world` 282 pass, `test:content` 42, `test:build` 6; `world:check` all identical |

Test changes:
- `mapkit.test.js`, synthetic case:
  - `paved` and `unpaved`;
  - gaps that end on samples;
  - each piece's extent;
  - the slant's straightened edge;
  - the caps and the mesh.
- `returnCover` walks the square pieces. It takes the band's width from the floor node, as the kit does.
- Ingolstadt pins version 3 and the new counts (the returns the drawn-street check lets through included), and checks the 6 m-only plan's cover.
- The fixture-town test pins all 14 corners rounded.
- `test/world/map.test.js` checks `paved` and `unpaved` in the bundle.

**Not done, known limits.**
- **Sidewalks still overlap beyond the pavement band**, where two streets meet near the road (586 points in the probe), as in version 1.
- **The 5 remaining holes** lie on one return's `kS` sample line: a seam under 10 cm between the return and the kit.
- **A refused return is not trimmed.** A corner that would graze another street's ribbon by a few centimetres stays square rather than being cut back to it.
- **The 6 m-only plan keeps 229 probe holes** (2,058 in version 2): at its one `bent` square corner, beside the corridor's first node (`end`) and on the seam above. Map worlds ship with the steps down.

## Appendix W — World viewer and draft routes

> The World viewer is now the **Scenario Builder** (`scenario-builder.html`; `world-viewer.html` redirects), and its 2D map is `tools/world-viewer/map2d.js`, shared with the Map Editor, which took over the editing (studio-plan.md, "Map Editor and Scenario Builder"). Since studio-plan R3 a pack takes several routes, each saved by the local service as a map of its own, and the builder also plans drop points (`drops.json`) and scenarios; `world.catalog()` lists them. This appendix is kept as written.

Added after WP19, to see what an import holds and to choose where the car starts. Before this, a pack could only be read as JSON, and a route needed the CLI, a pin and a rebuild before it could be driven.

### W.1 What changed

- **`world-viewer.html`** (repo root, beside `api-test.html`, linked from it) with **`tools/world-viewer/`**: plain ES modules served as they are, no build and no bundle.
  - `scene.js` is pure: the decoded pack in metres with grids for hit tests (`buildScene`, `nearestEdge`, `buildingAt`, `zoneAt`, `nearestRoutableVertex`), route and corridor geometry (`routeGeometry`; `corridorRoad` replays the corridor with the engine recurrence, run-out included), the start node (`startNodeParam`), the draft build (`buildDraftChain`) and its outputs (`cliCommand`, `pinSnippet`).
  - `viewer.js` is the page: a canvas map (pan, zoom, layers, roads coloured by class, lanes, speed limit or where each tag came from), hover and click inspection with OpenStreetMap links, the route tools, the Drive section and the live car.
- **Draft routes** (`map:draft`, `?map=draft`).
  - `packages/world-plan/src/chain/draft.js` (bundled into `world.js`; `DR_` / `dr` names) encodes and decodes the stored text: `prompt-drive/world-draft` version 1, the route's `route.json` and `corridor.json` with a label and a date, at most 2 MB, in `localStorage['pd-world-draft']`. Decoding names the chain by its own hashes (the corridor's LF text, and the route hash the corridor pins) and refuses anything else (`bad_draft`, `unsupported_version`).
  - `src/world/registry.js`: `setWorldDraftPin` registers the draft's pin at boot, and `normaliseWorld` accepts `map: 'draft'` only with one (`no_draft` otherwise). The draft's id is `map:draft-<12 hex of the corridor hash>` and its progress suffix `_world-map-draft-<12 hex>`, so two drafts never share saved progress. `WORLD_MAPS`, `setWorldDraftPin` and `worldSuffix` are exported for the viewer (the bundle strips `export`).
  - `src/world/loader.js` takes the chain files from the pin when it carries them, fetches only the pack and checks it as for any map world. The credit adds "DRAFT ROUTE, NOT PINNED".
  - `src/world/WorldRoads.js`: `draft()`, `map().draft`, and the boot read of the stored draft (an unreadable one is logged and ignored).
- **Docs:** README (World viewer), API.md (Draft routes, `world.map: 'draft'`, `no_draft`, `draft()`), and the `world.map` description in `src/api/config.js`.

### W.2 Routing in the browser

The viewer imports `buildMapChain` from `chain/chain.js`, with the router and corridor modules behind it, unchanged. A click snaps to the nearest routable vertex within the snap distance (`--snap-max`). The build runs twice: once on the clicked positions, then on the snapped vertex ids. So the request it records gives the same files byte for byte as the `world:route` command it prints (`--wp v<id>` per waypoint; `--hand`, `--turn-penalty` and `--snap-max` only when they differ from the defaults). A rejected route shows the router's code and message and marks `where` with a cross.

### W.3 The start node

The engine keeps the car 5 nodes past the first node it builds (`finalise()` at head + 5), and a fresh map load stands on `spawnNode` (5). The viewer turns a chosen node k into `?node=k-5` (no parameter at the spawn node). Before it opens the game it removes that world's `<seed>_<scene>_<topo><suffix>_node` keys, so saved progress does not override the choice.

The game opens at `./?map=…&node=…&autostart=1`: the directory, not `index.html`, because `npx serve` redirects `/index.html` to `/index` and drops the query on the way. `window.open` with `noopener` cannot tell whether a popup was blocked, so the URL also stays as a link under the button.

### W.4 Live car

The viewer listens on the API's BroadcastChannel (`promptdrive`). `tick` events place the car (`posX`, `posZ`, `road.node`, `road.name`), and `world.info` says which pack and route the game runs, so the car is drawn only on the pack it drives. The arrow uses the engine's forward, (sin heading, cos heading) in x, z (`Ae.fwd`, D:19529), and falls back to the direction of travel.

### W.5 Acceptance

| Check | Result |
| --- | --- |
| Node tests | `packages/world-plan/test/draft.test.js`: round trip, hashes, 15 refusals. `test/world/viewer.test.js`: scene counts and bounds, hit tests, route geometry, the corridor road against the recurrence, start node, progress keys. `test/world/draft.test.js`: the committed Ingolstadt chain rebuilt byte for byte from clicks nudged off its waypoints, with its CLI command and pin; rejected routes; `?map=draft` from storage, fetching only the pack; `no_draft`, an unreadable draft, the fallback to rural; a tampered route, another pack and a missing pack fail closed. `test:world` 291 pass, `test:content` 47, `test:build` 6, `world:check` clean |
| Pack in the browser | Ingolstadt checked in 252-648 ms (375 ms on the first load): 2,243 vertices, 2,819 edges, 5,828 buildings, 418 zones. `fixture-town@2026.12` through **Other pack…** in 444 ms, credited by its own licence (MIT), "no (drafts only)" |
| Draft | A start on Hindenburgstraße and a destination on Asamstraße: 3.68 km, 366 nodes, sharpest turn 102.1°, tightest radius 15.17 m, tracking within 0.848 m, 0 self-proximity violations, built in 63 ms. The printed command, run in Node, wrote a corridor and a route with the hashes in the viewer's pin snippet (`e57475bf…`, `ad07df1c…`) |
| Drive | Car start picked on the map at node 279 (2.73 km, Südliche Ringstraße), opened with `&node=274`: `map:draft-e57475bf9a4a` ready in 818 ms, "DRAFT ROUTE, NOT PINNED" shown, the car on node 279 and on the road |
| Content | `content.map.check('ingolstadt-01', '2026.12')` answers `map_mismatch` (expected world `map:ingolstadt-01@2026.12`, loaded `map:draft-e57475bf9a4a`) |
| Live car | The viewer shows the car on node 279 on Südliche Ringstraße, pointing along the road |

Found and fixed during the browser check:

- Placing the start armed the destination, and the **Set destination** button then disarmed it. The buttons now arm their mode, and Esc cancels.
- The game opened through `/index.html` lost its query (W.3).
- A parked car pointed east.
- The router's ignored turn restrictions showed as bare codes; they now read as `world:route` prints them.

### W.6 Not verified, known limits

- A draft lives in one browser's storage (2 MB at most) and is not a content map. Committing it means running the printed command and pinning the result.
- The viewer needs a web server (ES modules and `fetch`); it does not work from `file://`.
- Committed chains the build does not pin (such as `maps/fixture-town-01/`) are not listed as routes.
- The router ignores two turn restrictions in the Ingolstadt pack (`ways_not_at_via`) on every route; the viewer and the CLI both report them.
- The live car needs the game in the same browser and origin (BroadcastChannel). While the game's tab is hidden, its ticks pause with the engine.
- The game logs one 404 at load, for an image with a `null` source. The same request appears on a build without these changes, so it predates them.

## Appendix X — WP20 results (open-world spike)

Asked for after Appendix W. On a map world the car can drive only its route. Past the route's end the engine road runs straight on through generic country, and the pack's water was not drawn at all. WP20 tests whether the car can drive every street of a pack instead, with the tiles round it built before it gets there. As with WP0, the spike stops at a report.

### X.1 Verdict

**Proceed with WP21-WP26**, with three caveats:

- **Junction corners.** 94.7% of frames were on a street, against a target of 95%. The misses come from the test driver cutting corners at junctions, which are still grass: the street ribbons cross there, but nothing fills the corners between them. While the driver held within 1 m of its lane's centre (87.5% of frames), the car was on the road on 100% of frames. Junction areas are WP21.
- **One heavy item.** One tile-layer frame took 37.8 ms, nearly all of it one large building (36.5 ms, `w103678720`). The layer works item by item and cannot split an item. Route mode has the same single-item peak (28.5 ms on the Ingolstadt route). Every other layer frame stayed within 2.9 ms. Splitting large items is in WP26.
- **Hidden engine cost not isolated.** CPU per frame was p50 3.9 ms in the open world against 6.4 ms on the route, so the hidden engine costs less than the route's whole frame. Its own share was not measured (stop criterion: 3 ms). A profile belongs in WP26.

The other stop criteria hold:

- The dummy road stays idle. `vehicleIndex` stayed at 5 for the whole drive, with no steer errors, no NaN and no throws, after one engine fix (X.6).
- The ground behaves under the car. Over 10 km of automated driving the car never fell, sank or jittered. Two seams make the streets road (X.3). A hand-driven check is still to do (X.8).
- Tiles stay ahead of the car: in 10 km it never entered an unbuilt tile.
- Draw calls and triangles stay within budget. Rendering costs far less than route mode, because the engine's terrain, roadside and vegetation are hidden.

### X.2 What changed

- **Mode** (`src/world/registry.js`):
  - Kind `open`, spec `open:<pack>`, config `{ kind:'open', pack }`.
  - `WORLD_OPEN_PACKS` pins `ingolstadt-01@2026.12` by its pack id, in right-hand traffic.
  - Its id is `open:<pack>`, with its own progress suffix, and its terrain is `flat`.
  - A pack the build does not pin answers `unknown_pack`. A hand, map, table, lanes, decoration or pose answers `bad_config`.
  - `resolveWorld` gives the engine an empty steer table (straight) starting at `WORLD_OPEN_DUMMY` = `{ x: -25000, z: 0, a: π }`: 25 km west of the origin, heading away from the town.
  - `list().open` lists the pinned packs.
- **Load** (`src/world/loader.js`): `loadOpenWorld(name, pin)`.
  - Fetches `worlds/<id>/<ver>/{manifest.json, LICENSE, NOTICE.md, network.json, areas.json}`.
  - Checks the pack id, then decodes the pack with `decodeWorldPack`.
  - Never rejects, so the pack fails closed like a map world.
- **Facade** (`src/world/WorldRoads.js`):
  - `_defer` holds the engine's `generate()` while the pack loads.
  - `adoptOpen` indexes the pack, picks the start pose, makes the projection and the tile source, shows the credit, emits `load` and then runs the held `generate()`.
  - `failOpen` shows the blocking overlay and emits `loadError`.
  - `openFrame`, called from `_engineUpdate`, passes the car's pose to the source, locates the car on the network, adds up the metres driven, tracks the tile and "inside the town", and emits `edge`.
  - Engine contract: `_open()`, `_openGround(x, z)`, `_openPose(x, z, h)`, `_openLane()`.
  - Read side: `open()` and `live().open`. `roadAt()` names the car's street. `toLocal` / `toWgs84` use the pack's projection.
  - `?openStart=x,z,heading` overrides the start pose for one load and is never stored.
- **Pure side** (`packages/world-plan/src/open/tiles.js`, `OW_` / `ow`, `OPEN_VERSION` 1):
  - Indexing: `owIndex`, `owTile`, `owWanted`.
  - Queries: `owGround`, `owNearest`, `owLocate`, `owLanes`, `owInside`.
  - Poses: `owStartPose`, `owSnapPose`.
  - `mapkit/plan.js` now exports `mkResample`, `mkSections` and `mkTriCoords`. Its output is unchanged, so `MK_PLAN_VERSION` stays 3.
- **Scenery**:
  - `src/world/scenery/source-open.js` (`SC_OPEN_` / `scOpen`) is the tile source.
  - `ScMapLayer` (`build-buildings.js`) now takes a source with `tiles` set. Such a source:
    - orders its tiles itself (`wanted()`) and keeps built ones a little longer (`keep(c)`);
    - gives each tile an origin and a ground item, a third mesh with its own material;
    - lifts each street ribbon by its class rank;
    - runs a `frame()` hook before each frame's streaming.
  - The layer stays in warm-up until an open world's first tiles are up (X.6).
- **Engine** (`scripts/build-main.js`):
  - New helpers `WR_openC`, `WR_openGround`, `WR_openPose`, `WR_openLane`.
  - New patches *WorldRoads open ground*, *open pose*, *open edge achievement*, *open traffic off* and *open autodrive off*. The metrics take their lane offset from `_openLane`.
  - Each does nothing unless an open world runs (`WR_openC()`, constant for a page).
  - Plus *Heightmap cache access guard* (X.6).
- **Panel:** the kind *Open world*, with a note. **Cache key:** `world.js?v=20261205b`.
- **Tests:**
  - `packages/world-plan/test/open.test.js` (11 tests): the Ingolstadt index's pinned counts; tile ids; every building and street segment in exactly one tile, for both packs; ribbon pieces of neighbouring tiles meeting edge to edge; `owGround` against brute force; the start pose; Reset; lanes; `owWanted`; a tile's content with the river among its zones.
  - `test/world/open.test.js` (6 tests): the pin against the committed pack; the held engine and the index; `openStart` never stored; `_open()` false on the rural road and on map worlds; tampered, missing or unreadable pack files blocking the load; configs.
  - `test/world/facade.test.js`: the `open` kind in `list()`.

### X.3 How it works

**The dummy road.** The engine builds and updates its road at the dummy pose as usual. The car never comes near it, so `vehicleIndex` stays at the spawn node (5), and the road never grows or regenerates after the start. Every 60 frames `source-open.js` hides what the engine draws round that road, wherever it has become visible again:

- the road container (its material stays in use for our streets);
- the near and far terrain grids;
- every child of the scene container except the weather.

Ten objects are hidden in all. A 24 km horizon plane in the base grass colour follows the car, snapped to 50 m, 5 cm below the road.

**Physics.** Away from its near cells, the engine's `testGround` answers with the heightmap height (50 m on the `flat` profile) and grass grip. The *open ground* patch keeps that height and asks `_openGround(x, z)`:

| Code | Where | Grip | Engine's `onRoad` |
| --- | --- | --- | --- |
| 0 | On a carriageway | Road (`Wt`) | Set |
| 1 | The 0.4 m verge band beside one (the engine's own band width) | Verge (`Et`) | Unchanged |
| 2 | The ground | Grass, as before | Unchanged |

`owGround` measures exact distances to the street segments in the car's 8 m grid cell. A street's half-width comes from its lanes, as the map scenery draws side streets.

The *open pose* patch makes every `setPose` ask `_openPose`. The first placement takes the start pose: the right-hand lane of the routable primary, secondary or tertiary street nearest the origin, mid-segment on a segment of at least 20 m, in its legal direction. For Ingolstadt that is edge `e816133986_0` at (−53.4, −392.5). Later placements (Reset, vehicle change) take the nearest street within 25, 100, 400 or 2,000 m, in its outer lane and in the legal direction nearest the car's heading.

**Tiles.** The pack is cut into 250 m tiles, 322 of them with content.

- **Streets:** a street's resampled centre line is cut where its segments' midpoints change tile. Each piece runs on to the next tile's first point, and its end sections use the neighbouring points, so pieces meet edge to edge across tile borders.
- **Buildings:** each building goes to the tile holding its centroid, planned as in the map scenery (`mkBuildingForm`, urban profile, facade atlas). There is no clearance cut, so every building stands where OpenStreetMap puts it.
- **Ground:** a 128 px canvas per tile (about 2 m per pixel), painted with the land use colours largest zone first and water last.
- **Ribbons:** street ribbons use the engine's road material and lie 1 cm higher per class rank, so the more important street is drawn on top at a junction. Lane markings are drawn only where the map scenery marks side streets: one-way streets, or streets with the same number of lanes each way.

**Streaming.** The car's tile and the two rings round it (5 × 5 tiles) are always wanted. Tiles of ring 3 are wanted too if they lie within ±60° of the heading.

- **Order:** distance to the car, minus half the distance ahead, so tiles ahead come first.
- **Dropping:** built tiles are kept up to three tiles away and dropped beyond.
- **Budget:** each frame the layer works through items (a ground, a building or a ribbon piece) against `SC_MAP_BUDGET_MS`. A tile becomes three meshes: ground, streets and buildings.

**Localisation.** Each frame `owLocate` finds the street under the car, or the nearest within 25 m. Where carriageways overlap, the higher class wins, then the street the car was already on, so the car keeps its street through a junction. It reports the edge, name, direction of travel, wrong way, lateral offset, lane, lane offset and speed limit. This took 0.09 ms per frame. The car also gets its tile, whether it is inside the town (the pack's box inset by 100 m) and the metres driven.

**Guards.**

- The autopilot cannot switch on, and the stored preference is kept for other worlds.
- The traffic tick returns at once.
- The far-grid "edge of the world" achievement is off, since the car is always far from the dummy road's grid.
- The metrics take the lane offset from `_openLane`.

### X.4 Water

The Ingolstadt pack has 10 water zones: the Danube (0.25 km² inside the town box) and 9 ponds. In the open world they are painted blue on the tile ground, so the river shows where it runs. They are not yet a surface. The ground stays level, the car can drive across water on grass grip, and the three bridges (`bridge=true` edges) are flat ribbons at ground level. Tunnels are left out of the streets. Route mode still has no water. Both modes get real water and bridges in WP23.

### X.5 Acceptance

**Measurement setup:**

- **Baseline:** route mode on the autopilot, `?map=ingolstadt-01@2026.12`: 2.84 km in 243 s, 11,420 frames.
- **Open world:** an automated driver took random allowed turns inside the town: 10.03 km in 1,329 s and 77,656 frames, with 52 turns, 5 U-turns at dead ends and 0 times stuck. Its cross-track error was p50 0.27 m, p95 4.24 m and at most 26.95 m (at junction corners).
- **Environment:** both drives ran in the same hidden page, pumped as in X.9. CPU per frame is the pump's time per frame.

| Check | Target | Route (baseline) | Open world | Result |
| --- | --- | --- | --- | --- |
| Errors | 0 NaN, 0 console errors | — | 0 throws after the fix (X.6). Car pose always finite, `vehicleIndex` 5 throughout, 0 steer errors. Console: only the 404 that predates this work (W.6) | Pass after one fix |
| On the street | `onRoad` on ≥ 95% of frames | 100% | 94.7% (on a street by `owGround`: 92.0%). 100% on the 87.5% of frames within 1 m of a lane centre | Not met: junction corners (WP21) |
| Tile crossings: layer | ≤ 4 ms per frame | Max 28.5 ms | Usually ≤ 2.9 ms; one frame 37.8 ms (one building, 36.5 ms). In all: 420 tile builds and 422 grounds (0.8 ms each), 3.55 s of layer work, warm-up 353 ms | Not met for one item (WP26) |
| Tile crossings: frame | p99 ≤ baseline + 2 ms | CPU per frame p50 6.4, p95 21.4, p99 80.1 ms | p50 3.9, p95 8.1, p99 13.9 ms | Pass |
| Tile crossings: long tasks | 0 over 50 ms | 93 in 243 s (0.38 per s), longest 1,156 ms | 120 in 1,329 s (0.09 per s), longest 1,282 ms | Not met in either mode: the hidden page (X.9) |
| Loading ahead | Every tile ahead ready ≥ 250 m before the car reaches it | — | 64 tile entries, 0 into an unbuilt tile, 0 tiles finished less than 250 m ahead; the nearest finished 931 m ahead | Pass |
| Render budget | Draw calls ≤ baseline + 40 (162), triangles ≤ 823k | Calls p50 109, max 122; triangles p50 514k, max 731k | Calls p50 68, max 144; triangles p50 42k, max 99k | Pass |
| Memory | Heap growth ≤ 50 MB over 10 km, tiles disposed | +17.6 MB over 2.8 km | +31.3 MB over 10 km (111.9 → 143.2 MB, peak 153.2); 371 tiles disposed | Pass |
| Load time | ≤ route mode + 1 s | 7.1 s | 6.0 s and 6.8 s. Pack checked in 115-781 ms, indexed in 59-203 ms | Pass |
| Regression gates | Unchanged | — | Rural `content.map.check('synth-town-01', '2026.11')` passes. The Ingolstadt map world is unchanged (`state().map`, node checks). `test:world` 310 pass, `test:content` 47, `test:build` 6, `world:check` clean | Pass |

**Index of the Ingolstadt pack:** 2,800 streets (8,139 segments, 165.7 km), 5,828 buildings, 418 land use zones (10 of them water), 322 tiles and 55,025 grid cells.

### X.6 Found and fixed

- **Heightmap cache crash.**
  - **Cause:** the engine's heightmap (`wi`) caches cell (0, 0) in its constructor without an access record. When the cache overflows, `clearCache` reads `cacheAccess['0']` and throws.
  - **Why only now:** every other world starts near the origin, visits cell 0 and so creates the record. The dummy road, 25 km away, never visits cell 0, and the open world threw within a minute of driving.
  - **Fix:** the *Heightmap cache access guard* patch creates the missing record. It does nothing wherever the engine did not throw before. The rural pin passes, and `test:build` reproduces the bundle.
- **Warm-up ended early.** An open world wants no tiles until the car is placed, so the layer finished its warm-up (40 ms budget) with nothing built. It now stays warm until its first tiles are up.

### X.7 Changes from the plan

- **Ground lookup:** no per-tile 0.5 m raster with an LRU cache. `owGround` measures exact distances to the segments in an 8 m grid cell, and is cheap enough.
- **Verge band:** 0.4 m, the engine's own band width, instead of 2 m.
- **`testHeight`:** not patched. The `flat` profile answers 50 m everywhere off the near cells, and the near cells stay with the dummy road. A height seam comes with the water banks (WP23).
- **Street lift:** 1 cm per class rank, instead of the planned 2 mm.
- **Build order:** distance less half the distance ahead (`owWanted`), instead of distance to a point 250 m or 20 s ahead. The speed is passed but not used.
- **No tile parts:** tiles are not split into parts of at most 64 buildings. The layer already spreads a tile over frames item by item, and only a single heavy item breaks the budget (X.5).
- **Localisation grid:** 8 m cells instead of 16 m.
- **Metrics:** the lane offset comes from the facade instead of being NaN.
- **Extra guard:** the "edge of the world" achievement is off.
- **Test driver:** it drove through `PromptDriveBridge.inputOverride` instead of synthetic arrow keys (X.9).
- **Manual drive:** the planned few minutes of driving by hand did not happen (X.8).

### X.8 Not verified, known limits

**Not verified:**

- Nobody drove the open world by hand, so the feel of the streets is unchecked.
- The hidden engine's own cost was not isolated, and GPU time was not measured. Frame times come from a hidden, pumped page.
- Night, weather and the other skins were not checked in an open world.
- Only Ingolstadt (right-hand traffic) ran in the browser. `fixture-town` was indexed in Node only.

**Known limits** (WP21-WP26 address them):

- **Streets:** junction corners are grass, and there are no sidewalks or kerbs. Lane markings appear only on one-way streets and streets with the same number of lanes each way.
- **Edges:** buildings are not solid. The car can leave the town and drive on the horizon plane for ever.
- **Water:** flat, drivable ground. Bridges are flat, and tunnels are missing.
- **API:** no autopilot, traffic, odometer or saved progress. `world.position()` and content follow the dummy road. The API's `world.road()`, `toLocal` and `toWgs84` answer `no_geo`, because they ask `map()`. `world.info()` carries no `open` key, only `live.open`. `health()` does not report a failed pack, though the `worldError` event fires.
- **Apps:** the nav and map apps show the dummy road.
- **Layer cost:** one building item takes 36.5 ms.

### X.9 Harness notes

- **Hidden pane:** the Browser pane was hidden. An occluded window throttles `requestAnimationFrame` to 1 Hz, and a hidden page throttles `setTimeout` chains to about one a minute.
  - A temporary copy of `index.html` (`zz-test.html`, deleted afterwards) pumped `requestAnimationFrame` from a Worker ticker, at about 65 frames per second while hidden.
  - Open it as `/zz-test?…`: `npx serve` drops the query when it redirects `.html`.
  - The long tasks in X.5 come from this page in both modes.
- **Driver input:** synthetic keys steer too slowly. The keyboard path is a first-order lag (`inputs.steer = steer·(1−a) + steerInput·maxSteer·a`), slow at speed, and a plain driver on it swung up to 37 m off its line. The driver therefore set `PromptDriveBridge.inputOverride` with a lead compensator on the measured steer (`E.steer`, + to the left, at most 0.68 rad). A synthetic `KeyR` stalled the pump, so the drive ran without resets. WP24's autopilot should steer through the engine's autopilot target, not keys.
- **Counters:** draw calls and triangles were counted by wrapping the WebGL draw calls.
- **Cleanup:** afterwards `localStorage` was restored to its 37 baseline keys, removing `pd-world-config`, `has-autodrive`, `no_prompt_fps` and the map's progress key, and restoring the seed and camera mode.

## Appendix Y — WP21 results (open core)

WP20 showed that the car can drive every street of a pack. WP21 makes that a
complete drive: paved junctions, sidewalks, lane markings by OpenStreetMap
lanes, an odometer and a saved pose, a wrong-way warning, the API on the
network, a pack choice in the panel and a start picked in the world viewer.

### Y.1 Summary

**WP21 is done.** The open world is now a complete drive. Junctions are paved. Sidewalks run where buildings stand. Every marked street carries its OpenStreetMap lanes. The odometer counts the metres driven, a reload resumes where the car was, and one-way streets warn a driver going the wrong way. The API, the metrics, the panel and the world viewer work on the network instead of the dummy road.

- **On a street.** Over 10.11 km, an automated driver turning at 53 junctions stayed on a carriageway or junction pad on 99.3% of frames (target 99%). The car was on road grip on 99.6%. On the 97.3% of frames within 1 m of its path, it was on a street on 99.9%. Most misses were where Esplanade narrows, at two U-turns in dead ends and at a few kerbs of 3 m streets (Y.10).
- **Position.** `world.position()` agreed with `owLocate` on all 4,510 samples: same edge, lateral offset equal to the millimetre (target 5 cm).
- **Saved pose.** A reload restored the saved pose exactly (0 m, 0 rad; target 1 m), after one fix (Y.8).
- **Odometer.** 10,109.3 m against 10,109 m driven (0.003%; target 1%).
- **Failed pack.** `health()` reports `engine: 'error'` with *Open world not loaded*.
- **Regression gates.** The rural pin and the Ingolstadt map world are unchanged, and the test suites pass (Y.7).

### Y.2 Junction pads

`owJunctions` (`packages/world-plan/src/open/tiles.js`) paves every vertex
where two or more streets end. Two streets that run on straight (at least
160° apart) at half-widths within 0.5 m of each other share no pad: their
ribbons simply meet (a *join*).

- **Ends.** Each street end at the vertex is taken as straight from the
  vertex: first aimed at its point 6 m along (or half its length), then at
  its point at the setback that gives, and the corners are fitted again. The
  ends are sorted counter-clockwise.
- **Corners** between neighbouring ends:

| Kind | When | Outline |
| --- | --- | --- |
| `arc` | The street edges meet ahead of the vertex | A kerb return: radius 6 m, 3 m with a service street, its tangent at most 12 m along either street; smaller where a street is short |
| `sharp` | The return would be under 1 m | The edges' meeting point |
| `reflex` | The outside of a bend (more than 180° between the ends) | The two cross-sections' outer points, joined behind the vertex |
| `chord` | A straight side (within 5° of 180°), a taper, or a meeting point too far away | A straight line |
| `fork` | Two ends within 5°, or within 30° with a far meeting point | None: the outline skips from one end to the other |

- **Setback.** Each end reaches as far along its street as its two corners
  need, at least 1 m, at most 25 m or half the street.
- **Outline.** Each end's cross-section at its setback, then the corner to
  the next end. The pad is one plain piece (a fan from the vertex) in the
  road material, without markings, 2.5 cm above the ribbons.
- **Ribbons.** Each street's ribbon is trimmed to its pads. Its arc length
  starts at the setback, so dashes run on, and its first and last
  cross-sections are the pads', so ribbon and pad meet exactly.

Ingolstadt has 1,573 pads and 71 joins:

- **Ends per pad:** 2 (bends) 92, 3: 1,265, 4: 202, 5: 11, 6: 3.
- **Corners:** 3,143 kerb returns (1,174 at 6 m, 1,635 at 3 m, 334 smaller),
  203 sharp, 118 outsides of bends, 1,337 straight sides and 59 forks.
- **Setbacks:** p50 5.9 m, p95 16.1 m, at most 25 m. 144 short streets lie
  wholly inside their pads.
- **Outlines:** 98.5% are simple polygons. The 24 others are short streets
  and forks; the fan from the vertex still paves them.
- **Fit:** before `owTile` joins them, ribbon ends and pad cross-sections
  differ by p99 0.16 m.

### Y.3 Sidewalks and kerbs

- **Where.** Streets of the walk classes (`MK_STREET_WALKS`: primary to
  residential and living streets, links included) get a 2 m sidewalk
  (`MK_LIMITS.sideWalk`) on each side where a building's centroid stands
  within 40 m on that side.
- **Shape.** A sidewalk runs along its street from one kerb return to the
  next, or from the pad's setback where the corner is not a return. It goes
  round each kerb return (from the return out 2 m), along a straight side and
  round the outside of a bend. Sections on another carriageway (its
  half-width plus 0.3 m) or on a pad are cut, and pieces under 2 m dropped.
- **Count.** 3,649 sidewalks, 153.6 km: 2,211 along streets, 926 round kerb
  returns, 466 straight sides and 46 outsides of bends.
- **Kerb.** 10 cm (`MK_LIMITS.sideKerb`), drawn by `mkWalkArrays` as in map
  worlds. `owGround` answers 3 on a sidewalk; a carriageway or a pad wins
  over it, and it wins over the verge band. The *open ground* patch then
  raises the contact height by `_openKerb` (0.1 m), with road grip.

### Y.4 Lane markings

`owDividerRatio(s)` is −1 on a one-way street, else `(lanesB − lanesF) /
total`. `mkStreetArrays` reads it as `st.dratio`, and the road shader then
puts `lanesB` lanes on the oncoming side. Map worlds pass no `dratio` and
draw as before. Every street of a marked class is now marked, 750 of the
2,800: 393 one-way, 68 asymmetric (such as two lanes one way and one the
other) and the rest symmetric. WP20 marked only one-way and symmetric
streets.

### Y.5 Odometer, saved pose, wrong way

- **Odometer.** The facade adds up how far the car moves each frame (a jump
  of 20 m or more, a Reset, is not driven), on top of the saved metres. The
  patch *WorldRoads open odometer and wrong way* writes it to the HUD
  distance (`Bh.dist`) every frame, instead of the dummy road's node count.
- **Saved pose.** `localStorage['pd-open-pose:<pack>']` holds `{ v: 1, x,
  z, h, metres }`. It is written at most every 2 s while the car is within
  25 m of a street, and when the page hides. At boot the start is
  `&openStart=` if given, else the saved pose if a street is within 25 m of
  it, else the pack's start; `open().start.source` says which (`query`,
  `saved`, `pack`). `openForget()` removes the key and stops saving for the
  page; the panel's *Forget position* calls it.
- **Wrong way.** On a one-way street, the warning comes on when the heading
  is more than 2 rad from the legal direction at over 2 m/s on the street's
  own carriageway, between its pads, and goes off within 1.4 rad (the
  engine's own thresholds on its road). It never comes on in a junction pad
  (Y.8). The patch shows the engine's U-turn sign and sends its
  `wrongWay` update; the facade emits `wrongWay` with the edge.

### Y.6 API, metrics, panel, viewer

- **API** (`src/api/PromptDriveApi.js`):
  - `world.position()`: `node`, `t`, `s` null; `edge`, `lateral`, `street`,
    `ground`, `odometer`, `wrongWay`, `inside` and the WGS84 position, from
    `WorldRoads.locate`, the same lookup the facade runs each frame.
  - `world.road()`: the car's street. `road({ x, z, heading })`: the street
    at any point. A node number answers `bad_value`.
  - `toLocal` / `toWgs84` on the pack's projection; `not_ready` while it
    loads, `no_geo` after a failure.
  - Telemetry `road`: the street under the car (edge, name, limit, class,
    direction, lane, lateral, ground, odometer).
  - `world.info().open`; `health()` reports a failed pack (`engine:
    'error'`, *Open world not loaded*), and `worldError` fires at boot if
    the check failed before the API loaded.
- **Metrics.** The lane offset comes from `_openLane` (WP20); the node index
  is now `null` rather than the dummy road's.
- **Panel.** A *Pack* row lists every pinned pack, the header line shows the
  load state, and *Forget position* drops the saved pose.
- **World viewer.** On a pack the build pins as an open world, an *Open
  world* group: *Pick start on map* (key O) snaps a click to the nearest
  street's lane in its legal direction (`owSnapPose`), *Other way* turns it
  round, and *Drive the open world* opens `./?world=open:<pack>` with
  `&openStart=x,z,h`. Without a start the game resumes where it was. The
  live car is drawn on an open world too.

### Y.7 Acceptance

**Measurement setup.** Run 6: the automated driver (v6, Y.11) drove 10.11 km in 2,239 s and 135,310 frames from the pack's start, with the odometer at 0. It turned at 53 junctions, filleting 62 corners, made 2 U-turns at dead ends and was never stuck. Its cross-track error was p50 0.10 m, p95 0.68 m and at most 8.9 m.

| Check | Target | Result | Verdict |
| --- | --- | --- | --- |
| On a street | ≥ 99% of frames over 10 km, turning at every junction | 99.3% on a carriageway or pad; on road grip 99.6%. Within 1 m of its path (97.3% of frames): 99.9% on a street, 100% on road grip. Misses: Esplanade's narrowing near 1.2 km, the two U-turns, a few kerb touches on 3 m streets (Y.10) | Pass |
| Position | `world.position()` within 5 cm of `owLocate` | 4,510 samples: lateral difference at most 0.000 m, 0 edge mismatches, 0 disagreements on whether a street is in reach | Pass |
| Saved pose | A reload restores it within 1 m | A pose 1.8 m off its lane's centre came back exactly (0 m, 0 rad), after the fix in Y.8. After run 6, a reload resumed at the same pose and heading, with the odometer at 10,109.6 m and `start.source` `'saved'` | Pass |
| Odometer | Within 1% of the metres driven | 10,109.3 m against 10,109 m (0.003%) | Pass |
| Wrong way | Warning on one-ways | Driving against Kupferstraße on its ribbon at 4.2 m/s: `car.wrongWay` and the engine's `ego.wrongWay` true, the HUD's U-turn sign, the facade's `wrongWay` event with the edge and the API's `wrongWay` event. Run 6 also warned on 119 frames in junction pads, wrongly: fixed (Y.8) | Pass after one fix |
| Failed pack | `health()` reports `engine: 'error'` | With `areas.json` answering 404: `engine: 'error'`, *Open world not loaded*, `world.kind` `'load'`, code `fetch_failed`, file `areas.json`. `open().state` `'failed'`, `toLocal` → `no_geo`, and the overlay names the open world | Pass |
| Rural pin | `content.map.check('synth-town-01', '2026.11')` passes | Seed `b4e6eba7` (set by `content.map.apply`), no world: `{ ok: true }` | Pass |
| Map world | The Ingolstadt map world is unchanged | `content.map.check('ingolstadt-01', '2026.12')` → `{ ok: true }`. `state().violations` 0, and `state().map` as pinned: 768 of 774 buildings, 402 street pieces, 354 walks, 66 mouths, 78 corners (24 returned, 54 square, 13 of them paved). `world:check` rebuilds the chain byte for byte | Pass |
| Test suites | Pass | `test:world` 321 pass (WP20: 310), `test:content` 47, `test:build` 6. `world:check`: 2 worlds and 2 maps rebuilt, all identical | Pass |

**Cost, for comparison with X.5** (WP21 sets no target): CPU per frame p50 4.3, p95 7.3, p99 13.3 ms. Draw calls at most 154, triangles at most 216k. Heap 149 → 187 MB (+38 MB over 10 km, peak 227). The layer's slowest frame took 70 ms (X.5: 37.8 ms; Y.10). 430 long tasks over 50 ms, from the hidden page (X.9). The car entered 53 tiles, none unbuilt; the nearest had been finished 930 m ahead.

### Y.8 Found and fixed

- **The saved pose moved to its lane's centre.** The engine places the car
  twice while it starts, the second time where the first put it. The second
  placement was taken as a Reset and snapped to the nearest lane: a saved
  pose 1.8 m off its lane's centre came back 1.8 m away, turned 0.32 rad.
  A placement within 1 m of the start pose before the car has driven 1 m now
  keeps the start pose; a reload then restored the pose exactly (0 m,
  0 rad). The same applied to `&openStart=`.
- **Wrong way in junction pads.** In a pad the lookup answers the street of
  the highest class rank; the street the car came from or turns into wins
  only a tie. A car turning in a pad near the mouth of a one-way street of
  higher rank was therefore found on that street, heading against it, and
  warned: run 6 warned on 119 frames, all in pads. The warning now comes on
  only on the street's own ribbon (`openOnRibbon`), and once on it still
  goes off only within 1.4 rad. A replay in Node of 1,911 legal turns
  through every pad with a one-way end (each street's lane for 30 m either
  side, a smoothed corner, the facade's lookup and rule) warned in 239 turns
  and on 7,146 frames before, and in 2 turns and on 82 frames after: both
  hairpins at the fork of Von-der-Tann-Straße's two carriageways, where the
  replayed path runs onto the other carriageway against its direction. A
  facade test covers a pad and the ribbon behind it, and in the browser the
  warning still came on along Kupferstraße.
- **The failure overlay named a map world.** A failed open-world pack
  showed *This map world could not be loaded*; it now names the open world.
- **A missing listener set.** The facade emitted `wrongWay` without a
  listener set for it, which would have thrown in the frame update; the
  facade tests caught it.

### Y.9 Changes from the plan

- `source-open.js` did not change. Pads and sidewalks are records in a
  tile's street list, which the layer already draws: pads as plain pieces,
  sidewalks with `mkWalkArrays` and the record's kerb height.
- The kerb height is a raised contact height on the sidewalk. There is no
  kerb face in the physics: the wheel steps up 10 cm at once.
- No new telemetry field for wrong way: the engine's own `ego.wrongWay` and
  its `wrongWay` event now work in open worlds.

### Y.10 Not verified, known limits

**Not verified:**

- Nobody drove the open world by hand.
- Night, weather and the other skins were not checked.
- The layer's slowest frame grew from 37.8 ms (X.5) to 70 ms. Tiles now
  carry pads and sidewalks, but the slow item was not identified.

**Known limits:**

- Junctions have no stop lines or crossings, and pads have no markings.
- In a pad, `world.position()`, telemetry `road` and the facade's
  `edge` name the street of the highest class rank, not always the one
  the car is turning into, until the car reaches a ribbon.
- Where a street narrows at a vertex without a lane shift in OSM, the pad
  tapers over a few metres (Esplanade: 12 m to 6 m in 5.7 m). A car keeping
  the wide street's outer lane leaves the carriageway there; run 6 did.
- Dead ends have no turning area. On streets 5.6 m wide or less a U-turn
  crosses the verge or the sidewalk.
- Many residential carriageways are 3 m wide (OSM gives one lane and no
  width), narrower than a car and its margin; the driver touched their
  kerbs a few times at 4 m/s.
- Sidewalks follow building proximity, not OSM sidewalk tags; footways are
  not drawn.
- The 24 non-simple pad outlines are paved by their fans, which may overlap
  a neighbouring ribbon.
- WP22-WP26 remain: solid buildings and a town edge, water and bridges, the
  autopilot, traffic and content, scale.

### Y.11 Harness notes

- **Page.** The same pumped page as X.9 (`zz-test.html`, opened as `/zz-test?…`, deleted afterwards) ran every drive, with the Browser pane hidden.
- **Measure.** *On a street* means `owGround` code 0 (a carriageway or a junction pad) at the car's position on every frame. A sidewalk (code 3) or the verge band (code 1) counts as off.
- **Driver.** WP20's driver, steering through `PromptDriveBridge.inputOverride`, was revised five times between runs. Each revision fixed the driver, not the world:

| Version | Change | Why |
| --- | --- | --- |
| v2 | Turns of at most 100° where the junction offers one. Prefers edges that lead on. Slower, on a shorter look-ahead, in sharp corners | Run 1 (WP20's driver) left the street in hairpin turns and U-turns |
| v3 | Target speed: the slowest corner speed within 60 m (1.3 m/s² lateral), each reachable braking at 1.5 m/s² | Run 2 braked too late into sharp corners |
| v4 | Projects the car only onto the next 8 m of its path. An edge counts as leading on only if a walk of three edges continues from it without turning back | Run 3 (4.8 km, 97.4% on a street) lost most of its misses to loops. After a U-turn planned at a dead end, the return leg ran a lane's width from the outbound one. The car's projection jumped onto it, and the car turned round at full lock across open ground: twice at the junction of Mauthstraße and Hallstraße |
| v5 | At most 4 m/s on carriageways narrower than 4.4 m. Corners at 1.0 m/s² lateral. A floor of 2 m/s | Run 4 (4.8 km, 97.9%) mounted the kerb on the outside of turns into 3 m one-way streets at 4-7 m/s: 35 of its 62 sampled misses were on their sidewalks. Within 1 m of its path it was on a street on 99.7% of frames |
| v6 | Junction fillets: where the path turns by 17-150°, the corner becomes a quadratic Bézier from t before it to t after it, t = 6 m · tan(turn / 2) (the kerb return's radius), at most 8 m and half of either edge. U-turns keep their corner | Run 5 (3.7 km, 98.7%) still left the street turning into 3 m streets, slower or not. Its path turned at the junction's centre point, so a left turn into a narrow street, such as Münzbergstraße, carried the car a turning radius past it, onto the far sidewalk. Within 1 m of its path it was on a street on 99.8% of frames |

- **Runs 1-5** were stopped once their misses were understood. Run 6 is the acceptance run. Runs 3-5 already passed the position check (1,692, 1,767 and 1,624 samples, lateral difference 0, no mismatch) and the odometer check (4,820.8 m against 4,821 m; 4,817.1 against 4,817; 3,710.5 against 3,710).
- **Position check.** Every 30 frames, `PromptDrive.world.position()` was compared with `owLocate` on an index built in the page from the decoded pack.
- **Tiles ahead.** Each time the car entered a tile, the log recorded whether the tile was built and how far ahead of the car it had been finished.
- **The pane closed once** during run 4. The run was restarted from the pack's start with the saved pose removed.
- **Spot checks** after the drive started from a pose given by `&openStart=`: the reload, the wrong-way warning on a one-way street's ribbon, a four-way pad and an asymmetric street. The failed pack was a fetch stub in the page that answered 404 for `areas.json` (`&failpack=1`).
- **Cleanup.** Afterwards `localStorage` was restored to its 35 baseline keys, removing `pd-open-pose:*`, `pd-world-config`, the rural progress key and the other keys the drives added, and restoring the seed.

## Appendix Z — WP22 results (edges and collisions)

WP21 left the car free to drive through buildings and out of the town. WP22
makes buildings solid and closes the town with a barrier, using the engine's
own wall contact, the one its guardrails use.

### Z.1 Summary

**WP22 is done, with a shorter acceptance run than planned.**

- **Inside a footprint / outside the town.** Over 2.32 km and 124 hits (106 on buildings, 18 at the town edge), the car's body was never inside a solid footprint and never outside the town box. It was checked at 12 points of its outline on every frame. The target was 10 km; the run was stopped at 2.32 km (Z.6).
- **Cost.** Wall lookups took p50 0.0 ms, p95 0.2 ms, p99 0.2 ms and at most 1.7 ms per frame (target 2 ms). In Node, one `owWall` call takes about 1.9 µs.
- **Response.** The engine's own `collideWallEdge` pushes the wheel back and damps the motion along the wall, as on its road. No hit sped the car up by more than 4 m/s in one frame, except once while reversing (2.0 → 7.3 m/s). Leaving a wall, the driver was back at about 5 m/s, the pace its throttle gives. No direct comparison with a highway guardrail was made (Z.6).
- **Tests.** `test:world`, `test:content`, `test:build`, `world:check` and the world-plan package pass. The rural path's patches are unchanged: the only new code there is the `wSolid` guard (Z.4).

### Z.2 Walls in the tile index

`owIndex` marks every building:

- **Open by kind:** roofs and carports (`OW_OPEN_KINDS`).
- **Open by street:** if a carriageway sample (every 1 m, at the centre and at ±0.9 of the half-width) lies more than `openDepth` (1 m) inside it (`owOpenBuildings`). These are passages and overhangs that OSM draws over a street.
- **Solid:** every other building.

Ingolstadt has 5,752 solid buildings and 76 open ones (36 by kind, 40 by street). 727 carriageway samples lie less than 1 m inside a solid building: OSM outlines that touch the street.

`owWall(index, x, z)` returns the nearest wall within `wallReach` (4 m), or `null`:

- **Buildings:** found through an 8 m grid of the solid buildings' boxes. The result is `{ id, building, d, nx, nz }`: `d` is signed, + outside the building; the normal points outward.
- **The town edge:** the town box itself, `id` `OW_EDGE_WALL` (−1), `d` + inside the town.

Each tile that the box crosses carries the edge barrier: a record `cls: 'edge'`, 0.5 m wide and 0.9 m high, drawn by `mkWalkArrays` just outside the box. It runs 11.2 km in 44 tiles. `OPEN_VERSION` is 3.

### Z.3 The engine's wall contact

The ground seam (`WR_openGround`) calls `_openWall` for every wheel before it reads the ground. It fills the engine's wall fields:

- `w`, `wi` (the wall id), `wd` (signed penetration, < 0 on the allowed side), `ws` and `wn` (the push direction);
- `wSolid`, which patch `WorldRoads open walls solid` treats as a wall even with the Barriers option off.

The engine then does what it does at its own walls.

Three facts about the engine shaped `_openWall`:

- **The car's position is the middle of the rear axle**, not the body's centre. The first version measured the body from the wrong point, and the car stopped 1-3 m short of walls.
- **Each wheel answers for its own quarter of the body**: the front or rear half, on its side, with 0.8 m of overhang and 0.2 m beside the wheel. An earlier version measured the whole body from every wheel. A front corner touching a wall then pushed a rear wheel, and the car spun up: 6.7 → 20.7 m/s and 6.8 → 33.3 m/s in two hits.
- **The engine fixes a wheel's side of a wall the first time it sees it.** It also adds a 0.2 m hysteresis, as at its own walls. A wall new to a wheel is therefore always handed over on the allowed side, even when the body is already in it. A wheel the engine holds on the far side gets the wall again under a second id (`+10000000`), so the next step pushes it out.

A push is capped at 0.5 m per step (`OPEN_WALL_STEP`).

### Z.4 The wall end

The engine treats two wheels on one wall that disagree about its side as the
end of a wall. It swaps the wheel's position with its previous one and
subtracts 0.8 of its velocity, which throws the wheel back 1.8 times as
fast. On the rural road that happens once, at a wall's start.

In one run (2× speed) this fired 187 times on our walls. The car went from
10.6 m/s to 500 m/s in one frame and on to over 6,000 m/s. The trigger was
not captured in another 3.8 km.

Patch `WorldRoads open walls have no ends` skips the wall end when the
wheel's current wall is an open world's (`groundState.wSolid`). Our walls are
closed outlines with one allowed side, and the facade hands a wheel on the
far side back itself. The final run counted 0 wall-end calls on our walls.

### Z.5 The final run

| Measure | Result |
| --- | --- |
| Distance | 2.32 km in 23,722 frames, physics at 2× speed (steps of about 33 ms) |
| Hits | 124: 106 on buildings, 18 at the town edge (the driver's count) |
| Wall reports | 125,750 wheel steps near a wall: 10,776 in contact, 35,559 at the town edge |
| Body in a footprint | 0 frames |
| Car outside the town | 0 frames |
| Stuck, errors | 0, 0 |
| Wall lookup per frame | p50 0.0, p95 0.2, p99 0.2, max 1.7 ms |
| Speed jumps over 4 m/s in a frame | 1 (2.0 → 7.3 m/s, reversing) |

Before the fixes, the same driver ran with the whole-body measure for 600 m.
It had 23 hits, one frame 0.022 m inside a footprint, and the two spin-ups of
Z.3.

### Z.6 Not verified, known limits

**Verified by hand (by the user, after this appendix):** the 10 km run
and the comparison with a highway guardrail hit. The automated run had
been stopped at 2.32 km at the user's word, after an earlier 3.8 km run
(before the wall-end patch) that also had 0 frames inside. The blow-up of
Z.4 was seen once in about 10 km of driving altogether.

**Not verified:**

- Nobody drove into a wall by hand, and no screenshots of the barrier
  were taken.
- The browser's `indexMs` read 809 ms once, against 59-203 ms in WP20.
  The open-street pass adds about 70 ms in Node; the rest was not traced.

**Known limits:**

- Walls are tested at the wheels: each wheel sees only its nearest wall
  within 4 m. A body corner between two buildings can meet the one its
  wheel does not see; the 2.32 km run had none.
- Walls have no height: the car meets a footprint at any ground height,
  and a roof or carport not at all.
- Dead ends at the pack border are closed by the town edge, which is
  inset from the pack box; streets beyond it are cut, not capped.

### Z.7 Harness notes

- **Page.** The same pumped page as X.9 and Y.11 (`zz-test.html`, deleted afterwards), with the Browser pane hidden, and the ticker's `playSpeed` 2 for the final run.
- **Driver.** It steers through `PromptDriveBridge.inputOverride`. It aims at a point on a solid building's wall 12-70 m away, or every sixth time at the town edge, and drives there at 4-16 m/s. After a hit it keeps pushing at 0.6 throttle for 45 frames, then reverses with full lock for 50-100 frames. The driver's own body check first had the same rear-axle mistake as the facade and was fixed before the final run.
- **Cleanup.** `localStorage` was restored to its 35 baseline keys, removing `pd-world-config`, `pd-open-pose:*` and three keys the page added.

## Appendix AA — WP23 results (water and bridges)

The open world now has water and bridges. Water zones lie 2.5 m below the ground behind quay walls, drawn in the engine's own sea material. Their shores are walls. Bridges over water get a deck, piers and a parapet either side. Tunnels are drivable streets with a portal frame at each mouth. Map worlds get water too: their terrain is carved under water zones, the water is drawn at the water line, and a route over a bridge gets the engine's bridge (AA.6).

### AA.1 Summary

| Check | Result |
| --- | --- |
| The Danube reads as water from the road | Yes, from the bridges and from the bank streets beside it. The surface carries the engine's waves, sky reflection and sun highlights. Quay walls drop from the ground to below the surface. From 200 m away at street level the sunken water is hidden by the flat ground in front of it |
| The three bridges are drivable with railings | Konrad-Adenauer-Brücke (crossed end to end at about 12 m/s), Schillerbrücke (one-way north, crossed end to end, 0 contacts) and Glacisbrücke (in the index and the unit tests; not driven). A deliberate swerve into the Konrad-Adenauer-Brücke parapet at 17 m/s slowed the car to 7 m/s and turned it back onto the carriageway. No wheel ever entered the water |
| No z-fighting at 200 m | None seen in screenshots along the river (looking 500 m upstream from a bridge) and on the bridges. The deck's top lies 3 cm below the ground and 6 cm below the street ribbon. The water lies 2.5 m below the ground |
| Pins | Unchanged: no pack, corridor or map chain was rebuilt (`world:check` all identical) |
| Rural path and map worlds | Main bundle unchanged. `content.map.check('synth-town-01', '2026.11')` passes. The Ingolstadt map world loads with `state().map.violations` 0 |
| Cost | `owIndex` 0.7 s in Node (about 0.1 s of it the water works). `owWall` about 2 µs a call. Frames while driving across the Schillerbrücke: p50 4.7 ms, p99 11.1 ms. A dry start gave p50 4.5 ms, p99 15.0 ms. Both pages showed 400-500 ms frames after warm-up in the hidden pane, with water or without (AA.5) |

### AA.2 Water in the tile index

- **Zones.** Each water zone's rings (outer and holes) are quay walls, cut into pieces of at most 20 m (`quayStep`) by the tile of their midpoint. Each piece carries its face's normal, toward the water. Ingolstadt has 15.1 km of quay.
- **Walls.** Every shore segment goes into a wall grid by the cells it reaches (`wallReach`, 4 m). `owWall` gives the nearest one, signed: + outside the water, − in it, with id `OW_WATER_WALL` (−100) less the zone's index and `water` set to the zone. A point on a bridge's span (its carriageway and 1 m beyond, `bridgeMargin`) gets no water wall. A point deep in the water, more than 4 m from every shore, gets none either: a car cannot get there.
- **Wet tiles.** A tile has water if a quay crosses it or its centre lies in the water: 51 of Ingolstadt's 322 tiles. A first version took every tile a water zone's box reaches: 29 of the first 33 tiles built round the Konrad-Adenauer-Brücke.

### AA.3 Bridges and tunnels

- **Spans.** A street with `bridge=true` is sampled every metre along its centre line. Its wet stretches (merged when less than 6 m apart) become spans, extended 2 m onto land at either end and clipped to the ribbon. Ingolstadt has four: the Schillerbrücke's two one-way carriageways (88 m and 89 m), the Konrad-Adenauer-Brücke (111 m) and the Glacisbrücke (97 m). The Theodor-Heuss-Brücke crosses no water in the pack, so it gets no span.
- **Parapets.** A parapet stands either side of a span: 0.3 m wide, 1 m high, 5 cm off the carriageway. It is drawn as a walk record of class `rail`. It is also a one-sided thin wall (id `OW_THIN_WALL`, −1,000,000, less its index), + on the street side. Behind it, more than 1 m (`thinBack`) or beyond its ends, it is no wall. Where a parapet would stand on another bridge's carriageway there is none: this leaves the median between the Schillerbrücke's two halves, which are 3.4 m apart, open. 6 parapets in all.
- **Deck and piers.** The deck is a slab under the ribbon, 0.1 m wider than the parapets, from 3 cm to 1.03 m below the ground. Piers stand every 30 m over the water (at least one), 1.6 m long and 80% of the carriageway wide, down to 1 m below the surface. 10 in all.
- **Tunnels.** A change from the plan. Ingolstadt's 19 tunnel edges are mostly short passages (2-35 m), and one is the Südliche Ringstraße. Closing them would cut routable streets, so tunnels are now streets: the car drives through, and the buildings a tunnel runs under become open. That gives 10 more open buildings, 5,742 solid. A portal frame stands where a tunnel meets a street that is no tunnel: two 0.8 m pillars beside the opening and a 1 m lintel, 4.5 m high. It is drawn only, with no wall. 37 portals. There is no roof or tunnel wall: the passage is open to the sky.
- **Stats.** `index.stats.waterWorks` = `{ spans: 4, spanM: 386, wetM: 370, rails: 6, decks: 4, piers: 10, portals: 37, quayKm: 15.114 }`. `OPEN_VERSION` is 4. Street counts changed with the tunnels: 2,819 streets, 101 joins, 1,580 pads.

### AA.4 Drawing

- **Ground.** A wet tile's ground canvas is 512 px (2 px a metre, against 128) with the water cut out (`destination-out`). The material is alpha-tested at 0.5.
- **Water.** One quad per wet tile, 2.5 m below the ground, in the engine's sea material `Zs`. It is taken from the hidden sea (`world.scene.sea.material`, recognised by its `camPos` uniform). The engine updates that material's camera, time and sky and sun colours every frame, even with the sea hidden. A `depth` attribute of −5 gives the shader's deep-water look. The source checks the material again every 60 frames and moves its quads to a new one if the engine replaces it. Without a sea material, a plain Lambert of the land use's water colour is used.
- **Works.** Quays, decks, piers and portals are one mesh per tile in the map layer's material (`mkWaterWorksArrays` in `mapkit/mesh.js`). Vertical faces carry `MK_WALL_GAIN`, as facades do. Without it the portals rendered almost black under the overhead sun.
- **Horizon.** It no longer writes depth. It is drawn first, so it never hides the water below the ground.
- **Layer.** `ground()` may return a list (ground, water, works). `build-buildings.js` keeps each as an extra mesh of the tile.

### AA.5 Not verified, known limits

**Not verified:**

- The Glacisbrücke was not driven. It was checked in the index and by the unit tests only.
- Night, rain and other weather on the water. The sea material follows the engine's sky and sun colours, but this was not looked at.
- A 10 km drive. The checks were short drives in the hidden pane. A 1.47 s frame came once just after warm-up on the water page. The dry page showed frames of 400-500 ms too, so these were not traced to the water.

**Known limits:**

- **Banks are vertical quays.** There is no sloped bank and no height seam (`_openHeight` was not needed). The ground stays at 50 m right up to the quay edge.
- **The cut-out is a raster.** The ground's hole is drawn at 0.5 m per pixel, so the ground overhangs or falls short of the quay line by up to half a metre.
- **Tunnels are open passages.** A tunnel has no roof and no walls. Where a tunnel runs under a building, the car passes through the building's mesh.
- **Parapets end with the span.** A car beside a parapet's end, within the span's 1 m margin, can stand up to 1 m over the water.
- **Route mode:** see AA.6.

### AA.6 Route-mode half (map worlds)

Map worlds draw their ground with the engine's terrain (the `flat` profile, 50 m). Their water is carved into that terrain a few metres deep, never below y = 0, so the engine's own water and bridging logic stays off.

| Check | Result |
| --- | --- |
| The Danube reads as water from the road | Yes. The check used a draft route over the Konrad-Adenauer-Brücke (`map:draft-7fdf9a60c990`, 83 nodes, built with `chain/chain.js` from vertices round the bridge). The river shows as a blue band from about 90 m before the bridge, and as open water between sloped banks beside the deck. On the pinned route the water is drawn (10 surfaces, 868 squares), but the route never comes within 144 m of deep water, so little of it is seen from the road |
| Bridges drivable with railings | On the draft route, nodes 26-37 get `node.bridge` and `wrDeck`, and the engine draws its own bridge side walls and supports there. The car crossed at about 11 m/s, on the deck at 49.9 m with `onRoad` true throughout. The pinned route crosses no bridge |
| No z-fighting at 200 m | None seen. The water lies 2.5 m below the ground, and the ground slopes down to it over 2.5 m |
| Pins | Unchanged. The carve is built at load from the pack and changes no file. `world:check` is identical for every pack and chain, `content.map.check('ingolstadt-01', '2026.12')` passes and `state().violations` stays 0 |
| Rural path | `content.map.check('synth-town-01', '2026.11')` passes. Every new seam asks `_carveOn()`, which is false off a map world |
| Cost | The carve builds in 200-300 ms in the page (10 zones, 535 blocks of 32 × 32 cells, 1.297 km² wet). A lookup is one block fetch and a bilinear read |

**Carve** (`packages/world-plan/src/water/carve.js`, `WC_` / `wc`, pure). `wcBuild(zones, { clip })` rasterises every water zone at 2 m into sparse 32 × 32 blocks of signed shore distance (+ in the water), clamped to the bank's reach. Each ring is filled by even-odd scanlines, and the exact distance is set within reach of every shore segment. Where zones overlap, the deeper value wins. `wcDepth(x, z)` turns the distance into a depth:

- 0 at a bank's width (2.5 m) outside the shore;
- the water line (2.5 m) on the shore;
- the bed (5 m) at a bank's width inside.

The game clips the carve to the pack's buildings and streets padded by 1.5 km (`WORLD_CARVE_REACH`): the Danube runs 25 km through the pack, and the far grid reaches about 1.5 km. `WC_VERSION` is 1. `carve.test.js` pins Ingolstadt's stats, checks that all 10 of the open world's bridge piers stand in water deeper than the water line, and allows at most 3 building centroids in the bed.

**Terrain seam.** `WR_carve` in `build-main.js` wraps the heightmap that the S4 patch creates, only when `WorldRoads._carveOn()` is true (a map world). The carve is 0 until the map has loaded.

- `getXZ` answers its height less the depth to the terrain's own calls, which pass two arguments.
- The midline, road, feeler and landing calls pass a third argument and keep the road's height.
- `getXZLayer` (curvature) always sees the carve.

**Bridges.** `WR_stamp` sets `node.bridge` and `node.wrDeck` on a node whose pack edge is `bridge=true` and whose ground is carved, either at its centre or one carriageway plus a bank to either side. The engine's `lerpHeight` keeps the ground under a road at road height, except under a bridge. There, the two `WorldRoads bridge deck` patches (near cells, far fields) take the lower of the terrain and the road, so the carved river shows under the deck. Kerbs, sidewalks and side streets are kept off the carve (`_clearAt`, `_pavedAt`), and no trees grow in it.

**Water surfaces** (`src/world/scenery/water.js`, `ScWaterLayer`):

- **Squares.** Each zone gets one mesh of 50 m squares, wherever the carve reaches, at the water line. It is drawn once the carve is known. The ground round the water stands above the squares and hides them. Squares are needed because the engine fogs by vertex: a single quad kilometres wide had every vertex beyond the fog's far plane and rendered white.
- **Material.** Both modes draw water in a copy of the engine's sea material whose camera is raised by the water's height (`scLiftedSea`). The sea shader shades by the angle it is seen at, and turns to the sun's colour at grazing angles. The engine's sea lies some 50 m below its roads; without the lift, nearly all of this water would be seen at a grazing angle. Waves, sky and sun stay the engine's (shared uniforms).
- **Open world.** Its water uses the same copy and still reads as water from its bridges.

**API.** `WorldRoads.map().water` (and `world.info().map.water`) gives `{ version, ms, level, floor, bank, zones, blocks, wetCells, km2 }`. `WorldRoads.scenery.state().water` gives `{ surfaces, cells, level, seaMaterial, builds, swaps, carve }`.

**Known limits:**

- **Terrain resolution.** Away from the road the near terrain is sampled about every 12.5 m, and the far grid every 10 m. Water narrower than about 20 m hardly shows, because its carve falls between samples.
- **No water walls.** A car that leaves the road drives down the bank onto the bed (45 m), under the surface. Seen from there, the water is a trench.
- **The carve stops 1.5 km round the pack.** Beyond that, the far terrain shows the river ending.
- **Only drafts cross bridges.** The pinned route crosses none. A new pinned route over a bridge needs no engine change.

### AA.7 Harness notes

- **Page.** The pumped page of X.9 (`zz-test.html`, deleted afterwards), opened at `/zz-test?…`: `npx serve` redirects `zz-test.html` and drops the query. The Browser pane was hidden. Starts were set with `&openStart=x,z,h`.
- **Driver.** Throttle and steering through `PromptDriveBridge.inputOverride`. Holding "left" increases the heading.
- **Cleanup.** `localStorage` was restored to its 35 baseline keys, removing `pd-open-pose:*` and four keys the pages added. The preview server was stopped.

## Appendix AB — WP24 results (network autopilot)

The open world now has an autopilot. Switched on, the car drives the pack's network with no input. It keeps to its street through junctions, takes one-ways only their way, makes no U-turn, never enters a dead end and stays inside the town. It picks each next street itself, from a seeded draw, or follows a planned route to its end and stops there.

### AB.1 Summary

| Check | Result |
| --- | --- |
| 30 minutes unattended | **Pass** (third run, after the fixes in AB.5). 1,800.9 s of drive time (31.2 minutes of wall clock in the hidden pane), 15.9 km and 115,708 frames, from the pack's start (`e816133986_0`, (−53, −392)), on the drive's own choices. Through the Altstadt, the ring roads, Regerstraße and the western suburbs |
| 0 resets, 0 frames off a street, 0 wrong-way frames | **Pass.** 0 resets (lost or stuck), 0 frames off a street (`car.ground` ≠ 0) and 0 wrong-way frames (`car.wrongWay`). There were also 0 wall contacts |
| Lateral acceleration ≤ 3 m/s² | **Pass.** Peak 2.77 m/s² (speed × yaw rate smoothed over 0.15 s), and 0 frames over 3 |
| A planned route is followed to its end | **Pass.** `PromptDrive.world.route({ waypoints: [{ x: −390.5, z: −106.2 }] })` was called from Brodmühlweg, 1.1 km away. It planned 2,015 m over 27 arcs, with the end snapped to vertex 267289900, 37 m off. The car drove it with 0 resets and 0 frames off a street, stopped on Oberer Graben with 1 m left, and `worldDriveEnd` fired once. It stood 10 s with no stuck reset. `route(null)` then sent it on at 8 m/s. Bad input fails closed: a point 998 km away gives `bad_waypoint`, a string `bad_request` |
| Offline (Node, kinematic bicycle steered as the engine steers) | Three seeds of 30 minutes each, 14.8-15.8 km per seed. The rear axle was on a carriageway or junction pad on every frame. The body touched no wall. Peak lateral acceleration was 2.57-2.68 m/s², and no frame went above 3. No wrong way on a street's own carriageway |
| Rural path and map worlds | The new seam asks `WR_openC()` first, which is false off an open world. `content.map.check('synth-town-01', '2026.11')` passes on seed `b4e6eba7` with no world, and the rural autopilot drives on the road at 20.7 m/s. The Ingolstadt map world loads with `violations` 0, and its autopilot drives the route (node 21 after 15 s, on the road). `test:build` reproduces the committed main bundle |
| Cost | `odCreate` 68 ms in Node and 107-112 ms in the page. A frame's planner step takes about 3 µs. When the line is extended, the step takes up to about 2 ms: the line is rebuilt and its wall probes rerun. In 10 offline minutes, 3 of 36,000 steps took more than 4 ms. Browser maximum: the slowest planner step in the page was 10.9 ms over 115,708 frames. Frame CPU in the rAF callbacks over the 30 minutes: p50 4.5 ms, p95 8.1 ms, p99 13.2 ms, max 898 ms (in the hidden pane) |

### AB.2 The network and its core

`odCreate(index, network, hand)` (`packages/world-plan/src/open/drive.js`, `OD_` / `od`, pure) builds the drive's view of a pack once per load:

- **Graph.** The route graph of WP13 (`route/graph.js`): directed arcs, one per way a car may drive an edge, and successors that already apply one-ways, no U-turns, turns up to `THETA_MAX` (105°) and the pack's turn restrictions. Ingolstadt has 2,771 arcs.
- **Core.** Candidate arcs are those of the through-street classes (primary to residential, links included), at least 2.25 m half-wide, with both ends inside the town. The core is the largest strongly connected set of them (an iterative Tarjan). From every core arc every other can be reached, so the drive never meets a dead end and never has to leave the town. Ingolstadt's core has 1,173 arcs, 79.1 km.
- **Onto the core.** A car that starts or is reset off the core takes the shortest way onto it (a reverse Dijkstra over every arc, in metres).

### AB.3 Choosing the way

At the end of each arc, `odNextArc` draws the next arc from the core successors, weighted 4× for going straight on (within 30°) and 2× for keeping the same street name. The draw comes from the world-plan's seeded generator (`synth/rng.js`) on the pack name, so the same start gives the same drive. A planned route replaces the draws until it ends.

**Planned routes.** `planRouteFrom(graph, from, waypoints, origin, options)` (new in `route/router.js`) plans from the arc the car is on. The first leg leaves where that arc ends, by a turn the arc allows, so the route never starts with a U-turn. Waypoints are resolved and legs searched as in `planRoute`, whose output does not change (`WORLD_ROUTE_VERSION` stays). `WorldRoads.openRoute(waypoints, options)` and the API's `world.route({ waypoints, options })` hand the route to the drive. The car stops 6 m before the last vertex, in its lane (`stopBack`), and `driveEnd` (`worldDriveEnd`) fires. `route(null)` drops the route and the draws resume.

### AB.4 The line and its speeds

`odBuildLine` lays the line over the chain of arcs, from 40 m behind the car to 400 m ahead (`behind`, `ahead`):

- **Lanes.** Each arc's centre line is offset to its outer lane (`owLanes`, in the world's traffic hand).
- **Joints.** Where two arcs meet, the line eases over 15 m (`kerbTaper`) to the smaller of the two lanes' offsets. On a turn toward the kerb (right in right-hand traffic) it eases to 0.4 of that offset (`kerbTurn`). Without this, the line cut across the sidewalk where a dual carriageway splits (Schillerstraße at (1066, −667)) and on tight kerb-side corners.
- **Corners.** Every corner is filleted to a 9 m radius (`turnR`), using at most half of either segment, and the line is resampled every metre.
- **Walls.** Each sample probes `owWall` 1.3 m to either side: the body's 0.95 m half-width plus 0.35 m clearance. Where a wall comes closer, the line moves away by the shortfall, at most 1.4 m (`odWallShift`). The shift is spread over the samples whose body reaches the wall (1 m behind the rear axle to 4 m ahead) and eased in and out at 0.12 m per metre. The walls are buildings, parapets, quays and the town edge. This was added after the first browser run (AB.5).
- **Speeds.** Curvature at a sample is the larger of two values: the circle through the samples 3 m either side, and the curvature pure pursuit drives there (2·sin α / l to the sample 3 m ahead). Its peak is taken over ±2 m. The speed is the street's limit (50 km/h where it has none, at most 70), capped so that the curvature gives at most 2.4 m/s² (`latAcc`). It is braked back from every slower stretch ahead at 2 m/s² (`decel`).

`odStep(drv, x, z, h, v)` finds the car's sample (in an 80 m window, else the whole line), extends the line when less than 400 m is left, and returns the target. The target is the point `clamp(1.5 + 0.6·v, 3, 20)` m ahead, and the speed is the one 0.4 s ahead. The car is placed afresh when it is more than 30 m from the line.

### AB.5 Engine seams and the facade

- **Steering.** Patch `WorldRoads open autopilot` returns early from the engine autopilot's `update(e)` when `WR_openC()` and `WR_openAuto(this, e)` hold. `WR_openAuto` asks `WorldRoads._openDrive(x, z, heading, speed, dt)` for the target and speed. It steers with the engine's own formula: an arc from the rear axle through the target, `atan(wheelbase / (dist / 2 / sin|α|))`, clamped to `maxSteer`, with the same 0.5 lerp. Speed is held with the engine's accelerator and brake inputs. No synthetic keys are used. The WP20 patch that refused the autopilot in an open world is gone.
- **Resets.** The engine's own update, which resets after 5 s off its road or 3 s stuck, does not run in an open world. The facade instead resets the car onto the nearest street (`ad.resetVehicle()`, `setPose` → `_openPose`) in two cases: after 3 s more than 6 m off its line, or after 6 s standing still while it should drive. Each reset is logged (`drive.resets`: why, where, the street) with a console warning.
- **Stats.** `open().drive` (`world.route()`, `info().open.drive`) gives the core, the current street, the target, the route and `stats`: frames, seconds, metres, resets (lost, stuck), frames off a street (`car.ground` ≠ 0), wrong-way frames (`car.wrongWay`), the peak lateral acceleration (speed × yaw rate smoothed over 0.15 s, above 2 m/s, not for 1 s after a reset), frames over 3 m/s² and the slowest step.

**The Regerstraße stops (a WP22 wall-model artefact).** The first 30-minute run stopped dead three times by minute 17, and six times by minute 20, at one spot on Regerstraße (−637.9, −870.1, southbound). Each stop ended in a stuck reset onto the same spot. Building 2909's corner reaches 0.8-1.2 m onto the 5.6 m carriageway. The car is 1.36 m wide between its wheels, and its lane is 1.4 m. Two changes followed:

- **The planner's wall shift.** The car in its lane did come close to the corner, so the line now keeps the body clear of walls (AB.4). The offline sim confirmed it: without the shift its body met the building on 50 frames, with it on none. The second run still stopped there, once, at minute 17 (9.2 km, otherwise clean).
- **A phantom contact in the facade's wall answer.** The live log showed the car 0.4 m right of the centre line, its body side about 0.7 m from the building, yet two wheels reported a contact every frame. WP22's `openWall` measures a wheel's contact as the reach of its quarter of the body along the direction to the nearest wall point. Against a face that is exact. Near a building's corner, the direction is diagonal: the reach then counts the middle of the car's side, 0.7 m from the corner, as touching it. The 0.2 m hysteresis did the rest. Now, unless the nearest wall point lies in the quarter (a corner poking into the body), the quarter meets a wall only as deep as its deepest corner (four more `owWall` calls). This can only remove contacts, never add one. A face gives the same depth as before, and the WP22 unit test is unchanged. A new test pins the Regerstraße pose (no contact, wd < −0.3) and the same car 1 m to the right (contact). In the browser, the car then passed the spot with 0 contacts. Driven head-on into the building's face at up to 5.9 m/s, its front stopped at −636.95, with the face at −636.9.

**Lateral acceleration after a reset.** After a reset that moved the car only a few metres, the heading jump read as yaw, giving 9.9 m/s². The stats now skip 1 s after a reset.

### AB.6 Not verified, known limits

**Not verified:**

- Only one drive in the browser (the pack name's seed) ran the full 30 minutes. The offline sim covered three seeds.
- Only a right-hand pack. The code takes the world's hand (lanes, kerb-side turns), but no left-hand pack exists to drive.
- Taking over by hand and handing back mid-drive. The facade places the drive afresh after a jump of more than 20 m. After a smaller one, it searches round its last sample and resets after 3 s more than 6 m off the line.
- Night and weather.

**Known limits:**

- **No traffic and no rules at junctions.** The car takes every junction at its corner speed, without yielding or stopping. WP25 added traffic, and the autopilot now follows and yields (AD.5).
- **Chain entries at straight joints** were credited to the arc before; fixed in WP25 (AC.5, `OPEN_DRIVE_VERSION` 2).
- **Always the outer lane.** There are no lane changes, so a left turn from a multi-lane street starts from the outer lane.
- **The wall shift may cross the centre line.** It moves the line up to 1.4 m, which on a narrow two-way street is the other lane. That is harmless without traffic. WP25 looked at it again: it is now capped at the divider (AD.6).
- **The core is 79 of the pack's 166 km.** Service streets, living streets and the town's edges are never chosen. A planned route may use any routable arc. After it ends, `route(null)` takes the shortest way back onto the core.
- **Corner contacts.** The wall-model refinement (AB.5) covers a corner standing clear of the body. Where the nearest wall point lies inside a wheel's quarter, the WP22 reach applies unchanged.
- **`route.left`** is known only within the 400 m planned ahead (`null` before).

### AB.7 Harness notes

- **Page.** The Worker-pumped `zz-test.html` (deleted afterwards), at `/zz-test?world=open:ingolstadt-01@2026.12&autostart=1` with `WorldRoads.openForget()` before the load, so the drive started at the pack's start. The autopilot was switched on with `PromptDriveBridge.handles.autodrive.set(true)`. The Browser pane was hidden. Physics runs on wall-clock time, so the drive's seconds match real minutes.
- **Offline sim.** A kinematic bicycle (2.7 m wheelbase, steering ≤ 0.6 rad with the engine's lerp, 2.5 m/s² up and 6 m/s² down) steered by the same pure-pursuit formula to `odStep`'s target at 60 Hz. It counts ground codes under the rear axle and body corners, wall hits, lateral acceleration and wrong-way frames.
- **Cleanup.** `localStorage` restored to its 35 baseline keys (removing `pd-open-pose:*`, `has-autodrive` and the keys the pages added). The preview server was stopped.

## Appendix AC — WP25 results, content half (content on the open network)

WP25 runs in two pushes: content first, then traffic. This appendix covers the content half. A content session now runs on the open world. POIs stand beside its streets, distances are metres by road, and `navigate_to` hands the way to the network autopilot, which stops at the place. The centre console's nav and map apps draw the pack's streets around the car. Traffic on the network is the second push and is not built yet.

### AC.1 Summary

| Check | Result |
| --- | --- |
| A content session on the open world reaches ready | **Pass.** In the browser, on `?world=open:ingolstadt-01@2026.12`, the es-CO starter pack moved onto the open map's slots validated against its `road-graph.json` and loaded (`phase: 'ready'`), and `content.map.check('ingolstadt-01-open', '2026.12')` passed. In Node, `test/content/open-world.test.js` covers the same against the built bundle, with a WorldRoads stub running the real `open/places.js` on the committed pack |
| Tools on the network (WP17's acceptance) | **Pass.** `search_poi` gives network distances: `p_0118` stands 173 m from the car as the crow flies and 820 m by legal road. `navigate_to` to `p_0132` planned 643 m over 10 arcs. With the autopilot on, the car drove it, `arrived` fired 20 m before the place (within the 25 m arrival radius), and the car stopped there. A second `navigate_to` (921 m) started at once. Roadside signs: all 40 POIs were built at their places (`signs.state()`: `road_node_id` is the place) |
| A wrong world fails closed | **Pass.** The open session fails `map_mismatch`: on the rural road (`expected world "open:ingolstadt-01@2026.12", loaded world "rural"`), on the Ingolstadt map world, and on another pack (`pins pack c01be2d55429, the open world runs pack ffffffffffff`). The rural session on the open world gives `map_mismatch`. An open world that failed to load gives `map_not_loaded` at once. A pack with a place off the network fails validation (`bad_road_node`) |
| Rural path and map worlds unchanged | **Pass.** `content.map.check('synth-town-01', '2026.11')` passes on seed `b4e6eba7` with no world. The Ingolstadt map world loads with `violations` 0 and `map.check('ingolstadt-01', '2026.12')` passes. On both, the open map answers `map_mismatch` and `openStreetsNear` gives `[]`. The rural and map-world content files are unchanged (`world:check`: 2 worlds and 3 maps identical) |
| Nav and map apps | **Pass.** The nav view draws the streets within 77 m, with edge lines, the yellow divider and lane lines; the car sits in the right-hand lane. The banner gives the street's name, and the strip gives the car's lane, its way's lane count and the limit. The map draws every street in view, with the route's line over them. Cost per console draw: map 0.29 ms (0.34 ms with no streets at all), nav 1.35 ms |
| Tests | `test:world` 347 pass (new: `packages/world-plan/test/places.test.js`, 7 tests: place ids, resolving, distances, paths, the autopilot stopping at a place, the open content map rebuilt byte for byte, every slot on a core place). `test:content` 52 pass (new: `test/content/open-world.test.js`, 5 tests). `test:build` 6 pass |

### AC.2 Places and network distances

A place is `<edge id>@<metres from the edge's first point>`, rounded to 0.1 m (`open/places.js`, `OP_` / `op`, pure, bundled into `world.js`; `OPEN_PLACES_VERSION` 1). It is carried in a POI's `location.road_node_id`, so the pack format does not change.

- `opPlace(ctx, id)` resolves a place on the drive's context (`odCreate`): its point, heading, arcs and whether a core arc drives it. It fails with `bad_place`, `unknown_edge`, `not_routable` or `off_edge`.
- `opCarAt` puts the car on an arc (the autopilot's while it drives).
- `opSearch` is one Dijkstra over the legal successors (one-ways, `THETA_MAX`, no U-turns, turn restrictions), which answers every place at once.
- `opPath` and `opLine` give the way and its centre line.

The facade wraps these as `openPlace`, `openCarPlace`, `openDistances`, `openPath` and `openStreetsNear`. They answer `not_open` off an open world and `not_ready` while the pack loads.

### AC.3 The content map

`maps/ingolstadt-01-open/2026.12/` is derived from the pack by `npm run world:open-content -- --pack ingolstadt-01@2026.12` (`open/content.js`, Node only, `OPEN_CONTENT_VERSION` 1). `world:check` rebuilds it byte for byte.

- `road-graph.json` has `topology: 'network'`: the 1,686 routable edges, 708 of them on the core, each with `length_m`, `oneway` and `core`. Its header pins the pack (`world.sha256`) and gives the hand, the core and the georeference.
- `slots.json` has 954 slots: residential 654, rural 298, commercial 2. They stand every 80 m beside core edges, 4 m beyond the carriageway, on both sides. A slot is dropped within 15 m of a junction, on a building, street or water, outside the town, or on a short edge. Their `zone_type` follows WP17's rule.

The registry entry (`src/content/maps.js`, `kind: 'open'`) pins the pack id. It has no fingerprint and no start node: the pack is the geometry. `vehicle-content` 1.1.0 validates network places (the edge exists, the metres lie on it, and a place off the core is `unreachable`).

### AC.4 The session

`ContentService` keeps a `NetPlaces` (`src/content/NetPlaces.js`) instead of the recorded road on an open map:

- Distances from the car are one `openDistances` call, cached for 250 ms.
- `routeCorridorDistance` is the crow-flies distance from a POI's street point to the route's line.
- `destinationDistance` is network metres from the destination.
- A stop counts as reached at 25 m by road.
- `navigate_to` and `add_waypoint` hand the whole way to the autopilot (`odFollow`: the arcs, then stop at the place's metres into the last one). They hand it again, at most once a second, if the drive was placed afresh.
- Loading a session forgets the saved open-world position, as it resets saved road progress.
- PoiSigns faces each sign along its street at its place.

### AC.5 A WP24 fix: the line's entries at straight joints (`OPEN_DRIVE_VERSION` 2)

The route's remaining distance stalled for about 9 s right after the hand-over, then jumped 72 m. Offline, the drive's current arc stayed on a 32 m arc (`e29238184_0`) for 60 m after the car had left it, at a joint that runs straight on into `e51856492_0`.

The fillet pass in `odBuildLine` gave a near-straight vertex the entry of the segment before it (`E[k − 1]`), so an arc's first segment after a straight joint was credited to the arc before. That skewed the current arc, the speed limit used along that segment, and the sample a route to a place stops at. The vertex now takes its own segment's entry, as the last point of a fillet already did.

Because the drive changes for the same pack and seed, `OPEN_DRIVE_VERSION` is now 2. That also renames the seeded stream, so free drives choose differently than before. Separately, the facade measures a search from whichever of the next three chain arcs the car is nearest to, so the drive's arc can never hold a distance at an arc's end.

### AC.6 Not verified, known limits

- **Not verified:** a left-hand pack; the cabin view while driving (the console's data refreshes only in the cabin view, so the checks refreshed it by hand); a long session with many tasks; HMI touch flows on the open map.
- **Signs** are culled by crow-flies distance (3 km), not by distance on the network.
- **The route line** in the apps is the centre line of the way, not the drive's lane line.
- **Traffic** (the second WP25 push): actors on the network, lanes per edge, yielding at junctions (class, then priority to the right, left from the left in left-hand worlds, left turners yield to oncoming traffic, a deadlock breaker), and the ego autopilot yielding and following. It must also revisit the wall shift that may cross the centre line (AB.6).

### AC.7 Harness notes

- **Page and cleanup.** Run as in AB.7: the Worker-pumped `zz-test.html` (deleted afterwards). Console views were drawn with `CenterConsole.lastInstance._refreshData()` and `draw()`, and captured through an `<img>` overlay. `localStorage` was restored to its 35 baseline keys (removing `pd-open-pose:*`, `has-autodrive` and `pd-world-config`), and the preview server was stopped.
- **Offline repro.** The stall was reproduced in Node with the kinematic bicycle of AB.7, from the pack's start to `e24537982_1@104`.

## Appendix AD — WP25 results, traffic half (traffic on the open network)

The second push of WP25. Traffic now drives the open world's whole street network. Each vehicle is a driver of the network autopilot (WP24) with its own seeded turns and lane. It follows the vehicle ahead and takes junctions by street class, then turns across oncoming traffic yield, then from the right (left in a left-hand world). There are no signals, and a deadlock breaker settles stand-offs. The autopilot follows and yields too. The rural road's traffic and the map worlds are unchanged.

### AD.1 Summary

| Check | Result |
| --- | --- |
| Defaults unaffected | **Pass.** Traffic stays off until enabled (`pd-traffic-config`), as on the rural road. On the rural road and on map worlds, `RoadTraffic._manager` is still the `TrafficManager`. The open world gets the `NetTrafficManager` at `_engineAttach` |
| Lanes held | **Pass.** In the 300 s simulation test (16 vehicles), mid-street samples (more than 30 m from both ends of an arc) lie off their lane under 5% of the time. Each vehicle keeps the lane it drew (outer, second, third) along its line |
| 60 fps with at most 16 vehicles | **Pass.** In the browser with 16 vehicles: the traffic step took 0.43–0.49 ms on average (max 18.8 ms, one frame while tiles were built), and the manager 0.64 ms per frame. In Node the step costs under 2 ms (test) |
| A follower stops behind a stopped ego and resumes | **Pass.** Simulation test: a vehicle behind the stopped ego stops at least `minGap` behind it, then drives on once the ego moves |
| A stopped event at 100 m | **Pass.** `spawnStopped({ distance: 100 })` placed the vehicle in the ego's lane, 99.7 m along the autopilot's line, and returned its `edge`. As agreed, the autopilot does not see it: it hit it (`trafficCollision`, ego at 10.7 m/s), and the stuck reset put the car back on the street 6 s later. A bad lane gives `bad_value` |
| Reload persistence and seed reproducibility | **Pass.** The traffic seed is the scene seed + `:net-traffic`, so a reload gives the same simulation. The same seed gives the same traffic, and another seed differs (test). The config persists in `pd-traffic-config` as on the rural road |
| `?autostart=1` | **Pass.** `?autostart=1&world=open:ingolstadt-01@2026.12` comes up with the network manager and 16 vehicles within 20 s. The autopilot was following one (`cap: 'follow'`), with 0 contacts, 0 resets and 0 off-street frames |
| A wrong world fails closed | **Pass.** On a pack that failed to load, `_openTraffic.ready()` is false, `create` gives `null`, `state()` is `[]`, `eventPose` is not ok, and `spawnStopped` answers `engine_rejected`. On the rural road the toolkit is not ready and the road manager runs (facade test in `test/world/open.test.js`) |
| Rural path and map worlds unchanged | **Pass.** `content.map.check('synth-town-01', '2026.11')` passes on seed `b4e6eba7` with no world. The Ingolstadt map world loads with `violations` 0, and `content.map.check('ingolstadt-01', '2026.12')` passes. `world:check`: 2 worlds and 3 maps identical |
| Tests | `test:world` 353 pass. New: `packages/world-plan/test/traffic.test.js` (5 tests: pinned version and limits; 300 s with 16 vehicles; determinism; the follower; event poses) and the facade test above. `test:content` 52 pass, `test:build` 6 pass |

Nine 600 s simulations with 16 vehicles (seeds `test` and `b` to `i`): the ego drove 4.0–5.6 km in each. No contact involved the ego. Three seeds had one contact between two vehicles (closing speed 3.1–8.6 m/s). The longest stand was 13–29 s in seven seeds, 79 s in seed `f` and 96 s in seed `e` (AD.7).

### AD.2 The simulation

`packages/world-plan/src/open/traffic.js` (`OT_` / `ot`, pure, `OPEN_TRAFFIC_VERSION` 1, limits in `OT_LIMITS`) is bundled into `world.js`.

- `otCreate(ctx, seed)` builds a simulation on the drive's context (`odCreate`).
- `otAdd` puts a vehicle at a spawn point with its own driver: `odDriver(ctx, seed, lane)`, so one-ways, `THETA_MAX`, turn restrictions and the core hold for it as for the autopilot. `otRemove` takes it away.
- `otStep(sim, dt, ego)` moves every vehicle along its own line.
- `otSpawnPoint` draws a point on a core arc: 140 m or more from the ego, and clear of every vehicle.
- `otEventPose` gives the pose `distance` metres along a line in a chosen lane.
- `otState` lists the vehicles.

A vehicle follows along its own line: the lead is the nearest body ahead within 60 m whose box overlaps its path. It keeps a time headway of 1.5 s plus 2.5 m. It is never faster than lets it stop `minGap` behind the lead at 3 m/s², should the lead stop. A crashed vehicle drives on after 5 s.

### AD.3 Junctions

Every vehicle that will cross a junction's pad within its braking distance plus 8 m takes part in it. A vehicle with priority holds the other one if it is nearer than 12 m or due within 4.5 s. A vehicle in the junction holds it until its rear is 2 m past the pad. Priority goes:

1. by street class;
2. then turns across oncoming traffic yield;
3. then from the right (from the left in a left-hand world).

A vehicle that has to yield stops at the stop line, 2 m before the pad. Three rules came from the simulation runs:

- **Queue.** A vehicle drops a grant it has not used while another vehicle waits between it and the stop line, unless that vehicle holds the junction. It then waits at the line, so a queue never takes a junction ahead of its head.
- **Merges.** A merge (two lines meeting past a junction) is decided once for each pair. A vehicle never yields to one that already yields to it. A vehicle waiting at a stop line is the junction's to release, not a merge.
- **Deadlocks.** A vehicle that has waited more than 3 s goes first if every vehicle it yields to is standing, none is in the junction, and none has waited longer.

The ego takes part as id 0. Its state is `sim.ego`: `commits`, `waitS`, `lead` and `cap`.

### AD.4 The manager

`src/traffic/NetTrafficManager.js` has the `TrafficManager`'s contract (`update`, `state`, `spawnStopped`, `clear`, `egoLead`, the events). `RoadTraffic` picks it at `_engineAttach` when `WorldRoads._open()`, and `RoadTraffic._manager` names whichever manager is active (the API and the console read it).

- **Spawning.** Every 0.25 s while below the density, the manager draws a point. It keeps the point only if the camera cannot see it: out of view, or behind a building (`_openTraffic.occluded`, which samples `owWall` along the sight line every 3 m). The fog only starts at 700 m, beyond the 450 m recycle, so without the occlusion test, traffic would only ever appear behind the car.
- **Drawing.** Each vehicle is a `TrafficVehicle` with the rural bodies and colours, posed on the ground's height.
- **Recycling.** A vehicle more than 450 m from the car is recycled.
- **Contacts.** A contact with the ego fires `trafficCollision` and uses the controller's collision seam. The ego is pushed along the ego→vehicle axis, as on the rural road.
- **Events.** `trafficSpawned`, `trafficRecycled` and `trafficCollision` are as on the rural road. `spawnStopped` places the event on the autopilot's line, or on a fresh plan from the car (`odDriver` with `ahead` reaching past the distance). It returns `edge` and has `nodeIndex: null`.

### AD.5 The autopilot under traffic

`openDrive` asks `openTrafficCap()`. While the traffic stepped within the last 500 ms, the autopilot's target speed is capped at `sim.ego.cap.speed`. `drive.cap` names the reason: `'follow'` (the lead's kinematic bound), `'yield'` (a stop line) or `null`. The simulation reads the autopilot's own driver, so the ego's junctions and lead come from the line it will drive. Waiting behind a vehicle or at a stop line is not being stuck: the stuck reset compares the car's speed with the capped target. A stopped event is not seen (AD.1), as on the rural road. In a 40 s browser sample taken every 250 ms, the cap was `follow` 10 times and `yield` 55 times.

### AD.6 Drive v3 (`OPEN_DRIVE_VERSION` 3)

- **Lane preference.** `odDriver(ctx, seed, lane)` takes a lane (0 = the outer lane). The autopilot keeps lane 0, and traffic draws its lane from the spawn shares.
- **The divider clamp.** On a two-way street, the line never comes nearer the divider than `OD_LIMITS.centreClear` beyond the body (`odTwoWay`, `odLaneFloor`). A joint's easing and the WP24 wall shift both respect it. The shift crossed the centre line on 0.7% of mid-arc samples before, all in turn fillets.
- **A fold guard.** A fillet whose offset line folds back on itself is dropped. Folds fell from 138 to 3 over the core.

### AD.7 Not verified, known limits

- **Contacts between vehicles.** In about one 10-minute run in three, two vehicles touch once at 3–9 m/s, mostly where two lines merge just past a junction. No run had a contact with the ego.
- **Long stands.** In two of nine seeds, a vehicle stood 79 s and 96 s. In seed `e`, three vehicles and the ego wait at one junction, and one of them still holds a grant at the junction behind it. The deadlock breaker does not count a vehicle with a grant as standing, so it never fires there. The stand ends when the vehicles around it move. Easing that condition changed no seed's result, so it was left as it is.
- **No lane changes.** A vehicle keeps its lane, and so does the autopilot.
- **No left-hand pack.** The rule "from the left in a left-hand world" follows the hand sign but has not been driven: every open pack is right-handed.
- **Manual driving.** The ego takes part as a manual vehicle when the autopilot is off. Others yield to it by the same rules, but this was only checked briefly in the browser.

### AD.8 Harness notes

- The browser runs used a copy of `index.html` with a Worker-driven frame pump (at most one frame per wake while visible), so evaluations were not starved. That copy is not committed.
- Traffic was enabled through `localStorage['pd-traffic-config']`. Remove that key, `pd-open-pose:*` and `pd-world-config` after browser tests.
- The seed sweeps ran the pure simulation in Node with the autopilot's driver as the ego, 600 s each at 30 Hz.

---

## Appendix AE — WP26 results (scale)

WP26 makes the open world scale to a 10 × 10 km pack. A pack pinned `regional` gets an index computed region by region as the car comes near, and forgotten once it is 1.8 km away. The map layer computes each tile in small steps ahead of the car, and builds a tile's ground in steps too. The Ingolstadt town keeps the whole index, unchanged, and so do the rural road and the map worlds.

### AE.1 Summary

| Check | Result |
| --- | --- |
| A 10 × 10 km pack | **Done.** `ingolstadt-10k@2026.12` (AE.2) is committed with its `LICENSE`, `NOTICE.md` and gzipped source, pinned in `WORLD_OPEN_PACKS` with `regional: true`, re-imported byte for byte by `world:check`, and pinned by `test/world/open.test.js`. It has its own content map, `ingolstadt-10k-open` |
| Load within route mode's time + 1 s | **Pass.** First tiles up (`stats.warmAt`) 5.7-7.0 s after navigation in four fresh tabs, against 5.7-7.8 s for the Ingolstadt route (AE.4) |
| Heap growth ≤ 50 MB over 10 km | **Pass.** 10.13 km on the autopilot: the heap's lows (each minute's least, after the collector) stayed within −6 to +44 MB of the start. Without eviction it had passed +72 MB by 6 km |
| No layer frame over 4 ms over 10 km | **Not met.** While the page was visible (3.5 km of the run), 8 layer frames went over 4 ms: items of 4-6 ms and pauses. The other 6.6 km ran with the pane hidden, where the page is throttled and 230 frames went over (AE.5). Route mode had 0 in its visible first 3 minutes |
| Regional = whole index | **Pass.** On Ingolstadt, every tile record and 20,000 random points (ground, wall, nearest street) are equal, with half the tiles computed by steps in a random order, and again after evictions round random points (AE.3) |
| Rural path and map worlds unchanged | **Pass.** `content.map.check('synth-town-01', '2026.11')` passes on seed `b4e6eba7` with no world. The Ingolstadt map world loads with `violations` 0 and `content.map.check('ingolstadt-01', '2026.12')` passes. A full build changes no bundle but `world.js` and `content.js` (the new content map's entry). `world:check`: 3 worlds and 4 maps identical |
| Tests | `test:world` 357 pass, `test:content` 53, `test:build` 6, the world-plan package 244. New: three regional-index tests in `packages/world-plan/test/open.test.js` (equality, steps, eviction) and the 10k pin in `test/world/open.test.js` |

The plan's five parts, by need:

- **Packs up to 10 × 10 km:** built (AE.2-AE.4).
- **Heavy items split:** built for the open ground, painted in steps of about 3,000 ring vertices (it took up to 12.7 ms in one item). Not built for buildings: warm, the largest building in the Ingolstadt pack takes 0.53 ms (`r105073`, 2,376 vertices out). WP20's 36.5 ms building and the 14.7 ms building seen here were pauses that landed on a building (AE.5).
- **A window by view distance, far tiles merged or drawn as impostors:** not built. The open world's fog starts at 700 m and the window reaches 625-875 m round the car, with the horizon plane beyond. Far tiles would add tiles to compute and keep, against the heap target, for scenery that the fog hides.
- **Building plans in a Worker:** not built. The tile steps fit the frame budget (AE.4), and what is left over 4 ms is pauses (AE.5), which a Worker would not remove: the physics reads the index synchronously on the main thread, so its data has to be allocated there.

### AE.2 The pack

- **Box:** 48.7201-48.8101 N, 11.3556-11.4918 E (10.0 × 10.0 km), origin 48.7651, 11.4237 (Ingolstadt's, so the town's coordinates are the same in both packs).
- **Fetch:** the §4.7 query with `--timeout 600`, OSM base 2026-12-05T20:54:35Z. `OSM_BBOX_MAX_DEG` is now 0.15 (10 km of longitude up to 60° N), and `WORLD_PACK_FILE_BUDGET` 16 MiB.

  ```
  npm run world:import -- --id ingolstadt-10k --version 2026.12 --bbox 48.7201,11.3556,48.8101,11.4918 --origin 48.7651,11.4237 --timeout 600 --keep-raw --gzip
  ```

- **Content:** 15,140 edges (8,095 routable, 1,979 one-way, 1,033 turn restrictions), 11,983 vertices, 34,709 buildings (100,355 triangles) and 2,828 zones. `network.json` is 7.6 MB, `areas.json` 6.3 MB and the gzipped source 4.7 MB.
- **Content map:** `maps/ingolstadt-10k-open/2026.12/` (`ingolstadt-10k-open@2026.12` in `src/content/maps.js`, pinned to the pack id), from `npm run world:open-content -- --pack ingolstadt-10k@2026.12` in 9.2 s: 8,095 edges and 8,054 slots (residential 5,719, commercial 516, rural 1,819). `world:check` rebuilds it byte for byte. `test/content/open-world.test.js` runs a content session on it to ready, on the regional index, with network distances.

### AE.3 The regional index

`owIndex(world, { regional: true })` (`packages/world-plan/src/open/tiles.js`, `OW_REGION`) builds at load only what is cheap and global:

- the streets, buildings and zones, with the pack's ids and order;
- the street ends by vertex;
- coarse lists by 64 m block: segments (widened by half-width + 20 m), junctions (60 m round the vertex), solid-building candidates and shore segments.

Everything else is computed when first asked and kept:

- a street's pads, ribbon, sidewalk sides and bridge works, and a building's open test, are getters (`OwStreet`, `OwBuilding`);
- each cell list (`grid`, `pgrid`, `wgrid`, `bwall`, `wwall`, `twall`, `sgrid`) is an `OwCells`, built a block (8 × 8 cells) at a time;
- a tile's record is memoised (`tiles.get`).

The queries (`owGround`, `owWall`, `owNearest`, `owTile`) are unchanged: they read the same fields. Ids are not counters, so a thing computed again gets the same id: a pad's is its vertex's rank, a sidewalk's its street's index × 4,096 + its number (pads from 2^40), a railing's and span's its street's index × 64 + its number, and a portal's its street's index × 2 + its end. These differ from the whole index's ids, but never their order.

To refactor the eager build without changing it, its parts became shared helpers (`owPadAt`, `owWalkMaker`, `owBridgeWorks`, `owPortalsOf`, `owQuaySeg` and others). Ingolstadt's pinned counts and `OPEN_VERSION` (4) did not change.

`index.lazy.evict(x, z, r, ms)` forgets tiles farther than `r` − 400 m, blocks farther than `r`, and the ribbons, sidewalks, bridge works and pads that no block within `r` can list. One pass looks at everything computed, `ms` a call, and goes on at the next call against the car's latest position. `source-open.js` calls it every 10 frames with 1.8 km and 0.5 ms.

| Index, 10 × 10 km pack | Result |
| --- | --- |
| Built at load (Node, after a collection) | 0.66 s, 28 MB retained; in the browser 0.28-0.40 s |
| A whole index, for comparison | 6.8 s (2 s of it collections, 1.5 s the string-keyed cell maps), 504 MB heap |
| Retained along a 10.1 km loop round the old town, 7 × 7 tiles round the car | 145 MB without eviction; at most 51 MB with it. After forgetting everything, 6.5 MB stays (the open tests and the maps' capacity) |

### AE.4 The layer and the load

- **Steps ahead of the car.** `src.prepare(c)` gives a regional tile's steps (`owPrepTile`), which the layer runs within its budget before `items(c)`. Once nothing wanted is missing, it prepares the next ring out (`src.prefetch()`). A cell list or tile built outside the steps counts in `stats.lazy.miss`: 7 in the 10 km run (3.7 ms in all), all at load, while the start pose was found.
- **Ground in steps.** `src.groundSteps` paints the land use in batches, then makes the texture, the ground quad, the water quad and the works, each an item with its own time estimate.
- **Warm-up.** The layer's warm-up (its larger budget) ends once the car's 3 × 3 tiles are built (`src.warmSet()`); the rest of the window builds at the normal budget. `stats.warmAt` is when that was, on the page's clock: the load time.
- **Hashing.** The open loader hashes the pack's files with `crypto.subtle` and hands the digests to `decodeWorldPack(files, { expect, hashes })` (about 0.45 s less on this pack). Map worlds hash in JS as before.
- **The drive's network.** `odCreate`'s shortest-path search is a binary-heap Dijkstra: 644 → 251 ms on this pack, with the same core (hashes compared).

| Load | Result |
| --- | --- |
| Pack fetched, checked and indexed (`open().ms`) | 0.9-1.8 s |
| First tiles up (`warmAt`), 10 × 10 km pack, fresh tabs | 5,728, 6,080, 6,720, 7,032 ms |
| First tiles up, Ingolstadt route | 5,721-6,767 ms (earlier runs); 7,153 and 7,761 ms this session |
| Heap at the start of the drive | 178-188 MB |

### AE.5 Slow layer frames

`stats.slow` counts layer frames over 4 ms once warm, and `stats.slowFrames` keeps the last 20. Each record splits the frame into its parts (source hook, wanted, drop, finish), the measured work of its items and steps (`n`, `work`, the longest in `top`), and `gap`, the time no part accounts for.

The 10 km drive (fourth run, `SC_OPEN_EVICT` 1.8 km):

| Stretch | Distance | Frames over 4 ms |
| --- | --- | --- |
| Pane visible | 1.65 km, then 1.87 km | 6, then 2 |
| Pane hidden (the page throttled) | 6.6 km | 230 |

The drive itself: 0 resets, 0 frames off a street, 0 wrong-way frames, peak lateral acceleration 2.68 m/s². The index computed 379 tile records and forgot 35,397 things.

Of the visible frames over 4 ms, about half are items of 4-6 ms (a sidewalk, a building) on top of the 2 ms budget, and half are pauses: time that falls in trivial code (`wanted`, the source hook) or in no part at all (`gap`).

Two earlier runs found the eviction's own costs. With 1.5 km, tiles at the edge of the prefetch ring were forgotten and computed again as the car turned: 7,621 tile records in 10 km. And a whole pass every 30 frames took 4-10 ms once more was kept. The pass now resumes across calls (0.5 ms each), and the radius is 1.8 km.

In Node, on the same pack, the tile steps have mean costs of 0.01-0.86 ms. The few over 4 ms (about 25 of 90,000) fall on steps of every kind, and match the scavenges, which took 14-29 ms there (`--trace-gc`): data computed for the index outlives its step and is copied out of the young generation.

### AE.6 Known limits

- **Frames over 4 ms.** The acceptance is not met: items of 4-6 ms and pauses remain (AE.5). No 10 km run had the pane visible throughout, so the visible rate (8 in 3.5 km) is a sample.
- **Pauses.** Part of the remaining frames over 4 ms are pauses of the collector or the page (AE.5). They occur in both modes, and did before WP26.
- **No far view.** Beyond the window, the horizon plane and the fog (AE.1).

## Appendix AF — WP27 results, stage T0a (journey compiler)

T0a is the pure half of seamless journeys: a compiler that turns a seed and a spec into the journey's road. It touches no engine file, no bundle and no other package module, and nothing at run time uses it yet (T0b will). M2 later wired journeys into the facade, the engine and the bundle; see AGENTS.md, *Journeys*. With no world, and in every existing world, the road is byte for byte what it was.

### AF.1 Summary

| Check | Result |
| --- | --- |
| `U_i` strictly increasing | **Pass** in every test spec, including a seven-leg spec with a rural leg in the middle |
| Boundary heading within 1e-4 rad | **Pass.** The engine's heading at each guided leg's last node is within 1e-14 rad of node 0's (the exit arc ends at Θ = 0 to rounding, and the corridor quantises the cumulative steer) |
| Proximity over 500 seeds, every guided pair | **Pass.** 9 pairs × 500 seeds (`journey-0` … `journey-499`), each a minimum-length first leg and an endless second leg: 0 redraws, 0 forced, 0 clamped steers |
| Golden hashes for two specs | `journey:highway@3km>suburban@2km>urban@1km>highway` on `prompt drive` and `journey:rural@4km>suburban@3km>urban@2km>highway;hand:right` on `3b2f86cd`: steer chunks 0-3 and the boundaries are pinned in `test/journey.test.js` |
| Existing goldens and `test:world` unchanged | **Pass.** `test:world` 372 of 373 pass; the one failure (the five-minute, 16-vehicle traffic test) fails on the base commit too. The base run also failed the suburb plan's timing test ("a chunk is planned in a few milliseconds"), which passed here |

### AF.2 What changed

| File | Change |
| --- | --- |
| `packages/world-plan/src/journey/plan.js` (new) | `JOURNEY_VERSION` 1, `JOURNEY_KINDS`, `JOURNEY_GUIDED`, `JOURNEY_RULES`, `parseJourneySpec`, `journeySpecString`, `compileJourney`, `journeyLegAt`. `JY_` / `jy` names. It imports the synth generators, `corridor/steer.js`, `corridor/proximity.js`, `recurrence.js` and `constants.js`; not bundled at T0a (M2 bundles it into `world.js`) |
| `packages/world-plan/index.js` | Exports the module (one line at the end) |
| `packages/world-plan/test/journey.test.js` (new) | Parsing and limits, boundaries, the axis heading, how legs compose, rural placeholders, redraws, golden hashes |
| `packages/world-plan/test/journey-proximity-{highway,suburban,urban}.test.js`, `journey-pairs.js` (new) | The 500-seed proximity sweep, one file per first kind so `node --test` runs them side by side (about 30 s of wall time on their own; the slowest pair takes 20 s inside `test:world`) |

### AF.3 The spec

`journey:<leg>(><leg>)*[;hand:left|right]`. A leg is `kind@length` (`4km`, `1.5km`, `800m`) or, for the last leg only, `kind` alone (endless). Kinds: `rural`, `highway`, `suburban`, `urban`. `parseJourneySpec` throws on:

- a missing `journey:` prefix, or no legs;
- an unknown kind;
- a length on the last leg, or none on another;
- a bad length, or more than one `@`;
- a leg shorter than its minimum (highway 2 km, suburban 1 km, urban 0.6 km, rural 1.5 km) or longer than 200 km;
- more than 12 legs;
- a bad or repeated `hand`, or an unknown option.

`journeySpecString` gives the canonical form: lengths in whole `km` where they are whole, otherwise in `m` (`1.5km` becomes `1500m`). The grammar has no per-leg level: `compileJourney(seed, spec, { level })` stamps one level, the menu's, on every leg.

### AF.4 Geometry

- **Axis frame.** `u` runs along node 0's heading (+z at the engine's node 0) and `v` to its left (+x). Every leg starts on the axis heading.
- **Guided leg.** Features come from the generator on the stream `<generator stream>#journey/v1/leg<i>/draw<r>` (`createSynthRng`). A leg's road therefore depends on the seed, its kind, its index and its draw, but not on the lengths of the legs before it. The leg is cut at the first feature boundary past the requested road length where the curvature is zero: after a straight or a curve's last transition (highway, suburban), or after a whole corner with the heading north (urban). Then come:
  - an **exit arc** back to Θ = 0: transition, arc and transition. Highway uses R 600 m with an 80 m transition (`highwayTransition`); suburban uses R 80 m with `suburbanTransition`. A turn too small for an arc gets two transitions with a gentler peak. Urban is already heading north and gets none;
  - a **lead-out** straight of at least 200 m (highway), 60 m (suburban) or 30 m (urban). It is long enough that `U_i` lies at least 70 m (`clearance`) past the farthest point of the leg, and it ends on a whole node.
- **`U_i`** is read off the engine's own nodes: the recurrence over the quantised steers of the leg's corridor, replayed from the leg's start. Every leg starts on a whole node and at Θ = 0, so its road inside the journey is a rigid translation of that replay. The test checks this: with no rural leg before it, the journey's node at a boundary lies within 1e-6 m of `U_i`.
- **Rural leg** (a placeholder until T2): `U_i = U_{i-1} + length`. In the journey profile it is a straight of its length, rounded up to a whole node.
- **One profile.** `plan.profile` (`thetaAt`, `kappaAt`, and `features`, each tagged with its `leg` index) joins the legs: Θ restarts at exactly 0 at the start of each leg. `plan.corridor` is `createSteerCorridor(plan.profile)`. The endless last leg serves exactly the plain generator's steers on its stream (tested over 3,000 nodes).

Measured over 200 seeds (min / median / max), for a first leg of the minimum length and of 5 km:

| Leg | Axis progress ÷ road length | Road past the length asked for (m) | Exit arc (m) | Lead-out (m) |
| --- | --- | --- | --- | --- |
| highway 2 km | 0.86 / 0.99 / 1.00 | 15 / 544 / 2,686 | 0 / 237 / 550 | 200 / 206 / 210 |
| highway 5 km | 0.79 / 0.94 / 0.99 | 21 / 710 / 2,797 | 160 / 315 / 695 | 200 / 205 / 210 |
| suburban 1 km | 0.40 / 0.79 / 0.97 | 1 / 82 / 288 | 0 / 89 / 170 | 70 / 75 / 80 |
| suburban 5 km | 0.43 / 0.69 / 0.86 | 2 / 84 / 321 | 0 / 82 / 170 | 70 / 75 / 80 |
| urban 0.6 km | 0.18 / 0.58 / 1.00 | 0 / 80 / 1,210 | 0 | 70 |
| urban 5 km | 0.35 / 0.51 / 0.75 | 0 / 70 / 1,090 | 0 | 70 |

No leg in these runs went behind its own start in `u` (`uMin = u0`).

### AF.5 Self-proximity

Each guided leg is replayed together with the leg before it, when that leg is guided too. The nodes are checked with both `SELF_PROXIMITY` rules, turn-aware (`checkSelfProximity(..., { excursion: true })`, as in the suburban tests). An endless last leg is checked over its first 400 nodes (`horizon`). A pair closer than a rule's `minNodes` (at most 320) cannot reach further into it, and beyond that the generator's own rules hold. A failing leg is drawn again on the next stream (`draw1`, `draw2`, …), up to 8 times. If every draw fails, the last one is used and the leg is marked `forced`.

With the default rules, no leg was redrawn in 4,500 compiles. The test exercises the redraw path with a stricter rule passed through `opts.rules` (400 m within 320 nodes), which makes `seed47`'s second suburban leg redraw once.

### AF.6 Known limits

- **The road length is a lower bound.** A highway leg can run up to one whole straight (3 km) past the length asked for, and an urban leg up to about 1.2 km while it waits for a north leg (AF.4). T1 may want to cut a highway straight short instead.
- **Rural legs are placeholders.** Their path, the latch onto `U_i`, the entry arc and the rural → guided proximity check belong to T2 (built: Appendix AH). A guided leg after a rural leg is checked on its own.
- **Not bundled.** `journey/plan.js` imports other package modules. Bundling it into `world.js` (T0b/T1) needs those imports covered by `scripts/build-world.js`, or its helpers inlined.
- **Proximity is checked between neighbours only.** Legs two apart are not checked against each other. Every leg moves forward past a 70 m clearance, so this has not mattered, but suburban legs can regress in `u`.

## Appendix AG — Real elevation for OSM worlds (plan section E, stages E1-E5, and Eichstätt)

Map and open worlds used to stand on level ground (the `flat` profile, WP15 and Appendix S.4), because OpenStreetMap has no heights. Section E gives a pack a solved road surface from a bare-earth terrain model. The pack carries it as a separately pinned sidecar, `elevation.json`. The open world stands on it (E4), a map world's road and terrain follow it (E5), and the world viewer draws it (E3). It is opt-in per pin: a pack or map pinned without `elevationSha256` loads exactly as before, and no pack id, route, corridor or content pin changed. Grade separation (E6) and the Eichstätt validation loop (E7) followed in Appendix AI, which also rebuilt both files with solver version 2; the numbers below are the v2 files unless a row says otherwise. AG.8 lists what is not done.

### AG.1 Summary

| Check | Result |
| --- | --- |
| Offline rebuild | **Pass.** `world:check` rebuilds both `elevation.json` files byte for byte from the cached `source.dem.json.gz`, with no network and no WebP decoder |
| File size ≤ 1.5 MB | **Pass.** Ingolstadt 1.41 MB, Eichstätt 1.49 MB |
| Ingolstadt road vs ground ≤ 0.25 m rms | **Pass with solver v2: 0.188 m** (v1 gave 0.345 m: its equal-height crossings pulled bridges down to the streets under them, AI.2). The rms is over every weighted station and includes embankments and retaining walls that the road is smoothed across; 7 edges are flagged (curvature), none for grade |
| A tampered byte fails closed | **Pass** (open and map worlds): `hash_mismatch`, and a 404 gives `fetch_failed`, both on `elevation.json` |
| Route replay vs design ≤ 0.05 m rms / 0.15 m max | **Pass.** Ingolstadt 0.0075 / 0.049 m; Eichstätt 0.032 / 0.136 m. Live node heights equal the modelled smoothing to 1e-14 m |
| No pin, no change | **Pass.** Every existing open- and map-world test unchanged; route, corridor and content files byte-identical |
| Eichstätt relief ≥ 90 m | **Pass.** 192 m in the pack (engine y 40.06 to 232.63); the route climbs 62 m |
| Eichstätt within ceilings | **Pass.** 30.5 m of 41.5 km residential over its 14 % ceiling; primary, tertiary and service none (the gate: ≥ 95 % of routable length) |
| Autopilot, Eichstätt map world | **Pass.** Old town to the plateau edge on the road throughout, `routeEnd` at node 259, then the run-out |
| Autopilot, Eichstätt open world | **Pass (E7, AI.4).** A planned 4.8 km loop from the valley (44 m) to the plateau (158 m) and back, with no reset, off-street or wrong-way frame |

### AG.2 Pipeline

1. **Terrain model** (`elev/dem.js`, `cli/elevation.js --fetch`). Mapterhorn's Terrarium WebP tiles at z14 (about 3 m per pixel at 49° N), decoded in Node by `cli/webp.js` (the pinned dev dependency `@jsquash/webp`, imported only on `--fetch`; never in the browser and never Canvas2D). For Bavaria the source is `debayern`, the Bavarian surveying office's DGM1 (1 m, CC BY 4.0), credited by `--credit debayern` from Mapterhorn's `attribution.json`. The tiles are resampled into the pack frame on two grids, `EL_DEM.fine` 5 m over the pack's box plus 100 m and `EL_DEM.coarse` 10 m over the box plus a 1.5 km pad, and cached gzipped as `source.dem.json.gz` (Ingolstadt 0.72 MB, Eichstätt 1.0 MB). Heights are orthometric: `y = H − datum.h + datum.y`, with `datum.h` the lowest ground in the box and `datum.y` = `EL_DEM.base` = 40 m, so the engine's native water logic (below 30 m) never wakes. Fetches use the generic client name `prompt-drive-world-plan`.
2. **Solver** (`elev/solve.js`, `EL_SOLVER_VERSION` 1). Unknowns: a height per graph vertex, a plane gradient per junction pad, and edge stations every 4 m. The data term is the median of five lateral samples across the street, then a running median along it, with Huber reweighting (0.05 m) to drop canopy and wall artefacts. Bridges and real tunnels (layer < 0) get weight 0 with a 10 m taper; tunnels at layer ≥ 0 are building passages and stay at grade. Smoothness is `λ = (Lc / 2π)⁴` per class, with grade ceilings as soft penalties and curvature held to `|z''| ≤ 1 / (100 K)` by boosting λ locally:

   | Class group (OSM classes) | Lc (m) | Grade ceiling | K |
   | --- | --- | --- | --- |
   | primary (motorway … secondary, links) | 160 | 8 % | 20 |
   | tertiary | 110 | 10 % | 10 |
   | residential (unclassified, living street, road, busway) | 70 | 14 % | 6 |
   | service (track, pedestrian) | 50 | 18 % | 4 |

   Pads are planes of radius 6-15 m (the widest half-width + 1.5 m) and slope ≤ 8 %. The solution comes from preconditioned CG in a fixed order, using only `+ − × ÷ sqrt`, rounded to cm, so it is deterministic.
3. **Document** (`elev/build.js`, `elev/encode.js`, `ELEV_FORMAT_VERSION` 1). `elevation.json` holds:
   - a header: `world` (the pack pin), `datum` and `credit`;
   - the vertices, pads and edge station profiles (delta-coded cm);
   - the 10 m ground grid, its outer 500 m eased to a plateau (the grid's median) so the horizon does not end on a cliff;
   - a level per water zone (the 10th percentile of the fine grid inside its ring);
   - the crossings without a shared vertex (held equal for now);
   - a `report`: per class its length, steepest grade, metres over its ceiling, worst curvature, cut and fill; the flagged edges; the ground's range and plateau.

   `ELEVATION-NOTICE.md` carries the credit. Neither file is in the manifest.

### AG.3 Pins and loading

`WORLD_OPEN_PACKS` and `WORLD_MAPS` entries take an optional `elevationSha256` (the SHA-256 of `elevation.json`'s text). With it, `src/world/loader.js` also fetches `elevation.json` and checks three things: its hash, that its header pins the entry's pack, and that it decodes with a ground grid. Any failure fails the world closed like the rest of the chain (`hash_mismatch`, `bad_chain`, `bad_content` or `fetch_failed`, with `file: 'elevation.json'`). The open loader hashes it with `crypto.subtle`, the map loader in JS. Both `ingolstadt-01@2026.12` entries pin `a8a0310a…2fc1e`; both `eichstaett-01@2026.12` entries pin `94e87208…3029` (the solver v2 files, AI). `test/world/open.test.js` and `map.test.js` compare the pins with the committed files.

### AG.4 Open worlds (E4)

`packages/world-plan/src/open/relief.js` (`OE_` / `oe`, `OPEN_RELIEF_VERSION` 1) is the one surface that the physics reads and the scenery draws:

- **Carriageways** use the street's solved profile at the point's arc (cubic, C1), or the junction plane within its pad radius.
- **Open-world pads** use their vertex's plane.
- **Elsewhere** it is the street's own height up to `bench` (3 m) beyond the kerb, easing to bare earth over `shoulder` (14 m).
- **The ground** is a 5 m raster per 250 m tile, read back with the drawn mesh's triangle split, so a wheel stands on exactly what is drawn. Rasters are built in steps and forgotten four tiles away.

`WorldRoads._openSurface(x, z, out)` answers `{ h, nx, ny, nz, on }`. The engine's ground seam (`WR_openGround`) and `getHeightAt` / `getHeight` (camera, `setPose`, signs, traffic) read it. `source-open.js` draws ribbons, sidewalks, buildings, a per-tile ground grid and the water at its solved level on it, plus a coarse relief mesh for the horizon, drawn only on tiles whose ground is not built (AM.3). `open().relief` reports `{ version, sha256, datum, plateau, credit, stats: { exact, kept, missing, rasters, rasterMs } }`.

### AG.5 Map worlds (E5)

The engine builds the road. Two seams feed it:

- **`WR_dem`** wraps the heightmap inside `WR_heightmap`, before the carve. A terrain call (two arguments) gets the raw ground grid. A road call (three arguments) gets a ~30 m smoothed ground: `(2 · centre + four neighbours ±15 m) / 6`.
- **`WR_nodeY(i)`** sets each new node's height (patches *WorldRoads node height* and *(head)*, the sink factor added back).

The facade (`buildMapDem`) works out those heights once at load (`packages/world-plan/src/elev/nodes.js`, `EL_NODES`):

1. It replays the corridor and projects each node onto the route polyline (`elNodeArcs`).
2. It takes the design height from the route's chained profiles (`elNodeDesign`).
3. It rounds grade breaks with two passes of the binomial [1, 2, 1]/4 (`elNodeEase`, `EL_NODES.ease`). A turn into a street on another grade (Eichstätt node 104, −5 % to level within one node) otherwise misses by 0.32 m.
4. It feeds each node the raw height that the engine's lagged 7-node boxcar turns back into the design (`elNodeFeed`: `raw[j] = 2·D[j+1] − mean(D[j−2..j+4])`, exact to second order).

Past the route's end the design eases to the ground over 30 nodes, never steeper than `EL_NODES.runout` (6 %). The replay runs on until the road has surely left the ground grid (the grid's diagonal plus 50 nodes), where the clamped ground is the flat plateau. Before that limit, Eichstätt's run-out crossed a 35 m side valley and a quarry face at up to 4.5 m per node.

`map().elevation` reports `{ sha256, datum, plateau, credit, nodes, window, length, ms, stats: { replay: { rms, max }, low, high, blend, eased } }`, `eased` being how far the rounding moved the road. The map layer grounds its items on the road-aware terrain, and each water zone lies at its solved level.

### AG.6 World viewer (E3)

`tools/world-viewer/` loads a pack's `elevation.json` when there is one. It checks the file against the pins this build gives it and against the pack, then draws:

- a hillshaded height tint;
- contours, every 1, 2, 5 or 10 m by the relief;
- roads coloured by their steepest solved grade (the *grade* road colour mode);
- the solver's flags;
- for a clicked road, its profile over the ground under it.

The pure parts are in `scene.js` (`reliefImage`, `contourLines`, `edgeGrades`, `edgeProfile`, `gradeColor`), tested in `test/world/viewer.test.js`.

### AG.7 The packs

| | Ingolstadt `ingolstadt-01@2026.12` | Eichstätt `eichstaett-01@2026.12` |
| --- | --- | --- |
| Pack | 3 × 3 km round the old town (Appendix Q) | 3 × 4 km of the Altmühl valley: `--bbox 48.8780,11.1635,48.9080,11.2045 --origin 48.8930,11.1840 --timeout 300 --keep-raw --gzip`; 868 vertices, 1,043 edges (612 routable), 3,250 buildings, 216 zones |
| Datum (h → y) | 361 m → 40 | 383 m → 40 |
| Ground (engine y) | 40.6 to 61.0, plateau 48.5 | 40.1 to 232.6, plateau 161.0 |
| Steepest solved grade: primary / tertiary / residential / service | 7.7 / 4.6 / 14.0 / 17.9 % | 8.2 / 10.2 / 15.1 / 18.2 % |
| Over a ceiling | none | 30.5 m of residential |
| Road vs ground (rms) | 0.188 m | 0.881 m |
| Flagged edges | 7 (curvature) | 46 (4 grade, 42 curvature) |
| Crossings without a shared vertex | 11, separated by 5.5-7.1 m (E6, AI) | 0 |
| Route | 3.05 km, 48.3 to 54.3 m | 2.53 km from the Domplatz through the old town and up Weißenburger Straße out of the valley (`--wp 48.8915,11.1845 --wp v320161957`), 44.6 to 106.7 m |

For Eichstätt I chose the short climb over a 4.8 km route onto the high plateau. That route had 47 turns and a self-proximity warning (a hairpin 43 m from itself after 17 nodes).

### AG.8 Not done yet

- **Grade separation and the Eichstätt loop** are done (Appendix AI); AI.6 lists what they leave open.
- **Gradients and vehicles.** No grade feed-forward in the open-world autopilot. Network traffic stands on the surface (through `getHeight`) but does not pitch.
- **Map-world side streets** keep the far grid's 10 m ground. The plan's depressed corridor (terrain held under the side street's paving) is not built, so a side street on a slope can sit up to ~0.75 m off its ground.
- **The run-out on steep ground** holds 6 %. Where the ground rises faster the road runs in a cutting with bare walls (Eichstätt nodes ~270-340). It is off-route.
- **Draft routes** (`map:draft`) and the 10 × 10 km regional pack have no elevation.
- **Map-world test time.** A map world takes about 10 s to load in a Node VM (the carve alone 4.8 s on Ingolstadt), so `test/world/map.test.js` takes about 2 minutes.

## Appendix AH — Journeys with native rural legs and the journey API (plan section D, stages T2 and T3)

T2 makes `rural` a journey leg: the engine's own road generator drives it, and the plan's guided legs join it at run time. T3 adds the journey to the API and the World panel. With no world, and in every world without a rural leg, the road is byte for byte what it was.

### AH.1 Summary

| Gate | Result |
| --- | --- |
| ≥ 300 seeds × 3 specs, zero proximity violations | **Pass: 900 runs, 0 violations made by the journey.** Specs `journey:rural@2km>suburban@1500m>urban@1km>highway`, `journey:highway@3km>rural@2km>suburban` and `journey:suburban@1500m>urban@1km>rural`, seeds 0-299 (`seedOf`), 1,500 nodes driven each. Both `SELF_PROXIMITY` rules, turn aware, over every node the car passed: no violation involves an entry, guided or bail-out node. The native stretches themselves break the rules 72 times (hard) and 2,194 times (cosmetic) times, as the plain rural road does (seed `78dd177f`, no journey: 3 hard and 97 cosmetic over the same distance); those belong to the engine's generator, not to the journey |
| Generation always progresses | **Pass.** In every run the road kept at least 1,000 nodes (the engine's safe horizon) ahead of the car; no "Midline reset violation". The longest wait for a new farthest node was 1,759 gate calls (a native retraction of a few hundred nodes and its rebuild) |
| Bail-outs < 2 % of rural legs | **Pass: 3 of 900 rural legs (0.33 %).** All three are the safety net (5,000 calls): two rural first legs stuck at the road's start (`db259964`, `6031ad0d`; the road-start floor, added after the sweep, now bails them out at node 6 within 235 calls, with the same gates passing) and one cycle deep in a rural last leg (`2a015efa`). Latches: 600, none waited for the heading or the proximity check, none forced |
| Loader and incremental node tables identical | **Pass: 0 runs differ.** Each run was loaded again at node 900 and driven to the same node; every node both kept behind the car has the same x, z and heading |
| The rural road unchanged | **Pass.** `?world=rural`, seeds `Hanne!` and `3b2f86cd`: all 2,002 live nodes after 1,500 driven (i, x, y, z, heading) equal the bundle before T2 (pinned in `test/world/journey-rural.test.js`). `test:build` reproduces the main bundle |
| Browser equals harness | **Pass.** `journey:rural@2km>suburban@1500m>urban@1km>highway` and `journey:highway@3km>rural@2km>suburban` on `3b2f86cd`: the browser's nodes 100-2,000 and its segments equal the harness's to the last digit |
| T3: `worldLeg` at each boundary | **Pass.** In the browser the autopilot drove from the rural leg into the suburban one; `worldLeg` fired at node 268 (`{ index: 1, kind: 'suburban', from: 0 }`) and telemetry gave `road.leg: { index: 1, kind: 'suburban' }` |

### AH.2 The offline harness

`test/world/engine-harness.js` runs the engine's own road generator (`ul`, the midline) and heightmap (`wi`) in a Node VM, sliced out of the **built** main bundle with every patch, beside the built world bundle. THREE is a stub except its vector classes, which repeat three.js's arithmetic. It builds the Hills heightmap through `WR_terrain` / `WR_heightmap`, finds node 0 as the engine does (or `WR_pose0`), runs the loader to its end (retrying from a new origin as `buildMidline` does) and drives the car one node every 20 frames with the midline's `update()` each frame. Its nodes equal the browser's (AH.1). `test/world/journey-sweep.js` runs the go / no-go sweep on it (`--seeds`, `--from`, `--drive`, `--resume`, `--spec`, `--json` for one line per run); 900 runs took about 2 h on six processes (median 4.5 s a run, at most 66 s), most of it in the suburban building planner.

### AH.3 The runtime

`packages/world-plan/src/journey/runtime.js` (pure, `JR_` / `jr`, `JOURNEY_RUNTIME_VERSION` 1, rules in `JOURNEY_RUNTIME_RULES`) keeps the live road as segments, each steering from its first tail node on:

| Segment | Steers | Ends |
| --- | --- | --- |
| `native` | The engine's generator | Its tail crosses the next boundary `U_i` (the latch), or a bail-out |
| `entry` | Equal steers of at most 0.12 back to the axis heading (radius ≥ 180 m), then straight; 30 nodes at least | On the axis heading, at the next leg's first plan node |
| `guided` | The plan's steers, node for node, through every guided leg | On a guided leg's last node when a rural leg follows (the hand-back) |
| `bail` | Toward the axis heading, steers of at most 0.25, 40 nodes | The generator takes over again |

- **Latch.** The first tail past `U_i` latches unless the generator is bridging (it waits), the heading is more than 1.2 rad (69°) off the axis (it waits up to 60 nodes), or the entry and the next leg's first 160 nodes would come near the last 320 nodes of road (`checkSelfProximity`, both rules, turn aware, compared with what that road already does by itself; checked every 4 nodes). After 240 nodes it latches whatever the check says (`stats.forced`; none in the sweep).
- **Hand-back.** On a guided leg's last node (its lead-out's end, on the axis) the generator takes over, its state reseeded once as after a retraction to the tail: no anti-target, no bridge, origin side from the heading, turn trackers refilled. The floor (seam G2) keeps every later retraction at or above that node, so the generator never retracts into the guided road.
- **Bail-outs.** A native stretch bails out when its tail retracts to its floor more than 8 times (`floorHits`; a rural first leg's floor is the road's start, node 6, where the engine alone would restart the road at another heading, its *Bad seed* branch, which G3 turns off because the plan needs node 0's heading), runs more than 20 m behind its hand-back in u (`fenceBack`), or makes no new farthest node for 5,000 gate calls (`stall`, a safety net). The first rule replaced a 600-call stall rule. That rule counted the generator's own long retractions as stalls: it retracts up to ~500 nodes and rebuilds them, which takes ~900 calls on the plain rural road too, and it bailed out of 30 % of rural-last legs.
- **Reseed once.** A stretch reseeds the generator on its first call only. A tail retracted back to the floor keeps the generator's own state; reseeding it there erased the growing retraction and the emergency bridge that get it away, and seed `2b4a0f15` replayed the same 450 nodes until the safety net fired.
- **Mapping.** `map(n)` turns a live node into `{ leg, p, seg }`: a rural leg's nodes stand for its placeholder's nodes, held short of the entry's, so the next leg's lanes, limit and roadside gap begin where the compiler's tables put them; guided nodes map one to one. `legStart(i)` is the live node a leg began on. Stamps, decoration, the leg event and the suburban and urban scenery (`source-journey.js` takes each leg's start lazily) all go through it.
- **Determinism.** Every answer is a function of the calls so far, and the engine's calls are a function of the seed, so a resume rebuilds the same road (AH.1).

### AH.4 Engine seams

All are identity on a world without a rural leg (`WR_gateC()` is constant per page).

| Seam | Change |
| --- | --- |
| G1 | The guided steer patch asks `WR_gate(this)` instead of `WR_on()`: a per-node answer (`WR_gateV` carries the steer; `WR_reseed` resets the generator on a hand-back or after a bail-out) |
| G2 | `pl.resetIndex = Math.max(si.tail.i - pl.revertDistance, WR_floor())` |
| G3 | The loader's *Bad seed* restart is off on gated worlds (its threshold depends on the resume node) |
| Bridge heights | `WR_rawY` / `WR_rawD2`: on gated worlds the bridge code reads raw node heights. Upstream it read smoothed heights in a running game and raw ones during a load, so a load at a resume node built another road after a bridge |
| `WR_begin` | Passes the start pose, so the journey's axis frame and its relief bands (`live.origin`) are known before the first steer |

Relief: a rural leg stands on the native Hills topography of the menu's level (`TERRAIN_NATIVE_LADDER`, `terrainRung('rural', level)`, smoothing window 7), and the bands between it and a neighbouring leg's profile are hosted in the rural leg. A rural leg gets one 3 m lane each way at 100 km/h and no decoration table, so the engine's roadside, walls and bridges return by themselves.

### AH.5 API and panel (T3)

- `world.kind: 'journey'` with the new key `world.journey` (the legs, `rural@3km>suburban@2km>urban@1km>highway`; it implies the kind), `world.hand: 'right'` with it; `PromptDrive.world.journey()` (the plan, the leg under the car and the runtime's segments, starts and stats; `null` elsewhere).
- Event `worldLeg` `{ index, kind, node, from }` at the start and at every boundary; telemetry `road.leg` `{ index, kind }` (`WorldRoads.journeyLeg()`).
- The World panel's journey form is a leg editor: one row per leg (kind, length in km, at least the kind's shortest leg; the last leg endless), add and remove, at most 12 legs; the spec field mirrors the rows and refills them when typed. `api-test.html` offers *Journey (legs…)*.
- Tests: `packages/world-plan/test/journey-runtime.test.js` (latch, waits, entry, mapping, hand-back and floor, the three bail-outs, retraction and reset, the proximity check), `test/world/journey-rural.test.js` (the rural pin, the registry and three engine runs with resume) and a journey case in `test/world/api.test.js`.

### AH.6 Known limits

- **A rural leg's length is axis progress.** `rural@2km` ends where the road has come 2 km along the axis; the road driven is longer, by as much as the generator winds.
- **Cycles inside a native leg.** Rarely (1 in 900 runs) the generator cycles far from any floor; the 5,000-call safety net then bails out where it is stuck, which in a running game is about 80 s of frames while the car drives on the road already built.
- **Native self-proximity.** The engine's own road comes near itself now and then, journey or not (AH.1). The runtime keeps journey-made nodes off it, but does not change the generator.
- **Sweep time.** A run with a long suburban leg takes up to a minute in the harness, almost all in the suburban building planner, so `journey-rural.test.js` keeps to three short runs.

## Appendix AI — Grade separation and the Eichstätt validation (plan section E, stages E6 and E7)

E6 lifts one street over the other where two cross without a shared vertex, and the open world keeps each wheel on its own layer. E7 validates the hilly Eichstätt pack end to end. Both `elevation.json` files were rebuilt with solver version 2 and repinned; no pack, route, corridor or content file changed.

### AI.1 Summary

| Gate | Result |
| --- | --- |
| All crossings ≥ 5.5 m apart | **Pass.** Ingolstadt's 11 crossings clear 5.5 to 7.1 m (`report.clearMin` 5.5, `report.level` 0). Eichstätt has none |
| Zero layer flips at 30 / 50 / 70 km/h | **Pass.** Each crossing driven on both streets, both ways, ±60 m, a wheel 1 m off the centre line at 60 frames a second, with the previous frame's height as its reference: 47,024 frames, 0 flips, at most 0.083 m from the street's own profile (`packages/world-plan/test/relief.test.js`). In the browser the autopilot drove under Schillerbrücke on Donaulände at 45 m and over it at 50.5 m |
| Eichstätt relief ≥ 90 m | **Pass.** 192 m in the pack; the loop climbs 113 m |
| ≥ 95 % of routable length within ceilings, the rest listed | **Pass: 99.97 %.** 30.5 m of 89.0 km over a ceiling, all residential (4 edges flagged for grade, up to 15.1 % against 14 %; listed in `report.flagged`) |
| Valley → plateau → valley loop without a reset | **Pass** (open world, AI.4) |
| 5 km open-world autopilot run on Eichstätt (AG.8) | **Pass**, the same run: 4,917 m, 0 resets |
| Pins, licences, credits | **Pass.** Both elevation pins updated in `WORLD_MAPS` and `WORLD_OPEN_PACKS` (compared with the files by `test/world/open.test.js` and `map.test.js`); Eichstätt ships `LICENSE`, `NOTICE.md` (ODbL) and `ELEVATION-NOTICE.md` (DGM1, CC BY 4.0), and the loader shows both credits |
| Existing worlds | `world:check` rebuilds both files byte for byte; with no crossings (Eichstätt, every fixture) v2 gives v1's heights, only `solverVersion` and two report fields differ |

### AI.2 The solver (`EL_SOLVER_VERSION` 2)

Version 1 held each crossing at one height, so a bridge's deck was pulled down to the street it crosses and the road beside each bridge left the terrain model (the 0.345 m rms of AG.1).

- **Order** (`elCrossOrder(a, b)`): the higher OSM `layer` goes on top; at equal layers a bridge goes over a plain street, which goes over a masked (real) tunnel. Two streets of the same kind at the same layer stay level (`up` null, reported in `report.level`).
- **Clearance**: an inequality `(y_upper − y_lower) ≥ EL_LIMITS.clear` (5.5 m) at the crossing's stations, weight `crossWeight` (1e7), switched on in the refine loop only when it is short (an active set like the grade ceilings). The sparse pattern is reserved on the first pass, so activation never changes the factorisation's shape.
- **Data**: where neither street is masked, the upper street's terrain data fades out within `crossSpan` (15 m) plus the taper, so it may rise off the ground there.
- **Output**: each crossing gets `up` (`'a'`, `'b'` or null), `ya` and `yb`; the report gets `level` and `clearMin`.

### AI.3 The open world (`OPEN_RELIEF_VERSION` 2)

`open/relief.js`:

- **Which street a wheel is on.** Where a bridge, a tunnel or a deck street is among the candidates, `oeCarriage(rel, x, z, yRef)` takes the street whose surface lies nearest below `yRef + OE_LIMITS.climb` (2.5 m), and keeps candidates within `layer` (2 m) of each other as one layer. Without a reference it takes the top one. Elsewhere nothing changed. The engine passes the car's own height (`WR_openGround`, `WR_openHeight(x, z, yRef)`; `getHeight` passes the object's y), so a car under a bridge stays under it.
- **Decks.** An upper street is a deck within `(hw + bench + shoulder) / max(sin θ, 0.35)` of each crossing (θ the crossing angle), wherever it stands more than `deckOver` (1 m) above the ground. `oeIsDeck(rel, s, along)` answers it. A deck's stretch is left out of the ground, so the ground under it is the lower road's and its verge, not an embankment.
- **Open cuts.** A real tunnel no longer than `cutMax` (80 m) is drawn as an open cut: its street joins the ground like any other.
- **Drawn decks and piers.** `oeDecks(rel)` gives per tile each deck stretch (left and right edges) and a pier either side of the lower road, beyond its carriageway by `pierGap` (1.5 m). `source-open.js` merges them with the water works, and `mkWaterWorksArrays` draws them with the bridge kit (dry piers stand on the ground, 0.5 m into it).
- **Every part on its own street.** Ribbons, sidewalks, railings, decks, piers and portals now take their own street's height (`oeOnStreet(rel, si, x, z)`, passed as `src.heightOn` and `dims.streetAt`). This also fixed an E4 bug: on a relief pack the water bridges' decks and railings were read from the ground at the deck's edge, up to 7.5 m below the road.
- `open().relief.stats` adds `crossings` and `decks`.

### AI.4 The Eichstätt loop

`?world=open:eichstaett-01@2026.12` from the pack's start, autopilot on, then `world.route({ waypoints: [{ vertex: 1662636118 }, { vertex: 1834747367 }] })`: from the valley floor near the station (44 m) up to a junction on the plateau (155 m), and back down to Bahnhofplatz. The planner took 68 arcs over 4,767 m; the car drove 4,917 m in 712 s (it was already moving when the route was set) and reached 157.6 m. `world.route().stats`: 0 resets, 0 lost, 0 stuck, 0 off-street and 0 wrong-way frames, peak lateral acceleration 2.84 m/s², 0 frames over the limit, step time at most 11.8 ms. `worldDriveEnd` fired at Bahnhofplatz.

The first attempt found a bug: the route planner could choose a street that runs out of the town box, and the town edge is a wall (WP22), so the car stopped against it on the plateau at x 1,401. `planRouteFrom` now takes an optional `allow(arc)` test, and the open world's `odRoute` passes one that keeps routes to streets lying wholly inside the town (`odInTown`, a mask built on first use). The drive's own draws already kept to the core, so they and `OPEN_DRIVE_VERSION` (which names their random stream) are unchanged. The plateau's highest junctions (186-203 m) can be reached only over streets that cross the town edge, so the loop's top is the 155 m junction; the pack's 3 × 4 km box is the limit, not the drive.

### AI.5 Tests

- `packages/world-plan/test/elev-solve.test.js`: the order, a bridge's clearance, an upper street that keeps its data, a tunnel under a street, level crossings; with no crossings the v1 heights (the golden hash changed by the version and the two report fields only).
- `packages/world-plan/test/relief.test.js` (new, the committed Ingolstadt pack): the document's 11 crossings and their clearance, the drive through every crossing, the top layer without a reference, each street's own height, the ground under a deck and beside it, the decks and piers.

### AI.6 Not done

- **Dry decks have no railing** a car can hit; only bridges over water carry the thin-wall parapet (WP23).
- **Map worlds** do not separate grades: a route crossing another street without a shared vertex would still drive the engine's single road at its own height, and the far grid has no deck. Neither committed route crosses one.
- **Network traffic** follows the layered surface through `getHeight` but does not pitch (AG.8).
- The plateau's top junctions lie outside Eichstätt's town box (AI.4); a larger box would need a new pack import.

## Appendix AJ — Relief ladder version 2 (road complexity you can see)

Road complexity on the highway, suburban and urban scenes picks a relief rung (plan section C, `TERRAIN_LADDERS` in `packages/world-plan/src/terrain.js`). The live change always worked, from the scene menu and from the API (`scene.topography`): the engine rebuilt the terrain and the road's heights on the same plan. But version 1's rungs were a third of what a driver notices. On seed `relief1` the urban road at `hard` climbed 40 m over 20 km with grades under 3 %; the rural road climbs 221 m with grades up to 23 %. `TERRAIN_LADDER_VERSION` 2 keeps each kind's layers (a seed keeps its hills, only taller) and raises the height scales:

| Kind | Layers | Height scales (straight … hard) | Ceiling |
| --- | --- | --- | --- |
| highway | 3 km / 1 km / 333 m cells | 10, 22, 34, 44, 54 (was 6-38) | 8 % (was 6 %) |
| suburban ("village hills") | 1.5 km / 500 m | 8, 35, 65, 95, 130 (was 5-56) | 23 % (was 10 %) |
| urban | 3 km / 750 m | 0, 35, 70, 105, 140 (was 0-42) | 18 % (was 8 %) |

Measured with the engine's heightmap over 8 seeds and 17 km of corridors (steepest / typical (95th percentile) grade / largest climb within 2 km): urban `hard` 16.2 % / 6.8 % / 164 m, suburban `hard` 21.4 % / 7.9 % / 124 m, highway `hard` 7.5 % / 3.4 % / 65 m. Ground under and beside the road stays above 29 m on every rung. Crest acceleration stays under 0.4 m/s² at 50 km/h in town and 1.25 m/s² at 120 km/h on the motorway (`test/world/terrain.test.js` now allows 1.3). Suburban `casual` is the old `gentle` profile.

In the browser, seed `relief1` at `hard`: urban 132 m of relief (40 m in v1) with 9 % streets, suburban 64 m with 10 % lanes, highway 72 m within 5 % on the stretch built. FLAT and STEEP now look plainly different, and a live change rebuilds them.

**Buildings on slopes.** `ScMapLayer` used to stand a building on the highest corner of its footprint, with a plinth down to the lowest. On a 16 % street that left up to a storey of bare wall on the downhill side. The floor now stands halfway up (`max((hi + lo) / 2, hi − SC_MAP_BURY)`, 2.5 m), the uphill side going into the ground, and the plinth still runs down to the lowest point. Level ground is unchanged, and so is every plan hash; only the meshes move. Map and open worlds with elevation get the same rule.

**Journeys.** The rungs' base levels now differ more (urban `hard` 142 m, suburban 103 m, highway 95 m), so the relief bands between legs grow by the existing rule (the step adds at most 1.5 % of grade, capped at half the hosting leg): urban > highway 3.1 km on the endless highway, suburban > urban capped at half the suburban leg, where the step adds up to 5.6 %, still under both kinds' ceilings.

**Not changed.** The plan view of a guided road does not depend on the level (plan section C), so a motorway's curves stay those of its seed. The rural road differs: its generator steers round its hills, so there the level changes the curves too.

## Appendix AK — Journeys built leg by leg, and live edits

A journey used to be fixed when it loaded: `rural@2km>suburban@600m>highway@1km` only works if the whole drive is known in advance. Two additions let a driver, or an agent, build it as they go.

### AK.1 Road complexity per leg

A leg may name its own rung: `kind:level@length` (`suburban:hard@2km`, levels `straight` … `hard`). A leg without one follows the scene's road complexity, as before. `parseJourneySpec` returns `level` per leg (`null` when absent), `compileJourney` marks each leg `own`, and the facade's `journeyRungs` takes the leg's own level first. The spec text and id of a journey without levels are unchanged, so no golden hash moved. `world.list().journey` adds `maxLength`, `maxLegsLive`, `levels` and `levelLabels`.

### AK.2 Why an edit takes the road back

The engine builds its road far ahead: about 2,000 nodes (20 km) past the car, and the near grid, the road meshes, the far grid's lookahead and the fine samples are built from the first ~200 of them. So an edit cannot just change the plan past the car; the engine has already built part of what the edit changes. It can, however, take its road back: it does so natively (`extendMidline` retracts the tail when it runs into trouble, and `roadController`, `scene`, `nearGrid` and `farGrid` all handle the reset). A manual retraction to 200 nodes past the car, in the browser, regrew identical nodes (largest difference 0) with no error.

### AK.3 The cut

`WR_retractFloor()` (`build-main.js`) is the lowest node the engine may cut: the largest of the car's node, the near grid's LOD nodes, `roadController.farIndex`, `farGrid.checkIndex` and `discretisedTail`, plus `WR_RETRACT_MARGIN` (20). It is about 200 nodes (2 km) past the car. The scene's wall, sign and bridge controllers look at most 95 nodes ahead and stay inside it.

`WorldRoads.journeyEdit(input)` takes the lock `k` as the floor plus `JOURNEY_EDIT_MARGIN` (10) and checks the edit there (AK.4). Once it passes, the facade's `_retractWant()` names `k`. At the top of the midline's next `update()`, `WR_retractNow` then does the following:

- It refuses when `k` is below the floor or on a bridge. The facade then asks again up to 8 times, 30 nodes further on after a bridge.
- It walks the tail back to `k` and fixes the smoothing window as the engine's own retraction does.
- It re-seeds the generator's turn trackers (`WR_reseed`).
- It reports a reset, so every engine part runs its `handleMidlineReset`.
- `WR_farForget` cleans up the far grid:
  - it drops the sunk road tiles round the removed nodes;
  - it moves the overlap check back 30 nodes;
  - it deletes or clamps the cells' entry and exit nodes as the engine does;
  - it repoints every loaded far cell, and its wall renderer, that held a removed node to the new tail, and rebuilds that cell.

  The removed nodes keep their forward links. Once the new road grows past their indices, the far wall renderer's walk (`ti`) from a stale node ran off the end of the old chain. The browser test found this as a `TypeError` in `buildNextWall`.
- `WR_regrow` then extends up to 8 nodes a frame, and the overlap walk catches up as fast, until both are 1,000 nodes ahead again. The far grid stages no cell while its overlap check is behind.

The facade hears the outcome through `_retractDone`.

### AK.4 What may change

`journeyEditInfo(plan, lock, uMin)` and `editJourney(plan, edit)` (`journey/plan.js`) apply these rules:

- **Legs before the lock leg** keep their kind, level, length and draw.
- **The lock leg** keeps its kind, level and draw. It may take another length only if its own end is not yet on built road (`open`).
  - On a guided leg, its cut must lie past the lock.
  - On a rural leg, its tail must not have crossed its boundary yet (`runtime.fixedAt(k)`).

  The new length must be at least the larger of two values: the kind's minimum, and what the road up to the lock needs. A guided leg needs `(lock + 1 − node0) · 10 m` of road. A rural leg needs the farthest axis distance its live road has reached (`uMin`).
- **Every leg after the lock leg** is replaced. The journey may grow to 64 legs (`maxLegsLive`).

The recompile pins each kept leg's draw (`opts.draws`). It then checks that every kept leg starts where it did, and that every steer up to the lock is unchanged (`edit_unsafe` otherwise).

The facade checks from `JOURNEY_EDIT_LEAD` (35) nodes past `k`, not from `k` itself, because a leg's lanes and roadside change 30 nodes before its end (`JOURNEY_SLOW_LEAD`). That keeps every node already stamped under the table it was stamped with.

Codes: `too_short`, `too_late`, `bad_spec`, `bad_edit`, `edit_unsafe`. The facade adds `edit_pending`, `not_ready`, `no_journey` and `not_applied`.

### AK.5 Applying it

`journeyApply` makes these changes:

- **The plan:** it swaps the plan and recomposes the lane and decoration tables, then calls `runtime.replan(plan, k)`. That drops the segments the runtime decided past `k`, and a pending latch.
- **The relief:** `journeyBands(level, keep)` keeps every band of a boundary before the lock leg's end. It also keeps the lock leg's own band, if that band started on ground already built (the farthest axis distance of the nodes from 200 behind the car to `k`, plus 300 m) and still leads to the right rung. It lays out the other bands by the usual rule, but none of them starts on built ground. The rungs live in an append-only list (`worldJourneyLive.profiles` / `names`), which `WR_blend` reads lazily: a new rung gets its heightmap when it is first asked for. The list starts over only with a new road (another seed or level). `WR_farRegen` rebuilds the loaded far cells that reach the first band that changed.
- **Scenery:**
  - The clear raster drops every cell cleared by a node past `k` (`createClearRaster().truncate`), and so does the building raster.
  - A new building source takes over the old one's chunks that end before `k` (`adopt` in `source-suburb.js` and `source-journey.js`), with their placement. Buildings are built only 80 nodes ahead, so the ones round the car stay.
  - Every journey has the building source and both street kits ready, so an edit can add a suburban, urban or highway leg to any journey.
- **Events:** the facade emits `journeyEdit`, which the API forwards as `worldJourneyEdit`.

### AK.6 Status

`WorldRoads.journeyStatus()` (API `world.journeyStatus()`) reports what an editor needs:

- the leg under the car: its kind, level, whether it is the leg's own, and its length (`measure` `road` or `axis`);
- metres driven: road metres from the leg's start;
- metres left:
  - on a guided leg, the plan nodes to its last node (including the turn back to the axis);
  - on a rural leg, the axis distance to its boundary;
- every leg, with its live start node;
- `editable`: the lock leg, whether its length can change, its minimum length, and the metres ahead of the car where the edited road starts;
- the limits.

`worldLeg` now carries `level` and `length`, and telemetry `road.leg` carries `level`.

### AK.7 The test console

The **Map & world** group edits a journey before it starts. Each leg is a row with a scene, a road complexity ("Scene default" or Flat … Steep) and a length in km. The row shows its kind's minimum (and that a rural leg is measured along the axis). Rows can be reordered and removed, the last one is endless, and the text field stays in step with the rows.

**Journey (live)**, polled every second, shows:

- the leg under the car, with a progress bar and the metres driven and left;
- a strip of every leg: past legs dimmed, fixed ones locked;
- how far ahead changes start, and which leg;
- that leg's length field with its minimum, or why it is fixed;
- rows for the legs after it.

**Apply to the road ahead** sends the edit; the panel refills when `worldJourneyEdit` arrives.

### AK.8 Verification

- **Package tests:** `packages/world-plan/test/journey-edit.test.js` (9 tests) covers per-leg levels (parsed, and changing no steer), a pinned draw, ending the endless last leg, a lock leg ending later but never sooner than its road allows, replacing the legs after it, an empty edit, a rural lock leg ending past its live road, and edits checked as specs that grow past 12 legs. The spec-parsing assertions in `journey.test.js` gained `level: null`. `test/world/api.test.js` now expects a runtime on every journey, and `level` in `journeyLeg()`.
- **Browser, seed `legs1`, `journey:suburban@1km>urban@1km>highway`, autopilot on:**
  - The edit `{ length: 2000, legs: [suburban@2km, urban:hard] }` cut 1,790 nodes at node 218 and regrew them to 2,000 ahead.
  - Every rebuilt node's width and roadside matched the edited tables, with node spacing 9.78-10.00 m and no steer error.
  - A fresh page started on the edited spec with the same seed built the same road: every node within 0.7 mm in plan view. Heights matched too, once the band rule in AK.5 stopped forcing the new band past the boundary; the only difference, 0.41 m at node 2075, lay in the fresh page's unsmoothed tail when it was recorded.
  - A second edit added a rural leg: the native road took over at node 819, latched into an entry at 1050 and handed over to the guided urban leg at 1080.
  - After the stale-node fix in AK.3, 35 s of regrowth past the removed indices logged no error.
  - The test console's editor sent an edit from the UI, and the panel showed it applied.

### AK.9 Not done

- **Edits last only for the page.** A reload drives the journey as configured; saved progress belongs to the configured journey's id, so a resumed edited journey would resume on the original legs.
- **The lock is about 2 km ahead of the car.** It cannot come closer: the near grid, road meshes and far grid are built that far.
- **The engine's height smoothing** at the cut uses the regrown nodes, as after its own retraction. That gives the same heights as a fresh journey, but only past the smoothing window (7 nodes).

## Appendix AL — OSM clean-up and the map inspector (WP28)

Driving the relief packs (Ingolstadt, Eichstätt) in the open world shows problems that come from how OSM data becomes surfaces:

- grass and water over the road;
- buildings a street runs through, drawn solid, while the car drives through them;
- road pieces that look cut;
- sidewalks through buildings;
- bridges with no railing, so cars fall off.

This appendix first records why each happens (AL.1), then the plan (AL.2-AL.10), then what was built (AL.11 on).

### AL.1 Causes, measured

A first audit sampled every ribbon and pad of both packs at five points across each ribbon section (478,104 samples in Ingolstadt, 233,361 in Eichstätt):

| Report | Cause | Measured |
| --- | --- | --- |
| Grass over the road | The ground raster (5 m cells) is built from an inverse-distance blend of nearby streets eased to the terrain model. Nothing keeps it below the paving it lies under: at junctions the pads are planes and the blend is not, and a cell's far corner can stand above a road in a cut. The ribbon is lifted only 2 mm per class rank, a pad 25 mm. | Ground above the drawn paving by more than 2 cm at 5,077 samples in Ingolstadt (up to 3.1 m) and 7,310 in Eichstätt (up to 1.2 m) |
| Water over the road | A wet tile's water is one quad over the whole tile, at the lowest level of its water zones less 0.3 m. Any street in that tile lower than the water is covered: on Eichstätt's slopes, a pond on the plateau covers the streets below it. | 1,513 samples (Ingolstadt) and 572 (Eichstätt) under their tile's water |
| Buildings with passages | A building that a carriageway enters more than 1 m deep is not solid (WP22), so the car drives through, but it is drawn whole. | 50 such buildings (Ingolstadt), 65 (Eichstätt) |
| Sidewalks not clean | A sidewalk section is left out only where its middle or outer edge lies on another carriageway or a pad. Buildings, water and its inner edge are not tested. | 1,042 of 72,032 sidewalk samples inside a solid building (Ingolstadt), 1,855 of 39,511 (Eichstätt) |
| Bridges without railings | Railings (and their thin walls) are built only on a bridge's stretch over water (WP23). Dry bridges and the decks over grade-separated crossings (E6) have none. | 5 dry bridges of 9 (Ingolstadt), 3 of 9 (Eichstätt), and every crossing deck |
| Road pieces oddly cut | Mostly the ground showing through (the first row). Where it is not, the audit's gap test (AL.3) finds and lists it. | Measured after C2 |

No street of either pack runs inside a water zone, so the water problem is drawing, not data.

### AL.2 Principles

- **The pack stays as imported.** OSM data is never edited in place. Automatic clean-up runs when the open world builds its index and surfaces (C2). Manual fixes are a separate, pinned file applied on top (C3). A pack id, its routes and its content maps do not change.
- **Physics reads what is drawn.** Every fix to a surface is made where the physics also reads it (the raster, walls, the surface rule), never in the mesh alone.
- **Measured before and after.** The audit (C1) is pure and gives the same numbers in Node, in the tests and in the viewer.
- **Opt-in by version.** `OPEN_VERSION` 4 → 5 and `OPEN_RELIEF_VERSION` 2 → 3. Map (route) worlds, the rural road and every other pin are unchanged.

### AL.3 C1 — the audit

`packages/world-plan/src/open/audit.js` (`OA_` / `oa`, pure) checks an open-world index, with its relief when the pack has one, tile by tile, and returns `{ version, counts, issues }`. Each issue is `{ kind, x, z, severity, ref, value, note }`:

- `ref` is the street, zone or building it concerns;
- `value` is the measured amount;
- issues closer than 10 m are merged into one, keeping the worst.

| Kind | Test |
| --- | --- |
| `ground` | Drawn ground above the drawn paving (ribbon or pad) by more than 2 cm |
| `water` | A water surface above the paving within its own reach |
| `gap` | A point of a street's carriageway covered by no ribbon and no pad (the ribbon's end, a pad's corner) |
| `walk` | A sidewalk section on a building, water, another carriageway or a pad |
| `passage` | A street through a building that is drawn solid |
| `rail` | A bridge or crossing deck with an open side |
| `steep` | A street over its class's grade ceiling (the elevation report's flags) |
| `layer` | Two carriageways crossing without a shared vertex closer than 5.5 m apart (E6) |

`npm run world:audit -- --pack <id>@<ver> [--json]` prints the counts and the worst issues. `packages/world-plan/test/audit.test.js` pins the counts of both packs after C2: `ground`, `water`, `walk`, `passage` and `rail` must be 0.

### AL.4 C2 — the paving stays on top

`oeRasterSteps` ends with a depression pass:

- **Where it runs:** at about every metre of each ribbon and pad in the tile.
- **What it does:** it lowers the four corners of the raster cell under each point to the drawn paving there, less `OE_LIMITS.under` (0.05 m as built).
- **Why that is enough:** a raster triangle interpolates its corners, so the drawn ground then lies below the paving at every point sampled. The physics reads the same raster, so a wheel that leaves the road steps down at most 0.05 m beside it.
- **Where it does not run:** decks over crossings and bridges keep the ground under them.

### AL.5 C2 — water where the water is

A wet tile's water is drawn from its water zones only:

- each zone is clipped to the tile (plus `SC_OPEN_PAINT_MARGIN`) and triangulated;
- each zone is drawn at its own level, less 0.3 m, instead of one quad at the tile's lowest level;
- the quay walls and the alpha-cut ground stay as they are.

A street lower than a pond beside it is no longer covered.

### AL.6 C2 — sidewalks

`owWalkMaker`'s `blocked` test checks three points of each section: the kerb edge, the middle and the outer edge. A section is blocked if any of them lies:

- on another carriageway (as before);
- on a pad (as before);
- in a solid building;
- in water.

Runs shorter than `walkMinLen` are dropped as before, and `OW_LIMITS.walkNear` is unchanged.

### AL.7 C2 — railings on every bridge

`owBridgeWorks` builds railings and thin walls along every bridge street's whole span between its pads, not only over water. Piers and decks are still built over water only. As before, no railing stands on another bridge's carriageway (a median).

On relief, `oeDecks` also gives railings along each crossing deck. Their thin walls are added to the index's wall grid when the relief is tied to the index (`oeCreate`), so the car meets them like a bridge's.

### AL.8 C2 — passages through buildings

A building that a carriageway runs through (`open: 'street'`) is drawn in pieces:

- **The parts beside the passage**, full height. Each is the footprint clipped to the outside of the corridor, which is the street's carriageway plus `OW_LIMITS.passageSide` (0.5 m) on each side, straight between the points where the street enters and leaves the footprint.
- **The part over the passage**, from `OW_LIMITS.passageClear` (4.2 m) to the roof. It is the footprint clipped to the corridor.
- **A street that ends inside**, as a garage or courtyard entrance does: the corridor ends 1 m past the street's end, and the part beyond it stays full height.

Each part is an ordinary building record (`part: 'side' | 'over'`) with its own triangulation, so `mkArrays` draws it as it draws any building. The physics already treats the building as open. The walls of the side parts remain, because the corridor already leaves the carriageway clear.

### AL.9 C3 — corrections

`worlds/<id>/<ver>/corrections.json` is optional and pinned by `correctionsSha256` on the pack's `WORLD_OPEN_PACKS` entry. It fails closed like the elevation: a pack pinned with corrections and missing them does not load. `packages/world-plan/src/open/corrections.js` (`OC_` / `oc`, pure) validates it and applies it to the decoded world before `owIndex`. It has this shape:

```json
{
  "format": 1,
  "world": { "sha256": "<pack id>" },
  "streets":   { "<edge id>": { "drop": true, "bridge": true, "tunnel": false, "layer": 1, "width": 7.5, "rail": "none|left|right|both", "walks": "none|left|right|both" } },
  "zones":     { "<zone id>": { "drop": true, "kind": "grass" } },
  "buildings": { "<building id>": { "drop": true, "passage": true, "solid": true, "height": 12 } },
  "ground":    [{ "x": 0, "z": 0, "r": 20, "dy": -1.5, "note": "..." }],
  "notes":     { "<issue key>": "accepted: ..." }
}
```

- **`streets`, `zones` and `buildings`** change the decoded world: a field on an edge, zone or building, or dropping it.
- **`ground`** raises or lowers the terrain model in a disc (smoothstep falloff), for a wall or an embankment the terrain model gets wrong.
- **Elevation:** `npm run world:elevation -- --pack … --corrections` applies the file before solving, so bridges, tunnels, layers and `ground` reach the solved heights too. `elevation.json` records the corrections' hash, and `world:check` rebuilds both offline. A change to the file therefore means new `correctionsSha256` and `elevationSha256` pins in the same commit.
- **`notes`** marks an audit issue as reviewed and accepted. The audit then counts it apart, so it stops showing as open.

### AL.10 C4 — the inspector in the world viewer, and acceptance

**The inspector.** `tools/world-viewer/inspect.js` runs the audit in the browser on the pack the viewer shows, with its elevation and corrections:

- **Issues panel:** counts by kind, each a filter, and a list sorted by severity.
- **Overlay:** a marker per issue on the map.
- **Selecting an issue** zooms to it and shows what the audit measured.
- **Actions for an issue's street, zone or building:**
  - drop it;
  - mark it as a bridge or a tunnel;
  - set its layer;
  - add railings;
  - make it a passage;
  - lower or raise the ground under it;
  - accept the issue.
- **Clicking the map** selects the street, zone or building there, so it can be corrected without an issue.
- **Draft:** every action edits a draft stored in `localStorage['pd-world-corrections:<pack>']`, and the audit runs again on the corrected index.
- **Drive here** opens the game on the selected spot (`&openStart=`) with the draft (`&fixes=draft`); the game applies an unpinned draft only when asked, as `?map=draft` does.
- **Export** downloads `corrections.json`; committing it with its pins and rebuilding the elevation make it permanent.

**Acceptance.** On both relief packs:

- the audit counts 0 `ground`, `water`, `walk`, `passage` and `rail` issues, and every `gap` and `layer` issue is fixed by a correction or accepted with a note;
- a drive of 5 km on the autopilot (Eichstätt's valley loop and Ingolstadt's old town) shows no ground or water over the road and no reset;
- the open-world tests, `world:check` and the rural pin are green.

### AL.11 As built

Where the build differs from AL.3-AL.10, the build is right:

- **Versions:** `OPEN_VERSION` 5, `OPEN_RELIEF_VERSION` 3, `OPEN_DRIVE_VERSION` 4 and `OPEN_CONTENT_VERSION` 2 (the drive and the content maps read the fitted widths below). New: `OPEN_AUDIT_VERSION` 1 and `OPEN_CORRECTIONS_FORMAT` 1.
- **Paving on top (AL.4):** `OE_LIMITS.under` is 0.05 m, not 0.12.
- **Water (AL.5):** as planned; each wet tile's water lies at its zones' own levels.
- **Sidewalks (AL.6):** as planned. `owWalkMaker` skips a section or a pad corner whose kerb, middle or outer point lies in a solid building or in water (`owOffWalk`, `owWaterZones`); a street corrected with `walks: false` gets none.
- **Railings (AL.7):** walls are two-dimensional, so a railing along a dry bridge would also stop a car on the street passing under it. So:
  - the index (`owBridgeWorks`) rails only the spans over water, as before;
  - the relief (`oeDeckRails`, in `oeCreate`) adds railings along every bridge street between its pads (less its wet spans) and along every crossing deck (`rel.deckRuns`), through `owAddRails`; `stats.deckRails` counts them;
  - on relief, a railing is a wall only to a wheel within `OPEN_RAIL_LEVEL` (2.5 m) of its street's height: `openWall` takes the car's y (the `_openWall` patch passes `Ae.position.y`), and `owWall` takes `thinOk` to skip the others.
- **Passages (AL.8):** not drawn in pieces. Two steps instead:
  - **Width fit** (`owFitWidths`, both indexes): a minor street (`service`, `living_street`, `residential`, `unclassified`, `track`, `pedestrian`) whose carriageway runs into a solid building by at most `openDepth` is narrowed until it clears it by `OW_LIMITS.fitGap` (0.3 m), never below `fitMin` (1.5 m half-width), in `fitStep` (1 m) samples. `hw0` keeps the edge's width; `stats.fitted` counts them (Ingolstadt 153, Eichstätt 126). A grazed building then stays solid: Ingolstadt's open-by-street buildings go from 50 to 35. Fitted streets narrower than `OD_LIMITS.coreHw` leave the drive core (10 km pack: 9,304 → 8,964 arcs, 8,054 → 7,835 slots).
  - **Open ground floor:** a building open by a street (or corrected `passage: true`) has `passage: OW_LIMITS.passageClear` (4.2 m) in its tile record. `mkBuildingArrays` lifts its walls to that height, drops the plinth and closes the opening with a ceiling (the footprint's triangles, facing down). Its height is at least `passageClear + passageTop` (7.2 m).
- **Audit (AL.3):** an issue is `{ key, kind, x, z, n, worst, street, building, zone, note }`, keyed `kind:entity:x,z` so a note survives a rerun. Issues within 10 m merge. The gap test looks for pieces in the tile and its neighbours and pads in the index's pad grid, and samples 0.25 m inside a pad's edge. `layer` allows 0.01 m. The module imports `tiles.js` and `relief.js`, so it is not bundled (the CLI and the viewer import it).
- **Corrections (AL.9):** `streets` takes `drop`, `bridge`, `tunnel`, `layer`, `width` and `walks` (a boolean); there is no `rail` field (a street marked a bridge gets its railings). `buildings` takes `drop`, `passage`, `solid` and `height`. The elevation is **not** re-solved: `ground` bumps are applied to the bare earth at run time (`ocGround`), before the relief is built, and `elevation.json` and its pin stay as they are. A street's layer or bridge flag changes its walls, railings and surface choice, not its solved heights. `&fixes=draft` drives the viewer's draft and `&fixes=none` drops the pinned file; `open().corrections` reports `{ source, sha256, stats, ground, notes }`.
- **Inspector (AL.10):** `tools/world-viewer/inspect.js`, a *Map audit* group in the viewer:
  - **Audit view** (the tiles on screen) or **Audit whole pack**, on the index corrected by the draft;
  - counts by kind as toggles, a list of issues, and a dot per issue on the map (a ring once reviewed);
  - **corrections** from the Inspect panel of a picked street (bridge, tunnel, sidewalks, width, layer, remove), building (passage, wall, height, remove) or area (kind, remove);
  - per issue: *Mark reviewed* (a note), *Ground fix here* (a bump) and *Drive here*;
  - corrected entities outlined in orange (dashed when removed), ground fixes as dashed circles;
  - the draft is seeded from the committed `corrections.json`, then *Export* downloads it.
- **Acceptance, measured** (`npm run world:audit`):

| Kind | Ingolstadt | Eichstätt (with its corrections) |
| --- | --- | --- |
| `ground` | 0 | 1, reviewed |
| `water` | 0 | 0 |
| `gap` | 10 | 6 |
| `walk` | 0 | 1, reviewed |
| `passage` | 57 | 46 |
| `rail` | 0 | 0 |
| `steep` | 0 | 0 |
| `layer` | 0 | 0 |

  The remaining `passage` issues are minor streets fitted down to `fitMin` that still graze a building, and the `gap` issues are seams at junction pads. Neither reaches 0: they are left to the inspector, a correction or a note per issue. Eichstätt's `corrections.json` makes the Kapellbuck (`e136023992_0`, `layer=1` over a brook) a bridge and notes the two reviewed issues. `packages/world-plan/test/audit.test.js` pins Ingolstadt's counts.

## Appendix AM — Clean roads and the world editor (WP29)

Driving the open worlds after WP28 still shows the ground breaking through the road, roads that wobble, and spots the car cannot drive. These come from three sources.

### AM.1 R0 — what is drawn is what is driven (done)

**Cause.** A street's surface (`oeCarriage`) counted a point as on the street only strictly inside its half-width. A ribbon's edge vertices lie exactly at the half-width, so many fell back to the ground raster. That raster is pressed 5 cm under the paving only at the samples the press takes. The ribbon's edge therefore dropped to the ground, and the ground then rose over the ribbon between samples (grass bands across the road). The car's wheels read the same dropped edge (a bump at the kerb line). Pads had the same flaw on their outline (`owInPoly` on a boundary). The WP28 audit compared the raster with the paving at the press's own samples, so it could not see this.

**Measured.** In Ingolstadt on the Esplanade, an edge vertex was drawn 0.26 m under its street and the ground stood 0.07 m over the ribbon.

**Fix (`OPEN_RELIEF_VERSION` 4):**

- **Ribbons:** `oeOnStreet` draws a ribbon from its own street's profile at the nearest centreline point. It never takes the ground or another street's height (decks as before).
- **Pads:** a pad is drawn on its own plane (`oeOnPad`, `heightPad` in the open source).
- **Wheels:** a carriageway reaches `OE_LIMITS.edge` (0.3 m) past its edge, so a wheel on the kerb line reads the street.

**New audit kind `drive` (`OPEN_AUDIT_VERSION` 2).** It compares a ribbon as drawn with the surface a wheel reads, at five points across it with the kerb line included. Ingolstadt now has 123 such issues. All are two streets overlapping outside a junction at different heights, such as a garage ramp beside a street (R3).

### AM.2 What is left in the data

Measured on the indexes (after the WP28 width fit):

| Pack | Inner vertices | Kinks (turn > 10° at R < 25 m) | Zig-zags (opposite turns within 15 m) | Segments < 3 m | Overlapping street pairs (no shared vertex) | Pads |
| --- | --- | --- | --- | --- | --- | --- |
| Ingolstadt | 5,355 | 1,251 (830 service, 247 residential, 39 primary links) | 108 | 580 | 170 | 1,586 |
| Eichstätt | 2,163 | 509 | 39 | 99 | 21 | 586 |

- **Kinks and zig-zags** are mapping noise. The engine draws ribbons and lane dashes polyline by polyline, so each one shows as a wobble in the road and its markings.
- **Overlaps** are dual carriageways mapped as two ways, service roads beside streets and ramps. Their ribbons cross each other's, and where their heights differ the car meets a step.
- **Clusters of vertices** at a dual carriageway's junction make several small pads with slivers of grass between them, the jagged junctions in the screenshots.

### AM.3 R1–R4 — the clean network (`open/clean.js`, `CN_` / `cn`, pure)

It runs on the decoded world after the corrections and before `owIndex`. A step that moves no vertex (R1, R2 as built) keeps the pack's elevation as it is. A step that merges or moves vertices (R3, or R2's link merge, left out) re-solves `elevation.json` on its output, which means new `elevationSha256` pins. Every step is deterministic, versioned (`OPEN_CLEAN_VERSION`) and reported (`open().clean`). `&clean=none` drives the raw network, and the editor (V1) shows the raw lines ghosted under the clean ones.

1. **R1 — centreline smoothing.**
   - **Resampling:** each chain of edges through degree-2 vertices is resampled at 1 m.
   - **Fit:** a smoothing spline is fitted with a deviation bound by class: 0.5 m service, 1.0 m residential, 1.5 m primary and above. It may not move a junction vertex, a bridge abutment or a restriction's via node.
   - **Radius floor:** curvature is limited to a minimum radius by class: 8 m service, 15 m residential, 40 m tertiary, 80 m primary.
   - **Overlap guard:** a vertex may not move into a building or another street's carriageway; if it would, the fit falls back to the raw line there.
   - **Output:** sampled back within 2 cm of the smoothed line, segments at most 100 m.
2. **R2 — junction clustering (done).**
   - **Clusters:** junction vertices (three street ends or more) linked by a street shorter than 15 m become one junction, shortest links first, while the cluster spans at most 30 m and holds at most 6 vertices: a dual carriageway's two crossings with each other's links.
   - **Pad:** the cluster's internal edges are kept for routing and turn rules. Each vertex keeps its own pad, and a fill pad paves the gaps between them; all of them lie on one plane.
3. **R3 — overlap resolution (done).** For each pair of carriageways that overlap outside a junction:
   - **Where they overlap,** both ribbons are drawn at the height a wheel reads there, so the drawn and the driven surface agree.
   - **A long overlap** (20 m or more, nearly parallel, no shared vertex) narrows the lower class until the two carriageways touch, never below 2.75 m a lane; then the higher class narrows for the rest.
   - **What is left** (both at their lane floor, or a short merge) stays drawn as one paved strip and is counted.
4. **R4 — widths and lanes (done).**
   - **Width:** a carriageway's width stays lanes × the lane width the importer derived (`owHalfWidth`); where it changes between two streets that meet at a joint, it tapers instead of stepping.
   - **Tapers:** the wider street narrows to the other's width at the joint and widens back over max(20 m, 15 × the change in half-width), at most half its length.
   - **Sidewalks:** a street's sidewalks follow its tapered edge.

The **content maps** (places are metres along an edge) are rebuilt from the clean network (`OPEN_CONTENT_VERSION`). Edge ids are kept, so a place keeps its street.

**As built (R1, `OPEN_CLEAN_VERSION` 1).** `cnClean(world)` runs after the corrections and before `owIndex`, in the facade, `buildOpenContent`, the audit CLI and the viewer.

- **Chains:** streets meeting at a joint (a vertex joining just those two) are smoothed as one line and pinned back to each joint. No vertex moves, so the elevation (profiles scaled by length, junction planes), the turn rules and the pins all stay as they are. Elevation is not re-solved.
- **Smoothing:** three Gaussian passes (σ by class, 4 m service to 16 m motorway, then σ/2, then 1.5 m), each held in a tube round the raw line. The tube is the class's deviation (0.75–1.5 m), widened near a raw corner to the room its class radius needs (at most 5 m).
- **Building guard:** the tube narrows next to a building. Where the line would still come nearer a building than the raw line did, it eases back to the raw line.
- **Measured** with `cnShape`, per street:

  | Pack | Under the class radius | Ribbon folds (radius < half-width + 1 m) | Sharp zig-zags | Mean / max shift |
  | --- | --- | --- | --- | --- |
  | Ingolstadt | 983 → 422 | 185 → 27 | 45 → 30 | 0.10 / 3.6 m |
  | Eichstätt | 511 → 183 | 83 → 12 | 16 → 9 | 0.09 / 3.7 m |

- **What is left:** the folds are service roads 5 m wide turning between buildings, where the guard holds the raw corner, and one 16.5 m secondary. The zig-zags are real dog-legs (a street offset by about 18 m at a junctionless bend), now S-curves.
- **Cost:** 0.4 s for Ingolstadt, 0.2 s for Eichstätt, once at load.
- **Content:** the drive core keeps its 1,149 arcs in Ingolstadt (77.9 → 76.9 km) and goes from 8,964 to 8,924 arcs in the 10 km region. Versions: `OPEN_VERSION` 6, `OPEN_DRIVE_VERSION` 5, `OPEN_CONTENT_VERSION` 3, and the content maps were rebuilt.
- **Audit:** Ingolstadt on the clean network has `drive` 124 (R3's overlaps), `gap` 8 and `passage` 57. `&clean=none` drives the raw lines.

**As built (R2, `OPEN_CLEAN_VERSION` 2).** No vertex moves and nothing is merged, so the elevation, the routing, the turn rules and the content maps stay as they are (`world:check` identical; `OPEN_CONTENT_VERSION` stays 3).

- **Clusters (`cnClusters`, in `cnClean`):** junction vertices linked by a street shorter than `CN_LIMITS.join` (15 m) join, shortest links first, while the cluster spans at most `clusterSpan` (30 m) and holds at most `members` (6). A vertex touched by a bridge, a tunnel, a raised or sunk street or a roundabout never joins. The edges carry `jFrom` / `jTo` (the cluster's key, its smallest vertex id) and `inJunction` (a street with both ends in one cluster, at most `inner` 30 m long). `network.clusters` lists them and `open().clean.clusters` counts them.
- **Index (`OPEN_VERSION` 7):** each vertex keeps its own pad as before. A first try that built one pad from the cluster's outer street ends failed: those ends do not radiate from one centre, so 160 of 161 outlines missed their streets. Instead each cluster gets a **fill pad**: the convex hull of its pads and its inner streets' carriageways, paved 1 cm under them (`OW_LIMITS.fillLift`, its own `fills@<tile>` record). There is no fill where the hull is more than `fillRatio` (1.6) times their area, where it reaches a building, or where it reaches a street that does not end in the cluster. Inner streets are drawn unmarked and without sidewalks, and they still route. `index.clusterOf(v)`, `index.cluster(key)` and `index.padOf(owFillKey(key))` answer in the whole and the regional index alike. A fill ranks after every vertex pad.
- **One plane (`OPEN_RELIEF_VERSION` 5):** a least-squares plane through the members' solved heights. A cluster takes it only if it is no steeper than 8 %, every member lies within 0.25 m of it, and every street leaves it at most 0.5 m off its profile. Otherwise the pads keep their own planes and the fill lies under them. A street end stays on the plane as far as its pad's setback or its run inside the fill. Past that it keeps its own grade, and the plane's step eases out over at least 8 m and at most 2 % of added grade (`oeClusterEnd`).
- **Measured:**

  | Pack | Clusters (vertices, inner streets) | Fills (no fill: too wide, street, building) | Planes refused | Grass between pads paved | Step between overlapping pads (max) |
  | --- | --- | --- | --- | --- | --- |
  | Ingolstadt | 161 (413, 280) | 139 (1, 1, 20) | 21 | 12,900 m² | 0.41 m → 0 |
  | Eichstätt | 50 (111, 64) | 38 (1, 0, 11) | 15 | 3,000 m² | 0.84 m → 0 |

- **Audit:** Ingolstadt `drive` 124 → 119, `gap` 8 → 6, `passage` 57. Eichstätt `drive` 214 → 213, no `steep` (holding streets on an 8 % plane up the 16–24 % streets had first made 6).
- **Cost:** clustering takes 34 ms for Ingolstadt; the index builds in the same time (fills within noise).
- **In the game:** the Goethestraße / B 16a junction (Ingolstadt, 1325, −816) is one paved surface where the raw network leaves grass wedges between the pads. The autopilot drove through with no reset, no off-street frame and no wrong-way frame. Its peak lateral acceleration there (5.5 m/s²) is the same on the raw lines (6.0 m/s²), so it is not R2's.
- **Not done:** the 3 m link merge is left out, because it would move vertices and re-solve the elevation. Clusters with a building in their hull keep their slivers.

**As built (R3, `OPEN_VERSION` 8, `OPEN_RELIEF_VERSION` 6, `OPEN_CONTENT_VERSION` 4).** Measuring first changed the plan: the `drive` issues after R2 were not mostly overlaps, so R3 starts with the surface.

- **What the issues were:** in Eichstätt, 196 of the 213 were a street disagreeing with itself by 5–8 cm on a bend of a steep street. The wheel's blend (`oeCarriage`) counted a street once per segment in reach, at two places along it; the ribbon used one. In Ingolstadt, 91 of the 119 were two streets overlapping, mostly just past a shared junction, and the ribbon took its own height where the wheel blended both.
- **Surface:** `oeCarriage` takes each street once, at its nearest segment. Where a ribbon overlaps other carriageways of its layer, `oeOnStreet` gives the blend a wheel reads there. A deck takes its cross-slope from `oeStreetAt` as everywhere else.
- **Widths (`owFitOverlaps`, after `owFitWidths` in both indexes):** two streets on one layer that share no vertex, run within 0.6 rad of each other and overlap along at least `overlapRun` (20 m), more than `overlapEnd` (8 m) from either's ends, narrow until their carriageways touch (`overlapGap` 0): the lower class first, then the other, never below `overlapLane` (2.75 m) a lane. `stats.overlaps` counts `{ narrowed, left, short }`.
- **Measured:**

  | Pack | `drive` issues (after R2 → R3) | Streets narrowed | Pairs left at the lane floor | Short overlaps left | Overlap length between streets with no shared vertex |
  | --- | --- | --- | --- | --- | --- |
  | Ingolstadt | 119 → 4 | 11 | 4 | 5 | 266 → 143 m |
  | Eichstätt | 213 → 0 | 0 | 0 | 0 | 10 → 10 m |

- **What is left:** 4 `drive` issues on three bridge decks, 5–8 cm. The planned retaining walls are not built: only three nearly parallel pairs in Ingolstadt (and one in Eichstätt) step by more than 0.3 m.
- **Content:** narrower streets move a few slots; both open content maps were rebuilt (`world:check` identical).
- **In the game:** the autopilot drove 344 m down the Südliche Ringstraße (B 13) dual carriageway past the narrowed secondary with no reset, no off-street frame and a peak lateral acceleration of 2.0 m/s².

**As built (R4, `OPEN_VERSION` 9, `OPEN_RELIEF_VERSION` 7).** Measured first: the width was already lanes × lane width. The steps came from the lane count changing between two OSM ways (63 of 91 in Ingolstadt), from R3's and the building fit's narrowing, and from a few lane widths by class. Making widths continuous would have erased real lane gains and drops, so R4 tapers them instead.

- **Tapers (`owTapers`, after `owFitOverlaps` in both indexes):** where just two streets meet, turning by at most 90° (`taperTurn`), at half-widths more than `taperMin` (0.05 m) apart, the wider street takes the narrower width at that end and widens back along a smoothstep over max(`taper` 20 m, `taperRate` 15 × Δhw), at most half its length. Bridges, tunnels and fixed widths are left. `s.tap` holds the ends, `owHwAt(s, along)` the width there, and `s.hw` stays the widest for every reach test.
- **Who reads it:** the ribbon's edges (`owTile`), the sidewalks along it, `owGround`, the wheel's blend (`oeCarriage`) and the audit's samples. A joint whose two ends now have one width joins without a pad, as a straight joint did before. Lane centres (`owLanes`) are left alone: the drive line already eases to the smaller lane over 15 m at a joint.
- **Measured** (width steps at joints of two streets):

  | Pack | Joints | Steps before → after | Streets tapered | Pads (raw pack pin) |
  | --- | --- | --- | --- | --- |
  | Ingolstadt | 200 | 91 → 11 | 80 | 1,586 → 1,530 (joins 95 → 151) |
  | Eichstätt | 113 | 55 → 13 | 42 | — |

- **What is left:** steps on bridges, at tunnel portals, on fixed widths, and on streets too short to taper (under 2 m).
- **Content:** unchanged (`world:check` identical; `OPEN_CONTENT_VERSION` stays 4). The audit is unchanged too (Ingolstadt `drive` 4, Eichstätt `passage` 46 → 45).
- **Found in the game, not R4's, and fixed:** on the Goethestraße (B 13) near (945, −716) the scene drew grass where the index has a pad and a carriageway, and the car drove on that hidden paving. The tiles were right: the grass was the coarse relief mesh (`world-open-relief`, made for the view beyond the town). It is the raw ground grid sampled every 40 m and dropped 0.6 m, while a tile's ground is pressed under the paving. So where a street runs in a cutting, the relief stood above the paving. Across the whole of each pack, the relief stood above 3.9 % of Ingolstadt's paving samples (worst 5.7 m) and 21 % of Eichstätt's (worst 107 m, valley streets below the hillside). The relief now has its own grid on the tile grid, six cells per tile side with shared edge vertices. It draws only the tiles whose ground mesh is not built and is redrawn when a ground is built or dropped (`state().map.reliefHidden` counts the tiles left out). It never stands under a built tile, whatever its height. In the browser the junction is paved again (grey 0.21 → 0.71 of the view ahead of the car), and 618 m on the autopilot up Eichstätt's Herbergshöhe gave no reset and no off-street frame. Only the drawing changes: no pin and no version.

### AM.4 V1 — the editor: roads and junctions

`tools/world-viewer/edit.js` adds an edit mode to the viewer: tools on a toolbar, snapping, undo and redo, and a properties panel.

- **Road tool:**
  - drag, insert or delete a street's control points (the cleaned line is shown with its raw line ghosted);
  - draw a new street from point to point, snapping to a street or a junction to join it (a new junction);
  - split a street, join two, or delete one.
- **Properties:** class, lanes forward and back, lane width, one-way, speed, sidewalks per side, bridge or tunnel, layer.
- **Junction tool:** move a junction (every end follows), set its radius or kerb returns, and merge or split junctions.

An edited street keeps its OSM id, and a new one gets `x<n>`. Edits are saved in the corrections file, format 2, below.

**As built (V1).** No version bump: without a format 2 file every pack, pin, content map and golden stays as it was.

- **Mode:** the *Edit streets* group of the viewer (key E) on a pack pinned as an open world. While it is on, or while the draft changes the geometry, the map is the world as the game builds it: `buildScene` of the draft applied (`ocApply`) and cleaned (`cnClean`). Each street's control line is its line before the clean-up (`rawGeom`), drawn dashed where the clean-up moved it; the selected street shows it with handles (squares at its ends).
- **Tools:**
  - **Select (V):** click a street or a junction; drag a control point, or a street's end (its junction moves and every end follows; dropped on another junction, it merges into it); double-click a street to add a point; right-click a point, or Delete, to remove it.
  - **Draw (N):** click from point to point. An end on a junction joins it; an end on a street splits that street there (a new junction, `n<k>`); anywhere else it is a dead end. A click on a street or junction after the first point ends the street, and so do Enter and double-click.
  - **Split (X)** and **Junction (J):** the junction panel sets the kerb radius (0 a sharp corner), merges into another junction, and detaches a street (its end moves 5 m back along it to a new vertex: a split junction).
- **Properties:** class, name, lanes each way, lane width, one-way, speed, sidewalks left and right, bridge, tunnel and layer. A street's panel also joins it with a street that meets it where nothing else ends (it runs on along the other, which is removed), resets it to the data or deletes it.
- **Undo and redo:** Ctrl+Z / Ctrl+Y, 100 steps of the draft's text. Every edit is checked (`ocCheck`) before it replaces the draft; a refused one leaves the draft as it was and says why.
- **Heights (`ocElevation`):** a redrawn or new street gets a profile at the solution's spacing: the old surface where it passes within a street's width (its own old street first), else the ground. The profile is eased onto its end vertices and smoothed. A new vertex stands on the old surface (a split keeps the street's height) or on the ground, and a moved junction takes its pad along. The solver stays offline (`world:elevation` re-solves for a commit, V3).
- **Index:** `fixWalkL` / `fixWalkR` force a sidewalk side (walk classes only) and `fixRFrom` / `fixRTo` a junction's kerb radius (`owCorner`).
- **Measured (Eichstätt, in the browser):**
  - **Edits:** an edit rebuilds the map in 0.6–1.3 s, most of it `cnClean`.
  - **Test draft:** two points moved, a split, three streets drawn (two ending on a street, so two more splits), a junction moved with a 10 m radius, a detach, a join, a merge and a delete.
  - **Audit:** the whole pack audits with no `ground`, `drive` or `gap` issue. The streets drawn across buildings show as `passage`.
  - **In the game** (`&fixes=draft`): the car starts on the split part `x4` at its solved height. The autopilot drove 263 m over the edited and new streets (`x4`, `x3`, `x2`, then the pack's own) with no reset, no off-street frame and no wrong-way frame.
- **Tests:** `packages/world-plan/test/corrections.test.js` (checks, apply, merge, index, drive, `ocElevation`) and the format 2 draft in `test/world/open.test.js`.
- **Not done:** content maps (`world:open-content`) do not read corrections yet, so places never name a new street. Buildings, land use and vegetation are V2 (AM.5); the ground brush is V3.

### AM.5 V2 — the editor: buildings, land use, vegetation

- **Buildings:** select, move, rotate, delete, draw a footprint, set height or levels, passage or solid.
- **Land use:** draw or edit a zone's outline; a paint tool changes its kind (grass, park, forest, farmland, water, parking, paved plaza).
- **Vegetation (new data):**
  - **What can be placed:** single trees, a row along a street side (spacing, setback) and a scatter in a polygon (density, seed).
  - **In the game:** they are drawn as instanced trees, with trunks as small round walls.
  - **Code:** `open/vegetation.js` is pure; it places the trees, tile by tile, and keeps them off paving and buildings.
  - **Defaults:** parks and forests get a default scatter unless the editor turns it off.

**As built (V2).**

- **Corrections (AM.8):** `buildings.<id>` takes `outer`, `holes`, `kind` and `levels` beside format 1's `drop`, `passage`, `solid` and `height`; `zones.<id>` takes `outer`, `holes` and `trees`; `addBuildings` (`b<k>`) and `addZones` (`z<k>`, tag `corrections`) add shapes; `vegetation` (`t<k>`) holds trees, rows and scatters. A ring is `[[x, z], ...]` in metres, either orientation; `ocApply` turns it counter-clockwise up, cleans it and triangulates a building's (a fan if the triangulator fails). `levels` without `height` drops the OSM height, so the storeys set it. The sections are written only once used: a V1 file reads back byte for byte. `corrections.js` now imports `geom/polygon.js` and `geom/triangulate.js`, which `build-world.js` bundles before it. `ocGeometry` also counts shape, land-use and tree edits, so the viewer's map keeps the draft applied.
- **Land use:** kind `paved` (a car park or a plaza) joins the kinds; the ground texture draws it in asphalt grey (`OW_GROUND.paved`), the viewer in light grey.
- **Trees (`open/vegetation.js`, `OV_` / `ov`, pure, bundled after `tiles.js`, `OPEN_VEGETATION_VERSION` 1):** `ovAttach(index, world, opts)` reads the index's zones (now with `tag` and `trees`) and `world.vegetation`. Defaults: forests 110 trees/ha (mixed, 55 % conifers), parks and other green 28 (broad), none on `landuse=grass`; `trees` overrides (false none, a number its density). A scatter is a jittered grid fixed in the world (side √(10000/density) m, each cell's point hashed from (seed, i, j)), so a tile's trees never depend on which tiles came first; a row places a tree every `spacing` (8 m) from half a spacing in. A tree stands only where `owGround` is plain ground (2) at its trunk and 2 m round it, outside water and more than 1 m from any wall (beyond the town edge's barrier as anywhere). Records are `{ x, z, h, r, k, c }` (height, crown radius, 0 broad / 1 conifer, a colour hash). Two hooks on the index keep `tiles.js` free of imports: `index.treesIn(ix, iz)` fills `owTile(...).trees`, and `index.treeWall(x, z)` gives `owWall` the nearest trunk (a 0.3 m round wall, id `OV_TREE_WALL` (−10¹²) less the tile and tree; no trunk is a wall while trees are being placed). Tiles are memoised (400 kept). In the game `ovAttach` runs with `placedWalls`: a trunk is a wall only once its tile is placed, so a wheel's query never pays for placing one (up to 9 ms; the drive's worst step went from 28.6 ms to 11.7 ms). `ovPrep(st, ix, iz)` gives a tile's placing as steps of about 80 candidates (1.1–1.7 ms at most) for the map layer's budget.
- **Drawn:** `mkTreeArrays` (`mapkit/mesh.js`) merges a tile's trees into its facade mesh, white atlas band: a square trunk and a two-ring crown (broad) or a cone (conifer), lit by `MK_WALL_GAIN`. `ScMapLayer` streams them as items `t` of 100 trees. Not instanced meshes: one material and no new draw call per tile.
- **Numbers:** Ingolstadt 134 sources, about 17,700 trees; Eichstätt 49 sources, about 45,300 (its forested slopes). Wall probes beside trunks hit 200 of 200. A 452 m autopilot drive in Eichstätt: no reset, off-street or wrong-way frame. `open().trees` gives `{ version, sources, tiles, kept, placed, dropped, ms }`.
- **Viewer (`tools/world-viewer/edit-areas.js`, delegated from `edit.js`):** tools Building [B] (select, drag to move, a round handle to turn, corners, Delete; draw a footprint; kind, height, storeys, passage, solid), Area [A] (select and edit corners, draw a zone, paint a kind, trees default / none / a density) and Trees [T] (a tree, a row by points or Shift+click on a street for a row along that side at the carriageway's half-width plus a setback (4.5 m), a scatter polygon with a density). Edits share the street editor's draft, undo and panel; zoomed in, the map shows the trees the game would place (the draft applied, cleaned and indexed).
- **Not done:** no instancing; trees ignore the relief's layered streets (a tree under a bridge deck is not tested against it); `world:audit` does not count trees.

### AM.6 V3 — the editor: elevation and surfaces

- **Profile editor:** the selected street's profile chart (E3) gets handles. Drag a point, set a grade, or flatten a stretch. Grades over the class ceiling show red. An override replaces the solved profile between two points and is blended at its ends.
- **Junction height:** set a junction plane's height and slope.
- **Ground brush:** raise, lower, flatten to the road or smooth, with radius and strength. It replaces the single bumps of WP28 with a list of brush strokes applied to the bare earth.
- **Overlay:** the 2D map shades the relief, with contours and grade colours. The audit's `drive` and `ground` issues show where to work.
- **Solver:** the elevation solver stays offline (CLI). The editor applies profile overrides and strokes at once in the preview. `world:elevation --corrections` re-solves for the commit.

**As built (V3).**

- **Format:** `streets.<id>.profile` (also on `addStreets`): `[[s, y], ...]`, 2 to 200 points, s metres along the street from its `from` end (on the solved length), strictly increasing, y engine metres. `junctions.<v>` takes `y`, `gx`, `gz` (slopes ±0.3); `ocApply` copies them onto the vertex as `fixY` / `fixGx` / `fixGz`, and a profile onto the edge as `fixProfile`. `brushes` is a list (at most 2,000, kept in order, written only once present): `{ op, pts, r, s, y }`, `op` raise / lower (s metres, ≤ 10), flatten (towards `y`, s 0..1) or smooth (s 0..1), `pts` a line or one point, `r` 1..200 m. `ocHeights(doc)` says whether a file changes heights.
- **Ground (`ocGround`):** the WP28 bumps, then each stroke in order (`ocBrush`): weight w = 1 − smoothstep(d / r) at distance d from the stroke's line; raise / lower ±s·w, flatten (y − h)·s·w, smooth (mean − h)·s·w with the mean over max(cell, r/2) taken before the stroke. On the 10 m ground grid, a radius under 10 m changes little. The bumps stay; a brush stroke is the general form.
- **Heights (`ocElevation`):** junction heights first: a pad's plane passes through the new height at the vertex with the new slopes (a joint takes the height), and the streets it keeps ease the difference in over min(length/2, `OC_EASE.junction` 40 m) with a smoothstep. Redrawn streets end on the new heights. Profile overrides last: a straight grade between the control points, eased back to the street's own profile over `OC_EASE.profile` (15 m) past either end; a profile already followed (within 1.5 cm) is left alone, so applying a re-solved file again changes nothing.
- **Re-solve:** `world:elevation --pack <id>@<ver> --corrections` reads and checks the pack's `corrections.json`, solves the corrected world on the source grids brushed with its bumps and strokes, applies the junction heights and profiles (`elFixHeights` through `ocElevation`) and records `corrections: { sha256 }` in the header (`elDecode` passes it through). The stored ground stays the source's, so the game brushes it once, as without a re-solve. `world:check` rebuilds such a file with the same `corrections.json` and fails if its hash differs. A solved elevation keeps a redrawn street's profile whose length matches (within 0.1 m). Re-solving changes `elevationSha256`: update both pins.
- **Viewer:** the editor's **Heights** tool (H, `tools/world-viewer/edit-heights.js`): *Profile* (click a street; on its chart two clicks mark a stretch, a click adds a handle, drag a handle, right-click or Delete removes it; set a handle's height or the grade to the next, flatten to a handle, drop the override; the road is red where it is over its class's ceiling), *Junction* (height and slope east / south, level the plane, reset) and *Brush* (drag on the map; raise, lower, flatten to the road's height where the stroke starts or the ground's off the road, smooth; radius with [ and ]). The map's relief, contours and grade colours follow the draft's heights (`elevView`); the audit's `ground`, `drive` and `steep` advice names the tool. In the game, `open().corrections.brushes` counts the strokes.
- **Checked:** in Ingolstadt a stretch of Brucknerstraße set to a 20 % grade shows red on the chart and in the game follows the edited line within 2 cm; a junction raised 2 m and a 40 m raise stroke (+2.9 m at the map's centre) apply in the preview. On a scratch copy of Eichstätt a re-solve with a profile, a junction height and a raise stroke rebuilds byte for byte through `world:check`, and the runtime changes nothing more on it. The committed packs have no V3 corrections: their pins stay.

### AM.7 V4 — 3D preview in the viewer

A 3D pane beside the map is the game itself in an iframe:

- **Load:** it opens on `?world=open:<pack>&fixes=draft&openStart=…&camera=free`.
- **Camera:** a new free camera (patch `WorldRoads free camera`: orbit and fly, no car) shows the map as built and follows the 2D selection.
- **Live edits:** a change to the draft reloads the pane at the same view, over `postMessage`.
- **Car:** "Drive" in the pane takes over with the car at the view's street.

This reuses the real renderer, so what the editor shows is what the game draws. A separate 3D renderer would drift from the game.

**As built (V4).** No version bump: nothing changes without `&camera=free`.

- **Free view** (`src/world/freeview.js`, `FV_` / `fv`):
  - **View:** a focus on the ground, a heading (as `openStart`), a pitch (0.08–1.5 rad) and a distance (4–900 m). The camera stands behind the focus and keeps 1.5 m above the ground there.
  - **Controls:** drag to orbit, right-drag or Shift+drag to pan, the wheel or R / F to zoom, W A S D or the arrows to move the focus, Q / E to turn. These keys and the wheel are taken in the capture phase, so the parked car never sees them.
  - **Streaming:** the tile source streams round the focus. The car is parked, hidden and held: the autopilot stays off.
  - **Why not the engine's cinecam (T):** it flies from the car, and the town would not stream round it.
- **Engine:** one patch, `WorldRoads free camera`. While the view is on, `WR_freeCam` replaces the camera controller's `update`, and the controller's `reset()` runs when the view ends.
- **Preview page:** `&camera=free` stores neither the world (`set(cfg, { persist: false })`) nor the car's pose. `&freeView=x,z[,yaw,pitch,dist]` sets the first view.
- **API:** `WorldRoads.freeView(view | true | false | 'drive')` and `open().free`.
- **Drive here:** the car goes on the nearest clear lane at the focus, heading as the view, through the controller's `resetToNode` with a forced pose. A bare `setPose` was tried and left the wheels' motion: on Eichstätt's Frauenberg the car jumped back 120 m and climbed. *Free view* returns to the view at the car and stops it.
- **Viewer** (`tools/world-viewer/view3d.js`, group *3D view*):
  - **Pane:** an iframe beside the map on `./?world=open:<pack>&camera=free&autostart=1[&fixes=draft]&freeView=…`, with `&fixes=draft` only when a draft is stored for the pack.
  - **Messages:** same origin only. The viewer posts `pd-world-view` (glide), `pd-world-drive` and `pd-world-free`; the pane reports `pd-world-view-state`.
  - **Following:** with *Follow the selection*, the view glides to the selected street (its middle), junction, building, area or audit issue. The map draws the camera and its sight line.
  - **Live edits:** an edit (the Inspect panel, the audit or the street editor through the inspector's `draftSet` hook) reloads the pane 0.9 s after the last change, at the last reported view.
- **Measured (Eichstätt, in the browser):**
  - the pane loads in about 10 s;
  - an editor edit reloads it with the format 2 draft at the same view;
  - *Drive here* on the Frauenberg and on Bahnhofplatz leaves the car at rest on the street (ground 0);
  - free view → drive → free view → drive works without a reload.
- **Tests:** `test/world/freeview.test.js` (views, the query text, the eye, panning, ground clearance, glides, keys) and the free view test in `test/world/open.test.js` (no world or pose stored, the camera seam, the API).
- **Not done:** the game's HUD stays in the pane. A narrow pane crops it.

### AM.8 Corrections format 2

`corrections.json` gains geometry. Format 1 files stay valid and the pin is unchanged: a file keeps its own format, and a format 1 file reads back byte for byte. As built for V1 (`open/corrections.js`, `OPEN_CORRECTIONS_FORMAT` 2):

- **`streets.<id>`:** `pts` (the edited line, `[[x, z], ...]` in metres from its `from` to its `to`; its ends are put on its vertices), `from` and `to` (another end vertex: a split or a detach), `cls`, `name`, `lanesF`, `lanesB` (0..8), `laneWidth` (2..5 m), `oneway`, `speed` (km/h, both ways), `walksL` and `walksR`. `lanes` was left out: the two directions say it. `profile` (V3, AM.6).
- **`addVertices`:** `{ "n<k>": { x, z } }`; vertex `n<k>` has the id `OC_VERTEX_BASE` (10¹⁵) + k.
- **`addStreets`:** `{ "x<k>": { from, to, pts, cls, ... } }` with `from` and `to` a pack vertex or a new one, the fields of `streets` plus `bridge`, `tunnel` and `layer`. `of` names the pack street it continues: a split's second part takes its class, lanes, names, speed, flags and OSM ways, so turn restrictions still apply.
- **`junctions.<v>`:** `x`, `z` (moved), `merge` (another vertex it joins; a street between the two is removed), `radius` (kerb returns, m), and `y`, `gx`, `gz` (V3, AM.6).
- **Buildings and zones (V2, as built):** `buildings.<id>` takes `outer`, `holes`, `kind` and `levels` (a move or a turn is a new `outer`; no `move` field); `zones.<id>` takes `outer`, `holes`, `kind` (`paved` added) and `trees`; `addBuildings` (`b<k>`: `outer`, `holes`, `kind`, `height`, `levels`, `passage`, `solid`) and `addZones` (`z<k>`: `outer`, `holes`, `kind`, `trees`).
- **Vegetation (V2, as built):** `vegetation` (`t<k>`): `{ type: 'tree', x, z, kind, h }`, `{ type: 'row', pts, spacing, kind, h }` or `{ type: 'scatter', outer, holes, density, seed, kind }`. Ground `brushes` (V3): AM.6.

**Format 3** (the Map Editor's object edits, studio-plan R2; `OPEN_CORRECTIONS_FORMAT` 3). It only adds, and a file is format 3 only while it uses one of these (`ocFit`), so every committed file and pin stays:

- **Clearings:** `vegetation` `{ type: 'clear', spots: [[x, z], ...] }`. No tree that a zone, a row or a scatter generates stands at a spot; a record's single tree does. This is how one tree of a park is removed, or moved (a clearing plus a `tree` record).
- **Tree shape:** `trunk` (diameter, m) and `crown` (radius, m) on `tree` and `row` records; without them a tree's height gives both, as before. `OPEN_VEGETATION_VERSION` is 2.

### AM.9 Acceptance

On Ingolstadt, Eichstätt and the 10 km region:

- **Audit:** the `drive`, `ground`, `water` and `walk` counts are 0, and every `gap`, `passage` and `layer` issue left is corrected or noted.
- **Geometry:** after R1, no kink above the class's radius floor and no zig-zag.
- **Browser probe:** a drawn-mesh probe at 2 m along every street within 250 m of the car finds no ground over the paving, sampled over a 30 km autopilot drive per pack.
- **Drive:** the autopilot drives 30 km per pack without a reset, and a 30-minute drive over a planned route visits every class.
- **Editor:** a street drawn, a building moved, a tree row and a ground stroke, exported and pinned, give the same audit in Node, in the viewer and in the game.
- **Tests:** `world:check` and every suite are green; the rural path is byte-identical.

**Order.** R0 → R1 → R2 → R3 → R4 (the clean network, each stage measured on both packs; done), then V1 (done) → V4 (done) → V2 (done) → V3 (done). The editor needs the clean network underneath it to edit something worth keeping.
