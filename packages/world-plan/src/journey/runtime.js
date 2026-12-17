// Journey runtime (plan section D, stage T2): native rural legs.
//
// A rural leg is driven by the engine's own midline generator, so where it
// ends is known only while the engine builds it. The compiler (plan.js)
// leaves a straight placeholder for it, ending on the boundary line u = U_i
// of the axis frame; this module joins the live road to the plan. The engine
// asks it once per extendMidline() call, before the steering decision
// (`gate`, seam G1): native steering or a guided steer.
//
// The live road is a list of segments, each steering from its first tail
// node k0 on:
//
//   native   the engine's generator (a rural leg). Its tail may retract, but
//            never below k0 (the floor, seam G2).
//   entry    a rural leg's way into the next leg once its tail has crossed
//            U_i (the latch): an arc of equal steers back to the axis
//            heading and a straight, `entry` nodes at least. Precomputed, so
//            the road it makes is known when the latch is decided.
//   guided   the plan's steers: node n stands for plan node p0 + (n - k0).
//            A guided segment runs on through every guided leg after it.
//   bail     a native stretch that keeps retracting to its floor (`floorHits`
//            times: the generator cannot get away from a hand-back, or from
//            the road's start, where the engine alone would restart), turns
//            back behind its hand-back (`fenceBack` metres in u) or makes no
//            new farthest node for `stall` calls (a safety net: the
//            generator's own retractions of hundreds of nodes take about a
//            thousand) is steered back to the axis heading for `bailNodes`
//            nodes, then the generator takes over again.
//
// A guided leg followed by a rural one hands back on its last node (the end
// of its lead-out, on the axis heading). The latch waits while the
// generator bridges, while the heading is more than `latchMaxTurn` off the
// axis, and while the entry and the next leg's first `checkNodes` nodes
// would come back near the road behind (both SELF_PROXIMITY rules, turn
// aware); after `latchWait` nodes it no longer waits for the heading, after
// `latchForce` it no longer waits at all (counted: stats.forced).
//
// Lanes, roadside and the leg under the car are the plan's (`map`): a rural
// leg's live nodes stand for its placeholder's nodes, held short of the
// last `entry` ones, which the entry stands for (the next leg's lanes and the
// gap in the roadside begin there, as the compiler's tables say).
//
// Pure: no I/O, no engine. Every answer is a function of the calls so far,
// and the engine's calls are a function of the seed, so a road is rebuilt
// the same at any resume node. Top-level names carry the JR_ / jr prefix.

import { wrapAngle, stepNode } from '../recurrence.js';
import { checkSelfProximity } from '../corridor/proximity.js';
import { RL, STEP, SELF_PROXIMITY, NATIVE_HEADING0 } from '../constants.js';

/** Bump when a (seed, spec) gives another road. */
export const JOURNEY_RUNTIME_VERSION = 1;

export const JOURNEY_RUNTIME_RULES = Object.freeze({
  // Nodes of a rural leg's entry (arc and straight), at least.
  entry: 30,
  // Largest steer of the entry arc (radius STEP / (btMax * RL) = 180 m).
  entryBtMax: 0.12,
  // Heading off the axis (rad) above which the latch waits.
  latchMaxTurn: 1.2,
  // Nodes past the boundary after which the latch takes any heading.
  latchWait: 60,
  // Nodes past the boundary after which it no longer checks proximity.
  latchForce: 240,
  // Nodes between two proximity checks of a waiting latch.
  latchCheckEvery: 4,
  // Guided nodes after the entry replayed for the proximity check.
  checkNodes: 160,
  // Road behind the tail the check compares with (nodes).
  checkBehind: 320,
  // Retractions to a floor (within floorNear nodes of it) before a bail-out.
  floorHits: 8,
  floorNear: 2,
  // The lowest node the engine retracts to at the road's start (it keeps its
  // first ft - 1 = 6 nodes). There the engine would restart the road at
  // another heading (its "Bad seed" branch, off on journeys: the plan needs
  // node 0's heading), so retractions back to it count as floor hits too.
  startFloor: 6,
  // Gate calls without a new farthest tail before a bail-out.
  stall: 5000,
  // Nodes of a bail-out and its largest steer.
  bailNodes: 40,
  bailBtMax: 0.25,
  // Metres in u behind the hand-back node that call a bail-out.
  fenceBack: 20,
});

const JR_AXIS = NATIVE_HEADING0;

// Steers of an entry from heading a: equal steers back to the axis heading
// (none above btMax), then straight, `min` nodes at least.
function jrEntrySteers(a, R) {
  const d = wrapAngle(a - JR_AXIS);
  const n = Math.max(1, Math.ceil(Math.abs(d) / (R.entryBtMax * RL) - 1e-9));
  const steers = [];
  let left = d;
  for (let j = 0; j < n; j++) {
    // The last steer takes what is left, so the arc ends on the axis.
    const b = j + 1 === n ? left / RL : d / (n * RL);
    steers.push(b);
    left -= b * RL;
  }
  while (steers.length < R.entry) steers.push(0);
  return steers;
}

/**
 * Runtime of a compiled journey (compileJourney). opts: { rules } (merged
 * over JOURNEY_RUNTIME_RULES; tests). Methods:
 *
 *   reset(origin)       a new road from node 0 at origin { x, z } (heading
 *                       the axis); every earlier answer is forgotten
 *   gate(k, tail, back) the steering of node k + 1: { native: true } or
 *                       { native: false, steer }, with `reseed: true` on the
 *                       call that hands the road (back) to the generator.
 *                       tail: { x, z, a, bridging }; back(n) the last n live
 *                       nodes ({ x, z }, oldest first, the tail last), for
 *                       the latch's check
 *   floor()             lowest tail node the generator may retract to
 *   steerOf(k)          steer that made live node k + 1 where the journey
 *                       steered, else NaN
 *   map(n)              { leg, p, seg } of live node n: its leg and plan node
 *   legStart(i)         live node of leg i's first node, or null (not yet)
 *   replan(plan, k)     a live edit (editJourney): the journey's legs from
 *                       now on are plan's, and the engine's tail goes back to
 *                       node k (its road up to k is plan's as well). Drops
 *                       what was decided past k and a pending latch
 *   fixedAt(k)          whether the rural leg under tail node k can no
 *                       longer change its length: an entry or a bail steers
 *                       it, or its tail has already crossed the leg's end
 *                       at or before k (false on a guided segment)
 *   segments(), stats()
 */
export function createJourneyRuntime(plan, opts) {
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RUNTIME_RULES, opts.rules) : JOURNEY_RUNTIME_RULES;
  let legs = plan.legs;
  let corridor = plan.corridor;
  const steerAt = (p) => corridor.steerAt(p);
  let origin = { x: 0, z: 0 };
  let segs = [];
  let stats = null;

  function uOf(x, z) {
    // u along the axis heading (+z for NATIVE_HEADING0).
    return (x - origin.x) * Math.cos(JR_AXIS) + (z - origin.z) * Math.sin(JR_AXIS);
  }

  function fresh() {
    stats = { latches: 0, waited: 0, forced: 0, handbacks: 0, bails: { floor: 0, stall: 0, fence: 0 }, checks: 0, idleMax: 0 };
  }

  function nativeSeg(k0, leg, extra) {
    return Object.assign({ mode: 'native', k0: k0, at: k0, leg: leg, top: k0, calls: 0, last: k0, hits: 0, cross: null, nextCheck: 0 }, extra || {});
  }

  function reset(o) {
    origin = { x: o && isFinite(o.x) ? o.x : 0, z: o && isFinite(o.z) ? o.z : 0 };
    fresh();
    segs = [legs[0].guided ? { mode: 'guided', k0: 0, at: 0, p0: 0 } : nativeSeg(0, 0)];
  }
  reset(null);

  function segAt(k) {
    for (let s = segs.length - 1; s > 0; s--) if (segs[s].k0 <= k) return s;
    return 0;
  }

  // Would the entry and the next leg's first nodes come back near the road
  // behind the tail? Compared with what that road already does by itself.
  function latchClear(tail, steers, next, back) {
    stats.checks += 1;
    const behind = (back ? back(R.checkBehind + 1) : [tail]).map((p) => ({ x: p.x, z: p.z }));
    const cand = [];
    let node = { i: 0, x: tail.x, z: tail.z, a: tail.a };
    for (let j = 0; j < steers.length; j++) {
      node = stepNode(node, steers[j]);
      cand.push(node);
    }
    const p0 = legs[next].node0;
    const count = legs[next].node1 == null ? R.checkNodes : Math.min(R.checkNodes, legs[next].node1 - p0);
    for (let j = 0; j < count; j++) {
      node = stepNode(node, steerAt(p0 + j));
      cand.push(node);
    }
    const all = behind.concat(cand);
    for (const name of Object.keys(SELF_PROXIMITY)) {
      const rule = SELF_PROXIMITY[name];
      const base = checkSelfProximity(behind, rule, { excursion: true, report: 0 }).violations;
      if (checkSelfProximity(all, rule, { excursion: true, report: 0 }).violations > base) return false;
    }
    return true;
  }

  function bail(k, s, why) {
    const seg = segs[s];
    stats.bails[why] += 1;
    segs.length = s + 1;
    segs.push({ mode: 'bail', k0: k, at: k, leg: seg.leg, end: k + R.bailNodes, why: why, steers: [] });
    segs.push(nativeSeg(k + R.bailNodes, seg.leg, { at: k, uFence: seg.uFence, back: seg.back, reseed: true }));
  }

  function gate(k, tail, back) {
    // Segments decided beyond the tail belong to a road that was retracted.
    while (segs.length > 1 && segs[segs.length - 1].at > k) segs.pop();
    const s = segAt(k);
    const seg = segs[s];
    if (seg.mode === 'guided') {
      const p = seg.p0 + (k - seg.k0);
      const i = legOfPlan(p);
      if (!legs[i].guided) {
        // Hand back on the guided leg's last node (its lead-out's end), the
        // rural leg's first.
        stats.handbacks += 1;
        segs.push(nativeSeg(k, i, { uFence: uOf(tail.x, tail.z) - R.fenceBack, back: true }));
        return { native: true, reseed: true };
      }
      return { native: false, steer: steerAt(p) };
    }
    if (seg.mode === 'entry') return { native: false, steer: seg.steers[k - seg.k0] };
    if (seg.mode === 'bail') {
      if (k >= seg.end) return { native: true, reseed: true };
      const d = wrapAngle(tail.a - JR_AXIS) / RL;
      const out = { native: false, steer: Math.max(-R.bailBtMax, Math.min(R.bailBtMax, d)) };
      if (k === seg.k0) out.enter = true;
      seg.steers[k - seg.k0] = out.steer;
      return out;
    }
    // Native. Its first call after a bail-out reseeds the generator, once: a
    // tail retracted back to the floor keeps the generator's own state (its
    // growing retractions and emergency bridge get it away; a reseed there
    // would replay the same road for ever).
    const first = seg.reseed && !seg.reseeded && k === seg.k0;
    if (first) seg.reseeded = true;
    const nat = first ? { native: true, reseed: true } : { native: true };
    if (k > seg.top) {
      seg.top = k;
      seg.calls = 0;
    } else {
      if (++seg.calls > stats.idleMax) stats.idleMax = seg.calls;
      if (seg.calls > R.stall) {
        bail(k, s, 'stall');
        return gate(k, tail, back);
      }
    }
    // Back at a floor once more: one the journey set, or the road's start.
    const retracted = k < seg.last;
    seg.last = k;
    const floorAt = seg.k0 > 0 ? seg.k0 : R.startFloor;
    if (retracted && k <= floorAt + R.floorNear && ++seg.hits > R.floorHits) {
      bail(k, s, 'floor');
      return gate(k, tail, back);
    }
    const u = uOf(tail.x, tail.z);
    if (seg.back && k > seg.k0 + 2 && u < seg.uFence) {
      bail(k, s, 'fence');
      return gate(k, tail, back);
    }
    const leg = legs[seg.leg];
    if (leg.u1 == null || seg.leg + 1 >= legs.length) return nat;
    if (u < leg.u1) return nat;
    // Past the boundary: latch.
    if (seg.cross === null) seg.cross = k;
    const past = k - seg.cross;
    if (tail.bridging && past < R.latchForce) return nat;
    const turn = Math.abs(wrapAngle(tail.a - JR_AXIS));
    if (turn > R.latchMaxTurn && past < R.latchWait) return nat;
    const steers = jrEntrySteers(tail.a, R);
    if (past < R.latchForce) {
      if (k < seg.nextCheck) return nat;
      if (!latchClear(tail, steers, seg.leg + 1, back)) {
        seg.nextCheck = k + R.latchCheckEvery;
        return nat;
      }
    } else {
      stats.forced += 1;
    }
    if (past > 0) stats.waited += 1;
    stats.latches += 1;
    segs.length = s + 1;
    segs.push({ mode: 'entry', k0: k, at: k, leg: seg.leg, steers: steers });
    segs.push({ mode: 'guided', k0: k + steers.length, at: k, p0: legs[seg.leg + 1].node0 });
    return { native: false, steer: steers[0], latched: true };
  }

  function legOfPlan(p) {
    for (let i = legs.length - 1; i > 0; i--) if (p >= legs[i].node0) return i;
    return 0;
  }

  // Plan node of live node n in a rural leg's segment: held short of the
  // nodes its entry stands for.
  function ruralPlan(leg, off) {
    const L = legs[leg];
    const p = L.node0 + Math.max(0, off);
    return L.node1 == null ? p : Math.min(p, L.node1 - R.entry - 1);
  }

  /** { leg, p, seg } of live node n (the segment that made it). */
  function map(n) {
    // Node n was made by the tail n - 1; node 0 belongs to the first segment.
    const s = n > 0 ? segAt(n - 1) : 0;
    const seg = segs[s];
    if (seg.mode === 'guided') {
      const p = seg.p0 + (n - seg.k0);
      return { leg: legOfPlan(p), p: p, seg: 'guided' };
    }
    if (seg.mode === 'entry') {
      // The entry's last node is the next leg's first (its node0).
      const L = legs[seg.leg];
      const p = Math.max(L.node0, L.node1 - (seg.k0 + seg.steers.length - n));
      return { leg: n >= seg.k0 + seg.steers.length ? seg.leg + 1 : seg.leg, p: p, seg: 'entry' };
    }
    // Native or bail: the rural leg, counted from the segment's leg start.
    let first = seg.k0;
    for (let t = s; t >= 0 && segs[t].leg === seg.leg && segs[t].mode !== 'guided'; t--) first = segs[t].k0;
    return { leg: seg.leg, p: ruralPlan(seg.leg, n - first), seg: seg.mode };
  }

  /** Live node of leg i's first node, or null while the road has not reached it. */
  function legStart(i) {
    if (i === 0) return 0;
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      if (seg.mode === 'guided') {
        const n = seg.k0 + (legs[i].node0 - seg.p0);
        const end = s + 1 < segs.length ? segs[s + 1].k0 : Infinity;
        if (n >= seg.k0 && n <= end) return n;
      } else if (seg.mode === 'native' && seg.leg === i && (s === 0 || segs[s - 1].leg !== i || segs[s - 1].mode === 'guided')) {
        return seg.k0;
      }
    }
    return null;
  }

  /** Steer that made live node k + 1 where the journey steered it, else NaN. */
  function steerOf(k) {
    const seg = segs[segAt(k)];
    if (seg.mode === 'guided') return steerAt(seg.p0 + (k - seg.k0));
    if (seg.mode === 'entry' || seg.mode === 'bail') {
      const v = seg.steers[k - seg.k0];
      return typeof v === 'number' ? v : NaN;
    }
    return NaN;
  }

  function replan(next, k) {
    legs = next.legs;
    corridor = next.corridor;
    if (!(typeof k === 'number' && isFinite(k))) return;
    while (segs.length > 1 && segs[segs.length - 1].at > k) segs.pop();
    const seg = segs[segs.length - 1];
    if (seg.mode !== 'native') return;
    // The tail starts over from k: a crossing or a farthest node past it
    // belongs to the road that is gone.
    if (seg.cross !== null && seg.cross > k) seg.cross = null;
    seg.nextCheck = 0;
    if (seg.top > k) seg.top = k;
    seg.calls = 0;
    if (seg.last > k) seg.last = k;
  }

  function fixedAt(k) {
    const seg = segs[segAt(k)];
    if (seg.mode === 'guided') return false;
    if (seg.mode !== 'native') return true;
    return seg.cross !== null && seg.cross <= k;
  }

  function floor() {
    const seg = segs[segs.length - 1];
    return seg.mode === 'native' ? seg.k0 : 0;
  }

  return {
    reset: reset,
    replan: replan,
    fixedAt: fixedAt,
    gate: gate,
    floor: floor,
    steerOf: steerOf,
    map: map,
    legStart: legStart,
    uOf: uOf,
    segments: () => segs.map((s) => ({ mode: s.mode, k0: s.k0, leg: s.leg == null ? null : s.leg, p0: s.p0 == null ? null : s.p0, nodes: s.end != null ? s.end - s.k0 : s.steers ? s.steers.length : null, why: s.why || null })),
    stats: () => JSON.parse(JSON.stringify(stats)),
    rules: R,
  };
}
