// Shared by the journey-proximity-*.test.js files (one per first kind, so
// node --test runs them side by side): every guided pair over 500 seeds.

import test from 'node:test';
import assert from 'node:assert/strict';

import { JOURNEY_GUIDED, JOURNEY_RULES, compileJourney } from '../src/journey/plan.js';

export const PAIR_SEEDS = 500;

export function testPairsFrom(first) {
  for (const second of JOURNEY_GUIDED) {
    test(`journey ${first} > ${second}: proximity over ${PAIR_SEEDS} seeds`, () => {
      const spec = `journey:${first}@${JOURNEY_RULES.minLength[first]}m>${second}`;
      let redraws = 0;
      for (let i = 0; i < PAIR_SEEDS; i++) {
        const seed = 'journey-' + i;
        const plan = compileJourney(seed, spec);
        const [a, b] = plan.legs;
        for (const leg of [a, b]) {
          assert.equal(leg.forced, false, `${seed} ${spec} leg ${leg.index}: ${JSON.stringify(leg.proximity)}`);
          assert.equal(leg.proximity.ok, true);
          assert.equal(leg.proximity.clamped, 0);
        }
        assert.ok(a.u1 > a.u0, `${seed}: U_0 ${a.u1}`);
        assert.ok(Math.abs(a.endHeading) < 1e-4, `${seed}: boundary heading ${a.endHeading}`);
        assert.ok(a.u1 - a.uMax >= JOURNEY_RULES.clearance - 1e-6, `${seed}: clearance ${a.u1 - a.uMax}`);
        redraws += plan.stats.redraws;
      }
      // Redraws are allowed, but they should stay rare.
      assert.ok(redraws <= PAIR_SEEDS * 0.02, `${redraws} redraws`);
    });
  }
}
