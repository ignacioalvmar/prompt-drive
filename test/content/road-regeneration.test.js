/**
 * Live road regeneration (scene-menu road complexity or seed change without a
 * page reload): the engine rebuilds the midline out of new node objects. The
 * road recorder must follow the new road, and a running session must verify
 * its map again before any tool works. Runs against the BUILT
 * static/js/content.js with the fake engine in harness.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSim, session, host, regenerate, GRAPH } = require('./harness');

const MAP = ['synth-town-01', '2026.11'];
const check = (sim) => host(sim.VC.map.check(...MAP));
const effects = (VC) => host(VC.log.events({ type: 'effect' })).map((e) => e.effect);

async function ready() {
  const sim = createSim();
  const res = await sim.VC.load({ session: session() });
  assert.equal(res.ok, true, JSON.stringify(res.error));
  return sim;
}

/** A regenerated road still loading: the chain ends at `upTo`; finish() completes it. */
function loadingRoad(sim, opts) {
  const road = regenerate(sim, Object.assign({ upTo: 600 }, opts));
  road.finish = () => {
    road.byI.get(600).next = road.byI.get(601);
    sim.handles.roadState.tail = road.tail;
  };
  return road;
}

test('recorder follows a live regeneration: check() compares the road that is live', () => {
  const sim = createSim();
  const road = sim.VC.service.road;
  assert.deepEqual(check(sim), { ok: true });
  const gen0 = road.generation;

  // Retiring nodes behind the vehicle (head moves past the last recorded node) is not a regeneration.
  const rs = sim.handles.roadState;
  const head0 = rs.head;
  let n = rs.head;
  while (n.i < 1000) n = n.next;
  rs.head = n;
  sim.tick();
  assert.equal(road.generation, gen0);
  assert.deepEqual(check(sim), { ok: true });
  rs.head = head0;

  // Live switch to a different road complexity: new geometry, new node objects.
  regenerate(sim, { perturb: (i) => i >= 1, scene: { topography: 'easy' } });
  sim.tick();
  assert.equal(road.generation, gen0 + 1);
  const easy = check(sim);
  assert.equal(easy.code, 'map_mismatch');
  assert.match(easy.message, /topography "easy"/);
  const g50 = GRAPH.nodes.find((x) => x.i === 50);
  assert.ok(Math.abs(road.live.get(50)[0] - (g50.x + 3)) < 1e-6, 'recording is the easy road');

  // Back to normal, live: pending while the new road loads, ok once it has.
  const normal = loadingRoad(sim, { scene: { topography: 'normal' } });
  sim.tick();
  assert.equal(road.generation, gen0 + 2);
  assert.equal(check(sim).code, 'map_pending');
  normal.finish(); // the same road keeps growing: no new regeneration
  sim.tick();
  assert.equal(road.generation, gen0 + 2);
  assert.deepEqual(check(sim), { ok: true });
  assert.equal(host(sim.VC.map.info()).recorded.from, 'n_0');
});

test('a bad-seed restart while loading (same head, chain cut and regrown) resets the recording', () => {
  const sim = createSim();
  const road = sim.VC.service.road;
  const gen0 = road.generation;
  const rs = sim.handles.roadState;
  const head0 = rs.head;
  const other = regenerate(sim, { perturb: (i) => i >= 1 }); // new chain
  // The loader keeps the live head object and regrows the chain after it.
  head0.next = other.head.next;
  other.head.next.prev = head0;
  rs.head = head0;
  sim.tick();
  assert.equal(road.generation, gen0 + 1);
  assert.equal(check(sim).code, 'map_mismatch');
});

test('session: a regeneration of the same map is verified again; tools wait meanwhile', async () => {
  const sim = await ready();
  const { VC } = sim;
  const road = VC.service.road;
  const seeded = [road.minI, road.maxI];
  sim.tick();
  assert.ok(host(VC.signs.state()).length > 0, 'signs before');

  const fresh = loadingRoad(sim);
  sim.tick();
  let st = host(VC.status());
  assert.equal(st.phase, 'ready');
  assert.equal(st.map.verifying, true);
  const refused = host(VC.call('search_poi', { query: 'gasolinera' }, { source: 'agent' }));
  assert.equal(refused.status, 'error');
  assert.equal(refused.error_code, 'unsupported');
  assert.match(refused.message, /regenerated/);
  assert.deepEqual([road.minI, road.maxI], seeded, 'committed graph kept');
  assert.equal(road.mismatches.length, 0);
  assert.equal(host(VC.signs.state()).length, 0, 'no signs while verifying');

  fresh.finish();
  sim.tick();
  st = host(VC.status());
  assert.equal(st.phase, 'ready');
  assert.equal(st.map.verifying, false);
  assert.notEqual(host(VC.call('search_poi', { query: 'gasolinera' }, { source: 'agent' })).status, 'error');
  assert.ok(host(VC.signs.state()).length > 0, 'signs rebuilt');
  const fx = effects(VC);
  assert.ok(fx.indexOf('road_regenerated') !== -1 && fx.indexOf('map_reverified') > fx.indexOf('road_regenerated'));
  assert.equal(VC.log.events({ type: 'session_error' }).length, 0);
});

test('session: a regeneration onto another map fails the session closed', async () => {
  const sim = await ready();
  const { VC } = sim;
  VC.task.start({ task_id: 't_regen', prompt_for_driver: 'x' });
  const poi = VC.call('search_poi', { query: 'droguería', limit: 1 }, { source: 'agent' }).candidates[0];
  assert.equal(VC.call('navigate_to', { poi_id: poi.id }, { source: 'agent' }).status, 'ok');

  regenerate(sim, { perturb: (i) => i >= 1, scene: { topography: 'easy' } });
  sim.tick();
  const st = host(VC.status());
  assert.equal(st.phase, 'failed');
  assert.equal(st.error.code, 'map_mismatch');
  assert.match(st.error.message, /regenerated.*topography "easy"/);
  assert.equal(st.task, null);
  assert.equal(st.route, null);
  const end = host(VC.log.events({ type: 'task_end' })).pop();
  assert.equal(end.task_id, 't_regen');
  assert.equal(end.ended_by, 'timeout');
  assert.ok(effects(VC).indexOf('route_cleared') !== -1);
  assert.equal(host(VC.log.events({ type: 'session_error' }))[0].code, 'map_mismatch');
  assert.equal(VC.call('search_contacts', { query: 'Pipe' }, { source: 'agent' }).status, 'error');
});

test('session: same scene config but different geometry, or a road that never loads, also fail closed', async () => {
  const geo = await ready();
  regenerate(geo, { perturb: (i) => i === 300 });
  geo.tick();
  let st = host(geo.VC.status());
  assert.equal(st.phase, 'failed');
  assert.equal(st.error.code, 'map_mismatch');
  assert.match(st.error.message, /n_300/);

  const stuck = await ready();
  loadingRoad(stuck);
  for (let k = 0; k < 120 && stuck.VC.status().phase === 'ready'; k++) stuck.tick();
  st = host(stuck.VC.status());
  assert.equal(st.phase, 'failed');
  assert.equal(st.error.code, 'map_not_loaded');
});
