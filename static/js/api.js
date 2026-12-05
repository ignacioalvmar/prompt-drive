/* Prompt Drive integration API — built from src/api/ */
(function () {
/* --- config.js --- */
/**
 * Schema + validation for the Prompt Drive integration API.
 *
 * This module is engine-agnostic: it describes *what* can be configured (keys,
 * types, ranges, enum labels and the static/dynamic classification from the API
 * plan §3–§4) and validates/clamps incoming requests. It performs no engine
 * calls itself — the facade (PromptDriveApi.js) maps a validated key onto the
 * live engine handle registered on the bridge.
 *
 * `class` per field mirrors the plan:
 *   'static'  — baked at world/vehicle generation; needs reload (or query param)
 *   'dynamic' — a live setter mutates the running sim
 *   'both'    — settable at start AND live
 */

// Field type enum, mirroring the engine's own `u` descriptor types so the
// schema we publish lines up with the settings-panel descriptors.
const FieldType = {
  Boolean: 'boolean',
  Enum: 'enum',
  Integer: 'integer',
  Float: 'float',
  String: 'string',
  Object: 'object',
};

// Topography + scene enums taken verbatim from the engine (deobfuscated.js:13041,
// :13057). Skins/weathers are per-scene and discovered at runtime from the
// engine's sceneMeta, so they are not hard-coded here. The engine also has an
// Off-world scene ('Planet'), but its assets are not shipped in static/media/
// and loading it hangs, so it is not offered (scripts/build-main.js).
const SCENES = ['Hills'];
const TOPOGRAPHIES = ['straight', 'casual', 'easy', 'normal', 'hard'];
const DRIVE_MODES = ['AWD', 'FWD', 'RWD'];
const INPUT_MODES = ['keyboard', 'mouse', 'gamepad'];
const VEHICLES = ['Roadster', 'Truck', 'Shuttle'];
const DAY_NIGHT_SECONDS = [0, 180, 480, 900]; // qs (deobfuscated.js, day-night cycle)
// World kinds (src/world/registry.js WORLD_KINDS). Which of them this build can
// load is WorldRoads' answer, not the schema's: see PromptDrive.world.list().
const WORLD_KIND_VALUES = ['rural', 'highway', 'suburban', 'urban', 'map', 'test'];
// Traffic hands (registry.js WORLD_HANDS): 'right' needs a highway or test world.
const WORLD_HAND_VALUES = ['left', 'right'];

/**
 * The engine refuses a seed that is empty or holds "?" or a space
 * (deobfuscated.js Ue) and then keeps the old one; whitespace of any kind is
 * refused here too, since a seed travels in ?seed=.
 */
function seedProblem(seed) {
  if (seed.length === 0) return 'a seed must not be empty';
  if (seed.indexOf('?') >= 0) return 'a seed must not contain "?"';
  if (/\s/.test(seed)) return 'a seed must not contain spaces';
  return null;
}

// --- Season / Time of day / Weather (prompt-drive-weather-season) -------------
// The engine models scene atmosphere as skin (season) × weatherIndex (a flat
// per-skin list that conflates time-of-day and weather). The build-main.js
// "atmosphere grid" patch rebuilds each Hills skin's weather list into a 4×4
// grid so the two become independent axes, with:
//
//     weatherIndex = timeIdx * WEATHERS.length + weatherIdx
//
// These vocab arrays, the grid ordering, and the season↔skin map below MUST stay
// in sync with that patch (same order, same engine skin keys). Only the Hills
// scene is gridded; other scenes (Planet) keep raw skin/weatherIndex semantics.
const SEASONS = ['spring', 'summer', 'fall', 'winter'];
const TIMES_OF_DAY = ['morning', 'midday', 'dusk', 'night'];
const WEATHERS = ['clear', 'rain', 'snow', 'fog'];
const GRID_SCENE = 'Hills'; // the only scene that uses the 4×4 atmosphere grid

// Hills season (API vocab) → engine skin key, and back. 'summer' is the engine's
// 'default' skin; accept the pre-sanitise 'summer' key as an alias on decode.
const SEASON_TO_SKIN = { spring: 'spring', summer: 'default', fall: 'autumn', winter: 'winter' };
const SKIN_TO_SEASON = { spring: 'spring', default: 'summer', summer: 'summer', autumn: 'fall', winter: 'winter' };

function encodeWeatherIndex(timeIdx, weatherIdx) {
  return timeIdx * WEATHERS.length + weatherIdx;
}
function decodeWeatherIndex(weatherIndex) {
  const n = WEATHERS.length;
  const span = TIMES_OF_DAY.length * n; // 16
  const i = ((Math.round(weatherIndex) % span) + span) % span; // wrap into [0, span)
  return { timeIdx: Math.floor(i / n), weatherIdx: i % n };
}

/**
 * The canonical field table. Each entry:
 *   { domain, key, path, type, cls, min?, max?, step?, values?, labels?, desc }
 * `path` is the dot-path callers use in get()/set() (e.g. 'vehicle.gripFactor').
 */
const FIELDS = [
  // --- world & scene (3.1) ---
  { path: 'scene.seed', type: FieldType.String, cls: 'static', desc: 'Procedural generation seed; change reloads. Must not be empty or contain "?" or whitespace.' },
  { path: 'scene.startNode', type: FieldType.Integer, cls: 'static', min: 0, desc: 'Where along the route the drive begins.' },
  { path: 'scene.sceneName', type: FieldType.Enum, cls: 'static', values: SCENES, desc: 'Whole-world swap, baked at generation.' },
  { path: 'scene.topography', type: FieldType.Enum, cls: 'static', values: TOPOGRAPHIES, desc: 'Height/road-width profile, baked into terrain.' },
  // Atmosphere, three independent axes (preferred interface; Hills scene).
  { path: 'scene.season', type: FieldType.Enum, cls: 'both', values: SEASONS, desc: 'Season / palette: spring, summer, fall, winter. Live + static.' },
  { path: 'scene.timeOfDay', type: FieldType.Enum, cls: 'both', values: TIMES_OF_DAY, desc: 'Time of day: morning, midday, dusk, night — independent of weather. Live + static.' },
  { path: 'scene.weather', type: FieldType.Enum, cls: 'both', values: WEATHERS, desc: 'Weather: clear, rain, snow, fog (fog is synthesized thick haze) — independent of time of day. Live + static.' },
  // Low-level engine handles (advanced / back-compat). season+timeOfDay+weather
  // desugar to these; weatherIndex is the 4×4 grid index on Hills.
  { path: 'scene.skin', type: FieldType.String, cls: 'both', desc: 'Engine skin key (advanced); prefer scene.season. Live via setSkin.' },
  { path: 'scene.weatherIndex', type: FieldType.Integer, cls: 'both', min: 0, desc: 'Raw index into the active skin\'s weather list (advanced); prefer scene.timeOfDay + scene.weather. On Hills this is timeIdx*4 + weatherIdx.' },
  { path: 'scene.dayNightCycle', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3], labels: DAY_NIGHT_SECONDS.map((s) => (s ? s + 's' : 'off')), desc: 'Day-night cycle length index (auto-advances time of day when on).' },
  { path: 'scene.antialias', type: FieldType.Boolean, cls: 'static', desc: 'Renderer init flag.' },

  // --- world (worlds-plan.md §4.4) — delegated to window.WorldRoads ---
  // The world.* keys given in one config.set call describe one world and
  // replace any world staged before; they are checked together at stage time.
  { path: 'world.kind', type: FieldType.Enum, cls: 'static', values: WORLD_KIND_VALUES, desc: 'Kind of world: rural (native road), highway, suburban, urban, map or test. See world.list() for what this build can load.' },
  { path: 'world.test', type: FieldType.String, cls: 'static', desc: 'Built-in test table (implies world.kind "test"); see world.list().tests.' },
  { path: 'world.map', type: FieldType.String, cls: 'static', desc: 'Map world "<mapId>@<version>", or "draft" for the draft route world-viewer.html stored in this browser (implies world.kind "map"); an unknown map answers unknown_map, a missing draft no_draft.' },
  { path: 'world.hand', type: FieldType.Enum, cls: 'static', values: WORLD_HAND_VALUES, desc: 'Traffic hand: left (default; the rural road is always left-hand traffic) or right (right-hand traffic, a highway or test world only). Ego, traffic, markings and metrics mirror.' },
  { path: 'world.spec', type: FieldType.String, cls: 'static', desc: 'Whole world as a spec string: rural, highway, test:<name>, test:seg:<count>x<steer>,...[;lanes:...][;deco:...] or map:<mapId>@<version>; a highway or test spec may end in ;hand:right. Overrides the other world.* keys.' },

  // --- lanes (3.1) — delegated to window.LaneRoads, live changes clamped ±1 ---
  { path: 'lanes', type: FieldType.Object, cls: 'both', desc: 'Lane layout { forward 1-5, backward 0-5, width 2.4-3.75|null }. Live changes clamp to ±1/direction.' },

  // --- traffic road actors — delegated to window.RoadTraffic (validates + persists) ---
  { path: 'traffic', type: FieldType.Object, cls: 'static', desc: 'Traffic vehicles { enabled, density 0-16, speed 2-45 m/s, oncoming, seed }. Applies on reload; the stopped-vehicle event is live via traffic.spawnStopped.' },

  // --- steering wheel & pedals — delegated to window.WheelControls (validates + persists) ---
  { path: 'wheel', type: FieldType.Object, cls: 'dynamic', desc: 'Steering-wheel rig (G923-class) { enabled, deviceId, axes, steering { rangeDeg, deadzone }, pedals, bindings }. Applies live; see PromptDrive.wheel.* for calibration and button bindings.' },

  // --- vehicle (3.2) ---
  { path: 'vehicle.type', type: FieldType.Enum, cls: 'static', values: VEHICLES, desc: 'Vehicle model; live swap is a heavy in-place rebuild.' },
  { path: 'vehicle.mode', type: FieldType.Enum, cls: 'both', values: [0, 1, 2], labels: DRIVE_MODES, desc: 'Drive mode (power distribution).' },
  { path: 'vehicle.gripFactor', type: FieldType.Float, cls: 'both', min: 0.25, max: 3, step: 0.01, desc: 'Tyre slip scaling.' },
  { path: 'vehicle.speedFactor', type: FieldType.Float, cls: 'both', min: 0.5, max: 2, step: 0.01, desc: 'Motor power / top-speed scaling.' },
  { path: 'vehicle.steerRotationIndex', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3, 4], labels: [270, 360, 450, 720, 900], desc: 'Steering-wheel range (visual).' },
  { path: 'vehicle.showWheel', type: FieldType.Boolean, cls: 'both', desc: 'Steering-wheel mesh visibility.' },
  { path: 'vehicle.showConsole', type: FieldType.Boolean, cls: 'both', desc: 'Center-console (center-stack touchscreen) visibility; when off the console API is disabled.' },
  { path: 'vehicle.side', type: FieldType.Enum, cls: 'both', values: [0, 1], labels: ['right', 'left'], desc: 'Driver side.' },
  { path: 'vehicle.seat', type: FieldType.Enum, cls: 'both', values: [0, 1], labels: ['driver', 'passenger'], desc: 'Interior camera anchor.' },
  { path: 'vehicle.passengerSeat', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3], labels: ['rear bench window', 'rear bench centre', 'front bench facing back', 'standing by the door'], desc: 'Shuttle in-cabin camera seat (driverless vehicles only).' },
  { path: 'vehicle.seatAdjustment', type: FieldType.Float, cls: 'both', min: -0.25, max: 0.25, step: 0.01, desc: 'First-person camera fwd/back.' },
  { path: 'vehicle.seatHeight', type: FieldType.Float, cls: 'both', min: -0.05, max: 0.05, step: 0.01, desc: 'First-person camera up/down.' },

  // --- controls, autopilot & lights (3.3) ---
  { path: 'controls.input', type: FieldType.Enum, cls: 'both', values: [0, 1, 2], labels: INPUT_MODES, desc: 'Which signal source drives the car.' },
  { path: 'controls.autodrive', type: FieldType.Boolean, cls: 'both', desc: 'Autopilot follows the road/lane line.' },
  { path: 'controls.autodriveSideIndex', type: FieldType.Enum, cls: 'both', values: [0, 1, 2], labels: ['Left', 'None', 'Right'], desc: 'Which lane the autopilot tracks.' },
  { path: 'controls.cruise', type: FieldType.Object, cls: 'both', desc: 'Cruise/limit { enabled, speed }.' },
  { path: 'controls.headlights', type: FieldType.Boolean, cls: 'dynamic', desc: 'Manual headlight override.' },
  { path: 'controls.camera', type: FieldType.String, cls: 'dynamic', desc: 'Live camera mode; "next" cycles.' },
  { path: 'controls.cameraMode', type: FieldType.Integer, cls: 'static', min: 0, desc: 'Initial camera mode index (see cameraModes()); persisted, applied on load.' },

  // --- graphics / render (3.4) ---
  { path: 'graphics.viewLodIndex', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3, 4], labels: ['Low', 'Medium', 'High', 'Ultra', 'Ultra+'], desc: 'View distance LOD.' },
  { path: 'graphics.detailLodIndex', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3], labels: ['Low', 'Medium', 'High', 'Ultra'], desc: 'Environment detail LOD.' },
  { path: 'graphics.renderScale', type: FieldType.Enum, cls: 'both', values: [0, 1, 2, 3, 4], labels: ['50%', '75%', '100%', '150%', '200%'], desc: 'Render scale.' },
  { path: 'graphics.verticalFov', type: FieldType.Float, cls: 'both', min: 40, max: 80, step: 1, desc: 'Vertical field of view.' },

  // --- units (3.6) ---
  { path: 'units', type: FieldType.Enum, cls: 'both', values: [0, 1], labels: ['MPH/MI', 'KPH/KM'], desc: 'Display units.' },

  // --- general game settings (engine GameConfig) ---
  { path: 'general.showWorm', type: FieldType.Enum, cls: 'both', values: [0, 1, 2], labels: ['Always', 'Manual drive only', 'Never'], desc: 'Show the upcoming-road worm guide.' },
  { path: 'general.barriers', type: FieldType.Boolean, cls: 'both', desc: 'Walls and collidable roadside barriers (regenerated on reload).' },

  // --- UI lockdown (participant mode) — DOM overlay, no engine backing ---
  { path: 'ui.hideMenu', type: FieldType.Boolean, cls: 'both', desc: 'Hide the bottom-bar menu icons and the autodrive toggle so participants (users without config privileges) cannot change simulation conditions. Static/persisted via config.apply; live via dynamic.hideMenu.' },
];

// Driving-metrics families and their metric ids — mirrors src/metrics/config.js
// so the API can list/toggle metric selection (and stage it to localStorage
// before the sim starts) without importing the metrics bundle.
const METRIC_FAMILIES = [
  { id: 'lane', label: 'Lane keeping', metrics: ['sdlp', 'meanLP', 'laneDepartures'] },
  { id: 'longitudinal', label: 'Speed', metrics: ['meanSpeed', 'sds'] },
  { id: 'steering', label: 'Steering control', metrics: ['swrr', 'steeringEntropy'] },
  { id: 'safety', label: 'Safety margin', metrics: ['tlc'] },
  { id: 'events', label: 'Events', metrics: ['collisions', 'throttleBrake'] },
];
const METRICS_STORAGE_KEY = 'promptdrive.metrics.selected';

// Index for O(1) lookups by dot-path.
const FIELD_BY_PATH = {};
for (const f of FIELDS) FIELD_BY_PATH[f.path] = f;

/** Which fields are static / dynamic / both — convenience for the schema. */
function fieldsByClass(cls) {
  return FIELDS.filter((f) => f.cls === cls || (cls !== 'static' && f.cls === 'both'));
}

function clampNumber(v, f) {
  let n = Number(v);
  let clamped = false;
  if (!Number.isFinite(n)) return { value: undefined, clamped: false, bad: true };
  if (f.type === FieldType.Integer) n = Math.round(n);
  if (f.min != null && n < f.min) { n = f.min; clamped = true; }
  if (f.max != null && n > f.max) { n = f.max; clamped = true; }
  return { value: n, clamped, bad: false };
}

/**
 * Validate + coerce a single value for `path`. Returns one of:
 *   { ok:true, value, clamped? }
 *   { ok:false, error:'unknown_key' | 'bad_value' }
 * Range/enum coercion mirrors the engine's own clamping where possible.
 */
function validateField(path, value) {
  const f = FIELD_BY_PATH[path];
  if (!f) return { ok: false, error: 'unknown_key', path };

  switch (f.type) {
    case FieldType.Boolean:
      return { ok: true, value: !!value };

    case FieldType.String: {
      if (value == null || typeof value === 'object') return { ok: false, error: 'bad_value', path };
      const s = String(value);
      if (path === 'scene.seed') {
        const problem = seedProblem(s);
        if (problem) return { ok: false, error: 'bad_value', path, message: problem };
      }
      return { ok: true, value: s };
    }

    case FieldType.Integer:
    case FieldType.Float: {
      const r = clampNumber(value, f);
      if (r.bad) return { ok: false, error: 'bad_value', path };
      return { ok: true, value: r.value, clamped: r.clamped || undefined };
    }

    case FieldType.Enum: {
      // Enums may be addressed by their raw value or (for labelled enums) coerced
      // from a numeric index. Reject anything outside the declared set.
      let v = value;
      if (typeof v === 'string' && f.values.every((x) => typeof x === 'number')) {
        const asNum = Number(v);
        if (Number.isFinite(asNum)) v = asNum;
      }
      if (!f.values.includes(v)) return { ok: false, error: 'bad_value', path, values: f.values };
      return { ok: true, value: v };
    }

    case FieldType.Object:
      // Object-shaped fields (lanes, cruise) are validated by their owner
      // (LaneRoads.set, Vl) which clamps internally. Pass through.
      if (value == null || typeof value !== 'object') return { ok: false, error: 'bad_value', path };
      return { ok: true, value };

    default:
      return { ok: false, error: 'bad_value', path };
  }
}

/** Build the public, self-documenting schema descriptor returned by schema(). */
function buildSchema(extra) {
  const fields = {};
  for (const f of FIELDS) {
    fields[f.path] = {
      type: f.type,
      class: f.cls,
      ...(f.min != null ? { min: f.min } : {}),
      ...(f.max != null ? { max: f.max } : {}),
      ...(f.step != null ? { step: f.step } : {}),
      ...(f.values ? { values: f.values } : {}),
      ...(f.labels ? { labels: f.labels } : {}),
      desc: f.desc,
    };
  }
  return {
    version: '1.0',
    fields,
    atmosphere: {
      seasons: SEASONS,
      timesOfDay: TIMES_OF_DAY,
      weathers: WEATHERS,
      gridScene: GRID_SCENE, // scene.season/timeOfDay/weather apply fully here
    },
    ...(extra || {}),
  };
}


/* --- bridge.js --- */
/**
 * Engine-handle registry + event bus for the Prompt Drive API.
 *
 * The facade (PromptDriveApi.js) needs live references to the engine's
 * module-scoped singletons (vehicle config, autodrive, units, scene/world
 * manager, day-night, speed control, the ego vehicle, the scene config, the
 * active controller and THREE). Those are not on `window`, so `build-main.js`
 * injects one call at controller init:
 *
 *     PromptDriveBridge.attach({ vehicleConfig, sceneConfig, autodrive, units,
 *       world, dayNight, speedControl, ego, input, controller, THREE,
 *       drivingMetrics });
 *
 * and emits engine events through `PromptDriveBridge.emit(event, payload)`.
 *
 * Mirrors how `window.LaneRoads._resolved/_applied` is written back by the
 * engine — the bridge is the seam, the facade is the public surface.
 */

// Sanitize corrupted persisted telemetry before the engine reads it: a NaN in
// these keys propagates into the engine's running totals and poisons every
// subsequent session on the machine.
if (typeof window !== 'undefined' && window.localStorage) {
  ['analytics_totalTime', 'analytics_totalDist'].forEach((key) => {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null && Number.isNaN(Number(val))) {
        window.localStorage.removeItem(key);
      }
    } catch (_e) { /* storage access denied — nothing to sanitize */ }
  });
}

const Bridge = {
  // Live engine handles, filled by build-main.js. Null until attach().
  handles: null,
  attached: false,
  paused: false,

  /** Freeze the simulation loop — vehicle stops, telemetry pauses. */
  pause() {
    if (!this.handles) return;
    try {
      if (this.handles.ticker && typeof this.handles.ticker.pause === 'function') {
        this.handles.ticker.pause(true);
      }
    } catch (e) { console.error('PromptDrive pause failed', e); }
    this.paused = true;
    this.emit('paused', { source: 'bridge' });
  },

  /** Resume the simulation loop after a pause. */
  resume() {
    if (!this.handles) return;
    try {
      if (this.handles.ticker && typeof this.handles.ticker.pause === 'function') {
        this.handles.ticker.pause(false);
      }
    } catch (e) { console.error('PromptDrive resume failed', e); }
    this.paused = false;
    this.emit('resumed', { source: 'bridge' });
  },

  _onAttach: [],
  _listeners: { any: [] }, // event name -> [fn]; 'any' -> [fn(event,payload)]

  /** Called once by the patched engine when the controller initialises. */
  attach(handles) {
    this.handles = handles || {};
    this.attached = true;
    const cbs = this._onAttach.slice();
    this._onAttach.length = 0;
    for (const cb of cbs) {
      try { cb(this.handles); } catch (e) { console.error('PromptDrive attach cb failed', e); }
    }
    this.emit('ready', { version: '1.0' });
  },

  /** Run `fn(handles)` once handles are attached (immediately if already). */
  whenAttached(fn) {
    if (this.attached) { try { fn(this.handles); } catch (e) { console.error(e); } return; }
    this._onAttach.push(fn);
  },

  // --- event bus ---------------------------------------------------------
  on(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
    return () => this.off(event, fn);
  },

  off(event, fn) {
    const arr = this._listeners[event];
    if (!arr) return;
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  },

  emit(event, payload) {
    const direct = this._listeners[event] || [];
    for (const fn of direct.slice()) {
      try { fn(payload, event); } catch (e) { console.error('PromptDrive listener failed', e); }
    }
    for (const fn of this._listeners.any.slice()) {
      try { fn(event, payload); } catch (e) { console.error('PromptDrive listener failed', e); }
    }
  },
};

// Expose the bridge so build-main.js (which runs in the page after this bundle
// loads) can reach it without the facade having to be ready first.
if (typeof window !== 'undefined') {
  window.PromptDriveBridge = Bridge;
}


/* --- PromptDriveApi.js --- */
/**
 * `window.PromptDrive` — the single canonical in-page facade for the Prompt
 * Drive integration API (plan §5.2). Every transport (postMessage, query
 * params, a future WebSocket bridge) is a thin adapter over this object.
 *
 * It owns intent + validation + event publishing and routes changes through the
 * live engine handles registered on `PromptDriveBridge` (filled by
 * build-main.js). Static fields are staged to localStorage and applied on
 * reload; dynamic fields call the engine's own setters — the same paths the
 * settings panel uses, so the API and the UI never diverge.
 */

// localStorage keys the engine reads at load, so a staged config survives the
// reload in apply({mode:'reload'}). Keys mirror the engine's own storage maps
// (VehicleConfig Pe, SceneConfig Dh, GameConfig q) and the seed/start-node
// handling. Because a reload re-reads every one of these, apply({reload}) works
// even before the sim has started — no live engine handle needed.
const STAGE_STORAGE = {
  // scene
  'scene.seed': 'seed',
  'scene.startNode': 'start-node',
  'scene.sceneName': 'config-scene-name',
  'scene.topography': 'config-scene-topography',
  'scene.skin': 'config-scene-skin',
  'scene.weatherIndex': 'config-scene-weather-index',
  'scene.antialias': 'config-antialias',
  // graphics
  'graphics.viewLodIndex': 'config-view-lod-index',
  'graphics.detailLodIndex': 'config-detail-lod-index',
  'graphics.renderScale': 'config-render-scale',
  'graphics.verticalFov': 'config-vertical-fov',
  // vehicle
  'vehicle.type': 'config-vehicle-type',
  'vehicle.mode': 'config-vehicle-mode',
  'vehicle.gripFactor': 'config-vehicle-grip',
  'vehicle.speedFactor': 'config-vehicle-speed',
  'vehicle.showWheel': 'config-vehicle-show-wheel',
  'vehicle.showConsole': 'config-vehicle-show-console',
  'vehicle.side': 'config-vehicle-side',
  'vehicle.seat': 'config-vehicle-seat',
  'vehicle.passengerSeat': 'config-vehicle-passenger-seat',
  'vehicle.seatAdjustment': 'config-vehicle-seat-adjustment',
  'vehicle.seatHeight': 'config-vehicle-seat-height',
  'vehicle.steerRotationIndex': 'config-vehicle-steer-index',
  // controls
  'controls.input': 'config-vehicle-input',
  'controls.autodriveSideIndex': 'config-autodrive-side-index',
  'controls.cameraMode': 'config-camera-mode',
  // general game config
  'units': 'Units',
  'general.showWorm': 'ShowWorm',
  'general.barriers': 'Barriers',
};

// Fields that need an extra derived localStorage key written alongside the main
// one (the engine stores the resolved value separately from its index).
function extraStageWrites(path, value) {
  if (path === 'vehicle.steerRotationIndex') {
    return { 'config-vehicle-steer-angle': [270, 360, 450, 720, 900][value] };
  }
  if (path === 'controls.autodriveSideIndex') {
    return { 'config-autodrive-side': value - 1 };
  }
  return null;
}

let _readyResolve;
const _ready = new Promise((res) => { _readyResolve = res; });

function H() {
  // Live engine handles or null. Throws a clear error if used before ready.
  const h = (typeof window !== 'undefined' && window.PromptDriveBridge)
    ? window.PromptDriveBridge.handles : null;
  if (!h) throw new Error('PromptDrive: engine not ready (await PromptDrive.ready)');
  return h;
}

function ok(value, extra) { return Object.assign({ ok: true, value }, extra || {}); }
function err(error, extra) { return Object.assign({ ok: false, error }, extra || {}); }

// --- get(): resolved snapshot of every domain --------------------------------
function snapshot() {
  const h = H();
  const v = h.vehicleConfig.value;
  const s = h.sceneConfig.value;
  const cruise = h.speedControl.value;
  const lanes = (typeof window !== 'undefined' && window.LaneRoads) ? window.LaneRoads.get() : null;
  const traffic = (typeof window !== 'undefined' && window.RoadTraffic) ? window.RoadTraffic.get() : null;
  const wheel = (typeof window !== 'undefined' && window.WheelControls) ? window.WheelControls.get() : null;
  return {
    scene: {
      seed: s.seed,
      startNode: h.sceneConfig.initialNode,
      sceneName: s.sceneName,
      topography: s.topography,
      skin: s.skin,
      weatherIndex: s.weatherIndex,
      // Season / time of day / weather, decoded from skin + weatherIndex.
      ...decodeAtmosphere(s.sceneName, s.skin, s.weatherIndex),
      dayNightCycle: h.dayNight.value,
      antialias: s.antialias,
    },
    lanes,
    traffic,
    wheel,
    vehicle: {
      type: v.type,
      mode: v.mode,
      gripFactor: v.gripFactor,
      speedFactor: v.speedFactor,
      steerRotationIndex: v.steerRotationIndex,
      showWheel: v.showWheel,
      showConsole: v.showConsole !== false,
      side: v.side,
      seat: v.seat,
      passengerSeat: v.passengerSeat || 0,
      seatAdjustment: v.seatAdjustment,
      seatHeight: v.seatHeight,
    },
    controls: {
      input: v.input,
      autodrive: h.autodrive.value,
      autodriveSideIndex: v.autodriveSideIndex,
      cruise: { enabled: cruise.enabled, speed: cruise.speed },
      headlights: h.ego.headlights,
      cameraMode: readCameraMode(),
    },
    graphics: {
      viewLodIndex: s.viewLodIndex,
      detailLodIndex: s.detailLodIndex,
      renderScale: s.renderScale,
      verticalFov: s.verticalFov,
    },
    units: h.units.Units,
    general: {
      showWorm: h.units.ShowWorm,
      barriers: h.units.Barriers,
    },
    ui: {
      hideMenu: (typeof window !== 'undefined' && window.PromptDriveHideMenu)
        ? window.PromptDriveHideMenu.state() : false,
    },
    world: worldSnapshot(),
    console: consoleSnapshot(),
  };
}

// World state for get(): what this page runs, what the next load runs and
// what is staged; null when world.js is not loaded.
function worldSnapshot() {
  const wr = worldRoads();
  if (!wr) return null;
  try {
    return {
      active: wr.active(),
      stored: wr.spec(),
      pending: _pendingWorld ? wr.spec(_pendingWorld) : null,
    };
  } catch (_e) {
    return null;
  }
}

function worldRoads() {
  return typeof window !== 'undefined' && window.WorldRoads ? window.WorldRoads : null;
}

// Center-console state for get(); null until the sim has created the instance.
function consoleSnapshot() {
  try {
    const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
    const c = (b && b.handles && b.handles.centerConsole) ||
      ((typeof window !== 'undefined' && window.CenterConsole) ? window.CenterConsole.lastInstance : null);
    return c ? c.state() : null;
  } catch (_e) {
    return null;
  }
}

function getPath(path) {
  const snap = snapshot();
  if (path == null) return snap;
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), snap);
}

// --- atmosphere: season / time of day / weather <-> engine (skin, weatherIndex)
// The three independent API axes desugar to the engine's skin + weatherIndex. On
// the gridded Hills scene weatherIndex is a 4×4 grid (timeIdx*4 + weatherIdx; see
// encodeWeatherIndex/decodeWeatherIndex + SEASON_TO_SKIN in config.js). Other
// scenes (Planet) expose season only; time/weather are not applicable there.
function sceneIsGrid(sceneName) { return sceneName === GRID_SCENE; }

function normalizeSeason(v) {
  if (v === 'autumn') return 'fall';
  if (v === 'default') return 'summer';
  return v;
}

// Baseline {sceneName, skin, weatherIndex} for desugaring a STAGED atmosphere
// change. Precedence: already-staged _pending (so several axes in one/more
// config.set calls accumulate instead of clobbering) → the live engine → stored
// localStorage → engine defaults. (The live/dynamic path does not use this; it
// reads the engine directly.)
function currentScene() {
  let live = null;
  try { const s = H().sceneConfig.value; live = { sceneName: s.sceneName, skin: s.skin, weatherIndex: s.weatherIndex }; } catch (_e) {}
  const readStored = (path) => {
    try {
      const raw = localStorage.getItem(STAGE_STORAGE[path]);
      if (raw != null) { try { return JSON.parse(raw); } catch (_p) { return raw; } }
    } catch (_e2) {}
    return undefined;
  };
  const pick = (path, dflt) => {
    if (_pending[path] != null) return _pending[path];
    const k = path.split('.')[1];
    if (live && live[k] != null) return live[k];
    const st = readStored(path);
    return st !== undefined ? st : dflt;
  };
  return {
    sceneName: pick('scene.sceneName', 'Hills'),
    skin: pick('scene.skin', 'default'),
    weatherIndex: pick('scene.weatherIndex', 4),
  };
}

function decodeAtmosphere(sceneName, skin, weatherIndex) {
  const season = SKIN_TO_SEASON[skin] || skin;
  if (!sceneIsGrid(sceneName)) return { season, timeOfDay: null, weather: null };
  const { timeIdx, weatherIdx } = decodeWeatherIndex(weatherIndex);
  return { season, timeOfDay: TIMES_OF_DAY[timeIdx], weather: WEATHERS[weatherIdx] };
}

// Resolve an atmosphere-axis change onto the current {skin, weatherIndex},
// returning only the engine keys that change, or null if the axis is unsupported
// for this scene. `value` is assumed already validated against its enum.
function encodeAtmosphereChange(sceneName, cur, axis, value) {
  if (axis === 'season') {
    // On Hills, map season vocab → engine skin key; off-grid, treat as a raw skin.
    return { skin: sceneIsGrid(sceneName) ? (SEASON_TO_SKIN[value] || value) : value };
  }
  if (!sceneIsGrid(sceneName)) return null; // time/weather need the grid
  const dec = decodeWeatherIndex(cur.weatherIndex);
  let timeIdx = dec.timeIdx;
  let weatherIdx = dec.weatherIdx;
  if (axis === 'timeOfDay') timeIdx = TIMES_OF_DAY.indexOf(value);
  else if (axis === 'weather') weatherIdx = WEATHERS.indexOf(value);
  return { weatherIndex: encodeWeatherIndex(timeIdx, weatherIdx) };
}

// A guided world with a lane table stamps every node's lanes itself, so a
// lane layout cannot reach its road (WorldRoads seam S3, worlds-plan.md WP5).
// `which` is 'active' (this page) or 'stored' (the world the next load runs:
// the staged world if there is one, else the stored one).
// Returns a world_controlled error for `path`, or null when lanes are free.
function laneWorldError(which, path) {
  try {
    const wr = worldRoads();
    if (!wr) return null;
    let world = null;
    if (which === 'active') {
      const a = wr.active();
      if (a && a.lanes) world = a.id;
    } else if (_pendingWorld) {
      if (wr.stampsLanes(_pendingWorld)) world = wr.spec(_pendingWorld);
    } else if (wr.stampsLanes && wr.stampsLanes()) {
      world = wr.spec();
    }
    if (!world) return null;
    return err('world_controlled', {
      path,
      world,
      message: 'the guided world ' + world + ' sets the lanes of every road node' +
        (which === 'active' ? '' : ' on the next load'),
    });
  } catch (_e) {
    return null;
  }
}

// --- dynamic apply: map a validated field onto the live engine setter --------
function applyDynamic(path, value, opts) {
  const h = H();
  switch (path) {
    case 'scene.skin': h.sceneConfig.set('skin', value); return ok(value);
    case 'scene.weatherIndex': h.sceneConfig.set('weatherIndex', value); return ok(value);
    case 'scene.dayNightCycle': h.dayNight.set(value); return ok(value);

    // Season / time of day / weather desugar to skin + weatherIndex (grid).
    case 'scene.season':
    case 'scene.timeOfDay':
    case 'scene.weather': {
      const axis = path.split('.')[1];
      const cur = { sceneName: h.sceneConfig.value.sceneName, skin: h.sceneConfig.value.skin, weatherIndex: h.sceneConfig.value.weatherIndex };
      const change = encodeAtmosphereChange(cur.sceneName, cur, axis, value);
      if (!change) return err('unsupported_for_scene', { path, sceneName: cur.sceneName, message: axis + ' requires the ' + GRID_SCENE + ' scene' });
      if (change.skin != null) h.sceneConfig.set('skin', change.skin);
      if (change.weatherIndex != null) h.sceneConfig.set('weatherIndex', change.weatherIndex);
      return ok(value);
    }

    case 'lanes': {
      if (typeof window === 'undefined' || !window.LaneRoads) return err('unavailable', { path });
      const locked = laneWorldError('active', path);
      if (locked) return locked;
      const res = window.LaneRoads.set(value); // clamps ±1 live internally
      return ok(res);
    }

    case 'wheel': {
      if (typeof window === 'undefined' || !window.WheelControls) return err('unavailable', { path });
      return ok(window.WheelControls.set(value)); // sanitises + persists + applies live
    }

    case 'vehicle.type': {
      if (!opts || !opts.allowLiveRebuild) return err('requires_apply', { applyMode: 'reload', path });
      h.vehicleConfig.set('type', value); // triggers in-place changeVehicle rebuild
      return ok(value);
    }
    case 'vehicle.mode': h.vehicleConfig.set('mode', value); return ok(value);
    case 'vehicle.gripFactor': h.vehicleConfig.set('gripFactor', value); return ok(value);
    case 'vehicle.speedFactor': h.vehicleConfig.set('speedFactor', value); return ok(value);
    case 'vehicle.steerRotationIndex': {
      const deg = [270, 360, 450, 720, 900][value];
      h.vehicleConfig.set('steerRotationIndex', value);
      h.vehicleConfig.set('steerRotation', deg);
      return ok(value);
    }
    case 'vehicle.showWheel': h.vehicleConfig.set('showWheel', value); return ok(value);
    case 'vehicle.showConsole': h.vehicleConfig.set('showConsole', value); return ok(value);
    case 'vehicle.side': h.vehicleConfig.set('side', value); return ok(value);
    case 'vehicle.seat': h.vehicleConfig.set('seat', value); return ok(value);
    case 'vehicle.passengerSeat': h.vehicleConfig.set('passengerSeat', value); return ok(value);
    case 'vehicle.seatAdjustment': h.vehicleConfig.set('seatAdjustment', value); return ok(value);
    case 'vehicle.seatHeight': h.vehicleConfig.set('seatHeight', value); return ok(value);

    case 'controls.input': h.vehicleConfig.set('input', value); return ok(value);
    case 'controls.autodrive': h.autodrive.set(!!value); return ok(!!value);
    case 'controls.autodriveSideIndex':
      h.vehicleConfig.set('autodriveSideIndex', value);
      h.vehicleConfig.set('autodriveSide', value - 1);
      return ok(value);
    case 'controls.cruise': {
      // Speed is internally m/s. With unit:'display' (or 'mph'/'kph') the caller
      // passes the value in the current display units and we convert using the
      // engine's own factor (Vl.conversion = m/s per display unit).
      let sp = value.speed;
      if (sp != null && value.unit && value.unit !== 'ms') {
        const conv = h.speedControl.conversion || (h.units.Units === 1 ? 1 / 3.6 : 0.44704);
        sp = Number(sp) * conv;
      } else if (sp != null) {
        sp = Number(sp);
      }
      if (value.enabled != null) h.speedControl.set('enabled', !!value.enabled);
      if (sp != null) h.speedControl.set('speed', sp);
      const conv = h.speedControl.conversion || 1;
      return ok({
        enabled: h.speedControl.value.enabled,
        speedMs: h.speedControl.value.speed,
        speedDisplay: Math.round(h.speedControl.value.speed / conv),
        unit: h.units.Units === 1 ? 'kph' : 'mph',
      });
    }
    case 'controls.headlights': h.ego.setHeadlights(!!value, true); return ok(!!value);
    case 'controls.camera': {
      // Cameras only cycle in the engine, so we pulse the CameraMode input
      // (a one-shot handled in the virtual-input patch). 'next' fires one pulse;
      // a named mode steps toward it, guided by the cameraChange event.
      const b = window.PromptDriveBridge;
      if (!b) return err('unavailable', { path });
      b.inputOverride = b.inputOverride || {};
      if (!value || value === 'next') { b.inputOverride.cameraPulse = true; return ok('next'); }
      stepCameraTo(normalizeCameraKey(value));
      return ok(normalizeCameraKey(value));
    }

    case 'graphics.viewLodIndex': h.sceneConfig.set('viewLodIndex', value); return ok(value);
    case 'graphics.detailLodIndex': h.sceneConfig.set('detailLodIndex', value); return ok(value);
    case 'graphics.renderScale': h.sceneConfig.set('renderScale', value); return ok(value);
    case 'graphics.verticalFov': h.sceneConfig.set('verticalFov', value); return ok(value);

    case 'units': h.units.set('Units', value); return ok(value);

    // GameConfig lives on the same handle as units (engine `ie`/`te`).
    case 'general.showWorm': h.units.set('ShowWorm', value); return ok(value);
    case 'general.barriers': h.units.set('Barriers', value ? 1 : 0); return ok(!!value);

    // UI-only lockdown (no engine handle needed). The live toggle does not
    // persist — bake it across reloads via static config (config.set/apply).
    case 'ui.hideMenu': {
      if (typeof window === 'undefined' || !window.PromptDriveHideMenu) return err('unavailable', { path });
      return ok(window.PromptDriveHideMenu.set(!!value, { persist: false }));
    }

    default:
      return err('unknown_key', { path });
  }
}

function setDynamic(partial) {
  const results = {};
  for (const path in partial) {
    const f = FIELD_BY_PATH[path];
    if (!f) { results[path] = err('unknown_key', { path }); continue; }
    if (f.cls === 'static') { results[path] = err('requires_apply', { applyMode: 'reload', path }); continue; }
    const v = validateField(path, partial[path]);
    if (!v.ok) { results[path] = v; continue; }
    let opts;
    if (path === 'vehicle.type') opts = { allowLiveRebuild: partial.allowLiveRebuild };
    // The engine's own setters can throw on values that pass our static schema
    // but are invalid in the current world (e.g. a weather index past the active
    // skin's list). Contain it so one bad field can't abort the whole batch.
    let r;
    try {
      r = applyDynamic(path, v.value, opts);
    } catch (e) {
      r = err('engine_rejected', { path, message: String((e && e.message) || e) });
    }
    if (r.ok && v.clamped) r.clamped = true;
    results[path] = r;
    if (r.ok && typeof window !== 'undefined' && window.PromptDriveBridge) {
      window.PromptDriveBridge.emit('applied', { path, value: r.value });
    }
  }
  return results;
}

// --- static config staging + apply ------------------------------------------
const _pending = {};
// Canonical world config staged by the world.* keys (WorldRoads.check), or
// null. Committed with WorldRoads.set on apply.
let _pendingWorld = null;

const WORLD_PATHS = ['world.kind', 'world.test', 'world.map', 'world.hand', 'world.spec'];

// The world.* keys of one config.set call describe one world: validate them
// together and stage the canonical config, replacing any world staged before.
// Every given key gets the same verdict (an error carries the world's code:
// unknown_map, kind_unavailable, unknown_test, bad_spec, ...). world.hand
// given alone changes the traffic hand of the world the next load runs (the
// staged one, else the stored one).
function stageWorld(partial, results) {
  const given = WORLD_PATHS.filter((p) => Object.prototype.hasOwnProperty.call(partial, p));
  if (!given.length) return;
  const all = (r) => { for (const p of given) results[p] = Object.assign({}, r, { path: p }); };
  const vals = {};
  for (const p of given) {
    const v = validateField(p, partial[p]);
    if (!v.ok) {
      all(err('bad_value', { message: 'world not staged: ' + p + ' is not valid' }));
      results[p] = v;
      return;
    }
    vals[p] = v.value;
  }
  const wr = worldRoads();
  if (!wr || !wr.check) { all(err('unavailable', { message: 'world layer not loaded (static/js/world.js)' })); return; }
  let input;
  if (given.indexOf('world.spec') >= 0) {
    if (given.length > 1) { all(err('bad_config', { message: 'world.spec describes the whole world; give it alone' })); return; }
    input = vals['world.spec'];
  } else if (given.length === 1 && given[0] === 'world.hand') {
    const base = _pendingWorld || wr.get() || { kind: 'rural' };
    input = Object.assign({}, base, { hand: vals['world.hand'] });
  } else {
    const kind = vals['world.kind'] != null ? vals['world.kind']
      : vals['world.test'] != null ? 'test'
        : vals['world.map'] != null ? 'map' : undefined;
    input = { kind };
    if (vals['world.test'] != null) input.test = vals['world.test'];
    if (vals['world.map'] != null) input.map = vals['world.map'];
    if (vals['world.hand'] != null) input.hand = vals['world.hand'];
  }
  const res = wr.check(input);
  if (!res.ok) { all(err(res.code || 'bad_value', { message: res.message })); return; }
  for (const p of WORLD_PATHS) delete _pending[p];
  _pendingWorld = res.value;
  const extra = { staged: true, world: res.spec };
  // Lanes staged before this world would be ignored by its lane table.
  if (res.lanes && _pending.lanes) extra.warning = 'the staged lanes are ignored: ' + res.spec + ' sets the lanes of every road node';
  for (const p of given) {
    _pending[p] = vals[p];
    results[p] = ok(vals[p], extra);
  }
}

function stageStatic(partial) {
  const results = {};
  if (partial == null || typeof partial !== 'object') return results;
  stageWorld(partial, results);
  for (const path in partial) {
    if (WORLD_PATHS.indexOf(path) >= 0) continue; // staged together above
    const f = FIELD_BY_PATH[path];
    if (!f) { results[path] = err('unknown_key', { path }); continue; }
    const v = validateField(path, partial[path]);
    if (!v.ok) { results[path] = v; continue; }
    // The next load would ignore a lane layout on a world that stamps lanes.
    if (path === 'lanes') {
      const locked = laneWorldError('stored', path);
      if (locked) { results[path] = locked; continue; }
    }
    // Season / time of day / weather desugar to skin + weatherIndex so the
    // engine's existing static stores carry them across a reload. Multiple axes
    // staged across calls merge, because currentScene() reads back _pending.
    if (path === 'scene.season' || path === 'scene.timeOfDay' || path === 'scene.weather') {
      const axis = path.split('.')[1];
      const cur = currentScene();
      const change = encodeAtmosphereChange(cur.sceneName, cur, axis, v.value);
      if (!change) { results[path] = err('unsupported_for_scene', { path, sceneName: cur.sceneName, message: axis + ' requires the ' + GRID_SCENE + ' scene' }); continue; }
      if (change.skin != null) _pending['scene.skin'] = change.skin;
      if (change.weatherIndex != null) _pending['scene.weatherIndex'] = change.weatherIndex;
      _pending[path] = v.value; // keep intent visible in pending(); commit is a no-op
      results[path] = ok(v.value, { staged: true });
      continue;
    }
    _pending[path] = v.value;
    results[path] = ok(v.value, { staged: true });
  }
  return results;
}

// Persist one staged field to the localStorage substrate. Strings are written
// raw and everything else JSON-encoded — matching how the engine's stores read
// each key back on load (VehicleConfig reads `type` raw, SceneConfig reads
// seed/sceneName raw, all JSON.parse the rest).
function commitStagedField(path, value) {
  // lanes, traffic and metric selection own their storage; delegate.
  if (path === 'lanes') {
    if (typeof window !== 'undefined' && window.LaneRoads) window.LaneRoads.set(value);
    return true;
  }
  if (path === 'traffic') {
    if (typeof window !== 'undefined' && window.RoadTraffic) {
      window.RoadTraffic.set(value);
      return true;
    }
    return false;
  }
  if (path === 'wheel') {
    if (typeof window !== 'undefined' && window.WheelControls) {
      window.WheelControls.set(value);
      return true;
    }
    return false;
  }
  if (path.indexOf('metrics.') === 0) return true; // handled by the metrics namespace directly

  // The world.* keys stage one canonical world; storing it is idempotent.
  if (WORLD_PATHS.indexOf(path) >= 0) {
    const wr = worldRoads();
    if (!wr || !_pendingWorld) return false;
    return !!wr.set(_pendingWorld).ok;
  }

  // Atmosphere axes are desugared to scene.skin + scene.weatherIndex at stage
  // time (stageStatic), which persist on their own; nothing to write here.
  if (path === 'scene.season' || path === 'scene.timeOfDay' || path === 'scene.weather') return true;

  // Autodrive on/off has no index-style store: the engine records it as the
  // *presence* of the `has-autodrive` localStorage key (see the engine's ce.set)
  // and reads `getItem("has-autodrive") !== null` at load to decide the initial
  // autopilot state. Persist it the same presence-based way so static config
  // (config.set + apply/reload) starts the sim already autodriving — matching an
  // in-game autodrive toggle, which is why it previously only worked when the
  // state was carried over from a prior session.
  if (path === 'controls.autodrive') {
    try {
      if (value) localStorage.setItem('has-autodrive', 'true');
      else localStorage.removeItem('has-autodrive');
      return true;
    } catch (_e) { return false; }
  }

  // ui.hideMenu is a DOM-overlay flag owned by hidemenu.js (its own storage
  // key/format); persist through it so a reload re-applies the lockdown.
  if (path === 'ui.hideMenu') {
    if (typeof window !== 'undefined' && window.PromptDriveHideMenu) {
      window.PromptDriveHideMenu.set(!!value, { persist: true });
      return true;
    }
    try {
      if (value) localStorage.setItem('pd-hide-menu', '1'); else localStorage.removeItem('pd-hide-menu');
      return true;
    } catch (_e) { return false; }
  }

  // The engine's real start node is its per-map saved progress
  // (`<seed>_<sceneName>_<topography>_node`, SceneConfig.loadProgress), which it
  // rewrites on every node change and resumes from on the next load. The legacy
  // `start-node` key (still written below) feeds a variable nothing reads, so
  // write the progress key for the map this config will load.
  if (path === 'scene.startNode') {
    try {
      localStorage.setItem(progressNodeKey(), String(Math.max(0, value | 0)));
    } catch (_e) { return false; }
  }

  const key = STAGE_STORAGE[path];
  if (!key) return false; // e.g. scene.dayNightCycle has no persistent store
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    const extra = extraStageWrites(path, value);
    if (extra) for (const k in extra) localStorage.setItem(k, JSON.stringify(extra[k]));
  } catch (_e) { return false; }
  return true;
}

// SceneConfig.getConfigKey() + "_node" for the scene the next load will use:
// staged values first, then what is stored, then the engine defaults.
function progressNodeKey() {
  const pick = (path, storageKey, dflt) => {
    if (_pending[path] != null) return String(_pending[path]);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw != null && raw !== '') return raw;
    } catch (_e) {}
    return dflt;
  };
  const seed = pick('scene.seed', 'seed', '');
  const sceneName = pick('scene.sceneName', 'config-scene-name', 'Hills');
  const topography = pick('scene.topography', 'config-scene-topography', 'normal');
  // Guided worlds save progress under their own key (WorldRoads seam S6). The
  // next load runs the staged world, else the stored one; rural has none.
  let world = '';
  try {
    const wr = worldRoads();
    const s = wr && wr.progressSuffix ? (_pendingWorld ? wr.progressSuffix(_pendingWorld) : wr.progressSuffix()) : '';
    if (typeof s === 'string') world = s;
  } catch (_e) {}
  return seed + '_' + sceneName + '_' + topography + world + '_node';
}

// Drop the engine's own query overrides for fields this apply commits: the
// engine prefers ?seed=, ?node= and ?topo= over localStorage, so a stale one
// would undo the staged value on the reload (and keep a bad seed stuck).
const QUERY_OVERRIDES = { 'scene.seed': 'seed', 'scene.startNode': 'node', 'scene.topography': 'topo' };
function dropQueryOverrides(applied) {
  try {
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return [];
    const url = new URL(window.location.href);
    const dropped = [];
    for (const path in QUERY_OVERRIDES) {
      const name = QUERY_OVERRIDES[path];
      if (Object.prototype.hasOwnProperty.call(applied, path) && url.searchParams.has(name)) {
        url.searchParams.delete(name);
        dropped.push(name);
      }
    }
    if (dropped.length) window.history.replaceState(window.history.state, '', url.toString());
    return dropped;
  } catch (_e) {
    return [];
  }
}

function clearStaged() {
  const cleared = Object.keys(_pending);
  for (const k of cleared) delete _pending[k];
  _pendingWorld = null;
  return ok({ cleared });
}

function applyStatic(opts) {
  const mode = (opts && opts.mode) || 'reload';

  if (mode === 'ahead') {
    // A world is read once per load: it cannot be built ahead of the car.
    if (_pendingWorld) return err('requires_apply', { applyMode: 'reload', path: 'world', message: 'a staged world applies on reload' });
    // Lane-style rebuild-ahead — only lanes support it today.
    if (_pending.lanes && typeof window !== 'undefined' && window.LaneRoads) {
      const locked = laneWorldError('active', 'lanes');
      if (locked) return locked;
      window.LaneRoads.set(_pending.lanes);
      const applied = Object.assign({}, _pending);
      for (const k in _pending) delete _pending[k];
      return ok({ mode: 'ahead', applied });
    }
    return err('unsupported_apply_mode', { mode });
  }
  if (mode !== 'reload') return err('unsupported_apply_mode', { mode });

  // Commit every staged field to localStorage; a reload re-reads them all, so no
  // live engine handle is required (static config works pre-launch).
  const applied = {};
  const skipped = {};
  for (const path in _pending) {
    if (commitStagedField(path, _pending[path])) applied[path] = _pending[path];
    else skipped[path] = 'no_persistent_store';
  }

  // Autodrive is authoritative per launch. The engine reads its startup autopilot
  // state from the *sticky* `has-autodrive` localStorage key, which an in-sim
  // autodrive toggle on a PREVIOUS run (e.g. someone driving the public web sim)
  // leaves behind. A configured (re)launch must be deterministic, so unless this
  // config explicitly enables autodrive, clear the stale key — otherwise a prior
  // autodrive run traps the next participant in autopilot with no way to drive
  // manually (the participant-lockdown UI hides the autodrive toggle). This is
  // the symmetric complement of commitStagedField, which writes the key for an
  // explicit `true` and clears it for an explicit `false`; here we also cover the
  // common case where the harness simply omits the field when autopilot is off.
  // applyStatic is only ever the API path (a normal page refresh never calls it),
  // so this never disturbs a plain web user's persisted toggle.
  if (!_pending['controls.autodrive']) {
    try { localStorage.removeItem('has-autodrive'); } catch (_e) {}
  }
  const droppedQuery = dropQueryOverrides(applied);
  if (typeof location !== 'undefined') location.reload();
  return ok({ mode: 'reload', applied, skipped }, droppedQuery.length ? { droppedQuery } : undefined);
}

// --- telemetry ---------------------------------------------------------------
function telemetryState() {
  const h = H();
  const ego = h.ego;
  const out = {
    t: (typeof performance !== 'undefined' ? performance.now() : 0) / 1000,
    speed: ego.speed,
    steerRad: ego.steer,
    heading: ego.heading,
    posX: ego.position ? ego.position.x : null,
    posY: ego.position ? ego.position.y : null,
    posZ: ego.position ? ego.position.z : null,
    onRoad: ego.onRoad,
    wrongWay: ego.wrongWay,
    headlights: ego.headlights,
    autodrive: h.autodrive.value,
    driveMode: ['AWD', 'FWD', 'RWD'][h.vehicleConfig.value.mode] || 'AWD',
    units: h.units.Units,
    vehicle: h.vehicleConfig.value.type,
  };
  // Atmosphere axes (timeOfDay/weather are null off the Hills grid).
  try {
    const s = h.sceneConfig.value;
    Object.assign(out, decodeAtmosphere(s.sceneName, s.skin, s.weatherIndex));
  } catch (_e) {}
  // Voice-agent interaction state, when the cabin feedback layer is loaded.
  try {
    if (typeof window !== 'undefined' && window.CabinFeedback) out.agent = window.CabinFeedback.agentState().state;
  } catch (_e) {}
  // Lane geometry the engine resolved, if multi-lane roads are active.
  try {
    if (typeof window !== 'undefined' && window.LaneRoads && window.LaneRoads._resolved) {
      out.lane = window.LaneRoads.applied ? window.LaneRoads.applied() : null;
    }
  } catch (_e) {}
  // Road under the car: node index, traffic hand ('left' | 'right') and the
  // node's speed limit when a guided world stamps one. On a map world also
  // the OpenStreetMap edge under the node (its id and street name), the OSM
  // node id of a junction the node crosses, and the car's WGS84 position
  // (worlds-plan.md WP15); null elsewhere. In an open world (WP21) the
  // street under the car instead of a node: its edge, name, limit in the
  // direction driven, direction, lane, lateral offset, the ground code and
  // the odometer.
  try {
    const vn = h.roadState && h.roadState.vehicleNode;
    const wro = worldRoads();
    if (wro && wro._open && wro._open()) {
      out.road = openRoad(wro, ego);
    } else if (vn) {
      const vmax = typeof vn.vmax === 'number' && isFinite(vn.vmax) && vn.vmax > 0 ? vn.vmax : null;
      const wr = worldRoads();
      const ra = wr && wr.roadAt ? wr.roadAt(vn.i) : null;
      const geo = wr && wr.toWgs84 && ego.position ? wr.toWgs84(ego.position.x, ego.position.z) : null;
      out.road = {
        node: vn.i,
        hand: wr && wr.hand ? wr.hand() : 'left',
        edge: ra ? ra.edge : null,
        name: ra ? ra.name : null,
        maxspeedKmh: vmax == null ? null : Math.round(vmax * 36) / 10,
        junction: ra && ra.junctions ? ra.junctions[0] : null,
        lat: geo ? geo.lat : null,
        lon: geo ? geo.lon : null,
      };
    }
  } catch (_e) {}
  // Traffic summary: actor count + the ego's lead vehicle (gap in metres,
  // speed m/s), when traffic is active — the basis for THW/TTC-style measures.
  try {
    if (typeof window !== 'undefined' && window.RoadTraffic && window.RoadTraffic._engineAttached) {
      const mgr = window.RoadTraffic._manager;
      out.traffic = {
        count: mgr.vehicles.length,
        lead: mgr.egoLead ? mgr.egoLead() : null,
      };
    }
  } catch (_e) {}
  return out;
}

/** The road block of an open world: the car's street from WorldRoads.open(). */
function openRoad(wr, ego) {
  const o = wr.open ? wr.open() : null;
  const c = o && o.car;
  const l = c && c.street;
  const geo = wr.toWgs84 && ego.position ? wr.toWgs84(ego.position.x, ego.position.z) : null;
  return {
    node: null,
    hand: wr.hand ? wr.hand() : 'right',
    edge: l ? l.edge : null,
    name: l ? l.name : null,
    maxspeedKmh: l && typeof l.vmaxKmh === 'number' ? l.vmaxKmh : null,
    junction: null,
    lat: geo ? geo.lat : null,
    lon: geo ? geo.lon : null,
    cls: l ? l.cls : null,
    dir: l ? l.dir : null,
    lane: l ? l.lane : null,
    lateral: l ? l.lateral : null,
    ground: c ? c.ground : null,
    odometer: c ? c.odometer : null,
  };
}

// --- world position ------------------------------------------------------------
// Where the car is along the road. The engine keeps 1 m sub-samples (ps) and
// their unit normals (ns, pointing to the driver's right) on every node; the
// nearest sample around the vehicle node, refined along its local tangent,
// gives the route coordinate s = node + t and the signed lateral offset.
function worldPosition() {
  const b = typeof window !== 'undefined' ? window.PromptDriveBridge : null;
  const h = b && b.handles;
  const si = h && h.roadState;
  const ego = h && h.ego;
  if (!si || !si.vehicleNode || !ego || !ego.position) return err('not_ready', { message: 'the car is not on the road yet (await PromptDrive.ready)' });
  const x = ego.position.x;
  const z = ego.position.z;
  const wro = worldRoads();
  if (wro && wro._open && wro._open()) return openPosition(wro, ego);
  let n = si.vehicleNode;
  for (let k = 0; k < 4 && n.prev; k++) n = n.prev;
  let best = Infinity;
  let hit = null;
  for (let k = 0; k < 10 && n; k++, n = n.next) {
    const ps = n.ps;
    const ns = n.ns;
    if (!ps || !ns || !ps.length) continue;
    for (let j = 0; j < ps.length; j++) {
      const dx = x - ps[j].x;
      const dz = z - ps[j].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; hit = { node: n, j }; }
    }
  }
  const wr = worldRoads();
  const live = wr && wr.live ? wr.live() : null;
  const active = wr ? wr.active() : null;
  const out = {
    world: active ? active.id : 'rural',
    kind: active ? active.kind : 'rural',
    hand: active && active.hand ? active.hand : 'left',
    node: si.vehicleNode.i,
    t: 0,
    s: si.vehicleNode.i,
    x,
    y: ego.position.y,
    z,
    heading: ego.heading,
    lateral: null,
    onRoad: !!ego.onRoad,
    routeEndNode: live ? live.routeEndNode : null,
    onRunout: false,
    edge: null,
    lat: null,
    lon: null,
  };
  if (hit) {
    const nd = hit.node;
    const ps = nd.ps;
    const p = ps[hit.j];
    const nrm = nd.ns[hit.j];
    // Tangent from the neighbouring samples (across the node boundary).
    const nextP = hit.j + 1 < ps.length ? ps[hit.j + 1] : (nd.next && nd.next.ps && nd.next.ps.length ? nd.next.ps[0] : null);
    const prevP = hit.j > 0 ? ps[hit.j - 1] : (nd.prev && nd.prev.ps && nd.prev.ps.length ? nd.prev.ps[nd.prev.ps.length - 1] : null);
    let along = 0;
    const a = prevP || p;
    const c = nextP || p;
    const tx = c.x - a.x;
    const tz = c.z - a.z;
    const span = Math.sqrt(tx * tx + tz * tz);
    if (span > 1e-9) {
      const step = span / ((prevP ? 1 : 0) + (nextP ? 1 : 0) || 1);
      along = ((x - p.x) * tx + (z - p.z) * tz) / span / (step > 1e-9 ? step : 1);
      along = Math.max(-0.5, Math.min(0.5, along));
    }
    const s = nd.i + (hit.j + along) / ps.length;
    out.node = Math.floor(s);
    out.t = s - out.node;
    out.s = s;
    out.lateral = (x - p.x) * nrm.x + (z - p.z) * nrm.z;
  }
  if (out.routeEndNode != null) out.onRunout = out.s >= out.routeEndNode;
  // Map worlds: the OpenStreetMap edge under the car and its WGS84 position.
  if (wr && wr.roadAt) {
    const ra = wr.roadAt(out.node);
    out.edge = ra ? ra.edge : null;
    const geo = wr.toWgs84 ? wr.toWgs84(x, z) : null;
    if (geo) {
      out.lat = geo.lat;
      out.lon = geo.lon;
    }
  }
  return ok(out);
}

/**
 * world.position() in an open world (WP21): no route coordinate; the street
 * under the car (WorldRoads.locate, the same owLocate the facade runs each
 * frame), its lateral offset (m, + to the driver's right of the street's centre
 * line), the ground code, the odometer and the WGS84 position.
 */
function openPosition(wr, ego) {
  const x = ego.position.x;
  const z = ego.position.z;
  const active = wr.active();
  const l = wr.locate ? wr.locate(x, z, ego.heading) : null;
  const o = wr.open ? wr.open() : null;
  const c = o && o.car;
  const geo = wr.toWgs84 ? wr.toWgs84(x, z) : null;
  return ok({
    world: active.id,
    kind: active.kind,
    hand: active.hand || 'right',
    node: null,
    t: null,
    s: null,
    x,
    y: ego.position.y,
    z,
    heading: ego.heading,
    lateral: l ? l.lateral : null,
    onRoad: !!ego.onRoad,
    routeEndNode: null,
    onRunout: false,
    edge: l ? l.edge : null,
    lat: geo ? geo.lat : null,
    lon: geo ? geo.lon : null,
    street: l ? { name: l.name, ref: l.ref, cls: l.cls, dir: l.dir, along: l.along, lane: l.lane, lanes: l.lanes, laneOffset: l.laneOffset, vmaxKmh: l.vmaxKmh, d: l.d, legal: l.legal } : null,
    ground: l ? l.ground : wr._openGround ? wr._openGround(x, z) : null,
    odometer: c ? c.odometer : null,
    wrongWay: c ? !!c.wrongWay : false,
    inside: c ? c.inside : null,
  });
}

function metricsSnapshot() {
  const h = H();
  if (!h.drivingMetrics) return null;
  try { return h.drivingMetrics.buildReport(); } catch (_e) { return null; }
}

// --- camera mode selection ---------------------------------------------------
// Fallback labels for the base modes; the live list comes from the vehicle's own
// camera set (Ae.cameras) so per-vehicle modes (Bonnet, Hood, interior, …) all
// appear with the engine's own names (Ol[key].name).
const CAMERA_LABELS = {
  Chase: 'Near Chase', ChaseFar: 'Far Chase', FirstPerson: 'First Person (in-cabin)',
  Bonnet: 'Bonnet', Hood: 'Hood', Debug: 'Debug',
};
function liveCameraModes() {
  const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
  const h = b && b.handles;
  if (h && h.ego && h.ego.cameras) {
    // Order matches the engine's camera cycle (Object.keys(Ae.cameras)), so the
    // array position is the modeIndex persisted to config-camera-mode.
    return Object.keys(h.ego.cameras).map((key, index) => ({
      index,
      key,
      label: (h.cameraDefs && h.cameraDefs[key] && h.cameraDefs[key].name) || CAMERA_LABELS[key] || key,
    }));
  }
  return Object.keys(CAMERA_LABELS).slice(0, 3).map((key, index) => ({ index, key, label: CAMERA_LABELS[key] }));
}
// The persisted initial camera index (also updated live as the camera cycles).
function readCameraMode() {
  try {
    const raw = localStorage.getItem('config-camera-mode');
    if (raw != null) return JSON.parse(raw);
  } catch (_e) {}
  return 0;
}
function normalizeCameraKey(v) {
  const s = String(v);
  const hit = liveCameraModes().find((m) => m.key === s || m.label === s);
  return hit ? hit.key : s;
}
// Step the camera toward `targetKey` by pulsing CameraMode, waiting for each
// `cameraChange` event before pulsing again. Bounded so it can't loop forever.
function stepCameraTo(targetKey) {
  const b = window.PromptDriveBridge;
  if (!b) return;
  b.inputOverride = b.inputOverride || {};
  let steps = 0;
  const pulse = () => {
    if (b._lastCamera === targetKey || steps >= 8) return;
    steps++;
    b.inputOverride.cameraPulse = true;
    setTimeout(pulse, 200);
  };
  pulse();
}

// --- metric selection --------------------------------------------------------
function readMetricSelection() {
  try {
    const raw = localStorage.getItem(METRICS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_e) { return {}; }
}
function writeMetricSelection(sel) {
  try { localStorage.setItem(METRICS_STORAGE_KEY, JSON.stringify(sel)); } catch (_e) {}
}
function setMetric(id, on) {
  const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
  const dm = b && b.handles && b.handles.drivingMetrics;
  if (dm) { dm.setSelected(id, on); return; }        // live: updates instance + persists
  const sel = readMetricSelection(); sel[id] = !!on; writeMetricSelection(sel); // pre-launch: persist for next load
}
function setMetricFamily(family, on) {
  const fam = METRIC_FAMILIES.find((f) => f.id === family || f.label === family);
  if (!fam) return err('unknown_key', { family });
  const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
  const dm = b && b.handles && b.handles.drivingMetrics;
  if (dm && dm.setFamilySelected) { dm.setFamilySelected(fam.id, on); return ok({ family: fam.id, on: !!on }); }
  for (const id of fam.metrics) setMetric(id, on);
  return ok({ family: fam.id, on: !!on });
}

// --- end the simulation ------------------------------------------------------
// Stop the metrics run, produce the driver-performance report + logs
// automatically, halt the sim, and announce it on the event bus.
function endSimulation(opts) {
  const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
  const h = b && b.handles;
  if (!h) return err('engine_rejected', { message: 'engine not ready' });
  const download = !opts || opts.download !== false;
  let report = null;
  if (h.drivingMetrics) {
    try { h.drivingMetrics.stopRun(); } catch (_e) {}
    try { report = h.drivingMetrics.buildReport(); } catch (_e) {}
    if (download) {
      try { h.drivingMetrics.downloadReport(); } catch (_e) {}
      try { h.drivingMetrics.downloadLogs(); } catch (_e) {}
    }
  }
  if (h.ticker && typeof h.ticker.pause === 'function') {
    try { h.ticker.pause(true); } catch (_e) {}
  }
  if (b) b.emit('ended', { report, downloaded: download && !!h.drivingMetrics });
  return ok({ ended: true, downloaded: download && !!h.drivingMetrics, report });
}

// --- the public object -------------------------------------------------------
const PromptDrive = {
  version: '1.0',
  ready: _ready,

  schema() {
    let extra = {};
    try {
      const meta = H().sceneConfig.sceneMeta;
      if (meta && meta.scenes) {
        const scenes = {};
        for (const name in meta.scenes) {
          if (SCENES.indexOf(name) < 0) continue; // e.g. Planet: assets not shipped
          scenes[name] = {
            topography: meta.scenes[name].topography,
            skins: meta.scenes[name].skins,
            skinWeathers: meta.scenes[name].skinWeathers,
          };
        }
        extra.scenes = scenes;
      }
    } catch (_e) { /* not ready yet — schema still useful */ }
    return buildSchema(extra);
  },

  get: (path) => getPath(path),

  // { engine: 'loading' | 'running' | 'error', attached, error } — answers
  // while the engine is down, so a caller can tell a stuck sim from a slow one.
  health: () => ok(engineHealth()),

  config: {
    set: (partial) => stageStatic(partial),
    pending: () => Object.assign({}, _pending),
    // Drop everything staged (including a staged world) without applying it.
    clear: () => clearStaged(),
    apply: (opts) => applyStatic(opts),
    // Bypass the "begin" splash on the next load: a static, remote-settable
    // launch option (read by autostart.js). Returns the resulting flag state.
    autostart: (enable) => {
      try {
        if (enable === false) localStorage.removeItem('pd-autostart');
        else localStorage.setItem('pd-autostart', '1');
      } catch (_e) { return err('unavailable'); }
      return ok(enable !== false);
    },
  },

  dynamic: {
    set: (partial) => setDynamic(partial),
    // Three independent atmosphere axes (Hills). Accept the canonical vocab;
    // season() also tolerates the engine's 'autumn'/'default' aliases.
    season: (name) => setDynamic({ 'scene.season': normalizeSeason(name) }),
    timeOfDay: (t) => setDynamic({ 'scene.timeOfDay': t }),
    weather: (w) => setDynamic({ 'scene.weather': w }),
    skin: (name) => setDynamic({ 'scene.skin': name }), // advanced: raw engine skin key
    cycle: (idx) => setDynamic({ 'scene.dayNightCycle': idx }),
    headlights: (on) => setDynamic({ 'controls.headlights': on }),
    autodrive: (on) => setDynamic({ 'controls.autodrive': on }),
    driveMode: (m) => setDynamic({ 'vehicle.mode': typeof m === 'string' ? ['AWD', 'FWD', 'RWD'].indexOf(m) : m }),
    camera: (mode) => setDynamic({ 'controls.camera': mode || 'next' }),
    lanes: (cfg) => setDynamic({ lanes: cfg }),
    cruise: (cfg) => setDynamic({ 'controls.cruise': cfg }),
    grip: (f) => setDynamic({ 'vehicle.gripFactor': f }),
    speed: (f) => setDynamic({ 'vehicle.speedFactor': f }),
    fov: (f) => setDynamic({ 'graphics.verticalFov': f }),
    units: (u) => setDynamic({ units: u }),
    // Participant lockdown: hide the bottom-bar menu icons + autodrive toggle.
    hideMenu: (on) => setDynamic({ 'ui.hideMenu': on }),
    // §5.4 live drive-input hook (requires the build-main virtual input patch).
    input: (signals) => {
      if (typeof window !== 'undefined' && window.PromptDriveBridge) {
        window.PromptDriveBridge.inputOverride = Object.assign(
          window.PromptDriveBridge.inputOverride || {}, signals || {});
        return ok(window.PromptDriveBridge.inputOverride);
      }
      return err('unavailable');
    },
  },

  telemetry: {
    state: () => telemetryState(),
    metrics: () => metricsSnapshot(),
    report: () => metricsSnapshot(),
  },

  // Traffic road actors (window.RoadTraffic). Static config is staged via
  // config.set({ traffic: {…} }) / applied on reload; traffic.set persists the
  // config immediately (also effective on the next reload). The stopped-vehicle
  // event is live.
  traffic: {
    get: () => (typeof window !== 'undefined' && window.RoadTraffic ? ok(window.RoadTraffic.get()) : err('unavailable')),
    set: (cfg) => {
      if (typeof window === 'undefined' || !window.RoadTraffic) return err('unavailable');
      if (cfg == null || typeof cfg !== 'object') return err('bad_value', { path: 'traffic' });
      return ok(window.RoadTraffic.set(cfg), { appliesOn: 'reload' });
    },
    state: () => (typeof window !== 'undefined' && window.RoadTraffic ? ok(window.RoadTraffic.state()) : err('unavailable')),
    spawnStopped: (opts) => (typeof window !== 'undefined' && window.RoadTraffic ? window.RoadTraffic.spawnStopped(opts) : err('unavailable')),
    clear: () => (typeof window !== 'undefined' && window.RoadTraffic ? window.RoadTraffic.clear() : err('unavailable')),
  },

  // Steering-wheel & pedal rig (window.WheelControls, src/wheel/). All calls
  // work live AND pre-launch — the subsystem owns its own persistence, and the
  // engine polls it per frame once the sim runs (input mode 2 / gamepad).
  // Calibration/capture completion is announced on the event stream
  // ('wheelCalibrated' / 'wheelBinding'), so remote callers subscribe rather
  // than long-poll.
  wheel: {
    get: () => (typeof window !== 'undefined' && window.WheelControls ? ok(window.WheelControls.get()) : err('unavailable')),
    set: (cfg) => {
      if (typeof window === 'undefined' || !window.WheelControls) return err('unavailable');
      if (cfg == null || typeof cfg !== 'object') return err('bad_value', { path: 'wheel' });
      return ok(window.WheelControls.set(cfg));
    },
    state: () => (typeof window !== 'undefined' && window.WheelControls ? ok(window.WheelControls.state()) : err('unavailable')),
    devices: () => (typeof window !== 'undefined' && window.WheelControls ? ok(window.WheelControls.devices()) : err('unavailable')),
    actions: () => (typeof window !== 'undefined' && window.WheelControls ? ok(window.WheelControls.actions()) : err('unavailable')),
    bind: (button, action) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.bind(button, action) : err('unavailable')),
    unbind: (button) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.unbind(button) : err('unavailable')),
    calibrate: (target, opts) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.calibrate(target, opts) : err('unavailable')),
    captureButton: (action, opts) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.captureButton(action, opts) : err('unavailable')),
    cancelCapture: () => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.cancelCapture() : err('unavailable')),
    resetCalibration: (target) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.resetCalibration(target) : err('unavailable')),
    // Push-to-talk on a wheel button; press/release arrives as 'pushToTalk' events.
    pushToTalk: () => (typeof window !== 'undefined' && window.WheelControls ? ok(window.WheelControls.pushToTalk()) : err('unavailable')),
    setPushToTalk: (opts) => (typeof window !== 'undefined' && window.WheelControls ? window.WheelControls.setPushToTalk(opts) : err('unavailable')),
  },

  // In-cabin center console (window.CenterConsole, src/console/): the 16:9
  // center-stack touchscreen on the dashboard (map / nav / audio / phone /
  // comfort). Live-only — the instance exists once the sim starts; every call
  // guards with err('unavailable') before that (traffic/wheel pattern). The
  // screen itself is only visible in the first-person (in-cabin) camera; the
  // API still works from any camera mode. When the console is turned off in the
  // vehicle settings ("Interior: Show center console" / vehicle.showConsole),
  // it is not rendered and every action call returns err('disabled'); only the
  // read-only state() stays available (reporting enabled:false). State changes
  // are announced on the event stream: consoleApp / consoleLayout /
  // consoleAudio / consolePhone / consoleComfort.
  console: (() => {
    const inst = () => {
      const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
      const h = b && b.handles;
      if (h && h.centerConsole) return h.centerConsole;
      const C = (typeof window !== 'undefined') ? window.CenterConsole : null;
      return (C && C.lastInstance) || null;
    };
    const app = (id) => {
      const c = inst();
      if (!c) return null;
      return c.apps && c.apps[id];
    };
    // Resolve the instance for an action, or an error: unavailable before the
    // sim starts, disabled when the vehicle toggle is off.
    const gate = () => {
      const c = inst();
      if (!c) return { err: err('unavailable') };
      if (typeof c.enabled === 'function' && !c.enabled()) {
        return { err: err('disabled', { message: 'center console is turned off (vehicle.showConsole is false)' }) };
      }
      return { c };
    };
    const call = (fn) => {
      const g = gate();
      if (g.err) return g.err;
      try { return fn(g.c); } catch (e) { return err('engine_rejected', { message: String((e && e.message) || e) }); }
    };
    const ctl = (id, fn) => {
      const g = gate();
      if (g.err) return g.err;
      const a = app(id);
      if (!a || !a.controller) return err('unavailable');
      try {
        const r = fn(a.controller);
        // Controllers that validate (e.g. comfort.set) already return result
        // objects — pass those through instead of double-wrapping them as
        // { ok:true, value:{ ok:false, … } }.
        if (r && typeof r === 'object' && typeof r.ok === 'boolean') return r;
        return ok(r);
      } catch (e) {
        return err('engine_rejected', { message: String((e && e.message) || e) });
      }
    };
    // Mutating calls that change an IVI function: snapshot the app state before
    // and after and announce it as `iviRequest`, so the cabin feedback layer can
    // show the driver what the agent changed (reads never emit).
    const SNAP = { audio: (a) => a.status(), comfort: (cf) => cf.get() };
    const req = (id, action, fn) => {
      const a = app(id);
      let before = null;
      try { if (a && a.controller) before = SNAP[id](a.controller); } catch (_e) {}
      const r = ctl(id, fn);
      if (r && r.ok) {
        let after = null;
        try { after = SNAP[id](app(id).controller); } catch (_e) {}
        try { if (window.PromptDriveBridge) window.PromptDriveBridge.emit('iviRequest', { app: id, action, before, after }); } catch (_e) {}
      }
      return r;
    };
    const finite = (v) => typeof v === 'number' && isFinite(v);
    // With a content pack loaded, contacts/media/destinations are reachable
    // only through content.tools.call (logged, same as the HMI). The legacy
    // sample-data ops that read or act on content are routed away.
    const contentOwned = (op, fn) => (...args) => {
      const vc = (typeof window !== 'undefined') ? window.VehicleContent : null;
      if (vc && vc.active) {
        return err('content_layer_active', { message: `console.${op} is disabled while a content pack is loaded; use content.tools.call` });
      }
      return fn(...args);
    };
    return {
      // Read-only: always available so callers can discover enabled:false.
      state: () => {
        const c = inst();
        if (!c) return err('unavailable');
        try { return ok(c.state()); } catch (e) { return err('engine_rejected', { message: String((e && e.message) || e) }); }
      },
      open: (id) => call((c) => c.open(id)),
      split: (primary, secondary) => call((c) => c.split(primary, secondary)),
      layout: (mode) => call((c) => (mode == null ? ok(Object.assign({}, c.layout)) : c.setLayoutMode(mode))),
      swap: () => call((c) => c.swap()),
      // Synthetic touch: u, v normalized 0..1 across the 16:9 screen.
      tap: (u, v) => (finite(u) && finite(v)
        ? call((c) => c.tap(Number(u), Number(v)))
        : err('bad_value', { message: 'u and v must be numbers in 0..1' })),
      audio: {
        play: contentOwned('audio.play', (track) => req('audio', 'play', (a) => a.play(track))),
        pause: () => req('audio', 'pause', (a) => a.pause()),
        toggle: () => req('audio', 'toggle', (a) => a.toggle()),
        next: () => req('audio', 'next', (a) => a.next()),
        prev: () => req('audio', 'prev', (a) => a.prev()),
        seek: (frac) => (finite(frac)
          ? ctl('audio', (a) => a.seek(Number(frac)))
          : err('bad_value', { message: 'seek expects a number in 0..1' })),
        volume: (v) => (finite(v)
          ? req('audio', 'volume', (a) => a.volume(Number(v)))
          : err('bad_value', { message: 'volume expects a number in 0..1' })),
        status: () => ctl('audio', (a) => a.status()),
      },
      phone: {
        contacts: contentOwned('phone.contacts', () => ctl('phone', (p) => p.contacts())),
        ring: (who) => ctl('phone', (p) => p.ring(who)),
        accept: () => ctl('phone', (p) => p.accept()),
        reject: () => ctl('phone', (p) => p.reject()),
        end: () => ctl('phone', (p) => p.end()),
        call: contentOwned('phone.call', (who) => ctl('phone', (p) => p.call(who))),
        status: () => ctl('phone', (p) => p.status()),
      },
      comfort: {
        get: () => ctl('comfort', (cf) => cf.get()),
        set: (partial) => req('comfort', 'set', (cf) => cf.set(partial)),
        reset: () => req('comfort', 'reset', (cf) => cf.reset()),
      },
    };
  })(),

  // CAR-bench-compatible vehicle state (window.VehicleState, src/vehicle/): the
  // full ContextState mirror + fixed context. Works live AND pre-launch (the
  // store is engine-independent; linked-field projection + benchmark locks attach
  // once the sim runs — WP3). VehicleState's own methods already return
  // { ok, ... } result objects, so pass those through instead of double-wrapping;
  // raw reads (get/snapshot/fixed.get) are wrapped with ok(). See
  // car-bench-compat-plan.md §4.3.
  vehicle: (() => {
    const VS = () => (typeof window !== 'undefined' ? window.VehicleState : null);
    const pass = (r) => (r && typeof r === 'object' && typeof r.ok === 'boolean') ? r : ok(r);
    return {
      get: (keys) => { const v = VS(); return v ? ok(v.get(keys)) : err('unavailable'); },
      set: (partial) => { const v = VS(); return v ? pass(v.set(partial)) : err('unavailable'); },
      snapshot: () => { const v = VS(); return v ? ok(v.snapshot()) : err('unavailable'); },
      reset: (initConfig, opts) => { const v = VS(); return v ? pass(v.reset(initConfig, opts)) : err('unavailable'); },
      benchmark: (on, opts) => { const v = VS(); return v ? pass(v.benchmark(on, opts)) : err('unavailable'); },
      // Optional ambience sync (WP3 installs VehicleState.ambience via ambience.js).
      ambience: (spec) => {
        const v = VS();
        if (!v) return err('unavailable');
        if (typeof v.ambience === 'function') return pass(v.ambience(spec));
        return err('unavailable', { message: 'ambience not installed (WP3)' });
      },
      // Display-only route metadata for the Nav card (WP-V6). Baseline just
      // stores it on VehicleState (if supported) and emits vehicleNavDisplay so
      // subscribers/consoles can react.
      navDisplay: (meta) => {
        const v = VS();
        if (!v) return err('unavailable');
        if (typeof v.navDisplay === 'function') return pass(v.navDisplay(meta));
        try { if (window.PromptDriveBridge) window.PromptDriveBridge.emit('vehicleNavDisplay', { meta: meta || null }); } catch (_e) {}
        return ok({ meta: meta || null });
      },
      fixed: {
        get: () => { const v = VS(); return v ? ok(v.fixed.get()) : err('unavailable'); },
        set: (partial) => { const v = VS(); return v ? pass(v.fixed.set(partial)) : err('unavailable'); },
      },
    };
  })(),

  // Content layer: vehicle-tools/1.0 over a frozen content pack (src/content,
  // packages/vehicle-content; window.VehicleContent). The ONLY path by which
  // an agent reads or acts on contacts, media and places. See API.md
  // "Content layer". Results keep the contract envelopes (status/candidates/
  // action_id) inside { ok, value }.
  content: (() => {
    const VC = () => (typeof window !== 'undefined' ? window.VehicleContent : null);
    const wrap = (fn) => (...args) => {
      const v = VC();
      if (!v) return err('unavailable', { message: 'content layer not loaded (static/js/content.js)' });
      try {
        const r = fn(v, ...args);
        if (r && typeof r.then === 'function') {
          return r.then((x) => (x && typeof x.ok === 'boolean' ? x : ok(x)), (e) => err('exception', { message: String((e && e.message) || e) }));
        }
        return r && typeof r === 'object' && typeof r.ok === 'boolean' ? r : ok(r);
      } catch (e) {
        return err('exception', { message: String((e && e.message) || e) });
      }
    };
    return {
      load: wrap((v, opts) => v.load(opts)),
      status: wrap((v) => v.status()),
      end: wrap((v, opts) => v.end(opts)),
      tools: {
        list: wrap((v, format) => v.tools.list(format)),
        names: wrap((v) => v.tools.names()),
        systemPrompt: wrap((v) => v.tools.systemPrompt()),
        // call(name, args, { source:'agent'|'hmi_voice', turn, call_id }) -> { ok:true, value: <contract envelope> }
        call: wrap((v, name, args, meta) => ok(v.call(name, args, meta))),
        callBatch: wrap((v, calls, meta) => ok(v.callBatch(calls, meta))),
      },
      task: {
        start: wrap((v, def) => v.task.start(def)),
        end: wrap((v, opts) => v.task.end(opts)),
        current: wrap((v) => v.task.current()),
      },
      log: {
        utterance: wrap((v, u) => v.log.utterance(u)),
        agentReply: wrap((v, r) => v.log.agentReply(r)),
        error: wrap((v, code, message) => v.log.error(code, message)),
        ack: wrap((v, batchId) => v.log.ack(batchId)),
        flush: wrap((v) => v.log.flush()),
        configure: wrap((v, opts) => v.log.configure(opts)),
        status: wrap((v) => v.log.status()),
        events: wrap((v, filter) => v.log.events(filter)),
      },
      hangUp: wrap((v) => v.hangUp()),
      stopPlayback: wrap((v) => v.stopPlayback()),
      cancelRoute: wrap((v) => v.cancelRoute()),
      map: {
        list: wrap((v) => v.map.list()),
        info: wrap((v) => v.map.info()),
        check: wrap((v, id, ver) => v.map.check(id, ver)),
        position: wrap((v) => v.map.position()),
        exportGraph: wrap((v, meta) => v.map.exportGraph(meta)),
        apply: wrap((v, id, ver) => v.map.apply(id, ver)),
      },
      signs: wrap((v) => v.signs.state()),
      cache: { prefetch: wrap((v, list) => v.cache.prefetch(list)) },
      validatePack: wrap((v, pack, opts) => v.validatePack(pack, opts)),
    };
  })(),

  // Guided worlds (window.WorldRoads, src/world/; worlds-plan.md §4.4). A world
  // is read once per load: set() stores it for the next load, apply() commits
  // anything staged and reloads (same as config.apply()). config.set with the
  // world.* keys stages one instead. Works pre-launch, except position().
  world: (() => {
    const need = (fn) => (...args) => {
      const wr = worldRoads();
      if (!wr) return err('unavailable', { message: 'world layer not loaded (static/js/world.js)' });
      try { return fn(wr, ...args); } catch (e) { return err('exception', { message: String((e && e.message) || e) }); }
    };
    const fail = (r) => err(r.code || 'bad_value', { message: r.message });
    // World <-> WGS84 needs a loaded map world (its projection origin).
    const geo = (wr) => {
      const o = wr.open ? wr.open() : null;
      if (o && o.state === 'loading') return err('not_ready', { message: 'the open world is still loading its pack' });
      if (o && o.state === 'failed') return err('no_geo', { message: 'the open world did not load (' + o.error.code + ')' });
      if (o) return null;
      const m = wr.map ? wr.map() : null;
      if (m && m.state === 'loading') return err('not_ready', { message: 'the map world is still loading its corridor' });
      if (m && m.state === 'failed') return err('no_geo', { message: 'the map world did not load (' + m.error.code + ')' });
      if (!m) return err('no_geo', { message: 'this world has no geographic reference; only map and open worlds have one' });
      return null;
    };
    const num = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
    // Accepts (a, b) or an object { lat, lon } / { x, z }.
    const pair = (a, b, ka, kb) => (a && typeof a === 'object' ? [num(a[ka]), num(a[kb])] : [num(a), num(b)]);
    return {
      get: need((wr) => ok({
        active: wr.active(),
        stored: wr.get(),
        storedSpec: wr.spec(),
        pending: _pendingWorld ? wr.spec(_pendingWorld) : null,
        error: wr.error(),
        live: wr.live(),
      })),
      set: need((wr, input) => {
        const r = wr.set(input);
        return r.ok ? ok(r.value, { spec: wr.spec(), appliesOn: 'reload' }) : fail(r);
      }),
      reset: need((wr) => ok(wr.reset().value, { spec: 'rural', appliesOn: 'reload' })),
      apply: need(() => applyStatic({ mode: 'reload' })),
      check: need((wr, input) => {
        const r = wr.check(input);
        return r.ok ? ok(r.value, { spec: r.spec, id: r.id, guided: r.guided, hand: r.hand, lanes: r.lanes, deco: r.deco }) : fail(r);
      }),
      list: need((wr) => ok(wr.list())),
      info: need((wr) => ok(Object.assign(wr.active(), {
        segments: wr.segments(),
        laneTable: wr.lanes(),
        decoTable: wr.deco(),
        terrainProfile: wr.terrain(),
        synth: wr.synth ? wr.synth() : null,
        map: wr.map ? wr.map() : null,
        open: wr.open ? wr.open() : null,
        live: wr.live(),
        error: wr.error(),
      }))),
      position: () => worldPosition(),
      // An open world's planned route (WP24): route({ waypoints, options })
      // plans from the street the car drives through the waypoints ([{ x, z } |
      // { lat, lon } | { vertex }], via points then the end) and the autopilot
      // follows it to its end (event worldDriveEnd); route(null) drops it and
      // the autopilot drives on by its own choices; route() reads the drive.
      route: need((wr, req) => {
        if (!(wr._open && wr._open())) return err('not_open', { message: 'only an open world takes a planned route' });
        if (req === undefined) {
          const o = wr.open();
          return o && o.drive ? ok(o.drive) : err('not_ready', { message: 'the open world is still loading its pack' });
        }
        let wps = null;
        let opts;
        if (req !== null) {
          if (Array.isArray(req)) wps = req;
          else if (req && typeof req === 'object' && Array.isArray(req.waypoints)) { wps = req.waypoints; opts = req.options; }
          else return err('bad_request', { message: 'route({ waypoints, options }) takes a list of waypoints, or null to drop the route' });
        }
        const r = wr.openRoute(wps, opts);
        return r.ok ? ok(r.value) : fail(r);
      }),
      // WGS84 degrees -> world metres { x, z } (y is the engine's terrain).
      toLocal: need((wr, a, b) => {
        const g = geo(wr);
        if (g) return g;
        const [lat, lon] = pair(a, b, 'lat', 'lon');
        const p = wr.toLocal(lat, lon);
        return p ? ok(p) : err('bad_value', { message: 'toLocal(lat, lon) takes degrees: finite lat within ±90, lon within ±180' });
      }),
      // World metres -> WGS84 degrees { lat, lon }.
      toWgs84: need((wr, a, b) => {
        const g = geo(wr);
        if (g) return g;
        const [x, z] = pair(a, b, 'x', 'z');
        const p = wr.toWgs84(x, z);
        return p ? ok(p) : err('bad_value', { message: 'toWgs84(x, z) takes finite world metres' });
      }),
      // The OpenStreetMap edge under road node k (default: the car's node).
      // An open world has no nodes: road() is the car's street, road({ x, z,
      // heading }) the street at any point (WorldRoads.locate).
      road: need((wr, k) => {
        const g = geo(wr);
        if (g) return g;
        if (wr._open && wr._open()) {
          if (k && typeof k === 'object') {
            const x = num(k.x);
            const z = num(k.z);
            const hd = k.heading == null ? 0 : num(k.heading);
            if (![x, z, hd].every((v) => typeof v === 'number' && isFinite(v))) return err('bad_value', { message: 'road({ x, z, heading }) takes finite world metres and radians' });
            return ok(wr.locate(x, z, hd));
          }
          if (k != null) return err('bad_value', { message: 'an open world has no road nodes; pass { x, z, heading } or nothing for the car' });
          return ok(wr.roadAt(0));
        }
        let node = k;
        if (node == null) {
          const h = typeof window !== 'undefined' && window.PromptDriveBridge ? window.PromptDriveBridge.handles : null;
          const vn = h && h.roadState && h.roadState.vehicleNode;
          if (!vn) return err('not_ready', { message: 'the car is not on the road yet; pass a node index' });
          node = vn.i;
        }
        node = num(node);
        if (!Number.isInteger(node) || node < 0) return err('bad_value', { message: 'road(k) takes a node index' });
        return ok(wr.roadAt(node));
      }),
    };
  })(),

  // Driving-metrics selection (which families/metrics are computed). Works live
  // and pre-launch (staged to localStorage the metrics subsystem reads on load).
  metrics: {
    families: () => METRIC_FAMILIES.map((f) => ({ id: f.id, label: f.label, metrics: f.metrics.slice() })),
    selection: () => {
      const b = window.PromptDriveBridge;
      const dm = b && b.handles && b.handles.drivingMetrics;
      return dm ? dm.getSelection() : readMetricSelection();
    },
    select: (id, on) => { setMetric(id, on); return ok({ id, on: !!on }); },
    selectFamily: (family, on) => setMetricFamily(family, on),
  },

  // Camera modes available to dynamic.camera() — the current vehicle's own set.
  cameraModes: () => liveCameraModes(),

  // Atmosphere vocabularies for the gridded Hills scene — the labels for the
  // scene.season / scene.timeOfDay / scene.weather enums.
  seasons: () => SEASONS.slice(),
  timesOfDay: () => TIMES_OF_DAY.slice(),
  weathers: () => WEATHERS.map((name, index) => ({ index, name })),

  // End the simulation: finalize the run, auto-download report + logs, halt.
  end: (opts) => endSimulation(opts),

  pause: () => {
    const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
    if (!b) return { ok: false, error: 'not_ready' };
    b.pause();
    return { ok: true };
  },

  resume: () => {
    const b = (typeof window !== 'undefined') ? window.PromptDriveBridge : null;
    if (!b) return { ok: false, error: 'not_ready' };
    b.resume();
    return { ok: true };
  },

  run: {
    start: () => { const h = H(); if (!h.drivingMetrics) return err('no_metrics'); h.drivingMetrics.startRun({}); return ok(true); },
    stop: () => { const h = H(); if (!h.drivingMetrics) return err('no_metrics'); h.drivingMetrics.stopRun(); return ok(true); },
    reset: () => { const h = H(); if (!h.drivingMetrics) return err('no_metrics'); h.drivingMetrics.resetRun(); return ok(true); },
    status: () => {
      const h = H();
      if (!h.drivingMetrics) return err('no_metrics');
      const m = h.drivingMetrics;
      return ok({ recording: !!m.isRecording, durationSec: m.durationSec(), samples: m.sampleCount() });
    },
    // Trigger the same downloads the metrics panel offers, from the sim's
    // document (Markdown report / JSON+CSV logs).
    downloadReport: () => { const h = H(); if (!h.drivingMetrics) return err('no_metrics'); h.drivingMetrics.downloadReport(); return ok(true); },
    downloadLogs: () => { const h = H(); if (!h.drivingMetrics) return err('no_metrics'); h.drivingMetrics.downloadLogs(); return ok(true); },
    end: (opts) => endSimulation(opts),
  },

  on: (event, fn) => window.PromptDriveBridge.on(event, fn),
  off: (event, fn) => window.PromptDriveBridge.off(event, fn),
  subscribe: (fn) => window.PromptDriveBridge.on('any', fn),

  // Dispatch a synthetic keyboard event inside the sim's document. Used by an
  // embedding parent to echo captured keys back onto the engine's input target
  // (the engine's InputHandler listens on #render-canvas / #game-main, not on
  // document, so keys that land on `body` never reach it natively).
  dispatchKey: (type, init) => {
    if (typeof window === 'undefined' || !window.document) return { ok: false };
    const doc = window.document;
    let target = doc.activeElement;
    if (!target || target === doc.body || target === doc.documentElement) {
      target = doc.getElementById('render-canvas') || doc.getElementById('game-main') || doc.body;
    }
    if (target) {
      target.dispatchEvent(new KeyboardEvent(type, init));
    }
    window.dispatchEvent(new KeyboardEvent(type, init));
    return { ok: true };
  },
};

// Keyboard capture inversion: when embedded, physical keystrokes focus into the
// sim's document but land on `body`, which the engine's InputHandler does not
// listen on. Report every trusted key event to the parent (`pd:keyEvent`); the
// parent echoes it back through the `dispatchKey` op, which targets the actual
// input elements. Synthetic echoes are ignored here via `isTrusted`, so no loop.
if (typeof window !== 'undefined' && window.document) {
  const extractKeyData = (e) => ({
    type: 'pd:keyEvent', eventType: e.type, key: e.key, code: e.code,
    keyCode: e.keyCode, which: e.which, shiftKey: e.shiftKey,
    ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat
  });

  const handleRawKey = (e) => {
    if (!e.isTrusted) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (window.parent && window.parent !== window) {
      // Prefer the explicit parentOrigin query param (survives the sim's own
      // config.apply reload); document.referrer flips to the sim's origin after
      // an internal reload, which would make postMessage silently misfire.
      const params = new URLSearchParams(window.location.search);
      const explicitOrigin = params.get('parentOrigin');
      const targetOrigin = explicitOrigin || (document.referrer ? new URL(document.referrer).origin : '*');
      window.parent.postMessage(extractKeyData(e), targetOrigin);
    }
  };

  window.document.addEventListener('keydown', handleRawKey);
  window.document.addEventListener('keyup', handleRawKey);
}

// --- engine health -------------------------------------------------------------
// The engine reports a failed load or generation only on screen ("Critical
// Error", #game-error-title) and stops; the API keeps answering. Watch for that
// screen so callers can tell and recover (config.set + config.apply).
// An uncaught error before the engine attaches can leave the page blank with
// no error screen; it is kept as loadError.
let _simError = null;
let _loadError = null;
function engineHealth() {
  const b = typeof window !== 'undefined' ? window.PromptDriveBridge : null;
  const attached = !!(b && b.attached);
  // A map world whose chain failed its check never builds a road (WP15).
  let mapError = null;
  try {
    const wr = worldRoads();
    const m = wr && wr.map ? wr.map() : null;
    if (m && m.state === 'failed') {
      mapError = { title: 'Map world not loaded', message: m.spec + ': ' + m.error.code + (m.error.file ? ' (' + m.error.file + ')' : '') + ': ' + m.error.message, world: Object.assign({ kind: 'load' }, m.error) };
    }
    // Nor does an open world whose pack failed its check (WP21).
    const o = wr && wr.open ? wr.open() : null;
    if (o && o.state === 'failed') {
      mapError = { title: 'Open world not loaded', message: o.spec + ': ' + o.error.code + (o.error.file ? ' (' + o.error.file + ')' : '') + ': ' + o.error.message, world: Object.assign({ kind: 'load' }, o.error) };
    }
  } catch (_e) {}
  const error = _simError || mapError;
  return {
    engine: error ? 'error' : attached ? 'running' : 'loading',
    attached,
    error: error ? Object.assign({}, error) : null,
    loadError: !attached && _loadError ? Object.assign({}, _loadError) : null,
  };
}
if (typeof window !== 'undefined' && window.document && typeof setInterval === 'function') {
  window.addEventListener('error', (e) => {
    try {
      if (window.PromptDriveBridge && window.PromptDriveBridge.attached) return;
      if (!_loadError) _loadError = { message: String((e && e.message) || 'error') };
    } catch (_e) {}
  });
  const simErrorWatch = setInterval(() => {
    try {
      const title = window.document.getElementById('game-error-title');
      if (!title) return;
      const msg = window.document.getElementById('game-error-message');
      _simError = {
        title: String(title.textContent || ''),
        message: msg ? String(msg.textContent || '') : '',
        at: (typeof performance !== 'undefined' ? performance.now() : 0) / 1000,
      };
      clearInterval(simErrorWatch);
      if (window.PromptDriveBridge) window.PromptDriveBridge.emit('simError', Object.assign({}, _simError));
    } catch (_e) {}
  }, 1000);
}

// World events (worlds-plan.md §4.4), subscribed at load because the engine
// generates road before it attaches. A guided world is ready once the car
// sits on its road (WorldRoads 'attach', again after a regeneration); the
// first unusable steer arrives as worldError; the car passing the last table
// node as worldRouteEnd. A map world reports each OpenStreetMap edge the car
// moves onto as worldEdge, and a corridor that fails its check as
// worldError (kind 'load'): the engine then never attaches, so health()
// reports it too.
if (typeof window !== 'undefined' && window.PromptDriveBridge && worldRoads() && worldRoads().on) {
  const wr = worldRoads();
  const b = window.PromptDriveBridge;
  wr.on('attach', (desc) => b.emit('worldReady', desc));
  wr.on('steerError', (e) => b.emit('worldError', Object.assign({
    kind: 'steer',
    code: 'bad_steer',
    message: 'unusable steer for node ' + e.node + ' (' + e.detail + '); the road continues straight',
  }, e)));
  wr.on('routeEnd', (e) => b.emit('worldRouteEnd', e));
  wr.on('edge', (e) => b.emit('worldEdge', e));
  wr.on('driveEnd', (e) => b.emit('worldDriveEnd', e));
  const loadError = (e) => b.emit('worldError', Object.assign({ kind: 'load' }, e));
  wr.on('loadError', loadError);
  // The check may have failed before this script ran.
  const m = wr.map ? wr.map() : null;
  if (m && m.state === 'failed') loadError(Object.assign({ world: wr.active().id, map: m.name }, m.error));
  const o = wr.open ? wr.open() : null;
  if (o && o.state === 'failed') loadError(Object.assign({ world: wr.active().id, pack: o.name }, o.error));
}

// Resolve `ready` and start a throttled telemetry tick once handles attach.
if (typeof window !== 'undefined' && window.PromptDriveBridge) {
  window.PromptDriveBridge.whenAttached(() => {
    _readyResolve(PromptDrive);
    // Track the live camera mode so stepCameraTo() knows when it has arrived.
    window.PromptDriveBridge.on('cameraChange', (mode) => {
      window.PromptDriveBridge._lastCamera = normalizeCameraKey(mode);
    });
    // The rural road is ready when the engine attaches; a ?world= / ?map= the
    // facade refused is reported once a client can be listening.
    const wr = worldRoads();
    if (wr && wr.on) {
      const b = window.PromptDriveBridge;
      const active = wr.active();
      if (!active.guided) b.emit('worldReady', active);
      const bootErr = wr.error();
      if (bootErr) b.emit('worldError', Object.assign({ kind: 'rejected' }, bootErr));
    }
    // ~10 Hz tick — only does work while someone is listening for 'tick'.
    setInterval(() => {
      const b = window.PromptDriveBridge;
      if (!b || !b._listeners) return;
      const hasTick = (b._listeners.tick && b._listeners.tick.length) || (b._listeners.any && b._listeners.any.length);
      if (!hasTick) return;
      try { b.emit('tick', telemetryState()); } catch (_e) {}
    }, 100);
  });
  window.PromptDrive = PromptDrive;
}


/* --- postmessage.js --- */
/**
 * Layer 2(b): postMessage bridge (plan §5.3b). When Prompt Drive is embedded in
 * an iframe, a parent app drives the same `window.PromptDrive` facade across the
 * window boundary.
 *
 * Envelope:
 *   request  { ns:'promptdrive', id, op, args }
 *   response { ns:'promptdrive', id, result }
 *   event    { ns:'promptdrive', event, payload }
 *
 * `op` is a dot-path into the facade, e.g. 'dynamic.set', 'config.apply',
 * 'telemetry.state', 'get', 'schema'. Guarded by an origin allow-list; default
 * is same-origin only. A parent extends it by posting an 'init' op with
 * { allowOrigins:[...] }, or the host sets window.PROMPTDRIVE_ALLOWED_ORIGINS.
 */

const NS = 'promptdrive';

function resolveOp(op) {
  // Walk the dot-path to a function on the facade.
  const parts = op.split('.');
  let ctx = window.PromptDrive;
  let owner = null;
  for (const p of parts) {
    if (ctx == null) return null;
    owner = ctx;
    ctx = ctx[p];
  }
  if (typeof ctx !== 'function') return null;
  return { fn: ctx, owner };
}

function startPostMessageBridge() {
  if (typeof window === 'undefined' || window.parent === window) return; // not embedded
  const sameOrigin = window.location.origin;
  let allowed = [sameOrigin];
  if (Array.isArray(window.PROMPTDRIVE_ALLOWED_ORIGINS)) {
    allowed = allowed.concat(window.PROMPTDRIVE_ALLOWED_ORIGINS);
  }

  function originOk(origin) {
    return allowed.includes('*') || allowed.includes(origin);
  }

  function post(target, msg, origin) {
    try { target.postMessage(Object.assign({ ns: NS }, msg), origin); } catch (_e) {}
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.ns !== NS || d.op == null) return;
    if (d.op === 'init') {
      if (Array.isArray(d.args && d.args[0] && d.args[0].allowOrigins)) {
        allowed = allowed.concat(d.args[0].allowOrigins);
      }
      post(e.source, { id: d.id, result: { ok: true, allowed } }, e.origin);
      return;
    }
    if (!originOk(e.origin)) {
      post(e.source, { id: d.id, result: { ok: false, error: 'origin_not_allowed', origin: e.origin } }, e.origin);
      return;
    }
    let result;
    try {
      const resolved = resolveOp(d.op);
      if (!resolved) result = { ok: false, error: 'unknown_op', op: d.op };
      else result = resolved.fn.apply(resolved.owner, d.args || []);
    } catch (err) {
      result = { ok: false, error: 'exception', message: String(err && err.message || err) };
    }
    Promise.resolve(result).then((r) => post(e.source, { id: d.id, result: r }, e.origin));
  });

  // Forward every engine event to the parent so the embedder gets the stream.
  if (window.PromptDriveBridge) {
    window.PromptDriveBridge.on('any', (event, payload) => {
      post(window.parent, { event, payload }, '*');
    });
  }

  // Announce readiness to the parent once handles attach.
  if (window.PromptDrive && window.PromptDrive.ready) {
    window.PromptDrive.ready.then(() => post(window.parent, { event: 'ready', payload: { version: '1.0' } }, '*'));
  }
}

startPostMessageBridge();


/* --- broadcast.js --- */
/**
 * Layer 2(e): cross-tab BroadcastChannel transport. Lets a *separate*
 * same-origin page (e.g. api-test.html) drive a running simulation without
 * embedding it — the sim runs normally in its own tab on localhost:3000, and a
 * console tab connects over a BroadcastChannel and issues the same facade ops.
 *
 * Channel: 'promptdrive'. Envelope:
 *   request  { ns:'promptdrive', kind:'req',   id, op, args }
 *   response { ns:'promptdrive', kind:'res',   id, result }
 *   event    { ns:'promptdrive', kind:'event', event, payload }
 *
 * This runs on the *simulation* page (where api.js is loaded). `op` is a
 * dot-path into window.PromptDrive, exactly like the postMessage bridge. The
 * console page implements the requester half. BroadcastChannel is origin-scoped
 * and never echoes to the sender, so the two tabs talk without loops.
 */
(function () {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  const NS = 'promptdrive';
  let ch;
  try { ch = new BroadcastChannel(NS); } catch (_e) { return; }

  function resolveOp(op) {
    const parts = String(op).split('.');
    let ctx = window.PromptDrive;
    let owner = null;
    for (const p of parts) {
      if (ctx == null) return null;
      owner = ctx;
      ctx = ctx[p];
    }
    if (typeof ctx !== 'function') return null;
    return { fn: ctx, owner };
  }

  ch.onmessage = (e) => {
    const d = e.data;
    if (!d || d.ns !== NS || d.kind !== 'req') return;
    let result;
    try {
      const r = resolveOp(d.op);
      if (!r) result = { ok: false, error: 'unknown_op', op: d.op };
      else result = r.fn.apply(r.owner, d.args || []);
    } catch (err) {
      result = { ok: false, error: 'exception', message: String((err && err.message) || err) };
    }
    Promise.resolve(result).then((res) => {
      try { ch.postMessage({ ns: NS, kind: 'res', id: d.id, result: res }); } catch (_e) {}
    });
  };

  // Forward every engine event to connected consoles (this 'any' listener also
  // keeps the ~10 Hz telemetry tick alive so the console gets a live feed).
  if (window.PromptDriveBridge) {
    window.PromptDriveBridge.on('any', (event, payload) => {
      try { ch.postMessage({ ns: NS, kind: 'event', event, payload }); } catch (_e) {}
    });
  }
  if (window.PromptDrive && window.PromptDrive.ready) {
    window.PromptDrive.ready.then(() => {
      try { ch.postMessage({ ns: NS, kind: 'event', event: 'ready', payload: { version: '1.0' } }); } catch (_e) {}
    });
  }
})();


/* --- socket.js --- */
/**
 * Layer 2(f): WebSocket transport. Lets an EXTERNAL process (e.g. the car-bench
 * Python harness) drive a running simulation in real time. The browser connects
 * OUT to a WebSocket server (default ws://127.0.0.1:8765) — there is still no
 * server running inside the page, matching the app's browser-only design.
 *
 * Activate by loading the sim with ?ws=<url>&wsToken=<token> (or by setting
 * localStorage 'pd-ws' / 'pd-ws-token'). Without a url the module stays inert,
 * so normal users are unaffected.
 *
 * Envelope (mirrors broadcast.js; ns:'promptdrive'):
 *   browser→server  { ns, kind:'hello', role:'sim', token, version, url }
 *   server→browser  { ns, kind:'req',   id, op, args }   op = dot-path into window.PromptDrive
 *   browser→server  { ns, kind:'res',   id, result }
 *   browser→server  { ns, kind:'event', event, payload }
 *
 * `op` resolution and result passthrough are identical to the BroadcastChannel
 * transport, so every facade capability (including vehicle.*) is reachable with
 * no extra wiring. Reconnects with exponential backoff (0.5s → 30s) forever.
 * See car-bench-compat-plan.md §4.4 / Appendix A.
 */
(function () {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  const NS = 'promptdrive';
  const MAX_BACKOFF = 30000;

  const params = (() => { try { return new URLSearchParams(window.location.search); } catch (_e) { return null; } })();
  const ls = (k) => { try { return window.localStorage.getItem(k); } catch (_e) { return null; } };
  const wsUrl = (params && params.get('ws')) || ls('pd-ws');
  if (!wsUrl) return; // inert unless explicitly pointed at a server
  const token = (params && params.get('wsToken')) || ls('pd-ws-token') || '';

  // Resolve a dot-path op into window.PromptDrive (same walk as broadcast.js).
  function resolveOp(op) {
    const parts = String(op).split('.');
    let ctx = window.PromptDrive;
    let owner = null;
    for (const p of parts) {
      if (ctx == null) return null;
      owner = ctx;
      ctx = ctx[p];
    }
    if (typeof ctx !== 'function') return null;
    return { fn: ctx, owner };
  }

  let ws = null;
  let backoff = 500;
  let unsub = null;
  let closedByUs = false;

  function send(obj) {
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(obj)); } catch (_e) {}
    }
  }

  function onEvent(event, payload) {
    send({ ns: NS, kind: 'event', event, payload });
  }

  function connect() {
    try { ws = new WebSocket(wsUrl); } catch (_e) { scheduleReconnect(); return; }

    ws.onopen = () => {
      backoff = 500;
      send({ ns: NS, kind: 'hello', role: 'sim', token, version: '1.0', url: window.location.href });
      // Forward every engine/API event to the server; subscribing to 'any' also
      // keeps the ~10 Hz telemetry tick alive (it only emits while a listener
      // exists). Re-subscribed on every (re)connect, torn down on close.
      if (window.PromptDriveBridge && !unsub) {
        unsub = window.PromptDriveBridge.on('any', onEvent);
      }
    };

    ws.onmessage = (e) => {
      let d;
      try { d = JSON.parse(e.data); } catch (_e) { return; }
      if (!d || d.ns !== NS || d.kind !== 'req') return;
      let result;
      try {
        const r = resolveOp(d.op);
        if (!r) result = { ok: false, error: 'unknown_op', op: d.op };
        else result = r.fn.apply(r.owner, Array.isArray(d.args) ? d.args : []);
      } catch (ex) {
        result = { ok: false, error: 'exception', message: String((ex && ex.message) || ex) };
      }
      // Async ops (e.g. content.load) resolve before replying, like postMessage.
      Promise.resolve(result).then(
        (r) => send({ ns: NS, kind: 'res', id: d.id, result: r }),
        (ex) => send({ ns: NS, kind: 'res', id: d.id, result: { ok: false, error: 'exception', message: String((ex && ex.message) || ex) } }),
      );
    };

    ws.onclose = () => {
      if (unsub) { try { unsub(); } catch (_e) {} unsub = null; }
      ws = null;
      if (!closedByUs) scheduleReconnect();
    };

    ws.onerror = () => { try { if (ws) ws.close(); } catch (_e) {} };
  }

  function scheduleReconnect() {
    const delay = backoff;
    backoff = Math.min(backoff * 2, MAX_BACKOFF);
    setTimeout(() => { if (!closedByUs) connect(); }, delay);
  }

  // Small introspection handle (not part of the facade; for debugging).
  window.PromptDriveSocket = {
    url: wsUrl,
    connected: () => !!(ws && ws.readyState === 1),
    close: () => { closedByUs = true; if (ws) { try { ws.close(); } catch (_e) {} } },
  };

  connect();
})();


/* --- autostart.js --- */
/**
 * Optional auto-start: bypass the "begin" splash gate so a remote/headless
 * caller (or the test console) can launch straight into a running simulation
 * from a static configuration — no manual click required.
 *
 * Enabled by either:
 *   - query param  ?autostart=1   (set when launching a fresh instance), or
 *   - localStorage 'pd-autostart' === '1'  (set by PromptDrive.config.autostart).
 *
 * Default OFF, so the normal app still shows the splash. When on, we watch for
 * the splash "begin" control (#splash-loader.splash-ready) and click it once —
 * the same React onClick path a user takes — which runs beginGame() and brings
 * up the live sim (and with it the API bridge attach).
 */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  function enabled() {
    try {
      const qs = new URLSearchParams(window.location.search);
      const q = qs.get('autostart');
      if (q === '1' || q === 'true') return true;
    } catch (_e) { /* no URLSearchParams */ }
    try {
      if (window.localStorage.getItem('pd-autostart') === '1') return true;
    } catch (_e) { /* storage unavailable */ }
    return false;
  }

  if (!enabled()) return;

  let clicked = false;
  function tryClick() {
    if (clicked) return true;
    const el = document.getElementById('splash-loader');
    // Only the "begin" state (a fresh start), not "return", and only once the
    // splash is ready for interaction.
    if (el && el.classList.contains('splash-ready') && /begin/i.test(el.textContent || '')) {
      clicked = true;
      try { el.click(); } catch (_e) {}
      return true;
    }
    return false;
  }

  // The splash mounts after the React app loads, so poll briefly until it shows.
  const iv = setInterval(() => { if (tryClick()) clearInterval(iv); }, 200);
  setTimeout(() => clearInterval(iv), 30000);

  // Expose for the bridge/test console to invoke or inspect.
  window.PromptDriveAutostart = { tryClick, enabled };
})();


/* --- hidemenu.js --- */
/**
 * Optional "participant lockdown": hide the bottom-bar menu icons (`#menu-bar` —
 * the settings / scene / config icon groups) and the centre autodrive toggle
 * (`#autodrive`) so a participant without config-change privileges cannot open
 * the settings panels or flip drive conditions mid-study.
 *
 * Exposed two ways, mirroring autostart.js:
 *   - a static launch option — persisted to localStorage 'pd-hide-menu' (or the
 *     query param ?hideMenu=1), read on load and applied before the bar mounts;
 *   - a live dynamic toggle — PromptDrive.dynamic.hideMenu(bool) / the
 *     `ui.hideMenu` field — which shows/hides it on a running sim.
 *
 * Purely a DOM-overlay concern (it touches no engine state), so it lives in the
 * API bundle rather than a build-main engine patch. It injects a <style> rule
 * rather than toggling the nodes directly, so the rule takes effect the instant
 * the React-rendered bar appears — regardless of when that is relative to load.
 * The in-cabin instrument cluster (a 3D canvas) and passive HUD read-outs are
 * left untouched, so drivers still see their speed and autodrive status.
 */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var STORAGE_KEY = 'pd-hide-menu';
  var STYLE_ID = 'pd-hide-menu-style';
  // The interactive bottom-bar chrome: the menu icon groups (#menu-bar) and the
  // centre autodrive on/off toggle (#autodrive).
  var CSS = '#menu-bar,#autodrive{display:none!important;}';

  function readFlag() {
    try {
      var qs = new URLSearchParams(window.location.search);
      var q = qs.get('hideMenu') || qs.get('hidemenu');
      if (q === '1' || q === 'true') return true;
      if (q === '0' || q === 'false') return false;
    } catch (_e) { /* no URLSearchParams */ }
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw != null) return raw === '1' || raw === 'true';
    } catch (_e) { /* storage unavailable */ }
    return false;
  }

  // Inject or remove the hide rule. Idempotent.
  function apply(on) {
    var existing = document.getElementById(STYLE_ID);
    if (on) {
      if (!existing) {
        var el = document.createElement('style');
        el.id = STYLE_ID;
        el.textContent = CSS;
        (document.head || document.documentElement).appendChild(el);
      }
    } else if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    return on;
  }

  // Apply live and (by default) remember the choice so it survives a reload.
  // Static config passes { persist: true }; a purely live dynamic toggle passes
  // { persist: false } to match the other live-only dynamic fields.
  function set(on, opts) {
    on = !!on;
    if (!opts || opts.persist !== false) {
      try {
        if (on) window.localStorage.setItem(STORAGE_KEY, '1');
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch (_e) { /* storage unavailable */ }
    }
    return apply(on);
  }

  function state() { return !!document.getElementById(STYLE_ID); }

  // Honour the persisted / query flag on load.
  if (readFlag()) apply(true);

  window.PromptDriveHideMenu = {
    set: set, apply: apply, state: state, readFlag: readFlag, STORAGE_KEY: STORAGE_KEY,
  };
})();

})();
