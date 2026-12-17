/**
 * The world domain of the integration API (worlds-plan.md WP7), tested against
 * the BUILT bundles static/js/world.js + static/js/api.js loaded into one VM
 * context, as index.html loads them. No engine: handles are faked where a call
 * needs them. Sharing the storage object between loads simulates a reload.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const WORLD = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const API = fs.readFileSync(path.join(repo, 'static/js/api.js'), 'utf8');

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

function load(opts) {
  const o = opts || {};
  const storage = o.storage || makeStorage();
  let reloads = 0;
  const search = o.search || '';
  const location = { search, href: 'http://localhost:3000/' + search, origin: 'http://localhost:3000', reload: () => { reloads += 1; } };
  const history = {
    state: null,
    replaceState: (_s, _t, url) => {
      location.href = String(url);
      location.search = new URL(location.href).search;
    },
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    URL,
    URLSearchParams,
    localStorage: storage,
    location,
    history,
    // The API starts a 10 Hz telemetry tick once the engine attaches.
    setInterval: () => 0,
    setTimeout: () => 0,
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(WORLD, sandbox);
  vm.runInContext(API, sandbox);
  const events = [];
  sandbox.PromptDriveBridge.on('any', (event, payload) => events.push([event, host(payload)]));
  return { PD: sandbox.PromptDrive, WR: sandbox.WorldRoads, bridge: sandbox.PromptDriveBridge, storage, location, events, reloads: () => reloads };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

test('config.set stages a world from world.* keys and apply stores it', () => {
  const page = load({ search: '?seed=old&world=test:turns&autostart=1' });
  const r = host(page.PD.config.set({ 'world.test': 'basic', 'scene.seed': 'b4e6eba7', 'scene.startNode': 7 }));
  assert.deepEqual(r['world.test'], { ok: true, value: 'basic', staged: true, world: 'test:basic' });
  assert.equal(r['scene.seed'].ok, true);
  assert.equal(page.WR.spec(), 'test:turns', 'staging stores nothing');
  assert.deepEqual(host(page.PD.config.pending()), { 'world.test': 'basic', 'scene.seed': 'b4e6eba7', 'scene.startNode': 7 });
  const a = host(page.PD.config.apply());
  assert.equal(a.ok, true);
  assert.deepEqual(a.droppedQuery, ['seed']);
  assert.equal(page.reloads(), 1);
  assert.deepEqual(JSON.parse(page.storage.getItem('pd-world-config')), { kind: 'test', test: 'basic' });
  assert.equal(page.storage.getItem('seed'), 'b4e6eba7');
  // The start node lands on the progress key of the world the reload runs.
  assert.equal(page.storage.getItem('b4e6eba7_Hills_normal_world-test-basic_node'), '7');
  assert.equal(page.location.search, '?autostart=1', '?seed= and ?world= no longer override the reload');
  const next = load({ storage: page.storage, search: page.location.search });
  assert.equal(next.WR.active().id, 'test:basic');
  assert.equal(next.WR._on(), true);
});

test('world.kind alone, world.spec alone, and the rural road', () => {
  const page = load();
  assert.equal(page.PD.config.set({ 'world.kind': 'test', 'world.test': 'lanes' })['world.kind'].world, 'test:lanes');
  assert.equal(page.PD.config.set({ 'world.spec': 'test:seg:10x0,5x0.25' })['world.spec'].world, 'test:seg:10x0,5x0.25');
  assert.deepEqual(Object.keys(host(page.PD.config.pending())), ['world.spec'], 'a later world replaces the staged one');
  assert.equal(page.PD.config.set({ 'world.kind': 'rural' })['world.kind'].world, 'rural');
});

test('world errors come back at stage time with the world code', () => {
  const page = load();
  const one = (partial) => host(page.PD.config.set(partial));
  let r = one({ 'world.kind': 'test', 'world.test': 'nope' });
  assert.equal(r['world.test'].ok, false);
  assert.equal(r['world.test'].path, 'world.test');
  assert.equal(r['world.kind'].error, 'unknown_test', 'every given key carries the verdict');
  assert.equal(r['world.test'].error, 'unknown_test');
  assert.equal(one({ 'world.kind': 'highway', 'world.test': 'basic' })['world.test'].error, 'bad_config', 'the highway takes no table');
  assert.equal(one({ 'world.kind': 'suburban', 'world.test': 'basic' })['world.test'].error, 'bad_config', 'nor does the suburb');
  assert.equal(one({ 'world.kind': 'urban', 'world.test': 'basic' })['world.kind'].error, 'bad_config', 'nor does the city');
  assert.equal(one({ 'world.kind': 'boat' })['world.kind'].error, 'bad_value', 'not in the enum');
  assert.equal(one({ 'world.test': 'nope' })['world.test'].error, 'unknown_test');
  assert.equal(one({ 'world.kind': 'test' })['world.kind'].error, 'bad_config');
  assert.equal(one({ 'world.kind': 'rural', 'world.test': 'basic' })['world.test'].error, 'bad_config');
  r = one({ 'world.spec': 'test:basic', 'world.kind': 'test' });
  assert.equal(r['world.spec'].error, 'bad_config');
  assert.equal(one({ 'world.spec': 'test:seg:abc' })['world.spec'].error, 'bad_spec');
  assert.equal(one({ 'world.spec': null })['world.spec'].error, 'bad_value');
  assert.deepEqual(host(page.PD.config.pending()), {}, 'nothing staged by a rejected world');
  // Other keys of the same call are staged on their own merit.
  r = one({ 'world.kind': 'urban', 'world.test': 'basic', units: 1 });
  assert.equal(r.units.ok, true);
  assert.deepEqual(host(page.PD.config.pending()), { units: 1 });
});

test('a bad seed is refused at stage time', () => {
  const page = load();
  for (const seed of ['', 'a b', 'a?b', 'tab\there', null, { s: 1 }]) {
    const r = host(page.PD.config.set({ 'scene.seed': seed }))['scene.seed'];
    assert.equal(r.ok, false, JSON.stringify(seed));
    assert.equal(r.error, 'bad_value');
  }
  assert.equal(page.PD.config.set({ 'scene.seed': 'b4e6eba7' })['scene.seed'].ok, true);
  assert.equal(page.PD.config.set({ 'scene.seed': 12345 })['scene.seed'].value, '12345');
});

test('lanes are refused against a staged lane-stamping world, and the reverse warns', () => {
  const page = load();
  page.PD.config.set({ 'world.test': 'lanes' });
  const r = host(page.PD.config.set({ lanes: { forward: 2, backward: 1 } })).lanes;
  assert.equal(r.error, 'world_controlled');
  assert.equal(r.world, 'test:lanes');
  page.PD.config.clear();
  assert.equal(page.PD.config.set({ lanes: { forward: 2, backward: 1 } }).lanes.ok, true);
  const w = host(page.PD.config.set({ 'world.test': 'deco' }))['world.test'];
  assert.equal(w.ok, true);
  assert.match(w.warning, /ignored/);
  assert.equal(page.PD.config.apply({ mode: 'ahead' }).error, 'requires_apply');
});

test('config.clear drops a staged world', () => {
  const page = load();
  page.PD.config.set({ 'world.test': 'basic', units: 0 });
  assert.deepEqual(host(page.PD.config.clear()), { ok: true, value: { cleared: ['world.test', 'units'] } });
  assert.deepEqual(host(page.PD.config.pending()), {});
  page.PD.config.apply();
  assert.equal(page.storage.getItem('pd-world-config'), null, 'nothing stored');
});

test('PromptDrive.world works before the engine attaches', () => {
  const page = load({ search: '?world=test:nope' });
  const g = host(page.PD.world.get());
  assert.equal(g.ok, true);
  assert.equal(g.value.active.id, 'rural');
  assert.equal(g.value.storedSpec, 'rural');
  assert.equal(g.value.pending, null);
  assert.equal(g.value.error.code, 'unknown_test');
  assert.equal(host(page.PD.world.check('test:basic')).value.kind, 'test');
  assert.equal(host(page.PD.world.check('map:x@1')).error, 'unknown_kind');
  assert.equal(host(page.PD.world.list()).value.maps, undefined, 'no map worlds in this build');
  const s = host(page.PD.world.set('test:turns'));
  assert.deepEqual(s, { ok: true, value: { kind: 'test', test: 'turns' }, spec: 'test:turns', appliesOn: 'reload' });
  assert.equal(page.location.search, '', '?world= dropped');
  assert.equal(host(page.PD.world.set('urban:x')).error, 'bad_spec');
  page.PD.config.set({ 'world.test': 'lanes' });
  assert.equal(host(page.PD.world.get()).value.pending, 'test:lanes');
  assert.equal(page.PD.world.position().error, 'not_ready');
  assert.equal(host(page.PD.world.reset()).value.kind, 'rural');
  page.PD.world.apply();
  assert.equal(page.reloads(), 1);
  assert.equal(page.storage.getItem('pd-world-config'), JSON.stringify({ kind: 'test', test: 'lanes' }), 'apply commits the staged world');
});

// A straight road along +x: node i starts at x = 10 i, ten 1 m samples, the
// normal (driver's right) is +z. vmax on node 5.
function fakeRoad() {
  const nodes = [];
  for (let i = 0; i < 20; i++) {
    const ps = [];
    const ns = [];
    for (let j = 0; j < 10; j++) {
      ps.push({ x: i * 10 + j, y: 0, z: 0 });
      ns.push({ x: 0, y: 0, z: 1 });
    }
    nodes.push({ i, p: ps[0], ps, ns, prev: null, next: null });
  }
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].prev = nodes[i - 1] || null;
    nodes[i].next = nodes[i + 1] || null;
  }
  nodes[5].vmax = 13.9;
  return { head: nodes[0], vehicleNode: nodes[5], vehicleIndex: 5, nodes };
}

function fakeHandles(road, pos) {
  return {
    roadState: road,
    ego: { position: pos, heading: 0.1, speed: 12, steer: 0, onRoad: true, wrongWay: false, headlights: false },
    autodrive: { value: false },
    vehicleConfig: { value: { mode: 0, type: 'Roadster' } },
    sceneConfig: { value: { sceneName: 'Hills', skin: 'default', weatherIndex: 4 } },
    units: { Units: 1 },
  };
}

test('world.position() gives the route coordinate and signed lateral offset', () => {
  const page = load({ search: '?world=test:basic' });
  const road = fakeRoad();
  page.bridge.attach(fakeHandles(road, { x: 53.4, y: 0.2, z: 1.2 }));
  const p = host(page.PD.world.position());
  assert.equal(p.ok, true);
  assert.equal(p.value.world, 'test:basic');
  assert.equal(p.value.node, 5);
  assert.ok(Math.abs(p.value.s - 5.34) < 1e-9, String(p.value.s));
  assert.ok(Math.abs(p.value.t - 0.34) < 1e-9);
  assert.ok(Math.abs(p.value.lateral - 1.2) < 1e-9, 'positive = driver\'s right');
  assert.equal(p.value.routeEndNode, 162);
  assert.equal(p.value.onRunout, false);
  // Left of the centreline, across a node boundary.
  page.bridge.handles.ego.position = { x: 59.8, y: 0, z: -0.7 };
  const q = host(page.PD.world.position()).value;
  assert.ok(Math.abs(q.s - 5.98) < 1e-9, String(q.s));
  assert.ok(Math.abs(q.lateral + 0.7) < 1e-9);
  // Telemetry carries the road under the car with its speed limit.
  const t = host(page.PD.telemetry.state());
  assert.deepEqual(t.road, { node: 5, hand: 'left', maxspeedKmh: 50 });
  assert.equal(p.value.hand, 'left');
  road.vehicleNode = road.nodes[6];
  assert.equal(host(page.PD.telemetry.state()).road.maxspeedKmh, null);
});

test('world events: ready, steer error, route end; rural is ready on attach', () => {
  const guided = load({ search: '?world=test:basic' });
  const road = fakeRoad();
  guided.bridge.attach(fakeHandles(road, { x: 50, y: 0, z: 0 }));
  assert.equal(guided.events.filter((e) => e[0] === 'worldReady').length, 0, 'a guided world waits for the car');
  guided.WR._engineAttach({ roadState: road });
  guided.WR._engineSteerError(41, NaN);
  road.vehicleIndex = 162;
  guided.WR._engineUpdate(0.016);
  const names = guided.events.map((e) => e[0]).filter((n) => /^world/.test(n));
  assert.deepEqual(names, ['worldReady', 'worldError', 'worldRouteEnd']);
  const ready = guided.events.find((e) => e[0] === 'worldReady')[1];
  assert.equal(ready.id, 'test:basic');
  const err = guided.events.find((e) => e[0] === 'worldError')[1];
  assert.equal(err.kind, 'steer');
  assert.equal(err.code, 'bad_steer');
  assert.equal(err.node, 42);
  assert.deepEqual(guided.events.find((e) => e[0] === 'worldRouteEnd')[1], { world: 'test:basic', node: 162, routeEndNode: 162 });

  const rural = load({ search: '?world=boat' });
  rural.bridge.attach(fakeHandles(fakeRoad(), { x: 50, y: 0, z: 0 }));
  const evs = rural.events.filter((e) => /^world/.test(e[0]));
  assert.deepEqual(evs.map((e) => e[0]), ['worldReady', 'worldError']);
  assert.equal(evs[0][1].id, 'rural');
  assert.equal(evs[1][1].kind, 'rejected');
  assert.equal(evs[1][1].code, 'unknown_kind');
});

test('get() reports the world domain', () => {
  const page = load({ search: '?world=test:basic' });
  const h = fakeHandles(fakeRoad(), { x: 50, y: 0, z: 0 });
  Object.assign(h, {
    vehicleConfig: { value: { mode: 0, type: 'Roadster' } },
    sceneConfig: { value: { sceneName: 'Hills', skin: 'default', weatherIndex: 4, seed: 'b4e6eba7' }, initialNode: 0 },
    speedControl: { value: { enabled: false, speed: 0 } },
    dayNight: { value: 0 },
    units: { Units: 1, ShowWorm: 0, Barriers: 1 },
  });
  page.bridge.attach(h);
  page.PD.config.set({ 'world.test': 'turns' });
  const w = host(page.PD.get('world'));
  assert.equal(w.active.id, 'test:basic');
  assert.equal(w.stored, 'test:basic');
  assert.equal(w.pending, 'test:turns');
});

test('journeys: world.journey stages one, world.journey() describes it, worldLeg fires at boundaries', () => {
  const page = load();
  const r = host(page.PD.config.set({ 'world.journey': 'rural@3km>suburban@2km>urban' }));
  assert.deepEqual(r['world.journey'], { ok: true, value: 'rural@3km>suburban@2km>urban', staged: true, world: 'journey:rural@3km>suburban@2km>urban' });
  const both = host(page.PD.config.set({ 'world.kind': 'journey', 'world.journey': 'country@2km>highway', 'world.hand': 'right' }));
  assert.equal(both['world.kind'].world, 'journey:country@2km>highway;hand:right');
  const bad = host(page.PD.config.set({ 'world.journey': 'rural@1km>urban' }));
  assert.equal(bad['world.journey'].ok, false);
  assert.equal(bad['world.journey'].error, 'bad_spec');
  const none = host(page.PD.config.set({ 'world.kind': 'journey' }));
  assert.equal(none['world.kind'].ok, false);
  assert.equal(host(page.PD.world.journey()).value, null, 'no journey on the rural road');

  const storage = makeStorage();
  storage.setItem('seed', '3b2f86cd');
  const j = load({ storage, search: '?world=' + encodeURIComponent('journey:country@2km>suburban@1500m>urban') });
  const road = fakeRoad();
  j.bridge.attach(fakeHandles(road, { x: 0, y: 0, z: 0 }));
  j.WR._engineBegin({ seed: '3b2f86cd', initial: 0 });
  j.WR._engineAttach({ roadState: road });
  const desc = host(j.PD.world.journey()).value;
  assert.deepEqual(desc.legs.map((l) => l.kind), ['country', 'suburban', 'urban']);
  // Every journey runs the runtime (a live edit may add a rural leg): one guided stretch.
  assert.deepEqual(desc.runtime.segments.map((g) => [g.mode, g.k0, g.p0]), [['guided', 0, 0]]);
  road.vehicleIndex = 3;
  j.WR._engineUpdate(0.016);
  road.vehicleIndex = desc.legs[1].node0 + 2;
  j.WR._engineUpdate(0.016);
  const legs = j.events.filter((e) => e[0] === 'worldLeg').map((e) => e[1]);
  assert.deepEqual(legs.map((l) => [l.index, l.kind, l.from]), [[0, 'country', null], [1, 'suburban', 0]]);
  assert.deepEqual(host(j.WR.journeyLeg()), { index: 1, kind: 'suburban', level: 'normal' });
});
