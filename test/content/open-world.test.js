/**
 * Content sessions on an open world (worlds-plan.md WP25), run against the
 * BUILT static/js/content.js with a fake engine (harness.js). The engine's
 * own road is a dummy; WorldRoads is a stub that answers places, distances
 * and paths with the real open/places.js on the committed Ingolstadt pack,
 * as the facade does. The pack is the es-CO starter pack moved onto the open
 * map's slots.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createSim, session, host, PACK, TASKS } = require('./harness');

const repo = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const MAP_DIR = 'maps/ingolstadt-01-open/2026.12/';
const OGRAPH = JSON.parse(read(MAP_DIR + 'road-graph.json'));
const OSLOTS = JSON.parse(read(MAP_DIR + 'slots.json'));
const WORLD_ID = 'open:ingolstadt-01@2026.12';
const MAP = { map_id: 'ingolstadt-01-open', map_version: '2026.12' };
const wp = (rel) => import(pathToFileURL(path.join(repo, 'packages/world-plan/src', rel)).href);

// The pack, its index and drive context: built once.
// pack: the world pack's directory under worlds/ (the 10 x 10 km one is indexed by region, WP26).
const ENVS = {};
async function env(pack) {
  const dir = pack || 'ingolstadt-01/2026.12';
  if (ENVS[dir]) return ENVS[dir];
  const [{ decodeWorldPack }, { owIndex }, { odCreate }, P] = await Promise.all([wp('pack/pack.js'), wp('open/tiles.js'), wp('open/drive.js'), wp('open/places.js')]);
  const files = {};
  for (const f of ['manifest.json', 'network.json', 'areas.json', 'LICENSE', 'NOTICE.md']) files[f] = read('worlds/' + dir + '/' + f);
  const res = decodeWorldPack(files);
  assert.equal(res.ok, true, res.message);
  const ctx = odCreate(owIndex(res.world, { regional: dir !== 'ingolstadt-01/2026.12' }), res.world.network, -1);
  ENVS[dir] = { ctx, P };
  return ENVS[dir];
}

/**
 * WorldRoads as an open world reports itself, with the facade's place
 * methods (openPlace, openCarPlace, openDistances, openPath, openRoute).
 * `car` is the car's pose ({ x, z, h }); `calls` records what the session
 * asked of the drive.
 */
function openWorld(E, over, ident) {
  const { ctx, P } = E;
  const id = ident || { world: WORLD_ID, pack: { id: 'ingolstadt-01', version: '2026.12', sha256: OGRAPH.world.sha256 } };
  const st = Object.assign({ state: 'ready', world: id.pack, error: null, drive: { active: false, route: null } }, over || {});
  const car = { x: 0, z: 0, h: 0 };
  const calls = [];
  const ready = () => (st.state === 'ready' ? null : { ok: false, code: 'not_ready', message: 'loading' });
  const start = () => P.opCarAt(ctx, car.x, car.z, car.h);
  const wr = {
    car,
    calls,
    state: st,
    active: () => ({ id: id.world }),
    map: () => null,
    open: () => st,
    _open: () => true,
    _hand: () => -1,
    openPlace(id) {
      const bad = ready();
      if (bad) return bad;
      const p = P.opPlace(ctx, id);
      return p.ok ? { ok: true, value: { id: p.id, edge: p.edge, along: p.along, x: p.x, y: p.z, heading: p.heading, name: p.name, core: p.core } } : { ok: false, code: p.code, message: p.message };
    },
    openCarPlace() {
      const bad = ready();
      if (bad) return bad;
      const s = start();
      const a = ctx.graph.arcs[s.arc];
      const along = a.dir > 0 ? s.along : a.len - s.along;
      return { ok: true, value: { id: P.opId(a.id, along), edge: a.id, along, x: car.x, y: car.z } };
    },
    openDistances(ids, fromId) {
      const bad = ready();
      if (bad) return bad;
      let s;
      if (fromId != null) {
        const p = P.opPlace(ctx, fromId);
        const ai = p.arcs[0] >= 0 ? p.arcs[0] : p.arcs[1];
        const a = ctx.graph.arcs[ai];
        s = { arc: ai, along: a.dir > 0 ? p.along : a.len - p.along };
      } else s = start();
      const search = P.opSearch(ctx, s.arc, s.along);
      const d = {};
      for (const id of ids) {
        const p = P.opPlace(ctx, id);
        const r = p.ok ? P.opReach(ctx, search, p) : null;
        d[id] = r ? Math.round(r.d * 10) / 10 : null;
      }
      return { ok: true, value: { from: null, d } };
    },
    openPath(ids, options) {
      const bad = ready();
      if (bad) return bad;
      const s0 = start();
      let at = s0;
      let arcs = [s0.arc];
      let length = 0;
      let endAt = s0.along;
      for (const id of ids) {
        const p = P.opPlace(ctx, id);
        if (!p.ok) return { ok: false, code: p.code, message: p.message };
        const pa = P.opPath(ctx, P.opSearch(ctx, at.arc, at.along), p);
        if (!pa) return { ok: false, code: 'no_route', message: 'no way' };
        arcs = arcs.concat(pa.arcs.slice(1));
        length += pa.length;
        endAt = pa.at;
        at = { arc: pa.arcs[pa.arcs.length - 1], along: pa.at };
      }
      const drive = !!(options && options.drive);
      if (drive) calls.push({ path: ids.slice() });
      return { ok: true, value: { length: Math.round(length * 10) / 10, line: P.opLine(ctx, arcs, s0.along, endAt), arcs: arcs.length, drive } };
    },
    openRoute(w) {
      calls.push({ route: w });
      return { ok: true };
    },
    openForget() {
      calls.push({ forget: true });
      return false;
    },
  };
  return wr;
}

/** The car on place `id`, facing along its street. */
function putCar(E, wr, id, reverse) {
  const p = E.P.opPlace(E.ctx, id);
  assert.equal(p.ok, true, p.message);
  wr.car.x = p.x;
  wr.car.z = p.z;
  wr.car.h = p.heading + (reverse ? Math.PI : 0);
}

/** The starter pack on the open map: each POI on its own slot (every 7th, spread over the town); hash recomputed. */
function openPack(VC, map, allSlots) {
  const pack = JSON.parse(JSON.stringify(PACK));
  pack.pack_id = 'es-CO-starter-ingolstadt-open-test';
  pack.map = Object.assign({}, map || MAP);
  const slots = (allSlots || OSLOTS).slots;
  assert.ok(slots.length >= pack.pois.length * 7, `${slots.length} slots for ${pack.pois.length} POIs`);
  pack.pois.forEach((p, k) => {
    const s = slots[k * 7];
    p.location = { coord_system: 'map_local', x: s.x, y: s.y, road_node_id: s.road_node_id };
  });
  pack.content_hash = VC.computeContentHash(pack);
  return pack;
}

function openSession(pack, extra, map) {
  return session(Object.assign({ pack_id: pack.pack_id, pack_version: pack.pack_version, content_hash: pack.content_hash }, map || MAP, extra || {}));
}

const TASK = (id) => {
  const t = TASKS.find((x) => x.task_id === id);
  return Object.assign({}, t, { prompt_for_driver: t.prompt_for_driver.es });
};

// ------------------------------------------------------------------ the pins

test('the registry pins the open world by its pack, and the committed files agree', async () => {
  const E = await env();
  const sim = createSim({ worldRoads: openWorld(E) });
  const list = host(sim.VC.map.list());
  const e = list.find((m) => m.map_id === MAP.map_id);
  assert.ok(e, 'ingolstadt-01-open is a content map');
  assert.equal(e.kind, 'open');
  assert.equal(e.world, WORLD_ID);
  assert.equal(e.hand, 'right');
  assert.equal(e.pinned, true);
  assert.deepEqual(e.pins, { world_sha256: OGRAPH.world.sha256 });
  // The pin is the open world's (WORLD_OPEN_PACKS) and the pack's own id.
  const reg = read('src/world/registry.js');
  assert.ok(reg.includes(OGRAPH.world.sha256), 'WORLD_OPEN_PACKS pins the same pack');
  assert.equal(OGRAPH.topology, 'network');
  assert.deepEqual(OSLOTS.world, OGRAPH.world);
  assert.equal(list.find((m) => m.map_id === 'synth-town-01').kind, 'road');
});

test('the 10 x 10 km open world (WP26) has its own content map, pinned to its pack', async () => {
  const E = await env();
  const sim = createSim({ worldRoads: openWorld(E) });
  const e = host(sim.VC.map.list()).find((m) => m.map_id === 'ingolstadt-10k-open');
  assert.ok(e, 'ingolstadt-10k-open is a content map');
  assert.equal(e.kind, 'open');
  assert.equal(e.world, 'open:ingolstadt-10k@2026.12');
  const graph = JSON.parse(read('maps/ingolstadt-10k-open/2026.12/road-graph.json'));
  const slots = JSON.parse(read('maps/ingolstadt-10k-open/2026.12/slots.json'));
  assert.equal(graph.topology, 'network');
  assert.deepEqual(e.pins, { world_sha256: graph.world.sha256 });
  assert.deepEqual(slots.world, graph.world);
  assert.ok(read('src/world/registry.js').includes(graph.world.sha256), 'WORLD_OPEN_PACKS pins the same pack');
  assert.ok(graph.edges.length > 8000);
  assert.ok(slots.slots.length > 8000);
  // On the town's open world, the region's map is the wrong world.
  assert.equal(host(sim.VC.map.check('ingolstadt-10k-open', '2026.12')).ok, false);

  // On its own world (a regional index), a session reaches ready with network distances.
  const E10 = await env('ingolstadt-10k/2026.12');
  const map = { map_id: 'ingolstadt-10k-open', map_version: '2026.12' };
  const wr = openWorld(E10, null, { world: 'open:ingolstadt-10k@2026.12', pack: graph.world });
  const sim10 = createSim({ worldRoads: wr });
  const pack = openPack(sim10.VC, map, slots);
  const val = host(sim10.VC.validatePack(pack, { roadGraph: graph }));
  assert.equal(val.ok, true, JSON.stringify(val.errors));
  putCar(E10, wr, slots.slots[3].road_node_id);
  const res = await sim10.VC.load({ session: openSession(pack, null, map), pack });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  assert.equal(sim10.VC.status().phase, 'ready');
  assert.deepEqual(host(sim10.VC.map.check(map.map_id, map.map_version)), { ok: true });
  const d = host(wr.openDistances(pack.pois.slice(0, 4).map((p) => p.location.road_node_id))).value.d;
  for (const v of Object.values(d)) assert.equal(typeof v === 'number' && v >= 0, true, JSON.stringify(d));
});

// ------------------------------------------------------------------ ready

test('a content session on the open world reaches ready and the tools use network distances', async () => {
  const E = await env();
  const wr = openWorld(E);
  const sim = createSim({ worldRoads: wr });
  const pack = openPack(sim.VC);
  const val = host(sim.VC.validatePack(pack, { roadGraph: OGRAPH }));
  assert.equal(val.ok, true, JSON.stringify(val.errors));
  putCar(E, wr, OSLOTS.slots[3].road_node_id);
  const res = await sim.VC.load({ session: openSession(pack), pack });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  assert.equal(sim.VC.status().phase, 'ready');
  assert.ok(wr.calls.some((c) => c.forget), 'the saved pose is forgotten');
  assert.deepEqual(host(sim.VC.map.check(MAP.map_id, MAP.map_version)), { ok: true });
  assert.equal(host(sim.VC.map.info()).live.map_id, MAP.map_id);
  const pos = host(sim.VC.map.position());
  assert.match(pos.id, /^.+@\d+(\.\d)?$/);

  sim.VC.task.start(TASK('call_brother_mobile'));
  const near = sim.VC.call('search_poi', { category: 'pharmacy', radius_m: 20000 }, { source: 'agent', turn: 1 });
  assert.ok(near.status === 'ok' || near.status === 'ambiguous', JSON.stringify(host(near)));
  assert.ok(near.candidates.length >= 1);
  for (const c of near.candidates) {
    const poi = pack.pois.find((p) => p.id === c.id);
    const crow = Math.hypot(poi.location.x - wr.car.x, poi.location.y - wr.car.z);
    assert.ok(c.distance_m >= crow - 25, `${c.id}: network ${c.distance_m} m, crow flies ${crow.toFixed(0)} m`);
  }
  const dest = near.candidates[0].id;
  const nav = sim.VC.call('navigate_to', { poi_id: dest }, { source: 'agent', turn: 2 });
  assert.equal(nav.status, 'ok', JSON.stringify(host(nav)));
  const route = host(sim.VC.routeView());
  assert.ok(route && route.length_m > 0, JSON.stringify(route));
  assert.ok(route.line && route.line.length >= 4, 'the route view carries its line');

  // Arrival: the car on the destination's place.
  putCar(E, wr, pack.pois.find((p) => p.id === dest).location.road_node_id);
  sim.tick();
  sim.tick();
  assert.equal(sim.VC.routeView(), null, 'arrived');
});

test('the autopilot is handed the route when it drives', async () => {
  const E = await env();
  const wr = openWorld(E, { drive: { active: true, route: null } });
  const sim = createSim({ worldRoads: wr });
  const pack = openPack(sim.VC);
  putCar(E, wr, pack.pois[0].location.road_node_id);
  const res = await sim.VC.load({ session: openSession(pack), pack });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  sim.VC.task.start(TASK('call_brother_mobile'));
  const nav = sim.VC.call('navigate_to', { poi_id: pack.pois[5].id }, { source: 'agent', turn: 1 });
  assert.equal(nav.status, 'ok', JSON.stringify(host(nav)));
  assert.ok(wr.calls.some((c) => c.path && c.path[c.path.length - 1] === pack.pois[5].location.road_node_id), JSON.stringify(wr.calls));
  assert.equal(sim.VC.cancelRoute(), true);
  assert.ok(wr.calls.some((c) => 'route' in c && c.route === null), 'cancelling drops the drive\'s route');
});

// ------------------------------------------------------------------ fail closed

test('a wrong world fails closed', async () => {
  const E = await env();
  // The open session on the rural road.
  let sim = createSim();
  const pack = openPack(sim.VC);
  let res = await sim.VC.load({ session: openSession(pack), pack });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /expected world "open:ingolstadt-01@2026\.12", loaded world "rural"/);

  // The open session on the Ingolstadt route (map world).
  sim = createSim({ worldRoads: { active: () => ({ id: 'map:ingolstadt-01@2026.12' }), map: () => null } });
  res = await sim.VC.load({ session: openSession(pack), pack });
  assert.equal(res.error.code, 'map_mismatch');

  // The rural session on the open world.
  sim = createSim({ worldRoads: openWorld(E) });
  res = await sim.VC.load({ session: session() });
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /expected world "rural", loaded world "open:ingolstadt-01@2026\.12"/);

  // The open world on another pack.
  sim = createSim({ worldRoads: openWorld(E, { world: { id: 'ingolstadt-01', version: '2026.12', sha256: 'f'.repeat(64) } }) });
  res = await sim.VC.load({ session: openSession(pack), pack });
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /pins pack c01be2d55429, the open world runs pack ffffffffffff/);

  // A pack whose places are not on the network.
  const bad = JSON.parse(JSON.stringify(pack));
  bad.pois[0].location.road_node_id = 'e0_missing@3';
  const val = host(sim.VC.validatePack(bad, { roadGraph: OGRAPH }));
  assert.equal(val.ok, false);
  assert.ok(val.errors.some((e) => e.code === 'bad_road_node'), JSON.stringify(val.errors));
});

test('an open world that failed to load fails the session at once', async () => {
  const E = await env();
  const sim = createSim({ worldRoads: openWorld(E, { state: 'failed', error: { code: 'hash_mismatch', file: 'network.json', message: 'x' } }) });
  const pack = openPack(sim.VC);
  const t0 = Date.now();
  const res = await sim.VC.load({ session: openSession(pack), pack });
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_not_loaded');
  assert.match(res.error.message, /failed to load \(hash_mismatch in network\.json\)/);
});
