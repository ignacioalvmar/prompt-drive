// Journey compiler (plan section D, stage T0a): spec parsing and limits, the
// boundary lines U_i, the axis heading at every boundary, the composed
// profile, redraws, and golden hashes. Proximity over 500 seeds per guided
// pair is in journey-proximity-*.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { STEP } from '../src/constants.js';
import { runCorridor } from '../src/recurrence.js';
import { createSynthRng } from '../src/synth/rng.js';
import { createCurvatureProfile } from '../src/synth/profile.js';
import { highwayFeatureSource } from '../src/synth/highway.js';
import { suburbanFeatureSource } from '../src/synth/suburban.js';
import { urbanFeatureSource } from '../src/synth/urban.js';
import { createSteerCorridor } from '../src/corridor/steer.js';
import {
  JOURNEY_VERSION,
  JOURNEY_KINDS,
  JOURNEY_GUIDED,
  JOURNEY_RULES,
  parseJourneySpec,
  journeySpecString,
  compileJourney,
  journeyLegAt,
} from '../src/journey/plan.js';
import * as pkg from '../index.js';

const ORIGIN = { x: 0, z: 0, a: Math.PI / 2 };
const SOURCES = { highway: highwayFeatureSource, suburban: suburbanFeatureSource, urban: urbanFeatureSource };
const SPEC_A = 'journey:highway@3km>suburban@2km>urban@1km>highway';
const SPEC_B = 'journey:rural@4km>suburban@3km>urban@2km>highway;hand:right';

function sha(chunks, extra) {
  const h = crypto.createHash('sha256');
  for (const c of chunks) h.update(Buffer.from(c.buffer, c.byteOffset, c.byteLength));
  if (extra) h.update(extra);
  return h.digest('hex');
}

test('journey: exports and version', () => {
  assert.equal(JOURNEY_VERSION, 1);
  assert.deepEqual(JOURNEY_KINDS, ['rural', 'highway', 'suburban', 'urban', 'country']);
  assert.deepEqual(JOURNEY_GUIDED, ['highway', 'suburban', 'urban', 'country']);
  assert.deepEqual(JOURNEY_RULES.minLength, { highway: 2000, suburban: 1000, urban: 600, rural: 1500, country: 1500 });
  assert.equal(JOURNEY_RULES.maxLegs, 12);
  assert.equal(JOURNEY_RULES.exitRadius.highway >= 600, true);
  assert.equal(JOURNEY_RULES.exitRadius.suburban, 80);
  assert.equal(JOURNEY_RULES.redraws, 8);
  assert.equal(pkg.compileJourney, compileJourney);
  assert.equal(pkg.JOURNEY_VERSION, JOURNEY_VERSION);
});

test('journey: spec parsing', () => {
  assert.deepEqual(parseJourneySpec(SPEC_B), {
    legs: [
      { kind: 'rural', length: 4000, level: null },
      { kind: 'suburban', length: 3000, level: null },
      { kind: 'urban', length: 2000, level: null },
      { kind: 'highway', length: null, level: null },
    ],
    hand: 'right',
  });
  assert.deepEqual(parseJourneySpec('journey:highway'), { legs: [{ kind: 'highway', length: null, level: null }], hand: null });
  assert.deepEqual(parseJourneySpec(' journey: urban@650m > suburban@1.5km > rural ; hand:left ').legs, [
    { kind: 'urban', length: 650, level: null },
    { kind: 'suburban', length: 1500, level: null },
    { kind: 'rural', length: null, level: null },
  ]);
  // Canonical strings round-trip.
  for (const s of [SPEC_A, SPEC_B, 'journey:urban@650m>suburban@1500m>rural;hand:left']) {
    assert.equal(journeySpecString(parseJourneySpec(s)), s);
  }
  assert.equal(journeySpecString(parseJourneySpec('journey:suburban@1.5km>urban')), 'journey:suburban@1500m>urban');
  // Minimum lengths, at and just below.
  for (const kind of JOURNEY_KINDS) {
    const min = JOURNEY_RULES.minLength[kind];
    assert.equal(parseJourneySpec(`journey:${kind}@${min}m>highway`).legs[0].length, min);
    assert.throws(() => parseJourneySpec(`journey:${kind}@${min - 1}m>highway`), /shorter than the/);
  }
  const bad = [
    [null, /must be a string/],
    ['highway@3km>urban', /must start with "journey:"/],
    ['journey:', /no legs/],
    ['journey:forest@3km>urban', /unknown kind/],
    ['journey:highway@3km>urban@1km', /last leg is endless/],
    ['journey:highway>urban', /needs a length/],
    ['journey:highway@3>urban', /bad length/],
    ['journey:highway@3mi>urban', /bad length/],
    ['journey:highway@-3km>urban', /bad length/],
    ['journey:highway@3km@2>urban', /too many "@"/],
    ['journey:highway@300km>urban', /longer than/],
    ['journey:highway@3km>urban;hand:middle', /hand must be left or right/],
    ['journey:highway@3km>urban;hand:left;hand:right', /hand given twice/],
    ['journey:highway@3km>urban;speed:fast', /unknown option/],
    ['journey:highway@3km>urban;hand', /bad option/],
    ['journey:' + Array(12).fill('urban@1km').join('>') + '>highway', /at most 12 legs/],
  ];
  for (const [spec, re] of bad) assert.throws(() => parseJourneySpec(spec), re, String(spec));
  assert.equal(parseJourneySpec('journey:' + Array(11).fill('urban@1km').join('>') + '>highway').legs.length, 12);
});

test('journey: boundaries, axis heading and the composed road', () => {
  for (const [seed, spec] of [
    ['prompt drive', SPEC_A],
    ['3b2f86cd', SPEC_B],
    ['b4e6eba7', 'journey:suburban@1km>urban@600m>highway@2km>rural@1500m>urban@1km>suburban@2.5km>highway'],
  ]) {
    const plan = compileJourney(seed, spec);
    const { legs, boundaries } = plan;
    assert.equal(plan.spec, journeySpecString(parseJourneySpec(spec)));
    assert.equal(boundaries.length, legs.length - 1);
    assert.equal(legs[0].u0, 0);
    assert.equal(legs[0].s0, 0);
    for (let i = 0; i < boundaries.length; i++) {
      assert.ok(boundaries[i] > (i ? boundaries[i - 1] : 0), `${spec}: U_${i} = ${boundaries[i]} not increasing`);
      assert.equal(legs[i].u1, boundaries[i]);
      assert.equal(legs[i + 1].u0, legs[i].u1);
      assert.equal(legs[i + 1].s0, legs[i].s1);
      assert.ok(Number.isInteger(legs[i].node1), 'legs end on whole nodes');
    }
    const last = legs[legs.length - 1];
    assert.equal(last.endless, true);
    assert.equal(last.u1, null);
    assert.equal(last.s1, null);

    // The journey road as the engine builds it, from node 0.
    const count = last.node0 + 300;
    const nodes = runCorridor(ORIGIN, plan.corridor.steerAt, count);
    assert.equal(plan.corridor.stats().clamped, 0);
    for (const leg of legs) {
      if (leg.kind === 'rural') {
        if (!leg.endless) assert.ok(Math.abs(leg.u1 - leg.u0 - leg.length) < 1e-6, 'a rural leg is its axis distance');
        assert.equal(leg.placeholder, true);
        continue;
      }
      // Every guided leg starts and (if finite) ends on the axis heading.
      assert.ok(Math.abs(nodes[leg.node0].a - ORIGIN.a) < 1e-4, `${spec} leg ${leg.index} start heading`);
      if (leg.endless) continue;
      const end = nodes[leg.node1];
      assert.ok(Math.abs(end.a - ORIGIN.a) < 1e-4, `${spec} leg ${leg.index} boundary heading ${end.a - ORIGIN.a}`);
      assert.ok(Math.abs(leg.endHeading) < 1e-4);
      assert.ok(leg.cut >= leg.length, 'the road is at least the length asked for');
      assert.ok(leg.leadOut >= JOURNEY_RULES.leadOut[leg.kind] - 1e-9, `lead-out ${leg.leadOut}`);
      assert.ok(leg.u1 - leg.uMax >= JOURNEY_RULES.clearance - 1e-6, 'U_i clears the leg');
      assert.ok(leg.uMin >= leg.u0 - 1e-6, 'no leg here regresses past its start');
      if (leg.kind === 'urban') assert.equal(leg.exit.length, 0, 'urban needs no exit arc');
      if (leg.exit.radius != null) assert.equal(leg.exit.radius, JOURNEY_RULES.exitRadius[leg.kind]);
      assert.equal(leg.proximity.ok, true);
      assert.equal(leg.draws, 1);
      // Without a rural leg before it, U_i is where the engine's node lies.
      if (!legs.slice(0, leg.index).some((l) => l.kind === 'rural')) {
        assert.ok(Math.abs(end.z - leg.u1) < 1e-6, `${spec} leg ${leg.index}: node u ${end.z} vs U ${leg.u1}`);
      }
    }
    for (const leg of legs) assert.equal(journeyLegAt(plan, leg.s0 + 5), leg.index);
    assert.equal(journeyLegAt(plan, -10), 0);
  }
});

test('journey: each leg is its own generator road, whatever comes before it', () => {
  const seed = 'prompt drive';
  const plan = compileJourney(seed, SPEC_A);
  // The endless last leg serves the plain generator's steers on its stream.
  const last = plan.legs[plan.legs.length - 1];
  assert.match(last.stream, /^highway\/layout\/v1#journey\/v1\/leg3\/draw0$/);
  const own = createSteerCorridor(createCurvatureProfile(SOURCES.highway(createSynthRng(seed, last.stream))));
  for (let k = 0; k < 3000; k++) assert.equal(plan.corridor.quantAt(last.node0 + k), own.quantAt(k), `node ${k}`);
  // A finite leg follows its generator up to the cut.
  const sub = plan.legs[1];
  const gen = createCurvatureProfile(SOURCES.suburban(createSynthRng(seed, sub.stream)));
  for (let s = 0; s < sub.cut; s += 37) assert.equal(plan.profile.thetaAt(sub.s0 + s), gen.thetaAt(s));
  assert.equal(plan.profile.thetaAt(sub.s1 - 1), plan.profile.thetaAt(sub.s1 - 1 - (sub.leadOut - 2)), 'the lead-out is straight');
  // Changing an earlier leg's length moves the later legs but keeps their road.
  const other = compileJourney(seed, 'journey:highway@5km>suburban@2km>urban@1km>highway');
  for (let i = 1; i < 4; i++) {
    const a = plan.legs[i];
    const b = other.legs[i];
    assert.equal(a.stream, b.stream);
    assert.notEqual(a.s0, b.s0);
    for (let k = 0; k < 150; k++) assert.equal(plan.corridor.quantAt(a.node0 + k), other.corridor.quantAt(b.node0 + k));
  }
  // The same seed and spec always give the same journey; another seed another.
  const again = compileJourney(seed, parseJourneySpec(SPEC_A));
  assert.deepEqual(again.boundaries, plan.boundaries);
  assert.notDeepEqual(compileJourney('another', SPEC_A).boundaries, plan.boundaries);
  // features() covers the journey in order, each tagged with its leg.
  const fs = plan.profile.features(0, plan.legs[3].s0 + 1000);
  assert.equal(fs[0].s0, 0);
  for (let i = 1; i < fs.length; i++) {
    assert.ok(Math.abs(fs[i].s0 - (fs[i - 1].s0 + fs[i - 1].len)) < 1e-6, 'features are contiguous');
    assert.ok(fs[i].leg >= fs[i - 1].leg);
  }
  assert.deepEqual([...new Set(fs.map((f) => f.leg))], [0, 1, 2, 3]);
  assert.ok(fs.some((f) => f.kind === 'exit-arc'));
});

test('journey: rural placeholders and the level', () => {
  const plan = compileJourney('3b2f86cd', SPEC_B, { level: 2 });
  assert.equal(plan.hand, 'right');
  assert.equal(plan.boundaries[0], 4000);
  assert.ok(plan.legs.every((l) => l.level === 2));
  assert.equal(plan.legs[0].stream, null);
  assert.equal(plan.legs[0].s1, 4000);
  assert.equal(plan.profile.thetaAt(1234), 0);
  assert.equal(compileJourney('x', 'journey:rural').legs[0].endless, true);
  assert.equal(compileJourney('x', 'journey:highway').boundaries.length, 0);
  assert.equal(compileJourney('x', 'journey:highway').legs[0].level, null);
});

test('journey: a leg that fails the check is drawn again', () => {
  // A wide rule (400 m within 320 nodes) that the first draw of this seed's
  // second leg breaks and the second draw keeps.
  const rules = { proximity: { wide: { distance: 400, minNodes: 320 } } };
  const spec = 'journey:suburban@1km>suburban';
  const plan = compileJourney('seed47', spec, { rules });
  assert.deepEqual(plan.legs.map((l) => l.draws), [1, 2]);
  assert.equal(plan.stats.redraws, 1);
  assert.equal(plan.stats.forced, 0);
  assert.match(plan.legs[1].stream, /\/leg1\/draw1$/);
  assert.equal(plan.legs[1].proximity.ok, true);
  // The default rules keep the first draw.
  assert.deepEqual(compileJourney('seed47', spec).legs.map((l) => l.draws), [1, 1]);
});

test('journey: golden hashes', () => {
  const a = compileJourney('prompt drive', SPEC_A);
  const b = compileJourney('3b2f86cd', SPEC_B);
  const chunks = (plan) => [0, 1, 2, 3].map((c) => plan.corridor.chunk(c));
  const bounds = (plan) => plan.boundaries.map((u) => u.toFixed(6)).join(',');
  assert.equal(bounds(a), '4681.708547,6264.133134,6924.141870');
  assert.equal(bounds(b), '4000.000000,6129.058045,7499.070824');
  assert.equal(sha(chunks(a), bounds(a)), '4020b72417b67251f7375a1e74c9f16afc880963803e445fbf32095478b56645');
  assert.equal(sha(chunks(b), bounds(b)), '3f43076ca32b8295ac7fa9c6cfe76998e152279fbdedd2f0c9195b454b0a0995');
});
