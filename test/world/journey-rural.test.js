/**
 * Native rural journey legs (plan section D, stage T2), on the engine's own
 * road generator: the offline harness (engine-harness.js) runs the BUILT main
 * bundle's midline and heightmap beside the built world bundle. The 300-seed
 * go / no-go sweep is journey-sweep.js; this file runs a few seeds of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createEngine } = require('./engine-harness.js');
const { runOne, seedOf, SPECS } = require('./journey-sweep.js');

// The rural road with no world: (i, x, y, z, a) of every live node after
// 1,500 nodes driven. Equal to the bundle before the journey seams (T2).
const RURAL = { 'Hanne!': '5f5ea8c113a7b96a', '3b2f86cd': '122b3506dd4b6ffd' };

test('with no journey the rural road is unchanged', () => {
  for (const seed of Object.keys(RURAL)) {
    const e = createEngine({ seed: seed, search: '?world=rural' });
    assert.equal(e.load().ok, true);
    e.drive(1500);
    const h = crypto.createHash('sha256');
    let n = 0;
    for (const p of e.nodes()) {
      h.update([p.i, p.x, p.y, p.z, p.a].join(',') + '\n');
      n++;
    }
    assert.equal(n, 2002);
    assert.equal(h.digest('hex').slice(0, 16), RURAL[seed], seed);
  }
});

test('the registry and facade take rural legs', () => {
  const e = createEngine({ seed: '3b2f86cd', search: '?world=' + encodeURIComponent(SPECS[1]) });
  const WR = e.state.WR;
  const ok = JSON.parse(JSON.stringify(WR.check('journey:rural@2km>urban@1km>rural')));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const bad = JSON.parse(JSON.stringify(WR.check('journey:moon@2km>urban')));
  assert.equal(bad.ok, false);
  const j = JSON.parse(JSON.stringify(WR.journey()));
  assert.deepEqual(j.legs.map((l) => l.kind), ['highway', 'rural', 'suburban']);
  assert.ok(j.runtime && Array.isArray(j.runtime.segments));
});

for (const [i, spec] of [[0, SPECS[0]], [1, SPECS[1]], [2, SPECS[2]]]) {
  test('a journey on the engine: ' + spec.slice(8), async () => {
    const r = await runOne(seedOf(i), spec, { drive: 1200, resume: 700 });
    assert.equal(r.ok, true, JSON.stringify({ tail: r.tail, vehicle: r.vehicle, reason: r.reason }));
    assert.equal(r.errors, 0);
    // The journey's own nodes never come near the road (the rule the native
    // generator keeps for itself is the engine's).
    assert.equal(r.proximity.hard.journey, 0, JSON.stringify(r.proximity));
    assert.equal(r.proximity.cosmetic.journey, 0, JSON.stringify(r.proximity));
    // Loaded at node 700 and driven on: the same road.
    assert.equal(r.resume.ok, true);
    assert.ok(r.resume.compared > 100);
    assert.equal(r.resume.diff, 0, JSON.stringify(r.resume));
    const modes = r.segments.map((s) => s.mode);
    if (spec.startsWith('journey:rural')) {
      assert.deepEqual(modes.slice(0, 3), ['native', 'entry', 'guided']);
      assert.equal(r.runtime.latches, 1);
    } else {
      assert.equal(modes[0], 'guided');
    }
    if (spec === SPECS[1]) {
      assert.ok(modes.includes('native'));
      assert.equal(r.runtime.handbacks, 1);
    }
  });
}
