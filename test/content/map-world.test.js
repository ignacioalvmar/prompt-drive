/**
 * Content sessions on a map world (worlds-plan.md WP17), run against the
 * BUILT static/js/content.js with a fake engine (harness.js): the road is the
 * committed maps/ingolstadt-01/2026.12/road-graph.json carried on straight past
 * its route end, and WorldRoads is a stub that reports the map world's state
 * and pins. The pack is the es-CO starter pack moved onto the map's slots.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createSim, session, host, PACK, TASKS, GRAPH } = require('./harness');

const repo = path.join(__dirname, '..', '..');
const MAP_DIR = 'maps/ingolstadt-01/2026.12/';
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');
const CORRIDOR_TEXT = read(MAP_DIR + 'corridor.json');
const CORRIDOR = JSON.parse(CORRIDOR_TEXT);
const MGRAPH = JSON.parse(read(MAP_DIR + 'road-graph.json'));
const MSLOTS = JSON.parse(read(MAP_DIR + 'slots.json'));
const WORLD_ID = 'map:ingolstadt-01@2026.12';
const sha = (text) => crypto.createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');

// The engine builds 2,000 nodes ahead; 700 past the route end are enough for
// the recorder (it keeps nodes 520 behind the newest) to pass the fingerprint.
const EXTEND = 700;

/** WorldRoads as a map world reports itself (WorldRoads.active / map). */
function mapWorld(over) {
  const m = Object.assign({
    state: 'ready',
    name: 'ingolstadt-01@2026.12',
    hand: CORRIDOR.hand,
    world: { id: CORRIDOR.world.id, version: CORRIDOR.world.version, sha256: CORRIDOR.world.sha256 },
    route: CORRIDOR.route,
    corridor: sha(CORRIDOR_TEXT),
    error: null,
  }, over || {});
  return { active: () => ({ id: WORLD_ID }), map: () => m, state: m };
}

/** The starter pack on the map: each POI on its own slot, in arc order; hash recomputed. */
function mapPack(VC) {
  const pack = JSON.parse(JSON.stringify(PACK));
  pack.pack_id = 'es-CO-starter-ingolstadt-test';
  pack.map = { map_id: 'ingolstadt-01', map_version: '2026.12' };
  const slots = MSLOTS.slots;
  assert.ok(slots.length >= pack.pois.length, `${slots.length} slots for ${pack.pois.length} POIs`);
  pack.pois.forEach((p, k) => {
    const s = slots[k];
    p.location = { coord_system: 'map_local', x: s.x, y: s.y, road_node_id: s.road_node_id };
  });
  pack.content_hash = VC.computeContentHash(pack);
  return pack;
}

function mapSession(pack, extra) {
  return session(Object.assign({ pack_id: pack.pack_id, pack_version: pack.pack_version, content_hash: pack.content_hash, map_id: 'ingolstadt-01', map_version: '2026.12' }, extra || {}));
}

function mapSim(world, opts) {
  return createSim(Object.assign({ graph: MGRAPH, extend: EXTEND, worldRoads: world === undefined ? mapWorld() : world }, opts || {}));
}

const TASK = (id) => {
  const t = TASKS.find((x) => x.task_id === id);
  return Object.assign({}, t, { prompt_for_driver: t.prompt_for_driver.es });
};

// ------------------------------------------------------------------ the pins

test('the registry pins the map world, and the committed files agree', () => {
  const sim = mapSim();
  const list = host(sim.VC.map.list());
  const e = list.find((m) => m.map_id === 'ingolstadt-01');
  assert.ok(e, 'ingolstadt-01 is a content map');
  assert.equal(e.map_version, '2026.12');
  assert.equal(e.world, WORLD_ID);
  assert.equal(e.hand, 'right');
  assert.equal(e.hand, CORRIDOR.hand);
  assert.deepEqual(e.pins, { world_sha256: CORRIDOR.world.sha256, corridor_sha256: sha(CORRIDOR_TEXT) });
  assert.deepEqual(e.scene, { sceneName: 'Hills', startNode: 0 }, 'no seed or topography: a map world ignores them');
  assert.equal(e.pinned, true);
  const rural = list.find((m) => m.map_id === 'synth-town-01');
  assert.equal(rural.world, 'rural');
  assert.equal(rural.pins, null);
  // road-graph.json and slots.json pin the same chain.
  assert.deepEqual(MGRAPH.world, CORRIDOR.world);
  assert.equal(MGRAPH.corridor_sha256, sha(CORRIDOR_TEXT));
  assert.deepEqual(MSLOTS.world, CORRIDOR.world);
  assert.deepEqual([MGRAPH.hand, MSLOTS.hand], ['right', 'right']);
  assert.deepEqual(MGRAPH.scene, { sceneName: 'Hills', world: WORLD_ID });
  assert.equal(MGRAPH.start_node, 'n_' + CORRIDOR.spawnNode);
  assert.equal(MGRAPH.route_end_node, 'n_' + CORRIDOR.routeEndNode);
  assert.equal(MGRAPH.nodes.length, CORRIDOR.routeEndNode + 1);
});

// ------------------------------------------------------------------ ready

test('a content session on the map world reaches ready', async () => {
  const sim = mapSim();
  const pack = mapPack(sim.VC);
  const val = host(sim.VC.validatePack(pack, { roadGraph: MGRAPH }));
  assert.equal(val.ok, true, JSON.stringify(val.errors));
  const res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  assert.equal(sim.VC.status().phase, 'ready');
  const head = sim.VC.log.events()[0];
  assert.equal(head.type, 'session_header');
  assert.deepEqual([head.map_id, head.map_version, head.start_node], ['ingolstadt-01', '2026.12', 'n_5']);
  const info = host(sim.VC.map.info());
  assert.deepEqual(info.live, { map_id: 'ingolstadt-01', map_version: '2026.12' });
  assert.deepEqual(info.session, { map_id: 'ingolstadt-01', map_version: '2026.12' });
  assert.equal(info.mismatches, 0);
  assert.deepEqual(host(sim.VC.map.check('ingolstadt-01', '2026.12')), { ok: true });

  // The tools work on the map: a search near the car, a route to a POI.
  sim.VC.task.start(TASK('call_brother_mobile'));
  const near = sim.VC.call('search_poi', { category: 'pharmacy', radius_m: 5000 }, { source: 'agent', turn: 1 });
  assert.ok(near.status === 'ok' || near.status === 'ambiguous', JSON.stringify(host(near)));
  assert.equal(near.candidates.length, 3, 'the three pharmacies on the map');
  for (const c of near.candidates) assert.ok(c.distance_m > 0 && c.distance_m <= 5000, 'network distance ' + c.distance_m);
  const nav = sim.VC.call('navigate_to', { poi_id: near.candidates[0].id }, { source: 'agent', turn: 2 });
  assert.equal(nav.status, 'ok', JSON.stringify(host(nav)));
  const route = host(sim.VC.routeView());
  assert.ok(route && route.length_m > 0, JSON.stringify(route));
});

test('the graph carries on past the route end with the recorded run-out', async () => {
  const sim = mapSim();
  const pack = mapPack(sim.VC);
  const res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  const rec = host(sim.VC.map.info()).recorded;
  assert.equal(rec.from, 'n_0');
  assert.ok(Number(rec.to.slice(2)) > CORRIDOR.routeEndNode, 'recorded run-out nodes kept after the seed: ' + rec.to);
  sim.setVehicle(CORRIDOR.routeEndNode + 50, 0);
  const pos = host(sim.VC.map.position());
  const endArc = MGRAPH.nodes[MGRAPH.nodes.length - 1].arc_m;
  assert.ok(pos.arc > endArc + 490 && pos.arc < endArc + 510, 'arc ' + pos.arc + ' past the route end at ' + endArc);
});

test('a session waits while the map world loads', async () => {
  const world = mapWorld({ state: 'loading', corridor: null });
  const sim = mapSim(world);
  const pack = mapPack(sim.VC);
  const pending = sim.VC.load({ session: mapSession(pack), pack });
  setTimeout(() => {
    world.state.state = 'ready';
    world.state.corridor = sha(CORRIDOR_TEXT);
  }, 30);
  const res = await pending;
  assert.equal(res.ok, true, JSON.stringify(res.error));
});

// ------------------------------------------------------------------ fail closed

test('a wrong world fails closed', async () => {
  // The map session on the rural road.
  let sim = mapSim(null);
  const pack = mapPack(sim.VC);
  let res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /expected world "map:ingolstadt-01@2026\.12", loaded world "rural"/);
  assert.equal(sim.VC.status().phase, 'failed');

  // The rural map's session on the map world.
  sim = mapSim();
  res = await sim.VC.load({ session: session() });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /expected world "rural", loaded world "map:ingolstadt-01@2026\.12"/);

  // Another guided world.
  sim = mapSim({ active: () => ({ id: 'highway/rh' }), map: () => null });
  res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.error.code, 'map_mismatch');

  // The map world, but a chain this build's content registry does not pin.
  sim = mapSim(mapWorld({ corridor: '0'.repeat(64) }));
  res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /pins corridor 99072e1afd3f on pack c01be2d55429, the map world runs corridor 000000000000/);
  assert.equal(host(res.error.detail).expected.corridor_sha256, sha(CORRIDOR_TEXT));
  sim = mapSim(mapWorld({ world: { id: 'ingolstadt-01', version: '2026.12', sha256: 'f'.repeat(64) } }));
  res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.error.code, 'map_mismatch');

  // The rural pack in a map session: the pack names its map.
  sim = mapSim();
  res = await sim.VC.load({ session: session({ map_id: 'ingolstadt-01', map_version: '2026.12' }) });
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /Pack is for map synth-town-01 2026\.11/);

  // A road that differs from the committed graph.
  sim = mapSim(undefined, { perturb: (i) => i === 150 });
  res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.equal(res.error.code, 'map_mismatch');
  assert.match(res.error.message, /differs at node n_150/);
});

test('a map world that failed to load fails the session at once', async () => {
  const world = mapWorld({ state: 'failed', corridor: sha(CORRIDOR_TEXT), error: { code: 'hash_mismatch', file: 'corridor.json', message: 'corridor.json is 0123; this build pins 9907' } });
  const sim = mapSim(world);
  const pack = mapPack(sim.VC);
  const t0 = Date.now();
  const res = await sim.VC.load({ session: mapSession(pack), pack });
  assert.ok(Date.now() - t0 < 5000, 'no wait for a road that cannot come');
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'map_not_loaded');
  assert.match(res.error.message, /Map world map:ingolstadt-01@2026\.12 failed to load \(hash_mismatch in corridor\.json\)/);
  assert.equal(host(res.error.detail).code, 'hash_mismatch');
  const check = host(sim.VC.map.check('ingolstadt-01', '2026.12'));
  assert.equal(check.code, 'map_load_failed');
});

test('the rural map still loads with no world, and identifies itself', async () => {
  const sim = createSim();
  const res = await sim.VC.load({ session: session() });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  assert.deepEqual(host(sim.VC.map.info()).live, { map_id: 'synth-town-01', map_version: '2026.11' });
  const other = host(sim.VC.map.check('ingolstadt-01', '2026.12'));
  assert.equal(other.code, 'map_mismatch');
  assert.equal(GRAPH.map_id, 'synth-town-01');
});
