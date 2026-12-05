/**
 * Public facade for AI traffic road actors, exposed as `window.RoadTraffic`.
 * The game engine hands it live handles once the world exists and ticks it
 * every rendered frame; this module owns the researcher's intent (config +
 * persistence + settings UI) and the traffic manager owns all actor state.
 *
 * API:
 *   RoadTraffic.get()             -> { enabled, density, speed, oncoming, seed }
 *   RoadTraffic.set(partial)      -> merges, validates, persists (static: takes
 *                                    effect for vehicles spawned from now on;
 *                                    enabling traffic needs a reload so the
 *                                    ego line is lane-centred from the start)
 *   RoadTraffic.spawnStopped(o)   -> dynamic event: stationary vehicle o.distance
 *                                    metres ahead in lane o.lane (plan §8)
 *   RoadTraffic.clear()           -> remove all traffic vehicles
 *   RoadTraffic.state()           -> live actor list (id, lane, mode, speed)
 *   RoadTraffic.subscribe(fn)     -> fn(cfg) on config change; returns unsubscribe
 *   RoadTraffic.defaults/limits/colors
 *
 * Engine-facing seam (called by the patched main bundle, not by users):
 *   RoadTraffic._engineAttach(handles)   once, when the world is live
 *   RoadTraffic._engineUpdate(dt)        every rendered frame
 *
 * In an open world (WorldRoads._open(), worlds-plan WP25) the network
 * manager drives the pack's streets instead of the engine's road; it is
 * chosen once, at attach, and `_manager` names whichever is active.
 */

const trafficStore = new TrafficStore();
const trafficRoadManager = new TrafficManager(trafficStore);
const trafficNetManager = typeof NetTrafficManager !== 'undefined' ? new NetTrafficManager(trafficStore) : null;
let trafficManager = trafficRoadManager;

/** Whether this page drives an open world (constant for a page). */
function trafficOpenWorld() {
  try {
    const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
    return !!(wr && typeof wr._open === 'function' && wr._open() && wr._openTraffic);
  } catch (_e) {
    return false;
  }
}
const trafficPanel =
  typeof document !== 'undefined' && typeof TrafficPanel !== 'undefined'
    ? new TrafficPanel(trafficStore, () => RoadTraffic)
    : null;

const RoadTraffic = {
  get: () => trafficStore.get(),
  set: (partial) => trafficStore.set(partial),
  subscribe: (fn) => trafficStore.subscribe(fn),
  defaults: Object.assign({}, TRAFFIC_DEFAULTS),
  limits: TRAFFIC_LIMITS,
  colors: TRAFFIC_COLORS.slice(),
  tuning: TRAFFIC_TUNING,

  spawnStopped: (opts) => trafficManager.spawnStopped(opts),
  clear: () => trafficManager.clear(),
  state: () => trafficManager.state(),

  // --- engine seam ---
  _engineAttached: false,
  _engineAttach(handles) {
    if (trafficNetManager && trafficOpenWorld()) trafficManager = trafficNetManager;
    trafficManager.attach(handles);
    this._engineAttached = true;
  },
  _engineUpdate(dt) {
    trafficManager.update(dt);
  },
  get _manager() {
    return trafficManager;
  },
  _panel: trafficPanel,
};

if (typeof window !== 'undefined') {
  window.RoadTraffic = RoadTraffic;
}
