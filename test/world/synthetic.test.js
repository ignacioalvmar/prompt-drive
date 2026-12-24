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
    id: 'highway', kind: 'highway', spec: 'highway', guided: true, hand: 'left', nodes: null, pose0: null, suffix: '_world-highway', terrain: 'gentle', relief: { ladder: 'highway', level: 'normal', label: 'Motorway hills (hilly)', ceiling: 0.08, built: false }, lanes: true, deco: true, journey: null,
  });
  assert.equal(WR._on(), true);
  assert.equal(WR._suffix(), '_world-highway');
  assert.equal(WR.segments(), null, 'no table: the layout is generated');
  assert.equal(WR._pose0(), null, 'starts where the engine starts');
  assert.equal(host(WR.terrain()).name, 'highway:normal');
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

// --- suburban (WP18) ---------------------------------------------------------------

const SUBURB_GOLDEN = [
  '09ad4cc56718aa7190e101b73dd89cbf8652de5d3abffe979bd71a5db7649f50',
  'ac0dcc56846f9f5daef576cfad5b19b13c373e8ca1299b173929bbeef53305d2',
  '7e3acda78d1e6033d9c3ecfcc14a3c8b99fc381095a85e16f3489ec5a6c8acec',
  'c9bc7dfc34babd599dd3c3b4bf0ea046f3f7d48c452e10c089a134b7a9c8d6bf',
];

const plan = () => import(pathToFileURL(path.join(repo, 'packages/world-plan/src/suburb/plan.js')).href);

/**
 * Live nodes of the suburban (or `kind`) road of `seed` as the engine makes
 * them, from `origin` (node 0's pose): { i, p, a, n, w, prev }, the fields
 * the facade reads.
 */
async function liveNodes(seed, origin, count, kind) {
  const { createSynthCorridor, runCorridor } = await pkg();
  const poses = runCorridor(origin, createSynthCorridor(kind || 'suburban', seed).corridor.steerAt, count);
  const out = [];
  for (let i = 0; i <= count; i++) {
    const q = poses[i];
    out.push({ i, p: { x: q.x, y: 0, z: q.z }, a: q.a, n: { x: Math.sin(q.a), y: 0, z: -Math.cos(q.a) }, w: 3.25, prev: i > 0 ? out[i - 1] : null });
  }
  return out;
}

/** The plan's (x, z) on a road whose node 0 has pose `origin`. */
function onRoad(origin, x, z) {
  const th = origin.a - Math.PI / 2;
  return [origin.x + Math.cos(th) * x - Math.sin(th) * z, origin.z + Math.sin(th) * x + Math.cos(th) * z];
}

const centroid = (ring) => {
  let x = 0;
  let z = 0;
  for (let i = 0; i < ring.length; i += 2) { x += ring[i]; z += ring[i + 1]; }
  return [x / (ring.length / 2), z / (ring.length / 2)];
};

test('?world=suburban lays out a curvy collector with a two-lane street kit', async () => {
  const { createSynthCorridor } = await pkg();
  const { WR, storage, warnings } = load({ search: '?world=suburban', storage: makeStorage({ seed: '3b2f86cd' }) });
  assert.deepEqual(warnings, []);
  assert.deepEqual(JSON.parse(storage.getItem('pd-world-config')), { kind: 'suburban' });
  const a = host(WR.active());
  assert.match(a.label, /^Suburban/);
  delete a.label;
  assert.deepEqual(a, {
    id: 'suburban', kind: 'suburban', spec: 'suburban', guided: true, hand: 'left', nodes: null, pose0: null, suffix: '_world-suburban', terrain: 'gentle', relief: { ladder: 'suburban', level: 'normal', label: 'Village hills (hilly)', ceiling: 0.23, built: false }, lanes: true, deco: true, journey: null,
  });
  assert.equal(host(WR.synth()).kind, 'suburban');
  assertSameSteers(WR, createSynthCorridor('suburban', '3b2f86cd').corridor, 20000, 'suburban');
  assert.deepEqual(host(WR.lanes()), [[1, { forward: 1, backward: 1, width: 3.25, vmax: 13.9 }]]);
  for (const k of [1, 500, 123456]) {
    const st = host(WR._stamp(k));
    assert.equal(st.laneTotal, 2);
    assert.equal(st.laneWidth, 3.25);
    assert.equal(st.w, 3.25);
    assert.equal(st.vmax, 13.9);
  }
  assert.deepEqual(host(WR.deco()), [[1, 'suburban']]);
  assert.equal(host(WR.decoAt(777)).name, 'suburban');
  assert.equal(WR._paves(), true);
  const st = host(WR.scenery.state());
  assert.equal(st.active, true);
  assert.equal(st.map.kind, 'suburb');
  assert.equal(st.map.version, 2);
  assert.equal(st.map.seed, '3b2f86cd');
  assert.equal(st.map.aligned, null, 'placed from the first live node');
  assert.equal(st.violations, 0);
});

test('a suburban world plans its houses as the engine creates its nodes, on the live road', async () => {
  const { createSuburbPlan } = await plan();
  const { createSynthCorridor } = await pkg();
  const seed = '3b2f86cd';
  const { WR } = load({ search: '?world=suburban', storage: makeStorage({ seed }) });
  // A start after a "Bad seed" retry: node 0 elsewhere, another heading.
  const origin = { x: 1234.5, z: -876.25, a: Math.PI / 2 + 0.7 };
  WR._engineBegin({ seed, initial: 0 });
  for (const node of await liveNodes(seed, origin, 400)) WR._decoNode(node);
  const m = host(WR.scenery.state()).map;
  assert.equal(m.aligned.node, 0);
  assert.ok(Math.abs(m.aligned.theta - 0.7) < 1e-12);
  assert.deepEqual(m.planned, { from: 0, to: 25 });
  assert.equal(m.totals.chunks, 26);
  assert.equal(m.totals.violations, 0);
  assert.ok(m.totals.houses > 300 && m.totals.stubs > 8, JSON.stringify(m.totals));
  assert.ok(WR.live().builtCells > 0);
  // Every house of chunk 5 stands where the package plan puts it on this road.
  const pk = createSuburbPlan({ seed, steerAt: createSynthCorridor('suburban', seed).corridor.steerAt, widthAt: () => 3.25, outerAt: () => 2.75 });
  const ch = pk.chunk(5);
  assert.ok(ch.buildings.length > 10);
  for (const b of ch.buildings) {
    const [x, z] = onRoad(origin, ...centroid(b.outer));
    assert.equal(WR._builtAt(x, z), true, b.id);
    assert.equal(WR._clearAt(x, z), true, b.id);
  }
  // A cul-de-sac's turning circle is paved: no grass, no trees.
  const stub = pk.chunk(6);
  assert.ok(stub.axis, 'seed 3b2f86cd has a cul-de-sac in chunk 6');
  const [bx, bz] = onRoad(origin, stub.axis.bx, stub.axis.bz);
  assert.equal(WR._pavedAt(bx, bz), true);
  assert.equal(WR._builtAt(bx, bz), true);
  const [ax, az] = onRoad(origin, (stub.axis.px + stub.axis.cx) / 2, (stub.axis.pz + stub.axis.cz) / 2);
  assert.equal(WR._pavedAt(ax, az), true, 'its street too');
  assert.equal(WR._pavedAt(bx + 500, bz + 500), false);
  // The same plan, wherever the road lies: the hashes are the package's.
  const h = host(WR.scenery.hashes(0, 3));
  assert.deepEqual(h, { ok: true, kind: 'suburb', seed, version: 2, chunkNodes: 16, from: 0, to: 3, hashes: SUBURB_GOLDEN });
  assert.deepEqual(host(WR.scenery.hashes(20, 23)).hashes, [20, 21, 22, 23].map((c) => pk.hash(c)));
});

test('the same seed gives the same chunk hashes after a reload', async () => {
  const seed = '3b2f86cd';
  const first = load({ search: '?world=suburban', storage: makeStorage({ seed }) });
  first.WR._engineBegin({ seed, initial: 0 });
  for (const node of await liveNodes(seed, { x: 0, z: 0, a: Math.PI / 2 }, 200)) first.WR._decoNode(node);
  const before = host(first.WR.scenery.hashes(0, 40)).hashes;
  // A reload: a fresh page, the stored world and seed, the road elsewhere.
  const again = load({ storage: first.storage });
  assert.equal(again.WR.active().id, 'suburban');
  again.WR._engineBegin({ seed, initial: 640 });
  for (const node of await liveNodes(seed, { x: -50, z: 300, a: Math.PI / 2 - 1.1 }, 900)) again.WR._decoNode(node);
  assert.deepEqual(host(again.WR.scenery.hashes(0, 40)).hashes, before);
  // Planned from 100 nodes behind the start node on.
  assert.equal(host(again.WR.scenery.state()).map.planned.from, 33);
  // Another seed, other houses.
  again.WR._engineBegin({ seed: 'b4e6eba7', initial: 0 });
  assert.notDeepEqual(host(again.WR.scenery.hashes(0, 40)).hashes, before);
  assert.equal(again.WR.scenery.hashes(0, 40).seed, 'b4e6eba7');
});

test('a retried road moves the houses; the car leaves them behind', async () => {
  const seed = '3b2f86cd';
  const { WR } = load({ search: '?world=suburban', storage: makeStorage({ seed }) });
  const { createSuburbPlan } = await plan();
  const { createSynthCorridor } = await pkg();
  const pk = createSuburbPlan({ seed, steerAt: createSynthCorridor('suburban', seed).corridor.steerAt });
  const b = pk.chunk(3).buildings[0];
  const o1 = { x: 0, z: 0, a: Math.PI / 2 };
  const o2 = { x: 400, z: 400, a: Math.PI / 2 + 2 };
  WR._engineBegin({ seed, initial: 0 });
  for (const node of await liveNodes(seed, o1, 120)) WR._decoNode(node);
  const at1 = onRoad(o1, ...centroid(b.outer));
  assert.equal(WR._builtAt(...at1), true);
  // The engine starts over from node 0 (another heading): placed again.
  for (const node of await liveNodes(seed, o2, 120)) WR._decoNode(node);
  const at2 = onRoad(o2, ...centroid(b.outer));
  assert.equal(WR._builtAt(...at1), false, 'the first placement is forgotten');
  assert.equal(WR._builtAt(...at2), true);
  assert.ok(Math.abs(host(WR.scenery.state()).map.aligned.theta - 2) < 1e-12);
  // The car drives on: chunks it has left 300 nodes behind are pruned.
  for (const node of (await liveNodes(seed, o2, 1200)).slice(121)) WR._decoNode(node);
  const before = host(WR.scenery.state()).map;
  assert.equal(before.chunks, 76, 'chunks 0 to 75');
  const handles = { roadState: { vehicleIndex: 0 } };
  WR._engineAttach(handles);
  handles.roadState.vehicleIndex = 1000;
  WR._engineUpdate(0.016);
  const after = host(WR.scenery.state()).map;
  assert.ok(after.chunks < before.chunks && after.totals.pruned > 0, JSON.stringify(after.totals));
  assert.equal(WR._builtAt(...at2), false, 'chunk 3 is far behind');
  // A new road (scene menu, same seed): every placement forgotten until its first node.
  WR._engineBegin({ seed, initial: 0 });
  assert.equal(host(WR.scenery.state()).map.aligned, null);
  assert.equal(WR.live().builtCells, 0);
});

test('only a suburban or urban world plans buildings from the seed and paves its streets', () => {
  for (const search of ['', '?world=highway', '?world=test:basic']) {
    const { WR } = load({ search });
    assert.equal(WR._paves(), false, search);
    assert.equal(WR._pavedAt(0, 0), false, search);
    assert.equal(WR.scenery.hashes(0, 3).code, 'no_suburb', search);
  }
  for (const search of ['?world=suburban', '?world=urban']) {
    const { WR } = load({ search });
    for (const [a, b] of [[3, 1], [-1, 2], [0, 256], ['x', 3]]) assert.equal(WR.scenery.hashes(a, b).code, 'bad_range', `${search} ${a}..${b}`);
    assert.equal(WR.scenery.hashes(0, 255).hashes.length, 256);
    assert.equal(WR._pavedAt(0, 0), false, 'nothing is placed before the road starts');
  }
});

// --- urban (WP19) ------------------------------------------------------------------

const URBAN_GOLDEN = [
  '633bb7d182c872effeea4698149119bf315eb8e95f6140a192edeef1b3ae51b0',
  'c896c0307eae08790b84a7ba63312ab487b0ba7daf6cde46cb10391af22a1890',
  '164039a6f16a0190c5b6fea19949e2063bd14a96c54fbb309d06c5a2cfb3a4a8',
  'cf90d888b2c0cacd30644975ee8930d47db9e8a593d4096249c4b2912e01d847',
];

const urbanPlan = () => import(pathToFileURL(path.join(repo, 'packages/world-plan/src/urban/plan.js')).href);

test('?world=urban walks a lattice of blocks on level ground with a two-lane street kit', async () => {
  const { createSynthCorridor } = await pkg();
  const { WR, storage, warnings } = load({ search: '?world=urban', storage: makeStorage({ seed: '3b2f86cd' }) });
  assert.deepEqual(warnings, []);
  assert.deepEqual(JSON.parse(storage.getItem('pd-world-config')), { kind: 'urban' });
  const a = host(WR.active());
  assert.match(a.label, /^Urban/);
  delete a.label;
  assert.deepEqual(a, {
    id: 'urban', kind: 'urban', spec: 'urban', guided: true, hand: 'left', nodes: null, pose0: null, suffix: '_world-urban', terrain: 'flat', relief: { ladder: 'urban', level: 'normal', label: 'Town on slopes (hilly)', ceiling: 0.18, built: false }, lanes: true, deco: true, journey: null,
  });
  assert.equal(host(WR.synth()).kind, 'urban');
  assertSameSteers(WR, createSynthCorridor('urban', '3b2f86cd').corridor, 20000, 'urban');
  assert.deepEqual(host(WR.lanes()), [[1, { forward: 1, backward: 1, width: 3.25, vmax: 13.9 }]]);
  const st = host(WR._stamp(500));
  assert.deepEqual([st.laneTotal, st.laneWidth, st.w, st.vmax], [2, 3.25, 3.25, 13.9]);
  assert.deepEqual(host(WR.deco()), [[1, 'urban']]);
  assert.equal(host(WR.decoAt(777)).name, 'urban');
  assert.equal(WR._paves(), true);
  const sc = host(WR.scenery.state());
  assert.equal(sc.active, true);
  assert.equal(sc.map.kind, 'urban');
  assert.equal(sc.map.version, 1);
  assert.equal(sc.map.seed, '3b2f86cd');
  assert.equal(sc.map.aligned, null, 'placed from the first live node');
  // Right-hand traffic is allowed, with its own progress key.
  const rh = host(WR.check('urban;hand:right'));
  assert.equal(rh.ok, true);
  assert.equal(rh.suffix, '_world-urban-rh');
});

test('an urban world plans its street wall as the engine creates its nodes, on the live road', async () => {
  const { createUrbanPlan } = await urbanPlan();
  const { createSynthCorridor } = await pkg();
  const seed = '3b2f86cd';
  const { WR } = load({ search: '?world=urban', storage: makeStorage({ seed }) });
  const origin = { x: -321.5, z: 456.75, a: Math.PI / 2 - 0.4 };
  WR._engineBegin({ seed, initial: 0 });
  for (const node of await liveNodes(seed, origin, 400, 'urban')) WR._decoNode(node);
  const m = host(WR.scenery.state()).map;
  assert.equal(m.aligned.node, 0);
  assert.ok(Math.abs(m.aligned.theta + 0.4) < 1e-12);
  assert.deepEqual(m.planned, { from: 0, to: 25 });
  assert.equal(m.totals.violations, 0);
  assert.ok(m.totals.buildings > 26 * 25 && m.totals.streets > 5, JSON.stringify(m.totals));
  assert.equal(m.totals.houses, 0);
  // Every building of chunk 5 stands where the package plan puts it on this road.
  const pk = createUrbanPlan({ seed, steerAt: createSynthCorridor('urban', seed).corridor.steerAt, widthAt: () => 3.25, outerAt: () => 2.35 });
  const ch = pk.chunk(5);
  assert.ok(ch.buildings.length > 20);
  for (const b of ch.buildings) {
    const [x, z] = onRoad(origin, ...centroid(b.outer));
    assert.equal(WR._builtAt(x, z), true, b.id);
    assert.equal(WR._clearAt(x, z), true, b.id);
  }
  // A cross street is paved from the road to its far end: no grass on it.
  let cap = null;
  for (let c = 0; c < 25 && !cap; c++) cap = pk.chunk(c).paves[0] || null;
  assert.ok(cap, 'seed 3b2f86cd has a cross street in its first 25 chunks');
  const [px, pz] = onRoad(origin, (cap.px + cap.qx) / 2, (cap.pz + cap.qz) / 2);
  assert.equal(WR._pavedAt(px, pz), true);
  assert.equal(WR._pavedAt(px + 900, pz + 900), false);
  // The same plan wherever the road lies, and after a reload: the package's hashes.
  assert.deepEqual(host(WR.scenery.hashes(0, 3)), { ok: true, kind: 'urban', seed, version: 1, chunkNodes: 16, from: 0, to: 3, hashes: URBAN_GOLDEN });
  assert.deepEqual(host(WR.scenery.hashes(20, 23)).hashes, [20, 21, 22, 23].map((c) => pk.hash(c)));
  const again = load({ storage: makeStorage({ seed, 'pd-world-config': JSON.stringify({ kind: 'urban' }) }) });
  assert.equal(again.WR.active().id, 'urban');
  again.WR._engineBegin({ seed, initial: 0 });
  assert.deepEqual(host(again.WR.scenery.hashes(0, 3)).hashes, URBAN_GOLDEN);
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
