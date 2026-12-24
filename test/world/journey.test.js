/**
 * Journeys in the WorldRoads facade (plan section D, M2), tested against the
 * BUILT bundle static/js/world.js in a fresh VM context per page load, and
 * against the package compiler it must reproduce.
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

const SEED = '3b2f86cd';
const LEGS = 'country@2km>suburban@1500m>urban@1km>highway';
const SPEC = 'journey:' + LEGS;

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

function loadJourney(spec) {
  return load({ search: '?world=' + encodeURIComponent(spec || SPEC), storage: makeStorage({ seed: SEED }) });
}

test('journey specs: parsed, canonical, validated', () => {
  const { WR } = load();
  const ok = host(WR.check('journey:country@2000m>suburban@1.5km>urban@1km>highway;hand:right'));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.deepEqual(ok.value, { kind: 'journey', journey: 'country@2km>suburban@1500m>urban@1km>highway', hand: 'right' });
  assert.equal(ok.spec, 'journey:country@2km>suburban@1500m>urban@1km>highway;hand:right');
  assert.match(ok.id, /^journey:v1-[0-9a-f]+\/rh$/);
  assert.equal(ok.suffix, '_world-' + ok.id.replace(/[^A-Za-z0-9_-]/g, '-'));
  assert.equal(ok.lanes, true);
  assert.equal(ok.deco, true);
  assert.equal(host(WR.check({ kind: 'journey', journey: LEGS })).spec, SPEC);
  for (const [bad, code] of [
    ['journey:', 'bad_spec'],
    ['journey:urban@100m>highway', 'bad_spec'],
    ['journey:highway@3km', 'bad_spec'],
    ['journey:moon@3km>urban', 'bad_spec'],
  ]) {
    const r = host(WR.check(bad));
    assert.equal(r.ok, false, bad);
    assert.equal(r.code, code, bad + ': ' + r.message);
  }
  assert.equal(host(WR.check({ kind: 'journey' })).code, 'bad_config');
  assert.equal(host(WR.check({ kind: 'highway', journey: LEGS })).code, 'bad_config');
  const l = host(WR.list());
  assert.deepEqual(l.journey.kinds, ['highway', 'suburban', 'urban', 'country', 'rural']);
});

test('a journey serves the package corridor and composes lanes, roadside and relief per leg', async () => {
  const { compileJourney } = await pkg();
  const { WR } = loadJourney();
  const a = host(WR.active());
  assert.equal(a.kind, 'journey');
  assert.equal(a.spec, SPEC);
  assert.equal(a.journey, LEGS);
  assert.equal(a.lanes, true);
  assert.equal(a.deco, true);
  assert.equal(WR._on(), true);
  const plan = compileJourney(SEED, SPEC);
  for (let k = 0; k < 2500; k++) {
    if (WR._steer(k) !== plan.corridor.steerAt(k)) assert.fail(`node ${k + 1}: ${WR._steer(k)} != ${plan.corridor.steerAt(k)}`);
  }
  const j = host(WR.journey());
  assert.equal(j.spec, SPEC);
  assert.equal(j.seed, SEED);
  assert.deepEqual(j.legs.map((l) => [l.kind, l.node0, l.node1]), plan.legs.map((l) => [l.kind, l.node0, l.node1]));
  assert.equal(j.leg, null);
  const legs = plan.legs;
  const mid = (l) => Math.floor((l.node0 + (l.node1 == null ? l.node0 + 400 : l.node1)) / 2);
  // Lanes and limits: each leg's own in its middle.
  assert.equal(WR.stampAt(mid(legs[0])).vmax, 22.2);
  assert.equal(WR.stampAt(mid(legs[1])).vmax, 13.9);
  assert.equal(WR.stampAt(mid(legs[2])).vmax, 13.9);
  assert.equal(WR.stampAt(mid(legs[3])).vmax, 36.1);
  assert.equal(WR.stampAt(mid(legs[3])).laneTotal, 3);
  // A slower leg's limit begins before its boundary, a faster one's at it.
  assert.equal(WR.stampAt(legs[1].node0 - 10).vmax, 13.9);
  assert.equal(WR.stampAt(legs[1].node0 - 40).vmax, 22.2);
  assert.equal(WR.stampAt(legs[3].node0 - 1).vmax, 13.9);
  assert.equal(WR.stampAt(legs[3].node0).vmax, 36.1);
  // Roadside: each leg's profile, the native one round every boundary.
  assert.deepEqual(legs.map((l) => WR.decoAt(mid(l)).name), ['rural', 'suburban', 'urban', 'motorway']);
  for (const l of legs.slice(1)) {
    assert.equal(WR.decoAt(l.node0 - 3).name, 'rural');
    assert.equal(WR.decoAt(l.node0 + 2).name, 'rural');
  }
  assert.equal(WR.decoAt(legs[2].node0 + 20).name, 'urban');
  // Relief: the first leg's rung, the others blended in at the boundaries.
  const t = host(WR._terrain('hard'));
  assert.equal(t.name, 'journey:hard');
  assert.deepEqual(t.journey.names, ['suburban:hard', 'urban:hard', 'highway:hard']);
  assert.equal(t.heightmap.heightScale, t.journey.profiles[0].heightScale);
  assert.equal(t.journey.live.first, 0);
  assert.equal(t.journey.live.bands.length, 2, 'country and suburban share the suburban ladder: no band between them');
  const bands = t.journey.live.bands;
  for (let b = 0; b < bands.length; b++) {
    assert.ok(bands[b].len >= 1 && bands[b].len <= 3500, JSON.stringify(bands[b]));
    if (b) assert.ok(bands[b].a >= bands[b - 1].a + bands[b - 1].len - 1e-9, 'bands do not overlap');
  }
  // suburban > urban: the longer suburban leg holds the band. The 39 m step
  // between the rungs' base levels wants 2.6 km; half the leg caps it.
  assert.ok(Math.abs(bands[0].a + bands[0].len - legs[1].u1) < 1e-9);
  assert.ok(Math.abs(bands[0].len - Math.min(39 / 0.015, (legs[1].u1 - legs[1].u0) / 2)) < 1e-9, String(bands[0].len));
  // urban > highway: the endless highway holds it, long enough for the 47 m
  // step between the rungs' base levels to add at most 1.5 %.
  assert.ok(Math.abs(bands[1].a - legs[2].u1) < 1e-9);
  assert.ok(Math.abs(bands[1].len - 47 / 0.015) < 1e-9, String(bands[1].len));
  assert.deepEqual(host(WR.active().relief).legs, ['suburban:hard', 'suburban:hard', 'urban:hard', 'highway:hard']);
});

test('the leg event follows the car across boundaries', async () => {
  const { WR } = loadJourney();
  const seen = [];
  WR.on('leg', (e) => seen.push(host(e)));
  const road = { vehicleIndex: 0 };
  WR._engineAttach({ roadState: road });
  WR._engineUpdate(0.016);
  const legs = host(WR.journey()).legs;
  road.vehicleIndex = legs[1].node0 - 1;
  WR._engineUpdate(0.016);
  road.vehicleIndex = legs[1].node0;
  WR._engineUpdate(0.016);
  road.vehicleIndex = legs[3].node0 + 5;
  WR._engineUpdate(0.016);
  assert.deepEqual(seen.map((e) => [e.index, e.kind, e.from]), [[0, 'country', null], [1, 'suburban', 0], [3, 'highway', 1]]);
  assert.equal(host(WR.journey()).leg, 3);
});

test('suburban and urban legs plan their buildings inside their legs only', async () => {
  const { compileJourney, runCorridor } = await pkg();
  const { WR } = loadJourney();
  const plan = compileJourney(SEED, SPEC);
  const legs = plan.legs;
  const count = legs[3].node0 + 200;
  const origin = { x: 0, z: 0, a: Math.PI / 2 };
  const poses = runCorridor(origin, plan.corridor.steerAt, count);
  WR._engineBegin({ seed: SEED, initial: 0 });
  let prev = null;
  for (let i = 0; i <= count; i++) {
    const q = poses[i];
    const node = { i, p: { x: q.x, y: 0, z: q.z }, a: q.a, n: { x: Math.sin(q.a), y: 0, z: -Math.cos(q.a) }, w: 3.25, prev };
    WR._decoNode(node);
    prev = node;
  }
  const m = host(WR.scenery.state()).map;
  assert.equal(m.kind, 'journey');
  assert.equal(m.violations, 0);
  assert.deepEqual(m.legs.map((l) => [l.leg, l.kind]), [[1, 'suburb'], [2, 'urban']]);
  for (const l of m.legs) {
    assert.ok(l.aligned, 'leg ' + l.leg + ' placed');
    assert.ok(l.totals.buildings > 0, 'leg ' + l.leg + ' has buildings');
    assert.equal(l.totals.violations, 0);
  }
  assert.ok(WR.live().builtCells > 0);
});
