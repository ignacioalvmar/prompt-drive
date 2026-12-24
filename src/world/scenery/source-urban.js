// Urban source of the map layer (worlds-plan.md §4.10, WP19): the street
// wall, corner buildings, cross streets and paving of an urban world.
//
// The urban plan (packages/world-plan/src/urban/plan.js) has the suburb
// plan's shape (chunk, hash, gapAt, poseAt, chunkNodes, seed), so the suburb
// source (source-suburb.js) serves it: one rigid motion onto the live road
// from the first node the facade sees, chunks planned as the engine creates
// their nodes and moved into world coordinates once, their footprints and
// cross streets marked so no tree or grass stands on them, the kerb cut at
// every cross street's mouth, and the chunks streamed round the car by the
// map layer (build-buildings.js). The plan reuses the corridor's own lattice
// walk (opts.walk), so the road and its blocks come from one set of draws.
//
// Top-level names carry the SC_ / sc prefix: world.js shares one scope.

import { createUrbanPlan } from '../../../packages/world-plan/src/urban/plan.js';
import { createSuburbSource } from './source-suburb.js';

/**
 * Urban source for a seed. opts: { seed, steerAt(k), widthAt(k), outerAt(k),
 * onChunk(c, chunk), walk } (walk: the urban walk of the corridor's feature
 * source, or none to draw it again from the seed). Returns the suburb
 * source's interface over the urban plan (state().kind 'urban').
 */
function createUrbanSource(opts) {
  const o = opts || {};
  const plan = createUrbanPlan({ seed: o.seed, steerAt: o.steerAt, widthAt: o.widthAt, outerAt: o.outerAt, walk: o.walk || null });
  return createSuburbSource(Object.assign({}, o, { plan, kind: 'urban' }));
}
