// Journey compiler (plan section D, stage T0a): one continuous road that moves
// from scene to scene, compiled from a seed and a spec string such as
//
//   journey:rural@4km>suburban@3km>urban@2km>highway;hand:right
//
// A journey is an ordered list of legs { kind, length, level }. Every leg but
// the last has a length (`@4km`, `@800m`); the last leg is endless. A leg
// may name its road complexity (`urban:hard@1km`, one of TERRAIN_LEVELS):
// its relief rung, nothing else (the road in plan view is the same at every
// level); a leg without one takes the scene's. Kinds are
// rural (the engine's native generator) and the guided kinds highway,
// suburban, urban (synth/) and country (T1.5: a winding two-lane road drawn
// by the suburban generator with country rules, JOURNEY_COUNTRY_RULES). Options follow a `;`: `hand:left|right`.
//
// Geometry. The axis frame has `u` along the heading of node 0 and `v` to its
// left (the engine's positive steer turns left). Leg i ends at the boundary
// line u = U_i, a pure function of (seed, spec), so terrain can stay a pure
// function of (x, z) even next to a rural leg whose path only exists by
// running the engine. Every leg starts on the axis heading (node 0, the end
// of a guided leg, or a rural leg's entry arc, T2).
//
// A guided leg draws its generator's features from its own random stream
// (createSynthRng on `<generator stream>#journey/v1/leg<i>/draw<r>`, so a
// leg's road does not depend on the legs before it), cuts them at the first
// feature boundary past the requested road length where the curvature is
// zero, adds an exit arc back to the axis heading (highway R = 600 m,
// suburban 80 m; urban cuts only on a north leg and needs none) and a
// lead-out straight to U_i. The lead-out is at least JOURNEY_RULES.leadOut
// metres and carries U_i at least `clearance` metres past the farthest point
// of the leg (suburban can regress in u), and it ends on a whole node so the
// next leg starts on one. U_i is read off the engine's own nodes (the
// recurrence over the quantised steers the corridor serves).
//
// A rural leg is a placeholder here (T2 drives it): U_i = U_{i-1} + its
// length (axis distance), and in the journey profile it is a straight of that
// length rounded up to a whole node.
//
// Self-proximity is checked, never assumed: each guided leg is replayed
// together with the guided leg before it (if any) and checked with both
// SELF_PROXIMITY rules (turn-aware, `excursion`); the last leg over
// JOURNEY_RULES.horizon nodes. A failing leg is drawn again on the next
// stream, up to `redraws` times; if every draw fails the last one is used and
// counted (`forced`).
//
// All the legs make one curvature profile (thetaAt / kappaAt / features over
// the journey's arc length s; Θ restarts at exactly 0 at each leg) and one
// steer corridor over it. Each leg's local road is a rigid translation of the
// journey's, because legs start on whole nodes and on the axis heading.
//
// Top-level names other than the exports carry the JY_ / jy prefix.

import { createSynthRng } from '../synth/rng.js';
import { createCurvatureProfile } from '../synth/profile.js';
import { HIGHWAY_STREAM, highwayFeatureSource, highwayTransition } from '../synth/highway.js';
import { SUBURBAN_STREAM, SUBURBAN_RULES, suburbanFeatureSource, suburbanTransition } from '../synth/suburban.js';
import { URBAN_STREAM, urbanFeatureSource } from '../synth/urban.js';
import { createSteerCorridor } from '../corridor/steer.js';
import { checkSelfProximity } from '../corridor/proximity.js';
import { runCorridor } from '../recurrence.js';
import { SELF_PROXIMITY, STEP, NATIVE_HEADING0 } from '../constants.js';
import { TERRAIN_LEVELS } from '../terrain.js';

/** Bump when the road a (seed, spec) produces changes. */
export const JOURNEY_VERSION = 1;

/** Leg kinds, and which of them are guided (drawn by a synth generator). */
export const JOURNEY_KINDS = Object.freeze(['rural', 'highway', 'suburban', 'urban', 'country']);
export const JOURNEY_GUIDED = Object.freeze(['highway', 'suburban', 'urban', 'country']);

/**
 * Country legs (T1.5): the suburban generator with longer straights, wider
 * arcs and gentler turns (its self-avoidance unchanged).
 */
export const JOURNEY_COUNTRY_STREAM = 'country/layout/v1';
export const JOURNEY_COUNTRY_RULES = Object.freeze(Object.assign({}, SUBURBAN_RULES, {
  straight: Object.freeze({ min: 150, max: 500 }),
  radius: Object.freeze({ min: 120, max: 400 }),
  turn: Object.freeze({ min: (10 * Math.PI) / 180, max: (70 * Math.PI) / 180 }),
  drift: (80 * Math.PI) / 180,
}));

export const JOURNEY_RULES = Object.freeze({
  // Shortest leg (m): road length for guided legs, axis distance for rural.
  minLength: Object.freeze({ highway: 2000, suburban: 1000, urban: 600, rural: 1500, country: 1500 }),
  // Longest leg (m).
  maxLength: 200000,
  maxLegs: 12,
  // Legs a journey may grow to by live edits (editJourney).
  maxLegsLive: 64,
  // Radius of the exit arc back to the axis heading (m); urban needs none.
  exitRadius: Object.freeze({ highway: 600, suburban: 80, country: 200 }),
  // Shortest lead-out straight after the exit (m).
  leadOut: Object.freeze({ highway: 200, suburban: 60, urban: 30, country: 80 }),
  // U_i lies at least this far past the farthest point of the leg (m).
  clearance: 70,
  // Draws of a guided leg after the first when the proximity check fails.
  redraws: 8,
  // Nodes of the endless last leg checked (a pair closer than a rule's
  // minNodes cannot straddle more than 320 nodes of it).
  horizon: 400,
  // Rules the legs are checked with (turn-aware).
  proximity: SELF_PROXIMITY,
});

const JY_SOURCES = {
  highway: { stream: HIGHWAY_STREAM, source: highwayFeatureSource },
  suburban: { stream: SUBURBAN_STREAM, source: suburbanFeatureSource },
  urban: { stream: URBAN_STREAM, source: urbanFeatureSource },
  country: { stream: JOURNEY_COUNTRY_STREAM, source: (rng) => suburbanFeatureSource(rng, JOURNEY_COUNTRY_RULES) },
};

const JY_HANDS = ['left', 'right'];
const JY_ORIGIN = Object.freeze({ x: 0, z: 0, a: NATIVE_HEADING0 });
// Heading offsets below this count as the axis heading (rad).
const JY_FLAT = 1e-9;

function jyIsGuided(kind) {
  return JOURNEY_GUIDED.indexOf(kind) >= 0;
}

function jyFormatLength(m) {
  return m % 1000 === 0 ? m / 1000 + 'km' : m + 'm';
}

function jyLegString(l) {
  return l.kind + (l.level ? ':' + l.level : '') + (l.length == null ? '' : '@' + jyFormatLength(l.length));
}

function jyParseLength(text, where) {
  const m = /^(\d+(?:\.\d+)?)(km|m)$/.exec(text);
  if (!m) throw new Error('journey: bad length "' + text + '" in ' + where + ' (use e.g. 4km or 800m)');
  const v = Number(m[1]) * (m[2] === 'km' ? 1000 : 1);
  return Math.round(v * 1000) / 1000;
}

/**
 * Parse and validate a journey spec. Returns { legs: [{ kind, length,
 * level }], hand } (length in metres, null on the last leg; level null when
 * the leg names none; hand null when not given). Throws an Error naming the
 * problem.
 */
export function parseJourneySpec(text, opts) {
  if (typeof text !== 'string') throw new Error('journey: spec must be a string');
  const raw = text.trim();
  if (raw.slice(0, 8) !== 'journey:') throw new Error('journey: spec must start with "journey:"');
  const parts = raw.slice(8).split(';');
  const body = parts[0].trim();
  let hand = null;
  for (let i = 1; i < parts.length; i++) {
    const opt = parts[i].trim();
    if (!opt) continue;
    const kv = opt.split(':');
    if (kv.length !== 2) throw new Error('journey: bad option "' + opt + '"');
    const key = kv[0].trim();
    const val = kv[1].trim();
    if (key === 'hand') {
      if (JY_HANDS.indexOf(val) < 0) throw new Error('journey: hand must be left or right, not "' + val + '"');
      if (hand !== null) throw new Error('journey: hand given twice');
      hand = val;
    } else {
      throw new Error('journey: unknown option "' + key + '"');
    }
  }
  if (!body) throw new Error('journey: no legs');
  const tokens = body.split('>').map((t) => t.trim());
  const maxLegs = opts && opts.maxLegs > 0 ? opts.maxLegs : JOURNEY_RULES.maxLegs;
  if (tokens.length > maxLegs) throw new Error('journey: at most ' + maxLegs + ' legs, not ' + tokens.length);
  const legs = tokens.map((tok, i) => {
    const where = 'leg ' + (i + 1) + ' "' + tok + '"';
    const bits = tok.split('@');
    const head = bits[0].split(':');
    const kind = head[0].trim();
    if (JOURNEY_KINDS.indexOf(kind) < 0) throw new Error('journey: unknown kind in ' + where + ' (one of ' + JOURNEY_KINDS.join(', ') + ')');
    if (head.length > 2) throw new Error('journey: too many ":" in ' + where);
    let level = null;
    if (head.length === 2) {
      level = head[1].trim();
      if (TERRAIN_LEVELS.indexOf(level) < 0) throw new Error('journey: unknown road complexity in ' + where + ' (one of ' + TERRAIN_LEVELS.join(', ') + ')');
    }
    if (bits.length > 2) throw new Error('journey: too many "@" in ' + where);
    const last = i === tokens.length - 1;
    if (last) {
      if (bits.length > 1) throw new Error('journey: the last leg is endless and takes no length (' + where + ')');
      return { kind: kind, length: null, level: level };
    }
    if (bits.length < 2) throw new Error('journey: ' + where + ' needs a length (only the last leg is endless)');
    const length = jyParseLength(bits[1].trim(), where);
    const min = JOURNEY_RULES.minLength[kind];
    if (!(length >= min)) throw new Error('journey: ' + where + ' is shorter than the ' + kind + ' minimum of ' + jyFormatLength(min));
    if (length > JOURNEY_RULES.maxLength) throw new Error('journey: ' + where + ' is longer than ' + jyFormatLength(JOURNEY_RULES.maxLength));
    return { kind: kind, length: length, level: level };
  });
  return { legs: legs, hand: hand };
}

/** Canonical spec string of a parsed journey ({ legs, hand }). */
export function journeySpecString(parsed) {
  return 'journey:' + parsed.legs.map(jyLegString).join('>') + (parsed.hand ? ';hand:' + parsed.hand : '');
}

function jyStream(kind, index, draw) {
  return JY_SOURCES[kind].stream + '#journey/v' + JOURNEY_VERSION + '/leg' + index + '/draw' + draw;
}

// Profile over a fixed list of features, then a straight for ever.
function jyListProfile(list) {
  let i = 0;
  return createCurvatureProfile(() => (i < list.length ? list[i++] : { len: 1e7, k0: 0, k1: 0, kind: 'straight' }));
}

// Exit features turning heading offset theta back to 0 (none for urban).
function jyExit(kind, theta, rules) {
  const turn = Math.abs(theta);
  if (kind === 'urban' || turn < JY_FLAT) return [];
  const sign = theta > 0 ? -1 : 1;
  const R = rules.exitRadius[kind];
  const lt = kind === 'highway' ? highwayTransition(R) : suburbanTransition(R, turn);
  const arc = turn * R - lt;
  if (arc > 0) {
    const k = sign / R;
    return [
      { len: lt, k0: 0, k1: k, kind: 'exit-transition' },
      { len: arc, k0: k, k1: k, kind: 'exit-arc' },
      { len: lt, k0: k, k1: 0, kind: 'exit-transition' },
    ];
  }
  // Too small a turn for an arc: two transitions, peak curvature below 1 / R.
  const k = (sign * turn) / lt;
  return [
    { len: lt, k0: 0, k1: k, kind: 'exit-transition' },
    { len: lt, k0: k, k1: 0, kind: 'exit-transition' },
  ];
}

// Draw a finite guided leg: generator features cut past `length`, the exit.
function jyDrawLeg(kind, source, length) {
  const feats = [];
  let s = 0;
  let theta = 0;
  let corner = 0;
  for (;;) {
    const f = source({ s: s, theta: theta, count: feats.length });
    if (!(f.len > 0)) continue;
    feats.push({ len: f.len, k0: f.k0, k1: f.k1, kind: f.kind });
    theta += (f.k0 + f.k1) * 0.5 * f.len;
    s += f.len;
    corner = f.kind === 'corner' ? corner + 1 : 0;
    if (s < length) continue;
    // A boundary with zero curvature (urban: a whole corner, heading north).
    if (kind === 'urban') {
      if (corner % 4 === 0 && Math.abs(theta) < JY_FLAT) break;
    } else if (f.k1 === 0) {
      break;
    }
  }
  return { feats: feats, cut: s, theta: theta };
}

// Replay the engine from the origin over `profile` for `count` nodes.
function jyReplay(profile, count) {
  const corridor = createSteerCorridor(profile);
  const nodes = runCorridor(JY_ORIGIN, corridor.steerAt, count);
  return { nodes: nodes, clamped: corridor.stats().clamped };
}

// u and v of a node (node 0 at the origin heading +z, left = +x).
const jyU = (p) => p.z - JY_ORIGIN.z;

/**
 * Journey profile over legs [{ s0, s1, profile | null }] (s1 = Infinity on
 * the last): thetaAt / kappaAt / features over journey arc length s. A leg
 * without a profile (rural placeholder) is straight.
 */
function jyComposite(segs) {
  function segAt(s) {
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].s0 <= s) lo = mid;
      else hi = mid - 1;
    }
    return segs[lo];
  }
  return {
    thetaAt(s) {
      if (!(s > 0)) return 0;
      const g = segAt(s);
      return g.profile ? g.profile.thetaAt(s - g.s0) : 0;
    },
    kappaAt(s) {
      if (!(s >= 0)) return 0;
      const g = segAt(s);
      return g.profile ? g.profile.kappaAt(s - g.s0) : 0;
    },
    /** Features overlapping [from, to), in journey s, each with its `leg`. */
    features(from, to) {
      const out = [];
      for (let i = 0; i < segs.length; i++) {
        const g = segs[i];
        const a = Math.max(from, g.s0);
        const b = Math.min(to, g.s1);
        if (!(b > a)) continue;
        if (!g.profile) {
          out.push({ s0: g.s0, len: g.s1 - g.s0, k0: 0, k1: 0, th0: 0, kind: 'placeholder', leg: i });
          continue;
        }
        for (const f of g.profile.features(a - g.s0, b - g.s0)) {
          const s0 = f.s0 + g.s0;
          const len = Math.min(f.len, g.s1 - s0);
          out.push({ s0: s0, len: len, k0: f.k0, k1: f.k1, th0: f.th0, kind: f.kind, leg: i });
        }
      }
      return out;
    },
  };
}

// Check the nodes of the previous guided leg (if any) followed by this one.
function jyCheck(prev, local, nodeCount, rules) {
  const segs = [];
  let s = 0;
  if (prev) {
    segs.push({ s0: 0, s1: prev.sLen, profile: prev.local });
    s = prev.sLen;
  }
  segs.push({ s0: s, s1: Infinity, profile: local });
  const count = s / STEP + nodeCount;
  const run = jyReplay(jyComposite(segs), count);
  const out = { ok: run.clamped === 0, clamped: run.clamped };
  for (const name of Object.keys(rules.proximity)) {
    const r = checkSelfProximity(run.nodes, rules.proximity[name], { excursion: true });
    out[name] = { ok: r.ok, violations: r.violations, worst: r.worst };
    if (!r.ok) out.ok = false;
  }
  return out;
}

// Build one guided leg on draw r: its local profile and finite geometry.
function jyBuildLeg(seed, index, kind, length, draw, rules) {
  const stream = jyStream(kind, index, draw);
  const source = JY_SOURCES[kind].source(createSynthRng(seed, stream));
  if (length == null) {
    // The endless last leg: the generator's own road.
    return { stream: stream, feature: source, local: createCurvatureProfile(source), sLen: Infinity, endless: true };
  }
  const R = rules;
  const d = jyDrawLeg(kind, source, length);
  const exit = jyExit(kind, d.theta, R);
  const list = d.feats.concat(exit);
  const local = jyListProfile(list);
  let exitEnd = d.cut;
  for (const f of exit) exitEnd += f.len;
  // Nodes up to the end of the exit: the farthest u, and u at the exit's end.
  const kExit = Math.ceil(exitEnd / STEP);
  const pre = jyReplay(local, kExit).nodes;
  let uMax = -Infinity;
  let uMin = Infinity;
  for (const p of pre) {
    const u = jyU(p);
    if (u > uMax) uMax = u;
    if (u < uMin) uMin = u;
  }
  const uExit = jyU(pre[kExit]) - (kExit * STEP - exitEnd);
  let lead = Math.max(R.leadOut[kind], uMax + R.clearance - uExit);
  // End on a whole node.
  const sLen = Math.ceil((exitEnd + lead) / STEP - 1e-9) * STEP;
  lead = sLen - exitEnd;
  const nodes = sLen / STEP;
  const run = jyReplay(local, nodes);
  const end = run.nodes[nodes];
  return {
    stream: stream,
    feature: source,
    local: local,
    sLen: sLen,
    nodes: nodes,
    endless: false,
    cut: d.cut,
    cutTheta: d.theta,
    exit: { turn: Math.abs(d.theta), length: exitEnd - d.cut, radius: exit.length ? R.exitRadius[kind] : null },
    leadOut: lead,
    features: list.length,
    progress: jyU(end),
    uMin: uMin,
    uMax: uMax,
    endHeading: end.a - JY_ORIGIN.a,
    endV: end.x - JY_ORIGIN.x,
  };
}

/**
 * Compile a journey for a seed. `spec` is a spec string or a parsed spec;
 * opts: { level } (stamped on every leg that names none, default null;
 * `draws`: per leg, the draw a guided leg keeps (an integer from 0), without
 * redraws, so a leg the engine has built keeps its road when the legs after
 * it change (editJourney); `rules` merges over JOURNEY_RULES, tests only).
 * Returns
 *
 *   { version, seed, spec, hand, legs, boundaries, profile, corridor, stats }
 *
 * legs[i]: { index, kind, guided, placeholder, endless, length, level, own
 * (the leg named its level), u0, u1, s0, s1, node0, node1, stream, draws
 * (how many were drawn; the road is draw draws - 1), forced, proximity } and, on a
 * finite guided leg, { cut, exit, leadOut, uMin, uMax, endHeading, endV }
 * (u in the axis frame relative to node 0; uMin / uMax over the leg before
 * its lead-out; endHeading and endV the heading offset (rad) and left offset
 * (m) of its last node from its first; s1, u1 and node1 null on the last leg;
 * the s positions of rural legs are placeholders). boundaries = [U_0, ...], one per leg but the last. profile
 * and corridor are the journey's curvature profile and steer corridor.
 * features[i] is leg i's feature source (null on a rural leg): an urban one
 * carries the lattice walk its building plan reuses.
 */
export function compileJourney(seed, spec, opts) {
  const popts = opts && opts.maxLegs > 0 ? { maxLegs: opts.maxLegs } : null;
  const parsed = typeof spec === 'string' ? parseJourneySpec(spec, popts) : parseJourneySpec(journeySpecString(spec), popts);
  const level = opts && opts.level != null ? opts.level : null;
  const pinned = opts && Array.isArray(opts.draws) ? opts.draws : [];
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const legs = [];
  const segs = [];
  const boundaries = [];
  const features = [];
  const stats = { draws: 0, redraws: 0, forced: 0 };
  let u = 0;
  let s = 0;
  let prev = null;
  parsed.legs.forEach((l, i) => {
    const out = {
      index: i,
      kind: l.kind,
      guided: jyIsGuided(l.kind),
      placeholder: !jyIsGuided(l.kind),
      endless: l.length == null,
      length: l.length,
      level: l.level || level,
      own: !!l.level,
      u0: u,
      u1: null,
      s0: s,
      s1: null,
      node0: s / STEP,
      node1: null,
      stream: null,
      draws: 0,
      forced: false,
    };
    if (!out.guided) {
      // Rural placeholder: axis distance only; a straight in the profile.
      const sLen = out.endless ? Infinity : Math.ceil(l.length / STEP - 1e-9) * STEP;
      segs.push({ s0: s, s1: s + sLen, profile: null });
      if (!out.endless) {
        out.u1 = u + l.length;
        out.s1 = s + sLen;
        out.node1 = out.s1 / STEP;
        out.uMin = u;
        out.uMax = out.u1;
      }
      prev = null;
      features.push(null);
    } else {
      let leg = null;
      let check = null;
      const pin = pinned[i];
      const first = Number.isInteger(pin) && pin >= 0 ? pin : 0;
      const last = Number.isInteger(pin) && pin >= 0 ? pin : R.redraws;
      for (let r = first; r <= last; r++) {
        leg = jyBuildLeg(seed, i, l.kind, l.length, r, R);
        stats.draws += 1;
        out.draws = r + 1;
        check = jyCheck(prev, leg.local, leg.endless ? R.horizon : leg.nodes, R);
        if (check.ok) break;
      }
      stats.redraws += out.draws - 1 - first;
      if (!check.ok) {
        out.forced = true;
        stats.forced += 1;
      }
      out.stream = leg.stream;
      out.proximity = check;
      features.push(leg.feature);
      segs.push({ s0: s, s1: s + leg.sLen, profile: leg.local });
      if (!leg.endless) {
        out.u1 = u + leg.progress;
        out.s1 = s + leg.sLen;
        out.node1 = out.s1 / STEP;
        out.cut = leg.cut;
        out.exit = leg.exit;
        out.leadOut = leg.leadOut;
        out.uMin = u + leg.uMin;
        out.uMax = u + leg.uMax;
        out.endHeading = leg.endHeading;
        out.endV = leg.endV;
      }
      prev = leg.endless ? null : leg;
    }
    if (!out.endless) {
      boundaries.push(out.u1);
      u = out.u1;
      s = out.s1;
    }
    legs.push(Object.freeze(out));
  });
  const profile = jyComposite(segs);
  return {
    version: JOURNEY_VERSION,
    seed: String(seed),
    spec: journeySpecString(parsed),
    hand: parsed.hand,
    legs: Object.freeze(legs),
    boundaries: Object.freeze(boundaries),
    profile: profile,
    corridor: createSteerCorridor(profile),
    features: features,
    stats: stats,
  };
}

/** Index of the leg holding journey arc length s (m) of a compiled journey. */
export function journeyLegAt(plan, s) {
  const legs = plan.legs;
  for (let i = legs.length - 1; i > 0; i--) if (s >= legs[i].s0) return i;
  return 0;
}

/**
 * Change the legs of a journey while it is driven. The engine has built the
 * road up to plan node `edit.lock`, so that road stays: the legs before the
 * one holding the lock keep kind, level, length and draw; that leg (the
 * lock leg) keeps kind, level and draw and may take another length, as long
 * as its road up to the lock stays the same (a guided leg's cut, past
 * which it turns back to the axis, lies past the lock; a rural leg's
 * boundary lies past edit.uMin, the axis distance its live road has
 * reached). The legs after it are replaced by `edit.legs`.
 *
 * edit: {
 *   lock     plan node the road stays the same up to
 *   uMin     on a rural lock leg: the axis distance (m) its boundary must
 *            pass (default: its start plus the lock's distance in the leg)
 *   length   the lock leg's new length (its own unit: road metres on a
 *            guided leg, axis metres on a rural one); undefined keeps it,
 *            or, on an endless lock leg, takes the shortest it can take
 *   fixed    the lock leg's end is decided already (a rural leg whose road
 *            has turned into the next leg): its length cannot change
 *   legs     [{ kind, level, length }] after the lock leg, the last endless
 *            (length null); [] makes the lock leg the last (endless)
 * }
 * opts: as compileJourney's (level, rules).
 *
 * Returns { ok: true, plan, spec, lockLeg, minLength } (plan compiled with
 * the kept legs' draws pinned; its steers up to the lock are checked equal
 * to the old plan's) or { ok: false, code, message, lockLeg, minLength }:
 * code bad_edit (the edit's shape), bad_spec (the legs do not parse),
 * too_short (the lock leg would end before the lock: minLength is the
 * shortest it can take) or too_late (the lock leg's end is built already:
 * only the legs after it can change).
 */
/**
 * What an edit at plan node `lock` may change, without compiling it:
 * { lockLeg, minLength, open } (see editJourney; open: the lock leg may
 * take another length at all), or null for a bad lock.
 */
export function journeyEditInfo(plan, lock, uMin, opts) {
  if (!plan || !Array.isArray(plan.legs) || !(Number.isInteger(lock) && lock >= 0)) return null;
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const i = journeyLegAt(plan, lock * STEP);
  const L = plan.legs[i];
  // The shortest the lock leg can be and still hold its road up to the lock.
  let need;
  if (L.guided) {
    need = (lock + 1 - L.node0) * STEP;
  } else {
    const u = typeof uMin === 'number' && isFinite(uMin) ? uMin : L.u0 + (lock - L.node0) * STEP;
    need = u - L.u0;
  }
  const minLength = Math.max(R.minLength[L.kind], Math.ceil(need / STEP - 1e-9) * STEP);
  // Is the old leg's road (up to the lock) the one any length past need keeps?
  const open = L.endless || (L.guided ? L.cut >= need : L.length >= need);
  return { lockLeg: i, minLength: minLength, open: open };
}

export function editJourney(plan, edit, opts) {
  const e = edit || {};
  const fail = (code, message, extra) => Object.assign({ ok: false, code: code, message: message }, extra || {});
  if (!plan || !Array.isArray(plan.legs)) return fail('bad_edit', 'journey: no plan to edit');
  if (!(Number.isInteger(e.lock) && e.lock >= 0)) return fail('bad_edit', 'journey: edit.lock must be a plan node');
  if (!Array.isArray(e.legs)) return fail('bad_edit', 'journey: edit.legs must be a list of legs');
  const R = opts && opts.rules ? Object.assign({}, JOURNEY_RULES, opts.rules) : JOURNEY_RULES;
  const at = journeyEditInfo(plan, e.lock, e.uMin, opts);
  const i = at.lockLeg;
  const L = plan.legs[i];
  const minLength = at.minLength;
  const open = at.open;
  const info = { lockLeg: i, minLength: minLength };
  let length = e.length;
  if (e.legs.length === 0) {
    length = null;
  } else if (length === undefined) {
    length = L.endless ? minLength : L.length;
  } else if (!(typeof length === 'number' && isFinite(length) && length > 0)) {
    return fail('bad_edit', 'journey: the lock leg needs a length in metres while legs follow it', info);
  }
  const same = length === L.length;
  if (!same) {
    if (!open || e.fixed) return fail('too_late', 'journey: leg ' + (i + 1) + ' (' + L.kind + ') ends on road already built; only the legs after it can change', info);
    if (length !== null && length < minLength) {
      return fail('too_short', 'journey: leg ' + (i + 1) + ' (' + L.kind + ') can end no sooner than ' + jyFormatLength(minLength) + ' from its start', info);
    }
  }
  const legs = [];
  for (let j = 0; j < i; j++) legs.push({ kind: plan.legs[j].kind, level: plan.legs[j].own ? plan.legs[j].level : null, length: plan.legs[j].length });
  legs.push({ kind: L.kind, level: L.own ? L.level : null, length: length });
  for (const l of e.legs) {
    if (!l || typeof l !== 'object') return fail('bad_edit', 'journey: every leg is { kind, level, length }', info);
    legs.push({ kind: l.kind, level: l.level || null, length: l.length == null ? null : l.length });
  }
  let spec;
  try {
    spec = journeySpecString(parseJourneySpec(journeySpecString({ legs: legs, hand: plan.hand }), { maxLegs: R.maxLegsLive }));
  } catch (err) {
    return fail('bad_spec', err.message, info);
  }
  const draws = plan.legs.slice(0, i + 1).map((l) => (l.guided ? l.draws - 1 : null));
  const next = compileJourney(plan.seed, spec, Object.assign({}, opts, { draws: draws, maxLegs: R.maxLegsLive }));
  // The road up to the lock must not move.
  for (let j = 0; j <= i; j++) {
    if (next.legs[j].node0 !== plan.legs[j].node0 || next.legs[j].u0 !== plan.legs[j].u0) {
      return fail('edit_unsafe', 'journey: leg ' + (j + 1) + ' would start elsewhere', info);
    }
  }
  for (let k = L.node0; k <= e.lock; k++) {
    if (next.corridor.steerAt(k) !== plan.corridor.steerAt(k)) return fail('edit_unsafe', 'journey: the road would change at plan node ' + k, info);
  }
  return Object.assign({ ok: true, plan: next, spec: spec }, info);
}
