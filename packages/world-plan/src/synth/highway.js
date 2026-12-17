// Highway layout rules (worlds-plan.md §4.10, WP9): an endless motorway
// alignment drawn from a seed.
//
// The road alternates a straight (0.5-3 km) with a curve: a clothoid
// transition, an arc of radius 600-2,000 m and a transition back, turning
// 12-45° in all. The heading never leaves ±60° of the heading at node 0 (the
// drift direction), so the road always makes progress: two points of it are
// at least half their distance along the road apart in a straight line, and
// it can never come back near itself (the self-proximity rule, §5).
//
// Each curve is drawn with four numbers, always in the same order: straight
// length, radius, turn and direction. The direction prefers to turn back
// toward the drift direction the further the road has strayed (always at the
// ±60° limit), and a turn away is scaled down to fit inside the limit.
//
// highwayFeatureSource(rng) is the `next` of a curvature profile
// (profile.js); rng is a createSynthRng (rng.js) on the HIGHWAY_STREAM of the
// seed. Compose them as createSteerCorridor(createCurvatureProfile(
// highwayFeatureSource(createSynthRng(seed, HIGHWAY_STREAM)))).
//
// HIGHWAY_LANES and HIGHWAY_DECO are what the facade stamps on every node:
// the engine drives one 3-lane carriageway, and the motorway zone brings the
// highway kit (hwkit.js, WP10), which builds the median and the oncoming
// carriageway beside it as scenery.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Bump when the layout a seed produces changes. */
export const HIGHWAY_VERSION = 1;

/** Random stream of the highway layout. */
export const HIGHWAY_STREAM = 'highway/layout/v1';

const HW_DEG = Math.PI / 180;

export const HIGHWAY_RULES = Object.freeze({
  // Metres of straight before each curve (and at the start).
  straight: Object.freeze({ min: 500, max: 3000 }),
  // Metres of radius of each arc.
  radius: Object.freeze({ min: 600, max: 2000 }),
  // Total turn of one curve, transitions included (rad).
  turn: Object.freeze({ min: 12 * HW_DEG, max: 45 * HW_DEG }),
  // Clothoid transition: R / 8, rounded to 10 m, within [min, max] metres.
  transition: Object.freeze({ ratio: 1 / 8, min: 80, max: 250 }),
  // Largest heading offset from node 0's heading (rad).
  drift: 60 * HW_DEG,
});

/**
 * Lanes of the highway: one carriageway of three 3.5 m lanes, all forward,
 * at 130 km/h (36.1 m/s). With no oncoming lanes the engine puts the ego in
 * the lane next to the +n edge, where the kit's median runs.
 */
export const HIGHWAY_LANES = Object.freeze([[1, Object.freeze({ forward: 3, backward: 0, width: 3.5, vmax: 36.1 })]]);

/** Roadside of the highway: the motorway profile (and the highway kit) everywhere. */
export const HIGHWAY_DECO = Object.freeze([[1, 'motorway']]);

/** Clothoid length (m) for an arc of radius r. */
export function highwayTransition(r) {
  const t = HIGHWAY_RULES.transition;
  return Math.min(t.max, Math.max(t.min, Math.round((r * t.ratio) / 10) * 10));
}

/**
 * Feature source of the highway (see header). Each call returns one feature
 * { len, k0, k1, kind }; a curve is queued as four (straight, transition,
 * arc, transition) and handed out one at a time.
 */
export function highwayFeatureSource(rng) {
  const R = HIGHWAY_RULES;
  const queue = [];
  return function highwayNext(state) {
    if (queue.length) return queue.shift();
    const straight = rng.range(R.straight.min, R.straight.max);
    const radius = rng.range(R.radius.min, R.radius.max);
    const want = rng.range(R.turn.min, R.turn.max);
    const u = rng.next();
    // The straight does not turn: the curve starts at the current offset.
    const h = state && typeof state.theta === 'number' && isFinite(state.theta) ? state.theta : 0;
    const strayed = Math.min(1, Math.abs(h) / R.drift);
    const back = h > 0 ? -1 : 1;
    let sign = u < 0.5 + 0.5 * strayed ? back : -back;
    let turn = want;
    if (sign !== back || h === 0) {
      // Turning away: fit the turn inside the drift limit, or turn back.
      const room = R.drift - Math.abs(h);
      if (room < R.turn.min) {
        sign = back;
      } else {
        turn = R.turn.min + (want - R.turn.min) * Math.min(1, (room - R.turn.min) / (R.turn.max - R.turn.min));
      }
    }
    const k = sign / radius;
    const lt = highwayTransition(radius);
    // Total turn = k * (arc + transition): each transition turns k * lt / 2.
    const arc = turn * radius - lt;
    queue.push(
      { len: lt, k0: 0, k1: k, kind: 'transition' },
      { len: arc, k0: k, k1: k, kind: 'arc' },
      { len: lt, k0: k, k1: 0, kind: 'transition' },
    );
    return { len: straight, k0: 0, k1: 0, kind: 'straight' };
  };
}
