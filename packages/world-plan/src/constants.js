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
