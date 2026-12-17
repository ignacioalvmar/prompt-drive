// Journey legs with their own road complexity, pinned draws and live edits
// (editJourney): the road the engine has built up to the lock never moves,
// a lock leg can end no sooner than its road allows, and legs after it are
// replaced by any valid legs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { STEP } from '../src/constants.js';
import {
  JOURNEY_RULES,
  parseJourneySpec,
  journeySpecString,
  compileJourney,
  editJourney,
} from '../src/journey/plan.js';

const SEEDS = ['legs1', 'edit-a', 'edit-b', 'edit-c', '42'];

function sameSteers(a, b, from, to) {
  for (let k = from; k <= to; k++) if (a.corridor.steerAt(k) !== b.corridor.steerAt(k)) return k;
  return -1;
}

test('a leg may name its road complexity', () => {
  const p = parseJourneySpec('journey:urban:hard@1km>highway:easy@3km>suburban');
  assert.deepEqual(p.legs.map((l) => [l.kind, l.level, l.length]), [
    ['urban', 'hard', 1000],
    ['highway', 'easy', 3000],
    ['suburban', null, null],
  ]);
  assert.equal(journeySpecString(p), 'journey:urban:hard@1km>highway:easy@3km>suburban');
  // Specs without levels keep their canonical string.
  assert.equal(journeySpecString(parseJourneySpec('journey:rural@3km>urban')), 'journey:rural@3km>urban');
  assert.throws(() => parseJourneySpec('journey:urban:steepest@1km>highway'), /unknown road complexity/);
  assert.throws(() => parseJourneySpec('journey:urban:hard:easy@1km>highway'), /too many ":"/);
});

test('levels change no road: same steers, own flag and level per leg', () => {
  const a = compileJourney('legs1', 'journey:highway@2km>suburban@1km>urban', { level: 'normal' });
  const b = compileJourney('legs1', 'journey:highway:hard@2km>suburban:straight@1km>urban', { level: 'normal' });
  assert.equal(sameSteers(a, b, 0, 1200), -1);
  assert.deepEqual(b.legs.map((l) => [l.level, l.own]), [['hard', true], ['straight', true], ['normal', false]]);
  assert.deepEqual(a.legs.map((l) => [l.level, l.own]), [['normal', false], ['normal', false], ['normal', false]]);
});

test('a pinned draw is kept without redraws', () => {
  for (const seed of SEEDS) {
    const a = compileJourney(seed, 'journey:suburban@1km>urban@1km>highway');
    const pins = a.legs.map((l) => l.draws - 1);
    const b = compileJourney(seed, 'journey:suburban@1km>urban@1km>highway', { draws: pins });
    assert.equal(sameSteers(a, b, 0, 800), -1, seed);
    assert.deepEqual(b.legs.map((l) => l.draws), a.legs.map((l) => l.draws), seed);
    assert.equal(b.stats.redraws, 0);
  }
});

test('ending the endless last leg keeps the road up to the lock', () => {
  for (const seed of SEEDS) {
    const plan = compileJourney(seed, 'journey:highway@2km>suburban@1km>urban');
    const L = plan.legs[2];
    const lock = L.node0 + 60;
    const res = editJourney(plan, { lock: lock, legs: [{ kind: 'highway', level: 'easy', length: null }] });
    assert.equal(res.ok, true, seed + ' ' + res.message);
    assert.equal(res.lockLeg, 2);
    // The shortest urban leg past a lock 60 nodes in.
    assert.equal(res.minLength, Math.max(JOURNEY_RULES.minLength.urban, (60 + 1) * STEP));
    assert.equal(res.spec, 'journey:highway@2km>suburban@1km>urban@' + res.minLength + 'm>highway:easy');
    assert.equal(sameSteers(plan, res.plan, 0, lock), -1, seed);
    const N = res.plan.legs[2];
    assert.equal(N.length, res.minLength);
    assert.ok(N.node1 > lock, seed);
    assert.equal(res.plan.legs[3].kind, 'highway');
    assert.equal(res.plan.legs[3].level, 'easy');
  }
});

test('the lock leg can end later, never sooner than its road allows', () => {
  const plan = compileJourney('legs1', 'journey:highway@2km>suburban@1km>urban');
  const L = plan.legs[2];
  const lock = L.node0 + 80;
  const later = editJourney(plan, { lock: lock, length: 2500, legs: [{ kind: 'suburban' }] });
  assert.equal(later.ok, true, later.message);
  assert.equal(later.plan.legs[2].length, 2500);
  assert.equal(sameSteers(plan, later.plan, 0, lock), -1);
  const soon = editJourney(plan, { lock: lock, length: 600, legs: [{ kind: 'suburban' }] });
  assert.equal(soon.ok, false);
  assert.equal(soon.code, 'too_short');
  assert.equal(soon.minLength, 810);
});

test('legs after the lock leg are replaced; its built end stays', () => {
  for (const seed of SEEDS) {
    const plan = compileJourney(seed, 'journey:highway@2km>suburban@1km>urban');
    // Lock in the highway leg: its length can grow, the rest is replaced.
    const lock = plan.legs[0].node0 + 50;
    const res = editJourney(plan, { lock: lock, legs: [{ kind: 'urban', level: 'hard', length: 1000 }, { kind: 'country' }] });
    assert.equal(res.ok, true, res.message);
    assert.equal(res.spec, 'journey:highway@2km>urban:hard@1km>country');
    assert.equal(sameSteers(plan, res.plan, 0, lock), -1);
    // Lock inside the highway leg's exit: past its cut, the length is fixed.
    const H = plan.legs[0];
    const pastCut = H.node0 + Math.ceil(H.cut / STEP) + 2;
    if (pastCut < H.node1) {
      const late = editJourney(plan, { lock: pastCut, length: 3000, legs: [{ kind: 'urban' }] });
      assert.equal(late.ok, false, seed);
      assert.equal(late.code, 'too_late');
      const keep = editJourney(plan, { lock: pastCut, legs: [{ kind: 'urban' }] });
      assert.equal(keep.ok, true, keep.message);
      assert.equal(keep.plan.legs[0].node1, H.node1);
      assert.equal(sameSteers(plan, keep.plan, 0, H.node1), -1);
    }
  }
});

test('an empty edit makes the lock leg the last, endless', () => {
  const plan = compileJourney('legs1', 'journey:highway@2km>suburban@1km>urban');
  const lock = plan.legs[1].node0 + 20;
  const res = editJourney(plan, { lock: lock, legs: [] });
  assert.equal(res.ok, true, res.message);
  assert.equal(res.spec, 'journey:highway@2km>suburban');
  assert.equal(sameSteers(plan, res.plan, 0, lock), -1);
});

test('rural lock legs end past the live road', () => {
  const plan = compileJourney('legs1', 'journey:rural@3km>urban');
  const res = editJourney(plan, { lock: 100, uMin: 2400, length: 2000, legs: [{ kind: 'urban' }] });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'too_short');
  assert.equal(res.minLength, 2400);
  const ok = editJourney(plan, { lock: 100, uMin: 2400, length: 2500, legs: [{ kind: 'highway' }] });
  assert.equal(ok.ok, true, ok.message);
  assert.equal(ok.spec, 'journey:rural@2500m>highway');
});

test('edits are checked as specs, and grow past 12 legs', () => {
  const plan = compileJourney('legs1', 'journey:highway@2km>suburban@1km>urban');
  const lock = plan.legs[2].node0 + 10;
  const short = editJourney(plan, { lock: lock, length: 1000, legs: [{ kind: 'highway', length: 500 }, { kind: 'urban' }] });
  assert.equal(short.ok, false);
  assert.equal(short.code, 'bad_spec');
  assert.match(short.message, /shorter than the highway minimum/);
  const bad = editJourney(plan, { lock: lock, length: 1000, legs: [{ kind: 'ferry' }] });
  assert.equal(bad.code, 'bad_spec');
  assert.equal(editJourney(plan, { lock: 'x', legs: [] }).code, 'bad_edit');
  // A long drive: append a leg after every leg.
  let p = plan;
  for (let n = 0; n < 12; n++) {
    const last = p.legs[p.legs.length - 1];
    const r = editJourney(p, { lock: last.node0 + 5, legs: [{ kind: n % 2 ? 'urban' : 'suburban' }] });
    assert.equal(r.ok, true, r.message);
    p = r.plan;
  }
  assert.equal(p.legs.length, 15);
});
