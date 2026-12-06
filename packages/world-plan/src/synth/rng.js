// Seeded random numbers for synthetic worlds (worlds-plan.md §4.10, WP9).
//
// A synthetic world must be the same road on every load, in Node and in every
// browser, so its numbers come from integer arithmetic only (Math.imul, >>>,
// | 0): cyrb128 hashes the seed text into 128 bits and sfc32 draws from them.
// Floats are made by one exact division, so every caller sees the same values.
//
// A stream name keeps independent sequences apart: the highway layout and,
// later, its scenery draw from different streams of the same seed, so adding a
// draw to one never shifts the other.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** cyrb128 of a string: four unsigned 32-bit words. */
export function synthHash(text) {
  const str = String(text);
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/**
 * sfc32 generator for (seed, stream). Returns { uint32(), next() in [0, 1),
 * range(lo, hi) in [lo, hi), draws() }.
 */
export function createSynthRng(seed, stream) {
  const h = synthHash(String(seed) + '\u0000' + String(stream == null ? '' : stream));
  let a = h[0];
  let b = h[1];
  let c = h[2];
  let d = h[3];
  let draws = 0;
  function uint32() {
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    draws += 1;
    return t >>> 0;
  }
  // Mix the hash in before the first value is used.
  for (let i = 0; i < 12; i++) uint32();
  draws = 0;
  const next = () => uint32() / 4294967296;
  return {
    uint32: uint32,
    next: next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    draws: () => draws,
  };
}
