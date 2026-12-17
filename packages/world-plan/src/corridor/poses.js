// Node poses of a steer corridor, a chunk at a time (worlds-plan.md WP9).
//
// The engine builds node k + 1 from node k and steer k (recurrence.js), so a
// pose depends on every steer before it. This cache keeps the pose at the
// start of every chunk it has passed, so chunk c is computed from its own
// start once chunks 0 .. c - 1 have been walked once, and is the same however
// often or in whatever order it is asked for.
//
// Node only (it imports the recurrence); the browser reads poses from the
// live road.

import { stepNode } from '../recurrence.js';

/**
 * opts: { steerAt(k), origin: { x, z, a } of node 0, chunkNodes = 1024 }.
 * chunk(c) returns a Float64Array of x, z, a for nodes c * chunkNodes ...
 * (c + 1) * chunkNodes - 1.
 */
export function createPoseCache(opts) {
  const N = Number.isInteger(opts.chunkNodes) && opts.chunkNodes > 0 ? opts.chunkNodes : 1024;
  const steerAt = opts.steerAt;
  const o = opts.origin || { x: 0, z: 0, a: Math.PI / 2 };
  // starts[c] = pose of node c * N.
  const starts = [{ i: 0, x: o.x, z: o.z, a: o.a }];

  function walk(c) {
    while (starts.length <= c) {
      let node = starts[starts.length - 1];
      for (let j = 0; j < N; j++) node = stepNode(node, steerAt(node.i));
      starts.push({ i: node.i, x: node.x, z: node.z, a: node.a });
    }
  }

  function chunk(c) {
    walk(c);
    const out = new Float64Array(3 * N);
    let node = starts[c];
    for (let j = 0; j < N; j++) {
      out[3 * j] = node.x;
      out[3 * j + 1] = node.z;
      out[3 * j + 2] = node.a;
      node = stepNode(node, steerAt(node.i));
    }
    return out;
  }

  return {
    chunkNodes: N,
    chunk: chunk,
    /** Pose { i, x, z, a } of node k. */
    poseAt(k) {
      const c = Math.floor(k / N);
      walk(c);
      let node = starts[c];
      for (let j = c * N; j < k; j++) node = stepNode(node, steerAt(node.i));
      return { i: node.i, x: node.x, z: node.z, a: node.a };
    },
  };
}
