// Constants of the engine's midline generator (class `ul` in
// src-extracted/deobfuscated.js). They are part of the pinned-geometry
// contract: a corridor computed offline only matches the live road while these
// equal the engine's values. test/recurrence.test.js guards against drift.

/** Heading change per unit of steer `bT`, in radians (engine `rl`). */
export const RL = 0.463;

/** Node length in metres (engine `hl`): two legs of STEP / 2 per node. */
export const STEP = 10;

/** Length of each leg: tail -> control point -> next node. */
export const LEG = STEP / 2;

/** Largest |bT| the native generator emits (its own clamp, minT/maxT * 1.5). */
export const BT_MAX = 1.5;

/** Heading of the first node in the native generator (`reset()`). */
export const NATIVE_HEADING0 = Math.PI / 2;

/** Steer quantum of a corridor: steers are round(bT * STEER_QUANT) / STEER_QUANT (§4.5). */
export const STEER_QUANT = 1e4;

/**
 * Corner radius of a map corridor (m): the builder fillets corners at R_FILLET
 * where the road has room and at no less than R_FILLET_MIN (Appendix E.5,
 * E.9: the autopilot stays within 0.6 m of its lane at 20 m, 0.9 m at 15 m).
 */
export const R_FILLET = 20;
export const R_FILLET_MIN = 15;

/** Sharpest single turn a map route may take (§4.6): 105 degrees, in radians. */
export const THETA_MAX = (105 * Math.PI) / 180;

/**
 * Tracking bound of a map corridor (m): the engine road may run at most this
 * far from the filleted reference it was marched along (WP13, Appendix P).
 * The spline itself sits up to 0.86 m inside an arc of R_FILLET_MIN.
 */
export const TRACK_BOUND = 1;

/**
 * Self-proximity rules (worlds-plan.md §5, Appendix A): a road may come within
 * `distance` metres of itself only after `minNodes` nodes. `hard` keeps the
 * terrain off the road (Appendix E.8); `cosmetic` keeps distant terrain from
 * popping over it.
 */
export const SELF_PROXIMITY = Object.freeze({
  hard: Object.freeze({ distance: 40, minNodes: 120 }),
  cosmetic: Object.freeze({ distance: 70, minNodes: 320 }),
});
