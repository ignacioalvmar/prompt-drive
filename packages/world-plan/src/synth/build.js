// Synthetic worlds composed for Node tools and tests (worlds-plan.md WP9).
//
// The browser bundle composes the same pieces in src/world/WorldRoads.js
// (the bundled files may not import each other); test/world/synthetic.test.js
// checks that both give the same steers.

import { createSynthRng } from './rng.js';
import { createCurvatureProfile } from './profile.js';
import { HIGHWAY_STREAM, highwayFeatureSource } from './highway.js';
import { createSteerCorridor } from '../corridor/steer.js';

/** Synthetic kinds this package can lay out. */
export const SYNTH_KINDS = Object.freeze(['highway']);

/**
 * Steer corridor of a synthetic kind for a seed: { kind, seed, profile,
 * corridor }. opts go to createSteerCorridor.
 */
export function createSynthCorridor(kind, seed, opts) {
  if (kind !== 'highway') throw new Error('unknown synthetic kind "' + kind + '"');
  const profile = createCurvatureProfile(highwayFeatureSource(createSynthRng(seed, HIGHWAY_STREAM)));
  return { kind: kind, seed: String(seed), profile: profile, corridor: createSteerCorridor(profile, opts) };
}
