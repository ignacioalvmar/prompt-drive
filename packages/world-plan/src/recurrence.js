// The engine's midline recurrence, replicated operation for operation.
//
// The tail of `extendMidline()` turns one steering scalar `bT` into a node:
//
//   bDir = wrap(tail.a - bT * RL)
//   c    = tail.p + LEG * dir(tail.a)       (control point, stored on the tail)
//   p    = c      + LEG * dir(bDir)
//
// with dir(a) = (cos a, sin a) in world (x, z). The centreline is therefore a
// uniform quadratic B-spline whose control points are STEP apart and whose
// nodes are the side midpoints. +normal = (-sin a, cos a) is the driver's
// right; bT > 0 turns left.
//
// Keep the arithmetic in exactly this order: the live engine and this module
// must agree to floating-point precision so corridors can be pinned offline.

import { RL, LEG } from './constants.js';

/** The engine's single wrap of a heading into (-PI, PI]. */
export function wrapAngle(a) {
  if (a < -Math.PI) return a + Math.PI * 2;
  if (a > Math.PI) return a - Math.PI * 2;
  return a;
}

/**
 * Advance one node.
 * @param {{i:number,x:number,z:number,a:number}} tail
 * @param {number} bT steer that creates node tail.i + 1
 * @returns {{i:number,x:number,z:number,a:number,da:number,t:number,cx:number,cz:number}}
 *   the new node; (cx, cz) is the control point the engine stores on the tail.
 */
export function stepNode(tail, bT) {
  const a = wrapAngle(tail.a - bT * RL);
  const cx = Math.cos(tail.a) * LEG + tail.x;
  const cz = Math.sin(tail.a) * LEG + tail.z;
  const x = Math.cos(a) * LEG + cx;
  const z = Math.sin(a) * LEG + cz;
  return { i: tail.i + 1, x, z, a, da: bT * RL, t: bT, cx, cz };
}

/**
 * Run the recurrence from a start pose.
 * @param {{x:number,z:number,a:number,i?:number}} origin pose of the first node
 * @param {(k:number)=>number} steerAt steer that creates node k + 1
 * @param {number} count number of nodes to create after the origin
 * @returns {Array<{i:number,x:number,z:number,a:number}>} origin plus `count` nodes
 */
export function runCorridor(origin, steerAt, count) {
  let node = { i: origin.i || 0, x: origin.x, z: origin.z, a: origin.a };
  const out = [node];
  for (let n = 0; n < count; n++) {
    const bT = steerAt(node.i);
    node = stepNode(node, Number.isFinite(bT) ? bT : 0);
    out.push(node);
  }
  return out;
}

/** Steer that takes heading a0 to heading a1 in one node. */
export function steerBetween(a0, a1) {
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return -d / RL;
}

/** Lateral normal at heading `a` (the driver's right). */
export function normalAt(a) {
  return { x: -Math.sin(a), z: Math.cos(a) };
}

/**
 * Expand run-length steer segments [[count, bT], ...] into a flat table.
 * Beyond the table the steer is 0 (a straight run-out).
 */
export function expandSegments(segments) {
  const table = [];
  for (const [count, bT] of segments) {
    for (let n = 0; n < count; n++) table.push(bT);
  }
  return table;
}
