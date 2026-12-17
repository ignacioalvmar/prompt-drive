/**
 * Traffic hand (worlds-plan.md WP11): right-hand guided worlds in the
 * WorldRoads facade and the integration API, tested against the BUILT bundles
 * static/js/world.js + static/js/api.js loaded into one VM context, as
 * index.html loads them. Sharing the storage object between loads simulates a
 * reload.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const WORLD = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const API = fs.readFileSync(path.join(repo, 'static/js/api.js'), 'utf8');

function makeStorage(init) {
  const m = new Map(Object.entries(init || {}));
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
  const warnings = [];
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
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => warnings.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: storage,
    location,
    history,
    setInterval: () => 0,
    setTimeout: () => 0,
    addEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(WORLD, sandbox);
  if (o.api !== false) vm.runInContext(API, sandbox);
  return { PD: sandbox.PromptDrive, WR: sandbox.WorldRoads, storage, location, warnings, reloads: () => reloads };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

test('a spec takes ;hand:right last; left is the default and leaves the spec alone', () => {
  const { WR } = load({ api: false });
  const cases = [
    ['highway;hand:right', { kind: 'highway', hand: 'right' }, 'highway;hand:right', 'highway/rh'],
    ['highway; HAND:Right ', { kind: 'highway', hand: 'right' }, 'highway;hand:right', 'highway/rh'],
    ['highway;hand:left', { kind: 'highway' }, 'highway', 'highway'],
    ['test:lanes;hand:right', { kind: 'test', test: 'lanes', hand: 'right' }, 'test:lanes;hand:right', 'test:lanes/rh'],
  ];
  for (const [spec, value, canonical, id] of cases) {
    const r = host(WR.check(spec));
    assert.equal(r.ok, true, spec + ': ' + r.message);
    assert.deepEqual(r.value, value, spec);
    assert.equal(r.spec, canonical, spec);
    assert.equal(r.id, id, spec);
    assert.equal(r.hand, value.hand || 'left', spec);
    // The canonical spec reads back to the same world.
    assert.deepEqual(host(WR.check(r.spec)).value, value, spec + ' round trip');
  }
  const custom = host(WR.check('test:seg:300x0;lanes:300x2+1;hand:right'));
  assert.equal(custom.ok, true, custom.message);
  assert.equal(custom.value.hand, 'right');
  assert.equal(custom.spec, 'test:seg:300x0;lanes:300x2+1;hand:right');
  const customLeft = host(WR.check('test:seg:300x0;lanes:300x2+1'));
  assert.equal(custom.id, customLeft.id + '/rh', 'a right-hand world never shares an id');
  assert.notEqual(custom.suffix, customLeft.suffix, '... nor saved progress');
  // Config objects take it too.
  assert.equal(host(WR.check({ kind: 'highway', hand: 'right' })).spec, 'highway;hand:right');
  assert.equal(host(WR.check({ kind: 'test', test: 'basic', hand: 'left' })).spec, 'test:basic');
});

test('bad hands are refused with a code; the rural road takes none', () => {
  const { WR } = load({ api: false });
  const code = (input) => host(WR.check(input)).code;
  assert.equal(code('highway;hand:up'), 'bad_spec');
  assert.equal(code('highway;hand:'), 'bad_spec');
  assert.equal(code('highway;hand:right;hand:right'), 'bad_spec');
  assert.equal(code('test:seg:300x0;hand:right;lanes:300x1+1'), 'bad_spec', 'hand comes last');
  assert.equal(code({ kind: 'highway', hand: 'middle' }), 'bad_config');
  assert.equal(code({ kind: 'highway', hand: -1 }), 'bad_config');
  assert.equal(code('rural;hand:right'), 'bad_config');
  assert.match(host(WR.check({ kind: 'rural', hand: 'right' })).message, /left-hand traffic/);
  assert.equal(code({ kind: 'rural', hand: 'left' }), undefined, 'rural is left-hand already');
  assert.equal(code({ kind: 'journey', journey: 'rural@3km>urban', hand: 'up' }), 'bad_config');
  assert.deepEqual(host(WR.list()).hands, ['left', 'right']);
});

test('?world=highway;hand:right runs the highway mirrored and keeps its own progress', () => {
  const storage = makeStorage({ seed: '3b2f86cd' });
  const { WR, warnings } = load({ api: false, search: '?world=highway;hand:right', storage });
  assert.deepEqual(warnings, []);
  assert.deepEqual(JSON.parse(storage.getItem('pd-world-config')), { kind: 'highway', hand: 'right' });
  const a = host(WR.active());
  assert.equal(a.id, 'highway/rh');
  assert.equal(a.hand, 'right');
  assert.equal(a.spec, 'highway;hand:right');
  assert.match(a.label, /right-hand traffic/);
  assert.equal(a.suffix, '_world-highway-rh');
  assert.equal(WR._suffix(), '_world-highway-rh');
  assert.equal(WR.hand(), 'right');
  assert.equal(WR._hand(), -1);
  // The road itself is the left-hand highway's: same steers, same stamps.
  const lh = load({ api: false, search: '?world=highway', storage: makeStorage({ seed: '3b2f86cd' }) }).WR;
  for (const k of [0, 7, 500, 4321]) assert.equal(WR._steer(k), lh._steer(k), 'steer ' + k);
  assert.deepEqual(host(WR._stamp(500)), host(lh._stamp(500)), 'lane stamps measure toward the ego side in both');
  // Collision walls: the guardrail on the right, the median barrier on the left.
  assert.deepEqual(host(WR._walls(10, 5.25)), { left: 6.93, right: 8.25 });
  assert.deepEqual(host(lh._walls(10, 5.25)), { left: 8.25, right: 6.93 });
  assert.equal(WR._apron(10, 5.25), lh._apron(10, 5.25), 'the apron is symmetric');
  // Noise walls are reported on the driver's sides: mirrored.
  const f = host(WR.scenery.features(0, 3000));
  const g = host(lh.scenery.features(0, 3000));
  assert.deepEqual(f.overpasses, g.overpasses);
  assert.ok(g.walls.length > 2);
  assert.deepEqual(f.walls, g.walls.map((w) => Object.assign({}, w, { side: w.side === 'left' ? 'right' : 'left' })));
  // A reload keeps it.
  assert.equal(load({ api: false, storage }).WR.active().id, 'highway/rh');
});

test('rural and left-hand guided worlds keep hand 1', () => {
  for (const search of ['', '?world=highway', '?world=test:lanes', '?world=test:basic']) {
    const { WR } = load({ api: false, search });
    assert.equal(WR._hand(), 1, search);
    assert.equal(WR.hand(), 'left', search);
    assert.equal(WR.active().hand, 'left', search);
  }
  const t = load({ api: false, search: '?world=test:lanes;hand:right' }).WR;
  assert.equal(t._hand(), -1);
  assert.equal(t.active().id, 'test:lanes/rh');
  assert.equal(t._walls(10, 5.25), null, 'no highway kit, no walls');
});

test('traffic places lanes on the ego side of the hand it reads at attach', () => {
  const TRAFFIC = fs.readFileSync(path.join(repo, 'static/js/traffic.js'), 'utf8');
  const sandbox = { console: { log() {}, warn() {}, error() {} }, localStorage: makeStorage(), setTimeout: () => 0, setInterval: () => 0, Math };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(TRAFFIC, sandbox);
  const mgr = sandbox.RoadTraffic._manager;
  const Mgr = mgr.constructor;
  // The hand comes from the engine's lane geometry, else from WorldRoads.
  assert.equal(Mgr.readHand({ laneGeometry: () => ({ hand: 'right' }) }), -1);
  assert.equal(Mgr.readHand({ laneGeometry: () => ({ hand: 'left' }) }), 1);
  assert.equal(Mgr.readHand({ laneGeometry: () => ({}) }), 1);
  sandbox.WorldRoads = { _hand: () => -1 };
  assert.equal(Mgr.readHand({}), -1);
  assert.equal(Mgr.readHand({ laneGeometry: () => { throw new Error('x'); } }), -1);
  delete sandbox.WorldRoads;
  // A node on +x with n = +z (the driver's right): lat +3 (the ego side) is
  // z = -3 in left-hand traffic and z = +3 in right-hand traffic.
  const node = { i: 0, p: { x: 0, z: 0 }, n: { x: 0, z: 1 }, next: null };
  const at = (hand) => {
    mgr.hand = hand;
    return host(mgr._roadPoint(node, 0, 3, {}));
  };
  assert.deepEqual(at(1), { x: 0, z: -3, tx: 1, tz: 0 });
  assert.deepEqual(at(-1), { x: 0, z: 3, tx: 1, tz: 0 });
  mgr.hand = 1;
});

test('config.set stages a right-hand world with world.hand; alone it changes the next world', () => {
  const page = load({ storage: makeStorage({ seed: '3b2f86cd' }) });
  let r = host(page.PD.config.set({ 'world.kind': 'highway', 'world.hand': 'right' }));
  assert.deepEqual(r['world.hand'], { ok: true, value: 'right', staged: true, world: 'highway;hand:right' });
  assert.equal(r['world.kind'].world, 'highway;hand:right');
  // world.hand alone: the staged world, mirrored back.
  r = host(page.PD.config.set({ 'world.hand': 'left' }));
  assert.equal(r['world.hand'].world, 'highway');
  r = host(page.PD.config.set({ 'world.test': 'lanes', 'world.hand': 'right' }));
  assert.equal(r['world.test'].world, 'test:lanes;hand:right');
  page.PD.config.apply();
  assert.deepEqual(JSON.parse(page.storage.getItem('pd-world-config')), { kind: 'test', test: 'lanes', hand: 'right' });
  // A new page: world.hand alone applies to the stored world.
  const next = load({ storage: page.storage });
  assert.equal(next.WR.active().id, 'test:lanes/rh');
  assert.equal(host(next.PD.config.set({ 'world.hand': 'left' }))['world.hand'].world, 'test:lanes');
  // Errors: the rural road, a bad value, a spec with another key.
  const rural = load();
  assert.equal(host(rural.PD.config.set({ 'world.hand': 'right' }))['world.hand'].error, 'bad_config');
  assert.equal(host(rural.PD.config.set({ 'world.kind': 'rural', 'world.hand': 'right' }))['world.kind'].error, 'bad_config');
  assert.equal(host(rural.PD.config.set({ 'world.hand': 'up' }))['world.hand'].error, 'bad_value');
  assert.equal(host(rural.PD.config.set({ 'world.spec': 'highway', 'world.hand': 'right' }))['world.spec'].error, 'bad_config');
  assert.equal(host(rural.PD.config.set({ 'world.spec': 'highway;hand:right' }))['world.spec'].world, 'highway;hand:right');
  // world.check and the schema.
  const c = host(rural.PD.world.check('highway;hand:right'));
  assert.equal(c.ok, true);
  assert.equal(c.hand, 'right');
  const field = host(rural.PD.schema()).fields['world.hand'];
  assert.deepEqual(field.values, ['left', 'right']);
  assert.equal(field.class, 'static');
});
