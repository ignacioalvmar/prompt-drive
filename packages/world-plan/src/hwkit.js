// Highway kit (worlds-plan.md §4.9, WP10): the motorway around the engine's
// one-way carriageway.
//
// The engine drives the highway on a single one-way carriageway (the lane
// table of synth/highway.js). With no oncoming lanes the ego drives the lane
// next to the +n edge (the driver's right), so the median and the oncoming
// carriageway lie on that side, as on a left-hand-traffic motorway. This kit
// builds the rest of the motorway as scenery swept along the live road
// samples, like the street kits (kits.js):
//
//   driver's left (-n)   hard shoulder, guardrail, noise wall where placed
//   driver's right (+n)  inner shoulder and a paved median with a concrete
//                        barrier, the mirrored carriageway (as wide as the
//                        engine's, with the same lane count), its hard
//                        shoulder, guardrail, and a noise wall where placed
//
// and overpasses, sign gantries and noise walls placed along the road from the
// scene seed (createHighwayFeatures). The paved strips and the mirrored
// carriageway are drawn with the engine's own road material, so asphalt,
// markings, light and fog match the road; everything else is one Lambert mesh
// with vertex colours.
//
// Offsets are metres outward from the carriageway edge (the node's half-width
// w). Offsets on the right from the mirrored carriageway on add its width, 2w
// (the `dw: 2` of a profile point). Heights are metres above the road surface.
//
// Right-hand traffic (WP11, opts.hand -1): the ego drives the lane next to
// the -n edge, so the whole cross-section is reflected about the centre line,
// node by node: "left" and "right" below then read "outer" and "median" side,
// on the driver's right and left. Along the road nothing changes, so gantry
// signs still face the traffic of their carriageway.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Bump when the kit's geometry or the features a seed gets change. */
export const HIGHWAY_KIT_VERSION = 1;

/** Random stream of the kit's features (a stream of the scene seed). */
export const HIGHWAY_KIT_STREAM = 'highway/kit/v1';

export const HIGHWAY_KIT = Object.freeze({
  // Driver's left: hard shoulder to 2.5 m, guardrail face at 3 m, noise wall
  // face at 4.5 m.
  left: Object.freeze({ shoulder: 2.5, rail: 3.0, wall: 4.5 }),
  // Driver's right: inner shoulder to 0.75 m, median barrier centred at 2 m,
  // paving to 4 m where the mirrored carriageway starts; from `farShoulder`
  // on, add 2w: hard shoulder to 6.5 + 2w, guardrail face at 7 + 2w, noise
  // wall face at 8.5 + 2w.
  right: Object.freeze({ shoulder: 0.75, barrier: 2.0, far: 4.0, farShoulder: 6.5, rail: 7.0, wall: 8.5 }),
  // W-beam guardrail on posts every 4 m.
  rail: Object.freeze({
    bottom: 0.45, top: 0.76, depth: 0.12, groove: 0.05, grooveBottom: 0.56, grooveTop: 0.65,
    postEvery: 4, post: 0.12, postBottom: -0.3, postTop: 0.72,
  }),
  // Concrete step barrier: [half-width, height] from its foot to its top.
  barrier: Object.freeze([
    Object.freeze([0.32, -0.05]),
    Object.freeze([0.27, 0.08]),
    Object.freeze([0.12, 0.33]),
    Object.freeze([0.1, 0.85]),
  ]),
  // Noise wall panels between posts every 4 m.
  wall: Object.freeze({ bottom: -1.0, top: 4.0, thick: 0.25, postEvery: 4, postWidth: 0.2, postDepth: 0.12 }),
  // Overpass: a single-span deck 5.3 m clear above the road, on abutments
  // set back 1 m behind the noise walls, with earth ramps down to the ground.
  overpass: Object.freeze({
    clearance: 5.3, deck: 1.3, halfWidth: 6, parapet: 1.0, parapetThick: 0.3,
    abutment: 1.5, abutmentHalf: 7, setback: 1.0, ramp: 60, rampHalf: 6, roadHalf: 4, slope: 1.5, bury: 1.5,
  }),
  // Sign gantry over one carriageway: posts behind the guardrail and in the
  // median, a box beam, two blue signs facing the traffic.
  gantry: Object.freeze({
    post: 0.5, top: 7.6, beamBottom: 6.7, beamTop: 7.5, beamDepth: 0.8, leftPost: 3.6, farPost: 0.6,
    signWidth: 4.6, signHeight: 2.6, signBottom: 5.6, border: 0.12, signThick: 0.08,
  }),
  // Flat ground kept beyond the outermost piece (m).
  apronMargin: 0.6,
  // Samples between rail, barrier and wall cross-sections (samples are ~1 m).
  stride: 2,
});

/** Where the features go. Node counts (a node is 10 m). */
export const HIGHWAY_FEATURE_RULES = Object.freeze({
  // The first overpass, then one every 1.2-2.5 km.
  firstOverpass: Object.freeze({ min: 60, max: 110 }),
  overpassGap: Object.freeze({ min: 120, max: 250 }),
  // Chance of a gantry over each carriageway between two overpasses, at least
  // `clear` nodes from both.
  gantry: 0.7,
  farGantry: 0.5,
  clear: 15,
  // Chance of a noise wall on each side between two overpasses, and its length.
  wall: 0.35,
  wallLength: Object.freeze({ min: 30, max: 110 }),
});

// Linear vertex colours (the material multiplies them with the light).
const HK_COLOURS = Object.freeze({
  rail: Object.freeze([0.56, 0.58, 0.59]),
  railDark: Object.freeze([0.36, 0.38, 0.39]),
  post: Object.freeze([0.42, 0.43, 0.44]),
  concrete: Object.freeze([0.6, 0.59, 0.56]),
  concreteDark: Object.freeze([0.36, 0.36, 0.34]),
  panel: Object.freeze([0.44, 0.52, 0.46]),
  wallBack: Object.freeze([0.5, 0.49, 0.46]),
  wallPost: Object.freeze([0.24, 0.25, 0.26]),
  earth: Object.freeze([0.2, 0.29, 0.12]),
  asphalt: Object.freeze([0.2, 0.2, 0.2]),
  steel: Object.freeze([0.5, 0.52, 0.54]),
  signBlue: Object.freeze([0.03, 0.12, 0.45]),
  signWhite: Object.freeze([0.88, 0.88, 0.88]),
});

/**
 * Offsets of the cross-section from the centre line for a carriageway of
 * half-width w (metres, all positive; left pieces lie on the -n side).
 */
export function highwayKitOffsets(w) {
  const K = HIGHWAY_KIT;
  return {
    left: { shoulder: w + K.left.shoulder, rail: w + K.left.rail, wall: w + K.left.wall, outer: w + K.left.wall + K.wall.thick },
    right: {
      shoulder: w + K.right.shoulder,
      barrier: w + K.right.barrier,
      far: w + K.right.far,
      farEnd: 3 * w + K.right.far,
      farShoulder: 3 * w + K.right.farShoulder,
      rail: 3 * w + K.right.rail,
      wall: 3 * w + K.right.wall,
      outer: 3 * w + K.right.wall + K.wall.thick,
    },
  };
}

/**
 * Metres of flat ground beyond the carriageway edge the kit needs (the
 * terrain apron): the outer face of the right noise wall plus a margin.
 */
export function highwayKitApron(w) {
  const o = highwayKitOffsets(w);
  return Math.round((o.right.outer - w + HIGHWAY_KIT.apronMargin) * 1000) / 1000;
}

/** Traffic hand as a sign: -1 for right-hand traffic (-1 or 'right'), else 1. */
function hkHand(hand) {
  return hand === -1 || hand === 'right' ? -1 : 1;
}

/**
 * Collision distances from the centre line ({ left, right }, metres, the
 * driver's left and right): the guardrail face on the outer side, the foot of
 * the median barrier on the other. hand: 1 / 'left' (default) puts the
 * guardrail on the left, -1 / 'right' on the right.
 */
export function highwayKitWalls(w, hand) {
  const rail = w + HIGHWAY_KIT.left.rail;
  const barrier = w + HIGHWAY_KIT.right.barrier - HIGHWAY_KIT.barrier[0][0];
  return hkHand(hand) < 0 ? { left: barrier, right: rail } : { left: rail, right: barrier };
}

// --- features ------------------------------------------------------------------

/**
 * Overpasses, gantries and noise walls of a highway, laid out from rng (a
 * createSynthRng on HIGHWAY_KIT_STREAM of the scene seed) in blocks between
 * consecutive overpasses. Every block draws the same eleven numbers in the
 * same order, so the layout is a pure function of the seed, whatever order
 * the road is asked for in.
 *
 * Returns { inRange(from, to), stats() }. inRange gives the features touching
 * nodes from..to: { overpasses: [node], gantries: [{ node, far }], walls:
 * [{ side, from, to }] } (side -1 left, 1 right; walls run over whole nodes).
 */
export function createHighwayFeatures(rng) {
  const R = HIGHWAY_FEATURE_RULES;
  const overpasses = [];
  const gantries = [];
  const walls = [];
  let end = 0;
  const int = (lo, hi, u) => lo + Math.min(hi - lo, Math.floor(u * (hi - lo + 1)));
  function block() {
    const start = end;
    const first = overpasses.length === 0;
    const len = first ? int(R.firstOverpass.min, R.firstOverpass.max, rng.next()) : int(R.overpassGap.min, R.overpassGap.max, rng.next());
    const u = [];
    for (let i = 0; i < 10; i++) u.push(rng.next());
    const stop = start + len;
    const room = len - 2 * R.clear;
    const here = [];
    if (room > 0) {
      if (u[0] < R.gantry) here.push({ node: start + R.clear + Math.floor(u[1] * room), far: false });
      // A gantry over the other carriageway, kept two nodes from the first
      // (their median posts would meet).
      if (u[2] < R.farGantry) {
        const node = start + R.clear + Math.floor(u[3] * room);
        if (!here.length || Math.abs(here[0].node - node) >= 2) here.push({ node: node, far: true });
      }
    }
    here.sort((a, b) => a.node - b.node);
    for (const g of here) gantries.push(Object.freeze(g));
    for (const [side, p, a, b] of [[-1, u[4], u[5], u[6]], [1, u[7], u[8], u[9]]]) {
      if (p >= R.wall) continue;
      const length = Math.min(len, int(R.wallLength.min, R.wallLength.max, b));
      const from = start + Math.floor(a * (len - length + 1));
      walls.push(Object.freeze({ side: side, from: from, to: from + length }));
    }
    overpasses.push(stop);
    end = stop;
  }
  function upTo(node) {
    while (end <= node) block();
  }
  return {
    inRange(from, to) {
      upTo(to + 1);
      return {
        overpasses: overpasses.filter((k) => k >= from && k <= to),
        gantries: gantries.filter((g) => g.node >= from && g.node <= to),
        walls: walls.filter((w) => w.to >= from && w.from <= to),
      };
    },
    stats: () => ({ laidOut: end, overpasses: overpasses.length, gantries: gantries.length, walls: walls.length }),
  };
}

// --- geometry helpers --------------------------------------------------------

function hkMesh() {
  return { positions: [], normals: [], colours: [], indices: [] };
}

function hkCross(a, b, c) {
  const u0 = b[0] - a[0];
  const u1 = b[1] - a[1];
  const u2 = b[2] - a[2];
  const v0 = c[0] - a[0];
  const v1 = c[1] - a[1];
  const v2 = c[2] - a[2];
  return [u1 * v2 - u2 * v1, u2 * v0 - u0 * v2, u0 * v1 - u1 * v0];
}

/** One flat quad c0..c3 (in order around it), facing n (unit), one colour. */
function hkQuad(m, c0, c1, c2, c3, n, colour) {
  const base = m.positions.length / 3;
  for (const c of [c0, c1, c2, c3]) {
    m.positions.push(c[0], c[1], c[2]);
    m.normals.push(n[0], n[1], n[2]);
    m.colours.push(colour[0], colour[1], colour[2]);
  }
  const x = hkCross(c0, c1, c2);
  if (x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0) m.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  else m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Unit normal of quad c0..c2 turned to agree with `hint`. */
function hkFaceNormal(c0, c1, c2, hint) {
  let x = hkCross(c0, c1, c2);
  const l = Math.hypot(x[0], x[1], x[2]) || 1;
  x = [x[0] / l, x[1] / l, x[2] / l];
  return x[0] * hint[0] + x[1] * hint[1] + x[2] * hint[2] < 0 ? [-x[0], -x[1], -x[2]] : x;
}

/** World point (origin-relative) at offset p { d, dw, y } on `side` of frame f. */
function hkAt(f, side, p, ox, oz) {
  const off = side * (f.w * (1 + (p.dw || 0)) + p.d);
  return [f.x - ox + f.nx * off, f.y + (p.y || 0), f.z - oz + f.nz * off];
}

/** Frame indices i0..i1 every `stride`, always ending on i1. */
function hkSteps(i0, i1, stride) {
  const out = [];
  for (let i = i0; i < i1; i += stride) out.push(i);
  out.push(i1);
  return out;
}

/**
 * Sweep one face (a -> b in the cross-section, 2D normal n = [outward, up])
 * along the frames `steps` on `side`.
 */
function hkSweep(m, frames, steps, side, face, ox, oz) {
  const base = m.positions.length / 3;
  for (const i of steps) {
    const f = frames[i];
    const A = hkAt(f, side, face.a, ox, oz);
    const B = hkAt(f, side, face.b, ox, oz);
    const nx = side * face.n[0] * f.nx;
    const nz = side * face.n[0] * f.nz;
    m.positions.push(A[0], A[1], A[2], B[0], B[1], B[2]);
    m.normals.push(nx, face.n[1], nz, nx, face.n[1], nz);
    m.colours.push(face.colour[0], face.colour[1], face.colour[2], face.colour[0], face.colour[1], face.colour[2]);
  }
  // Winding from the first quad: (A0, B0, A1) must face the normal.
  const p = (i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]];
  const x = hkCross(p(base), p(base + 1), p(base + 2));
  const flip = x[0] * m.normals[3 * base] + x[1] * m.normals[3 * base + 1] + x[2] * m.normals[3 * base + 2] < 0;
  for (let q = 0; q < steps.length - 1; q++) {
    const a0 = base + 2 * q;
    if (flip) m.indices.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
    else m.indices.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
  }
}

/**
 * Faces of a closed cross-section polygon (points { d, dw, y } wound
 * counter-clockwise with d to the right and y up), each with its outward 2D
 * normal. colourOf(i) gives the colour of the edge from point i.
 */
function hkProfile(points, colourOf) {
  const faces = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const ed = b.d - a.d;
    const ey = b.y - a.y;
    const l = Math.hypot(ed, ey) || 1;
    faces.push({ a: a, b: b, n: [ey / l, -ed / l], colour: colourOf(i) });
  }
  return faces;
}

/** Cap of a convex cross-section polygon at frame f, facing dir (-1 back, 1 ahead). */
function hkCap(m, f, side, points, dir, colour, ox, oz) {
  const n = [dir * f.nz, 0, -dir * f.nx];
  const base = m.positions.length / 3;
  const c = points.map((p) => hkAt(f, side, p, ox, oz));
  for (const q of c) {
    m.positions.push(q[0], q[1], q[2]);
    m.normals.push(n[0], n[1], n[2]);
    m.colours.push(colour[0], colour[1], colour[2]);
  }
  // Fan from the first point, wound to face n (the polygon is convex).
  const x = hkCross(c[0], c[1], c[2]);
  const flip = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0;
  for (let k = 1; k < c.length - 1; k++) {
    if (flip) m.indices.push(base, base + k + 1, base + k);
    else m.indices.push(base, base + k, base + k + 1);
  }
}

/** Box at frame f on `side`: offsets d0..d1 (+ dw * w), heights y0..y1, `half` metres along the road each way. */
function hkFrameBox(m, f, side, d0, d1, dw, y0, y1, half, colour, ox, oz) {
  const tx = f.nz;
  const tz = -f.nx;
  const at = (d, u, y) => {
    const q = hkAt(f, side, { d: d, dw: dw, y: y }, ox, oz);
    return [q[0] + tx * u, q[1], q[2] + tz * u];
  };
  const out = [side * f.nx, 0, side * f.nz];
  const fwd = [tx, 0, tz];
  // Inner and outer faces, back and front faces, top.
  hkQuad(m, at(d0, -half, y0), at(d0, half, y0), at(d0, half, y1), at(d0, -half, y1), [-out[0], 0, -out[2]], colour);
  hkQuad(m, at(d1, -half, y0), at(d1, half, y0), at(d1, half, y1), at(d1, -half, y1), out, colour);
  hkQuad(m, at(d0, -half, y0), at(d1, -half, y0), at(d1, -half, y1), at(d0, -half, y1), [-fwd[0], 0, -fwd[2]], colour);
  hkQuad(m, at(d0, half, y0), at(d1, half, y0), at(d1, half, y1), at(d0, half, y1), fwd, colour);
  hkQuad(m, at(d0, -half, y1), at(d1, -half, y1), at(d1, half, y1), at(d0, half, y1), [0, 1, 0], colour);
}

/**
 * Local frame of a node pose { x, y, z, nx, nz }: u along the road (forward
 * is (nz, -nx)), v from the centre line toward the median (along +n, or -n
 * for h -1), y absolute.
 */
function hkLocal(pose, ox, oz, h) {
  const tx = pose.nz;
  const tz = -pose.nx;
  const nx = h * pose.nx;
  const nz = h * pose.nz;
  return {
    at: (u, v, y) => [pose.x - ox + tx * u + nx * v, y, pose.z - oz + tz * u + nz * v],
    t: [tx, 0, tz],
    n: [nx, 0, nz],
  };
}

/**
 * Box in a local frame: u0..u1, v0..v1, y0..y1. colours: { u0, u1, v0, v1,
 * top, bottom } (missing: `colour`); skip: faces left out.
 */
function hkLocalBox(m, L, u0, u1, v0, v1, y0, y1, colour, colours, skip) {
  const c = colours || {};
  const s = skip || {};
  const col = (k) => c[k] || colour;
  const neg = (a) => [-a[0], -a[1], -a[2]];
  if (!s.u0) hkQuad(m, L.at(u0, v0, y0), L.at(u0, v1, y0), L.at(u0, v1, y1), L.at(u0, v0, y1), neg(L.t), col('u0'));
  if (!s.u1) hkQuad(m, L.at(u1, v0, y0), L.at(u1, v1, y0), L.at(u1, v1, y1), L.at(u1, v0, y1), L.t, col('u1'));
  if (!s.v0) hkQuad(m, L.at(u0, v0, y0), L.at(u1, v0, y0), L.at(u1, v0, y1), L.at(u0, v0, y1), neg(L.n), col('v0'));
  if (!s.v1) hkQuad(m, L.at(u0, v1, y0), L.at(u1, v1, y0), L.at(u1, v1, y1), L.at(u0, v1, y1), L.n, col('v1'));
  if (!s.top) hkQuad(m, L.at(u0, v0, y1), L.at(u1, v0, y1), L.at(u1, v1, y1), L.at(u0, v1, y1), [0, 1, 0], col('top'));
  if (!s.bottom) hkQuad(m, L.at(u0, v0, y0), L.at(u1, v0, y0), L.at(u1, v1, y0), L.at(u0, v1, y0), [0, -1, 0], col('bottom'));
}

/** Small integer hash of (a, b) in [0, 1), for sign text that never changes. */
function hkHash(a, b) {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

// --- cross-section -------------------------------------------------------------

function hkRailPoints(d, dw) {
  const R = HIGHWAY_KIT.rail;
  const P = (dd, y) => ({ d: d + dd, dw: dw, y: y });
  return [
    P(0, R.bottom), P(R.depth, R.bottom), P(R.depth, R.top), P(0, R.top),
    P(0, R.grooveTop), P(R.groove, R.grooveTop), P(R.groove, R.grooveBottom), P(0, R.grooveBottom),
  ];
}

function hkRailFaces(d, dw) {
  // Edge 5 is the groove face, set back from the beam's face.
  return hkProfile(hkRailPoints(d, dw), (i) => (i === 5 ? HK_COLOURS.railDark : HK_COLOURS.rail));
}

function hkRailCap(d, dw) {
  const R = HIGHWAY_KIT.rail;
  return [{ d: d, dw: dw, y: R.bottom }, { d: d + R.depth, dw: dw, y: R.bottom }, { d: d + R.depth, dw: dw, y: R.top }, { d: d, dw: dw, y: R.top }];
}

function hkBarrierPoints() {
  const B = HIGHWAY_KIT.barrier;
  const c = HIGHWAY_KIT.right.barrier;
  const pts = [];
  // Counter-clockwise: the foot left to right, up the outer flank, along the
  // top, down the inner flank.
  pts.push({ d: c - B[0][0], dw: 0, y: B[0][1] });
  for (let i = 0; i < B.length; i++) pts.push({ d: c + B[i][0], dw: 0, y: B[i][1] });
  for (let i = B.length - 1; i > 0; i--) pts.push({ d: c - B[i][0], dw: 0, y: B[i][1] });
  return pts;
}

/** End caps of the barrier: its profile is concave, so one trapezoid per step. */
function hkBarrierCaps() {
  const B = HIGHWAY_KIT.barrier;
  const c = HIGHWAY_KIT.right.barrier;
  const caps = [];
  for (let i = 0; i < B.length - 1; i++) {
    caps.push([
      { d: c - B[i][0], dw: 0, y: B[i][1] },
      { d: c + B[i][0], dw: 0, y: B[i][1] },
      { d: c + B[i + 1][0], dw: 0, y: B[i + 1][1] },
      { d: c - B[i + 1][0], dw: 0, y: B[i + 1][1] },
    ]);
  }
  return caps;
}

function hkWallPoints(d, dw) {
  const W = HIGHWAY_KIT.wall;
  return [{ d: d, dw: dw, y: W.bottom }, { d: d + W.thick, dw: dw, y: W.bottom }, { d: d + W.thick, dw: dw, y: W.top }, { d: d, dw: dw, y: W.top }];
}

function hkWallFaces(d, dw) {
  // Bottom (buried), back, top, front (the panels face the road).
  const cols = [HK_COLOURS.wallBack, HK_COLOURS.wallBack, HK_COLOURS.concrete, HK_COLOURS.panel];
  return hkProfile(hkWallPoints(d, dw), (i) => cols[i]).filter((f, i) => i !== 0);
}

/** Every `every` metres along the road (sample positions are k * 10 m). */
function hkPostAt(f, every) {
  const m = Math.round(f.k * 10);
  return Math.abs(f.k * 10 - m) < 1e-6 && m % every === 0;
}

// --- road strips (engine road material) ---------------------------------------

// laneParam of paving with no markings: a half-width so large that the
// marking shader's lines fall outside the u range used (0.3-0.4).
const HK_PLAIN = Object.freeze([100, 1, 0]);

function hkRoadStrip(r, frames, i0, i1, side, p0, p1, marked, kBase, ox, oz) {
  const base = r.positions.length / 3;
  const phase = (((8 * kBase) % 10) + 10) % 10 / 5;
  for (let i = i0; i <= i1; i++) {
    const f = frames[i];
    const A = hkAt(f, side, p0, ox, oz);
    const B = hkAt(f, side, p1, ox, oz);
    // The engine's road surface is 1 cm above its centre samples.
    A[1] += 0.01;
    B[1] += 0.01;
    // 16 v per 10 nodes, as the engine's road ribbon; the dash pattern repeats
    // every 2 v, so a chunk continues its neighbour's phase.
    const v = 1.6 * (f.k - kBase) + phase;
    r.positions.push(A[0], A[1], A[2], B[0], B[1], B[2]);
    r.normals.push(0, 1, 0, 0, 1, 0);
    if (marked) {
      r.uvs.push(0, v, 1, v);
      const lanes = f.lanes > 0 ? f.lanes : 2;
      r.lanes.push(f.w, lanes, -1, f.w, lanes, -1);
    } else {
      r.uvs.push(0.3, v, 0.4, v);
      r.lanes.push(HK_PLAIN[0], HK_PLAIN[1], HK_PLAIN[2], HK_PLAIN[0], HK_PLAIN[1], HK_PLAIN[2]);
    }
  }
  const p = (i) => [r.positions[3 * i], r.positions[3 * i + 1], r.positions[3 * i + 2]];
  const x = hkCross(p(base), p(base + 1), p(base + 2));
  const flip = x[1] < 0;
  for (let q = 0; q < i1 - i0; q++) {
    const a0 = base + 2 * q;
    if (flip) r.indices.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
    else r.indices.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
  }
}

// --- placed pieces ---------------------------------------------------------------

function hkOverpass(m, pose, groundAt, ox, oz, h) {
  const O = HIGHWAY_KIT.overpass;
  const W = HIGHWAY_KIT.wall;
  const off = highwayKitOffsets(pose.w);
  const L = hkLocal(pose, ox, oz, h);
  const yU = pose.top + O.clearance;
  const yT = yU + O.deck;
  // Abutment faces toward the road, behind the noise walls.
  const vL = -(off.left.wall + W.thick + O.setback);
  const vR = off.right.wall + W.thick + O.setback;
  const ground = (v) => {
    let g = null;
    if (groundAt) {
      const q = L.at(0, v, 0);
      try {
        g = groundAt(q[0] + ox, q[2] + oz);
      } catch (_e) {
        g = null;
      }
    }
    return typeof g === 'number' && isFinite(g) ? g : pose.y;
  };
  const C = HK_COLOURS;
  // Deck, from abutment to abutment, and its parapets.
  hkLocalBox(m, L, -O.halfWidth, O.halfWidth, vL - O.abutment, vR + O.abutment, yU, yT, C.concrete, { bottom: C.concreteDark, top: C.asphalt });
  for (const [u0, u1] of [[-O.halfWidth, -O.halfWidth + O.parapetThick], [O.halfWidth - O.parapetThick, O.halfWidth]]) {
    hkLocalBox(m, L, u0, u1, vL - O.abutment, vR + O.abutment, yT, yT + O.parapet, C.concrete, null, { bottom: true });
  }
  for (const dir of [-1, 1]) {
    const v0 = dir < 0 ? vL - O.abutment : vR + O.abutment;
    const face = dir < 0 ? vL : vR;
    const g0 = ground(v0);
    // Abutment wall under the deck end.
    const a0 = Math.min(face, v0);
    const a1 = Math.max(face, v0);
    hkLocalBox(m, L, -O.abutmentHalf, O.abutmentHalf, a0, a1, Math.min(g0, pose.y) - O.bury, yU, C.concrete, null, { bottom: true });
    // Earth ramp from the deck top down to the ground, outward.
    const v1 = v0 + dir * O.ramp;
    const g1 = ground(v1);
    const gm = ground(v0 + dir * O.ramp * 0.5);
    const yb = Math.min(g0, gm, g1, pose.y) - O.bury;
    const h0 = yT;
    const h1 = Math.max(g1, yb + 0.5);
    const half = (h) => O.rampHalf + O.slope * (h - yb);
    const s0 = [L.at(-half(h0), v0, yb), L.at(-O.rampHalf, v0, h0), L.at(O.rampHalf, v0, h0), L.at(half(h0), v0, yb)];
    const s1 = [L.at(-half(h1), v1, yb), L.at(-O.rampHalf, v1, h1), L.at(O.rampHalf, v1, h1), L.at(half(h1), v1, yb)];
    const out = [dir * L.n[0], 0, dir * L.n[2]];
    const up = [0, 1, 0];
    // Top: earth edges and the crossing road.
    const road0 = [L.at(-O.roadHalf, v0, h0), L.at(O.roadHalf, v0, h0)];
    const road1 = [L.at(-O.roadHalf, v1, h1), L.at(O.roadHalf, v1, h1)];
    hkQuad(m, s0[1], road0[0], road1[0], s1[1], hkFaceNormal(s0[1], road0[0], road1[0], up), C.earth);
    hkQuad(m, road0[0], road0[1], road1[1], road1[0], hkFaceNormal(road0[0], road0[1], road1[1], up), C.asphalt);
    hkQuad(m, road0[1], s0[2], s1[2], road1[1], hkFaceNormal(road0[1], s0[2], s1[2], up), C.earth);
    // Flanks.
    const minusT = [-L.t[0], 0, -L.t[2]];
    hkQuad(m, s0[0], s0[1], s1[1], s1[0], hkFaceNormal(s0[0], s0[1], s1[1], [minusT[0], 0.5, minusT[2]]), C.earth);
    hkQuad(m, s0[2], s0[3], s1[3], s1[2], hkFaceNormal(s0[2], s0[3], s1[3], [L.t[0], 0.5, L.t[2]]), C.earth);
    // Wing wall at the abutment (facing the road) and the far end.
    hkQuad(m, s0[0], s0[1], s0[2], s0[3], [-out[0], 0, -out[2]], C.concrete);
    hkQuad(m, s1[0], s1[1], s1[2], s1[3], out, C.earth);
  }
}

function hkSign(m, L, node, index, uFace, facing, vc, pose) {
  const G = HIGHWAY_KIT.gantry;
  const C = HK_COLOURS;
  // facing -1: the sign faces -u (traffic driving +u sees it).
  const y0 = pose.y + G.signBottom;
  const y1 = y0 + G.signHeight;
  const v0 = vc - G.signWidth / 2;
  const v1 = vc + G.signWidth / 2;
  const back = uFace;
  const front = uFace + facing * G.signThick;
  const u0 = Math.min(back, front);
  const u1 = Math.max(back, front);
  const frontKey = facing < 0 ? 'u0' : 'u1';
  const cols = { [frontKey]: C.signWhite };
  hkLocalBox(m, L, u0, u1, v0, v1, y0, y1, C.steel, cols);
  const n = facing < 0 ? [-L.t[0], 0, -L.t[2]] : L.t;
  const b = G.border;
  const uBlue = front + facing * 0.04;
  hkQuad(m, L.at(uBlue, v0 + b, y0 + b), L.at(uBlue, v1 - b, y0 + b), L.at(uBlue, v1 - b, y1 - b), L.at(uBlue, v0 + b, y1 - b), n, C.signBlue);
  // Three lines of "text", the same for this gantry on every load.
  const uText = uBlue + facing * 0.03;
  for (let line = 0; line < 3; line++) {
    const w = (0.45 + 0.4 * hkHash(node * 4 + index, line)) * (G.signWidth - 2 * b - 0.6);
    const ty = y1 - b - 0.5 - line * 0.65;
    const tv = v0 + b + 0.3;
    hkQuad(m, L.at(uText, tv, ty - 0.22), L.at(uText, tv + w, ty - 0.22), L.at(uText, tv + w, ty), L.at(uText, tv, ty), n, C.signWhite);
  }
}

function hkGantry(m, pose, far, ox, oz, h) {
  const G = HIGHWAY_KIT.gantry;
  const C = HK_COLOURS;
  const off = highwayKitOffsets(pose.w);
  const L = hkLocal(pose, ox, oz, h);
  // Posts: behind the left guardrail and in the median for the engine's
  // carriageway; in the median and behind the far guardrail for the other.
  const vA = far ? off.right.barrier : -(pose.w + G.leftPost);
  const vB = far ? off.right.rail + G.farPost : off.right.barrier;
  const hp = G.post / 2;
  for (const v of [vA, vB]) hkLocalBox(m, L, -hp, hp, v - hp, v + hp, pose.y - 0.5, pose.y + G.top, C.steel, null, { bottom: true });
  const hb = G.beamDepth / 2;
  hkLocalBox(m, L, -hb, hb, vA - hp, vB + hp, pose.y + G.beamBottom, pose.y + G.beamTop, C.steel);
  // Signs on the beam's face toward the traffic: -u for the engine's
  // carriageway (driven +u), +u for the other (driven -u).
  const facing = far ? 1 : -1;
  const centre = far ? (off.right.far + off.right.farEnd) / 2 : 0;
  const half = pose.w / 2;
  hkSign(m, L, pose.node, 0, facing * hb, facing, centre - half, pose);
  hkSign(m, L, pose.node, 1, facing * hb, facing, centre + half, pose);
}

// --- builder -------------------------------------------------------------------

/**
 * Vertex arrays of the highway kit along one stretch of road.
 *
 * frames: road samples in order, as for buildKerbArrays, each { x, y, z, nx,
 *   nz, w, lanes, k, kit }: lanes the carriageway's lane count there (the
 *   mirrored carriageway's markings) and k the sample's position in nodes
 *   (node index + sample / 10). Frames whose kit has `highway` get the kit;
 *   the last frame closes the stretch.
 * opts: { originX, originZ, capStart, capEnd,
 *   hand: 1 / 'left' (default) or -1 / 'right': right-hand traffic reflects
 *     the cross-section about the centre line (see the header),
 *   walls: [{ side, from, to }]  noise walls (whole nodes; side -1 the
 *     ego's outer side, 1 beyond the far carriageway),
 *   objects: [{ type: 'overpass' | 'gantry', far, node, pose }]  with pose
 *     { x, y, z, nx, nz, w, top, node } of the node (top: the highest road
 *     surface under the piece),
 *   groundAt(x, z)  ground height in world coordinates, or null }
 *
 * Returns { kit: { positions, normals, colours, indices }, road: { positions,
 * normals, uvs, lanes, indices }, runs, triangles } (plain arrays): kit for
 * the Lambert mesh, road for the engine's road material (uv and the
 * laneParam attribute as the engine's ribbon has them).
 */
export function buildHighwayArrays(frames, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  // Every side below is the side in left-hand traffic; times h, the side of n.
  const h = hkHand(o.hand);
  const kit = hkMesh();
  const road = { positions: [], normals: [], uvs: [], lanes: [], indices: [] };
  const runs = [];
  const n = Array.isArray(frames) ? frames.length : 0;
  if (n < 2) return { kit, road, runs, triangles: 0 };

  let s = 0;
  while (s < n - 1) {
    const k0 = frames[s].kit || null;
    let e = s + 1;
    while (e < n - 1 && (frames[e].kit || null) === k0) e++;
    if (k0 && k0.highway) runs.push({ kit: k0, s, e });
    s = e;
  }

  const K = HIGHWAY_KIT;
  const kBase = Math.floor(frames[0].k);
  const stride = Math.max(1, K.stride | 0);
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    // Paving and the mirrored carriageway.
    hkRoadStrip(road, frames, run.s, run.e, -h, { d: 0 }, { d: K.left.shoulder }, false, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: 0 }, { d: K.right.far }, false, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: K.right.far }, { d: K.right.far, dw: 2 }, true, kBase, ox, oz);
    hkRoadStrip(road, frames, run.s, run.e, h, { d: K.right.far, dw: 2 }, { d: K.right.farShoulder, dw: 2 }, false, kBase, ox, oz);

    const steps = hkSteps(run.s, run.e, stride);
    const capStart = run.s > 0 || o.capStart !== false;
    const capEnd = run.e < n - 1 || o.capEnd !== false;
    // Guardrails: left, and beyond the mirrored carriageway.
    for (const [side, d, dw] of [[-h, K.left.rail, 0], [h, K.right.rail, 2]]) {
      for (const face of hkRailFaces(d, dw)) hkSweep(kit, frames, steps, side, face, ox, oz);
      if (capStart) hkCap(kit, frames[run.s], side, hkRailCap(d, dw), -1, HK_COLOURS.rail, ox, oz);
      if (capEnd) hkCap(kit, frames[run.e], side, hkRailCap(d, dw), 1, HK_COLOURS.rail, ox, oz);
      // Posts on frames run.s .. run.e, but not on the closing frame of the
      // stretch: the next chunk starts there and places it.
      for (let i = run.s; i <= Math.min(run.e, n - 2); i++) {
        if (hkPostAt(frames[i], K.rail.postEvery)) {
          hkFrameBox(kit, frames[i], side, d + K.rail.depth, d + K.rail.depth + K.rail.post, dw, K.rail.postBottom, K.rail.postTop, K.rail.post / 2, HK_COLOURS.post, ox, oz);
        }
      }
    }
    // Median barrier.
    const bp = hkBarrierPoints();
    for (const face of hkProfile(bp, () => HK_COLOURS.concrete)) hkSweep(kit, frames, steps, h, face, ox, oz);
    for (const cap of hkBarrierCaps()) {
      if (capStart) hkCap(kit, frames[run.s], h, cap, -1, HK_COLOURS.concrete, ox, oz);
      if (capEnd) hkCap(kit, frames[run.e], h, cap, 1, HK_COLOURS.concrete, ox, oz);
    }

    // Noise walls over the part of their nodes that lies in this run.
    for (const wall of o.walls || []) {
      const outer = wall.side < 0;
      const side = outer ? -h : h;
      const d = outer ? K.left.wall : K.right.wall;
      const dw = outer ? 0 : 2;
      let i0 = -1;
      let i1 = -1;
      for (let i = run.s; i <= run.e; i++) {
        const k = frames[i].k;
        if (k >= wall.from - 1e-6 && k <= wall.to + 1e-6) {
          if (i0 < 0) i0 = i;
          i1 = i;
        }
      }
      if (i0 < 0 || i1 - i0 < 1) continue;
      for (const face of hkWallFaces(d, dw)) hkSweep(kit, frames, hkSteps(i0, i1, stride), side, face, ox, oz);
      if (Math.abs(frames[i0].k - wall.from) < 1e-6) hkCap(kit, frames[i0], side, hkWallPoints(d, dw), -1, HK_COLOURS.concrete, ox, oz);
      if (Math.abs(frames[i1].k - wall.to) < 1e-6) hkCap(kit, frames[i1], side, hkWallPoints(d, dw), 1, HK_COLOURS.concrete, ox, oz);
      for (let i = i0; i <= Math.min(i1, n - 2); i++) {
        if (hkPostAt(frames[i], K.wall.postEvery)) {
          hkFrameBox(kit, frames[i], side, d - K.wall.postDepth, d, dw, K.wall.bottom, K.wall.top + 0.1, K.wall.postWidth / 2, HK_COLOURS.wallPost, ox, oz);
        }
      }
    }

    // Overpasses and gantries whose node lies in this run (from its first
    // frame up to, not including, its last: a neighbouring run or chunk
    // starts there).
    for (const obj of o.objects || []) {
      if (!(obj.node >= frames[run.s].k - 1e-6 && obj.node < frames[run.e].k - 1e-6)) continue;
      // The pose of the node: given, or the frame on it.
      let pose = obj.pose || null;
      for (let i = run.s; !pose && i <= run.e; i++) {
        const f = frames[i];
        if (Math.abs(f.k - obj.node) < 1e-6) pose = { x: f.x, y: f.y, z: f.z, nx: f.nx, nz: f.nz, w: f.w };
      }
      if (!pose) continue;
      // The highest road surface within 8 m of the node, from the samples.
      let top = typeof pose.top === 'number' && isFinite(pose.top) ? pose.top : pose.y + 0.01;
      for (let i = run.s; i <= run.e; i++) {
        if (Math.abs(frames[i].k - obj.node) <= 0.8) top = Math.max(top, frames[i].y + 0.01);
      }
      const p = Object.assign({}, pose, { top: top, node: obj.node });
      if (obj.type === 'overpass') hkOverpass(kit, p, o.groundAt || null, ox, oz, h);
      else if (obj.type === 'gantry') hkGantry(kit, p, !!obj.far, ox, oz, h);
    }
  }
  return { kit, road, runs, triangles: (kit.indices.length + road.indices.length) / 3 };
}
