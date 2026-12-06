/**
 * Open worlds (worlds-plan.md WP20-WP22, Appendices X-Z): the registry's pack pins, the
 * loader and the facade on an open world, tested against the BUILT bundle
 * static/js/world.js in a VM context per page load. fetch() is stubbed with
 * the committed files under worlds/, optionally tampered with.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repo = path.join(__dirname, '..', '..');
const WORLD = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const API = fs.readFileSync(path.join(repo, 'static/js/api.js'), 'utf8');

const PACK = 'ingolstadt-01@2026.12';
const SPEC = 'open:' + PACK;
const WORLD_DIR = 'worlds/ingolstadt-01/2026.12/';
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const MANIFEST = JSON.parse(read(WORLD_DIR + 'manifest.json'));

// Independent of the bundle: node:crypto and a canonical JSON of our own.
const sha = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');
function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

/** fetch() over the repo; `files` replaces a file's text (or { status } / { throws }). */
function repoFetch(files, log) {
  const o = files || {};
  return (url) => {
    const rel = String(url).replace(/^\.\//, '');
    if (log) log.push(rel);
    const name = rel.split('/').pop();
    const over = Object.prototype.hasOwnProperty.call(o, name) ? o[name] : undefined;
    if (over && over.throws) return Promise.reject(new Error(over.throws));
    if (over && over.status) return Promise.resolve({ ok: false, status: over.status, text: () => Promise.resolve('') });
    let text = typeof over === 'string' ? over : null;
    if (text === null) {
      try {
        text = read(rel);
      } catch (_e) {
        return Promise.resolve({ ok: false, status: 404, text: () => Promise.resolve('') });
      }
    }
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(text) });
  };
}

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => Array.from(m.keys()),
  };
}

/** Load world.js as a page would (and api.js after it with opts.api). opts: search, fetch (false: none), storage, api. */
function load(opts) {
  const o = opts || {};
  const search = o.search == null ? '?world=' + SPEC : o.search;
  const warnings = [];
  const errors = [];
  const listeners = [];
  const location = { search, href: 'http://localhost:3000/' + search, origin: 'http://localhost:3000', reload() {} };
  const sandbox = {
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => errors.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: o.storage || makeStorage(),
    location,
    history: { state: null, replaceState: (_s, _t, url) => { location.href = String(url); location.search = new URL(location.href).search; } },
    setInterval: () => 0,
    setTimeout: () => 0,
    addEventListener: (type, fn) => listeners.push([type, fn]),
  };
  if (o.fetch !== false) sandbox.fetch = o.fetch || repoFetch();
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(WORLD, sandbox);
  const events = [];
  for (const type of ['load', 'loadError', 'edge', 'wrongWay']) sandbox.WorldRoads.on(type, (e) => events.push([type, host(e)]));
  const fire = (type) => listeners.filter((l) => l[0] === type).forEach((l) => l[1]());
  let apiEvents = null;
  if (o.api) {
    vm.runInContext(API, sandbox);
    apiEvents = [];
    sandbox.PromptDriveBridge.on('any', (event, payload) => apiEvents.push([event, host(payload)]));
  }
  return { WR: sandbox.WorldRoads, PD: sandbox.PromptDrive, bridge: sandbox.PromptDriveBridge, events, apiEvents, warnings, errors, storage: sandbox.localStorage, fire };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** Let the stubbed fetches and the loader's promise chain run. */
async function settle(WR) {
  for (let i = 0; i < 500 && WR.open() && WR.open().state === 'loading'; i++) await new Promise((r) => setImmediate(r));
  return host(WR.open());
}

test('the registry pins the committed Ingolstadt pack for the open world', () => {
  const { WR } = load({ fetch: () => new Promise(() => {}) });
  const o = host(WR.open());
  assert.equal(o.state, 'loading');
  assert.equal(o.spec, SPEC);
  assert.equal(o.hand, 'right');
  assert.equal(o.world.sha256, sha(canonical(MANIFEST)), 'the pack id');
  assert.deepEqual([o.world.id, o.world.version], [MANIFEST.id, MANIFEST.version]);
  for (const f of ['LICENSE', 'NOTICE.md']) assert.equal(sha(read(WORLD_DIR + f)), MANIFEST.files[f].sha256, f);
  // The same pack the Ingolstadt map world stands on.
  const m = load({ search: '?map=' + PACK, fetch: () => new Promise(() => {}) });
  assert.equal(host(m.WR.map()).world.sha256, o.world.sha256);
  const list = host(WR.list());
  assert.deepEqual(list.open.map((e) => [e.spec, e.pack, e.hand, e.world]), [
    [SPEC, PACK, 'right', PACK],
    ['open:' + BIG, BIG, 'right', BIG],
  ]);
});

// WP26 (worlds-plan Appendix AE): the 10 x 10 km pack, indexed by region.
const BIG = 'ingolstadt-10k@2026.12';
const BIG_DIR = 'worlds/ingolstadt-10k/2026.12/';

test('the registry pins the committed 10 x 10 km pack, which loads with a regional index', async () => {
  const manifest = JSON.parse(read(BIG_DIR + 'manifest.json'));
  for (const f of ['LICENSE', 'NOTICE.md']) assert.equal(sha(read(BIG_DIR + f)), manifest.files[f].sha256, f);
  assert.equal(fs.existsSync(path.join(repo, BIG_DIR, 'source.osm.json.gz')), true, 'the source is kept, for world:check');
  const page = load({ search: '?world=open:' + BIG, fetch: repoFetch({}) });
  const { WR } = page;
  const pinned = host(WR.open());
  assert.equal(pinned.world.sha256, sha(canonical(manifest)), 'the pack id');
  assert.equal(pinned.hand, 'right');
  assert.equal(WR._suffix(), '_world-open-ingolstadt-10k-2026-12');
  const o = await settle(WR);
  assert.equal(o.state, 'ready', JSON.stringify(o.error));
  assert.equal(o.index.regional, true);
  assert.equal(o.index.streets > 10000, true);
  assert.equal(o.index.buildings > 30000, true);
  assert.equal(o.index.lazy.padFar, 0);
  // The start pose stands on a carriageway, computed on demand.
  assert.equal(WR._openGround(o.start.x, o.start.z), 0);
  // The first placement is the start pose; a Reset 4.5 km out snaps to a street there.
  WR._openPose(0, 0, 0);
  const far = host(WR._openPose(4500, -4500, 0));
  assert.equal(WR._openGround(far.x, far.z), 0);
  assert.equal(Math.hypot(far.x - 4500, far.z + 4500) < 300, true);
});

test('an open world holds the engine until its pack checks out, then indexes it', async () => {
  const fetched = [];
  const page = load({ fetch: repoFetch({}, fetched) });
  const { WR } = page;
  // Known before the pack arrives: the engine reads these while it starts.
  assert.equal(WR._on(), true);
  assert.equal(WR._open(), true);
  assert.equal(WR._hand(), -1, 'right-hand traffic, pinned');
  assert.equal(WR._lanes(), false, 'the dummy road has no lane table');
  assert.equal(WR._deco(), false);
  assert.equal(WR._suffix(), '_world-open-ingolstadt-01-2026-12');
  const p0 = host(WR._pose0());
  assert.deepEqual([p0.x, p0.z], [-25000, 0], 'the dummy road starts 25 km west of the town');
  assert.equal(Math.abs(p0.a - Math.PI) < 1e-12, true, 'heading away from it');
  assert.equal(WR._steer(10), 0, 'and runs straight');
  assert.equal(WR._steer(5000), 0);
  assert.equal(WR._terrain().roadWidth > 0, true);
  assert.equal(WR.active().id, SPEC);
  assert.equal(WR.map(), null, 'an open world is not a map world');
  assert.equal(WR._openGround(0, 0), 2, 'no streets before the pack is indexed');
  assert.equal(WR._openPose(0, 0, 0), null);
  assert.equal(WR._openLane(), null);
  let runs = 0;
  assert.equal(WR._defer(() => { runs += 1; }), true, 'generate() waits');
  assert.equal(WR._defer(() => { runs += 10; }), true, 'only the latest run is kept');

  const o = await settle(WR);
  assert.equal(o.state, 'ready', JSON.stringify(o.error));
  assert.equal(runs, 10, 'the engine was released once');
  assert.equal(WR._defer(() => { runs += 100; }), false, 'later generate() calls go ahead');
  assert.equal(runs, 10);
  assert.deepEqual(fetched.sort(), ['manifest.json', 'LICENSE', 'NOTICE.md', 'network.json', 'areas.json'].map((f) => WORLD_DIR + f).sort(), 'the pack alone, no map chain');
  assert.deepEqual(o.licence, { id: 'ODbL-1.0', attribution: MANIFEST.licence.attribution });
  assert.equal(o.index.streets > 2000, true);
  assert.equal(o.index.buildings > 5000, true);
  assert.equal(o.index.water, 10, "the Danube and the pack's ponds");
  assert.equal(o.tile, 250);
  assert.equal(o.start.source, 'pack');
  const loads = page.events.filter((e) => e[0] === 'load');
  assert.equal(loads.length, 1);
  assert.equal(loads[0][1].state, 'ready');

  // The start pose: on a carriageway, in the right-hand lane of its legal direction.
  const s = o.start;
  assert.equal(WR._openGround(s.x, s.z), 0);
  const first = host(WR._openPose(1e6, 1e6, 0));
  assert.deepEqual([first.x, first.z].map((v) => Math.round(v * 100) / 100).concat(Math.round(first.h * 1000) / 1000), [s.x, s.z, s.h], 'the first placement is the start pose');
  // Later placements (Reset) snap to the nearest street, along it.
  const snap = host(WR._openPose(s.x + 3, s.z + 40, s.h));
  assert.equal(WR._openGround(snap.x, snap.z), 0);
  assert.equal(Math.hypot(snap.x - s.x, snap.z - s.z) < 60, true);
  assert.equal(host(WR.open()).placed, 2);
  // Far outside the pack: nothing to stand on but the ground.
  assert.equal(WR._openGround(-25000, 0), 2);
  assert.equal(WR._openGround(5000, 5000), 2);
});

test('openStart sets the start pose for one load and is never stored', async () => {
  const storage = makeStorage();
  const { WR } = load({ search: '?world=' + SPEC + '&openStart=305,516,1.104', storage });
  const o = await settle(WR);
  assert.equal(o.state, 'ready');
  assert.deepEqual(o.start, { x: 305, z: 516, h: 1.104, street: null, source: 'query', moved: false });
  assert.equal(storage.keys().some((k) => /openStart|305/.test(String(storage.getItem(k)))), false);
  const bad = load({ search: '?world=' + SPEC + '&openStart=1,2' });
  assert.equal((await settle(bad.WR)).start.source, 'pack');
  assert.ok(bad.warnings.some((w) => /openStart/.test(w)));
});

/** The pack's open index, built in Node from the committed files (the bundle builds the same one). */
let packIndexMemo = null;
async function packIndex() {
  if (packIndexMemo) return packIndexMemo;
  const T = await import('../../packages/world-plan/src/open/tiles.js');
  const { decodeWorldPack } = await import('../../packages/world-plan/src/pack/pack.js');
  const files = {};
  for (const f of fs.readdirSync(path.join(repo, WORLD_DIR))) if (!f.startsWith('source')) files[f] = read(WORLD_DIR + f);
  const res = decodeWorldPack(files);
  assert.ok(res.ok, 'the committed pack decodes');
  packIndexMemo = T.owIndex(res.world);
  return packIndexMemo;
}

/** Street s's own carriageway, past its junction pads: [from, to] metres along it. */
function ribbonSpan(s) {
  return [s.padStart ? s.padStart.cut : 0, s.length - (s.padEnd ? s.padEnd.cut : 0)];
}

/** Attach a stand-in engine whose car stands at pose p; returns step(x, z, h, v): move it and run one frame. */
function drive(WR, p) {
  const ego = { position: { x: p.x, y: 0, z: p.z }, heading: p.h, speed: 0 };
  WR._engineAttach({ roadState: { vehicleIndex: 0 }, ego });
  const step = (x, z, h, v) => {
    Object.assign(ego.position, { x, z });
    ego.heading = h;
    ego.speed = v;
    WR._engineUpdate(0.016);
  };
  step(p.x, p.z, p.h, 0);
  return step;
}

const POSE_KEY = 'pd-open-pose:' + PACK;

test('the odometer runs from the saved pose, which a reload starts at', async () => {
  const storage = makeStorage();
  const page = load({ storage });
  const { WR } = page;
  const o = await settle(WR);
  assert.equal(o.start.source, 'pack');
  assert.equal(o.saved, null);
  assert.equal(WR._openKerb, 0.1, 'a sidewalk stands 10 cm above the ground');
  assert.equal(WR._openNode(), null, 'no car yet');
  const s = o.start;
  const step = drive(WR, s);
  // Saved as soon as the car is on the network.
  const first = JSON.parse(storage.getItem(POSE_KEY));
  assert.deepEqual([first.v, first.x, first.z, first.metres], [1, s.x, s.z, 0]);
  // 30 m along the start heading, a metre a frame.
  for (let k = 1; k <= 30; k++) step(s.x + Math.sin(s.h) * k, s.z + Math.cos(s.h) * k, s.h, 10);
  const node = host(WR._openNode());
  assert.ok(Math.abs(node.dist - 30) < 1e-6, String(node.dist));
  assert.equal(node.wrongWay, false);
  assert.equal(host(WR.open()).car.odometer, 30);
  // A reset's jump is not driven.
  step(s.x + 500, s.z, s.h, 0);
  assert.ok(Math.abs(WR._openNode().dist - 30) < 1e-6);
  step(s.x + Math.sin(s.h) * 30, s.z + Math.cos(s.h) * 30, s.h, 0);
  // Saves are throttled; the page hiding saves at once.
  assert.equal(JSON.parse(storage.getItem(POSE_KEY)).metres, 0);
  page.fire('pagehide');
  const saved = JSON.parse(storage.getItem(POSE_KEY));
  assert.equal(saved.metres, 30);
  assert.ok(Math.hypot(saved.x - (s.x + Math.sin(s.h) * 30), saved.z - (s.z + Math.cos(s.h) * 30)) < 0.01);

  // A reload starts where the car was, and the odometer runs on.
  const again = load({ storage });
  const o2 = await settle(again.WR);
  assert.equal(o2.start.source, 'saved');
  assert.deepEqual([o2.start.x, o2.start.z], [saved.x, saved.z]);
  assert.deepEqual(o2.saved, { x: saved.x, z: saved.z, h: saved.h, metres: 30 });
  const p = host(again.WR._openPose(0, 0, 0));
  assert.ok(Math.hypot(p.x - saved.x, p.z - saved.z) < 1e-9, 'the car is placed at the saved pose');
  // The engine places the car a second time while it starts, where the first put it: the saved pose stays,
  // though it is off its lane's centre.
  const p2 = host(again.WR._openPose(p.x + 0.2, p.z, p.h));
  assert.deepEqual([p2.x, p2.z, p2.h], [p.x, p.z, p.h]);
  assert.ok(Math.abs(host(again.WR.locate(p.x, p.z, p.h)).laneOffset) > 0.01, 'the saved pose is off the lane centre');
  const step2 = drive(again.WR, p);
  step2(p.x + Math.sin(p.h) * 5, p.z + Math.cos(p.h) * 5, p.h, 10);
  assert.ok(Math.abs(again.WR._openNode().dist - 35) < 1e-6);
  // &openStart= wins over the saved pose.
  const q = load({ search: '?world=' + SPEC + '&openStart=305,516,1.104', storage });
  assert.equal((await settle(q.WR)).start.source, 'query');
  // A saved pose with no street near it falls back to the pack's start.
  const far = makeStorage();
  far.setItem(POSE_KEY, JSON.stringify({ v: 1, x: 5000, z: 5000, h: 0, metres: 12 }));
  assert.equal((await settle(load({ storage: far }).WR)).start.source, 'pack');
  // A malformed one is ignored.
  const bad = makeStorage();
  bad.setItem(POSE_KEY, '{"v":1,"x":"a"}');
  assert.equal((await settle(load({ storage: bad }).WR)).saved, null);
  // openForget drops it and stops saving for this page.
  assert.equal(again.WR.openForget(), true);
  assert.equal(storage.getItem(POSE_KEY), null);
  step2(p.x + Math.sin(p.h) * 10, p.z + Math.cos(p.h) * 10, p.h, 10);
  again.fire('pagehide');
  assert.equal(storage.getItem(POSE_KEY), null, 'not saved again after openForget');
  assert.equal(again.WR.openForget(), false);
});

test('locate names the street at any point; wrong way on a one-way street, with hysteresis', async () => {
  const page = load();
  const { WR } = page;
  const o = await settle(WR);
  const s = o.start;
  const l = host(WR.locate(s.x, s.z, s.h));
  assert.equal(l.dir, 'forward', 'the start pose drives its street the legal way');
  assert.equal(l.ground, 0);
  assert.equal(l.wrongWay, false);
  assert.equal(WR.locate(5000, 5000, 0), null);
  assert.equal(WR.locate('a', 0, 0), null);
  // A one-way street: the first point of a 10 m grid on its centre line, on
  // its own carriageway (2 m clear of its junction pads).
  const ix = await packIndex();
  let one = null;
  for (let x = -1200; x <= 1200 && !one; x += 10) {
    for (let z = -1200; z <= 1200 && !one; z += 10) {
      const c = WR.locate(x, z, 0);
      if (!c || c.legal === 0 || c.d >= 0.5 || c.cls === 'service' || WR._openGround(x, z) !== 0) continue;
      const span = ribbonSpan(ix.streets[c.street]);
      if (ix.streets[c.street].id === c.edge && c.along > span[0] + 2 && c.along < span[1] - 2) one = { x, z, c: host(c) };
    }
  }
  assert.ok(one, 'Ingolstadt has one-way streets');
  const legal = one.c.streetHeading + (one.c.legal < 0 ? Math.PI : 0);
  assert.equal(host(WR.locate(one.x, one.z, legal)).wrongWay, false);
  assert.equal(host(WR.locate(one.x, one.z, legal + Math.PI)).wrongWay, true);
  const step = drive(WR, { x: one.x, z: one.z, h: legal });
  step(one.x, one.z, legal, 5);
  assert.equal(host(WR._openNode()).wrongWay, false);
  // Turned round, but slower than 2 m/s: not yet.
  step(one.x, one.z, legal + Math.PI, 1);
  assert.equal(host(WR._openNode()).wrongWay, false);
  step(one.x, one.z, legal + Math.PI, 5);
  assert.equal(host(WR._openNode()).wrongWay, true);
  assert.equal(host(WR.open()).car.wrongWay, true);
  // Half-way round (1.5 rad) it stays on; within 1.4 rad of the legal way it goes off.
  step(one.x, one.z, legal + 1.5, 5);
  assert.equal(host(WR._openNode()).wrongWay, true);
  step(one.x, one.z, legal + 1.2, 5);
  assert.equal(host(WR._openNode()).wrongWay, false);
  const ww = page.events.filter((e) => e[0] === 'wrongWay').map((e) => e[1].wrongWay);
  assert.deepEqual(ww, [true, false]);
  assert.equal(page.events.find((e) => e[0] === 'wrongWay')[1].edge, one.c.edge);
});

test('no wrong-way warning in a junction pad, where the highest-ranked street wins the lookup', async () => {
  const page = load();
  const { WR } = page;
  await settle(WR);
  const ix = await packIndex();
  /** The point `along` metres along street s's centre line, and the street's heading there. */
  const at = (s, along) => {
    const p = s.pts;
    let acc = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      if (acc + l >= along || i + 4 >= p.length) {
        const u = l ? Math.min(1, (along - acc) / l) : 0;
        return { x: p[i] + u * (p[i + 2] - p[i]), z: p[i + 1] + u * (p[i + 3] - p[i + 1]), h: Math.atan2(p[i + 2] - p[i], p[i + 3] - p[i + 1]) };
      }
      acc += l;
    }
    return null;
  };
  // A one-way street whose start lies in a pad at least 4 m deep, found on
  // that street half-way into the pad, with a carriageway of its own.
  let found = null;
  for (const s of ix.streets) {
    if (found) break;
    const legal = s.lanesF > 0 && s.lanesB === 0 ? 1 : s.lanesB > 0 && s.lanesF === 0 ? -1 : 0;
    if (!legal || !s.padStart || s.padStart.cut < 4 || s.cls === 'service') continue;
    const span = ribbonSpan(s);
    if (span[1] - span[0] < 20) continue;
    const inPad = at(s, s.padStart.cut / 2);
    const onRibbon = at(s, (span[0] + span[1]) / 2);
    const c = host(WR.locate(inPad.x, inPad.z, inPad.h));
    if (!c || c.edge !== s.id || c.ground !== 0) continue;
    found = { s, legal, inPad, onRibbon };
  }
  assert.ok(found, 'Ingolstadt has a one-way street found in its own start pad');
  const { s, legal, inPad, onRibbon } = found;
  const against = (p) => p.h + (legal > 0 ? Math.PI : 0);
  assert.equal(host(WR.locate(inPad.x, inPad.z, against(inPad))).wrongWay, true, 'the lookup alone says wrong way');
  const step = drive(WR, { x: inPad.x, z: inPad.z, h: against(inPad) });
  for (let k = 0; k < 5; k++) step(inPad.x, inPad.z, against(inPad), 8);
  assert.equal(host(WR._openNode()).wrongWay, false, 'no warning in the pad');
  assert.equal(host(WR.open()).car.street.edge, s.id, 'found on the one-way street');
  // The same street warns on its own carriageway.
  for (let k = 0; k < 5; k++) step(onRibbon.x, onRibbon.z, against(onRibbon), 8);
  assert.equal(host(WR._openNode()).wrongWay, true);
  assert.deepEqual(page.events.filter((e) => e[0] === 'wrongWay').map((e) => [e[1].wrongWay, e[1].edge]), [[true, s.id]]);
});

/** Engine handles for the API: the dummy road stands still, the car is at pose p. */
function apiHandles(p) {
  const dummy = { i: 0, p: { x: -25000, y: 0, z: 0 }, ps: [], ns: [], prev: null, next: null };
  return {
    roadState: { head: dummy, vehicleNode: dummy, vehicleIndex: 0, nodes: [dummy] },
    ego: { position: { x: p.x, y: 50, z: p.z }, heading: p.h, speed: 12, steer: 0, onRoad: true, wrongWay: false, headlights: false },
    autodrive: { value: false },
    vehicleConfig: { value: { mode: 0, type: 'Roadster' } },
    sceneConfig: { value: { sceneName: 'Hills', skin: 'default', weatherIndex: 4 } },
    units: { Units: 1 },
  };
}

test('PromptDrive.world on an open world: position, road, geography and telemetry follow the street', async () => {
  const page = load({ api: true });
  const PD = page.PD;
  assert.equal(PD.world.toLocal(48.76, 11.42).error, 'not_ready', 'still loading');
  const o = await settle(page.WR);
  assert.equal(host(PD.world.info()).value.open.state, 'ready');
  const s = o.start;
  const h = apiHandles(s);
  page.bridge.attach(h);
  page.WR._engineAttach({ roadState: h.roadState, ego: h.ego });
  page.WR._engineUpdate(0.016);
  const want = host(page.WR.locate(s.x, s.z, s.h));
  const pos = host(PD.world.position()).value;
  assert.deepEqual([pos.world, pos.kind, pos.node, pos.t, pos.s], [SPEC, 'open', null, null, null]);
  assert.equal(pos.edge, want.edge);
  assert.equal(pos.lateral, want.lateral, 'the same owLocate the facade runs');
  assert.ok(Math.abs(pos.lateral) < 5, 'in a lane of its street');
  assert.equal(pos.street.name, want.name);
  assert.equal(pos.street.dir, 'forward');
  assert.equal(pos.ground, 0);
  assert.equal(pos.wrongWay, false);
  assert.equal(pos.odometer, 0);
  const geo = page.WR.toWgs84(s.x, s.z);
  assert.deepEqual([pos.lat, pos.lon], [geo.lat, geo.lon]);
  // toLocal / toWgs84 on the pack's projection.
  const l = host(PD.world.toLocal(geo.lat, geo.lon)).value;
  assert.ok(Math.hypot(l.x - s.x, l.z - s.z) < 1e-6);
  // road(): the car's street; road({ x, z, heading }) any point's; no nodes.
  assert.equal(PD.world.road().value.edge, want.edge);
  const r = host(PD.world.road({ x: s.x, z: s.z, heading: s.h })).value;
  assert.equal(r.edge, want.edge);
  assert.equal(r.ground, 0);
  assert.equal(PD.world.road({ x: 5000, z: 5000 }).value, null, 'no street within reach');
  assert.equal(PD.world.road(12).error, 'bad_value');
  assert.equal(PD.world.road({ x: 'a', z: 0 }).error, 'bad_value');
  // Telemetry: the street under the car.
  const t = host(PD.telemetry.state()).road;
  assert.deepEqual([t.node, t.hand, t.edge, t.name, t.dir, t.ground, t.odometer], [null, 'right', want.edge, want.name, 'forward', 0, 0]);
  assert.equal(t.maxspeedKmh, want.vmaxKmh);
  assert.deepEqual([t.lat, t.lon], [geo.lat, geo.lon]);
  // 20 m on: the odometer.
  h.ego.position = { x: s.x + Math.sin(s.h) * 20, y: 50, z: s.z + Math.cos(s.h) * 20 };
  page.WR._engineUpdate(0.016);
  assert.equal(host(PD.world.position()).value.odometer, 20);
  assert.equal(host(PD.health()).value.engine, 'running');
});

test('PromptDrive reports an open world whose pack failed its check', async () => {
  const page = load({ api: true, fetch: repoFetch({ 'areas.json': { status: 404 } }) });
  const o = await settle(page.WR);
  assert.equal(o.state, 'failed');
  const errs = page.apiEvents.filter((e) => e[0] === 'worldError').map((e) => e[1]);
  assert.equal(errs.length, 1);
  assert.deepEqual([errs[0].kind, errs[0].code, errs[0].file], ['load', 'fetch_failed', 'areas.json']);
  const h = host(page.PD.health()).value;
  assert.equal(h.engine, 'error');
  assert.equal(h.attached, false);
  assert.equal(h.error.title, 'Open world not loaded');
  assert.match(h.error.message, /^open:ingolstadt-01@2026\.12: fetch_failed \(areas\.json\)/);
  assert.equal(page.PD.world.toLocal(48.77, 11.43).error, 'no_geo');
  assert.equal(host(page.PD.world.info()).value.open.error.code, 'fetch_failed');
});

test('network traffic (WP25): the autopilot follows a vehicle on its line, and a failed pack has no traffic', async () => {
  const page = load();
  const o = await settle(page.WR);
  assert.equal(o.state, 'ready');
  const K = page.WR._openTraffic;
  assert.equal(K.ready(), true);
  assert.equal(K.failed(), null);
  assert.equal(K.sim(), null, 'made by the traffic manager, not at load');
  const sim = K.create('test');
  assert.ok(sim);
  assert.equal(K.create('other'), sim, 'one simulation per page');
  const s = o.start;
  // The autopilot plans its line; with no traffic ahead it is not capped.
  const t0 = page.WR._openDrive(s.x, s.z, s.h, 0, 1 / 60);
  assert.ok(t0 && t0.speed > 3, 'free speed ' + (t0 && t0.speed));
  const ego = { x: s.x, z: s.z, h: s.h, v: 0, length: 4.2, width: 1.8, cOff: 1.4 };
  K.step(1 / 60, ego);
  assert.equal(sim.ego.cap, null);
  // A stopped vehicle 12 m ahead on the autopilot's own line.
  const p = K.eventPose(s.x, s.z, s.h, 12, 1);
  assert.equal(p.ok, true, p.message);
  const v = K.add({ x: p.x, z: p.z, h: p.h, stopped: true });
  assert.ok(v);
  K.step(1 / 60, ego);
  assert.equal(sim.ego.cap && sim.ego.cap.why, 'follow');
  assert.equal(sim.ego.cap.lead, v.id);
  const t1 = page.WR._openDrive(s.x, s.z, s.h, 0, 1 / 60);
  assert.ok(t1.speed < t0.speed, 'capped: ' + t1.speed + ' < ' + t0.speed);
  assert.equal(host(page.WR.open()).drive.cap, 'follow');
  assert.equal(host(page.WR.open()).traffic.vehicles, 1);
  assert.deepEqual(host(K.state()).map((q) => [q.id, q.mode]), [[v.id, 'stopped']]);
  // A lane the street does not have.
  assert.equal(K.eventPose(s.x, s.z, s.h, 30, 9).ok, false);
  assert.equal(K.remove(v.id), true);
  K.step(1 / 60, ego);
  assert.equal(sim.ego.cap, null);

  // A failed pack: no simulation, the failure named.
  const bad = load({ fetch: repoFetch({ 'areas.json': { status: 404 } }) });
  await settle(bad.WR);
  const KB = bad.WR._openTraffic;
  assert.equal(KB.ready(), false);
  assert.equal(KB.failed().code, 'fetch_failed');
  assert.equal(KB.create('test'), null);
  assert.deepEqual(host(KB.state()), []);
  assert.equal(KB.eventPose(0, 0, 0, 100, 1).ok, false);
  // Not an open world: no traffic on the network.
  const rural = load({ search: '?world=rural', fetch: () => new Promise(() => {}) });
  assert.equal(rural.WR._openTraffic.ready(), false);
  assert.equal(rural.WR._openTraffic.failed(), null);
  assert.equal(rural.WR._openTraffic.create('test'), null);
});

test('the rural road and map worlds are not open worlds', () => {
  for (const search of ['', '?world=rural', '?map=' + PACK, '?world=urban', '?world=highway']) {
    const { WR } = load({ search, fetch: () => new Promise(() => {}) });
    assert.equal(WR._open(), false, search);
    assert.equal(WR.open(), null, search);
    assert.equal(WR._openGround(0, 0), 2, search);
    assert.equal(WR._openPose(0, 0, 0), null, search);
    assert.equal(WR._openLane(), null, search);
    assert.equal(WR._openNode(), null, search);
    assert.equal(WR.locate(0, 0, 0), null, search);
    assert.equal(WR.openForget(), false, search);
  }
});

/** Expect a load that fails closed with `code` on `file`. */
async function expectBlocked(page, code, file) {
  let runs = 0;
  assert.equal(page.WR._defer(() => { runs += 1; }), true);
  const o = await settle(page.WR);
  assert.equal(o.state, 'failed');
  assert.equal(o.error.code, code, JSON.stringify(o.error));
  assert.equal(o.error.file, file, JSON.stringify(o.error));
  assert.equal(typeof o.error.message, 'string');
  assert.equal(runs, 0, 'the engine never builds a road');
  assert.equal(page.WR._defer(() => { runs += 1; }), true, 'and keeps waiting');
  assert.equal(runs, 0);
  assert.equal(page.WR._openGround(0, 0), 2);
  assert.equal(page.WR._openPose(0, 0, 0), null);
  const errs = page.events.filter((e) => e[0] === 'loadError').map((e) => e[1]);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].code, code);
  assert.equal(errs[0].file, file);
  assert.ok(page.errors.some((e) => /not loaded/.test(e)), 'logged');
}

test('a tampered, missing or unreadable pack file blocks the load', async () => {
  const manifest = JSON.parse(JSON.stringify(MANIFEST));
  manifest.report.network.edges += 1;
  await expectBlocked(load({ fetch: repoFetch({ 'manifest.json': JSON.stringify(manifest) }) }), 'hash_mismatch', 'manifest.json');
  await expectBlocked(load({ fetch: repoFetch({ LICENSE: read(WORLD_DIR + 'LICENSE') + 'x' }) }), 'hash_mismatch', 'LICENSE');
  await expectBlocked(load({ fetch: repoFetch({ 'network.json': read(WORLD_DIR + 'network.json').replace('"primary"', '"secondary"') }) }), 'hash_mismatch', 'network.json');
  await expectBlocked(load({ fetch: repoFetch({ 'areas.json': { status: 404 } }) }), 'fetch_failed', 'areas.json');
  await expectBlocked(load({ fetch: repoFetch({ 'network.json': { throws: 'offline' } }) }), 'fetch_failed', 'network.json');
  await expectBlocked(load({ fetch: false }), 'fetch_failed', 'manifest.json');
  // Re-formatting the manifest keeps its content, so its hash: still loads.
  const page = load({ fetch: repoFetch({ 'manifest.json': JSON.stringify(MANIFEST, null, 1) }) });
  assert.equal((await settle(page.WR)).state, 'ready');
});

test('open world configs', () => {
  const { WR } = load({ search: '', fetch: false });
  const c = host(WR.check(SPEC));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.deepEqual(c.value, { kind: 'open', pack: PACK });
  assert.equal(c.id, SPEC);
  assert.equal(c.suffix, '_world-open-ingolstadt-01-2026-12');
  assert.equal(c.hand, 'right');
  assert.equal(host(WR.check({ kind: 'open', pack: 'nowhere-01@2026.12' })).code, 'unknown_pack');
  assert.equal(host(WR.check({ kind: 'open' })).code, 'bad_config');
  assert.equal(host(WR.check({ kind: 'open', pack: PACK, segments: [[10, 0]] })).code, 'bad_config');
  assert.equal(host(WR.check({ kind: 'open', pack: PACK, hand: 'left' })).ok, false, 'the pack pins the hand');
  assert.equal(host(WR.check({ kind: 'urban', pack: PACK })).code, 'bad_config');
  assert.equal(WR.open(), null, 'the rural road has no open world');
  const set = host(WR.set({ kind: 'open', pack: PACK }));
  assert.deepEqual(set, { ok: true, value: { kind: 'open', pack: PACK } });
  assert.equal(WR.spec(), SPEC);
});

test('walls: a wheel near a building or the town edge gets the engine\'s wall fields, measured for the car\'s body', async () => {
  const { WR } = load();
  await settle(WR);
  const ix = await packIndex();
  const T = await import('../../packages/world-plan/src/open/tiles.js');
  const wheels = { length: 2.75, widthHalf: 0.68 };
  // A solid building's face: walk out from its first edge's midpoint.
  const b = ix.buildings.find((q) => q.solid && Math.hypot(q.outer[2] - q.outer[0], q.outer[3] - q.outer[1]) > 8 && T.owInside(ix, q.cx, q.cz));
  const mx = (b.outer[0] + b.outer[2]) / 2;
  const mz = (b.outer[1] + b.outer[3]) / 2;
  const on = T.owWall(ix, mx, mz);
  assert.equal(on.id, b.i + 1);
  // A wheel 1.5 m out, the car beside it heading along the wall (its body
  // 0.2 m beyond the wheel toward the wall): not yet touching. The engine's
  // car position is the middle of the rear axle.
  const wx = mx + on.nx * 1.5;
  const wz = mz + on.nz * 1.5;
  const h = Math.atan2(-on.nz, on.nx); // forward along the face: (sin h, cos h) = (-nz, nx)
  const cx = wx + on.nx * 0.68 + on.nz * 2.75;
  const cz = wz + on.nz * 0.68 - on.nx * 2.75;
  const out = {};
  assert.equal(WR._openWall(wx, wz, out, cx, cz, h, wheels), true);
  const wAt = T.owWall(ix, wx, wz);
  assert.equal(out.w, true);
  assert.equal(out.wSolid, true);
  assert.equal(out.wi, wAt.id);
  assert.ok(Math.abs(out.wd - (0.2 - wAt.d)) < 1e-9, String(out.wd));
  assert.ok(out.wd < 0, 'clear of the wall');
  // The engine pushes by wn * (wd * ws): back toward the outside.
  assert.ok(Math.abs(out.wn.x * out.ws - wAt.nx) < 1e-9 && Math.abs(out.wn.z * out.ws - wAt.nz) < 1e-9);
  // Facing the wall from 1.5 m, the front overhang (0.8 m) and half the
  // wheelbase reach it first; the engine's hysteresis shifts by 0.2 m.
  const hf = Math.atan2(-on.nx, -on.nz);
  const fx = wx + on.nx * 2.75;
  const fz = wz + on.nz * 2.75;
  const o2 = { insideWall: true, wi: wAt.id };
  WR._openWall(wx, wz, o2, fx, fz, hf, wheels);
  const reach = -1.375 + 1.375 + 0.8 + 0.68 * 0 + 0.88 * Math.abs(Math.sin(0));
  assert.ok(Math.abs(o2.wd - (reach - wAt.d + 0.2)) < 0.02, o2.wd + ' ' + (reach - wAt.d + 0.2));
  assert.equal(o2.wi, wAt.id);
  // New to a wheel, a wall starts on the allowed side even when the body is
  // already in it; a wheel the engine holds beyond a wall gets its other id.
  const deep = { };
  WR._openWall(wx, wz, deep, wx - on.nx * 3 + on.nz * 2.75, wz - on.nz * 3 - on.nx * 2.75, h, wheels);
  assert.equal(deep.wi, wAt.id);
  assert.ok(deep.wd < 0 && deep.wd > -0.01, String(deep.wd));
  const held = { insideWall: false, wi: wAt.id };
  WR._openWall(wx, wz, held, fx, fz, hf, wheels);
  assert.equal(held.wi, wAt.id + 10000000);
  assert.ok(held.wd < 0);
  const back = { insideWall: true, wi: wAt.id + 10000000 };
  WR._openWall(wx, wz, back, fx, fz, hf, wheels);
  assert.equal(back.wi, wAt.id + 10000000);
  assert.ok(Math.abs(back.wd - o2.wd) < 1e-9);
  // Far from walls: nothing, and wSolid cleared.
  const o3 = { wSolid: true };
  assert.equal(WR._openWall(0, -1000000, o3, 0, -1000000, 0, wheels), true, 'beyond the town: the edge');
  assert.equal(o3.wi, T.OW_EDGE_WALL);
  assert.ok(o3.wd < 0, 'new to the wheel: handed over on the allowed side');
  const o3b = { insideWall: true, wi: T.OW_EDGE_WALL };
  WR._openWall(0, -1000000, o3b, 0, -1000000, 0, wheels);
  assert.ok(o3b.wd > 0, 'then pushed back in');
  const free = T.owStartPose(ix, -1);
  const o4 = { wSolid: true };
  const hit = WR._openWall(free.x, free.z, o4, free.x, free.z, free.h, wheels);
  assert.equal(o4.wSolid, hit);
  assert.ok(host(WR.open()).walls.reports >= 3);
  // A building's corner diagonal to a wheel (Regerstraße, Appendix AB.5):
  // the middle of the car's side passes 0.7 m clear of it, so no contact,
  // even for a wheel the engine holds on the wall (the hysteresis applied).
  const rc = { x: -637.81, z: -869.93, h: 3.332 };
  const rs = Math.sin(rc.h);
  const rco = Math.cos(rc.h);
  const rw = { x: rc.x - rco * 0.68, z: rc.z + rs * 0.68 }; // rear right
  const corner = { insideWall: true, wi: 2910 };
  WR._openWall(rw.x, rw.z, corner, rc.x, rc.z, rc.h, wheels);
  assert.equal(corner.wi, 2910);
  assert.ok(corner.wd < -0.3, 'phantom corner contact: ' + corner.wd);
  // The same car 1 m further right meets the building's face.
  const rf = { insideWall: true, wi: 2910 };
  WR._openWall(rw.x - rco, rw.z + rs, rf, rc.x - rco, rc.z + rs, rc.h, wheels);
  assert.ok(rf.wd > 0, 'face contact: ' + rf.wd);
  assert.deepEqual(host(WR.open()).walls.open, { kind: 36, street: 50 });
  // WP23: the Danube's shore is a wall too (off the bridges' spans).
  const danube = ix.zones.find((z) => z.id === 'r2535285');
  let wet = null;
  for (let i = 0; i + 3 < danube.outer.length && !wet; i += 2) {
    const mx = (danube.outer[i] + danube.outer[i + 2]) / 2;
    const mz = (danube.outer[i + 1] + danube.outer[i + 3]) / 2;
    for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
      const w = T.owWall(ix, mx + dx, mz + dz);
      if (w && w.water === danube.i && w.d < -1) {
        wet = { x: mx + dx, z: mz + dz, w };
        break;
      }
    }
  }
  assert.ok(wet, 'a point in the Danube by its shore');
  const o5 = {};
  assert.equal(WR._openWall(wet.x, wet.z, o5, wet.x, wet.z, 0, wheels), true);
  assert.equal(o5.wi, T.OW_WATER_WALL - danube.i);
  assert.equal(o5.wSolid, true);
  assert.ok(host(WR.open()).walls.water >= 1);
  assert.deepEqual(host(WR.open()).water, ix.stats.waterWorks);
});

test('a start in a building or outside the town moves to the nearest street where a car may stand', async () => {
  const ix = await packIndex();
  const T = await import('../../packages/world-plan/src/open/tiles.js');
  const b = ix.buildings.find((q) => q.solid && T.owInside(ix, q.cx, q.cz) && T.owWall(ix, q.cx, q.cz) && T.owWall(ix, q.cx, q.cz).d < -3);
  assert.ok(b, 'a building deep enough');
  for (const [x, z] of [[b.cx, b.cz], [ix.town.x1 + 50, 0]]) {
    const { WR, warnings } = load({ search: '?world=' + SPEC + '&openStart=' + x.toFixed(2) + ',' + z.toFixed(2) + ',0' });
    const o = await settle(WR);
    assert.equal(o.start.source, 'query');
    assert.equal(o.start.moved, true);
    assert.equal(T.owInside(ix, o.start.x, o.start.z), true);
    const w = T.owWall(ix, o.start.x, o.start.z);
    assert.ok(!w || w.d > 1);
    const n = T.owNearest(ix, o.start.x, o.start.z, 10);
    assert.ok(n && n.d < n.s.hw, 'on a street');
    assert.ok(warnings.some((m) => /openStart/.test(m)));
  }
});
