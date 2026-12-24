// Curvature profiles (worlds-plan.md §4.10, WP9): a road described by how it
// turns along its length, grown feature by feature as far as it is asked for.
//
// A feature has a length in metres and a curvature that runs linearly from k0
// to k1 over it (1/m; > 0 turns left, the sign of the engine's steer):
//
//   k0 = k1 = 0    a straight
//   k0 = k1 != 0   an arc of radius 1 / |k0|
//   k0 != k1       a clothoid transition
//
// The heading offset Θ(s), the angle turned left between s = 0 and s, is a
// quadratic within each feature and is evaluated in closed form, so a steer
// table derived from it (corridor/steer.js) never drifts however far it runs.
// Before s = 0 the road is straight (Θ = 0).
//
// `next(state)` supplies the features in order, state = { s, theta, count }
// at the start of the feature asked for. The profile keeps every feature (a
// highway has about one per kilometre), so any s can be looked up again.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/**
 * Profile over the features `next` supplies. `opts.maxLength` (m, default
 * 1e8) bounds how far it grows: beyond it thetaAt keeps the last heading.
 */
export function createCurvatureProfile(next, opts) {
  const maxLength = opts && opts.maxLength > 0 ? opts.maxLength : 1e8;
  const feats = [];
  let end = 0;
  let endTheta = 0;
  let cursor = 0;

  function grow(s) {
    while (end <= s && end < maxLength) {
      const f = next({ s: end, theta: endTheta, count: feats.length });
      if (!f || !(f.len > 0) || !isFinite(f.len) || typeof f.k0 !== 'number' || !isFinite(f.k0) || typeof f.k1 !== 'number' || !isFinite(f.k1)) {
        throw new Error('curvature profile: unusable feature ' + feats.length + ' at s = ' + end);
      }
      feats.push({ s0: end, len: f.len, k0: f.k0, k1: f.k1, th0: endTheta, kind: typeof f.kind === 'string' ? f.kind : '' });
      endTheta += (f.k0 + f.k1) * 0.5 * f.len;
      end += f.len;
    }
  }

  /** Index of the feature that holds s (0 <= s < end). */
  function find(s) {
    grow(s);
    const c = feats[cursor];
    if (c && c.s0 <= s && s < c.s0 + c.len) return cursor;
    const n = cursor + 1;
    if (n < feats.length && feats[n].s0 <= s && s < feats[n].s0 + feats[n].len) {
      cursor = n;
      return n;
    }
    let lo = 0;
    let hi = feats.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (feats[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    cursor = lo;
    return lo;
  }

  function thetaIn(f, s) {
    const u = Math.min(s - f.s0, f.len);
    return f.th0 + f.k0 * u + ((f.k1 - f.k0) * u * u) / (2 * f.len);
  }

  return {
    /** Heading offset (rad, > 0 left) at arc length s. */
    thetaAt(s) {
      if (!(s > 0)) return 0;
      if (s >= maxLength) s = maxLength;
      return thetaIn(feats[find(s)], s);
    },
    /** Curvature (1/m, > 0 left) at arc length s. */
    kappaAt(s) {
      if (!(s >= 0) || s >= maxLength) return 0;
      const f = feats[find(s)];
      return f.k0 + ((f.k1 - f.k0) * (s - f.s0)) / f.len;
    },
    /** Features overlapping [from, to) metres, as copies. */
    features(from, to) {
      const a = from > 0 ? from : 0;
      const b = Math.min(to, maxLength);
      if (!(b > a)) return [];
      grow(b);
      const out = [];
      for (let i = find(a); i < feats.length && feats[i].s0 < b; i++) {
        const f = feats[i];
        out.push({ s0: f.s0, len: f.len, k0: f.k0, k1: f.k1, th0: f.th0, kind: f.kind });
      }
      return out;
    },
    /** Features generated so far, and the length they cover (m). */
    count: () => feats.length,
    length: () => end,
    maxLength: maxLength,
  };
}
