/**
 * Offline engine harness (plan section D, stage T2): the engine's own road
 * generator (`ul`, the midline) and heightmap (`wi`) taken from the BUILT
 * main bundle, every patch included, run in a Node VM beside the built
 * world bundle (WorldRoads). No renderer: THREE is a stub except its vector
 * classes, which repeat three.js's arithmetic, so node positions are the
 * numbers the game computes.
 *
 * createEngine({ seed, search, storage, topo, initialNode }) builds the
 * Hills heightmap the way the scene does (WR_terrain, WR_heightmap), picks
 * node 0 (WR_pose0 or the engine's own search) and initialises the midline.
 * Then:
 *
 *   load()          runs the loader to its end (the page's load stages),
 *                   then finalise(); returns { ok, steps, failures }
 *   drive(n, step)  moves the car n nodes ahead, `step` nodes per frame,
 *                   calling the midline's update() each frame as the game does
 *   nodes()         the live node list, head to tail: { i, x, y, z, a, t, w }
 *   state           { si, midline, heightmap, WR, sandbox }
 *
 * Not a test file: tests require it.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const MAIN = fs.readFileSync(path.join(repo, 'static/js/main.ca6b3355.chunk.js'), 'utf8');
const WORLD = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const ALEA = fs.readFileSync(path.join(repo, 'alea.min.js'), 'utf8');

// One slice of the main bundle, between two unique anchors (end excluded).
function slice(startAnchor, endAnchor) {
  const a = MAIN.indexOf(startAnchor);
  if (a < 0 || MAIN.indexOf(startAnchor, a + 1) >= 0) throw new Error('harness anchor not unique: ' + startAnchor);
  const b = MAIN.indexOf(endAnchor, a);
  if (b < 0) throw new Error('harness end anchor missing: ' + endAnchor);
  return MAIN.slice(a, b);
}

const ENGINE_SRC = [
  // Engine constants, lanes, the WorldRoads seams (WR_*).
  slice('  let mt = 1500;\n', '  const $t = {\n'),
  // Road state, the nearest-segment helpers (ii, used by WR_groundAt) and
  // the traffic latch the lanes read.
  slice('  const $t = {\n', '  let trafficAttached = false;'),
  // The heightmap classes.
  slice('  var ui = class {', '  var fi = i.p + "static/media/grass_summer_01'),
  // The midline generator.
  slice('  const nl = Math.floor(ft / 2);', '  class gl {'),
].join('\n');

// The Hills topographies (Ms.topography), as data.
const TOPOGRAPHY = (() => {
  const a = MAIN.indexOf('  const Ms = {');
  const t = MAIN.indexOf('    topography: {', a);
  const w = MAIN.indexOf('    weathers: {', t);
  const body = MAIN.slice(t + '    topography: '.length, w).trim().replace(/,$/, '');
  return vm.runInNewContext('(' + body + ')');
})();

// three.js vector arithmetic (r1xx), as the engine uses it.
class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vec3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  normalize() { return this.divideScalar(this.length() || 1); }
  distanceToSquared(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return dx * dx + dy * dy + dz * dz; }
  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
}
class Vec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  dot(v) { return this.x * v.x + this.y * v.y; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y); }
  normalize() { return this.divideScalar(this.length() || 1); }
}

// Anything else three.js: an object that accepts every use.
function stub() {
  const store = new Map();
  const target = function () {};
  return new Proxy(target, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'prototype') return t.prototype;
      if (!store.has(k)) store.set(k, stub());
      return store.get(k);
    },
    set(t, k, v) { store.set(k, v); return true; },
    apply() { return stub(); },
    construct() { return stub(); },
  });
}

function makeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

/** A fresh page: the world bundle and the engine's road, for one seed. */
function createEngine(opts) {
  const o = opts || {};
  const seed = o.seed == null ? 'Hanne!' : String(o.seed);
  const topoName = o.topo || 'normal';
  const storage = o.storage || makeStorage(Object.assign({ seed: seed }, o.store || {}));
  const search = o.search || '';
  const logs = { warn: [], error: [] };
  const quiet = o.verbose ? console : null;
  const sandbox = {
    console: {
      log: (...a) => quiet && quiet.log(...a),
      warn: (...a) => { logs.warn.push(a.join(' ')); if (quiet) quiet.warn(...a); },
      error: (...a) => { logs.error.push(a.join(' ')); if (quiet) quiet.error(...a); },
    },
    URL,
    URLSearchParams,
    localStorage: storage,
    location: { search: search, href: 'http://localhost:3000/' + search, reload() {} },
    history: { state: null, replaceState() {} },
    screen: { availWidth: 1920, availHeight: 1080 },
    Math,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ALEA, sandbox);
  if (!sandbox.alea && sandbox.window.alea) sandbox.alea = sandbox.window.alea;
  vm.runInContext(WORLD, sandbox);
  sandbox.__R = new Proxy({ W: Vec3, V: Vec2 }, {
    get(t, k) { if (!(k in t)) t[k] = stub(); return t[k]; },
  });
  sandbox.__stub = stub;
  sandbox.__seed = seed;
  sandbox.__topo = topoName;
  sandbox.__initialNode = o.initialNode || 0;
  const api = vm.runInContext(
    '(function () {\n' +
      '  const r = __R;\n' +
      '  const lt = { midlineHorizon: 2000, midlineFineHorizon: 110, farSize: 1000, viewDist: 2500, fwdHorizon: 300, rearHorizon: 100, nearFwdHorizon: 200, wallGenHorizon: 200, wallRenderHorizon: 200, treeRenderHorizon: 200 };\n' +
      '  const dt = { medRes: 10, nearRes: 20 };\n' +
      '  const nt = () => __stub();\n' +
      '  const Ze = __seed;\n' +
      '  const jh = { value: { topography: __topo }, initialNode: __initialNode };\n' +
      '  const Ae = null, zl = null;\n' +
      ENGINE_SRC +
      '\n  mt = lt.midlineHorizon;\n  wt = lt.midlineFineHorizon;\n' +
      '  return { ul, wi, si, bt, Vt, jh, WR_terrain, WR_heightmap, WR_pose0, WR_on, WR_get, consts: () => ({ mt, xt, vt, wt, ft, Yt, nl }) };\n' +
      '})()',
    sandbox,
    { filename: 'engine-harness-main.js' },
  );

  // The Hills scene's heightmap (seam S4), as the scene builds it.
  const topo = TOPOGRAPHY[topoName];
  const terrain = api.WR_terrain(topo, topoName);
  const heightmap = api.WR_heightmap(seed, terrain, api.wi);
  api.bt(terrain.smoothWindow);
  api.Vt(terrain.roadWidth);
  const getHeightAt = (x, z, d) => heightmap.getXZ(x, z, d);

  // Node 0: the world's pose, or the engine's own search (getOriginPose).
  function originPose(e) {
    const p = api.WR_pose0();
    if (p) return new Vec3(p.x, getHeightAt(p.x, p.z), p.z);
    const t = new sandbox.alea(seed);
    let i = 0 + e * 500;
    let s = e * 500;
    let n = getHeightAt(i, s);
    let a = getHeightAt(i + 1, s + 1);
    let q = Math.abs((a - n) / 1.414);
    let guard = 0;
    while (n < 20 || q > 0.5) {
      if (++guard > 1e6) throw new Error('origin search did not end');
      i += Math.abs(t()) * 100;
      s += Math.abs(t()) * 100;
      n = getHeightAt(i, s);
      a = getHeightAt(i + 1, s + 1);
      q = Math.abs((a - n) / 1.414);
    }
    n = getHeightAt(i, s);
    return new Vec3(i, n, s);
  }

  const si = api.si;
  const midline = new api.ul();
  midline.initialise(seed, heightmap, originPose(0));

  // The load stages (buildMidline): loader() until it reports 1, retrying
  // from a new origin on failure as the engine does.
  function load(maxSteps) {
    const cap = maxSteps || 2e6;
    let attempts = 0;
    let steps = 0;
    for (;;) {
      if (++steps > cap) return { ok: false, steps: steps, attempts: attempts, reason: 'steps' };
      const prog = midline.loader();
      if (prog === undefined || prog >= 1) break;
      if (prog < 0) {
        attempts++;
        if (attempts >= 25 || (api.jh.initialNode === 0 && attempts >= 4)) return { ok: false, steps: steps, attempts: attempts, reason: 'attempts' };
        midline.initialise(seed, heightmap, originPose(attempts));
      }
    }
    midline.finalise();
    return { ok: true, steps: steps, attempts: attempts };
  }

  // The car moves `n` nodes, one every `perNode` frames (20: about 30 m/s at
  // 60 fps); the midline updates every frame, as in the game.
  function drive(n, perNode) {
    const k = perNode || 20;
    let moved = 0;
    let frames = 0;
    while (moved < n) {
      if (frames % k === 0 && si.vehicleNode.next) {
        si.vehicleNode = si.vehicleNode.next;
        si.vehicleIndex = si.vehicleNode.i;
        si.vehicleIndexDidChange = true;
        moved++;
      }
      midline.update();
      frames++;
      if (frames > n * k * 4 + 1000) throw new Error('drive stalled at node ' + si.vehicleIndex);
    }
    return { frames: frames, vehicle: si.vehicleIndex, tail: si.tail.i };
  }

  function nodes() {
    const out = [];
    for (let n = si.head; n; n = n.next) out.push({ i: n.i, x: n.p.x, y: n.p.y, z: n.p.z, a: n.a, t: n.t, w: n.w, bridge: !!n.bridge });
    return out;
  }

  return {
    load: load,
    drive: drive,
    nodes: nodes,
    consts: api.consts,
    logs: logs,
    topography: TOPOGRAPHY,
    state: { si: si, midline: midline, heightmap: heightmap, terrain: terrain, WR: sandbox.WorldRoads, sandbox: sandbox, api: api },
  };
}

module.exports = { createEngine, makeStorage, TOPOGRAPHY, Vec3, Vec2 };
