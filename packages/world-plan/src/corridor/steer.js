// Steer tables of synthetic worlds, served in chunks (worlds-plan.md §4.6,
// §4.10, WP9).
//
// A synthetic world describes its road by a curvature profile: the heading
// offset Θ(s) at arc length s (synth/profile.js). Node k of the engine road
// stands for s = STEP * k (consecutive nodes are 10 * cos(θ / 2) m apart, a
// shortfall of 4e-5 m per node at R = 600 m), and the steer that creates node
// k + 1 turns the heading by Θ(s[k+1]) - Θ(s[k]).
//
// Steers are quantised to 1e-4 like a pinned corridor (int16 round(bT * 1e4),
// §4.5). What is rounded is each node's cumulative steer, not each step, so
// rounding never accumulates: the live heading stays within 0.5e-4 * RL =
// 2.3e-5 rad of the profile for ever, and steer k is a pure function of k.
// That is what lets the engine's loader fast-forward or restart anywhere.
//
// Steers are computed a chunk (CORRIDOR_CHUNK_NODES) at a time on first use
// and kept in a small cache; a chunk computed again is identical. A profile
// must keep |steer| <= BT_MAX: a step past it is clamped and counted
// (stats().clamped), and the heading then no longer follows the profile.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.
// The engine constants are repeated here; test/synth.test.js checks them
// against constants.js.

/** Engine constants used here: RL, STEP, BT_MAX, and the steer quantum. */
export const CORRIDOR_CONSTANTS = Object.freeze({ rl: 0.463, step: 10, btMax: 1.5, quant: 1e4 });

/** Steers per chunk. */
export const CORRIDOR_CHUNK_NODES = 1024;

/**
 * Steer corridor over a curvature profile (anything with thetaAt(s)).
 * opts: { chunkNodes = 1024, cacheChunks = 16, maxNodes = 1e7 }. Beyond
 * maxNodes the road runs straight.
 */
export function createSteerCorridor(profile, opts) {
  const o = opts || {};
  const K = CORRIDOR_CONSTANTS;
  const N = Number.isInteger(o.chunkNodes) && o.chunkNodes > 0 ? o.chunkNodes : CORRIDOR_CHUNK_NODES;
  const keep = Number.isInteger(o.cacheChunks) && o.cacheChunks > 0 ? o.cacheChunks : 16;
  const maxNodes = o.maxNodes > 0 ? Math.floor(o.maxNodes) : 1e7;
  const limit = Math.round(K.btMax * K.quant);
  const cache = new Map();
  const stats = { computed: 0, hits: 0, clamped: 0 };

  // Cumulative steer of node k, in quanta (an integer).
  function target(k) {
    if (!(k > 0)) return 0;
    const kk = k > maxNodes ? maxNodes : k;
    return Math.round((profile.thetaAt(K.step * kk) / K.rl) * K.quant);
  }

  function compute(c) {
    const q = new Int16Array(N);
    const k0 = c * N;
    let prev = target(k0);
    for (let j = 0; j < N; j++) {
      const t = target(k0 + j + 1);
      let d = t - prev;
      if (d > limit) {
        d = limit;
        stats.clamped += 1;
      } else if (d < -limit) {
        d = -limit;
        stats.clamped += 1;
      }
      q[j] = d;
      prev = t;
    }
    stats.computed += 1;
    return q;
  }

  function chunk(c) {
    let q = cache.get(c);
    if (q) {
      stats.hits += 1;
      // Most recently used last.
      cache.delete(c);
      cache.set(c, q);
      return q;
    }
    q = compute(c);
    cache.set(c, q);
    if (cache.size > keep) cache.delete(cache.keys().next().value);
    return q;
  }

  function quantAt(k) {
    if (!(k >= 0) || !isFinite(k)) return 0;
    const i = Math.floor(k);
    const c = Math.floor(i / N);
    return chunk(c)[i - c * N];
  }

  return {
    chunkNodes: N,
    maxNodes: maxNodes,
    /** Steer that creates node k + 1 (0 before node 0). */
    steerAt: (k) => quantAt(k) / K.quant,
    /** The same steer in quanta of 1e-4. */
    quantAt: quantAt,
    /** Steers k = c * chunkNodes ... + chunkNodes - 1 in quanta (a copy). */
    chunk: (c) => (Number.isInteger(c) && c >= 0 ? chunk(c).slice() : new Int16Array(0)),
    /** Heading offset (rad, > 0 left) the engine reaches at node k: the profile's, rounded. */
    headingOffsetAt: (k) => (target(k) / K.quant) * K.rl,
    /** The profile's own heading offset at node k. */
    profileOffsetAt: (k) => (k > 0 ? profile.thetaAt(K.step * Math.min(k, maxNodes)) : 0),
    stats: () => ({ chunkNodes: N, cached: cache.size, computed: stats.computed, hits: stats.hits, clamped: stats.clamped }),
  };
}
