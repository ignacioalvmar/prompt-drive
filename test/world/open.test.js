/**
 * Open worlds (worlds-plan.md WP20, Appendix X): the registry's pack pins, the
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

/** Load world.js as a page would. opts: search, fetch (false: none), storage. */
function load(opts) {
  const o = opts || {};
  const search = o.search == null ? '?world=' + SPEC : o.search;
  const warnings = [];
  const errors = [];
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
    addEventListener() {},
  };
  if (o.fetch !== false) sandbox.fetch = o.fetch || repoFetch();
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(WORLD, sandbox);
  const events = [];
  for (const type of ['load', 'loadError', 'edge']) sandbox.WorldRoads.on(type, (e) => events.push([type, host(e)]));
  return { WR: sandbox.WorldRoads, events, warnings, errors, storage: sandbox.localStorage };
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
  assert.deepEqual(list.open.map((e) => [e.spec, e.pack, e.hand, e.world]), [[SPEC, PACK, 'right', PACK]]);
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
  assert.deepEqual(o.start, { x: 305, z: 516, h: 1.104, street: null, source: 'query' });
  assert.equal(storage.keys().some((k) => /openStart|305/.test(String(storage.getItem(k)))), false);
  const bad = load({ search: '?world=' + SPEC + '&openStart=1,2' });
  assert.equal((await settle(bad.WR)).start.source, 'pack');
  assert.ok(bad.warnings.some((w) => /openStart/.test(w)));
});

test('the rural road and map worlds are not open worlds', () => {
  for (const search of ['', '?world=rural', '?map=' + PACK, '?world=urban', '?world=highway']) {
    const { WR } = load({ search, fetch: () => new Promise(() => {}) });
    assert.equal(WR._open(), false, search);
    assert.equal(WR.open(), null, search);
    assert.equal(WR._openGround(0, 0), 2, search);
    assert.equal(WR._openPose(0, 0, 0), null, search);
    assert.equal(WR._openLane(), null, search);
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
