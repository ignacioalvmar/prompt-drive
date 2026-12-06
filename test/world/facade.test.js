/**
 * WorldRoads facade (worlds-plan.md, WP3), tested against the BUILT bundle
 * static/js/world.js in a fresh VM context per page load. Sharing the storage
 * object between loads simulates a reload.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const BUNDLE = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

/** Load the bundle as a page would. Returns { WR, storage, warnings }. */
function load(opts) {
  const o = opts || {};
  const storage = o.storage || makeStorage();
  const warnings = [];
  let reloads = 0;
  const search = o.search || '';
  const location = { search, href: 'http://localhost:3000/' + search, reload: () => { reloads += 1; } };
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
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(BUNDLE, sandbox);
  return { WR: sandbox.WorldRoads, storage, warnings, location, reloads: () => reloads };
}

/** Copy out of the VM realm so deepStrictEqual compares host objects. */
const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

test('with nothing stored the engine runs the native rural road', () => {
  const { WR, storage } = load();
  assert.equal(WR._on(), false);
  assert.deepEqual(host(WR.active()), {
    id: 'rural', kind: 'rural', spec: 'rural', label: 'Rural (native road)', guided: false, hand: 'left', nodes: null, pose0: null, suffix: '', terrain: null, lanes: false, deco: false,
  });
  assert.equal(WR._lanes(), false);
  assert.equal(WR._deco(), false, 'rural keeps the engine decoration');
  assert.equal(WR._decoAt(10), null);
  assert.equal(WR._decoNode({ i: 10 }), null);
  assert.equal(WR._clearAt(0, 0), false);
  assert.equal(WR.deco(), null);
  assert.equal(WR.decoAt(10), null);
  assert.equal(WR.live().clearCells, 0);
  assert.equal(WR._stamp(10), null, 'rural keeps the LaneRoads stamps');
  assert.equal(WR.lanes(), null);
  assert.equal(WR.stampsLanes(), false);
  assert.equal(WR._terrain(), null, 'rural keeps the topography terrain');
  assert.equal(WR.terrain(), null);
  assert.equal(WR._suffix(), '');
  assert.equal(WR.progressSuffix(), '');
  assert.equal(WR._steer(10), 0);
  assert.equal(WR._pose0(), null);
  assert.equal(WR.segments(), null);
  assert.equal(WR.error(), null);
  assert.equal(storage._map.size, 0, 'rural writes nothing');
});

test('?world= selects a test world and persists it across reloads', () => {
  const first = load({ search: '?world=test:basic' });
  const a = first.WR.active();
  assert.equal(a.id, 'test:basic');
  assert.equal(a.guided, true);
  assert.equal(a.nodes, 162);
  assert.equal(first.WR._on(), true);
  assert.deepEqual(JSON.parse(first.storage.getItem('pd-world-config')), { kind: 'test', test: 'basic' });

  const second = load({ storage: first.storage });
  assert.equal(second.WR.active().id, 'test:basic', 'reload without ?world keeps it');

  const back = load({ storage: first.storage, search: '?world=rural' });
  assert.equal(back.WR._on(), false);
  assert.equal(back.storage.getItem('pd-world-config'), null, 'rural clears the key');
});

test('the steer table is served by index, then runs out straight', () => {
  const { WR } = load({ search: '?world=test:basic' });
  for (let k = 0; k < 6; k++) assert.equal(WR._steer(k), 0);
  assert.equal(WR._steer(40), 0.072);
  assert.equal(WR._steer(86), 0.072);
  assert.equal(WR._steer(87), 0);
  assert.equal(WR._steer(107), -1.13);
  assert.equal(WR._steer(161), -1.7);
  assert.equal(WR._steer(162), 0, 'endless run-out');
  assert.equal(WR._steer(1e9), 0);
  assert.equal(WR._steer(-1), 0);
  assert.equal(WR._steer(NaN), 0);
  assert.equal(WR.steerAt(107), -1.13);
  // segments() is a copy
  const seg = WR.segments();
  seg[0][1] = 9;
  assert.equal(WR.segments()[0][1], 0);
});

test('the 5,000-node corridor table matches its segments', async () => {
  const { WR } = load({ search: '?world=test:long' });
  assert.equal(WR.active().nodes, 5000);
  const { expandSegments, runCorridor } = await import('../../packages/world-plan/index.js');
  const table = expandSegments(host(WR.segments()));
  assert.equal(table.length, 5000);
  for (let k = 0; k < 5005; k++) assert.equal(WR._steer(k), k < 5000 ? table[k] : 0, 'k=' + k);
  const pose = { x: 0, z: 0, a: Math.PI / 2 };
  const a = runCorridor(pose, (k) => WR._steer(k), 5000);
  const b = runCorridor(pose, (k) => (k < table.length ? table[k] : 0), 5000);
  assert.deepEqual(a, b);
});

test('a world pose is applied and changes the world id', () => {
  const { WR } = load({ search: '?world=test:basic&worldPose=1200,-800,0.6' });
  assert.deepEqual(host(WR._pose0()), { x: 1200, z: -800, a: 0.6 });
  assert.match(WR.active().id, /^test:basic@[0-9a-f]{8}$/);
  const other = load({ search: '?world=test:basic&worldPose=1200,-800,0.7' });
  assert.notEqual(other.WR.active().id, WR.active().id);
  assert.notEqual(other.WR._suffix(), WR._suffix());
});

test('saved progress gets a per-world key suffix; rural keeps its native key', () => {
  const { WR } = load();
  assert.equal(WR.progressSuffix('rural'), '');
  assert.equal(WR.progressSuffix('test:basic'), '_world-test-basic');
  assert.equal(WR.progressSuffix('test:long'), '_world-test-long');
  const s1 = WR.progressSuffix('test:seg:10x0,5x0.5');
  const s2 = WR.progressSuffix('test:seg:10x0,5x0.6');
  assert.match(s1, /^_world-test-seg-[0-9a-f]{8}$/);
  assert.notEqual(s1, s2);
  assert.equal(WR.progressSuffix('test:seg:10x0,5x0.5'), s1, 'stable');
  const posed = WR.progressSuffix({ kind: 'test', test: 'basic', pose: { x: 1, z: 2, a: 0.3 } });
  assert.match(posed, /^_world-test-basic-[0-9a-f]{8}$/);
  assert.equal(WR.progressSuffix('urban:x'), null, 'invalid world has no key');
  assert.equal(WR.progressSuffix('highway'), '_world-highway', 'the seed is already in the key');
  assert.equal(WR.progressSuffix('suburban'), '_world-suburban');
  assert.equal(WR.progressSuffix('suburban;hand:right'), '_world-suburban-rh');
  assert.equal(WR.progressSuffix('urban'), '_world-urban');
  assert.equal(WR.progressSuffix('urban;hand:right'), '_world-urban-rh');
});

test('invalid worlds are rejected with a code and leave the stored world alone', () => {
  const { WR } = load({ search: '?world=test:turns' });
  const cases = [
    ['urban:x', 'bad_spec'],
    [{ kind: 'urban', segments: [[10, 0]] }, 'bad_config'],
    ['suburban:x', 'bad_spec'],
    [{ kind: 'suburban', segments: [[10, 0]] }, 'bad_config'],
    [{ kind: 'suburban', deco: [[10, 'urban']] }, 'bad_config'],
    ['map', 'bad_config'],
    [{ kind: 'map', map: 'ingolstadt-01@2026.12', pose: { x: 0, z: 0, a: 0 } }, 'bad_config'],
    [{ kind: 'map', map: 'ingolstadt-01@2026.12', segments: [[10, 0]] }, 'bad_config'],
    [{ kind: 'map', map: 'ingolstadt-01@2026.12', lanes: [[1, { forward: 1, backward: 1 }]] }, 'bad_config'],
    [{ kind: 'map', map: 'ingolstadt-01@2026.12', hand: 'left' }, 'bad_config'],
    ['map:ingolstadt-01@2026.12;hand:left', 'bad_config'],
    ['highway:x', 'bad_spec'],
    [{ kind: 'highway', segments: [[10, 0]] }, 'bad_config'],
    [{ kind: 'highway', lanes: [[1, { forward: 1, backward: 1 }]] }, 'bad_config'],
    [{ kind: 'highway', pose: { x: 0, z: 0, a: 0 } }, 'bad_config'],
    ['map:ingolstadt-01@2027.01', 'unknown_map'],
    [{ kind: 'map', map: 'x@1' }, 'unknown_map'],
    ['map:Ingolstadt', 'bad_spec'],
    ['map:ingolstadt-01@', 'bad_spec'],
    [{ kind: 'map', map: 5 }, 'bad_config'],
    [{ kind: 'test', test: 'basic', map: 'x@1' }, 'bad_config'],
    ['boat', 'unknown_kind'],
    ['test:zzz', 'unknown_test'],
    ['test:', 'bad_spec'],
    ['test:seg:abc', 'bad_spec'],
    ['rural:x', 'bad_spec'],
    ['test:seg:3x0,2x0.5', 'bad_table'],
    ['test:seg:10x0,5x3', 'bad_table'],
    ['test:seg:10x0,0x0.5', 'bad_table'],
    ['test:seg:100001x0', 'bad_table'],
    [{ kind: 'test', test: 'basic', pose: { x: 1, z: 2, a: NaN } }, 'bad_pose'],
    [{ kind: 'test', test: 'basic', pose: { x: 2e6, z: 0, a: 0 } }, 'bad_pose'],
    [{ kind: 'test', test: 'basic', segments: [[10, 0]] }, 'bad_config'],
    [{ kind: 'test' }, 'bad_config'],
    [{ kind: 'rural', pose: { x: 0, z: 0, a: 0 } }, 'bad_config'],
    [null, 'bad_config'],
    [42, 'bad_config'],
  ];
  for (const [input, code] of cases) {
    const r = WR.set(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(r.code, code, JSON.stringify(input) + ' -> ' + r.code);
    assert.equal(typeof r.message, 'string');
  }
  assert.deepEqual(host(WR.get()), { kind: 'test', test: 'turns' });
});

test('set stores intent for the next load; apply reloads', () => {
  const page = load();
  const seen = [];
  page.WR.subscribe((cfg) => seen.push(host(cfg)));
  const r = page.WR.set('test:seg:10x0,5x0.25');
  assert.equal(r.ok, true);
  assert.deepEqual(host(r.value), { kind: 'test', segments: [[10, 0], [5, 0.25]] });
  assert.equal(page.WR._on(), false, 'the running page is unchanged');
  page.WR.set('test:seg:10x0,5x0.25');
  assert.equal(seen.length, 1, 'no event for an identical set');
  assert.equal(page.WR.spec(), 'test:seg:10x0,5x0.25');
  page.WR.apply();
  assert.equal(page.reloads(), 1);
  const next = load({ storage: page.storage });
  assert.equal(next.WR._on(), true);
  assert.equal(next.WR._steer(12), 0.25);
  assert.equal(next.WR.reset().ok, true);
  assert.equal(load({ storage: page.storage }).WR._on(), false);
});

test('changing the world drops a stale ?world= so the reload applies it', () => {
  const page = load({ search: '?autostart=1&world=test:basic&worldPose=1,2,0.5&seed=b4e6eba7' });
  assert.equal(page.WR.active().id.indexOf('test:basic@'), 0);
  assert.equal(page.location.search, '?autostart=1&world=test:basic&worldPose=1,2,0.5&seed=b4e6eba7', 'boot leaves the URL alone');
  assert.equal(page.WR.set('boat').ok, false);
  assert.match(page.location.search, /world=test/, 'a rejected set leaves the URL alone');
  assert.equal(page.WR.reset().ok, true);
  assert.equal(page.location.search, '?autostart=1&seed=b4e6eba7');
  const next = load({ storage: page.storage, search: page.location.search });
  assert.equal(next.WR._on(), false, 'the reload runs the rural road');
});

test('a rejected ?world= keeps the stored world and reports why', () => {
  const stored = load({ search: '?world=test:basic' });
  const page = load({ storage: stored.storage, search: '?world=test:nope' });
  assert.equal(page.WR.active().id, 'test:basic');
  assert.deepEqual(host(page.WR.error()), {
    code: 'unknown_test', message: page.WR.error().message, source: 'query', spec: 'test:nope',
  });
  assert.ok(page.warnings.some((w) => /rejected/.test(w)));
  const pose = load({ storage: stored.storage, search: '?world=test:basic&worldPose=1,2' });
  assert.equal(pose.WR.error().code, 'bad_pose');
});

test('unreadable stored config falls back to rural with a warning', () => {
  const storage = makeStorage();
  storage.setItem('pd-world-config', '{not json');
  const a = load({ storage });
  assert.equal(a.WR._on(), false);
  assert.ok(a.warnings.some((w) => /ignoring stored world/.test(w)));
  storage.setItem('pd-world-config', JSON.stringify({ kind: 'test', test: 'removed-table' }));
  assert.equal(load({ storage }).WR._on(), false);
});

test('the engine lifecycle reports attach, route end once, and reset', () => {
  const { WR } = load({ search: '?world=test:basic' });
  const events = [];
  WR.on('attach', (p) => events.push(['attach', p.id]));
  const off = WR.on('routeEnd', (p) => events.push(['routeEnd', p.node, p.routeEndNode]));
  WR.on('reset', () => events.push(['reset']));
  const road = { vehicleIndex: 5 };
  WR._engineAttach({ roadState: road });
  assert.equal(WR.live().attached, true);
  WR._engineUpdate(0.016);
  road.vehicleIndex = 161;
  WR._engineUpdate(0.016);
  assert.equal(WR.live().routeEnded, false);
  road.vehicleIndex = 162;
  WR._engineUpdate(0.016);
  road.vehicleIndex = 170;
  WR._engineUpdate(0.016);
  assert.equal(WR.live().routeEnded, true);
  assert.equal(WR.live().vehicleIndex, 170);
  WR._engineReset();
  assert.equal(WR.live().attached, false);
  assert.equal(WR.live().routeEnded, false);
  WR._engineSteerError(41, NaN);
  WR._engineSteerError(42, 'boom');
  assert.equal(WR.live().steerErrors, 2);
  assert.deepEqual(host(WR.live().firstSteerError), { node: 42, detail: 'NaN' });
  assert.deepEqual(events, [['attach', 'test:basic'], ['routeEnd', 162, 162], ['reset']]);
  off();
  assert.equal(typeof WR.on('nope', () => {}), 'function');
});

test('the first unusable steer of a load is announced once', () => {
  const { WR } = load({ search: '?world=test:basic' });
  const seen = [];
  WR.on('steerError', (e) => seen.push(host(e)));
  WR._engineSteerError(41, NaN);
  WR._engineSteerError(42, 'boom');
  assert.deepEqual(seen, [{ world: 'test:basic', node: 42, detail: 'NaN' }]);
  assert.equal(WR.live().steerErrors, 2);
});

test('check() validates like set() without storing', () => {
  const page = load({ search: '?world=test:turns' });
  const seen = [];
  page.WR.subscribe((cfg) => seen.push(cfg));
  const good = host(page.WR.check('test:seg:10x0,5x0.25;lanes:15x2+2'));
  assert.deepEqual(good, {
    ok: true,
    value: { kind: 'test', segments: [[10, 0], [5, 0.25]], lanes: [[15, { forward: 2, backward: 2, width: null, vmax: null }]] },
    spec: 'test:seg:10x0,5x0.25;lanes:15x2+2',
    id: good.id,
    suffix: '_world-' + good.id.replace(/[^A-Za-z0-9_-]/g, '-'),
    guided: true,
    hand: 'left',
    lanes: true,
    deco: false,
  });
  assert.deepEqual(host(page.WR.check('rural')), {
    ok: true, value: { kind: 'rural' }, spec: 'rural', id: 'rural', suffix: '', guided: false, hand: 'left', lanes: false, deco: false,
  });
  assert.equal(page.WR.check('test:deco').deco, true);
  const bad = host(page.WR.check('map:ingolstadt-01@2027.01'));
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'unknown_map');
  assert.match(bad.message, /ingolstadt-01@2027\.01/);
  assert.match(bad.message, /content\.map\.apply/);
  assert.deepEqual(host(page.WR.get()), { kind: 'test', test: 'turns' }, 'nothing stored');
  assert.equal(seen.length, 0, 'no change event');
  assert.equal(page.storage.getItem('pd-world-config'), JSON.stringify({ kind: 'test', test: 'turns' }));
});

test('?map= is short for ?world=map: and an unknown map is reported', () => {
  const stored = load({ search: '?world=test:basic' });
  const page = load({ storage: stored.storage, search: '?autostart=1&map=ingolstadt-01@2027.01' });
  assert.equal(page.WR.active().id, 'test:basic', 'the stored world stays');
  const e = host(page.WR.error());
  assert.equal(e.code, 'unknown_map');
  assert.equal(e.source, 'query');
  assert.equal(e.spec, 'map:ingolstadt-01@2027.01');
  assert.ok(page.warnings.some((w) => /\?map=ingolstadt-01@2027\.01 rejected/.test(w)));
  // ?world= wins over ?map=.
  const both = load({ storage: stored.storage, search: '?world=test:turns&map=ingolstadt-01@2027.01' });
  assert.equal(both.WR.active().id, 'test:turns');
  assert.equal(both.WR.error(), null);
  assert.ok(both.warnings.some((w) => /\?map= ignored/.test(w)));
  // A later set drops ?map= with ?world= so the reload is not overridden.
  assert.equal(page.WR.reset().ok, true);
  assert.equal(page.location.search, '?autostart=1');
});

test('a guided world serves its own terrain profile as a fresh copy', async () => {
  const { WR } = load({ search: '?world=test:basic' });
  assert.equal(WR.active().terrain, 'gentle');
  const t = host(WR._terrain());
  const { TERRAIN_PROFILES } = await import('../../packages/world-plan/index.js');
  const g = TERRAIN_PROFILES.gentle;
  assert.deepEqual(t, {
    name: 'gentle',
    label: g.label,
    heightmap: Object.assign({}, g.heightmap, { resolutions: g.heightmap.resolutions.slice() }),
    roadWidth: g.roadWidth,
    smoothWindow: g.smoothWindow,
  });
  // The engine keeps a reference to what it is given: every call is a copy.
  const mine = WR._terrain();
  mine.heightmap.heightScale = 999;
  mine.heightmap.resolutions.push(99);
  assert.deepEqual(host(WR._terrain()), t);
  assert.deepEqual(host(WR.terrain()), t);
});

test('list() names every kind and the built-in test tables', () => {
  const { WR } = load();
  const l = host(WR.list());
  assert.deepEqual(l.kinds.map((k) => k.kind), ['rural', 'highway', 'suburban', 'urban', 'map', 'open', 'test']);
  assert.deepEqual(l.kinds.filter((k) => k.available).map((k) => k.kind), ['rural', 'highway', 'suburban', 'urban', 'map', 'open', 'test']);
  assert.deepEqual(l.kinds.filter((k) => k.synthetic).map((k) => k.kind), ['highway', 'suburban', 'urban']);
  // Map and urban worlds stand on level ground (WP16, WP19: a street wall beside the road).
  assert.deepEqual(l.kinds.map((k) => k.terrain), [null, 'gentle', 'gentle', 'flat', 'flat', 'flat', 'gentle']);
  assert.deepEqual(l.terrains.map((t) => t.name), ['gentle', 'flat']);
  assert.deepEqual(l.maps.map((m) => [m.spec, m.map, m.hand, m.world]), [['map:ingolstadt-01@2026.12', 'ingolstadt-01@2026.12', 'right', 'ingolstadt-01@2026.12']]);
  assert.deepEqual(l.open.map((m) => [m.spec, m.pack, m.hand, m.world]), [
    ['open:ingolstadt-01@2026.12', 'ingolstadt-01@2026.12', 'right', 'ingolstadt-01@2026.12'],
    ['open:ingolstadt-10k@2026.12', 'ingolstadt-10k@2026.12', 'right', 'ingolstadt-10k@2026.12'],
  ]);
  assert.deepEqual(l.tests.map((t) => [t.spec, t.nodes, t.lanes, t.deco]), [
    ['test:basic', 162, false, false], ['test:turns', 114, false, false], ['test:loop', 85, false, false], ['test:long', 5000, false, false],
    ['test:lanes', 276, true, false], ['test:deco', 702, true, true],
  ]);
  assert.deepEqual(l.decoProfiles.map((p) => [p.name, p.walls, p.signs, p.grass, p.trees]), [
    ['rural', true, true, 0, 0], ['motorway', false, false, 20.5, 27], ['suburban', false, false, 12, 45],
    ['urban', false, false, 25, 120], ['industrial', false, false, 20, 80],
  ]);
});

test('a world without a lane table leaves the lanes to LaneRoads', () => {
  const { WR } = load({ search: '?world=test:basic' });
  assert.equal(WR.active().lanes, false);
  assert.equal(WR._lanes(), false);
  assert.equal(WR._stamp(0), null);
  assert.equal(WR.stampAt(50), null);
  assert.equal(WR.lanes(), null);
  assert.equal(WR.stampsLanes(), false);
});

test('test:lanes stamps every node from its table (seam S3)', async () => {
  const { WR } = load({ search: '?world=test:lanes' });
  const a = WR.active();
  assert.equal(a.lanes, true);
  assert.equal(WR._lanes(), true);
  assert.equal(WR.stampsLanes(), true);
  assert.equal(WR.stampsLanes('test:basic'), false);
  assert.equal(WR.stampsLanes('nope'), false);
  const { checkLaneSegments, compileStamps, stampAt, TERRAIN_PROFILES } = await import('../../packages/world-plan/index.js');
  const lanes = host(WR.lanes());
  assert.deepEqual(lanes, [
    [60, { forward: 1, backward: 1, width: null, vmax: null }],
    [120, { forward: 2, backward: 2, width: 3.2, vmax: 25 }],
    [60, { forward: 1, backward: 1, width: null, vmax: 13.9 }],
    [1, { forward: 2, backward: 1, width: 3.5, vmax: null }],
  ]);
  // Lanes with width null take the world's road width (gentle: 3 m).
  const ref = compileStamps(checkLaneSegments(lanes).value, TERRAIN_PROFILES.gentle.roadWidth);
  for (let k = 0; k < 400; k++) assert.deepEqual(host(WR._stamp(k)), stampAt(ref, k), 'node ' + k);
  assert.deepEqual(host(WR.stampAt(5)), { laneTotal: 2, laneDivRatio: 0, laneEgoRatio: 0.5, laneWidth: 3, laneIsDefault: false, w: 3, vmax: null });
  assert.equal(WR.stampAt(100).w, 6.4);
  assert.equal(WR.stampAt(100).vmax, 25);
  assert.equal(WR.stampAt(200).w, 3);
  assert.equal(WR.stampAt(200).vmax, 13.9);
  assert.equal(WR.stampAt(1e6).w, 5.25, 'the 2+1 run-out holds');
  assert.equal(WR.stampAt(-1), null);
  // lanes() is a copy
  WR.lanes()[0][1].forward = 4;
  assert.equal(WR.lanes()[0][1].forward, 1);
});

test('custom tables take lanes, in the object and the string form', () => {
  const page = load();
  const lanes = [[20, { forward: 1, backward: 1 }], [30, { forward: 3, backward: 0, width: 3.5, vmax: 30 }]];
  const r = page.WR.set({ kind: 'test', segments: [[10, 0], [5, 0.25]], lanes });
  assert.equal(r.ok, true, r.message);
  const spec = page.WR.spec();
  assert.equal(spec, 'test:seg:10x0,5x0.25;lanes:20x1+1,30x3+0w3.5v30');
  // The string form round-trips to the same canonical config and id, also
  // typed into the address bar unencoded ("+" then arrives as a space).
  const fromText = load({ search: '?world=' + encodeURIComponent(spec) });
  assert.deepEqual(host(fromText.WR.get()), host(page.WR.get()));
  const typed = load({ search: '?world=' + spec });
  assert.equal(typed.WR.error(), null);
  assert.deepEqual(host(typed.WR.get()), host(page.WR.get()));
  const next = load({ storage: page.storage });
  assert.equal(next.WR.active().id, fromText.WR.active().id);
  assert.equal(next.WR.active().lanes, true);
  assert.equal(next.WR.stampAt(60).laneTotal, 3);
  assert.equal(next.WR.stampAt(60).vmax, 30);
  // Lanes are part of the world: a different table, a different saved-progress key.
  const plain = page.WR.progressSuffix('test:seg:10x0,5x0.25');
  const stamped = page.WR.progressSuffix(spec);
  const other = page.WR.progressSuffix('test:seg:10x0,5x0.25;lanes:20x1+1,30x3+0w3.5v31');
  assert.notEqual(plain, stamped);
  assert.notEqual(stamped, other);
  // A table without lanes keeps its pre-WP5 id: FNV-1a of the steer text.
  let h = 0x811c9dc5;
  for (const ch of '10x0,5x0.25') h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  assert.equal(plain, '_world-test-seg-' + ('0000000' + h.toString(16)).slice(-8));
  assert.equal(next.WR.stampsLanes(), true);
});

test('invalid lane tables are rejected', () => {
  const { WR } = load({ search: '?world=test:lanes' });
  const cases = [
    ['test:seg:10x0;lanes:', 'bad_spec'],
    ['test:seg:10x0;lanes:10x1', 'bad_spec'],
    ['test:seg:10x0;lanes:10x1+1;x', 'bad_spec'],
    ['test:seg:10x0;speed:10x1+1', 'bad_spec'],
    ['test:basic;lanes:10x1+1', 'bad_spec'],
    ['test:seg:10x0;lanes:10x0+1', 'bad_lanes'],
    ['test:seg:10x0;lanes:10x1+1w5', 'bad_lanes'],
    ['test:seg:10x0;lanes:10x1+1v0', 'bad_lanes'],
    ['test:seg:10x0;lanes:0x1+1', 'bad_lanes'],
    [{ kind: 'test', segments: [[10, 0]], lanes: [] }, 'bad_lanes'],
    [{ kind: 'test', segments: [[10, 0]], lanes: [[10, { forward: 1, backward: 1, color: 'red' }]] }, 'bad_lanes'],
    [{ kind: 'test', test: 'basic', lanes: [[10, { forward: 1, backward: 1 }]] }, 'bad_config'],
    [{ kind: 'rural', lanes: [[10, { forward: 1, backward: 1 }]] }, 'bad_config'],
  ];
  for (const [input, code] of cases) {
    const r = WR.set(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(r.code, code, JSON.stringify(input) + ' -> ' + r.code);
  }
  assert.deepEqual(host(WR.get()), { kind: 'test', test: 'lanes' });
});

test('test:deco serves each node its zone (seam S5)', () => {
  const { WR } = load({ search: '?world=test:deco' });
  assert.equal(WR.active().deco, true);
  assert.equal(WR.active().lanes, true);
  assert.equal(WR._deco(), true);
  assert.deepEqual(host(WR.deco()), [[160, 'rural'], [220, 'urban'], [140, 'suburban'], [1, 'rural']]);
  WR.deco()[0][1] = 'urban';
  assert.equal(WR.deco()[0][1], 'rural', 'deco() is a copy');
  const name = (k) => (WR.decoAt(k) ? WR.decoAt(k).name : null);
  assert.deepEqual([0, 159, 160, 379, 380, 519, 520, 1e6].map(name), ['rural', 'rural', 'urban', 'urban', 'suburban', 'suburban', 'rural', 'rural']);
  assert.equal(WR.decoAt(-1), null);
  assert.deepEqual(host(WR.decoAt(200)), { name: 'urban', walls: false, signs: false, grass: 25, trees: 120 });
  WR.decoAt(200).trees = 0;
  assert.equal(WR.decoAt(200).trees, 120, 'decoAt() is a copy');
  // The engine gets null where it keeps its own decoration, else the shared profile.
  assert.equal(WR._decoAt(100), null);
  assert.equal(WR._decoAt(600), null);
  assert.equal(WR._decoAt(200).name, 'urban');
  assert.equal(WR._decoAt(200), WR._decoAt(300), 'one shared object per profile');
  assert.equal(WR._decoAt(450).name, 'suburban');
  // Its lane stamps: 2+2 at 3.2 m, then 1+1 at the road width.
  assert.equal(WR.stampAt(100).w, 6.4);
  assert.equal(WR.stampAt(379).w, 6.4);
  assert.equal(WR.stampAt(500).w, 3);
});

test('custom tables take deco, in the object and the string form', () => {
  const page = load();
  const deco = [[40, 'rural'], [60, 'urban'], [1, 'motorway']];
  const r = page.WR.set({ kind: 'test', segments: [[10, 0], [5, 0.25]], deco });
  assert.equal(r.ok, true, r.message);
  assert.equal(page.WR.spec(), 'test:seg:10x0,5x0.25;deco:40xrural,60xurban,1xmotorway');
  const both = { kind: 'test', segments: [[10, 0]], lanes: [[20, { forward: 1, backward: 1 }]], deco };
  assert.equal(page.WR.spec(both), 'test:seg:10x0;lanes:20x1+1;deco:40xrural,60xurban,1xmotorway');
  // Either order, any case, round-trips to the same canonical config.
  const swapped = load({ search: '?world=' + encodeURIComponent('test:seg:10x0;deco:40xRural,60xURBAN,1xmotorway;lanes:20x1+1') });
  assert.equal(swapped.WR.error(), null);
  assert.deepEqual(host(swapped.WR.get()), host(load({ search: '?world=' + encodeURIComponent(page.WR.spec(both)) }).WR.get()));
  const next = load({ storage: page.storage });
  assert.equal(next.WR.active().deco, true);
  assert.equal(next.WR.active().label, 'Custom steer table with decoration');
  assert.equal(swapped.WR.active().label, 'Custom steer table with lane stamps and decoration');
  assert.equal(next.WR.decoAt(50).name, 'urban');
  assert.equal(next.WR.decoAt(5000).name, 'motorway');
  // Decoration is part of the world: its own saved-progress key.
  const plain = page.WR.progressSuffix('test:seg:10x0,5x0.25');
  const decorated = page.WR.progressSuffix(page.WR.spec());
  assert.notEqual(plain, decorated);
  assert.notEqual(decorated, page.WR.progressSuffix('test:seg:10x0,5x0.25;deco:40xrural,61xurban,1xmotorway'));
  // A rural-only table removes nothing but is kept: the world decorates itself.
  const ruralOnly = load({ search: '?world=test:seg:10x0;deco:5xrural' });
  assert.equal(ruralOnly.WR._deco(), true);
  assert.equal(ruralOnly.WR._decoAt(3), null);
});

test('invalid decoration tables are rejected', () => {
  const { WR } = load({ search: '?world=test:deco' });
  const cases = [
    ['test:seg:10x0;deco:', 'bad_spec'],
    ['test:seg:10x0;deco:10', 'bad_spec'],
    ['test:seg:10x0;deco:10xurban;deco:5xrural', 'bad_spec'],
    ['test:seg:10x0;deco:10x-urban', 'bad_spec'],
    ['test:deco;deco:10xurban', 'bad_spec'],
    ['test:seg:10x0;deco:10xcity', 'bad_deco'],
    ['test:seg:10x0;deco:0xurban', 'bad_deco'],
    ['test:seg:10x0;deco:100001xurban', 'bad_deco'],
    [{ kind: 'test', segments: [[10, 0]], deco: [] }, 'bad_deco'],
    [{ kind: 'test', segments: [[10, 0]], deco: [[10, 'urban', 1]] }, 'bad_deco'],
    [{ kind: 'test', test: 'basic', deco: [[10, 'urban']] }, 'bad_config'],
    [{ kind: 'rural', deco: [[10, 'urban']] }, 'bad_config'],
  ];
  for (const [input, code] of cases) {
    const r = WR.set(input);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.equal(r.code, code, JSON.stringify(input) + ' -> ' + r.code);
  }
  assert.deepEqual(host(WR.get()), { kind: 'test', test: 'deco' });
});

test('_decoNode rasters the live road for far trees; the car prunes it', async () => {
  const { WR } = load({ search: '?world=test:deco' });
  const { runCorridor, normalAt } = await import('../../packages/world-plan/index.js');
  const steer = (k) => WR._steer(k);
  const nodes = runCorridor({ x: 0, z: 0, a: 0 }, steer, 720).map((r) => ({ i: r.i, p: { x: r.x, z: r.z }, n: normalAt(r.a), w: WR.stampAt(r.i).w }));
  const seen = [];
  nodes.forEach((node, k) => {
    node.prev = nodes[k - 1] || null;
    seen.push(WR._decoNode(node));
  });
  assert.equal(seen[100], null, 'rural nodes keep the engine decoration');
  assert.equal(seen[200].name, 'urban');
  assert.equal(seen[450].name, 'suburban');
  assert.equal(seen[600], null);
  assert.ok(WR.live().clearCells > 1000, 'cells: ' + WR.live().clearCells);
  // A point `d` metres to the right of node k (negative: to the left).
  const beside = (k, d) => [nodes[k].p.x + nodes[k].n.x * d, nodes[k].p.z + nodes[k].n.z * d];
  const cleared = (k, d) => WR.clearAt(...beside(k, d));
  assert.equal(cleared(200, 100), true, 'urban: trees from 120 m past the edge');
  assert.equal(cleared(200, -100), true);
  assert.equal(cleared(300, 6.4 + 119), true);
  assert.equal(cleared(400, 40), true, 'suburban: trees from 45 m');
  assert.equal(cleared(480, -40), true);
  assert.equal(cleared(100, 30), false, 'rural before the zones');
  assert.equal(cleared(150, 60), false, 'the urban band stops at node 160');
  assert.equal(cleared(650, 30), false, 'rural after the zones');
  assert.equal(WR._clearAt(...beside(200, 100)), true);
  // The raster follows the car: cells cleared 300 nodes behind it are dropped.
  const road = { vehicleIndex: 400 };
  WR._engineAttach({ roadState: road });
  WR._engineUpdate(0.016);
  const kept = WR.live().clearCells;
  assert.ok(kept > 0);
  assert.equal(cleared(400, 40), true);
  road.vehicleIndex = 1000;
  WR._engineUpdate(0.016);
  assert.equal(WR.live().clearCells, 0);
  assert.equal(cleared(400, 40), false);
});

test('a content map fails closed when a guided world is loaded', () => {
  const { createSim } = require('../content/harness');
  const sim = createSim();
  const rural = sim.VC.map.check('synth-town-01', '2026.11');
  assert.notEqual(rural.code, 'map_mismatch', JSON.stringify(rural));
  sim.sandbox.WorldRoads = { active: () => ({ id: 'test:basic' }) };
  const guided = sim.VC.map.check('synth-town-01', '2026.11');
  assert.equal(guided.ok, false);
  assert.equal(guided.code, 'map_mismatch');
  assert.match(guided.message, /world "rural", loaded world "test:basic"/);
});
