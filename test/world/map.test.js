/**
 * Map worlds (worlds-plan.md WP15): the loader, its pins and the facade and
 * API on a map world, tested against the BUILT bundles static/js/world.js and
 * static/js/api.js in a VM context per page load. fetch() is stubbed with the
 * committed files under maps/ and worlds/, optionally tampered with.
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

const MAP = 'ingolstadt-01@2026.12';
const MAP_DIR = 'maps/ingolstadt-01/2026.12/';
const WORLD_DIR = 'worlds/ingolstadt-01/2026.12/';
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const CORRIDOR_TEXT = read(MAP_DIR + 'corridor.json');
const CORRIDOR = JSON.parse(CORRIDOR_TEXT);
const ROUTE = JSON.parse(read(MAP_DIR + 'route.json'));
const MANIFEST = JSON.parse(read(WORLD_DIR + 'manifest.json'));

// Independent of the bundle: node:crypto and a canonical JSON of our own.
const sha = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');
function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}

// The engine recurrence (packages/world-plan/src/recurrence.js), restated.
const RL = 0.463;
const LEG = 5;
function wrap(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}
function replay(pose, steerAt, count) {
  let n = { i: 0, x: pose.x, z: pose.z, a: pose.a };
  const out = [n];
  for (let k = 0; k < count; k++) {
    const bT = steerAt(n.i);
    const a = wrap(n.a - bT * RL);
    const cx = Math.cos(n.a) * LEG + n.x;
    const cz = Math.sin(n.a) * LEG + n.z;
    n = { i: n.i + 1, x: Math.cos(a) * LEG + cx, z: Math.sin(a) * LEG + cz, a };
    out.push(n);
  }
  return out;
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
  };
}

/**
 * Load the bundles as a page would. opts: search, fetch (false: none),
 * api (also load api.js), bundle (world.js text to run instead).
 */
function load(opts) {
  const o = opts || {};
  const search = o.search == null ? '?map=' + MAP : o.search;
  const warnings = [];
  const errors = [];
  let reloads = 0;
  const location = { search, href: 'http://localhost:3000/' + search, origin: 'http://localhost:3000', reload: () => { reloads += 1; } };
  const sandbox = {
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => errors.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: o.storage || makeStorage(),
    location,
    history: { state: null, replaceState: (_s, _t, url) => { location.href = String(url); location.search = new URL(location.href).search; } },
    setInterval: () => 0,
    setTimeout: () => 0,
    addEventListener() {},
  };
  if (o.fetch !== false) sandbox.fetch = o.fetch || repoFetch();
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(o.bundle || WORLD, sandbox);
  const events = [];
  for (const type of ['load', 'loadError', 'edge', 'routeEnd', 'attach']) sandbox.WorldRoads.on(type, (e) => events.push([type, host(e)]));
  let apiEvents = null;
  if (o.api) {
    vm.runInContext(API, sandbox);
    apiEvents = [];
    sandbox.PromptDriveBridge.on('any', (event, payload) => apiEvents.push([event, host(payload)]));
  }
  return { WR: sandbox.WorldRoads, PD: sandbox.PromptDrive, bridge: sandbox.PromptDriveBridge, events, apiEvents, warnings, errors, reloads: () => reloads };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** Let the stubbed fetches and the loader's promise chain run. */
async function settle(WR) {
  for (let i = 0; i < 500 && WR.map() && WR.map().state === 'loading'; i++) await new Promise((r) => setImmediate(r));
  return host(WR.map());
}

/** world.js with the Ingolstadt corridor pin swapped for `text`'s hash (a build that pins another corridor). */
function bundlePinning(text) {
  const pin = sha(CORRIDOR_TEXT);
  assert.equal(WORLD.split(pin).length - 1, 1, 'the corridor pin appears once in world.js');
  return WORLD.replace(pin, sha(text));
}
const corridorText = (obj) => canonical(obj) + '\n';

/** Edge id under node k, straight from corridor.json's run table. */
function edgeAt(k) {
  let n = 0;
  for (const [count, idx] of CORRIDOR.edges.runs) {
    n += count;
    if (k < n) return CORRIDOR.edges.list[idx][0];
  }
  return null;
}

test('the registry pins the committed Ingolstadt chain', () => {
  const { WR } = load({ fetch: () => new Promise(() => {}) });
  const m = host(WR.map());
  assert.equal(m.state, 'loading');
  assert.equal(m.corridor, sha(CORRIDOR_TEXT), 'corridor.json, by its text');
  assert.equal(m.route, sha(canonical(ROUTE)), 'route.json, by its canonical JSON');
  assert.equal(m.route, CORRIDOR.route, 'as the corridor pins it');
  assert.equal(m.world.sha256, sha(canonical(MANIFEST)), 'the pack id');
  assert.equal(m.world.sha256, CORRIDOR.world.sha256);
  assert.equal(m.world.sha256, ROUTE.world.sha256);
  assert.deepEqual([m.world.id, m.world.version], [MANIFEST.id, MANIFEST.version]);
  assert.equal(m.hand, CORRIDOR.hand);
  for (const f of ['LICENSE', 'NOTICE.md']) assert.equal(sha(read(WORLD_DIR + f)), MANIFEST.files[f].sha256, f);
});

test('a map world holds the engine until its corridor checks out, then serves it', async () => {
  const fetched = [];
  const page = load({ fetch: repoFetch({}, fetched) });
  const { WR } = page;
  // Known before the corridor arrives: the engine reads these while it starts.
  assert.equal(WR._on(), true);
  assert.equal(WR._hand(), -1, 'right-hand traffic, pinned');
  assert.equal(WR._lanes(), true);
  assert.equal(WR._deco(), true);
  assert.equal(WR._suffix(), '_world-map-ingolstadt-01-2026-12');
  assert.equal(WR._terrain().roadWidth > 0, true);
  assert.equal(WR._pose0(), null);
  assert.equal(WR._steer(10), 0);
  assert.equal(WR.active().id, 'map:' + MAP);
  assert.equal(WR.active().nodes, null);
  assert.equal(WR.roadAt(10), null);
  assert.equal(WR.toLocal(48.76, 11.42), null);
  let runs = 0;
  assert.equal(WR._defer(() => { runs += 1; }), true, 'generate() waits');
  assert.equal(WR._defer(() => { runs += 10; }), true, 'only the latest run is kept');

  const m = await settle(WR);
  assert.equal(m.state, 'ready', JSON.stringify(m.error));
  assert.equal(runs, 10, 'the engine was released once');
  assert.equal(WR._defer(() => { runs += 100; }), false, 'later generate() calls go ahead');
  assert.equal(runs, 10);
  assert.deepEqual(fetched.sort(), [MAP_DIR + 'corridor.json', MAP_DIR + 'route.json', WORLD_DIR + 'LICENSE', WORLD_DIR + 'NOTICE.md', WORLD_DIR + 'manifest.json',
    WORLD_DIR + 'network.json', WORLD_DIR + 'areas.json'].sort(), 'the chain, and the pack data the map scenery stands on (WP16)');
  assert.equal(m.nodes, CORRIDOR.nodes);
  assert.equal(m.routeEndNode, CORRIDOR.routeEndNode);
  assert.equal(m.edges, CORRIDOR.edges.list.length);
  assert.equal(m.junctions, CORRIDOR.junctions.length);
  assert.deepEqual(m.origin, CORRIDOR.origin);
  assert.deepEqual(m.licence, { id: 'ODbL-1.0', attribution: MANIFEST.licence.attribution });
  assert.equal(m.osmBase, MANIFEST.source.osmBase);
  assert.equal(m.error, null);
  assert.deepEqual(page.events.filter((e) => e[0] === 'load').length, 1);

  // The corridor's road, bit for bit.
  assert.deepEqual(host(WR._pose0()), CORRIDOR.pose0);
  const table = [];
  for (const [n, q] of CORRIDOR.steer.runs) for (let i = 0; i < n; i++) table.push(q / CORRIDOR.steer.quant);
  for (let k = 0; k < table.length + 50; k++) assert.equal(WR._steer(k), k < table.length ? table[k] : 0, 'steer ' + k);
  assert.deepEqual(host(WR.segments()), CORRIDOR.steer.runs.map(([n, q]) => [n, q / CORRIDOR.steer.quant]));
  const live = replay(WR._pose0(), (k) => WR._steer(k), CORRIDOR.routeEndNode + 20);
  const want = replay(CORRIDOR.pose0, (k) => (k < table.length ? table[k] : 0), CORRIDOR.routeEndNode + 20);
  assert.deepEqual(live, want);
  assert.equal(WR.active().nodes, CORRIDOR.nodes);
  assert.equal(WR.live().routeEndNode, CORRIDOR.routeEndNode);
  assert.deepEqual(host(WR.lanes()), CORRIDOR.lanes);
  assert.deepEqual(host(WR.deco()), CORRIDOR.deco);

  // Lanes: node 180 lies in the 2+2 run (nodes 142-227) at 50 km/h.
  const st = WR._stamp(180);
  assert.equal(st.laneTotal, 4);
  assert.equal(st.laneWidth, 3.3);
  assert.equal(st.vmax, 13.89);
  // Roadside: urban kerbs from node 0, a rural stretch from node 44.
  assert.equal(WR.decoAt(10).name, 'urban');
  assert.equal(WR._decoAt(10).name, 'urban');
  assert.equal(WR.decoAt(50).name, 'rural');
  assert.equal(WR._decoAt(50), null, 'the engine decorates rural zones itself');
  assert.notEqual(WR.scenery.state().reason, 'no_kit', 'urban zones get kerbs and sidewalks');
  assert.ok(WR._apron(10, 5) > 0);
});

test('the facade knows the OpenStreetMap edge under every node and the geography', async () => {
  const { WR } = load();
  await settle(WR);
  const r0 = host(WR.roadAt(0));
  const e0 = CORRIDOR.edges.list[0];
  assert.deepEqual(r0, { node: 0, edge: e0[0], dir: e0[1], name: e0[2], ref: e0[3], cls: e0[4], junctions: null });
  assert.equal(r0.name, 'Neuburger Straße');
  // Every node up to the route end, from the run table.
  let k = 0;
  for (const [n, idx] of CORRIDOR.edges.runs) {
    for (let i = 0; i < n; i++, k++) {
      if (k >= CORRIDOR.routeEndNode) break;
      assert.equal(WR.roadAt(k).edge, CORRIDOR.edges.list[idx][0], 'node ' + k);
    }
  }
  assert.equal(WR.roadAt(CORRIDOR.routeEndNode), null, 'the run-out is not on the map');
  assert.equal(WR.roadAt(-1), null);
  const [jNode, jVertex] = CORRIDOR.junctions[0];
  assert.ok(WR.roadAt(jNode).junctions.includes(jVertex));
  const twice = CORRIDOR.junctions.filter((j) => j[0] === 55).map((j) => j[1]);
  assert.deepEqual(host(WR.roadAt(55).junctions), twice, 'two junctions on one node');

  // WGS84 <-> world, pinned at the pack's origin.
  const o = WR.toLocal(CORRIDOR.origin.lat, CORRIDOR.origin.lon);
  assert.ok(Math.abs(o.x) < 1e-6 && Math.abs(o.z) < 1e-6);
  const p = WR.toLocal(48.7700, 11.4300);
  assert.ok(p.x > 0 && p.z < 0, 'north-east of the origin is +x, -z');
  const g = WR.toWgs84(p.x, p.z);
  assert.ok(Math.abs(g.lat - 48.77) < 1e-8 && Math.abs(g.lon - 11.43) < 1e-8);
  const start = WR.toWgs84(CORRIDOR.pose0.x, CORRIDOR.pose0.z);
  const bb = MANIFEST.source.bbox;
  assert.ok(start.lat > bb.south && start.lat < bb.north && start.lon > bb.west && start.lon < bb.east, JSON.stringify(start));
  assert.equal(WR.toLocal(NaN, 11), null);
  assert.equal(WR.toLocal(95, 11), null);
  assert.equal(WR.toWgs84('a', 0), null);
});

test('the car reports each edge it moves onto, then the route end', async () => {
  const page = load();
  const { WR } = page;
  await settle(WR);
  const road = { vehicleIndex: 5 };
  WR._engineAttach({ roadState: road });
  for (const k of [5, 6, 15, 16, 17, 20, 21, CORRIDOR.routeEndNode - 1, CORRIDOR.routeEndNode, CORRIDOR.routeEndNode + 3]) {
    road.vehicleIndex = k;
    WR._engineUpdate(0.016);
  }
  const edges = page.events.filter((e) => e[0] === 'edge').map((e) => e[1]);
  const L = CORRIDOR.edges.list;
  assert.deepEqual(edges.slice(0, 3).map((e) => [e.node, e.edge, e.previous]), [
    [5, L[0][0], null],
    [16, L[1][0], L[0][0]],
    [20, L[2][0], L[1][0]],
  ]);
  assert.equal(edges[0].world, 'map:' + MAP);
  assert.equal(edges[0].name, 'Neuburger Straße');
  assert.equal(edges[edges.length - 1].edge, edgeAt(CORRIDOR.routeEndNode - 1), 'the last edge before the run-out');
  assert.equal(WR.live().edge, null, 'off the map on the run-out');
  const end = page.events.filter((e) => e[0] === 'routeEnd');
  assert.deepEqual(end.map((e) => e[1]), [{ world: 'map:' + MAP, node: CORRIDOR.routeEndNode, routeEndNode: CORRIDOR.routeEndNode }]);
  // A regeneration reports the edge again.
  WR._engineReset();
  WR._engineAttach({ roadState: road });
  road.vehicleIndex = 30;
  WR._engineUpdate(0.016);
  assert.equal(page.events.filter((e) => e[0] === 'edge').pop()[1].previous, null);
});

/** Expect a load that fails closed with `code` on `file`. */
async function expectBlocked(page, code, file) {
  let runs = 0;
  assert.equal(page.WR._defer(() => { runs += 1; }), true);
  const m = await settle(page.WR);
  assert.equal(m.state, 'failed');
  assert.equal(m.error.code, code, JSON.stringify(m.error));
  assert.equal(m.error.file, file, JSON.stringify(m.error));
  assert.equal(typeof m.error.message, 'string');
  assert.equal(runs, 0, 'the engine never builds a road');
  assert.equal(page.WR._defer(() => { runs += 1; }), true, 'and keeps waiting');
  assert.equal(runs, 0);
  assert.equal(page.WR._pose0(), null);
  assert.equal(page.WR._steer(20), 0);
  assert.equal(page.WR.roadAt(10), null);
  assert.equal(page.WR.toLocal(48.76, 11.42), null);
  const errs = page.events.filter((e) => e[0] === 'loadError').map((e) => e[1]);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].code, code);
  assert.equal(errs[0].file, file);
  assert.equal(errs[0].map, MAP);
  assert.ok(page.errors.some((e) => /not loaded/.test(e)), 'logged');
  return m;
}

test('a wrong hash anywhere in the chain blocks the load', async () => {
  const route = JSON.parse(JSON.stringify(ROUTE));
  route.request.options.turnPenalty += 1;
  const manifest = JSON.parse(JSON.stringify(MANIFEST));
  manifest.report.network.edges += 1;
  const cases = [
    ['corridor.json', CORRIDOR_TEXT.replace('"forward":2', '"forward":3')],
    ['corridor.json', CORRIDOR_TEXT + ' '],
    ['route.json', JSON.stringify(route)],
    ['manifest.json', JSON.stringify(manifest, null, 2)],
    ['LICENSE', read(WORLD_DIR + 'LICENSE') + 'x'],
    ['NOTICE.md', read(WORLD_DIR + 'NOTICE.md').replace('OpenStreetMap', 'OpenStreetMaps')],
  ];
  for (const [file, text] of cases) {
    const page = load({ fetch: repoFetch({ [file]: text }) });
    await expectBlocked(page, 'hash_mismatch', file);
  }
  // Re-formatting a JSON file keeps its content, so its hash: still loads.
  const page = load({ fetch: repoFetch({ 'route.json': JSON.stringify(ROUTE, null, 2), 'manifest.json': JSON.stringify(MANIFEST, null, 1) }) });
  assert.equal((await settle(page.WR)).state, 'ready');
});

test('the map scenery is planned once the chain checks out: buildings clear the road, trees keep off them (WP16)', async () => {
  const { WR } = load();
  assert.equal(WR.live().builtCells, 0, 'nothing planned before the pack arrives');
  await settle(WR);
  const s = host(WR.scenery.state());
  assert.equal(s.violations, 0);
  const m = s.map;
  assert.equal(m.version, 3);
  assert.equal(m.violations, 0);
  assert.deepEqual(m.buildings, { near: 774, kept: 768, shrunk: 0, dropped: 6, droppedCourtyard: 0 });
  assert.deepEqual(m.streets, { streets: 319, pieces: 402, walks: 354, mouths: 66 });
  assert.deepEqual(m.gaps, { left: 36, right: 21 });
  // Kerb returns at the mouths and paved square corners (worlds-plan V.10,
  // V.11), as mapkit.test.js plans them.
  assert.deepEqual(m.returns, {
    corners: 78,
    square: { bent: 11, acute: 10, blocked: 26, arc: 3, short: 4 },
    paved: 13,
    unpaved: { open: 39, reach: 1, end: 1 },
    radius: 6,
    radiusMin: 2.5,
  });
  assert.equal(m.chunkNodes, 16);
  assert.equal(m.chunks, 22);
  assert.ok(m.corridorNodes > CORRIDOR.routeEndNode, 'the plan follows the run-out off the map');
  assert.equal(m.built, 0, 'nothing is built before the engine attaches');
  assert.equal(m.warm, true);
  // Kept footprints mark the decoration raster, so trees and walls keep off them.
  assert.ok(WR.live().builtCells > 1000, String(WR.live().builtCells));
  const b = host(WR.scenery._debugMapBuilding('w208115389'));
  assert.equal(b.side, 1, 'on the driver\'s right, as on the map');
  assert.equal(b.clip, 'none');
  assert.equal(b.mesh, null, 'its chunk is not built yet');
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < b.outer.length; i += 2) {
    cx += b.outer[i] / (b.outer.length / 2);
    cz += b.outer[i + 1] / (b.outer.length / 2);
  }
  assert.equal(WR._builtAt(cx, cz), true);
  assert.equal(WR._clearAt(cx, cz), true, 'the engine asks one raster');
  const at = WR.toWgs84(cx, cz);
  assert.ok(Math.abs(at.lat - 48.768402) < 2e-6 && Math.abs(at.lon - 11.407081) < 3e-6, 'the OpenStreetMap way\'s place: ' + JSON.stringify(at));
  assert.equal(WR._builtAt(CORRIDOR.pose0.x, CORRIDOR.pose0.z), false, 'the road is not built on');
  assert.equal(WR.scenery._debugMapBuilding('w0'), null);
});

test('the rural road has no map scenery', () => {
  const { WR } = load({ search: '', fetch: false });
  assert.equal(WR.live().builtCells, 0);
  assert.equal(WR._builtAt(0, 0), false);
  assert.equal(WR.scenery._debugMapBuilding('w208115389'), null);
});

test('tampered or missing pack data blocks the load like the rest of the chain', async () => {
  const net = read(WORLD_DIR + 'network.json');
  const areas = read(WORLD_DIR + 'areas.json');
  await expectBlocked(load({ fetch: repoFetch({ 'network.json': net.replace('"cls":"primary"', '"cls":"secondary"') }) }), 'hash_mismatch', 'network.json');
  assert.ok(areas.includes('"levels":null'));
  await expectBlocked(load({ fetch: repoFetch({ 'areas.json': areas.replace('"levels":null', '"levels":40') }) }), 'hash_mismatch', 'areas.json');
  await expectBlocked(load({ fetch: repoFetch({ 'areas.json': '{"buildings":' }) }), 'bad_json', 'areas.json');
  // Re-formatted, the same content: still loads.
  assert.equal((await settle(load({ fetch: repoFetch({ 'areas.json': areas + '\n' }) }).WR)).state, 'ready');
  await expectBlocked(load({ fetch: repoFetch({ 'areas.json': { status: 404 } }) }), 'fetch_failed', 'areas.json');
  await expectBlocked(load({ fetch: repoFetch({ 'network.json': { throws: 'offline' } }) }), 'fetch_failed', 'network.json');
});

test('missing files, failed fetches and unreadable JSON block the load', async () => {
  await expectBlocked(load({ fetch: repoFetch({ 'corridor.json': { status: 404 } }) }), 'fetch_failed', 'corridor.json');
  await expectBlocked(load({ fetch: repoFetch({ 'manifest.json': { throws: 'offline' } }) }), 'fetch_failed', 'manifest.json');
  await expectBlocked(load({ fetch: repoFetch({ 'NOTICE.md': { status: 500 } }) }), 'fetch_failed', 'NOTICE.md');
  await expectBlocked(load({ fetch: repoFetch({ 'route.json': '{"format":' }) }), 'bad_json', 'route.json');
  await expectBlocked(load({ fetch: false }), 'fetch_failed', 'corridor.json');
});

test('a build that pins a broken corridor still refuses it', async () => {
  const variants = [
    ['bad_content', (c) => { c.steer.runs[0] = [5, 0]; c.steer.runs.splice(1, 0, [1, 100]); }],
    ['bad_content', (c) => { c.nodes += 1; }],
    ['bad_content', (c) => { c.lanes[0][1].forward = 9; }],
    ['bad_content', (c) => { c.deco[0][1] = 'downtown'; }],
    ['bad_content', (c) => { c.edges.runs[0][1] = c.edges.list.length; }],
    ['bad_content', (c) => { c.junctions.push([5000, 1]); }],
    ['bad_content', (c) => { c.pose0.a = 9; }],
    ['bad_content', (c) => { c.routeEndNode = 2; }],
    ['bad_chain', (c) => { c.hand = 'left'; }],
    ['bad_chain', (c) => { c.origin.lat += 0.001; }],
    ['bad_chain', (c) => { c.map.version = '2027.01'; }],
    ['bad_chain', (c) => { c.route = '0'.repeat(64); }],
    ['bad_format', (c) => { c.format = 'prompt-drive/road'; }],
    ['unsupported_version', (c) => { c.format_version = 2; }],
  ];
  for (const [code, mutate] of variants) {
    const c = JSON.parse(CORRIDOR_TEXT);
    mutate(c);
    const text = corridorText(c);
    const page = load({ bundle: bundlePinning(text), fetch: repoFetch({ 'corridor.json': text }) });
    await expectBlocked(page, code, 'corridor.json');
  }
  // The same swap with the committed corridor loads: the harness is sound.
  const ok = load({ bundle: bundlePinning(CORRIDOR_TEXT), fetch: repoFetch() });
  assert.equal((await settle(ok.WR)).state, 'ready');
});

test('map world configs', () => {
  const { WR } = load({ search: '', fetch: false });
  const c = host(WR.check('map:' + MAP));
  assert.deepEqual(c, { ok: true, value: { kind: 'map', map: MAP }, spec: 'map:' + MAP, id: 'map:' + MAP, suffix: '_world-map-ingolstadt-01-2026-12', guided: true, hand: 'right', lanes: true, deco: true });
  assert.equal(WR.stampsLanes('map:' + MAP), true, 'staged lanes cannot reach a map world');
  assert.equal(WR.progressSuffix({ kind: 'map', map: MAP }), '_world-map-ingolstadt-01-2026-12');
  assert.equal(WR.map(), null, 'the rural road has no map');
  assert.equal(WR.roadAt(3), null);
  assert.equal(WR._defer(() => {}), false, 'the rural road never waits');
  const set = host(WR.set({ kind: 'map', map: MAP }));
  assert.deepEqual(set, { ok: true, value: { kind: 'map', map: MAP } });
  assert.equal(WR.spec(), 'map:' + MAP);
});

test('a failed load offers the rural road and leaves a stored map otherwise alone', async () => {
  const storage = makeStorage();
  const page = load({ storage, fetch: repoFetch({ 'corridor.json': { status: 404 } }) });
  await settle(page.WR);
  assert.equal(JSON.parse(storage.getItem('pd-world-config')).map, MAP, 'nothing falls back by itself');
  const next = load({ storage, search: '' });
  assert.equal(next.WR.active().id, 'map:' + MAP, 'the next load tries the map again');
  assert.equal((await settle(next.WR)).state, 'ready');
});

// --- Integration API on a map world -------------------------------------------

function fakeRoad(first) {
  const nodes = [];
  for (let i = 0; i < 20; i++) {
    const ps = [];
    const ns = [];
    for (let j = 0; j < 10; j++) {
      ps.push({ x: i * 10 + j, y: 0, z: 0 });
      ns.push({ x: 0, y: 0, z: 1 });
    }
    nodes.push({ i: first + i, p: ps[0], ps, ns, prev: null, next: null, vmax: 13.89 });
  }
  for (let i = 0; i < nodes.length; i++) {
    nodes[i].prev = nodes[i - 1] || null;
    nodes[i].next = nodes[i + 1] || null;
  }
  return { head: nodes[0], vehicleNode: nodes[5], vehicleIndex: first + 5, nodes };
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

test('PromptDrive.world on a map world: geography, edges, telemetry, events', async () => {
  const page = load({ api: true });
  assert.equal(page.PD.world.toLocal(48.76, 11.42).error, 'not_ready', 'still loading');
  await settle(page.WR);
  const PD = page.PD;
  const p = host(PD.world.toLocal(48.77, 11.43));
  assert.equal(p.ok, true);
  const g = host(PD.world.toWgs84(p.value));
  assert.ok(Math.abs(g.value.lat - 48.77) < 1e-8 && Math.abs(g.value.lon - 11.43) < 1e-8, 'object arguments too');
  assert.equal(PD.world.toLocal('48.77', '11.43').ok, true, 'numeric strings');
  assert.equal(PD.world.toLocal(200, 0).error, 'bad_value');
  assert.equal(PD.world.road(16).value.edge, CORRIDOR.edges.list[1][0]);
  assert.equal(PD.world.road().error, 'not_ready', 'no car yet');
  assert.equal(PD.world.road(-2).error, 'bad_value');
  assert.equal(PD.world.road(9999).value, null, 'past the route');
  assert.equal(host(PD.world.info()).value.map.state, 'ready');

  // The car on node 21, at the start pose: road, position, telemetry.
  const road = fakeRoad(16);
  const pose = CORRIDOR.pose0;
  page.bridge.attach(fakeHandles(road, { x: 53.4, y: 0, z: 1.2 }));
  const want = page.WR.toWgs84(53.4, 1.2);
  const pos = host(PD.world.position()).value;
  assert.equal(pos.node, 21);
  assert.equal(pos.edge, edgeAt(21));
  assert.equal(pos.lat, want.lat);
  assert.equal(pos.lon, want.lon);
  assert.equal(pos.hand, 'right');
  road.vehicleNode = road.nodes[0];
  page.bridge.handles.ego.position = { x: pose.x, y: 0, z: pose.z };
  const t = host(PD.telemetry.state()).road;
  const at = page.WR.toWgs84(pose.x, pose.z);
  assert.deepEqual(t, {
    node: 16, hand: 'right', edge: CORRIDOR.edges.list[1][0], name: 'Neuburger Straße', maxspeedKmh: 50,
    junction: CORRIDOR.junctions[0][1], lat: at.lat, lon: at.lon,
  });
  assert.equal(PD.world.road().value.node, 16, 'the car\'s node by default');

  // Events: ready on attach, an edge per change.
  page.WR._engineAttach({ roadState: road });
  road.vehicleIndex = 16;
  page.WR._engineUpdate(0.016);
  road.vehicleIndex = 20;
  page.WR._engineUpdate(0.016);
  const names = page.apiEvents.map((e) => e[0]).filter((n) => /^world/.test(n));
  assert.deepEqual(names, ['worldReady', 'worldEdge', 'worldEdge']);
  assert.equal(page.apiEvents.find((e) => e[0] === 'worldEdge')[1].edge, CORRIDOR.edges.list[1][0]);
  assert.equal(host(PD.health()).value.engine, 'running');
});

test('PromptDrive reports a map world that failed its check', async () => {
  const page = load({ api: true, fetch: repoFetch({ 'route.json': JSON.stringify(Object.assign({}, ROUTE, { warnings: ['x'] })) }) });
  await settle(page.WR);
  const errs = page.apiEvents.filter((e) => e[0] === 'worldError').map((e) => e[1]);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].kind, 'load');
  assert.equal(errs[0].code, 'hash_mismatch');
  assert.equal(errs[0].file, 'route.json');
  const h = host(page.PD.health()).value;
  assert.equal(h.engine, 'error');
  assert.equal(h.attached, false);
  assert.equal(h.error.world.code, 'hash_mismatch');
  assert.match(h.error.message, /^map:ingolstadt-01@2026\.12: hash_mismatch \(route\.json\)/);
  assert.equal(page.PD.world.toLocal(48.77, 11.43).error, 'no_geo');
  assert.equal(host(page.PD.world.info()).value.map.error.code, 'hash_mismatch');
});
