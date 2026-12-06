# Prompt Drive — Integration API

The integration API lets an external service **read** the full simulation
configuration and **submit** two kinds of change:

- **Static config** — setup baked at world/vehicle generation (seed, scene,
  topography, world (rural road or a guided world), vehicle type — Roadster / Truck / driverless Shuttle — initial
  season / time of day / weather, lanes, antialias). Applying it reloads the
  sim so the engine regenerates the world.
- **Dynamic config** — live changes a running sim applies without a restart
  (season, time of day, weather, day-night cycle, lanes ±1, drive mode,
  grip/speed, autodrive, headlights, camera, cruise, FOV, units, Shuttle
  passenger seat, menu lockdown) plus programmatic **drive inputs**.

It also exposes a **telemetry + event stream** so the caller can observe the
result of its changes and the ego vehicle's state, and in-cabin channels for an
AI agent: the steering-wheel rig with **push to talk**, the center console, the
CAR-bench vehicle-state store, and the **cabin feedback** layer that renders the
agent's interaction state (listening / thinking / speaking / …).

The design follows the project's extension pattern (an IIFE bundle exposed as a
`window.*` global, wired to the engine by `scripts/build-main.js`) — the same
mechanism as `LaneRoads`, `DrivingMetrics`, and `InstrumentCluster`.

> **Design plan:** the rationale, full configuration inventory, and phased
> roadmap live in [`prompt-drive-api-plan.md`](prompt-drive-api-plan.md). This
> document is the reference for what is **implemented**.

---

## Contents

- [Where it lives / how it loads](#where-it-lives--how-it-loads)
- [Quick start](#quick-start)
- [The `window.PromptDrive` facade](#the-windowpromptdrive-facade)
  - [Introspection — `schema()`, `get()`](#introspection)
  - [Dynamic config — `dynamic.*`](#dynamic-config--dynamic)
  - [Static config — `config.*`](#static-config--config)
  - [Worlds — `world.*`](#worlds--world)
  - [Engine health — `health()`](#engine-health--health)
  - [Telemetry — `telemetry.*`](#telemetry--telemetry)
  - [Traffic — `traffic.*`](#traffic--traffic)
  - [Steering wheel — `wheel.*`](#steering-wheel--wheel)
  - [Center console — `console.*`](#center-console--console)
  - [Vehicle state — `vehicle.*`](#vehicle-state--vehicle)
  - [Cabin feedback & agent states — `feedback.*`](#cabin-feedback--agent-states--feedback)
  - [Content layer & vehicle-tools — `content.*`](#content-layer--vehicle-tools--content)
  - [Metrics run & export — `run.*`](#metrics-run--export--run)
  - [Metric selection — `metrics.*`](#metric-selection--metrics)
  - [Ending the simulation — `end()`](#ending-the-simulation--end)
  - [Events — `on` / `off` / `subscribe`](#events)
- [Configuration field reference](#configuration-field-reference)
- [Transports](#transports)
  - [In-page (direct)](#in-page-direct)
  - [Iframe (`postMessage`)](#iframe-postmessage)
  - [Cross-tab (`BroadcastChannel`)](#cross-tab-broadcastchannel)
  - [WebSocket (`src/api/socket.js`)](#websocket-srcapisocketjs)
  - [Auto-start (bypass the “begin” splash)](#auto-start-bypass-the-begin-splash)
  - [Guided worlds (preview)](#guided-worlds-preview)
- [Validation & error codes](#validation--error-codes)
- [The test console (`api-test.html`)](#the-test-console-api-testhtml)
- [Source & build](#source--build)

---

## Where it lives / how it loads

The API is a standalone bundle, `static/js/api.js`, loaded by a `<script>` tag
in `index.html` **after** `lanes.js` and **before** the main game bundle:

```html
<script src="./static/js/lanes.js"></script>
<script src="./static/js/api.js"></script>   <!-- window.PromptDrive + window.PromptDriveBridge -->
<script src="./static/js/main.ca6b3355.chunk.js"></script>
```

Loading it defines two globals:

| Global | Role |
| --- | --- |
| `window.PromptDrive` | The public facade (everything below). Available immediately; live features resolve once the sim starts. |
| `window.PromptDriveBridge` | Internal engine-handle registry + event bus. Filled by the patched engine at controller init; you normally use `PromptDrive`, not this. |

The facade exists as soon as the script runs, but the engine handles it needs
for live reads/writes are only attached once the simulation actually starts
(after the **begin** splash — see [auto-start](#auto-start-bypass-the-begin-splash)).
Await `PromptDrive.ready` before calling live methods.

---

## Quick start

```js
// 1. Wait until the engine handles are attached (sim is running).
await window.PromptDrive.ready;

// 2. Read the resolved config and live state.
const cfg = PromptDrive.get();                 // full snapshot
const grip = PromptDrive.get('vehicle.gripFactor');

// 3. Change things live.
PromptDrive.dynamic.autodrive(true);
PromptDrive.dynamic.cruise({ enabled: true, speed: 22 }); // m/s
PromptDrive.dynamic.season('winter');          // spring | summer | fall | winter
PromptDrive.dynamic.timeOfDay('dusk');         // morning | midday | dusk | night
PromptDrive.dynamic.weather('snow');           // clear | rain | snow | fog (independent of time)
PromptDrive.dynamic.lanes({ forward: 2, backward: 2 });   // ±1/direction live

// 4. Observe.
PromptDrive.on('tick', (s) => console.log(s.speed, s.onRoad));
const state = PromptDrive.telemetry.state();
```

---

## The `window.PromptDrive` facade

```
version                       // "1.0"
ready                         // Promise, resolves with the facade once handles attach

schema()                      // full config descriptor (self-documenting)
get(path?)                    // resolved snapshot, or one value by dot-path

config.set(partial)           // stage static fields (incl. world.*)
config.pending()              // staged-but-not-applied diff
config.clear()                // drop everything staged
config.apply({ mode })        // 'reload' (default) | 'ahead'
config.autostart(bool)        // bypass the "begin" splash on next load

world.get()  world.list()     // active / stored / staged world; what this build can load
world.set(spec)  world.reset()  world.apply()  world.check(spec)
world.info()  world.position()  // active world's tables; car's route coordinate
health()                      // engine 'loading' | 'running' | 'error' (Critical Error)

dynamic.set(partial)          // apply many live fields at once
dynamic.season(name)  dynamic.timeOfDay(t)  dynamic.weather(w)  // three independent axes
dynamic.skin(name)            dynamic.cycle(idx)     // advanced: raw skin / day-night cycle
dynamic.headlights(bool)      dynamic.autodrive(bool) dynamic.driveMode(m)
dynamic.camera(mode)          dynamic.lanes(cfg)     dynamic.cruise(cfg)
dynamic.grip(f)   dynamic.speed(f)   dynamic.fov(f)   dynamic.units(u)
dynamic.hideMenu(bool)        // participant lockdown: hide the bottom-bar menu icons
dynamic.input(signals)        // live drive: forward/backward/left/right/boost/handbrake

telemetry.state()             // instantaneous ego snapshot
telemetry.metrics()           // computed driving-performance report
telemetry.report()            // alias of metrics()

traffic.get()                 // traffic config { enabled, density, speed, oncoming, seed }
traffic.set(cfg)              // persist config (applies on reload)
traffic.state()               // live actor list (id, lane, mode, speed)
traffic.spawnStopped(o)       // stopped-vehicle event: { distance, lane }
traffic.clear()               // remove all traffic vehicles

wheel.get()  wheel.set(cfg)   // steering-wheel rig config (applies live)
wheel.state()                 // device, raw axes/buttons, computed signals
wheel.devices()               // connected gamepads
wheel.actions()               // bindable actions [{ id, label, kind }]
wheel.bind(btn, action)  wheel.unbind(btn)
wheel.calibrate(target)       // guided capture: 'steer'|'throttle'|'brake'|'clutch'
wheel.captureButton(action)   // bind the next pressed wheel button
wheel.cancelCapture()  wheel.resetCalibration(target?)
wheel.pushToTalk()            // PTT state { active, button, mode, buttons, … }
wheel.setPushToTalk(opts)     // { button?, mode?:'hold'|'toggle', indicator?, active? }

console.state()               // center stack: apps, layout, audio/phone/comfort (see below)
console.open(id)  console.layout(mode)  console.swap()  console.tap(u, v)
console.audio.*  console.phone.*  console.comfort.*

vehicle.get(keys?)  vehicle.set(partial)  // CAR-bench ContextState (31 fields)
vehicle.snapshot()  vehicle.reset(cfg, opts)  vehicle.benchmark(on)  vehicle.fixed.get()

feedback.agent(state, detail?) // agent interaction state: idle|listening|thinking|speaking|confirm|action|error
feedback.state()              // current { state, detail, at }
feedback.list()               // registered cabin feedback features
feedback.enable(bool)  feedback.enabled()  // show/hide the whole feedback layer

metrics.families()            // metric families (lane keeping, speed, …) + member ids
metrics.selection()           // which metric ids are currently on
metrics.select(id, on)        // toggle one metric
metrics.selectFamily(fam, on) // toggle a whole family

cameraModes()                 // the current vehicle's camera modes (key + label)
seasons()  timesOfDay()       // atmosphere vocab: ['spring',…] / ['morning',…]
weathers()                    // weather vocab as { index, name }: clear/rain/snow/fog

run.start()  run.stop()  run.reset()  run.status()
run.downloadReport()          // Markdown report download
run.downloadLogs()            // JSON + CSV logs download
run.end()                     // alias of end()

end({ download })             // finalize run, auto-export report + logs, halt sim
pause()  resume()             // halt / resume the engine ticker

on(event, fn)   off(event, fn)   subscribe(fn)   // event stream
```

Every mutating call returns a **result object**: `{ ok: true, value }` on
success (with `clamped: true` if a value was coerced into range), or
`{ ok: false, error, … }` on failure. `dynamic.set` returns a map of
per-path results.

### Introspection

**`schema()`** → the self-documenting contract. Generated from the engine's own
descriptors plus the API field table, so it survives content additions.

```js
{
  version: "1.0",
  fields: {
    "vehicle.gripFactor": { type:"float", class:"both", min:0.25, max:3, step:0.01, desc:"…" },
    "scene.sceneName":     { type:"enum",  class:"static", values:["Hills"], desc:"…" },
    …
  },
  // runtime-discovered, when the sim is live:
  scenes: {
    Hills:  { topography:[…], skins:[…], skinWeathers:{ summer:[…], winter:[…] } }
  }
}
```

`class` is `"static"`, `"dynamic"`, or `"both"`. Use `schema().scenes` to
discover the valid skins and per-skin weather lists for the loaded content.

**`get(path?)`** → the resolved config snapshot across every domain. With no
argument you get the whole tree; with a dot-path you get one value.

```js
PromptDrive.get();                    // { scene:{…}, lanes:{…}, vehicle:{…}, controls:{…}, graphics:{…}, units:0 }
PromptDrive.get('controls.autodrive') // true
PromptDrive.get('scene.timeOfDay')    // 'midday'   (also scene.season / scene.weather)
```

### Dynamic config — `dynamic.*`

Live setters that mutate the running sim through the engine's own setter paths
(the same ones the settings panel uses, so the API and UI never diverge). They
require a **live simulation** — called before the sim starts they return
`{ ok:false, error:"engine_rejected", message:"engine not ready …" }`.

`dynamic.set(partial)` takes a map of `path → value` and returns a per-path
result map:

```js
PromptDrive.dynamic.set({
  'vehicle.mode': 'RWD',        // or 2
  'vehicle.gripFactor': 1.5,
  'scene.season': 'winter',
  'scene.timeOfDay': 'night',
  'scene.weather': 'snow',
  'lanes': { forward: 2, backward: 2 },
  'controls.cruise': { enabled: true, speed: 18 },
  'graphics.verticalFov': 75,
});
// → {
//   'vehicle.mode':       { ok:true, value:2 },
//   'vehicle.gripFactor': { ok:true, value:1.5 },
//   'scene.season':       { ok:true, value:'winter' },
//   'scene.timeOfDay':    { ok:true, value:'night' },
//   'scene.weather':      { ok:true, value:'snow' },
//   'lanes':              { ok:true, value:{forward:2,backward:2,width:null} },
//   'controls.cruise':    { ok:true, value:{enabled:true,speed:18} },
//   'graphics.verticalFov': { ok:true, value:75 }
// }
```

Convenience wrappers each call `dynamic.set` for one field:

| Method | Field | Notes |
| --- | --- | --- |
| `season(name)` | `scene.season` | `"spring"`/`"summer"`/`"fall"`/`"winter"` (also accepts `"autumn"`). Sets the palette; keeps time of day + weather. |
| `timeOfDay(t)` | `scene.timeOfDay` | `"morning"`/`"midday"`/`"dusk"`/`"night"`. Independent of weather. |
| `weather(w)` | `scene.weather` | `"clear"`/`"rain"`/`"snow"`/`"fog"`. Independent of time of day. Fog is synthetic thick haze. |
| `skin(name)` | `scene.skin` | *Advanced.* Raw engine skin key — prefer `season()`. See `schema().scenes`. |
| `cycle(idx)` | `scene.dayNightCycle` | `0` off, `1`=180 s, `2`=480 s, `3`=900 s. Auto-advances time of day when on. |
| `driveMode(m)` | `vehicle.mode` | `"AWD"`/`"FWD"`/`"RWD"` or `0`/`1`/`2`. |
| `grip(f)` | `vehicle.gripFactor` | `0.25`–`3`. |
| `speed(f)` | `vehicle.speedFactor` | `0.5`–`2`. |
| `autodrive(bool)` | `controls.autodrive` | Autopilot follows the ego lane. |
| `headlights(bool)` | `controls.headlights` | Manual override of auto-dusk behaviour. |
| `camera(mode)` | `controls.camera` | `"next"` cycles; or a mode key/label from `cameraModes()` — the engine steps toward it. `cameraModes()` returns the current vehicle's full set (e.g. Near/Far Chase, First Person in-cabin, Bonnet, Hood). |
| `lanes(cfg)` | `lanes` | `{forward, backward, width}`. **Live changes clamp to ±1/direction.** `world_controlled` while a guided world with a lane table runs. |
| `cruise(cfg)` | `controls.cruise` | `{ enabled, speed, unit }`. `speed` is m/s by default; pass `unit:'display'` to give it in the current display units (MPH/KPH) — the autopilot's target speed. Returns `{ enabled, speedMs, speedDisplay, unit }`. |
| `fov(f)` | `graphics.verticalFov` | `40`–`80`. |
| `units(u)` | `units` | `0` MPH/MI, `1` KPH/KM. |
| `hideMenu(bool)` | `ui.hideMenu` | Participant lockdown — hides the bottom-bar menu icons + autodrive toggle so a participant can't change conditions. Live toggle does **not** persist; use `config.set`/`apply` (or `?hideMenu=1`) to bake it across reloads. |

**Atmosphere — season / time of day / weather.** These are three *independent*
axes (settable live and via static config), so you can combine any season with
any time of day and any weather — e.g. `winter` + `night` + `rain`. They are the
recommended replacement for the old opaque `scene.weatherIndex`, which conflated
time of day and weather in one flat list. Under the hood they desugar to the
engine's `skin` + `weatherIndex` (on the Hills scene, `weatherIndex = timeIdx*4 +
weatherIdx`); `scene.skin` / `scene.weatherIndex` remain for advanced use.
Caveats: the three axes apply to the **Hills** scene (the only scene offered;
see `scene.sceneName`); `fog` has no dedicated engine preset, so it is synthesized as
thick haze (tightened fog distance) on top of the chosen time of day; and `rain`
is conveyed by overcast light + wet haze + rain audio (the engine has no rain
particle mesh), while `snow` shows falling snow. `seasons()`, `timesOfDay()` and
`weathers()` return the vocabularies; `schema().atmosphere` lists them too.

**Live drive inputs** — `dynamic.input(signals)` feeds a virtual input source
that is OR'd into the per-frame controls, letting a service *drive* the car:

```js
PromptDrive.dynamic.autodrive(false);                 // take manual control
PromptDrive.dynamic.input({ forward: 1, right: 0.5 });// values 0..1
// … later …
PromptDrive.dynamic.input({ forward: 0, right: 0 });  // release
```

Accepted keys: `forward`, `backward`, `left`, `right`, `boost`, `handbrake`
(each `0`–`1`). For most agent use-cases, autodrive + cruise + lane/weather
control is enough and this hook is optional.

### Static config — `config.*`

Static fields are consumed during world/vehicle generation, so they are
**staged** and then applied. Applying commits them to the `localStorage`
substrate the engine reads on load and reloads the sim.

```js
PromptDrive.config.set({
  'scene.seed': 'demo7',
  'scene.topography': 'hard',
  'scene.season': 'winter',               // atmosphere: three independent axes
  'scene.timeOfDay': 'dusk',
  'scene.weather': 'fog',
  'vehicle.type': 'Truck',
  'lanes': { forward: 3, backward: 0 },   // initial layout (full range, not ±1)
});
PromptDrive.config.pending();             // → the staged diff (incl. desugared scene.skin/weatherIndex)
PromptDrive.config.apply({ mode: 'reload' }); // commit + reload → starts in winter / dusk / fog
```

- `config.set(partial)` validates and stages; returns per-path
  `{ ok, value, staged:true }`. Nothing is written or reloaded yet. A seed the
  engine would refuse (empty, or containing `?` or whitespace) returns
  `bad_value` with a `message` instead of loading into the engine's
  "Bad seed" screen.
- `config.pending()` returns the staged-but-not-applied diff.
- `config.clear()` drops everything staged (including a staged world) →
  `{ ok, value:{ cleared:[paths] } }`.
- `config.apply({ mode })`:
  - `'reload'` (default) — writes staged fields to `localStorage` and reloads.
    String fields (`seed`, `sceneName`, `topography`, vehicle `type`) are written
    raw; the rest as JSON, matching exactly how the engine reads them back.
    The engine prefers `?seed=`, `?node=` and `?topo=` over `localStorage`, so
    when this apply commits `scene.seed`, `scene.startNode` or
    `scene.topography`, the matching query parameter is removed from the
    address bar first and listed in the result's `droppedQuery`.
  - `'ahead'` — for `lanes` only: stamps the new layout onto the road ahead
    (the `LaneRoads` rebuild-ahead model) without a reload. Returns
    `world_controlled` while a guided world with a lane table runs, and
    `requires_apply` (`applyMode:'reload'`) while a world is staged.
- `config.autostart(bool)` — see [auto-start](#auto-start-bypass-the-begin-splash).

**Choosing the world.** The `world.*` keys stage which world the next load
runs (see [Worlds](#worlds--world)). The keys given in one `config.set` call
describe one world and are checked together, at stage time, against what this
build can load:

```js
PromptDrive.config.set({ 'world.kind': 'test', 'world.test': 'lanes', 'scene.seed': 'demo7' });
PromptDrive.config.apply();                       // reloads into test:lanes on seed demo7

PromptDrive.config.set({ 'world.spec': 'test:seg:60x0,40x0.5,200x0' }); // whole spec, alone
PromptDrive.config.set({ 'world.kind': 'highway', 'world.hand': 'right' }); // right-hand traffic
PromptDrive.config.set({ 'world.kind': 'suburban' }); // endless suburb laid out from scene.seed
PromptDrive.config.set({ 'world.kind': 'urban' }); // endless city blocks laid out from scene.seed
PromptDrive.config.set({ 'world.hand': 'right' }); // alone: the staged (else stored) world, mirrored
PromptDrive.config.set({ 'world.kind': 'rural' }); // back to the native road
PromptDrive.config.set({ 'world.map': 'ingolstadt-01@2026.12' }); // the OpenStreetMap route round Ingolstadt
PromptDrive.config.set({ 'world.map': 'ingolstadt-01@2027.01' });
// → { 'world.map': { ok:false, error:'unknown_map', message:'no map world … in this build (known: ingolstadt-01@2026.12) …' } }
```

`world.test` implies `world.kind: 'test'` and `world.map` implies `'map'`.
`world.hand` (`left` | `right`) sets the traffic hand of the world it comes
with; given alone it re-stages the staged world, else the stored one, with
that hand (see *Traffic hand* under [Guided worlds](#guided-worlds-preview)).
The rural road answers `bad_config` to `right`.
`world.spec` describes the whole world and must come alone (`bad_config`
otherwise). On success each given key answers `{ ok, value, staged:true,
world:'<spec>' }`, and a new world replaces any staged before. On failure
every given key carries the same world error code (see
[Validation & error codes](#validation--error-codes)) and nothing is staged.
Staged `lanes` are ignored by a world with its own lane table; staging such a
world after them adds a `warning`, staging `lanes` after it returns
`world_controlled`. Saved progress and `scene.startNode` are kept per world.

### Worlds — `world.*`

The road a load runs: the native rural generator, or a guided world that
follows a precomputed layout (design: [`worlds-plan.md`](worlds-plan.md);
mechanics: [Guided worlds](#guided-worlds-preview)). A world is read once per
load, so every change applies on reload. Everything here works before the
sim starts, except `position()`.

| Call | Returns |
| --- | --- |
| `world.get()` | `{ active, stored, storedSpec, pending, error, live }`: the world this page runs (`id`, `kind`, `label`, `guided`, `hand`, `nodes`, `terrain`, `lanes`, `deco`, …), the one stored for the next load and its spec, the one staged with `config.set` (spec or `null`), why a `?world=` / `?map=` was refused (or `null`), and the live drive state (`vehicleIndex`, `routeEndNode`, `routeEnded`, …). |
| `world.list()` | What this build can load: `kinds` (with `available`), `tests` (built-in tables), `maps` (`{ spec, map, label, hand, world }` for each map world this build pins), `open` (`{ spec, pack, label, hand, world }` for each pack an open world drives), `hands` (`['left', 'right']`), terrain and decoration profiles. |
| `world.check(spec)` | Validates a spec string or config object without storing it → `{ ok, value, spec, id, guided, hand, lanes, deco }` or the error `set` would return. |
| `world.set(spec)` | Stores the world for the next load → `{ ok, value, spec, appliesOn:'reload' }`. |
| `world.reset()` | Stores the rural road for the next load. |
| `world.apply()` | Same as `config.apply({ mode:'reload' })`: commits anything staged and reloads. |
| `world.info()` | `active()` plus the active tables: `segments` (steer; `null` for the highway, the suburb and the city, which are generated), `laneTable`, `decoTable`, `terrainProfile`, `synth` (a synthetic world's generator, seed and progress, below; `null` otherwise), `map` (a map world's load state, below; `null` otherwise), `open` (an open world's load state and where the car is, as `WorldRoads.open()` under *Open worlds*; `null` otherwise), `live`, `error`. |
| `world.position()` | Where the car is along the road, or on an open world's network (below). `not_ready` until the car is on the road. |
| `world.toLocal(lat, lon)` | Map and open worlds: WGS84 degrees → world metres `{ x, z }` (x east, z south; the height is the engine's terrain). Also takes `{ lat, lon }`. |
| `world.toWgs84(x, z)` | Map and open worlds: world metres → `{ lat, lon }`. Also takes `{ x, z }`. |
| `world.route(req?)` | Open worlds (WP24): `route({ waypoints, options })` (or `route([...])`) plans a route from the street the car drives, through `waypoints` (any via points, then the end; each `{ x, z }`, `{ lat, lon }` or `{ vertex }`, snapped to the network) with the router's `options`, never starting with a U-turn, and the autopilot follows it to its end, stops and fires `worldDriveEnd` → `{ length, arcs, turns, waypoints }`. `route(null)` drops the route and the autopilot drives on by its own choices → `null`. `route()` reads the drive: `{ version, core: { arcs, coreArcs, coreKm }, active, seed, street, target: { speed, d }, cap ('follow' \| 'yield' \| null: the traffic holds the car below its target, WP25), route: { length, arcs, left, done } \| null, stats: { frames, seconds, metres, resets, lost, stuck, offStreet, wrongWay, latMax, latOver, stepMsMax }, limits }`. Errors: `not_open`, `not_ready`, `bad_request`, `bad_waypoint`, `no_route`. |
| `world.road(k?)` | Map worlds: the OpenStreetMap edge under road node `k` (default: the car's node) → `{ node, edge, dir, name, ref, cls, junctions }`, or `null` on the run-out after the route end. The lead-in before the start lies along the first street and reports its edge. `junctions` lists the OSM node ids of junctions the node crosses (or `null`). Open worlds have no road nodes: `road()` is the car's street and `road({ x, z, heading })` the street at any point (heading defaults to 0), both as `street` in `world.position()` with `ground`, or `null` more than 25 m from a street; a number answers `bad_value`. |

The three geographic calls answer `not_ready` while a map world is still
loading its corridor or an open world its pack, and `no_geo` on any other
world, or when the map or pack failed to load. A bad argument gives
`bad_value`.

**`world.info().map`** reports a map world's load:
`{ state: 'loading' | 'ready' | 'failed', name, spec, hand, world: { id,
version, sha256 }, route, corridor, origin: { lat, lon }, nodes,
routeEndNode, edges, junctions, licence: { id, attribution }, osmBase, ms,
error }`. `route` and `corridor` are the SHA-256 hashes the build pins, `ms`
the time the check took, and `error` (`{ code, file, message }`) why a
failed load stopped.

**`world.position()`** finds the nearest of the road's 1 m sub-samples around
the car's node and refines it along the local tangent:

```js
{
  world: 'test:basic', kind: 'test',
  hand: 'left',                 // traffic hand: 'left' | 'right'
  node: 57, t: 0.34, s: 57.34,  // route coordinate: s = node + t (10 m per node)
  x, y, z, heading,             // engine frame, metres / radians
  lateral: -1.42,               // m from the road midline, + = driver's right
  onRoad: true,
  routeEndNode: 162,            // last table node (null on rural and the endless highway, suburb and city)
  onRunout: false,              // s ≥ routeEndNode: the endless straight run-out
  edge: null, lat: null, lon: null  // map worlds: the OSM edge id under the node and the
                                    // car's WGS84 position (edge null on the run-out)
}
```

`lateral` is physical: it does not flip with the traffic hand. On a
two-way road in left-hand traffic the autopilot's usual `lateral` is about
−1.4 m; in a right-hand world it is about +1.4 m. Over a test drive `s` and
`lateral` matched an independent projection onto the node polyline within
0.005 node and 2 cm.

On an **open world** there is no route coordinate: `node`, `t`, `s` and
`routeEndNode` are `null`, and the street under the car comes from the
same lookup the facade runs each frame (`WorldRoads.locate`):

```js
{
  world: 'open:ingolstadt-01@2026.12', kind: 'open', hand: 'right',
  node: null, t: null, s: null, routeEndNode: null, onRunout: false,
  x, y, z, heading, onRoad,
  lateral: 1.6,                 // m from the street's centre line, + = driver's right
  edge: 'e816133986_0',         // the OSM edge under the car (null > 25 m from a street)
  lat, lon,                     // the car's WGS84 position
  street: { name, ref, cls, dir, along, lane, lanes, laneOffset, vmaxKmh, d, legal },
  ground: 0,                    // 0 street or junction, 1 verge, 2 ground, 3 sidewalk
  odometer: 1234.5,             // m driven, saved with the pose (see Open worlds)
  wrongWay: false,              // against a one-way street, on its carriageway (not in a junction)
  inside: true                  // in the town (the pack's box inset by 100 m)
}
```

`dir` is `'forward'` or `'backward'` along the edge's geometry, `legal` the
directions the street allows (1 forward only, −1 backward only, 0 both).
Over a 10 km test drive `lateral` and `edge` matched an independent
`owLocate` on the same pack exactly (worlds-plan Appendix Y).

**Query parameters.** `?world=<spec>` and `?map=<mapId>@<version>` (short for
`?world=map:…`) choose the world for one load and are persisted, like
`?seed=`. A spec the build cannot load is refused, logged, reported by
`world.get().error` and the `worldError` event, and the stored world is kept.

**Map worlds** follow a route through an OpenStreetMap extract, in
right-hand traffic: `?map=ingolstadt-01@2026.12` drives 3.05 km from
Neuburger Straße round the north of Ingolstadt's old town to Goethestraße.
The page fetches the route's `corridor.json` and `route.json` and the
world pack's `manifest.json`, `LICENSE` and `NOTICE.md`, and checks every
file against SHA-256 hashes pinned in the build before the engine builds
any road. A map world **fails closed**: a missing file, a changed hash, a
broken chain or bad content stops the load. Then a blocking dialog names the
file and offers *Drive the rural road instead* or *Try again*,
`worldError` fires with `kind:'load'`, and `health()` reports
`engine:'error'`. It never falls back silently. While a map world runs, the
top-left corner credits the map data ("Map data © OpenStreetMap
contributors (ODbL)").

**Draft routes.** The world viewer ([`world-viewer.html`](world-viewer.html))
builds a route through any pack in the browser and stores it in this
browser (`localStorage['pd-world-draft']`); `?map=draft` (or
`world.map: 'draft'`) drives it. A draft is a map world whose pin is its
own: the build pins no hash for it, so the page takes the route and
corridor from storage and still fetches and checks the world pack against
the pack id the corridor names (a draft cannot run on a changed pack).
`world.get().active.id` is `map:draft-<12 hex of the corridor hash>` and
the progress suffix `_world-map-draft-<12 hex>`, so each draft keeps its own
saved progress. `world.info().map` says `draft: true` and names the draft's
own map (`<id>@<ver>`), the game marks it "DRAFT ROUTE, NOT PINNED" beside
the map credit, and content sessions refuse it (`map_mismatch`: no content
map pins a draft). With no readable draft stored, `?map=draft` answers
`no_draft`. To commit a draft, run the `world:route` command the viewer
prints and pin the result in `WORLD_MAPS`.

**Panel.** The in-game settings sidebar has a **world** section: the world
running now, a kind / test table / map / custom spec picker for the next
load (kinds this build cannot load are greyed out), a **Traffic** choice
(left-hand / right-hand, shown for the highway, the suburb, the city and built-in test tables;
a custom spec takes `;hand:right` in its text; a map brings its own),
**Load world** and **Back to rural**. While a map world loads, the panel says
so; if it failed, it shows the code and file.

### Engine health — `health()`

The engine reports a failed load or generation only on screen ("Critical
Error") and stops, while the API keeps answering and the last `tick` stays
in place. `health()` tells the caller:

```js
PromptDrive.health();
// → { ok:true, value:{ engine:'running', attached:true, error:null, loadError:null } }
// after a Critical Error:
// → { ok:true, value:{ engine:'error', attached:true,
//      error:{ title:'Critical Error', message:'Apologies - please click below …', at:13.3 } } }
```

`engine` is `'loading'` until the handles attach, `'running'` after, and
`'error'` once the error screen shows (the `simError` event fires once).
A map world whose files fail their check is an `'error'` too, and the engine
never attaches:
`error:{ title:'Map world not loaded', message:'map:ingolstadt-01@2026.12: hash_mismatch (corridor.json): …', world:{ kind:'load', code, file, message } }`.
`loadError` keeps the first uncaught page error before the engine attached,
for a load that died without the error screen. To recover, stage a fresh
static config and apply it: the API still works on a failed sim, e.g.
`config.set({ 'scene.seed': 'a1b2c3d4', 'scene.startNode': 0, 'world.kind': 'rural' })`
then `config.apply()`.

You can stage `both`-class fields via `config.set` too; on `apply({reload})`
they are applied live before the reload so they also persist.

### Telemetry — `telemetry.*`

**`telemetry.state()`** — an instantaneous ego snapshot:

```js
{
  t,            // seconds (performance clock)
  speed,        // m/s
  steerRad,     // steering angle, radians
  heading,      // radians
  posX, posY, posZ,
  onRoad,       // bool
  wrongWay,     // bool
  headlights,   // bool
  autodrive,    // bool
  driveMode,    // "AWD" | "FWD" | "RWD"
  units,        // 0 | 1
  vehicle,      // "Roadster" | "Truck" | "Shuttle"
  season,       // "spring" | "summer" | "fall" | "winter" (raw skin off the Hills grid)
  timeOfDay,    // "morning" | "midday" | "dusk" | "night" (null off the Hills grid)
  weather,      // "clear" | "rain" | "snow" | "fog" (null off the Hills grid)
  agent,        // voice-agent interaction state (see feedback.*), when the feedback layer is loaded
  lane,         // { forward, backward } under the car, when multi-lane roads are active
  road,         // { node, hand, maxspeedKmh, edge, name, junction, lat, lon } — the road node
                // under the car, the traffic hand ('left' | 'right') and its speed limit (km/h)
                // when a guided world's lane table sets one, else null. Map worlds also give
                // the OpenStreetMap edge id and street name under the node, the OSM node id
                // of a junction the node crosses, and the car's WGS84 lat / lon; null elsewhere.
                // Open worlds: node and junction null, plus cls, dir, lane, lateral, ground
                // and odometer of the street under the car (see world.position())
  traffic       // { count, lead: { gap, speed, lane, id } | null } when traffic is active —
                // the ego's lead vehicle (bumper gap in m, speed m/s), for THW/TTC measures
}
```

For the car's position along the road (route coordinate, lateral offset)
use [`world.position()`](#worlds--world).

**`telemetry.metrics()`** / **`telemetry.report()`** — the structured
driving-performance report from the metrics subsystem (SDLP, lateral position,
lane departures, speed/SDS, steering reversals/entropy, TTLC, throttle/brake/jerk,
collisions), or `null` if metrics are unavailable.

### Traffic — `traffic.*`

AI traffic road actors (`window.RoadTraffic`, `src/traffic/`). The **config**
is static — persist it and reload (it also stages through
`config.set({ traffic: {…} })` / `config.apply`); the **stopped-vehicle event**
is live.

```js
PromptDrive.traffic.get();   // { ok:true, value:{ enabled, density, speed, oncoming, seed } }
PromptDrive.traffic.set({ enabled: true, density: 8, speed: 18 });
// → { ok:true, value:{ …persisted config }, appliesOn:'reload' }

PromptDrive.traffic.state();
// → { ok:true, value:{ enabled, attached, count,
//      vehicles:[ { id, lane, mode:'driving'|'stopped'|'crashed', speed, nodeIndex, event } ] } }

PromptDrive.traffic.spawnStopped({ distance: 120, lane: 1 });
// → { ok:true, value:{ id, distance, lane, nodeIndex } }
//   | { ok:false, error:'engine_rejected' }   (sim not live)
//   | { ok:false, error:'bad_value', message } (no such lane / road not built)

PromptDrive.traffic.clear();  // remove all traffic vehicles
```

- `enabled` (bool, default off), `density` 0–16 vehicles, `speed` 2–45 m/s
  (constant cruise speed for all traffic), `oncoming` (bool), `seed`
  (string | null — null derives from the scene seed; the same seed reproduces
  the same colors and spawn pattern).
- **Lane addressing**: `1..forward` are ego-direction lanes (`1` = the ego's
  lane, adjacent to the divider); `-1..-backward` are oncoming.
- Traffic vehicles hold their lane at the configured speed and brake — down to
  a full stop — behind anything in their lane (other traffic, a stopped
  vehicle, or the ego). Ego↔traffic collisions play the engine's collision
  audio and count in the driving-metrics `collisions` events.
- **Open worlds** (`?world=open:…`, worlds-plan WP25, Appendix AD): the same
  calls drive traffic on the pack's street network. Each vehicle picks its own
  turns and lane, follows along its own way, and takes junctions by street
  class, then turns across oncoming traffic yield, then from the right (no
  signals). The autopilot follows them and yields at junctions too
  (`world.route().cap`: `'follow'`, `'yield'` or `null`), but does not see a
  stopped event. `state().vehicles[]` carries `edge`, `x`, `z` and `waiting`
  (`nodeIndex` is `null`) plus `network: true` and `version`;
  `spawnStopped` places the vehicle `distance` metres along the autopilot's
  line (or the way a fresh plan from the car takes) and returns its `edge`.
  On a pack that failed to load, `spawnStopped` answers `engine_rejected` and
  `state()` carries `error`. `world.info().open.traffic` gives the
  simulation's version, seed, count, the autopilot's cap and its counters
  (`spawned`, `recycled`, `contacts`, `egoContacts`, `deadlocks`, `yields`).
- Lanes are read per road node, so the layout at the spawn point decides which
  lanes a vehicle can spawn in. Where a lane ends (a lane drop tapering in),
  its vehicles keep to the shrinking carriageway and zip-merge with the next
  lane in road order; a vehicle whose side has no lane left is removed. On a
  guided world with speed limits, traffic spawns and cruises at most at the
  limit (*Guided worlds*).
- With traffic enabled, a default 1+1 road is treated as **lane-centred**: same
  width, but the ego autopilot follows its own lane's centre (markings drawn)
  so the oncoming lane is clear.

### Steering wheel — `wheel.*`

Physical steering-wheel + pedal rigs (Logitech G923-class) via the browser
Gamepad API (`window.WheelControls`, `src/wheel/`). All calls work **live and
pre-launch** — the subsystem owns its own persistence
(`localStorage['pd-wheel-config']`) and the engine polls it per frame once the
sim runs. Enabling wheel input switches `controls.input` to gamepad (`2`),
also persisted for the next load.

```js
PromptDrive.wheel.get();
// → { ok:true, value:{ enabled, deviceId,
//      axes:{ steer:{index,min,max,center},
//             throttle:{index,rest,full}, brake:{…}, clutch:{…} },
//      steering:{ rangeDeg, wheelDeg, deadzone, compensateLinearity },
//      pedals:{ deadzone }, pushToTalk:{ mode, indicator },
//      bindings:{ "0":"cameraNext", … } } }

PromptDrive.wheel.set({ enabled: true, steering: { rangeDeg: 360 } });
PromptDrive.wheel.state();
// → { ok:true, value:{ supported, connected, device:{index,id,axes,buttons},
//      axes:[…raw], buttons:[{pressed,value}…],
//      signals:{ steer, throttle, brake, clutch }, active, pushToTalk, capturing } }

PromptDrive.wheel.actions();    // bindable actions: pause, cameraNext,
                                // weatherNext/Prev, timeNext/Prev,
                                // skinNext/Prev (season), headlights,
                                // autodrive, cruiseToggle/Up/Down, handbrake,
                                // handbrakeToggle, boost, reverse, reset, mute, toggleUI,
                                // pushToTalk
PromptDrive.wheel.bind(9, 'pause');
PromptDrive.wheel.calibrate('brake');        // guided capture — press the pedal
PromptDrive.wheel.captureButton('weatherNext'); // bind the next pressed button
```

- **Axis model**: pedals are calibrated *rest→full* ranges (a G923 pedal rests
  at +1 and reads −1 fully pressed), auto-ranged from live input and refined
  by `calibrate()`. Steering maps a configurable physical rotation
  (`steering.rangeDeg`, default 540°) onto full in-game lock.
- **Calibration/capture is asynchronous**: `calibrate`/`captureButton` return
  `{ ok:true, value:{ capturing, durationMs } }` immediately; completion is
  announced on the event stream (`wheelCalibrated`, `wheelBinding`). The
  capture reads the gamepad in the **sim's window**.
- Config is also settable via `dynamic.set({ wheel: {…} })` and stageable via
  `config.set` (it commits through the same owner).
- **Atmosphere buttons**: `weatherNext/Prev` and `timeNext/Prev` step one axis
  by name (clear → rain → snow → fog, morning → midday → dusk → night,
  wrapping) through `dynamic.weather` / `dynamic.timeOfDay`, leaving the other
  axes untouched.
  `skinNext/Prev` cycle the season.
- **Live buttons**: `wheel.state().value.buttons[i].pressed` is the raw
  per-button state (the test console shows it as a live chip row); every bound
  press also emits `wheelAction { action }`.

#### Push to talk

Any wheel button can act as a push-to-talk (PTT) key for an external voice
agent. The sim does not capture audio itself: it publishes the talk window on
the event stream so the agent (over postMessage / BroadcastChannel /
WebSocket) opens and closes its microphone.

```js
PromptDrive.wheel.setPushToTalk({ button: 19 });        // bind (replaces any previous PTT button)
PromptDrive.wheel.setPushToTalk({ mode: 'toggle' });    // 'hold' (default) | 'toggle'
PromptDrive.wheel.setPushToTalk({ indicator: false });  // don't drive the cabin agent indicator
PromptDrive.wheel.setPushToTalk({ button: null });      // unbind PTT
PromptDrive.wheel.setPushToTalk({ active: true });      // open the window without the wheel (source 'api')
PromptDrive.wheel.pushToTalk();
// → { ok:true, value:{ active, button, source:'wheel'|'api'|null, since,
//      mode, indicator, buttons:[19] } }

// Event stream:
// pushToTalk { active:true,  button:19, source:'wheel', mode:'hold' }
// pushToTalk { active:false, button:19, source:'wheel', mode:'hold', durationMs:1840, reason?:'released' }
```

- Config lives in the wheel config as `pushToTalk: { mode, indicator }`; the
  button is an ordinary binding (`bindings[btn] = 'pushToTalk'`), so
  `wheel.bind(btn, 'pushToTalk')`, `captureButton('pushToTalk')` and
  `wheel.set({ pushToTalk: { mode: 'toggle' } })` work too.
- **hold**: open while the button is down. **toggle**: each press flips it.
- With `indicator` on (default), opening sets `feedback.agent('listening')`
  and closing returns it to `idle` — only if the agent hasn't already moved
  on (e.g. to `thinking`).
- The window is force-closed (`reason`: `config` / `disconnected`) when the
  PTT button is unbound, the wheel is disabled, the mode changes, or the
  device disconnects. The button is read by the engine's per-frame input, so
  wheel PTT works once the sim is running (also while paused).

### Center console — `console.*`

The in-cabin **center stack**: a 16:9 touchscreen with a tight black rim on
the lateral center of the dashboard (`window.CenterConsole`, `src/console/`).
It hosts five apps — **map**, **nav**, **audio**, **phone**, **comfort** —
selectable via the icon dock on the lower side of the screen, shown either
fullscreen or in a ⅔ + ⅓ split. The screen renders (and accepts mouse/touch
taps) only in the **first-person camera**; the API below works from any camera
mode once the sim is running. All calls are **live-only** and return
`{ ok:false, error:'unavailable' }` before launch.

The console can be turned off in the vehicle settings ("Interior: Show center
console", `vehicle.showConsole` — a static or live config field like
`vehicle.showWheel`). While it is off the console is **not rendered**, and
every action call (`open`, `split`, `swap`, `layout`, `tap`, `audio.*`,
`phone.*`, `comfort.*`) returns `{ ok:false, error:'disabled' }`. Only the
read-only `state()` stays available and reports `enabled:false`.

```js
PromptDrive.console.state();
// → { ok:true, value:{ enabled, visible, layout:{mode:'full'|'split', primary, secondary},
//      apps:['map','nav','audio','phone','comfort'],
//      audio:{ index, track:{id,title,artist,album}, playing, positionSec,
//              durationSec, volume },
//      phone:{ phase:'idle'|'incoming'|'active', caller, callSec, ringSec,
//              contactCount },
//      comfort:{ driver:{tempC,fan,seatHeat}, passenger:{…}, rear:{…},
//                auto, sync } } }

PromptDrive.console.open('nav');           // app → fullscreen primary
PromptDrive.console.split('map', 'audio'); // ⅔ map + ⅓ audio
PromptDrive.console.layout('full');        // or 'split'; no arg → read layout
PromptDrive.console.swap();                // swap primary ↔ secondary

// Audio player (sample library from the repo's own media files).
PromptDrive.console.audio.play('summer-haze'); // index, id, or none = current
PromptDrive.console.audio.toggle();
PromptDrive.console.audio.next();          // .prev(), .pause()
PromptDrive.console.audio.seek(0.5);       // fraction 0..1
PromptDrive.console.audio.volume(0.4);     // user volume 0..1
PromptDrive.console.audio.status();

// Phone: trigger an incoming call, then accept/reject; or place a call.
PromptDrive.console.phone.contacts();      // the scrollable agenda
PromptDrive.console.phone.ring('Dana');    // name / index / none = random
PromptDrive.console.phone.accept();        // → active call (live timer)
PromptDrive.console.phone.reject();        // or .end() — works in both phases
PromptDrive.console.phone.call(2);         // outgoing, straight to active

// Comfort: per-zone seat + climate (zones: driver, passenger, rear).
PromptDrive.console.comfort.set({ zone: 'driver', tempC: 22.5, fan: 3, seatHeat: 1 });
PromptDrive.console.comfort.set({ passenger: { tempC: 20 }, rear: { fan: 1 } });
PromptDrive.console.comfort.set({ sync: true }); // then driver edits mirror to all
PromptDrive.console.comfort.get();         // .reset() → defaults

// Synthetic touch: normalized 0..1 screen coords, same routing as a real tap.
PromptDrive.console.tap(0.39, 0.94);       // e.g. taps the Map dock icon
```

- **Touch model**: dock icon tap opens that app (in split mode the old primary
  moves to the ⅓ pane); the dock's right-hand button toggles split; tapping
  the small pane's header swaps panes. Apps handle their own taps/drags
  (seek/volume scrub, contact-list scrolling, comfort controls).
- **Audio** plays the repo's own mp3 ambiences as sample tracks with
  procedural cover art; it follows the engine's master volume (`AudioLevel`,
  KeyM mute) and mutes while paused. Before the first user gesture, browsers
  may block playback — the player keeps the *intent* and starts on the next
  tap (`playing:true` meanwhile).
- **Persistence**: layout (`pd-console-ui`), audio track/volume
  (`pd-console-audio`) and comfort state (`pd-console-comfort`) survive
  reloads via `localStorage`.
- **Events** (see [Events](#events)): `consoleApp`, `consoleLayout`,
  `consoleAudio`, `consolePhone` (incl. a `phase:'missed'` payload on the 30 s
  ring timeout), `consoleComfort`.

### Vehicle state — `vehicle.*`

A CAR-bench-compatible in-cabin vehicle-state store (`window.VehicleState`,
`src/vehicle/`). It mirrors the [CAR-bench](https://github.com/CAR-bench)
`ContextState` (31 mutable fields: sunroof, sunshade, trunk, four windows, four
reading lights, fog/low/high beams, ambient light, per-zone climate temperature,
steering-wheel/seat heating, fan speed, front/rear defrost, airflow direction,
AC, air circulation, navigation, and the email/call logs) plus a read-only
`FixedContext` (battery/SOC, seats occupancy, location, datetime, preferences).
Field names, enum strings, ranges and defaults are byte-faithful to the Python
models. See [`car-bench-compat-plan.md`](car-bench-compat-plan.md).

Works **live and pre-launch** — the store is engine-independent, so state
round-trips before the sim starts. When the sim is running, a subset of fields is
projected onto real visuals (baseline: `head_lights_low_beams` → engine
headlights; `climate_temperature_driver/_passenger`, `seat_heating_*`,
`fan_speed` → the console **Comfort** app); every other field is faithfully
stored and queryable.

```js
PromptDrive.vehicle.get();                       // full ContextState snapshot
PromptDrive.vehicle.get(['fan_speed','ambient_light']); // subset
PromptDrive.vehicle.set({ fan_speed: 3, ambient_light: 'BLUE' });
// → { ok:true, value:{ changed:['fan_speed','ambient_light'] } }
PromptDrive.vehicle.set({ sunroof_position: 101 }); // → { ok:false, error:'bad_value', key:'sunroof_position' }
PromptDrive.vehicle.snapshot();                  // { dynamic, fixed, benchmark }
PromptDrive.vehicle.fixed.get();                 // battery/SOC, seats_occupied, location, datetime, preferences
PromptDrive.vehicle.reset(initConfig, opts);     // per-task init (one flat dict; foreign keys ignored)
PromptDrive.vehicle.benchmark(true);             // lock all un-commanded state changes (see plan §4.5)
```

Validation is **atomic** (a single bad key rejects the whole `set`) and
**rejects** out-of-range / non-0.5-step temperatures / invalid enums rather than
clamping, so a write-through mirror can't silently mask an adapter bug. Emits
`vehicleState` (per `set`), `vehicleReset`, `vehicleBenchmark`, `vehicleFixed`
(see [Events](#events)). `benchmark`, `reset`-time linked projection, and
`ambience` are fully wired once the in-cabin linkage bundle is present.

### Cabin feedback & agent states — `feedback.*`

The in-cabin feedback layer (`window.CabinFeedback`, `src/feedback/`, bundle
`static/js/feedback.js`) renders agent activity and vehicle-state changes the
driver would otherwise not notice. Its transport facade is attached to
`PromptDrive.feedback` when the bundle boots, so it works over every transport.
It is engine-independent (works before *begin*), but the reference
**agent indicator** draws on the center console's status strip, so it is only
visible in the first-person camera with the console shown (not on the Shuttle,
which has no console).

```js
PromptDrive.feedback.agent('listening');                   // mic open
PromptDrive.feedback.agent('thinking', { tool: 'set_fan_speed' });
PromptDrive.feedback.agent('speaking', { text: 'Listo, 22 grados.' });
PromptDrive.feedback.agent('action');                      // tool call succeeded
// → { ok:true, value:{ state, detail, at } }
PromptDrive.feedback.state();      // → { ok:true, value:{ state:'action', detail:null, at } }
PromptDrive.feedback.list();       // → { ok:true, value:[{ id, title, fields, inited }, …] }
PromptDrive.feedback.enable(false); PromptDrive.feedback.enabled(); // hide / query the layer
```

| State | Reference indicator (console strip) |
| --- | --- |
| `idle` | dark band, faint centre line |
| `listening` | cyan level bars breathing from the centre (rising chime) |
| `thinking` | amber light sweeping left ↔ right |
| `speaking` | white, fast dense level bars |
| `confirm` | amber band blinking ~1 Hz (waiting for the driver's yes/no) |
| `action` | green flash + check mark, fades after ~1.5 s |
| `error` | red flash + cross, fades after ~2 s |

- `detail` is a free object passed to features (e.g. `{ text }`, `{ tool }`).
- Every change emits `agentState { state, detail, at }` and is reflected in the
  telemetry tick's `agent` field.
- Wheel **push to talk** mirrors onto this channel: opening the talk window
  sets `listening`, closing it returns to `idle` (unless the agent already moved
  on); turn that off with `wheel.setPushToTalk({ indicator:false })`.
- `enable(false)` hides every feature overlay (persisted as
  `cabin-feedback-enabled` in the sim's `localStorage`).
- **IVI request cards** (`ivi_request` feature): every successful agent request
  that changes an in-vehicle function — `vehicle.set` (CAR-bench fields) or the
  `console.audio.*` / `console.comfort.*` mutators — shows a short card on the
  center console listing what changed (`Temp · Driver  20 °C → 22 °C`). The card
  sits over the right third of the screen without changing the layout, so the
  open app (e.g. navigation) keeps running underneath, and fades after ~4 s.
  Requests less than 750 ms apart merge into one card (up to 4 lines, then
  `+N more`). When the card disappears, the function's app (Comfort for
  temperature / seat heat / fan, Audio, Nav for route fields) is put in the 1/3
  pane of the split view unless it is already on screen; the main app stays in
  the 2/3 pane. Reads (`get`), rejected requests and `vehicle.reset` show no
  card; phone calls are left out because the Phone app already opens itself.
- New features (one file per feature in `src/feedback/features/`) are covered
  in the README's *Cabin feedback layer* section.

### Content layer & vehicle-tools — `content.*`

The **only** path by which an agent (or the touch HMI) reads or acts on the
car's contacts, media and places. Content comes from a frozen, hashed
**content pack**; lookups go through the shared deterministic resolver in
[`packages/vehicle-content/`](packages/vehicle-content/) (`@hcis/vehicle-content`,
the one copy shared with WorlDrive). Contract:
[`docs/plans/worldrive-spec-content-packs-and-shared-vehicle-tools-v1.0-contract.md`](docs/plans/worldrive-spec-content-packs-and-shared-vehicle-tools-v1.0-contract.md);
runtime: [`docs/plans/promptdrive-simulator-spec-content-layer-and-vehicle-tools-v1.0.md`](docs/plans/promptdrive-simulator-spec-content-layer-and-vehicle-tools-v1.0.md).
Global: `window.VehicleContent` (`static/js/content.js`, source `src/content/`).

**Session start (fail closed).**

```js
await PromptDrive.content.load({
  session: {
    session_id: 'S-0042', study_id: 'st-7', condition: 'agent', participant_pseudonym: 'P017',
    actor: 'agent', model: 'gpt-oss-20b',
    pack_id: 'es-CO-starter', pack_version: 1,
    content_hash: 'sha256:ed1475bb…64c1',
    map_id: 'synth-town-01', map_version: '2026.11',
    tools_version: 'vehicle-tools/1.0',
    // optional: pack_url, local_time: 'Fr 10:00', mask_numbers: true
  },
  // optional: pack: {…} (inline JSON) — else pack_url, the browser cache, or
  // ./packages/vehicle-content/packs/<pack_id>.v<version>.json
});
// -> { ok:true, header } | { ok:false, error:{ code, message, detail } }
```

Checks, in order: the pack's id/version, the **recomputed** `content_hash`
(shared canonicalization), the tools version, the pack's map vs the session's,
and the **live** map (scene seed/scene/topography + a road-geometry
fingerprint, then every recorded node against the committed
`maps/<map>/<version>/road-graph.json`). Any mismatch → `phase:'failed'`, a
`session_error` log event, the sim pauses behind a full-screen message, and no
tool or task works. There is no default pack. Error codes: `bad_session_config`,
`pack_unavailable`, `pack_mismatch`, `hash_mismatch`, `tools_version_unsupported`,
`map_mismatch`, `map_not_loaded`, `map_start_offset`, `road_graph_missing`.
`content.map.apply('synth-town-01')` stages the map's scene config (reload).
A content map is pinned on the native road, on one map world or on one open
world: `content.map.list()` gives each map's `kind` (`'road'` or `'open'`),
`world` (`'rural'`, `'map:ingolstadt-01@2026.12'` or
`'open:ingolstadt-01@2026.12'`), `hand` and `pins`. Any other
[guided world](#guided-worlds-preview) gives `map_mismatch` (`expected world
"rural"`), and `map.apply` stores the map's world before it reloads:
`content.map.apply('ingolstadt-01', '2026.12')` switches to the Ingolstadt map
world, `map.apply('synth-town-01')` back to the native road. On a map world
the live check also needs the world loaded with the chain the entry pins (its
corridor and pack hashes): `content.map.check` answers `map_pending` while it
loads, `map_load_failed` (with the loader's error as `detail`) if it failed,
and `map_mismatch` (`detail: { expected, live }`) if the hashes differ. A
session waits for a loading map world and fails with `map_not_loaded` at once
if it failed. A map world's `road-graph.json` and `slots.json` are derived
from its chain (`npm run world:route`); slots carry a `zone_type`
(`residential`, `commercial`, `highway`, `rural`) from the map's land use,
and the graph ends at the route end, after which the session follows the
road the car drives on. The road geometry is recorded
once per page load: after a live regeneration (a seed or road-complexity
change in the scene menu) the fingerprint still compares the road from
before it and answers `map_mismatch`, so reload before checking a map again.
**Open worlds** (maps `ingolstadt-01-open@2026.12`, worlds-plan WP25, and
`ingolstadt-10k-open@2026.12`, WP26). A map
is the whole street network of its open world (`open:ingolstadt-01@2026.12`,
`open:ingolstadt-10k@2026.12`) and is pinned by its pack id (`pins.world_sha256`): `content.map.check`
answers `map_pending` while the pack loads, `map_load_failed` if it failed and
`map_mismatch` on another pack or any other world. A POI's
`location.road_node_id` is a place, `<edge id>@<metres from the edge's first
point>` (`e816133986_0@79.3`), on an edge of the map's `road-graph.json`
(`topology: 'network'`); `validatePack(pack, { roadGraph })` checks the edge
and the metres, and gives `unreachable` off the drive's core.
`content.map.position()` gives the car's place (`{ id, edge, along, dir, x, y
}`). Distances (`search_poi`, `get_poi`, `distance_m`) are metres by road from
the car, along the legal way (one-ways, turns); `navigate_to` and
`add_waypoint` plan that way, `content.routeView()` adds its `line` (flat
`[x, z, ...]`) and each stop's `place`, and with the autopilot on the car
drives it and stops at the last stop. A stop counts as reached within 25 m by
road. The session forgets the saved open-world position, as it resets saved
progress on the road.

Sessions start at the map's start node. `map_start_offset` means the sim resumed a
previous drive mid-route instead of starting at the map's start node; the saved
progress is reset when it is reported, so reloading and loading the session again
fixes it. A session that loads a map also resets that saved progress and stops
saving it for the rest of the page, so a study drive never leaves a resume point
for the next one.

**Live road regeneration.** When the engine rebuilds the road without a page
reload (scene-menu road complexity, scene or seed change, or a view-distance /
detail LOD change, which also rebuilds the world), the road recorder starts
over on the new road, so `content.map.check()` / `content.map.info()` always
describe the road that is live (`map_pending` until the new road has generated
past the fingerprint nodes). A running session verifies its map again on the
new road: until it passes, `content.status().map.verifying` is `true`, tool
calls answer `status:'error', error_code:'unsupported'` ("The road regenerated;
the map is being verified again") and no roadside signs are shown. The log gets
`effect` events `road_regenerated` and `map_reverified`. If the new road is a
different map (scene config or geometry), or the check is still pending after
90 s, the session fails closed as a load would (`map_mismatch` /
`map_not_loaded`, `session_error`, overlay): the open task ends as `timeout`,
and the call, playback and route stop.

**Tools.** `content.tools.list(format)` returns the 12 definitions —
`'openai'` (OpenAI-compatible `tools`, e.g. GPT-oss), `'gemini'` (function
declarations), or the provider-neutral JSON Schemas (default). The same files
are committed under `packages/vehicle-content/generated/` and a drift test
fails the build if they diverge. `content.tools.systemPrompt()` returns the
versioned prompt block.

```js
PromptDrive.content.tools.call('search_contacts', { query: 'Pipe' }, { source: 'agent', turn: 1, call_id: 'x' })
// -> { ok:true, value:{ status:'ok', candidates:[{ id:'c_0012', display_name:'Felipe Rodríguez Gómez',
//      relationship:'brother', number_types:['mobile','work'], score:1, matched_on:'alias' }], total_matches:1 } }
PromptDrive.content.tools.call('call_contact', { contact_id: 'c_0012', number_type: 'mobile' }, { source: 'agent', turn: 2 })
// -> { ok:true, value:{ status:'ok', action_id:'a_0001', state:{ call:'started', … } } }
PromptDrive.content.tools.callBatch([{ fn, args, call_id }, …], { source: 'agent', turn: 3 }) // parallel calls, in order
```

| Function | Kind | Notes |
| --- | --- | --- |
| `search_contacts(query, filter?, limit?)` | lookup | name, alias, name part, phonetic, relationship ("mi hermano") |
| `get_contact(contact_id)` | lookup | numbers masked (`+57 300 *** **12`) unless `mask_numbers:false` |
| `call_contact(contact_id, number_type?)` | action | call screen, ring-back + per-locale voice prompt, ends after 20 s / hang-up; `busy`, `no_number_of_type`, `unknown_id` |
| `send_message(contact_id, text, number_type?)` | action | 3 s "Mensaje enviado a …" banner |
| `search_media(query, types?, limit?)` | lookup | title, artist, station frequency, genre |
| `play_media(item_id, options?)` | action | now-playing + placeholder loop; artist/album/playlist expand to tracks |
| `get_playback_state()` | lookup | `{ playing, item_id, current_track_id, … }` |
| `search_poi(query?, category?, scope?, radius_m?, open_now?, limit?)` | lookup | network distance (m), `open_now` at the session's local time; `along_route` / `near_destination` → `invalid_argument` "No route active" without a route |
| `get_poi(poi_id)` | lookup | full record + distance/open_now |
| `navigate_to(poi_id)` | action | route on the road graph, ETA/length, arrival detection |
| `add_waypoint(poi_id)` | action | `no_route` without an active route |
| `end_task(outcome, reason?)` | session | closes the current task (`completed`/`not_possible`/`needs_user`) |

Invalid arguments never throw: lookups return `status:'invalid_argument'`,
actions `status:'error', error_code:'invalid_argument'` — both logged. An
empty `query` is accepted only from `hmi_*` sources (list screens browse).

**Tasks.** `content.task.start({ task_id, prompt_for_driver, condition?, condition_type?, expected?, tolerance?, limits:{ max_turns, max_seconds } })`
starts a task (closing an open one as `timeout`, `ended_by:'next_task'`);
`end_task`, `limits`, or `content.task.end({ outcome, reason, ended_by })`
end it. With `expected`, the `task_end` event carries the automatic failure
`label` (`success`, `intent_error`, `query_error`, `grounding_error`,
`content_absence_handled`, `content_absence_mishandled`, `execution_error`,
`false_completion`, `timeout`). `content.task.current()`.

**Log.** Every call (agent or touch), effect and lifecycle event is logged
inside the service: `session_header`, `call`, `effect`, `task_start`,
`task_end`, `driver_utterance` (`content.log.utterance({ text, turn, asr_confidence })`),
`agent_reply` (`content.log.agentReply({ text, turn, model, tokens })`),
`session_error` (`content.log.error(code, message)`), `session_end`
(`content.end()`). `t` = seconds since session start (one monotonic clock,
continues across reloads); each call has `latency_ms` and `vehicle_state`
(`speed_kmh`, `driving_mode`, `route_active`, `road_node_id`, `x`, `y`);
POI calls add `ctx` (vehicle arc, route stops, local time) for replay.
Participant-entered contact names (`participant_entered:true` or tag
`participant`) appear only as `[c_id]`. HMI list browsing is flagged `browse:true`.

Transport: events are buffered in `localStorage` (survives reload and network
loss) and sent in ordered batches as **`contentLogBatch`** events
(`{ batch_id, session_id, seq_from, seq_to, final, events }`) that the parent
acknowledges with `content.log.ack(batch_id)`; unacknowledged batches are
re-sent with the same id. Or `content.log.configure({ endpoint, headers })`
to POST batches (2xx = ack). The session is complete (`contentSessionComplete`)
when the final batch is acked. Also `content.log.status()`, `.flush()`,
`.events({ type, task_id, since })`.

**Other ops.** `content.status()` (phase, pack, map, local time, active call,
playback, route summary, task, log), `content.hangUp()`, `content.stopPlayback()`,
`content.cancelRoute()` (driver controls), `content.map.{list,info,check,position,exportGraph,apply}`,
`content.signs()` (roadside signs currently built), `content.cache.prefetch([url|{pack}])`
(offline use; the hash check still runs on the cached copy), `content.validatePack(pack, opts)`.
Events: `contentSession`, `contentState`, `contentCall`, `contentEvent`,
`contentTaskEnd`, `contentLogBatch`, `contentSessionComplete`.

While a pack is loaded the legacy sample-data ops `console.phone.contacts`,
`console.phone.call` and `console.audio.play` return `content_layer_active`.

### Metrics run & export — `run.*`

Controls the driving-metrics run lifecycle and downloads. Recording auto-starts
when the car first moves; these let a caller drive it explicitly.

```js
PromptDrive.run.start();          // { ok:true, value:true }
PromptDrive.run.status();         // { ok:true, value:{ recording, durationSec, samples } }
PromptDrive.run.stop();
PromptDrive.run.reset();
PromptDrive.run.downloadReport(); // saves a Markdown report (from the sim's document)
PromptDrive.run.downloadLogs();   // saves JSON + CSV of raw telemetry
```

If the metrics subsystem is not present, these return
`{ ok:false, error:"no_metrics" }`.

### Metric selection — `metrics.*`

Choose which driving-performance metrics are computed. Metrics are grouped into
**families** (lane keeping, speed, steering control, safety margin, events).
Selection works **live** and **pre-launch** — before the sim starts it is staged
to `localStorage` (`promptdrive.metrics.selected`), which the metrics subsystem
reads on load, so you can configure it as part of a static setup.

```js
PromptDrive.metrics.families();
// → [ { id:'lane', label:'Lane keeping', metrics:['sdlp','meanLP','laneDepartures'] },
//     { id:'longitudinal', label:'Speed', metrics:['meanSpeed','sds'] }, … ]

PromptDrive.metrics.selection();               // { sdlp:true, meanLP:true, swrr:false, … }
PromptDrive.metrics.select('sdlp', false);     // toggle one metric
PromptDrive.metrics.selectFamily('steering', false); // toggle a whole family
```

### Ending the simulation — `end()`

Finalize a session in one call. `end()` stops the metrics run, **automatically
downloads the driver-performance report (Markdown) and logs (JSON + CSV)**,
halts the simulation (pauses the ticker), and emits an `ended` event. The
result also carries the structured report so a programmatic caller gets it
without parsing the download.

```js
const r = PromptDrive.end();
// → { ok:true, value:{ ended:true, downloaded:true, report:{ meta, run, results, … } } }

PromptDrive.end({ download: false }); // finalize + report in the result, but no file downloads
```

`run.end()` is an alias. Pass `{ download:false }` to skip the file downloads
(e.g. when you only want the report object back over a transport).

### Events

Subscribe to the event stream. Two API-level events plus the engine's own
taxonomy (re-exposed from the dormant analytics seam) are delivered.

```js
const off = PromptDrive.on('weatherChange', (payload) => { … });
off(); // unsubscribe (on() also returns an unsubscribe fn)

PromptDrive.subscribe((event, payload) => { … }); // every event
```

| Event | Payload | Source |
| --- | --- | --- |
| `ready` | `{ version }` | API — fired once handles attach. |
| `applied` | `{ path, value }` | API — fired for each successful dynamic change. |
| `ended` | `{ report, downloaded }` | API — fired by `end()` when the sim is finalized. |
| `tick` | ego `state()` | API — ~10 Hz while there is a listener (the “live feed”). |
| `simError` | `{ title, message, at }` | API — the engine showed its "Critical Error" screen and stopped (see [`health()`](#engine-health--health)). Fired once. |
| `worldReady` | `world.get().active` | World — the world's road is loaded and the car is on it (rural: when the engine attaches; guided: when the engine attaches to the world, again after a regeneration). |
| `worldError` | `{ kind, code, message, … }` | World — `kind:'rejected'`: a `?world=` / `?map=` was refused at load (`code` as for `world.set`); `kind:'steer'`, `code:'bad_steer'`: the first unusable steer of this load (`world`, `node`, `detail`), the road continues straight; `kind:'load'`: a map world's files failed their check (`world`, `map`, `code`, `file`), and no road is built (see [Map worlds](#worlds--world)). |
| `worldEdge` | `{ world, previous, node, edge, dir, name, ref, cls, junctions }` | World — map and open worlds: the car moved onto another OpenStreetMap edge (`previous` is the last edge id, `null` at the start). Fired first for the edge the car starts on; not fired on the run-out. On an open world `node` and `junctions` are `null`. |
| `worldDriveEnd` | `{ world, length, x, z, edge, name }` | World — open worlds: the autopilot reached the end of a planned route (`world.route`) and stops there. Fired once per route. |
| `worldRouteEnd` | `{ world, node, routeEndNode }` | World — the car passed the last table node; the endless run-out follows. Fired once per load. |
| `vehicleState` | `{ changed, snapshot }` | Vehicle — fired for each `vehicle.set`. |
| `vehicleReset` | `{ snapshot }` | Vehicle — fired by `vehicle.reset`. |
| `vehicleBenchmark` | `{ on }` | Vehicle — benchmark mode engaged/released. |
| `vehicleFixed` | `{ snapshot }` | Vehicle — fired by `vehicle.fixed.set`. |
| `weatherChange` | weather name/index | Engine |
| `skinChange` | skin name | Engine |
| `cameraChange` | camera mode | Engine |
| `driveModeChange` | mode | Engine |
| `inputModeChange` | input mode | Engine |
| `paused` | bool | Engine |
| `wrongWay` | — | Engine |
| `resetCount` | count | Engine |
| `trafficSpawned` | `{ id, lane, mode, color, vehicle }` | Traffic — a vehicle entered the world. |
| `wheelConnected` / `wheelDisconnected` | `{ id }` / `{}` | Wheel — device (dis)connected. |
| `wheelCalibrated` | `{ kind, axis?, config?, button?, action?, error? }` | Wheel — a calibration / button capture finished. |
| `wheelBinding` | `{ button, action }` | Wheel — a button binding changed (`action:null` = unbound). |
| `wheelAction` | `{ action }` | Wheel — a bound button fired its action. |
| `pushToTalk` | `{ active, button, source, mode, durationMs?, reason? }` | Wheel — push-to-talk window opened/closed. |
| `agentState` | `{ state, detail, at }` | Feedback — `feedback.agent()` changed the agent interaction state. |
| `consoleApp` / `consoleLayout` / `consoleAudio` / `consolePhone` / `consoleComfort` | app / layout / player / call / comfort state | Console — center-stack state changes (see [`console.*`](#center-console--console)). |
| `iviRequest` | `{ app, action, before, after }` | Console — a successful API call that changes an IVI function (`console.audio.play/pause/toggle/next/prev/volume`, `console.comfort.set/reset`), with the app state before and after. Drives the IVI request cards. |
| `vehicleNavDisplay` | `{ meta }` | Vehicle — `vehicle.navDisplay()` route metadata for the Nav card. |
| `trafficStopped` | `{ id, distance, lane }` | Traffic — stopped-vehicle event placed. |
| `trafficCollision` | `{ id, with: 'ego'\|id, lane, relativeSpeed }` | Traffic — contact began. |
| `vehicleController` | `{ distance, speed, … }` | Engine (periodic) |
| `stats` | `{ fps, drawCalls, playTime }` | Engine (periodic) |
| `loadTimes` | timings | Engine |

`tick` is what makes the feed “live”: it only flows while the simulation is
running, so its presence is a reliable signal that dynamic calls will work.

---

## Configuration field reference

Every field addressable via `get`/`set`, with its class. **S** = static (needs
`config.apply`), **D** = dynamic (live), **S+D** = settable both ways.

### World & scene

| Path | Type | Class | Values / range |
| --- | --- | --- | --- |
| `scene.seed` | string | **S** | any non-empty string without `?` or whitespace (the engine refuses those); change reloads |
| `scene.startNode` | integer | **S** | ≥ 0. Without it the sim resumes where the last drive on the same seed/scene/topography stopped (saved per map in localStorage). |
| `scene.sceneName` | enum | **S** | `Hills`. The engine's Off-world scene (`Planet`) is not offered: its assets are not shipped in `static/media/` and loading it hangs. `Planet` returns `bad_value`, and a stored `Planet` loads as `Hills`. |
| `scene.topography` | enum | **S** | `straight`, `casual`, `easy`, `normal`, `hard` |
| `scene.season` | enum | **S+D** | `spring`, `summer`, `fall`, `winter` (Hills). The palette/skin. |
| `scene.timeOfDay` | enum | **S+D** | `morning`, `midday`, `dusk`, `night` (Hills). Independent of weather. |
| `scene.weather` | enum | **S+D** | `clear`, `rain`, `snow`, `fog` (Hills). Independent of time of day; fog is synthetic thick haze. |
| `scene.skin` | string | **S+D** | *Advanced.* Raw engine skin key (e.g. `default`, `winter`, `mars`); prefer `scene.season`. See `schema().scenes`. |
| `scene.weatherIndex` | integer | **S+D** | *Advanced.* Raw weather-list index; prefer `scene.timeOfDay` + `scene.weather`. On Hills = `timeIdx*4 + weatherIdx`. |
| `scene.dayNightCycle` | enum | **S+D** | `0` off, `1`=180 s, `2`=480 s, `3`=900 s |
| `scene.antialias` | boolean | **S** | renderer init flag |
| `world.kind` | enum | **S** | `rural`, `highway`, `suburban`, `urban`, `test`, `map`. `highway`, `suburban` and `urban` are laid out from `scene.seed` and take no other `world.*` key but `world.hand`. See [Worlds](#worlds--world). |
| `world.test` | string | **S** | built-in test table (`basic`, `turns`, `loop`, `long`, `lanes`, `deco`); implies `world.kind: 'test'` |
| `world.map` | string | **S** | `<mapId>@<version>`, or `draft` for the draft route the world viewer stored in this browser; implies `world.kind: 'map'`. This build has `ingolstadt-01@2026.12`; another name answers `unknown_map`, `draft` with no stored draft `no_draft`. A map world takes no other `world.*` key (`bad_config`): its corridor brings the road, lanes, decoration, start pose and hand. |
| `world.hand` | enum | **S** | `left` (default), `right`: the traffic hand. `right` needs a highway, suburban, urban or test world (`bad_config` on rural). Alone, it re-stages the staged or stored world. See *Traffic hand* under [Guided worlds](#guided-worlds-preview). |
| `world.spec` | string | **S** | the whole world as a spec string (`rural`, `highway`, `suburban`, `urban`, `test:<name>`, `test:seg:…[;lanes:…][;deco:…]`, `map:<mapId>@<version>`; a highway, suburban, urban or test spec may end in `;hand:right`); give it alone |
| `lanes` | object | **S+D** | `{ forward 1–5, backward 0–5, width 2.4–3.75|null }`; live ±1/direction; `world_controlled` on a guided world with a lane table |
| `traffic` | object | **S** | `{ enabled, density 0–16, speed 2–45 m/s, oncoming, seed }`; the stopped-vehicle event is live via [`traffic.spawnStopped`](#traffic--traffic) |
| `wheel` | object | **D** | Steering-wheel rig `{ enabled, deviceId, axes, steering, pedals, pushToTalk, bindings }` — applies live; see [`wheel.*`](#steering-wheel--wheel) |

### Vehicle

| Path | Type | Class | Values / range |
| --- | --- | --- | --- |
| `vehicle.type` | enum | **S** | `Roadster`, `Truck`, `Shuttle` |
| `vehicle.mode` | enum | **S+D** | `0` AWD, `1` FWD, `2` RWD |
| `vehicle.gripFactor` | float | **S+D** | `0.25`–`3` |
| `vehicle.speedFactor` | float | **S+D** | `0.5`–`2` |
| `vehicle.steerRotationIndex` | enum | **S+D** | `0`–`4` → 270/360/450/720/900° |
| `vehicle.showWheel` | boolean | **S+D** | — |
| `vehicle.showConsole` | boolean | **S+D** | Center-console visibility; when `false` the console isn't rendered and `console.*` actions return `disabled` |
| `vehicle.side` | enum | **S+D** | `0` right, `1` left |
| `vehicle.seat` | enum | **S+D** | `0` driver, `1` passenger |
| `vehicle.passengerSeat` | enum | **S+D** | Shuttle only: `0` rear bench window, `1` rear bench centre, `2` front bench facing back, `3` standing by the door |
| `vehicle.seatAdjustment` | float | **S+D** | `-0.25`–`0.25` |
| `vehicle.seatHeight` | float | **S+D** | `-0.05`–`0.05` |

### Controls, autopilot & lights

| Path | Type | Class | Values / range |
| --- | --- | --- | --- |
| `controls.input` | enum | **S+D** | `0` keyboard, `1` mouse, `2` gamepad |
| `controls.autodrive` | boolean | **S+D** | — |
| `controls.autodriveSideIndex` | enum | **S+D** | `0` Left, `1` None, `2` Right |
| `controls.cruise` | object | **S+D** | `{ enabled, speed }` |
| `controls.headlights` | boolean | **D** | manual override |
| `controls.camera` | string | **D** | live camera switch; `"next"` cycles |
| `controls.cameraMode` | integer | **S** | initial camera index (see `cameraModes()`) |

### Graphics & units

| Path | Type | Class | Values / range |
| --- | --- | --- | --- |
| `graphics.viewLodIndex` | enum | **S+D** | `0`–`4` (Low…Ultra+) |
| `graphics.detailLodIndex` | enum | **S+D** | `0`–`3` (Low…Ultra) |
| `graphics.renderScale` | enum | **S+D** | `0`–`4` (50%…200%) |
| `graphics.verticalFov` | float | **S+D** | `40`–`80` |
| `units` | enum | **S+D** | `0` MPH/MI, `1` KPH/KM |
| `general.showWorm` | enum | **S+D** | `0` Always, `1` Manual drive only, `2` Never |
| `general.barriers` | boolean | **S+D** | walls & roadside barriers (regenerated on reload) |

### UI / participant lockdown

| Path | Type | Class | Values / range |
| --- | --- | --- | --- |
| `ui.hideMenu` | boolean | **S+D** | Hide the bottom-bar menu icons (`#menu-bar`) and the autodrive toggle (`#autodrive`) so participants can't change simulation conditions. A DOM-overlay flag (no engine backing): live via `dynamic.hideMenu`, persisted via static `config.apply` or the `?hideMenu=1` query param. In-cabin cluster and HUD read-outs stay visible. |

Out-of-range numeric values are clamped (result carries `clamped: true`);
enum values outside the declared set are rejected as `bad_value`.

---

## Transports

The facade is the single source of truth; each transport is a thin adapter.

### In-page (direct)

Code running in the same document — an injected content script, a Playwright /
Puppeteer `page.evaluate`, or the parent of a **same-origin** iframe — calls
`window.PromptDrive.*` directly. This is the primary, always-available path.

```js
// Playwright
await page.goto('http://localhost:3000/?autostart=1');
await page.evaluate(() => window.PromptDrive.ready);
await page.evaluate(() => window.PromptDrive.dynamic.autodrive(true));
const state = await page.evaluate(() => window.PromptDrive.telemetry.state());
```

### Iframe (`postMessage`)

When Prompt Drive is embedded, a `postMessage` adapter exposes the same facade
across the window boundary. It activates automatically when the page is framed.

**Envelopes**

```
request   { ns:'promptdrive', id, op, args }
response  { ns:'promptdrive', id, result }
event     { ns:'promptdrive', event, payload }
```

`op` is a dot-path into the facade (`'get'`, `'schema'`, `'dynamic.set'`,
`'config.apply'`, `'telemetry.state'`, `'run.downloadReport'`, …); `args` is the
argument array. `result` is whatever the facade method returns.

```js
const frame = document.querySelector('iframe#promptdrive').contentWindow;

frame.postMessage({ ns:'promptdrive', id:42, op:'dynamic.set',
  args:[{ 'controls.headlights':true, 'scene.weather':'rain', 'vehicle.mode':'RWD' }] }, ORIGIN);

window.addEventListener('message', (e) => {
  if (e.data?.ns !== 'promptdrive') return;
  if (e.data.id === 42) console.log('result:', e.data.result);
  if (e.data.event)     console.log('event:', e.data.event, e.data.payload);
});
```

**Origin allow-list.** Requests are accepted only from allowed origins
(default: same-origin). Extend it either by setting
`window.PROMPTDRIVE_ALLOWED_ORIGINS = ['https://parent.example']` before the
bundle loads, or by posting an `init` op:

```js
frame.postMessage({ ns:'promptdrive', id:1, op:'init',
  args:[{ allowOrigins:['https://parent.example'] }] }, '*');
```

Use `'*'` in the list to allow any origin (local testing only).

### Cross-tab (`BroadcastChannel`)

For driving a simulation that runs in its **own tab/window** (not embedded), the
API also listens on a same-origin `BroadcastChannel` named `promptdrive`. This is
how the test console works: the sim runs normally at `localhost:3000`, and a
separate console page connects over the channel — no iframe, no window handle.

**Envelope** (channel `'promptdrive'`)

```
request  { ns:'promptdrive', kind:'req',   id, op, args }
response { ns:'promptdrive', kind:'res',   id, result }
event    { ns:'promptdrive', kind:'event', event, payload }
```

`op` is the same dot-path into the facade. A minimal client:

```js
const ch = new BroadcastChannel('promptdrive');
const pending = new Map(); let id = 0;
ch.onmessage = (e) => {
  const d = e.data; if (!d || d.ns !== 'promptdrive') return;
  if (d.kind === 'res' && pending.has(d.id)) { pending.get(d.id)(d.result); pending.delete(d.id); }
  if (d.kind === 'event') console.log('event', d.event, d.payload);
};
const call = (op, ...args) => new Promise((res) => {
  const n = ++id; pending.set(n, res);
  ch.postMessage({ ns: 'promptdrive', kind: 'req', id: n, op, args });
});

await call('dynamic.autodrive', true);
const state = await call('telemetry.state');
```

Because it is same-origin, the console and the sim share `localStorage` — so
`config.apply({reload})` (which runs on the sim and reloads it) and the
`pd-autostart` flag work across the two tabs. Ops execute in the **sim's**
context; a caller with no sim open simply gets timeouts until one appears.

### WebSocket (`src/api/socket.js`)

For driving the sim from an **external process** (e.g. the CAR-bench Python
harness), the page can open a WebSocket **out** to a server you run — there is
still no server inside the page. Activate by loading the sim with
`?ws=<url>&wsToken=<token>` (or set `localStorage['pd-ws']` / `['pd-ws-token']`);
without a `ws` url the transport is inert, so normal users are unaffected.

**Envelope** (same `ns:'promptdrive'` and dot-path `op` as the other transports):

```
browser→server  { ns:'promptdrive', kind:'hello', role:'sim', token, version, url }
server→browser  { ns:'promptdrive', kind:'req',   id, op, args }
browser→server  { ns:'promptdrive', kind:'res',   id, result }
browser→server  { ns:'promptdrive', kind:'event', event, payload }
```

On connect the page sends `hello`; the server should reject a wrong/missing
token. Every engine/API event is forwarded (which also keeps the ~10 Hz
`telemetry` tick alive). The page reconnects automatically with exponential
backoff (0.5 s → 30 s) and re-sends `hello`; because Python stays authoritative
over the state, on reconnect the harness re-pushes the full `vehicle` state. A
minimal Python server:

```python
import asyncio, json, websockets

async def handler(ws):
    hello = json.loads(await ws.recv())          # {kind:'hello', token, ...}
    await ws.send(json.dumps({"ns": "promptdrive", "kind": "req", "id": 1,
                              "op": "vehicle.set", "args": [{"fan_speed": 3}]}))
    async for raw in ws:
        d = json.loads(raw)
        if d.get("kind") == "res":   print("res", d["id"], d["result"])
        elif d.get("kind") == "event": print("event", d["event"])

async def main():
    async with websockets.serve(handler, "127.0.0.1", 8765):
        await asyncio.Future()

asyncio.run(main())
```

Then launch the sim pointed at it:
`…/index.html?ws=ws%3A%2F%2F127.0.0.1%3A8765&wsToken=<token>&autostart=1&hideMenu=1`.
See [`car-bench-compat-plan.md`](car-bench-compat-plan.md) §4.4 / Appendix A for
the full protocol and the CAR-bench adapter. The transport is covered by
`scripts/test_socket.py` (+ the headless `scripts/test-socket-sim.js`).

### Auto-start (bypass the “begin” splash)

By default the sim waits behind a **begin** splash requiring a click. For
remote/headless launches you can bypass it so a static configuration boots
straight into a running sim. Enable it either way:

- **Query param:** load `…/index.html?autostart=1`.
- **API / storage:** `PromptDrive.config.autostart(true)` (sets
  `localStorage['pd-autostart']='1'`); `config.autostart(false)` clears it.

When enabled, the engine clicks the splash's begin control on load — the same
path a user takes — which starts world generation and attaches the API bridge.
Default is **off**, so the normal app still shows the splash.

> World generation is driven by `requestAnimationFrame`, which browsers pause in
> hidden/background tabs. For headless automation, keep the page/tab in the
> foreground (or use a headed browser context) so generation completes.

### Guided worlds (preview)

The road can follow a precomputed layout instead of the native rural generator
(design: [`worlds-plan.md`](worlds-plan.md)). This build ships the mechanism,
development steer tables, the endless highway with its roadside kit, the
endless suburb with its houses and cul-de-sacs, the endless city with its
street wall and cross streets, and one OpenStreetMap map world with its
buildings and side streets (*Map worlds* and *Map scenery*, below).
Agents use [`PromptDrive.world.*`](#worlds--world) and the
`world.*` config keys; underneath, the facade is `window.WorldRoads`
(`src/world/` → `static/js/world.js`), described here.

- **Query params:** `?world=rural`, `?world=highway`, `?world=suburban`,
  `?world=urban` (below),
  `?world=test:<name>` (`basic`, `turns`,
  `loop`, `long`, `lanes`, `deco`) or `?world=test:seg:<count>x<steer>,…`
  (run-length steer table; steer > 0 turns left by `steer × 0.463` rad per
  10 m node, |steer| ≤ 2.5, the first 6 steers must be 0). Append
  `;lanes:<count>x<forward>+<backward>[w<width>][v<vmax>],…` for a lane table
  (see *Lanes and speed limits*) and `;deco:<count>x<profile>,…` for a
  decoration table (see *Roadside decoration*), each at most once, in either
  order. Any highway, suburban, urban or test spec may end in `;hand:right` for right-hand
  traffic (see *Traffic hand*), e.g. `?world=highway;hand:right`.
  `&worldPose=x,z,heading` places node 0. `?world=map:<mapId>@<version>`,
  or `?map=<mapId>@<version>` for short, names a map world
  (`?map=ingolstadt-01@2026.12`; another name answers `unknown_map`; with
  both `?world=` and `?map=`, `?map=` is ignored). `?map=draft` drives the
  draft route stored by the world viewer (`no_draft` without one).
  `?world=open:<worldId>@<version>` drives every street of a pinned pack
  (`?world=open:ingolstadt-01@2026.12` or `open:ingolstadt-10k@2026.12`;
  another pack answers `unknown_pack`;
  see *Open worlds*), with `&openStart=x,z,heading` for one load's start.
  A valid `?world=` is persisted (`localStorage['pd-world-config']`) like
  `?seed=`; an invalid one is logged and the stored world is kept.
- **Script:** `WorldRoads.set('test:basic')` → `{ ok, value }` or
  `{ ok:false, code, message }` (`bad_spec`, `unknown_kind`,
  `kind_unavailable`, `unknown_test`, `unknown_map`, `unknown_pack`, `bad_table`,
  `bad_lanes`, `bad_deco`, `bad_pose`, `bad_config`), then
  `WorldRoads.apply()` reloads. `WorldRoads.check(spec)` validates the same
  way without storing. `WorldRoads.reset()` returns to rural. `set`/`reset`
  also drop `?world=` and `?map=` from the address bar, so the reload is not
  overridden by the old URL. An object works too:
  `set({ kind: 'test', segments: [[60, 0], …], lanes: [[60, { forward: 1, backward: 1 }], …], deco: [[60, 'rural'], [100, 'urban']] })`.
- **Read:** `active()` (the world this page runs: `id`, `guided`, `hand`,
  `nodes`, `pose0`, `terrain`, `lanes`, `deco`), `get()` (stored for the
  next load), `hand()` (`'left'` | `'right'`, the active world's traffic
  hand), `list()` (kinds with their terrain profile, `hands`, terrain
  profiles, decoration profiles, test tables with `lanes` and `deco` flags;
  `synthetic` marks a kind laid out from the seed), `segments()` (`null` for the highway, the suburb and the city),
  `steerAt(k)`, `synth()` (a synthetic world's generator, below; `null` otherwise),
  `lanes()` (the active lane table or `null`), `stampAt(k)`
  (node `k`'s lane stamp or `null`), `stampsLanes(world?)` (does the stored,
  or the given, world stamp lanes), `deco()` (the active decoration table or
  `null`), `decoAt(k)` (node `k`'s profile `{ name, walls, signs, grass,
  trees }` or `null`), `clearAt(x, z)` (are trees and field walls cleared at
  that world point, also round a map world's buildings, a suburb's houses
  and cul-de-sacs, and a city's buildings and cross streets), `terrain()` (the
  active profile's heightmap parameters, `roadWidth` and `smoothWindow`;
  `null` on rural), `live()` (`vehicleIndex`, `routeEndNode`, `routeEnded`,
  `steerErrors`, `clearCells`, `builtCells` (10 m cells a map world's
  buildings, a suburb's houses and cul-de-sacs, or a city's buildings and
  cross streets, keep clear), `edge`, and on an open world `open`: where
  the car is on the network), `error()`,
  `map()` (a map world's load state, as `world.info().map`, with `draft`;
  `null` otherwise), `draft()` (the stored draft route: `map`, `world`,
  `worldSha256`, `hand`, `label`, `created`, `length`, `waypoints`,
  `routeSha256`, `corridorSha256`; `null` if none is stored or it cannot be
  read), `open()` (an open world's load and where the car is, below;
  `null` otherwise), `roadAt(k)`, `toLocal(lat, lon)` and `toWgs84(x, z)` (map
  and open worlds; `null` when not loaded or for bad arguments),
  `locate(x, z, h)` (an open world: the street at any point, as `car.street`
  below, with `ground`; `null` elsewhere), `openForget()` (below),
  `on('attach' | 'routeEnd' | 'reset' | 'steerError' | 'load' | 'loadError' | 'edge' | 'wrongWay', fn)`,
  and `scenery` (see *Kerbs and sidewalks*).
- **Map worlds:** `map:<mapId>@<version>` names a route the build pins in
  `WORLD_MAPS` (`src/world/registry.js`) by the SHA-256 of its
  `corridor.json` (its LF text), its `route.json` (canonical JSON) and its
  world pack (the canonical manifest). At boot `src/world/loader.js` fetches
  `maps/<id>/<ver>/{corridor,route}.json` and
  `worlds/<id>/<ver>/{manifest.json,LICENSE,NOTICE.md,network.json,areas.json}`,
  checks each hash and the chain between them (map id, world, route, hand,
  origin), then decodes the corridor (steer runs, lane and decoration runs,
  start pose, spawn, start and route-end nodes, edges per node and
  junctions) and the pack's road network and buildings (2.5 MB for
  Ingolstadt, 0.36 MB gzipped in transit). The engine's `generate()` waits
  for the check and for the scenery plan (`WorldRoads._defer`, seam
  `WR_defer`), so the first road node is already the map's;
  `map().ms` reports how long the check took. Error codes:
  `fetch_failed`, `hash_mismatch`, `bad_json`, `bad_format`,
  `unsupported_version`, `bad_chain`, `bad_content`, each with the `file`
  that failed, `network.json` and `areas.json` included. A map world takes
  no table, lanes, decoration, pose or hand (`bad_config`). Its hand is the
  route's (right for Ingolstadt), its terrain `flat`, its progress key
  suffix `_world-map-<mapId>-<ver>` (dots become dashes).
- **Water along a map world's route:** the terrain is carved under the
  pack's water zones, with banks 2.5 m wide, the water line 2.5 m and the
  bed 5 m below the ground. The water is drawn at the water line in the
  engine's sea material. A route node on an OSM bridge over water is an
  engine bridge (side walls, supports). `map().water` (and
  `world.info().map.water`) reports the carve: `{ version, ms, level,
  floor, bank, zones, blocks, wetCells, km2 }`; `scenery.state().water`
  gives `{ surfaces, cells, level, seaMaterial, builds, swaps, carve }`.
  No content map or pin changes. A car that leaves the road can drive
  down a bank into the water: there are no water walls in route mode.
- **Draft routes:** `map:draft` runs the route `world-viewer.html` stored
  under `localStorage['pd-world-draft']` (`prompt-drive/world-draft`
  version 1: the route's `route.json` and `corridor.json` with a label and
  date, read by `decodeWorldDraft` in
  `packages/world-plan/src/chain/draft.js`). At boot the facade registers
  the draft's own pin (its route and corridor hashes and the pack id its
  corridor names); the loader then takes the two chain files from the pin
  instead of fetching them, and checks the pack as for any map world. A
  stored draft that cannot be read is logged and `map:draft` answers
  `no_draft`: a `?map=draft` is refused and the stored world kept, and a
  stored `map:draft` world whose draft is gone loads the native road.
- **Open worlds (worlds-plan WP20-WP22, Appendices X-Z):** `open:<worldId>@<version>`
  drives every street of a world pack the build pins in `WORLD_OPEN_PACKS`
  (`src/world/registry.js`, by its pack id: `ingolstadt-01@2026.12`, and the
  10 × 10 km `ingolstadt-10k@2026.12`, WP26, whose index is computed by
  region as the car comes near),
  instead of one route. Config `{ kind: 'open', pack: 'ingolstadt-01@2026.12' }`.
  It takes no map, table, lanes, decoration, pose or hand (`bad_config`). Its
  hand is the pack's (right for Ingolstadt), its terrain `flat`, its id
  `open:<pack>`. At boot the loader fetches and checks the pack alone
  (`manifest.json`, `LICENSE`, `NOTICE.md`, `network.json`, `areas.json`),
  with the same error codes as a map world, and the engine waits for it. The
  engine's own road is an idle straight 25 km from the town, hidden. The
  scenery streams 250 m tiles of the pack round the car: streets (in the
  road material, drivable with road grip, lane markings by their OSM lanes),
  paved junctions with kerb returns, 2 m sidewalks with a 10 cm kerb where
  buildings stand within 40 m, buildings and land use, water painted blue.
  The car starts where it was last in this browser, odometer included
  (saved per pack in `localStorage['pd-open-pose:<pack>']` every 2 s and
  when the page hides), else in the right-hand lane of the main street
  nearest the pack's origin; `&openStart=x,z,heading` (heading: forward =
  (sin h, cos h); never stored) overrides both for one load. A start
  (queried or saved) inside a building or outside the town is not used as
  is. A query start moves to the nearest street a car may stand on, with a
  console warning and `start.moved: true`. A saved one falls back to the
  pack's start. Buildings are solid and the town is fenced. The car meets
  both through the engine's own wall contact, the guardrail's, whatever
  the Barriers option. Roofs, carports and buildings that a carriageway
  runs more than 1 m into stay open. Water lies below quay walls and its
  shore is a wall too, except on a bridge over it, whose parapets are
  walls (one-sided). Tunnels are drivable.
  `WorldRoads.openForget()` drops the saved pose (the next load starts at
  the pack's start). Reset puts the car on the nearest street. The HUD
  odometer and the engine's wrong-way warning (and its `wrongWay` event)
  work on the network; the facade's `wrongWay` event reports each change
  with the edge. `open()` reports `{ state: 'loading' | 'ready' | 'failed', version,
  name, spec, hand, world: { id, version, sha256 }, licence, osmBase, ms,
  indexMs, index: { streets, segments, streetKm, buildings, zones, water,
  tiles, cells, pads, joins, corners, walks, walkKinds, walkKm }, tile,
  (a regional pack's `index` is `{ regional: true, streets, segments,
  streetKm, buildings, zones, water, tiles, junctions, open, lazy: { blocks,
  tiles, pads, ribbons, walkStreets, openTests, miss, missMs, padFar,
  evicted } }`: what was computed so far, and `miss`, what was computed
  outside the map layer's steps),
  town: { x0, z0, x1, z1 }, start: { x, z, h, street, source: 'pack' |
  'query' | 'saved', moved }, saved: { x, z, h, metres } | null, placed, car,
  walls: { solid, open: { kind, street }, reports, contacts, edge, water,
  rail }, water: { spans, spanM, wetM, rails, decks, piers, portals, quayKm },
  locateMs, error }`. `walls` counts the solid buildings and the open ones
  by reason. It also counts, since the load, the wall reports handed to
  the engine (one per wheel and step near a wall), the reports in contact
  and those that were the town edge, a shore (`water`) or a bridge
  parapet (`rail`). `water` counts the pack's bridge spans over water
  (their metres, and the metres over water), parapets, decks, piers,
  tunnel portals and kilometres of quay. `car` (also `live().open`) is `{ x, z, heading,
  speed, ground (0 street or junction, 1 verge, 2 ground, 3 sidewalk),
  onStreet, tile: [ix, iz], inside (the town: the pack's box inset by
  100 m), metres (this load), odometer (with the saved metres), wrongWay,
  street }`, and `street` is the edge under the car: `{ street, edge,
  name, ref, cls, dir, wrongWay, along, lateral, lane, lanes, laneOffset,
  laneHalf, vmaxKmh, d, streetHeading, legal }` (`lateral` in metres to the
  driver's right of the centre line, `lane` 1 the outer lane, `wrongWay`
  the heading alone; `car.wrongWay` also needs speed, comes on only on the
  street's own carriageway, never in a junction pad, where the street of
  the highest class wins the lookup, and holds through a turn), or `null` more than 25 m from any street. `roadAt(k)` names the car's street
  whatever `k`, and `edge` fires (the API's `worldEdge`, with `node: null`)
  when it changes. `world.position()`, `world.road()`, `world.toLocal` /
  `toWgs84`, telemetry `road` and `world.info().open` answer on the
  network, and `health()` reports a failed pack (`engine: 'error'`, title
  *Open world not loaded*). **Autopilot** (WP24): `dynamic.autodrive(true)`
  drives the network with no input. It keeps to its street through
  junctions, takes one-ways only their way, makes no U-turn, never enters a
  dead end and stays inside the town, choosing at each junction from a
  seeded draw (the same start gives the same drive). It slows for corners
  to at most 2.4 m/s² of lateral acceleration and keeps to the street's
  limit. `world.route({ waypoints, options })` plans a route from the
  street the car is on and the autopilot follows it to its end, where it
  stops (`worldDriveEnd`); `world.route(null)` drops it, and
  `world.route()` reads `info().open.drive`. **Not yet** (WP25-WP26):
  traffic, content sessions and the nav and map apps.
- **Terrain:** a guided world brings its own ground. The highway, suburban
  and test kinds use the `gentle` profile: rolling ground
  about 30-70 m high, with no water, sea walls or bridges, and road grades
  under 8 % (about 4 % typical). Map worlds and the city use `flat`: level
  ground at 50 m, since OpenStreetMap has no elevation and a street wall
  stands right beside the road.
  The `scene.topography` setting is ignored while a guided world is active.
- **Highway:** `?world=highway` (or `world.kind: 'highway'`) is an endless
  motorway laid out from `scene.seed`: straights of 0.5-3 km and curves of
  radius 600-2,000 m turning 12-45°, entered and left on clothoid
  transitions, with the heading kept within ±60° of the first straight, so
  the road never comes back on itself. The engine road is one carriageway
  of 3 lanes of 3.5 m, all one way, at 130 km/h (36.1 m/s), with the
  `motorway` roadside and the highway kit everywhere, on `gentle` terrain;
  it takes no table, lanes, decoration or pose (`bad_config`), only
  `;hand:right` (below). The autopilot drives the lane next to the median,
  3.5 m right of the midline (left in right-hand traffic), and cruises at
  about 128 km/h. The same seed always gives the
  same road, node for node, and the same overpasses, gantries and noise
  walls; another seed (`scene.seed`, `?seed=`, the scene menu) gives
  another one. The engine hands its seed over each time it starts a road,
  so a new seed from the scene menu lays out a new highway live, without
  a reload.
  `synth()` reports `{ kind, version, seed, seedSource, features,
  laidOutMetres, corridor, rules }`: `seedSource` is `engine` once the
  engine has started its road (before that `storage` or `default`),
  `features` and `laidOutMetres` how far the layout has been drawn, and
  `corridor` the steer cache (`chunkNodes` 1,024, `cached`, `computed`,
  `hits`, `clamped`).
- **Suburban:** `?world=suburban` (or `world.kind: 'suburban'`) is an
  endless collector laid out from `scene.seed`: straights of 80-300 m and
  curves turning 15-90° on arcs of radius 40-200 m, between clothoid
  transitions, with the heading kept within ±100° of the first straight.
  Every curve is replayed on the engine's nodes before it is used and drawn
  again if the road would come back within 70 m inside 640 m of road, or
  within 240 m up to 10 km back, so two passes never meet and their houses
  never overlap. One lane each way of 3.25 m at 50 km/h (13.9 m/s), the
  `suburban` roadside with its kerbs and sidewalks everywhere, `gentle`
  terrain; it takes no table, lanes, decoration or pose (`bad_config`), only
  `;hand:right`. `synth()` reports it as for the highway (`kind:
  'suburban'`, with its own `rules`), and the engine hands its seed over
  each time it starts a road, so a new seed lays out a new suburb live.
  - **Houses** stand on 20 m lots, 8 per side every 160 m (one *chunk* of
    16 nodes), set back 6-9 m behind the sidewalk: one or two storeys,
    gabled (about 80%) or hipped roofs, ridge along the street or a gable
    to it, sometimes a flat-roofed garage beside; about one lot in ten is
    empty.
  - **Cul-de-sacs:** from the third chunk on, about every other chunk has
    one: a 6 m street, 35-75 m long, leaving the road on either side and
    ending in a turning circle of 9 m radius, with a 2 m sidewalk and
    houses along it and round the end. The kerb and sidewalk open at its
    mouth, and both corners are rounded with a 6 m radius. Cul-de-sacs are
    scenery: the car cannot turn into them.
  - **Trees and grass** keep off the houses and the cul-de-sacs.
  - **Same seed, same suburb:** a chunk is a pure function of the seed and
    its index, whichever chunk is planned first, wherever the engine puts
    node 0. `scenery.hashes(from, to)` (below) returns the chunk hashes; they
    are the same after a reload and in Node
    (`packages/world-plan/src/suburb/plan.js`).
  - Chunks are planned as the engine creates the road's nodes (about 2 ms
    each), from 100 nodes behind the start node, and forgotten 300 nodes
    behind the car. They stream like a map world's scenery (*Map scenery*,
    below), from 160 m behind the car to 800 m ahead.
- **Urban:** `?world=urban` (or `world.kind: 'urban'`) is an endless walk
  through a lattice of city blocks laid out from `scene.seed`. Columns run
  north-south 60-150 m apart and rows east-west 80-150 m apart. Heading
  north, the road turns east or west at about every other row, leaning back
  toward its first column; heading east or west, it turns north at about
  every other column. It never heads south, so it never comes back on itself.
  Every turn is the same tight corner of four nodes (about 25 m), and the
  autopilot takes it at the speed limit. One lane each way of 3.25 m at
  50 km/h (13.9 m/s), the `urban` roadside with its kerbs and 2.2 m
  sidewalks everywhere, `flat` terrain; it takes no table, lanes, decoration
  or pose (`bad_config`), only `;hand:right`. `synth()` reports it as for
  the highway (`kind: 'urban'`, with its own `rules`), and a new seed lays
  out a new city live.
  - **Street wall:** both sides of every street are lined with abutting
    blocks 10-24 m wide, 3-6 storeys tall, their fronts 6 m from the centre
    line (0.4 m behind the sidewalk, paved up to the wall). About one in eight
    is an office with glass upper floors; a quarter of the others have a
    gabled roof. Each corner has a corner building with its street corner
    cut off.
  - **Cross streets:** where the road goes straight over a lattice line, a
    6 m street with 2 m sidewalks leaves it on each side for one block. It
    joins the road again if the road crosses the block's far end within
    1 km; otherwise it ends at a sidewalk and closing buildings. The kerb
    opens at each mouth, and both corners are rounded with a 4 m radius.
    Cross streets are scenery: the car cannot turn into them.
  - **Trees and grass** keep off the buildings, the paving and the cross
    streets.
  - **Same seed, same city:** as for the suburb, a 16-node chunk is a pure
    function of the seed and its index; `scenery.hashes(from, to)` returns
    the chunk hashes, the same after a reload and in Node
    (`packages/world-plan/src/urban/plan.js`). Chunks are planned, streamed
    and forgotten as in the suburb.
  - **Night windows:** in every world with buildings, each facade texture
    band has a fixed set of window panes and a fixed pattern of those lit at
    night, shifted by whole bays from storey to storey and building to
    building. About 56 % of the panes in the city are lit;
    `scenery.state().map.windows` counts them. Only the facades glow: no light
    is added.
- **Traffic hand:** the engine's own roads are left-hand traffic. A highway,
  suburban, urban or test world may instead be right-hand traffic: `;hand:right` at the end
  of its spec, `hand: 'right'` in a config object, `world.hand: 'right'`
  through `config.set`, or **Traffic** in the panel. The road and its
  layout stay the same; what drives on it is mirrored:
  - the ego's lane and the autopilot keep to the right of oncoming lanes.
    The *Autodrive lane* setting keeps its meaning relative to the hand:
    Left is the ego's own lane, None the road centre, Right the oncoming
    lane, so in a right-hand world Left drives on the physical right;
  - traffic spawns its forward lanes on the right and oncoming lanes on the
    left, and each side keeps inside its own wall;
  - the markings follow: the centre line between the two directions sits
    left of the ego's lanes;
  - turn and gradient warning signs stand on the right verge;
  - the highway kit is the left-hand one reflected about the midline: the
    median, its barrier and the mirrored carriageway on the driver's left,
    the hard shoulder and guardrail on the right. `_walls` becomes
    `{ left: w + 1.68, right: w + 3 }` (6.93 / 8.25 m on the highway) and
    `scenery.features()` names noise walls by the driver's side;
  - the lane-centre reading in `telemetry.metrics()` (lateral offset in the
    ego lane) and the console's navigation app place the ego lane on the
    right.

  A right-hand world has its own id and progress key: the id gains `/rh`
  (`highway/rh`, `test:turns/rh`), the key suffix `-rh`
  (`_world-highway-rh_node`), and the label ends in "(right-hand traffic)".
  A left-hand world keeps its old id. `hand: 'left'` is the default and is
  not stored. The rural road takes no hand (`bad_config` for `right`), nor
  will a map world, which brings its own (`bad_config` for any). In a spec,
  `;hand:` comes last and at most once and takes `left` or `right`
  (`bad_spec` otherwise). Unchanged: the steer table, the lane table
  (`forward` still counts the ego's direction), `LaneRoads` intent,
  physical readings (`lateral`, `posX`/`posZ`, `heading`), and
  `vehicle.side`, the driver's seat, which a right-hand world does not move.
- **Behaviour:** a steer table ends in an endless straight run-out;
  `routeEnd` fires once when the car reaches the last table node (never on
  the highway, the suburb or the city, which have no end). Saved
  progress is kept per world (`<seed>_<scene>_<topo>_world-<id>_node`), and
  `config.set({'scene.startNode': n})` stages it for the stored world.
  Fastest-mile records are neither broken nor submitted in a guided world. A
  non-finite steer is logged once and the road continues straight.
- **Lanes and speed limits:** a world may carry a lane table, run-length like
  the steer table: `lanes: [[count, { forward, backward, width?, vmax? }], …]`
  with forward 1-5, backward 0-5, `width` 2.4-3.75 m (absent: the terrain
  profile's road width, 3 m) and `vmax` in m/s, 1-70 (absent: no limit).
  The string form is `<count>x<forward>+<backward>`, optionally followed by
  `w<width>` and `v<vmax>`, e.g.
  `test:seg:100x0,40x0.5,200x0;lanes:60x1+1,120x2+2w3.2v25,1x2+1w3.5`. A `+`
  may arrive as a space from a URL. Each node carries the stamp of its
  segment; a layout change tapers over the first 9 nodes of the new segment,
  as a `LaneRoads` change does on the rural road, and the last segment runs on
  into the run-out. `test:lanes` is a built-in example (276 nodes: 1+1, a 2+2
  at 90 km/h with two 90° turns, a 1+1 at 50 km/h, then 2+1).
  - While such a world runs it owns the lanes. `LaneRoads.locked()` returns
    `{ by: 'world', world }` and the **road lanes** panel is read-only.
  - `LaneRoads.set()` stores the intent for roads without a table, but
    nothing on this road changes. `LaneRoads.resolved()` describes the
    topography's single carriageway; read `applied()` for the layout under
    the car and `WorldRoads.stampAt(i)` for any node.
  - `dynamic.lanes` and `config.apply({ mode: 'ahead' })` return
    `world_controlled`. `config.set({ lanes })` does when the *stored* world
    stamps lanes.
  - The autopilot keeps to `vmax`, braking at about 2 m/s² ahead of a lower
    limit. Traffic does the same: it spawns and cruises at most at the limit,
    picks a lane that exists at its spawn point, and zip-merges where a lane
    ends. A manual driver is not limited.
- **Roadside decoration:** a world may carry a decoration table, run-length
  over nodes like the lane table: `deco: [[count, profile], …]`, string form
  `<count>x<profile>`, e.g. `test:seg:400x0;deco:100xrural,200xurban,1xsuburban`.
  The last segment runs on into the run-out. A profile says what the engine
  may put beside the road; distances are metres outside the carriageway edge:

  | Profile | Walls, fences, guardrails | Warning signs | Grass and bushes from | Trees and field walls from |
  | --- | --- | --- | --- | --- |
  | `rural` | yes | yes | 0 | 0 |
  | `motorway` | no (the highway kit has its own) | no | 20.5 | 27 |
  | `suburban` | no | no | 12 | 45 |
  | `urban` | no | no | 25 | 120 |
  | `industrial` | no | no | 20 | 80 |

  `rural` is the engine's own decoration. The other profiles drop road walls
  (drystone, barriers, fences), their caps and end markers, and turn,
  gradient and chevron signs, and clear the bands. A point belongs to the road
  segment its projection falls on, and that segment to the zone of its first
  node, as the engine measures it; a grass blade near a zone line takes the
  stricter zone. `test:deco` is a built-in example (702 nodes: rural 2+2,
  urban 2+2, suburban 1+1, rural 1+1, an 80° turn in 2 nodes in each).
  Urban, suburban and industrial zones get kerbs and sidewalks (next item);
  map worlds also get their buildings (*Map scenery*), the suburb its
  houses (*Suburban*) and the city its street wall (*Urban*). In every guided
  world, drystone walls and their caps stand outside the node's own
  carriageway, and no wall's collision distance is inside it.
- **Kerbs and sidewalks:** each decoration profile has a street kit, swept
  along both road edges from the carriageway edge outward:

  | Profile | Kit | Cross-section | Flat ground beyond the engine's verge |
  | --- | --- | --- | --- |
  | `urban` | `street.urban` | kerb, 2.2 m sidewalk | 2.95 m |
  | `suburban` | `street.suburban` | kerb, 1 m verge, 1.6 m sidewalk | 3.35 m |
  | `industrial` | `industrial` | kerb, 2 m sidewalk | 2.75 m |
  | `motorway` | `motorway` | the highway kit (next item) | `2w` + 9.35 m (19.85 m on the highway) |
  | `rural` | none | the engine's own verge | 0 |

  The kerb is 12 cm high and 15 cm wide; the pavement is level with its top.
  The terrain under the pavement, plus 0.6 m, is held at road level, so the
  ground never shows through it. Kerbs are built from the engine's own road
  samples in 8-node chunks (one mesh each, at most 7 at a time), from about
  100 m behind the car to at least 360 m ahead, and are dropped behind it; a kerb is
  capped only where a zone starts or ends. They are lit, darkened at night,
  lit by the headlights and fogged like the rest of the scene. Kerbs are
  visual only: the car can drive over them.
- **Highway kit:** a `motorway` zone gets a motorway around its engine
  carriageway, which it treats as one way. Distances are from the
  carriageway edge; from the mirrored carriageway on, add its width `2w`.
  In left-hand traffic (right-hand traffic swaps the sides):

  | Side | Cross-section |
  | --- | --- |
  | Driver's left | 2.5 m hard shoulder, guardrail (face at 3 m), noise wall (face at 4.5 m) where placed |
  | Driver's right | 4 m paved median with a 0.85 m concrete barrier (centred at 2 m), the mirrored carriageway (`2w` wide, same lane count and markings), 2.5 m hard shoulder, guardrail, noise wall where placed |

  The shoulders, the median and the mirrored carriageway are drawn in the
  engine's own road material, so their asphalt and markings match the
  road at any time of day. Overpasses (5.3 m clear, on abutments with earth
  ramps), sign gantries and noise walls are laid out from the scene seed.
  The first overpass is 0.6-1.1 km from the start, then one every
  1.2-2.5 km. Between two overpasses each carriageway may get a gantry and
  each side a noise wall of 0.3-1.1 km. The guardrail and the median barrier
  stop the car: they set each node's wall distances, `w` + 3 m on the
  guardrail side and `w` + 1.68 m on the median side. Nothing else does: the shoulders count as
  off the road, like any verge. The kit streams in 20-node chunks of two
  meshes each, from 120 m behind the car to 880 m ahead, at most 12 draw
  calls.
- **Map scenery:** a map world gets the buildings and side streets of its
  pack, planned once when the pack has loaded (Ingolstadt: about 300 ms)
  along the road the corridor gives.
  - **Buildings** within 150 m are extruded from their OpenStreetMap
    footprints. Height comes from the tagged height, else `building:levels` ×
    3 m, else a default for the building kind and zone. Roofs are flat,
    gabled or hipped. Facades come from a texture painted at runtime;
    a fixed share of the windows glows at night (*Night windows* under
    *Urban*), and no light is added.
  - **Clearance:** a footprint keeps the carriageway half-width plus the
    kit's pavement plus 0.3 m from the road. A footprint that comes closer
    is cut along the road's normal (at most 2.5 m) or dropped.
  - **Side streets** within 120 m are drawn as ribbons in the engine's road
    material. Where one meets the road it runs 0.6 m onto the carriageway,
    and the kerb and sidewalk on that side open for it. Each corner of the
    mouth gets a rounded kerb (a kerb return) of the largest radius from
    6 m down to 2.5 m that fits. If none fits, the corner stays square:
    the street meets the road at a sharp angle, bends right at the road,
    or leaves it beside another street. Side streets are scenery: the car
    cannot turn into them.
  - **Trees and field walls** are kept out of every building.
  - **Streaming:** 16-node chunks of two meshes each, from 160 m behind the
    car to 800 m ahead, built in small items against a budget of 2 ms per
    frame while driving (40 ms while the game loads).
- **Scenery API:** `WorldRoads.scenery` reads and checks the layer.
  - `state()` reports:
    - `active`, `enabled`, `attached`, `failed`, and `three` (how each three.js class was found);
    - `layout` (`{ chunkNodes, behind, ahead, buildsPerPass }`), `range` `{ from, to }` in nodes, `chunks`, `meshes`, `triangles`, `vertices`, `kits` (runs per kit in range), `objects` (overpasses and gantries in range), `paving` (where the paving material came from: `roadController`, or why it fell back to grey);
    - `builds`, `rebuilds`, `disposed`, `resets`, `testBox`, and `env` (the scene's fog and lights);
    - in a highway world, `highway: { version, seed, seedSource, layout }`;
    - `violations`: kept buildings that come closer to the road than the clearance allows (0 when the plan holds, always 0 outside map, suburban and urban worlds);
    - in a suburban world, `map` with `kind: 'suburb'`, and in an urban world with `kind: 'urban'`: the plan (`version`, `seed`, `chunkNodes`, `aligned` `{ node, theta }` (the live node the plan was placed from, and its rotation), `planned` `{ from, to }` chunks, `chunks` held, `buildings { kept }`, `streets { streets }`, `planMs`, `maxPlanMs`, `totals { chunks, buildings, houses, stubs, streets, pruned, violations }`; the city counts `buildings` and cross `streets`, the suburb `houses` and cul-de-sac `stubs`) and the layer, as in a map world;
    - in a map world, `map`: the plan (`version`, `planMs`, `corridorNodes`, `chunkNodes`, `chunks`, `buildings { near, kept, shrunk, dropped, droppedCourtyard }`, `streets { streets, pieces, walks, mouths }`, `gaps { left, right }`, `returns { corners, square, paved, unpaved, radius, radiusMin }`: the kerb returns, with `square` counting the corners left square by reason: `short`, `arc`, `acute`, `bent`, `blocked` or `crowded`. `paved` counts the square corners whose pavement is paved up to the street's edge, and `unpaved` the others by reason: `open` (no pavement there), `end` (at the corridor's first node), `reach`, `bent`, `zone`, `blocked` or `crowded`) and the layer (`layout`, `range`, `built` chunks, `meshes`, `triangles`, `vertices`, `inRange`, `windows` `{ panes, lit, share }` (the window panes on the facades built, and how many of them are lit at night), `building` (the chunk being built), `warm`, `atlas`, `night`, `sun`, `stats` with frame and item timings). `meshes`, `triangles` and `vertices` at the top include the map layer's.
  - `features(from, to)` lists the highway kit's pieces between two nodes (at most 100,000 apart): `{ ok, from, to, seed, overpasses: [node], gantries: [{ node, far }], walls: [{ side: 'left' | 'right', from, to }] }`. `far` marks a gantry over the mirrored carriageway. It answers `no_highway` in a world without a motorway zone, and `bad_range` for a bad range.
  - `hashes(from, to)` gives a suburban or urban world's chunk hashes: `{ ok, kind, seed, version, chunkNodes, from, to, hashes }`, with `kind` `'suburb'` or `'urban'`, one SHA-256 per chunk in the plan's own frame (centimetres): of the suburb's houses, cul-de-sac and kerb gaps, or of the city's buildings, cross streets, paving and kerb gaps. At most 256 chunks at a time. It answers `no_suburb` in any other world and `bad_range` for a bad range.
  - `enabled(on?)` hides or shows the layer for this page.
  - `testBox({ ahead, side, size, offset })` puts a grey box of `size` m (default 2) on the road `ahead` m from the car (default 30), `side` m to its right, in the kerb material, to check lighting and fog. `clearTestBox()` removes it.
  - On the rural road, or in a world with no kerbed or highway zone, `state()` is `{ active: false, reason: 'rural' | 'no_kit' }` and `testBox` answers `no_scenery`. Before the car is placed it answers `not_attached`.
  If the engine's three.js classes cannot be found the layer turns itself
  off, logs `WorldRoads scenery disabled: …` once, and `state().failed`
  says why (`testBox` answers `scenery_failed`); the road is unaffected.

---

## Validation & error codes

All mutating calls return `{ ok, … }`. Failures carry an `error` code:

| `error` | Meaning |
| --- | --- |
| `unknown_key` | The path is not in the schema. |
| `bad_value` | Wrong type, or an enum value outside the declared set. |
| `requires_apply` | A static field was sent via `dynamic.set`, or `config.apply({ mode:'ahead' })` was called with a world staged; response includes `applyMode` (`"reload"`). Use `config.set` + `config.apply` instead. |
| `engine_rejected` | The engine's own setter threw (e.g. a weather index past the active skin's list, or the sim isn't live yet). Includes `message`. |
| `no_metrics` | A `run.*` call was made but the metrics subsystem is absent. |
| `unavailable` | A dependency (e.g. `LaneRoads`, `localStorage`) is missing. |
| `world_controlled` | The guided world sets this itself: `lanes` while a world with a lane table is active (or, for `config.set`, stored). Includes `path`, `world` and `message`. See *Guided worlds*. |
| `unknown_map` | `world.map` / `map:` names a map world this build does not pin (it has `ingolstadt-01@2026.12`). Content maps on the native road load with `content.map.apply`. |
| `no_draft` | `world.map: 'draft'` / `?map=draft`, but this browser stores no readable draft route (build one in `world-viewer.html`). |
| `kind_unavailable` | `world.kind` names a kind this build does not ship (this build ships every kind). |
| `unknown_kind`, `unknown_test` | Not a world kind / not a built-in test table. |
| `bad_spec`, `bad_table`, `bad_lanes`, `bad_deco`, `bad_pose`, `bad_config` | A world spec or config that does not parse or validate; `message` says why (e.g. `world.spec` given with other `world.*` keys, or the highway given a table, lanes, decoration or pose, is `bad_config`). |
| `not_ready` | `world.position()` before the car is on the road; `world.toLocal` / `toWgs84` / `road` while a map world is still loading its corridor or an open world its pack (and `road()` without a node before the car is on the road). |
| `no_geo` | `world.toLocal` / `world.toWgs84` / `world.road` in a world without a geographic reference (every world but a loaded map or open world). |
| `disabled` | The feature is turned off — e.g. a `console.*` action while `vehicle.showConsole` is `false`. |
| `unsupported_apply_mode` | `config.apply` was called with an unknown `mode`. |
| `unknown_op` | (WebSocket transport) the requested `op` is not a facade method. |
| `exception` | (WebSocket transport) the facade method threw; includes `message`. |

Successful results include the resulting `value`; numeric values coerced into
range additionally carry `clamped: true`. Errors are contained per-field, so one
bad key in a `dynamic.set`/`config.set` batch never aborts the others.

---

## The test console (`api-test.html`)

A local test page drives a **separately running** simulation over the
`BroadcastChannel` transport — it contains only configuration controls and the
telemetry/event streams, no game rendering.

1. Run the simulation the normal way: open
   [http://localhost:3000](http://localhost:3000) (or click **Open simulation**
   in the console, which opens it for you) and start it.
2. Open the console:
   [http://localhost:3000/api-test.html](http://localhost:3000/api-test.html).
   Its badge turns green (`live feed ✓`) once the sim's telemetry is flowing.

It is organised into six tabs plus a persistent live-feed footer:

- **① Static config** — grouped to mirror the in-game settings: *Map & world*
  (seed with a **random** button, start node, road complexity, and the
  **world**: rural, the highway, the suburb, the city, a test table, a custom
  spec or a map world), *Launch*
  (**Auto-start / bypass “begin”**, scene, **vehicle type** Roadster / Truck /
  Shuttle, antialias), *General
  settings* (units, road worm, barriers, and the **Hide menu icons**
  participant-lockdown switch), *Graphics* (view distance, detail, render
  scale), *Atmosphere* (initial **season / time of day / weather**), *Vehicle*
  (drive mode, autodrive lane, grip/speed, interior side/seat/**Shuttle
  passenger seat**/wheel/console/rotation/camera/adjustment/height), *Road
  lanes*, *Traffic vehicles*, and *Driving metrics to collect*. *Load current
  values*, *Stage*, *Show pending*, and *Apply & (re)launch*.
- **② Dynamic config** — season / time of day / weather (time and weather are
  greyed out off the Hills grid) and the day-night cycle; the current vehicle,
  Shuttle passenger seat, drive mode, grip/speed (inline **Set** buttons),
  cruise, autodrive and headlights (**toggle switches**), camera; lanes (±1),
  FOV, units, the **Hide menu icons** lockdown switch; traffic events; the
  **Steering wheel** card (enable, device, rotation range, calibration,
  button→action bindings, push-to-talk button/mode/indicator, and a **live
  button row**: pressed buttons light green, bound ones are outlined); and
  press-and-hold drive inputs.
- **③ Metrics & logs** — run *Start/Stop/Reset/Status*, *Get report (JSON)*,
  *Download report / logs*, and **End simulation & export**.
- **④ Center console** — apps & split layout, audio player, phone, comfort,
  synthetic touch.
- **⑤ Vehicle state** — CAR-bench benchmark mode, snapshot, quick setters,
  per-task reset.
- **⑥ Agent & cabin feedback** — buttons for every agent interaction state
  (with optional `text` / `tool` detail) and a scripted **demo turn**
  (listening → thinking → speaking → action → idle); push-to-talk status with
  API *Open* / *Close*; the feedback-layer switch and feature list.
- **Footer** — a live telemetry readout (incl. vehicle, season / time of day /
  weather and agent state) and a scrolling event/response log.

**Map & world in one click.** *Load map now* stages only the Map & world
fields (`config.clear`, `config.set`, `config.apply`) and reloads the sim; a
rejected field (a bad seed, `unknown_map`, …) is shown and nothing reloads.
*Recover* stages the rural world on Hills, the `normal` road, a new random
seed and start node 0, and reloads: use it when the sim is stuck on
"Critical Error" or a bad seed. Both work whenever the sim page answers,
even when its engine is not running. *World info* and *Position* call
`world.info()` and `world.position()`; the line under the buttons shows the
world running now.

The badge also reports a broken sim: `sim error: use Recover` after the
engine's Critical Error (`health()` / `simError`), and `sim answers, engine
not running` when the page answers but never attached.

Groups are **draggable** — grab a group's header (⠿) and drop it to reorder the
cards within a tab; each drop snaps to the nearest grid position and the layout
is remembered per tab in `localStorage`.

**Live-feed gating.** The Dynamic, Metrics and Center console tabs require a
running sim: the badge turns green (`live feed ✓`) only while the `tick` stream
is flowing, and those controls are disabled with a banner until then. The Agent
tab only needs a connected sim (it keeps working while the sim is paused). Static config works at any
time (it stages and reloads). Enable **Auto-start** on the Static tab to launch
straight into a live sim.

---

## Source & build

| Path | Purpose |
| --- | --- |
| `src/api/config.js` | Schema table, static/dynamic classification, validation/clamping. |
| `src/api/bridge.js` | Engine-handle registry + event bus (`window.PromptDriveBridge`). |
| `src/api/PromptDriveApi.js` | The `window.PromptDrive` facade. |
| `src/api/postmessage.js` | Iframe `postMessage` transport + origin allow-list. |
| `src/api/broadcast.js` | Cross-tab `BroadcastChannel` transport. |
| `src/api/socket.js` | WebSocket transport for external (Python) harnesses (`?ws=`). |
| `src/api/autostart.js` | Optional “begin”-splash bypass. |
| `src/api/hidemenu.js` | Participant lockdown — hides the bottom-bar menu icons (`ui.hideMenu` / `?hideMenu=1`). |
| `src/vehicle/` | CAR-bench-shaped vehicle-state store (`window.VehicleState`) behind `vehicle.*`. |
| `src/wheel/` | Steering-wheel & pedal subsystem (`window.WheelControls`) behind `wheel.*`. |
| `src/console/` | In-cabin center stack (`window.CenterConsole`) behind `console.*`. |
| `src/feedback/` | Cabin feedback layer (`window.CabinFeedback`) behind `feedback.*`. |
| `src/world/` | Guided worlds (`window.WorldRoads`) and the in-game world panel, behind `world.*`. |
| `scripts/build-api.js` | Bundles `src/api/` → `static/js/api.js`. |
| `scripts/build-vehicle.js` | Bundles `src/vehicle/` → `static/js/vehicle.js`. |
| `scripts/test_socket.py`, `scripts/test-socket-sim.js` | WebSocket transport integration test. |
| `api-test.html` | Local test console. |

Engine wiring is added by `scripts/build-main.js` (anchored patches): it
registers the live engine handles on the bridge at controller init, forwards the
engine's analytics-event seam to the API event bus, and adds the virtual
drive-input source.

```bash
npm run build:api   # src/api/ → static/js/api.js
npm run build       # full pipeline (cluster + metrics + lanes + api + main)
```
