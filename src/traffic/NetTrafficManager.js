/**
 * Traffic on an open world's street network (worlds-plan.md WP25, Appendix
 * AD): the same contract as TrafficManager (attach, update, spawnStopped,
 * clear, state, egoLead, vehicles), so RoadTraffic, the API and the console
 * use either. The simulation is the world bundle's pure open/traffic.js,
 * reached through WorldRoads._openTraffic: each vehicle drives a line of
 * its own over the network (lanes per edge, junctions by class, then from
 * the right in right-hand traffic, left turners yielding to oncoming
 * traffic). This class owns only the meshes, spawning out of view,
 * recycling, the ego's contact response and the events.
 *
 * Positions are the engine's: x, z with heading h, forward (sin h, cos h),
 * and the ego's origin is its rear axle (Ae.position), as the simulation's.
 */

class NetTrafficManager {
  constructor(store) {
    this.store = store;
    this.h = null;
    this.assets = null;
    this.vehicles = []; // TrafficVehicle meshes, each with `sim` (the simulated vehicle)
    this.byId = new Map();
    this.rng = null;
    this.disabled = false;
    this.errorCount = 0;
    this.spawnCooldown = 0;
    this.network = true;
    this.ego = { length: 4.2, width: 1.7, centerOffset: 1.4 };
    this._scratch = null;
  }

  /** The world bundle's toolkit, or null (no world bundle). */
  static kit() {
    try {
      const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
      return wr && wr._openTraffic ? wr._openTraffic : null;
    } catch (_e) {
      return null;
    }
  }

  attach(h) {
    this.h = h;
    this.assets = new TrafficAssets(h);
    const cfg = this.store.get();
    const seed = (cfg.seed != null ? cfg.seed : h.sceneSeed || '') + ':net-traffic';
    this.seed = seed;
    try {
      this.rng = typeof window !== 'undefined' && window.alea ? new window.alea(seed) : Math.random;
    } catch (_e) {
      this.rng = Math.random;
    }
    const V = trafficResolveThree(h.THREE).Vector3;
    this._scratch = V ? new V() : null;
    this._refreshEgoBox();
  }

  _refreshEgoBox() {
    const ego = this.h && this.h.ego;
    if (!ego || !ego.wheels) return;
    const box = vehicleBox(ego);
    this.ego.length = box.length;
    this.ego.width = box.width;
    this.ego.centerOffset = box.centerOffset;
  }

  _rand() {
    return this.rng ? this.rng() : Math.random();
  }

  /** The simulation, made once the pack is ready; null before (or on a failed pack). */
  _sim() {
    const K = NetTrafficManager.kit();
    if (!K || !K.ready()) return null;
    return K.sim() || K.create(this.seed);
  }

  /** The ego for the simulation: rear axle, heading, speed and body. */
  _egoPose() {
    const e = this.h.ego;
    if (!e || !e.position || !isFinite(e.position.x) || !isFinite(e.position.z)) return null;
    return {
      x: e.position.x,
      z: e.position.z,
      h: typeof e.heading === 'number' ? e.heading : 0,
      v: typeof e.speed === 'number' ? e.speed : 0,
      length: this.ego.length,
      width: this.ego.width,
      cOff: this.ego.centerOffset,
    };
  }

  /** True when `p` ({x,y,z}) is inside the active camera's view frustum (as TrafficManager). */
  _inView(p) {
    const cam = this.h.camera;
    const v = this._scratch;
    if (!cam || !v || !cam.matrixWorldInverse || !cam.projectionMatrix) return false;
    try {
      v.set(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse);
      if (v.z > 0) return false;
      v.applyMatrix4(cam.projectionMatrix);
      return Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    } catch (_e) {
      return false;
    }
  }

  _groundY(x, fallback, z) {
    const v = this._scratch;
    try {
      if (v && this.h.world && this.h.world.getHeight) {
        v.set(x, fallback, z);
        const hgt = this.h.world.getHeight(v);
        if (isFinite(hgt)) return hgt;
      }
    } catch (_e) {}
    return fallback;
  }

  update(dt) {
    if (this.disabled || !this.h) return;
    try {
      this._update(Math.min(dt, 0.1));
      this.errorCount = 0;
    } catch (err) {
      this.errorCount++;
      if (this.errorCount > 10) {
        this.disabled = true;
        try {
          console.error('RoadTraffic (network) disabled after repeated errors', err);
        } catch (_e) {}
      }
    }
  }

  _update(dt) {
    const K = NetTrafficManager.kit();
    const sim = this._sim();
    if (!K || !sim || !this.h.ego || !this.h.ego.wheels) return;
    const cfg = this.store.get();
    this._refreshEgoBox();
    const ego = this._egoPose();
    if (!ego) return;
    const y0 = this.h.ego.position.y;
    this.spawnCooldown -= dt;
    if (cfg.enabled && this.spawnCooldown <= 0) {
      const active = this.vehicles.filter((v) => !v.event).length;
      if (active < cfg.density && this.vehicles.length < TRAFFIC_TUNING.maxVehicles) this._trySpawn(K, cfg, ego, y0);
      this.spawnCooldown = 0.25;
    }
    const fresh = K.step(dt, ego);
    // Meshes follow the simulation.
    for (const v of this.vehicles) {
      const s = v.sim;
      const ds = s.v * dt;
      v.speed = s.v;
      v.mode = s.mode;
      v.lane = s.lane + 1;
      if (v.ready) {
        v.setPose(s.x, this._groundY(s.x, y0, s.z), s.z, s.h, 0);
        v.spinWheels(ds);
      }
    }
    for (const c of fresh) this._contact(c);
    this._push(ego);
    this._recycle(K, ego);
  }

  _trySpawn(K, cfg, ego, y0) {
    // Out of view: behind the camera or off its frustum, or where a building
    // hides the point from it (fog starts beyond the recycle distance, so in
    // a town the buildings are what hide the vehicles ahead).
    const cam = this.h.camera;
    const m = cam && cam.matrixWorld && cam.matrixWorld.elements;
    const hidden = (x, z) => !this._inView({ x, y: y0 + 1, z }) || !!(m && K.occluded && K.occluded(m[12], m[14], x, z));
    const p = K.spawnPoint(ego, hidden, cfg.oncoming);
    if (!p) return null;
    return this._spawn(K, { x: p.x, z: p.z, h: p.h, lane: p.lane, cruise: cfg.speed, speed: Math.min(cfg.speed, 8) });
  }

  /** A mesh and its simulated vehicle; null when the simulation refuses the place. */
  _spawn(K, o) {
    const defs = this.h.vehicleDefs;
    const coachOk = defs.Coach && !(this.assets && this.assets.isFailed('Coach'));
    const def = this._rand() < 0.85 || !coachOk ? defs.Roadster : defs.Coach;
    const color = TRAFFIC_COLORS[Math.floor(this._rand() * TRAFFIC_COLORS.length)];
    const box = vehicleBox(def);
    const s = K.add({
      x: o.x,
      z: o.z,
      h: o.h,
      lane: o.lane,
      cruise: o.cruise,
      speed: o.speed,
      length: box.length,
      width: box.width,
      cOff: box.centerOffset,
      stopped: !!o.stopped,
      event: !!o.event,
    });
    if (!s) return null;
    const v = new TrafficVehicle(
      { id: s.id, def, lane: s.lane + 1, node: null, t: 0, speed: s.v, targetSpeed: o.cruise || 0, color, mode: s.mode, event: !!o.event },
      this.h
    );
    v.sim = s;
    v._egoContact = false;
    v.build(this.assets, this.h.world.container);
    this.vehicles.push(v);
    this.byId.set(s.id, v);
    this._emit('trafficSpawned', {
      id: v.id,
      lane: v.lane,
      mode: v.mode,
      color: '#' + color.toString(16).padStart(6, '0'),
      vehicle: def.name,
    });
    return v;
  }

  /** A fresh contact from the simulation: the engine's collision seam and the event. */
  _contact(c) {
    const v = this.byId.get(c.a);
    const rel = Math.round((c.rel || 0) * 10) / 10;
    if (c.b === 'ego') {
      const ctrl = this.h.controller;
      try {
        if (ctrl && !ctrl.collisionsDisabled) {
          ctrl.didCollide = true;
          ctrl.collisionStrength = Math.max(ctrl.collisionStrength || 0, rel / 10);
          if (ctrl.collisionPos && ctrl.collisionPos.set && v) {
            const e = this.h.ego;
            const ahead = Math.sin(e.heading) * (v.sim.x - e.position.x) + Math.cos(e.heading) * (v.sim.z - e.position.z);
            ctrl.collisionPos.set(0, 0.3, ahead > 0 ? 2 : -2);
          }
        }
      } catch (_e) {}
      this._emit('trafficCollision', { id: c.a, with: 'ego', lane: v ? v.lane : null, relativeSpeed: rel });
      return;
    }
    this._emit('trafficCollision', { id: c.a, with: c.b, lane: v ? v.lane : null, relativeSpeed: rel });
  }

  /**
   * While the ego overlaps a vehicle, its speed toward it is capped to the
   * vehicle's (with a slight bounce), as TrafficManager does along the road,
   * here along the line between the two: the ego stops against a stopped car
   * instead of driving through it.
   */
  _push(ego) {
    const ctrl = this.h.controller;
    if (!ctrl || ctrl.collisionsDisabled || !ctrl.wheels || !ctrl.wheels.children.length) return;
    for (const v of this.vehicles) {
      const s = v.sim;
      if (!s.contact || !s.contact.has(0)) continue;
      try {
        const ex = ego.x + Math.sin(ego.h) * ego.cOff;
        const ez = ego.z + Math.cos(ego.h) * ego.cOff;
        const nx0 = s.x + Math.sin(s.h) * s.cOff - ex;
        const nz0 = s.z + Math.cos(s.h) * s.cOff - ez;
        const nl = Math.hypot(nx0, nz0) || 1;
        const ax = nx0 / nl;
        const az = nz0 / nl;
        const npcAlong = s.v * (Math.sin(s.h) * ax + Math.cos(s.h) * az);
        const egoAlong = ego.v * (Math.sin(ego.h) * ax + Math.cos(ego.h) * az);
        const closing = egoAlong - npcAlong;
        if (closing <= 0) continue;
        const targetAlong = npcAlong - 0.15 * closing;
        const dtp = ctrl.pdT || 0.016;
        for (const w of ctrl.wheels.children) {
          if (!w.pPos || !w.vel || !w.worldPos) continue;
          const along = w.vel.x * ax + w.vel.z * az;
          const dAlong = targetAlong - along;
          if (dAlong >= 0) continue;
          w.pPos.x = w.worldPos.x - (w.vel.x + ax * dAlong) * dtp;
          w.pPos.z = w.worldPos.z - (w.vel.z + az * dAlong) * dtp;
        }
      } catch (_e) {}
    }
  }

  _recycle(K, ego) {
    const far = K.limits.recycle;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      const s = v.sim;
      if (v.loadFailed || Math.hypot(s.x - ego.x, s.z - ego.z) > far) {
        K.remove(s.id);
        this.byId.delete(s.id);
        v.dispose(this.h.world.container);
        this.vehicles.splice(i, 1);
      }
    }
  }

  /** Stopped-vehicle event: `distance` metres ahead along the ego's way, in lane `lane`. */
  spawnStopped(opts) {
    const K = NetTrafficManager.kit();
    if (this.disabled) return { ok: false, error: 'engine_rejected', message: 'traffic disabled after errors' };
    const failed = K && K.failed();
    if (failed) return { ok: false, error: 'engine_rejected', message: 'the open world did not load (' + failed.code + '): no traffic' };
    if (!this.h || !K || !this._sim()) return { ok: false, error: 'engine_rejected', message: 'simulation not live' };
    const o = opts || {};
    const distance = Math.max(TRAFFIC_TUNING.stoppedEventMinDist, Math.min(600, Number(o.distance) || 100));
    const lane = Math.round(Number(o.lane) || 1);
    if (lane === 0) return { ok: false, error: 'bad_value', message: 'no such lane at target position' };
    if (this.vehicles.length >= TRAFFIC_TUNING.maxVehicles) return { ok: false, error: 'bad_value', message: 'too many traffic vehicles' };
    const ego = this._egoPose();
    if (!ego) return { ok: false, error: 'engine_rejected', message: 'simulation not live' };
    const p = K.eventPose(ego.x, ego.z, ego.h, distance, lane);
    if (!p.ok) return { ok: false, error: p.error || 'bad_value', message: p.message };
    const v = this._spawn(K, { x: p.x, z: p.z, h: p.h, lane: Math.abs(lane) - 1, cruise: 0, speed: 0, stopped: true, event: true });
    if (!v) return { ok: false, error: 'bad_value', message: 'no street at target position' };
    if (v.ready) v.setPose(p.x, this._groundY(p.x, this.h.ego.position.y, p.z), p.z, p.h, 0);
    const edge = v.sim.arc >= 0 ? K.state().find((q) => q.id === v.id) : null;
    this._emit('trafficStopped', { id: v.id, distance, lane });
    return { ok: true, value: { id: v.id, distance, lane, nodeIndex: null, edge: edge ? edge.edge : null } };
  }

  clear() {
    const K = NetTrafficManager.kit();
    for (const v of this.vehicles) {
      if (K) K.remove(v.sim.id);
      v.dispose(this.h ? this.h.world.container : null);
    }
    this.vehicles.length = 0;
    this.byId.clear();
    return { ok: true, value: true };
  }

  /** The ego's lead vehicle, as TrafficManager.egoLead: { gap, speed, lane, id } or null. */
  egoLead() {
    const K = NetTrafficManager.kit();
    const sim = K ? K.sim() : null;
    const l = sim && sim.ego.lead;
    if (!l) return null;
    const v = this.byId.get(l.id);
    return { gap: Math.round(l.gap * 10) / 10, speed: Math.round(l.speed * 10) / 10, lane: v ? v.lane : null, id: l.id };
  }

  state() {
    const K = NetTrafficManager.kit();
    const st = K ? K.state() : [];
    const failed = K ? K.failed() : null;
    const out = {
      enabled: this.store.get().enabled,
      attached: !!this.h,
      network: true,
      version: K ? K.version : null,
      count: this.vehicles.length,
      vehicles: st.map((s) => ({ id: s.id, lane: s.lane, mode: s.mode, speed: s.speed, nodeIndex: null, edge: s.edge, x: s.x, z: s.z, waiting: s.waiting, event: s.event })),
    };
    if (failed) out.error = { code: failed.code, message: failed.message };
    return out;
  }

  _emit(name, payload) {
    try {
      if (typeof window !== 'undefined' && window.PromptDriveBridge) window.PromptDriveBridge.emit(name, payload);
    } catch (_e) {}
  }
}
