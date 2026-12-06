// Map scenery meshes (worlds-plan.md §4.8, WP16): vertex arrays for the
// buildings, side streets and their sidewalks that mkPlanMap (plan.js) lays
// out. Pure, so Node tests can check winding, normals and heights.
//
// Buildings are extruded from their footprints: a plinth, one wall band per
// storey (so a storey maps exactly one band of the facade atlas), and a flat,
// gabled or hipped roof. One material serves buildings and sidewalks: a
// Lambert with vertex colours, the facade atlas as `map` and its lit-window
// twin as `emissiveMap`. MK_ATLAS is the atlas layout both this file and the
// painter (src/world/scenery/atlas.js) follow: horizontal bands one storey
// high, repeating along u (the texture wraps in u, never in v), so u runs
// with the wall in metres / MK_ATLAS.repeat and v stays inside a band.
// Surfaces that only need a colour sample the white band.
//
// Streets go in the engine's road material, with the uv and laneParam
// attributes its marking shader reads (hwkit.js does the same): marked
// streets carry their half-width, lane count and divider, unmarked ones a
// half-width so large that no line falls on them.
//
// Import-free (bundled into static/js/world.js): MK_ / mk names.

export const MK_ATLAS = Object.freeze({
  width: 512,
  height: 1024,
  // One band per storey, 64 px with 4 px gutters above and below.
  band: 64,
  gutter: 4,
  // Metres of wall per repeat of the atlas in u (four 3 m bays).
  repeat: 12,
  bays: 4,
  bands: Object.freeze({
    plasterA: 0,
    plasterB: 1,
    oldTown: 2,
    brick: 3,
    shop: 4,
    office: 5,
    industrial: 6,
    house: 7,
    door: 8,
    plain: 9,
    tiles: 10,
    white: 11,
    church: 12,
    garage: 13,
  }),
});

/**
 * Windows of the atlas bands that have any (WP19): the panes of one repeat
 * as [x, y, w, h] in canvas px (x from the atlas's left edge, y from the
 * band's top), which of them are lit at night (1), and the step in bays by
 * which a storey's facade may be shifted (2 where shutters or windows repeat
 * every other bay). The painter (atlas.js) draws exactly these panes and lit
 * windows; mkBuildingArrays counts the panes a facade shows and the lit ones.
 * Every storey is shifted by whole bays (mkStoreyShift), so a lit pattern
 * does not repeat floor after floor and windows stay one above another.
 */
export const MK_WINDOWS = Object.freeze(mkWindowSpec());

function mkWindowSpec() {
  const B = MK_ATLAS.bands;
  const bay = MK_ATLAS.width / MK_ATLAS.bays;
  const per = (f) => {
    const out = [];
    for (let b = 0; b < MK_ATLAS.bays; b++) for (const p of f(b)) out.push(Object.freeze(p));
    return out;
  };
  const spec = (panes, lit, step) => Object.freeze({ panes: Object.freeze(panes), lit: Object.freeze(lit), step });
  const out = {};
  out[B.plasterA] = spec(per((b) => [[b * bay + 40, 14, 48, 32]]), [1, 1, 0, 0], 1);
  out[B.plasterB] = spec(per((b) => [[b * bay + 18, 14, 34, 32], [b * bay + 76, 14, 34, 32]]), [1, 1, 0, 1, 0, 0, 1, 0], 1);
  out[B.oldTown] = spec(per((b) => [[b * bay + 46, 10, 36, 40]]), [0, 1, 1, 0], 2);
  out[B.brick] = spec(per((b) => [[b * bay + 40, 14, 48, 32]]), [1, 0, 1, 0], 1);
  out[B.shop] = spec(per((b) => [[b * bay + 8, 18, 112, 40]]), [1, 1, 0, 1], 1);
  const office = [];
  for (let i = 0; i < MK_ATLAS.bays * 4; i++) office.push(Object.freeze([i * 32 + 2, 16, 28, 30]));
  out[B.office] = spec(office, [1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0], 1);
  out[B.industrial] = spec([0, 2].map((b) => Object.freeze([b * bay + 40, 10, 64, 14])), [1, 0], 2);
  out[B.house] = spec(per((b) => [[b * bay + 46, 16, 36, 28]]), [1, 0, 0, 1], 2);
  out[B.door] = spec([0, 2, 3].map((b) => Object.freeze([b * bay + 40, 16, 48, 30])), [1, 0, 1], 1);
  out[B.church] = spec(per((b) => [[b * bay + 48, 14, 32, 40]]), [0, 1, 0, 0], 1);
  return out;
}

/**
 * Whole bays (0 .. bays - 1, a multiple of `step`) by which storey `s` of the
 * building with hash `h` shifts its facade: a fixed function of both.
 */
export function mkStoreyShift(h, s, step) {
  let x = ((h >>> 0) ^ Math.imul(s + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = (x ^ (x >>> 13)) >>> 0;
  const st = Math.max(1, step || 1);
  const n = Math.max(1, Math.floor(MK_ATLAS.bays / st));
  return (x % n) * st;
}

/** v range [bottom, top] of atlas band `i` (three.js flips canvas rows: v = 1 is row 0). */
export function mkBandV(i) {
  const A = MK_ATLAS;
  const top = i * A.band + A.gutter;
  const bottom = (i + 1) * A.band - A.gutter;
  return [1 - bottom / A.height, 1 - top / A.height];
}

// Linear vertex colours (the material multiplies them with the atlas).
const MK_FACADES = Object.freeze([
  [1.0, 0.95, 0.84],
  [1.0, 0.92, 0.72],
  [0.98, 0.84, 0.74],
  [0.86, 0.92, 0.8],
  [0.84, 0.88, 0.94],
  [0.95, 0.95, 0.93],
  [0.82, 0.8, 0.78],
  [0.96, 0.82, 0.6],
]);
const MK_ROOFS_FLAT = Object.freeze([[0.36, 0.36, 0.35], [0.44, 0.43, 0.41], [0.3, 0.31, 0.32]]);
const MK_ROOFS_TILE = Object.freeze([[0.62, 0.3, 0.22], [0.52, 0.26, 0.2], [0.42, 0.4, 0.42]]);
const MK_COLOURS = Object.freeze({
  plinth: Object.freeze([0.5, 0.48, 0.46]),
  paving: Object.freeze([0.42, 0.42, 0.4]),
  kerb: Object.freeze([0.62, 0.62, 0.6]),
  skirt: Object.freeze([0.3, 0.29, 0.27]),
  industrial: Object.freeze([0.78, 0.8, 0.82]),
});

// The engine's sun stands overhead (its directional light shines straight
// down), so a wall sees only the ambient and hemisphere lights, about a third
// of what a roof gets. Wall colours carry this gain, so facades read as lit
// plaster beside the engine's own scenery; the map layer fades it out with
// the sun (build-buildings.js updateLight), as headlights need no gain.
export const MK_WALL_GAIN = 2;

function mkGain(c) {
  return [c[0] * MK_WALL_GAIN, c[1] * MK_WALL_GAIN, c[2] * MK_WALL_GAIN];
}

/** Bands of a building's ground floor and upper storeys, and its colours. */
export function mkBuildingStyle(b) {
  const B = MK_ATLAS.bands;
  const h = b.form.hash;
  const cls = b.form.cls;
  const pick = (list, salt) => list[((h >>> salt) % list.length + list.length) % list.length];
  let upper = pick([B.plasterA, B.plasterB, B.oldTown, B.plasterA, B.brick], 3);
  let ground = upper;
  let colour = pick(MK_FACADES, 7);
  if (cls === 'house') {
    upper = B.house;
    ground = B.house;
  } else if (cls === 'small') {
    upper = B.garage;
    ground = B.garage;
    colour = pick([[0.78, 0.77, 0.75], [0.7, 0.68, 0.66], [0.85, 0.83, 0.8]], 7);
  } else if (cls === 'industrial' || cls === 'parking') {
    upper = B.industrial;
    ground = B.industrial;
    colour = MK_COLOURS.industrial;
  } else if (cls === 'office') {
    upper = B.office;
    ground = B.shop;
    colour = pick([[0.85, 0.87, 0.9], [0.92, 0.92, 0.9]], 7);
  } else if (cls === 'church') {
    upper = B.church;
    ground = B.church;
    colour = pick([[0.95, 0.93, 0.86], [0.92, 0.88, 0.8]], 7);
  } else if (cls === 'civic') {
    upper = pick([B.plasterA, B.office, B.brick], 3);
    ground = B.door;
  } else {
    // Blocks and shops: shops at street level in town, a front door elsewhere.
    ground = cls === 'shop' || (b.profile === 'urban' && ((h >>> 11) % 3) !== 0) ? B.shop : B.door;
  }
  return { upper, ground, colour, roofFlat: pick(MK_ROOFS_FLAT, 13), roofTile: pick(MK_ROOFS_TILE, 17), u0: ((h >>> 5) % 97) / 97 };
}

// --- array helpers ------------------------------------------------------------------

/** Empty arrays for one mesh. */
export function mkArrays() {
  return { positions: [], normals: [], colours: [], uvs: [], indices: [] };
}

function mkVert(out, x, y, z, n, c, u, v) {
  out.positions.push(x, y, z);
  out.normals.push(n[0], n[1], n[2]);
  out.colours.push(c[0], c[1], c[2]);
  out.uvs.push(u, v);
  return out.positions.length / 3 - 1;
}

/** Triangle (a, b, c) wound to face normal n. */
function mkTri(out, a, b, c, n) {
  const p = out.positions;
  const ux = p[3 * b] - p[3 * a];
  const uy = p[3 * b + 1] - p[3 * a + 1];
  const uz = p[3 * b + 2] - p[3 * a + 2];
  const vx = p[3 * c] - p[3 * a];
  const vy = p[3 * c + 1] - p[3 * a + 1];
  const vz = p[3 * c + 2] - p[3 * a + 2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  if (cx * n[0] + cy * n[1] + cz * n[2] < 0) out.indices.push(a, c, b);
  else out.indices.push(a, b, c);
}

function mkQuad(out, a, b, c, d, n) {
  mkTri(out, a, b, c, n);
  mkTri(out, a, c, d, n);
}

function mkRingArea2(r) {
  const n = r.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += r[2 * i + 1] * r[2 * j] - r[2 * i] * r[2 * j + 1];
  }
  return s;
}

// --- buildings ----------------------------------------------------------------------

/**
 * Panes of band spec `w` whose centres a wall shows between u = ua and ub
 * (repeats): { panes, lit }.
 */
function mkCountPanes(w, ua, ub) {
  let panes = 0;
  let lit = 0;
  for (let i = 0; i < w.panes.length; i++) {
    const p = w.panes[i];
    const uc = (p[0] + p[2] / 2) / MK_ATLAS.width;
    // Centres at uc + n for every integer n in [ua, ub).
    const n = Math.ceil(ub - uc) - Math.ceil(ua - uc);
    if (n > 0) {
      panes += n;
      if (w.lit[i]) lit += n;
    }
  }
  return { panes, lit };
}

/**
 * Walls of one ring. `facing` +1 for an outer ring (walls face away from
 * its inside), -1 for a courtyard (walls face into it). Each band may shift
 * its u (`band.shift`, repeats) and count its windows into `windows`.
 */
function mkWalls(out, ring, facing, bands, ox, oz, u0, colour, windows) {
  const n = ring.length >> 1;
  const away = mkRingArea2(ring) < 0 ? 1 : -1;
  let s = u0 * MK_ATLAS.repeat;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ax = ring[2 * i] - ox;
    const az = ring[2 * i + 1] - oz;
    const bx = ring[2 * j] - ox;
    const bz = ring[2 * j + 1] - oz;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) continue;
    // Away from the ring's inside: (dz, -dx) for a clockwise (up-area < 0) ring.
    const sg = away * facing;
    const nrm = [(sg * dz) / len, 0, (-sg * dx) / len];
    const ua = s / MK_ATLAS.repeat;
    const ub = (s + len) / MK_ATLAS.repeat;
    for (const band of bands) {
      const v = mkBandV(band.band);
      const c = mkGain(band.colour || colour);
      const sh = band.shift || 0;
      const a0 = mkVert(out, ax, band.y0, az, nrm, c, ua + sh, v[0]);
      const b0 = mkVert(out, bx, band.y0, bz, nrm, c, ub + sh, v[0]);
      const b1 = mkVert(out, bx, band.y1, bz, nrm, c, ub + sh, v[1]);
      const a1 = mkVert(out, ax, band.y1, az, nrm, c, ua + sh, v[1]);
      mkQuad(out, a0, b0, b1, a1, nrm);
      const w = windows && MK_WINDOWS[band.band];
      if (w && band.windows !== false) {
        const n = mkCountPanes(w, ua + sh, ub + sh);
        windows.panes += n.panes;
        windows.lit += n.lit;
      }
    }
    s += len;
  }
}

/** Oriented box of a ring: { cx, cz, ux, uz, hl, hs, fill } (u the long axis). */
export function mkObb(ring) {
  const n = ring.length >> 1;
  let best = null;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    let ux = ring[2 * j] - ring[2 * i];
    let uz = ring[2 * j + 1] - ring[2 * i + 1];
    const l = Math.hypot(ux, uz);
    if (l < 1e-6) continue;
    ux /= l;
    uz /= l;
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const a = ring[2 * k] * ux + ring[2 * k + 1] * uz;
      const b = -ring[2 * k] * uz + ring[2 * k + 1] * ux;
      if (a < a0) a0 = a;
      if (a > a1) a1 = a;
      if (b < b0) b0 = b;
      if (b > b1) b1 = b;
    }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) best = { area, ux, uz, a0, a1, b0, b1 };
  }
  if (!best) return null;
  let { ux, uz } = best;
  let hl = (best.a1 - best.a0) / 2;
  let hs = (best.b1 - best.b0) / 2;
  const ca = (best.a0 + best.a1) / 2;
  const cb = (best.b0 + best.b1) / 2;
  const cx = ca * ux - cb * uz;
  const cz = ca * uz + cb * ux;
  if (hs > hl) {
    // Long axis first.
    const t = hl;
    hl = hs;
    hs = t;
    const nux = -uz;
    const nuz = ux;
    ux = nux;
    uz = nuz;
  }
  const fill = best.area > 0 ? Math.abs(mkRingArea2(ring)) / 2 / best.area : 0;
  return { cx, cz, ux, uz, hl, hs, fill };
}

/** Pitched roof on the footprint's oriented box, or false when it is not box-like. */
function mkPitchedRoof(out, b, kind, eave, ox, oz, style, gableColour) {
  const box = mkObb(b.outer);
  if (!box || box.fill < 0.85 || box.hs * 2 > 22 || box.hs < 1.5 || (b.outer.length >> 1) > 12) return false;
  const church = b.form.cls === 'church';
  const pitch = church ? 0.95 : 0.75;
  const rise = Math.min(church ? 15 : 7, box.hs * Math.tan(pitch));
  const over = 0.3;
  const hl = box.hl + over;
  const hs = box.hs + over;
  const P = (a, c, y) => [box.cx + a * box.ux - c * box.uz - ox, y, box.cz + a * box.uz + c * box.ux - oz];
  const eaveY = eave - over * Math.tan(pitch);
  const ridgeY = eave + rise;
  const A = P(-hl, -hs, eaveY);
  const B = P(hl, -hs, eaveY);
  const C = P(hl, hs, eaveY);
  const D = P(-hl, hs, eaveY);
  // A hipped roof's ridge stops short of the ends; a gabled one runs out over
  // the gable walls with the eaves.
  const hip = kind === 'hipped' ? Math.min(box.hs, box.hl * 0.999) : 0;
  const ridgeEnd = hip > 0 ? box.hl - hip : hl;
  const R0 = P(-ridgeEnd, 0, ridgeY);
  const R1 = P(ridgeEnd, 0, ridgeY);
  const tv = mkBandV(MK_ATLAS.bands.tiles);
  const face = (pts, uvs, colour, band) => {
    // Normal from the first three points, turned up (roofs) or out (gables).
    const [p0, p1, p2] = pts;
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    // Outward: away from the box centre (and up for a slope).
    const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length - (box.cx - ox);
    const mz = pts.reduce((s, p) => s + p[2], 0) / pts.length - (box.cz - oz);
    if (n[0] * mx + n[2] * mz < 0 || (band === 'roof' && n[1] < 0)) n = [-n[0], -n[1], -n[2]];
    const idx = pts.map((p, i) => mkVert(out, p[0], p[1], p[2], n, colour, uvs[i][0], uvs[i][1]));
    for (let i = 1; i < idx.length - 1; i++) mkTri(out, idx[0], idx[i], idx[i + 1], n);
  };
  const ru = (a) => (a + hl) / 6;
  const lo = tv[0];
  const hi = tv[1];
  // Slopes (v from the eave to the ridge inside the tile band).
  face([A, B, R1, R0], [[ru(-hl), lo], [ru(hl), lo], [ru(ridgeEnd), hi], [ru(-ridgeEnd), hi]], style.roofTile, 'roof');
  face([C, D, R0, R1], [[ru(hl), lo], [ru(-hl), lo], [ru(-ridgeEnd), hi], [ru(ridgeEnd), hi]], style.roofTile, 'roof');
  if (hip > 0) {
    face([B, C, R1], [[0, lo], [(2 * hs) / 6, lo], [hs / 6, hi]], style.roofTile, 'roof');
    face([D, A, R0], [[0, lo], [(2 * hs) / 6, lo], [hs / 6, hi]], style.roofTile, 'roof');
  } else {
    // Gable walls in the end walls' plane: plain plaster from the eave to the ridge.
    const wv = mkBandV(MK_ATLAS.bands.plain);
    const gu = [[0, wv[0]], [(2 * box.hs) / MK_ATLAS.repeat, wv[0]], [box.hs / MK_ATLAS.repeat, wv[1]]];
    face([P(box.hl, -box.hs, eave), P(box.hl, box.hs, eave), P(box.hl, 0, ridgeY)], gu, mkGain(gableColour), 'wall');
    face([P(-box.hl, box.hs, eave), P(-box.hl, -box.hs, eave), P(-box.hl, 0, ridgeY)], gu, mkGain(gableColour), 'wall');
  }
  return true;
}

/**
 * Append one building to `out`.
 * b: a plan building (plan.js); ground: { base, low } — the ground under its
 * footprint (highest and lowest point, m); opts: { originX, originZ,
 * windows } with `windows` an optional { panes, lit } the building's window
 * panes are added to (MK_WINDOWS: every pane its facades show, and the ones
 * lit at night). Returns the number of triangles added.
 */
export function mkBuildingArrays(out, b, ground, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const windows = o.windows && typeof o.windows === 'object' ? o.windows : null;
  const tri0 = out.indices.length;
  const style = mkBuildingStyle(b);
  const base = ground.base;
  const low = Math.min(ground.low, base);
  const top = base + b.form.height;
  const plinthTop = base + 0.3;
  const storeys = Math.max(1, b.form.storeys);
  const fh = (top - plinthTop) / storeys;
  const bands = [{ band: MK_ATLAS.bands.plain, y0: low - 0.6, y1: plinthTop, colour: MK_COLOURS.plinth }];
  for (let s = 0; s < storeys; s++) {
    const band = s === 0 ? style.ground : style.upper;
    const w = MK_WINDOWS[band];
    // Whole bays, so windows stay one above another (MK_WINDOWS).
    const shift = w ? mkStoreyShift(b.form.hash >>> 0, s, w.step) / MK_ATLAS.bays : 0;
    bands.push({ band, y0: plinthTop + s * fh, y1: plinthTop + (s + 1) * fh, shift });
  }
  mkWalls(out, b.outer, 1, bands, ox, oz, style.u0, style.colour, windows);
  for (const h of b.holes || []) mkWalls(out, h, -1, bands, ox, oz, style.u0, style.colour, windows);
  let pitched = false;
  if (b.form.roof === 'gabled' || b.form.roof === 'hipped') {
    pitched = mkPitchedRoof(out, b, b.form.roof, top, ox, oz, style, style.colour);
  }
  // Flat roof (or the ceiling under a pitched one, unseen): the footprint's triangles.
  if (!pitched) {
    const wv = mkBandV(MK_ATLAS.bands.white);
    const up = [0, 1, 0];
    const t = b.tris;
    for (let i = 0; i + 5 < t.length; i += 6) {
      const a = mkVert(out, t[i] - ox, top, t[i + 1] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      const c = mkVert(out, t[i + 2] - ox, top, t[i + 3] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      const d = mkVert(out, t[i + 4] - ox, top, t[i + 5] - oz, up, style.roofFlat, 0.5, (wv[0] + wv[1]) / 2);
      mkTri(out, a, c, d, up);
    }
  }
  return (out.indices.length - tri0) / 3;
}

// --- streets ------------------------------------------------------------------------

/** laneParam of an unmarked ribbon (as hwkit.js HK_PLAIN): no line lands on u 0.3-0.4. */
export const MK_PLAIN = Object.freeze([100, 1, 0]);

/** Empty arrays for a road-material mesh. */
export function mkRoadArrays() {
  return { positions: [], normals: [], uvs: [], lanes: [], indices: [] };
}

/**
 * Pairs of left / right points of a ribbon whose edges were cut separately:
 * index i of each edge, the last point repeated once an edge has ended.
 */
function mkPairs(left, right) {
  const nl = left.length / 3;
  const nr = right.length / 3;
  const n = Math.max(nl, nr);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.min(i, nl - 1);
    const b = Math.min(i, nr - 1);
    out.push([left[3 * a], left[3 * a + 1], left[3 * a + 2], right[3 * b], right[3 * b + 1], right[3 * b + 2]]);
  }
  return out;
}

/**
 * Append one street to `road` (engine road material): every piece's ribbon.
 * A kerb return's fill (a piece marked corner: true) is plain, whatever the
 * street: its v runs round the arc, not along the street's lanes.
 * heightAt(x, z) gives the surface height there (m). Returns triangles added.
 */
export function mkStreetArrays(road, st, heightAt, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const tri0 = road.indices.length;
  let lp = MK_PLAIN;
  if (st.marked) {
    const total = Math.max(1, st.lanes);
    // An open world's street sets its own divider (tiles.js owDividerRatio).
    lp = [st.hw, total, typeof st.dratio === 'number' ? st.dratio : st.oneway ? -1 : 0];
  }
  for (const p of st.pieces) {
    const marked = st.marked && !p.corner;
    const lq = marked ? lp : MK_PLAIN;
    const pairs = mkPairs(p.left, p.right);
    const base = road.positions.length / 3;
    for (const q of pairs) {
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      road.positions.push(q[0] - ox, yl, q[1] - oz, q[3] - ox, yr, q[4] - oz);
      road.normals.push(0, 1, 0, 0, 1, 0);
      // 16 v per 100 m, as the engine's ribbon (its dashes repeat every 2 v).
      const vl = q[2] * 0.16;
      const vr = q[5] * 0.16;
      if (marked) road.uvs.push(0, vl, 1, vr);
      else road.uvs.push(0.3, vl, 0.4, vr);
      road.lanes.push(lq[0], lq[1], lq[2], lq[0], lq[1], lq[2]);
    }
    for (let i = 0; i + 1 < pairs.length; i++) {
      const a = base + 2 * i;
      mkRoadQuad(road, a, a + 1, a + 3, a + 2);
    }
  }
  return (road.indices.length - tri0) / 3;
}

/** Quad facing up, skipping triangles with no area (cut ends). */
function mkRoadQuad(r, a, b, c, d) {
  for (const t of [[a, b, c], [a, c, d]]) {
    const p = r.positions;
    const ux = p[3 * t[1]] - p[3 * t[0]];
    const uz = p[3 * t[1] + 2] - p[3 * t[0] + 2];
    const vx = p[3 * t[2]] - p[3 * t[0]];
    const vz = p[3 * t[2] + 2] - p[3 * t[0] + 2];
    const cy = uz * vx - ux * vz;
    if (Math.abs(cy) < 1e-6) continue;
    if (cy < 0) r.indices.push(t[0], t[2], t[1]);
    else r.indices.push(t[0], t[1], t[2]);
  }
}

/**
 * Append the sidewalks of one street to `out` (the building material): a
 * paved top MK kerb height above the street, a kerb face toward the street
 * and a skirt on the outside. Returns triangles added.
 */
export function mkWalkArrays(out, st, heightAt, opts, kerb) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const tri0 = out.indices.length;
  const h = typeof kerb === 'number' ? kerb : 0.1;
  const wv = mkBandV(MK_ATLAS.bands.white);
  const vm = (wv[0] + wv[1]) / 2;
  for (const w of st.walks) {
    const pairs = mkPairs(w.left, w.right);
    if (pairs.length < 2) continue;
    // The street lies on the walk's right when it is on the street's left.
    const innerIsRight = w.side < 0;
    const P = pairs.map((q) => {
      const yl = heightAt(q[0], q[1]);
      const yr = heightAt(q[3], q[4]);
      return { lx: q[0] - ox, lz: q[1] - oz, ly: yl, rx: q[3] - ox, rz: q[4] - oz, ry: yr };
    });
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i];
      const b = P[i + 1];
      // Top.
      const up = [0, 1, 0];
      const t0 = mkVert(out, a.lx, a.ly + h, a.lz, up, MK_COLOURS.paving, 0.5, vm);
      const t1 = mkVert(out, a.rx, a.ry + h, a.rz, up, MK_COLOURS.paving, 0.5, vm);
      const t2 = mkVert(out, b.rx, b.ry + h, b.rz, up, MK_COLOURS.paving, 0.5, vm);
      const t3 = mkVert(out, b.lx, b.ly + h, b.lz, up, MK_COLOURS.paving, 0.5, vm);
      mkWalkQuad(out, t0, t1, t2, t3, up);
      // Side faces: kerb toward the street, skirt outside.
      for (const inner of [true, false]) {
        const right = inner === innerIsRight;
        const ax = right ? a.rx : a.lx;
        const az = right ? a.rz : a.lz;
        const ay = right ? a.ry : a.ly;
        const bx = right ? b.rx : b.lx;
        const bz = right ? b.rz : b.lz;
        const by = right ? b.ry : b.ly;
        // Normal: away from the walk's other edge (a square corner's piece:
        // across the face, which turns round its corners).
        const cx = right ? a.lx : a.rx;
        const cz = right ? a.lz : a.rz;
        let nx = ax - cx;
        let nz = az - cz;
        if (w.square) {
          const px = bz - az;
          const pz = ax - bx;
          const sg = px * nx + pz * nz < 0 ? -1 : 1;
          nx = px * sg;
          nz = pz * sg;
        }
        const l = Math.hypot(nx, nz) || 1;
        const n = [nx / l, 0, nz / l];
        const colour = inner ? MK_COLOURS.kerb : MK_COLOURS.skirt;
        const foot = inner ? -0.02 : -0.3;
        const s0 = mkVert(out, ax, ay + foot, az, n, colour, 0.5, vm);
        const s1 = mkVert(out, bx, by + foot, bz, n, colour, 0.5, vm);
        const s2 = mkVert(out, bx, by + h, bz, n, colour, 0.5, vm);
        const s3 = mkVert(out, ax, ay + h, az, n, colour, 0.5, vm);
        mkWalkQuad(out, s0, s1, s2, s3, n);
      }
    }
    // Caps (a square corner's piece): a face across the first or last
    // section, away from the next one ('skirt' or 'kerb').
    const caps = Array.isArray(w.caps) ? w.caps : [];
    for (const [at, next, kind] of [[0, 1, caps[0]], [P.length - 1, P.length - 2, caps[1]]]) {
      if (kind !== 'skirt' && kind !== 'kerb') continue;
      const a = P[at];
      const b = P[next];
      let nx = a.rz - a.lz;
      let nz = a.lx - a.rx;
      if (nx * ((a.lx + a.rx - b.lx - b.rx) / 2) + nz * ((a.lz + a.rz - b.lz - b.rz) / 2) < 0) {
        nx = -nx;
        nz = -nz;
      }
      const l = Math.hypot(nx, nz) || 1;
      const n = [nx / l, 0, nz / l];
      const colour = kind === 'kerb' ? MK_COLOURS.kerb : MK_COLOURS.skirt;
      const foot = kind === 'kerb' ? -0.02 : -0.3;
      const s0 = mkVert(out, a.lx, a.ly + foot, a.lz, n, colour, 0.5, vm);
      const s1 = mkVert(out, a.rx, a.ry + foot, a.rz, n, colour, 0.5, vm);
      const s2 = mkVert(out, a.rx, a.ry + h, a.rz, n, colour, 0.5, vm);
      const s3 = mkVert(out, a.lx, a.ly + h, a.lz, n, colour, 0.5, vm);
      mkWalkQuad(out, s0, s1, s2, s3, n);
    }
  }
  return (out.indices.length - tri0) / 3;
}

/** Quad wound to face n, skipping degenerate triangles. */
function mkWalkQuad(out, a, b, c, d, n) {
  for (const t of [[a, b, c], [a, c, d]]) {
    const p = out.positions;
    const ux = p[3 * t[1]] - p[3 * t[0]];
    const uy = p[3 * t[1] + 1] - p[3 * t[0] + 1];
    const uz = p[3 * t[1] + 2] - p[3 * t[0] + 2];
    const vx = p[3 * t[2]] - p[3 * t[0]];
    const vy = p[3 * t[2] + 1] - p[3 * t[0] + 1];
    const vz = p[3 * t[2] + 2] - p[3 * t[0] + 2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (Math.hypot(cx, cy, cz) < 1e-6) continue;
    mkTri(out, t[0], t[1], t[2], n);
  }
}

/** Colours of the water works (WP23): quay walls, bridge decks and piers, tunnel portals. */
const MK_WORKS = Object.freeze({
  quay: Object.freeze([0.46, 0.44, 0.4]),
  deck: Object.freeze([0.5, 0.5, 0.48]),
  pier: Object.freeze([0.44, 0.43, 0.41]),
  portal: Object.freeze([0.56, 0.55, 0.52]),
});

/**
 * A box of colour c: centre (cx, cz), unit axis (ux, uz) with half-length hu
 * along it and hv across, from height y0 to y1 (relative to the origin).
 */
function mkBox(out, cx, cz, ux, uz, hu, hv, y0, y1, c, vm) {
  const vx = -uz;
  const vz = ux;
  const P = [
    [cx - ux * hu - vx * hv, cz - uz * hu - vz * hv],
    [cx + ux * hu - vx * hv, cz + uz * hu - vz * hv],
    [cx + ux * hu + vx * hv, cz + uz * hu + vz * hv],
    [cx - ux * hu + vx * hv, cz - uz * hu + vz * hv],
  ];
  for (const [y, n] of [[y1, [0, 1, 0]], [y0, [0, -1, 0]]]) {
    const q = P.map((p) => mkVert(out, p[0], y, p[1], n, c, 0.5, vm));
    mkQuad(out, q[0], q[1], q[2], q[3], n);
  }
  for (let i = 0; i < 4; i++) {
    const a = P[i];
    const b = P[(i + 1) % 4];
    // Outward: away from the box's centre.
    let nx = b[1] - a[1];
    let nz = a[0] - b[0];
    if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    const l = Math.hypot(nx, nz) || 1;
    const n = [nx / l, 0, nz / l];
    // Walls carry the wall gain, as facades do (MK_WALL_GAIN).
    const cw = mkGain(c);
    const s0 = mkVert(out, a[0], y0, a[1], n, cw, 0.5, vm);
    const s1 = mkVert(out, b[0], y0, b[1], n, cw, 0.5, vm);
    const s2 = mkVert(out, b[0], y1, b[1], n, cw, 0.5, vm);
    const s3 = mkVert(out, a[0], y1, a[1], n, cw, 0.5, vm);
    mkQuad(out, s0, s1, s2, s3, n);
  }
}

/**
 * The water works of an open-world tile (open/tiles.js owTile's `water`)
 * into `out` (mkArrays, the building material): quay walls from the ground
 * down to dims.quayFoot, facing the water; bridge decks (top dims.deckTop
 * relative to the ground, under the street's ribbon, dims.deckDepth deep);
 * piers from the deck down below the water (dims.waterDepth + 1); tunnel
 * portals (pillars dims.portalPillar wide either side of the opening and a
 * lintel dims.portalLintel deep and high, dims.portalHeight overall).
 * heightAt(x, z) is the ground. Vertical faces carry MK_WALL_GAIN, as
 * facades do. Returns the triangles added.
 */
export function mkWaterWorksArrays(out, w, heightAt, opts, dims) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const D = dims || {};
  const quayFoot = typeof D.quayFoot === 'number' ? D.quayFoot : 3.5;
  const deckTop = typeof D.deckTop === 'number' ? D.deckTop : -0.03;
  const deckDepth = typeof D.deckDepth === 'number' ? D.deckDepth : 1;
  const waterDepth = typeof D.waterDepth === 'number' ? D.waterDepth : 2.5;
  const pH = typeof D.portalHeight === 'number' ? D.portalHeight : 4.5;
  const pP = typeof D.portalPillar === 'number' ? D.portalPillar : 0.8;
  const pL = typeof D.portalLintel === 'number' ? D.portalLintel : 1;
  const tri0 = out.indices.length;
  const wv = mkBandV(MK_ATLAS.bands.white);
  const vm = (wv[0] + wv[1]) / 2;
  if (!w) return 0;
  const q = w.quays || [];
  for (let k = 0; k + 5 < q.length; k += 6) {
    const y = heightAt((q[k] + q[k + 2]) / 2, (q[k + 1] + q[k + 3]) / 2);
    const n = [q[k + 4], 0, q[k + 5]];
    const c = mkGain(MK_WORKS.quay);
    const s0 = mkVert(out, q[k] - ox, y - quayFoot, q[k + 1] - oz, n, c, 0.5, vm);
    const s1 = mkVert(out, q[k + 2] - ox, y - quayFoot, q[k + 3] - oz, n, c, 0.5, vm);
    const s2 = mkVert(out, q[k + 2] - ox, y, q[k + 3] - oz, n, c, 0.5, vm);
    const s3 = mkVert(out, q[k] - ox, y, q[k + 1] - oz, n, c, 0.5, vm);
    mkWalkQuad(out, s0, s1, s2, s3, n);
  }
  for (const d of w.decks || []) {
    const pairs = mkPairs(d.left, d.right);
    if (pairs.length < 2) continue;
    const c = MK_WORKS.deck;
    const P = pairs.map((p) => {
      const yl = heightAt(p[0], p[1]);
      const yr = heightAt(p[3], p[4]);
      return { lx: p[0] - ox, lz: p[1] - oz, ly: yl, rx: p[3] - ox, rz: p[4] - oz, ry: yr };
    });
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i];
      const b = P[i + 1];
      for (const [dy, n] of [[deckTop, [0, 1, 0]], [deckTop - deckDepth, [0, -1, 0]]]) {
        const t0 = mkVert(out, a.lx, a.ly + dy, a.lz, n, c, 0.5, vm);
        const t1 = mkVert(out, a.rx, a.ry + dy, a.rz, n, c, 0.5, vm);
        const t2 = mkVert(out, b.rx, b.ry + dy, b.rz, n, c, 0.5, vm);
        const t3 = mkVert(out, b.lx, b.ly + dy, b.lz, n, c, 0.5, vm);
        mkWalkQuad(out, t0, t1, t2, t3, n);
      }
      for (const right of [false, true]) {
        const ax = right ? a.rx : a.lx;
        const az = right ? a.rz : a.lz;
        const ay = right ? a.ry : a.ly;
        const bx = right ? b.rx : b.lx;
        const bz = right ? b.rz : b.lz;
        const by = right ? b.ry : b.ly;
        let nx = ax - (right ? a.lx : a.rx);
        let nz = az - (right ? a.lz : a.rz);
        const l = Math.hypot(nx, nz) || 1;
        const n = [nx / l, 0, nz / l];
        const cw = mkGain(c);
        const s0 = mkVert(out, ax, ay + deckTop - deckDepth, az, n, cw, 0.5, vm);
        const s1 = mkVert(out, bx, by + deckTop - deckDepth, bz, n, cw, 0.5, vm);
        const s2 = mkVert(out, bx, by + deckTop, bz, n, cw, 0.5, vm);
        const s3 = mkVert(out, ax, ay + deckTop, az, n, cw, 0.5, vm);
        mkWalkQuad(out, s0, s1, s2, s3, n);
      }
    }
  }
  for (const p of w.piers || []) {
    const y = heightAt(p.x, p.z);
    mkBox(out, p.x - ox, p.z - oz, p.tx, p.tz, p.along / 2, p.across / 2, y - waterDepth - 1, y + deckTop - deckDepth, MK_WORKS.pier, vm);
  }
  for (const p of w.portals || []) {
    const y = heightAt(p.x, p.z);
    // Across the opening: (mx, mz); the frame stands from the mouth pL into the tunnel.
    const mx = -p.tz;
    const mz = p.tx;
    const cx = p.x - ox + (p.tx * pL) / 2;
    const cz = p.z - oz + (p.tz * pL) / 2;
    for (const side of [-1, 1]) {
      const off = p.hw + pP / 2;
      mkBox(out, cx + mx * off * side, cz + mz * off * side, p.tx, p.tz, pL / 2, pP / 2, y - 0.3, y + pH, MK_WORKS.portal, vm);
    }
    mkBox(out, cx, cz, p.tx, p.tz, pL / 2, p.hw, y + pH - pL, y + pH, MK_WORKS.portal, vm);
  }
  return (out.indices.length - tri0) / 3;
}
