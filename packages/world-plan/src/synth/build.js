// Synthetic worlds composed for Node tools and tests (worlds-plan.md WP9,
// WP18, WP19).
//
// The browser bundle composes the same pieces in src/world/WorldRoads.js
// (the bundled files may not import each other); test/world/synthetic.test.js
// checks that both give the same steers.

import { createSynthRng } from './rng.js';
import { createCurvatureProfile } from './profile.js';
import { HIGHWAY_STREAM, highwayFeatureSource } from './highway.js';
import { SUBURBAN_STREAM, suburbanFeatureSource } from './suburban.js';
import { URBAN_STREAM, urbanFeatureSource } from './urban.js';
import { createSteerCorridor } from '../corridor/steer.js';

/** Synthetic kinds this package can lay out. */
export const SYNTH_KINDS = Object.freeze(['highway', 'suburban', 'urban']);

const SOURCES = {
  highway: { stream: HIGHWAY_STREAM, source: highwayFeatureSource },
  suburban: { stream: SUBURBAN_STREAM, source: suburbanFeatureSource },
  urban: { stream: URBAN_STREAM, source: urbanFeatureSource },
};

/**
 * Steer corridor of a synthetic kind for a seed: { kind, seed, profile,
 * corridor, source }. opts go to createSteerCorridor. `source` is the feature
 * source (the suburban and urban ones have stats(); the urban one's `walk` is
 * the lattice walk its plan reuses).
 */
export function createSynthCorridor(kind, seed, opts) {
  const def = Object.prototype.hasOwnProperty.call(SOURCES, kind) ? SOURCES[kind] : null;
  if (!def) throw new Error('unknown synthetic kind "' + kind + '"');
  const source = def.source(createSynthRng(seed, def.stream));
  const profile = createCurvatureProfile(source);
  return { kind: kind, seed: String(seed), profile: profile, corridor: createSteerCorridor(profile, opts), source: source };
}
