/**
 * Draft routes (world-viewer.html, chain/draft.js): the viewer's route
 * builder and the game's map:draft, tested against the BUILT world.js in a
 * VM context per page load (as map.test.js does), with fetch() stubbed by the
 * committed files under worlds/.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const repo = path.join(__dirname, '..', '..');
const WORLD = fs.readFileSync(path.join(repo, 'static/js/world.js'), 'utf8');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(repo, rel)).href);

const MAP_DIR = 'maps/ingolstadt-01/2026.12/';
const WORLD_DIR = 'worlds/ingolstadt-01/2026.12/';
const CORRIDOR_TEXT = read(MAP_DIR + 'corridor.json');
const ROUTE_TEXT = read(MAP_DIR + 'route.json');
const ROUTE = JSON.parse(ROUTE_TEXT);
const sha = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');

let packPromise = null;
function ingolstadt() {
  if (!packPromise) {
    packPromise = imp('packages/world-plan/src/pack/pack.js').then(({ decodeWorldPack }) => {
      const files = {};
      for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = read(WORLD_DIR + f);
      const pack = decodeWorldPack(files);
      assert.equal(pack.ok, true, pack.message);
      return pack;
    });
  }
  return packPromise;
}

function repoFetch(files, log) {
  const o = files || {};
  return (url) => {
    const rel = String(url).replace(/^\.\//, '');
    if (log) log.push(rel);
    const name = rel.split('/').pop();
    const over = Object.prototype.hasOwnProperty.call(o, name) ? o[name] : undefined;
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

function makeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    map: m,
  };
}

function load(opts) {
  const o = opts || {};
  const search = o.search == null ? '' : o.search;
  const warnings = [];
  const location = { search, href: 'http://localhost:3000/' + search, origin: 'http://localhost:3000', reload() {} };
  const sandbox = {
    console: { log() {}, warn: (m) => warnings.push(String(m)), error: (m) => warnings.push(String(m)) },
    URL,
    URLSearchParams,
    localStorage: o.storage || makeStorage(),
    location,
    history: { state: null, replaceState: (_s, _t, url) => { location.href = String(url); location.search = new URL(location.href).search; } },
    setInterval: () => 0,
    setTimeout: () => 0,
    addEventListener() {},
    fetch: o.fetch || repoFetch(),
  };
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(WORLD, sandbox);
  return { WR: sandbox.WorldRoads, warnings };
}

const host = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

async function settle(WR) {
  for (let i = 0; i < 500 && WR.map() && WR.map().state === 'loading'; i++) await new Promise((r) => setImmediate(r));
  return host(WR.map());
}

/** Waypoint positions: the committed route's vertices, nudged so the router has to snap them. */
async function committedClicks(S, pack) {
  const scene = S.buildScene(pack);
  return ROUTE.request.waypoints.map((w) => {
    const v = scene.vertices.get(w.vertex);
    return { x: v.x + 0.4, z: v.z - 0.3 };
  });
}

test('the viewer rebuilds the committed Ingolstadt chain byte for byte from clicks at its waypoints', async () => {
  const S = await imp('tools/world-viewer/scene.js');
  const pack = await ingolstadt();
  const res = S.buildDraftChain({
    pack,
    map: { id: 'ingolstadt-01', version: '2026.12' },
    waypoints: await committedClicks(S, pack),
    hand: 'right',
    options: S.ROUTE_OPTION_DEFAULTS,
  });
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(res.request.waypoints, ROUTE.request.waypoints, 'snapped to the same vertices');
  assert.equal(res.files['route.json'], ROUTE_TEXT, 'route.json as world:route wrote it');
  assert.equal(res.files['corridor.json'], CORRIDOR_TEXT, 'corridor.json as world:route wrote it');
  assert.equal(
    S.cliCommand({ world: 'ingolstadt-01@2026.12', map: 'ingolstadt-01@2026.12', hand: res.request.hand, options: res.request.options, waypoints: res.request.waypoints }),
    'npm run world:route -- --world ingolstadt-01@2026.12 --map ingolstadt-01@2026.12 ' + ROUTE.request.waypoints.map((w) => '--wp v' + w.vertex).join(' '),
  );
  const pinText = S.pinSnippet({ map: 'ingolstadt-01@2026.12', label: "it's", hand: 'right', world: 'ingolstadt-01@2026.12', worldSha256: pack.sha256, routeSha256: JSON.parse(CORRIDOR_TEXT).route, corridorSha256: sha(CORRIDOR_TEXT) });
  const registry = read('src/world/registry.js');
  for (const line of pinText.split('\n').filter((l) => /Sha256|hand|world:/.test(l))) assert.ok(registry.includes(line), 'the pin as WORLD_MAPS writes it: ' + line.trim());
  assert.ok(pinText.includes("label: 'it\\'s',"), 'labels are quoted for JavaScript');
});

test('a route the router cannot drive is rejected with where it failed', async () => {
  const S = await imp('tools/world-viewer/scene.js');
  const pack = await ingolstadt();
  const far = S.buildDraftChain({ pack, map: { id: 'x', version: '2026.12' }, waypoints: [{ x: 5000, z: 5000 }, { x: 0, z: 0 }], hand: 'right', options: S.ROUTE_OPTION_DEFAULTS });
  assert.equal(far.ok, false);
  assert.match(far.message, /snapMax|away/);
  const badName = S.buildDraftChain({ pack, map: { id: 'Bad Name', version: '2026.12' }, waypoints: await committedClicks(S, pack), hand: 'right', options: S.ROUTE_OPTION_DEFAULTS });
  assert.equal(badName.ok, false);
  assert.equal(badName.code, 'bad_request');
});

/** A draft from the committed route's first two waypoints, under map ingolstadt-01-draft. */
async function makeDraft() {
  const S = await imp('tools/world-viewer/scene.js');
  const D = await imp('packages/world-plan/src/chain/draft.js');
  const pack = await ingolstadt();
  const clicks = (await committedClicks(S, pack)).slice(0, 2);
  const chain = S.buildDraftChain({ pack, map: { id: 'ingolstadt-01-draft', version: '2026.12' }, waypoints: clicks, hand: 'right', options: S.ROUTE_OPTION_DEFAULTS });
  assert.equal(chain.ok, true, chain.message);
  return { D, chain, text: D.encodeWorldDraft({ files: chain.files, label: 'Neuburger Straße to the ring', created: '2026-12-04T12:00:00.000Z' }) };
}

test('?map=draft drives the stored draft: its chain from storage, the pack fetched and checked', async () => {
  const { D, chain, text } = await makeDraft();
  const storage = makeStorage({ [D.WORLD_DRAFT_KEY]: text });
  const fetched = [];
  const { WR, warnings } = load({ search: '?map=draft', storage, fetch: repoFetch({}, fetched) });
  const cSha = sha(chain.files['corridor.json']);
  // Known before anything is fetched: the engine reads these while it starts.
  assert.equal(WR.error(), null, JSON.stringify(WR.error()));
  assert.equal(WR.active().id, 'map:draft-' + cSha.slice(0, 12));
  assert.equal(WR._suffix(), '_world-map-draft-' + cSha.slice(0, 12), 'its own saved progress, per corridor');
  assert.equal(WR._hand(), -1);
  assert.equal(WR._on(), true);
  const d = host(WR.draft());
  assert.deepEqual(d, {
    map: 'ingolstadt-01-draft@2026.12', world: 'ingolstadt-01@2026.12', worldSha256: chain.corridor.world.sha256, hand: 'right',
    label: 'Neuburger Straße to the ring', created: '2026-12-04T12:00:00.000Z', length: chain.route.route.length, waypoints: 2,
    routeSha256: chain.corridor.route, corridorSha256: cSha,
  });
  const listed = host(WR.list()).maps.find((m) => m.map === 'draft');
  assert.deepEqual(listed, { spec: 'map:draft', map: 'draft', label: 'Neuburger Straße to the ring (draft, not pinned)', hand: 'right', world: 'ingolstadt-01@2026.12', draft: true });

  const m = await settle(WR);
  assert.equal(m.state, 'ready', JSON.stringify(m.error));
  assert.equal(m.draft, true);
  assert.equal(m.name, 'ingolstadt-01-draft@2026.12');
  assert.equal(m.spec, 'map:draft');
  assert.equal(m.corridor, cSha);
  assert.equal(m.route, chain.corridor.route);
  assert.equal(m.nodes, chain.corridor.nodes);
  assert.equal(m.routeEndNode, chain.corridor.routeEndNode);
  assert.deepEqual(fetched.sort(), ['LICENSE', 'NOTICE.md', 'areas.json', 'manifest.json', 'network.json'].map((f) => WORLD_DIR + f).sort(), 'only the pack is fetched');
  // The engine road follows the draft's steer table.
  const steer = [];
  for (const [n, v] of chain.corridor.steer.runs) for (let i = 0; i < n; i++) steer.push(v / chain.corridor.steer.quant);
  for (const k of [0, 6, 20, 40, steer.length - 1]) assert.equal(WR._steer(k), steer[k], 'steer ' + k);
  assert.equal(warnings.filter((w) => /draft/.test(w) && /cannot/.test(w)).length, 0);
  // A pinned map still loads by name, and the stored draft stays listed.
  const pinned = load({ search: '?map=ingolstadt-01@2026.12', storage });
  assert.equal(pinned.WR.active().id, 'map:ingolstadt-01@2026.12');
  assert.equal(host(pinned.WR.map()).draft, false);
  assert.ok(host(pinned.WR.list()).maps.some((x) => x.draft));
});

test('without a stored draft, map:draft is refused and the stored world stays', async () => {
  const { WR } = load({ search: '?map=draft' });
  assert.equal(WR.error().code, 'no_draft');
  assert.equal(WR.active().id, 'rural');
  assert.equal(WR.map(), null);
  assert.equal(WR.draft(), null);
  assert.equal(host(WR.list()).maps.some((m) => m.draft), false);
  assert.equal(WR.check('map:draft').code, 'no_draft');

  const bad = load({ search: '?map=draft', storage: makeStorage({ 'pd-world-draft': '{not json' }) });
  assert.equal(bad.WR.error().code, 'no_draft');
  assert.ok(bad.warnings.some((w) => /stored draft route cannot be read/.test(w)), bad.warnings.join('\n'));

  // A stored map:draft world whose draft is gone falls back to the native road.
  const { D, text } = await makeDraft();
  const storage = makeStorage({ [D.WORLD_DRAFT_KEY]: text });
  assert.equal(load({ search: '?map=draft', storage }).WR.active().kind, 'map');
  assert.equal(load({ storage }).WR.active().kind, 'map', 'kept across reloads');
  storage.removeItem(D.WORLD_DRAFT_KEY);
  assert.equal(load({ storage }).WR.active().id, 'rural');
});

test('a draft fails closed like any map: tampered files, another pack, a missing pack', async () => {
  const { D, chain } = await makeDraft();
  const draftWith = (files) => makeStorage({ [D.WORLD_DRAFT_KEY]: D.encodeWorldDraft({ files: Object.assign({}, chain.files, files) }) });
  const run = async (storage, fetchFiles) => {
    const { WR } = load({ search: '?map=draft', storage, fetch: repoFetch(fetchFiles) });
    let runs = 0;
    WR._defer(() => (runs += 1));
    const m = await settle(WR);
    return { m, runs };
  };

  // route.json edited after the corridor was built: its hash no longer matches.
  const route = JSON.parse(chain.files['route.json']);
  route.route.length += 1;
  let r = await run(draftWith({ 'route.json': JSON.stringify(route) }));
  assert.equal(r.m.state, 'failed');
  assert.deepEqual([r.m.error.code, r.m.error.file], ['hash_mismatch', 'route.json']);
  assert.equal(r.runs, 0, 'the engine never builds a road');

  // The pack on the server is not the one the draft was built on.
  const man = JSON.parse(read(WORLD_DIR + 'manifest.json'));
  man.source.osmBase = '2027-01-01T00:00:00Z';
  r = await run(draftWith({}), { 'manifest.json': JSON.stringify(man) });
  assert.equal(r.m.state, 'failed');
  assert.deepEqual([r.m.error.code, r.m.error.file], ['hash_mismatch', 'manifest.json']);

  // The pack is not there at all.
  const corridor = JSON.parse(chain.files['corridor.json']);
  corridor.world.version = '2099.01';
  r = await run(draftWith({ 'corridor.json': JSON.stringify(corridor) }));
  assert.equal(r.m.state, 'failed');
  assert.equal(r.m.error.code, 'fetch_failed');
});
