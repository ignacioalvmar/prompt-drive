// Street kits for guided worlds (worlds-plan.md §4.9, WP8): what stands at the
// edge of the carriageway, outward, in each decoration zone.
//
// A kit is the cross-section the scenery layer sweeps along the road: a kerb,
// an optional verge, a sidewalk, and the apron, the strip beside the road the
// engine's terrain is held flat under (so the ground never pushes up through
// the pavement). Distances are metres outward from the carriageway edge (the
// node's half-width w); heights are metres above the road surface.
//
// Each decoration profile (deco.js) maps to one kit. `rural` has none: the
// engine's own verge stays. `motorway` has no kerb: it is the highway kit
// (hwkit.js, WP10), whose shoulders, median, mirrored carriageway, guardrails
// and noise walls are built there (`highway: true`).
//
// buildKerbArrays turns a run of road samples into vertex arrays (positions,
// normals, colours, indices) for one mesh. It is pure so Node tests can check
// the geometry against the engine's recurrence.
//
// This file is bundled into static/js/world.js as is: keep it free of imports.

/** Kerb stone: height above the road, top width, depth of the face below the road. */
export const KIT_KERB = Object.freeze({ height: 0.12, width: 0.15, footing: 0.1 });

export const KIT_LIMITS = Object.freeze({
  // Flat ground kept beyond the outer edge of the pavement (m).
  apronMargin: 0.6,
  // How far the outer face of the pavement reaches into the ground (m).
  skirt: 0.3,
});

// Linear vertex colours (the material multiplies them with the light).
const KIT_COLOURS = Object.freeze({
  kerb: Object.freeze([0.62, 0.62, 0.6]),
  paving: Object.freeze([0.42, 0.42, 0.4]),
  skirt: Object.freeze([0.3, 0.29, 0.27]),
});

export const KITS = Object.freeze({
  'street.urban': Object.freeze({
    label: 'Urban street: kerb, 2.2 m sidewalk',
    kerb: true, verge: 0, sidewalk: 2.2,
  }),
  'street.suburban': Object.freeze({
    label: 'Suburban street: kerb, 1 m verge, 1.6 m sidewalk',
    kerb: true, verge: 1.0, sidewalk: 1.6,
  }),
  industrial: Object.freeze({
    label: 'Industrial: kerb, 2 m sidewalk',
    kerb: true, verge: 0, sidewalk: 2.0,
  }),
  motorway: Object.freeze({
    label: 'Motorway: the highway kit (shoulders, median, mirrored carriageway, guardrails, noise walls, overpasses, gantries)',
    kerb: false, verge: 0, sidewalk: 0, highway: true,
  }),
});

/** Kit of each decoration profile (deco.js); null keeps the engine's verge. */
export const KIT_OF_PROFILE = Object.freeze({
  rural: null,
  motorway: 'motorway',
  suburban: 'street.suburban',
  urban: 'street.urban',
  industrial: 'industrial',
});

const kitCache = {};

/**
 * Kit of a decoration profile name (or of a profile object with a `name`):
 * a frozen { name, label, kerb, verge, sidewalk, highway, apron, faces }, or
 * null. The same object is returned for the same kit, so callers may compare
 * kits with ===. A highway kit's apron depends on the carriageway width
 * (highwayKitApron in hwkit.js); `apron` is 0 here.
 */
export function kitForProfile(profile) {
  const name = profile && typeof profile === 'object' ? profile.name : profile;
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(KIT_OF_PROFILE, name)) return null;
  const kitName = KIT_OF_PROFILE[name];
  if (!kitName) return null;
  if (!kitCache[kitName]) {
    const k = KITS[kitName];
    kitCache[kitName] = Object.freeze({
      name: kitName,
      label: k.label,
      kerb: k.kerb,
      verge: k.verge,
      sidewalk: k.sidewalk,
      highway: !!k.highway,
      apron: kitApron(k),
      faces: kitFaces(k),
    });
  }
  return kitCache[kitName];
}

/** Outer edge of the pavement, metres from the carriageway edge (0 without a kerb). */
export function kitOuter(kit) {
  if (!kit || !kit.kerb) return 0;
  return KIT_KERB.width + kit.verge + kit.sidewalk;
}

/**
 * Metres beyond the carriageway edge where the terrain is held at road level,
 * on top of the engine's own verge: the pavement plus a margin. 0 without a
 * kerb, so the engine's terrain is unchanged.
 */
export function kitApron(kit) {
  const outer = kitOuter(kit);
  return outer > 0 ? Math.round((outer + KIT_LIMITS.apronMargin) * 1000) / 1000 : 0;
}

/**
 * Faces of the cross-section: each { a: { d, y }, b: { d, y }, normal, colour }
 * with d outward from the carriageway edge and y above the road surface;
 * normal is 'up', 'in' (toward the road) or 'out'. Swept along the road, each
 * face becomes one strip of quads. Empty without a kerb.
 */
export function kitFaces(kit) {
  if (!kit || !kit.kerb) return [];
  const h = KIT_KERB.height;
  const kw = KIT_KERB.width;
  const foot = -KIT_KERB.footing;
  const s0 = kw + kit.verge;
  const s1 = s0 + kit.sidewalk;
  const faces = [
    { a: { d: 0, y: foot }, b: { d: 0, y: h }, normal: 'in', colour: KIT_COLOURS.kerb },
    { a: { d: 0, y: h }, b: { d: kw, y: h }, normal: 'up', colour: KIT_COLOURS.kerb },
  ];
  if (kit.verge > 0) {
    // The verge between kerb and sidewalk is the engine's ground, held flat.
    faces.push({ a: { d: kw, y: h }, b: { d: kw, y: foot }, normal: 'out', colour: KIT_COLOURS.kerb });
    faces.push({ a: { d: s0, y: foot }, b: { d: s0, y: h }, normal: 'in', colour: KIT_COLOURS.paving });
  }
  faces.push({ a: { d: s0, y: h }, b: { d: s1, y: h }, normal: 'up', colour: KIT_COLOURS.paving });
  faces.push({ a: { d: s1, y: h }, b: { d: s1, y: -KIT_LIMITS.skirt }, normal: 'out', colour: KIT_COLOURS.skirt });
  return Object.freeze(faces.map((f) => Object.freeze(f)));
}

/**
 * End caps of the cross-section: closed polygons { points: [{ d, y }, ...],
 * colour } that seal the solid where a kit starts or stops.
 */
export function kitCaps(kit) {
  if (!kit || !kit.kerb) return [];
  const h = KIT_KERB.height;
  const kw = KIT_KERB.width;
  const foot = -KIT_KERB.footing;
  const s0 = kw + kit.verge;
  const s1 = s0 + kit.sidewalk;
  const skirt = -KIT_LIMITS.skirt;
  if (kit.verge > 0) {
    return [
      { points: [{ d: 0, y: foot }, { d: kw, y: foot }, { d: kw, y: h }, { d: 0, y: h }], colour: KIT_COLOURS.kerb },
      { points: [{ d: s0, y: foot }, { d: s1, y: skirt }, { d: s1, y: h }, { d: s0, y: h }], colour: KIT_COLOURS.skirt },
    ];
  }
  return [
    { points: [{ d: 0, y: foot }, { d: s1, y: skirt }, { d: s1, y: h }, { d: 0, y: h }], colour: KIT_COLOURS.skirt },
  ];
}

// --- geometry -----------------------------------------------------------------

function kitPush3(arr, x, y, z) {
  arr.push(x, y, z);
}

/**
 * Vertex arrays for kerbs and sidewalks along one stretch of road.
 *
 * frames: road samples in order, each { x, y, z, nx, nz, w, kit }: the road
 *   centre (y the road surface), the unit normal to the driver's right, the
 *   carriageway half-width there, and the kit of the segment that starts at
 *   that sample (null: none). The last frame closes the stretch: its kit is
 *   the kit of whatever follows, so a run of one kit covers its frames and the
 *   next one. Optional gapL / gapR (WP16): the segment that starts at that
 *   sample has no kit on the driver's left / right (a side street's mouth).
 * opts: { originX, originZ, capStart, capEnd } — positions are relative to the
 *   origin; capStart / capEnd seal a run that touches the first / last frame
 *   (false when the neighbouring stretch continues the same kit). Either may
 *   be [left, right] to decide per side.
 *
 * Both sides of the road get the kit. Returns { positions, normals, colours,
 * indices, runs, strips, triangles } (plain arrays; the caller wraps them in
 * typed arrays), with every face wound counter-clockwise seen from its normal.
 * strips lists each swept face as { run, side, face, base, count }: vertices
 * base .. base+count-1, two per frame (the face's a then b point).
 */
export function buildKerbArrays(frames, opts) {
  const o = opts || {};
  const ox = o.originX || 0;
  const oz = o.originZ || 0;
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  const runs = [];
  const strips = [];
  const n = Array.isArray(frames) ? frames.length : 0;
  if (n < 2) return { positions, normals, colours, indices, runs, strips, triangles: 0 };

  // Runs: frames s .. e-1 share a kit and gaps; the run's geometry spans s .. e.
  const gapKey = (f) => (f.gapL ? 1 : 0) + (f.gapR ? 2 : 0);
  // Kit on one side of a frame's segment (null in a gap).
  const kitOn = (f, side) => (f && !(side < 0 ? f.gapL : f.gapR) ? f.kit || null : null);
  let s = 0;
  while (s < n - 1) {
    const kit = frames[s].kit || null;
    const gk = gapKey(frames[s]);
    let e = s + 1;
    while (e < n - 1 && (frames[e].kit || null) === kit && gapKey(frames[e]) === gk) e++;
    if (kit && kit.kerb && gk !== 3) runs.push({ kit, s, e, gapL: !!frames[s].gapL, gapR: !!frames[s].gapR });
    s = e;
  }
  const capOpt = (v, side) => (Array.isArray(v) ? v[side < 0 ? 0 : 1] !== false : v !== false);

  const sideOf = (f, side, d, y) => ({
    x: f.x - ox + side * f.nx * (f.w + d),
    y: f.y + y,
    z: f.z - oz + side * f.nz * (f.w + d),
  });
  const normalOf = (f, side, kind) => {
    if (kind === 'up') return [0, 1, 0];
    const sgn = kind === 'in' ? -side : side;
    return [sgn * f.nx, 0, sgn * f.nz];
  };

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    const faces = run.kit.faces || kitFaces(run.kit);
    for (const side of [-1, 1]) {
      if (side < 0 ? run.gapL : run.gapR) continue;
      for (let fi = 0; fi < faces.length; fi++) {
        const face = faces[fi];
        const base = positions.length / 3;
        strips.push({ run: r, side, face: fi, base, count: 2 * (run.e - run.s + 1) });
        for (let k = run.s; k <= run.e; k++) {
          const f = frames[k];
          const pa = sideOf(f, side, face.a.d, face.a.y);
          const pb = sideOf(f, side, face.b.d, face.b.y);
          const nn = normalOf(f, side, face.normal);
          kitPush3(positions, pa.x, pa.y, pa.z);
          kitPush3(positions, pb.x, pb.y, pb.z);
          kitPush3(normals, nn[0], nn[1], nn[2]);
          kitPush3(normals, nn[0], nn[1], nn[2]);
          kitPush3(colours, face.colour[0], face.colour[1], face.colour[2]);
          kitPush3(colours, face.colour[0], face.colour[1], face.colour[2]);
        }
        // Winding from the first quad: (A0, B0, A1) must face the normal.
        const flip = kitStripFlip(positions, normals, base);
        for (let k = 0; k < run.e - run.s; k++) {
          const a0 = base + 2 * k;
          const b0 = a0 + 1;
          const a1 = a0 + 2;
          const b1 = a0 + 3;
          if (flip) indices.push(a0, a1, b0, b0, a1, b1);
          else indices.push(a0, b0, a1, b0, b1, a1);
        }
      }
      // Sealed where this side's kit changes (a kit or a gap), and at the
      // stretch's ends unless the neighbour continues it.
      const capStart = run.s > 0 ? kitOn(frames[run.s - 1], side) !== run.kit : capOpt(o.capStart, side);
      const capEnd = run.e < n - 1 ? kitOn(frames[run.e], side) !== run.kit : capOpt(o.capEnd, side);
      if (capStart) kitCap(frames[run.s], run.kit, side, -1, sideOf, positions, normals, colours, indices);
      if (capEnd) kitCap(frames[run.e], run.kit, side, 1, sideOf, positions, normals, colours, indices);
    }
  }
  return { positions, normals, colours, indices, runs, strips, triangles: indices.length / 3 };
}

/** True when the first quad of the strip at `base` would face away from its normal. */
function kitStripFlip(positions, normals, base) {
  const p = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  const a0 = p(base);
  const b0 = p(base + 1);
  const a1 = p(base + 2);
  const u = [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]];
  const v = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]];
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const nn = [normals[3 * base], normals[3 * base + 1], normals[3 * base + 2]];
  return c[0] * nn[0] + c[1] * nn[1] + c[2] * nn[2] < 0;
}

/**
 * Cap of the cross-section at frame f, facing `dir` (-1 back along the road,
 * +1 forward). Forward is (nz, -nx) for a normal to the driver's right.
 */
function kitCap(f, kit, side, dir, sideOf, positions, normals, colours, indices) {
  const nx = dir * f.nz;
  const nz = -dir * f.nx;
  for (const cap of kitCaps(kit)) {
    const base = positions.length / 3;
    for (const pt of cap.points) {
      const q = sideOf(f, side, pt.d, pt.y);
      kitPush3(positions, q.x, q.y, q.z);
      kitPush3(normals, nx, 0, nz);
      kitPush3(colours, cap.colour[0], cap.colour[1], cap.colour[2]);
    }
    // Fan triangulation of the convex quad, wound to face (nx, 0, nz).
    const m = cap.points.length;
    const flip = kitFanFlip(positions, base, nx, nz);
    for (let k = 1; k < m - 1; k++) {
      if (flip) indices.push(base, base + k + 1, base + k);
      else indices.push(base, base + k, base + k + 1);
    }
  }
}

function kitFanFlip(positions, base, nx, nz) {
  const p = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
  const a = p(base);
  const b = p(base + 1);
  const c = p(base + 2);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cx = u[1] * v[2] - u[2] * v[1];
  const cz = u[0] * v[1] - u[1] * v[0];
  return cx * nx + cz * nz < 0;
}
