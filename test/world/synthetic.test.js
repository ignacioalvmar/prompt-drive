/**
 * Synthetic worlds in the WorldRoads facade (worlds-plan.md WP9), tested
 * against the BUILT bundle static/js/world.js in a fresh VM context per page
 * load, and against the package generator it must reproduce.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const repo = path.join(__dirname, '..', '..');
const BUNDLE = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const pkg = () => import(pathToFileURL(path.join(repo, 'packages/world-plan/index.js')).href);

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
  const search = o.search || '';
  const location = { search, href: 'http://localhost:3000/' + search, reload() {} };
  const sandbox = {
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => warnings.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: storage,
    location,
    history: { state: null, replaceState() {} },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(BUNDLE, sandbox);
  return { WR: sandbox.WorldRoads, storage, warnings };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** The bundle serves exactly the package corridor of `seed`, node by node. */
function assertSameSteers(WR, corridor, count, label) {
  for (let k = 0; k < count; k++) {
    const want = corridor.steerAt(k);
    if (WR._steer(k) !== want) assert.fail(`${label}: node ${k + 1} steer ${WR._steer(k)} != ${want}`);
  }
}

test('?world=highway selects the endless synthetic highway and persists it', () => {
  const { WR, storage, warnings } = load({ search: '?world=highway', storage: makeStorage({ seed: '3b2f86cd' }) });
  assert.deepEqual(warnings, []);
  assert.deepEqual(JSON.parse(storage.getItem('pd-world-config')), { kind: 'highway' });
  const a = host(WR.active());
  assert.match(a.label, /^Highway/);
  delete a.label;
  assert.deepEqual(a, {
    id: 'highway', kind: 'highway', spec: 'highway', guided: true, hand: 'left', nodes: null, pose0: null, suffix: '_world-highway', terrain: 'gentle', lanes: true, deco: true,
  });
  assert.equal(WR._on(), true);
  assert.equal(WR._suffix(), '_world-highway');
  assert.equal(WR.segments(), null, 'no table: the layout is generated');
  assert.equal(WR._pose0(), null, 'starts where the engine starts');
  assert.equal(host(WR.terrain()).name, 'gentle');
  const again = load({ storage });
  assert.equal(again.WR.active().id, 'highway', 'a reload keeps it');
});

test('the highway steers are the package corridor of the stored seed', async () => {
  const { createSynthCorridor } = await pkg();
  const { WR } = load({ search: '?world=highway', storage: makeStorage({ seed: '3b2f86cd' }) });
  const s = host(WR.synth());
  assert.equal(s.kind, 'highway');
  assert.equal(s.version, 1);
  assert.equal(s.seed, '3b2f86cd');
  assert.equal(s.seedSource, 'storage');
  assertSameSteers(WR, createSynthCorridor('highway', '3b2f86cd').corridor, 20000, 'storage seed');
  for (let k = 0; k < 6; k++) assert.equal(WR._steer(k), 0, 'the first six steers are straight');
  assert.equal(WR._steer(-1), 0);
  assert.equal(WR._steer(NaN), 0);
  assert.equal(WR.steerAt(1234), WR._steer(1234));
  const after = host(WR.synth());
  assert.ok(after.features > 10);
  assert.ok(after.laidOutMetres >= 20000 * 10);
  assert.equal(after.corridor.chunkNodes, 1024);
  assert.equal(after.corridor.clamped, 0);
  assert.ok(Math.abs(after.rules.drift - Math.PI / 3) < 1e-12);
});

test('a raw ?seed= wins over storage, as in the engine', async () => {
  const { createSynthCorridor } = await pkg();
  const { WR } = load({ search: '?world=highway&seed=abc', storage: makeStorage({ seed: '3b2f86cd' }) });
  assert.equal(WR.synth().seed, 'abc');
  assertSameSteers(WR, createSynthCorridor('highway', 'abc').corridor, 3000, '?seed=');
  const none = load({ search: '?world=highway' });
  assert.equal(none.WR.synth().seed, 'highway');
  assert.equal(none.WR.synth().seedSource, 'default');
});

test('the seed the engine names when it starts a road decides the layout', async () => {
  const { createSynthCorridor } = await pkg();
  const { WR } = load({ search: '?world=highway', storage: makeStorage({ seed: '3b2f86cd' }) });
  assert.equal(WR._steer(500), createSynthCorridor('highway', '3b2f86cd').corridor.steerAt(500));
  const computed = WR.synth().corridor.computed;
  // Same seed: the corridor is kept, only its source changes.
  WR._engineBegin({ seed: '3b2f86cd' });
  assert.equal(WR.synth().seedSource, 'engine');
  assert.equal(WR.synth().corridor.computed, computed);
  // A live seed change (scene menu): a new layout from the next road.
  WR._engineBegin({ seed: 'b4e6eba7' });
  assert.equal(WR.synth().seed, 'b4e6eba7');
  assert.equal(WR.synth().seedSource, 'engine');
  assertSameSteers(WR, createSynthCorridor('highway', 'b4e6eba7').corridor, 5000, 'engine seed');
  // The engine's date-based seed is a number.
  WR._engineBegin({ seed: 1733220000000 });
  assert.equal(WR.synth().seed, '1733220000000');
  assertSameSteers(WR, createSynthCorridor('highway', '1733220000000').corridor, 2000, 'numeric seed');
  // Nothing usable: kept.
  WR._engineBegin(null);
  WR._engineBegin({});
  assert.equal(WR.synth().seed, '1733220000000');
});

test('the highway stamps one 3-lane carriageway at 130 km/h and the highway kit', () => {
  const { WR } = load({ search: '?world=highway' });
  assert.deepEqual(host(WR.lanes()), [[1, { forward: 3, backward: 0, width: 3.5, vmax: 36.1 }]]);
  assert.equal(WR._lanes(), true);
  for (const k of [1, 2, 500, 123456]) {
    const st = host(WR._stamp(k));
    assert.equal(st.laneTotal, 3);
    assert.equal(st.laneWidth, 3.5);
    assert.equal(st.w, 5.25);
    assert.equal(st.laneDivRatio, -1, 'no oncoming lanes');
    // The ego drives the lane next to the +n edge, where the median runs:
    // its offset along n is laneEgoRatio * w * -1 = +3.5 m.
    assert.ok(Math.abs(st.laneEgoRatio - -2 / 3) < 1e-12);
    assert.equal(st.vmax, 36.1);
  }
  assert.deepEqual(host(WR.deco()), [[1, 'motorway']]);
  assert.equal(WR._deco(), true);
  assert.equal(host(WR.decoAt(99999)).name, 'motorway');
  assert.equal(host(WR._decoAt(10)).walls, false, 'no engine walls on the motorway');
  // Flat ground out to the far noise wall plus 0.6 m: 2w + 9.35.
  assert.equal(WR._apron(10, 5.25), 19.85);
  assert.equal(WR._apron(10), 19.85, 'the stamped width when the engine gives none');
  // Guardrail face on the left, median barrier foot on the right.
  assert.deepEqual(host(WR._walls(10, 5.25)), { left: 8.25, right: 6.93 });
  const st = host(WR.scenery.state());
  assert.equal(st.active, true);
  assert.deepEqual(st.layout, { chunkNodes: 20, behind: 12, ahead: 88, buildsPerPass: 1 });
  assert.equal(st.highway.version, 1);
  assert.equal(WR.stampsLanes(), true);
  assert.equal(WR.stampsLanes('highway'), true);
});

test('an endless highway never reaches a route end', () => {
  const { WR } = load({ search: '?world=highway' });
  let ended = 0;
  WR.on('routeEnd', () => { ended += 1; });
  const handles = { roadState: { vehicleIndex: 0 } };
  WR._engineAttach(handles);
  for (const k of [0, 162, 5000, 1e6]) {
    handles.roadState.vehicleIndex = k;
    WR._engineUpdate(0.016);
  }
  const live = host(WR.live());
  assert.equal(live.routeEndNode, null);
  assert.equal(live.routeEnded, false);
  assert.equal(live.vehicleIndex, 1e6);
  assert.equal(ended, 0);
});

test('rural and test worlds have no generator', () => {
  const rural = load();
  assert.equal(rural.WR.synth(), null);
  rural.WR._engineBegin({ seed: 'x' });
  assert.equal(rural.WR.synth(), null);
  assert.equal(rural.WR._steer(100), 0);
  const t = load({ search: '?world=test:basic' });
  assert.equal(t.WR.synth(), null);
  t.WR._engineBegin({ seed: 'x' });
  assert.equal(t.WR._steer(107), -1.13, 'the table is unchanged');
});

test('the highway takes no table, lanes, decoration or pose', () => {
  const { WR } = load();
  const ok = host(WR.check('highway'));
  assert.deepEqual(ok, { ok: true, value: { kind: 'highway' }, spec: 'highway', id: 'highway', suffix: '_world-highway', guided: true, hand: 'left', lanes: true, deco: true });
  for (const bad of [{ kind: 'highway', test: 'basic' }, { kind: 'highway', segments: [[10, 0]] }, { kind: 'highway', lanes: [[1, { forward: 1, backward: 1 }]] }, { kind: 'highway', deco: [[1, 'urban']] }, { kind: 'highway', pose: { x: 0, z: 0, heading: 0 } }]) {
    assert.equal(WR.check(bad).code, 'bad_config', JSON.stringify(bad));
  }
  const hw = host(WR.list()).kinds.find((k) => k.kind === 'highway');
  assert.equal(hw.available, true);
  assert.equal(hw.synthetic, true);
  const { WR: loaded, warnings } = load({ search: '?world=highway&worldPose=1,2,3' });
  assert.equal(loaded.active().id, 'rural', 'a pose is refused and the stored world kept');
  assert.equal(loaded.error().code, 'bad_config');
  assert.equal(warnings.length, 1);
});
