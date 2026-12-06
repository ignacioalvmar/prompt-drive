// Water carved into a map world's terrain (WP23, route-mode half; worlds-plan
// Appendix AA.6).
//
// A map world draws its ground with the engine's own terrain (the `flat`
// profile, 50 m everywhere). To show the pack's water there, the terrain is
// lowered inside every water zone: the engine's heightmap answers its usual
// height less wcDepth(carve, x, z). The water surface lies WC_LIMITS.level
// below the ground, as in the open world (OW_LIMITS.waterDepth), and the map
// scenery draws it there. The bank is a slope: the ground starts down
// WC_LIMITS.bank metres outside the shore, meets the water line at the shore
// and reaches the floor (WC_LIMITS.floor below the ground) WC_LIMITS.bank
// metres inside it. The floor stays far above y = 0, so the engine's own
// water, sea walls and bridges stay off.
//
// The carve is one sparse raster (WC_LIMITS.cell cells in blocks of
// WC_BLOCK x WC_BLOCK, stored only near water): each cell holds its signed
// distance to the nearest shore (+ in the water), measured exactly within the
// bank's reach and clamped to it. A cell is in the water by its centre
// (even-odd over the zone's outer ring and holes, by scanlines). A depth
// between cell centres follows the bilinear signed distance. A pure function
// of the zones: no I/O, no imports (world.js bundles this file in one scope;
// names carry WC_ / wc).

/** Version of the carve's output for the same zones. */
export const WC_VERSION = 1;

/** Carve dimensions (m). */
export const WC_LIMITS = Object.freeze({
  /** Raster cell. */
  cell: 2,
  /** The bank's reach either side of the shore: the slope's half-width. */
  bank: 2.5,
  /** The floor's depth below the ground. */
  floor: 5,
  /** The water line's depth below the ground (OW_LIMITS.waterDepth). */
  level: 2.5,
});

/** Cells per block side of the sparse raster. */
const WC_BLOCK = 32;

/** Depth (m, >= 0) of the carve at signed distance s from the shore (+ in the water). */
export function wcProfile(s) {
  const d = WC_LIMITS.level + (s * (WC_LIMITS.floor - WC_LIMITS.level)) / WC_LIMITS.bank;
  return d <= 0 ? 0 : d >= WC_LIMITS.floor ? WC_LIMITS.floor : d;
}

/** Key of block (bi, bj). */
function wcKey(bi, bj) {
  return bi * 1048576 + bj;
}

/** Index of cell (i, j) in its block. */
function wcIn(i, j) {
  return (j - Math.floor(j / WC_BLOCK) * WC_BLOCK) * WC_BLOCK + (i - Math.floor(i / WC_BLOCK) * WC_BLOCK);
}

/** A sparse raster of signed shore distances: -reach wherever no block is stored. */
function wcRaster(reach) {
  const blocks = new Map();
  return {
    blocks,
    /** The block holding cell (i, j), created at -reach. */
    block(i, j) {
      const k = wcKey(Math.floor(i / WC_BLOCK), Math.floor(j / WC_BLOCK));
      let b = blocks.get(k);
      if (!b) {
        b = new Float32Array(WC_BLOCK * WC_BLOCK).fill(-reach);
        blocks.set(k, b);
      }
      return b;
    },
  };
}

/** Set every cell whose centre lies in the rings (even-odd, by scanlines) to +reach. */
function wcFill(ras, rings, box, c, reach, clip) {
  const xs = [];
  const j0 = Math.floor(Math.max(box.z0, clip.z0) / c);
  const j1 = Math.floor(Math.min(box.z1, clip.z1) / c);
  const ci0 = Math.floor(clip.x0 / c);
  const ci1 = Math.floor(clip.x1 / c);
  for (let j = j0; j <= j1; j++) {
    const z = (j + 0.5) * c;
    xs.length = 0;
    for (const r of rings) {
      const n = r.length / 2;
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const az = r[2 * k + 1];
        const bz = r[2 * i + 1];
        if (az > z === bz > z) continue;
        const ax = r[2 * k];
        xs.push(ax + ((z - az) * (r[2 * i] - ax)) / (bz - az));
      }
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(ci0, Math.ceil(xs[q] / c - 0.5));
      const i1 = Math.min(ci1, Math.floor(xs[q + 1] / c - 0.5));
      for (let i = i0; i <= i1; i++) ras.block(i, j)[wcIn(i, j)] = reach;
    }
  }
}

/**
 * Bring every cell within reach of a ring's segment to its signed distance
 * (+ inside). Each segment is walked in steps of a cell, visiting the cells
 * within reach of each step; cells outside the clip box are left alone.
 */
function wcShore(ras, rings, c, reach, clip) {
  const span = Math.ceil(reach / c) + 1;
  const ci0 = Math.floor(clip.x0 / c);
  const ci1 = Math.floor(clip.x1 / c);
  const cj0 = Math.floor(clip.z0 / c);
  const cj1 = Math.floor(clip.z1 / c);
  for (const ring of rings) {
    const n = ring.length / 2;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const ax = ring[2 * k];
      const az = ring[2 * k + 1];
      const dx = ring[2 * i] - ax;
      const dz = ring[2 * i + 1] - az;
      if (Math.max(ax, ax + dx) + reach < clip.x0 || Math.min(ax, ax + dx) - reach > clip.x1) continue;
      if (Math.max(az, az + dz) + reach < clip.z0 || Math.min(az, az + dz) - reach > clip.z1) continue;
      const ll = dx * dx + dz * dz;
      const steps = Math.max(1, Math.ceil(Math.sqrt(ll) / c));
      let lastI = null;
      let lastJ = null;
      for (let st = 0; st <= steps; st++) {
        const ci = Math.floor((ax + (dx * st) / steps) / c);
        const cj = Math.floor((az + (dz * st) / steps) / c);
        if (ci === lastI && cj === lastJ) continue;
        lastI = ci;
        lastJ = cj;
        for (let j = Math.max(cj0, cj - span); j <= Math.min(cj1, cj + span); j++) {
          const pz = (j + 0.5) * c;
          for (let ii = Math.max(ci0, ci - span); ii <= Math.min(ci1, ci + span); ii++) {
            const px = (ii + 0.5) * c;
            let t = ll > 0 ? ((px - ax) * dx + (pz - az) * dz) / ll : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = ax + t * dx - px;
            const ez = az + t * dz - pz;
            const d = Math.sqrt(ex * ex + ez * ez);
            if (d >= reach) continue;
            const blk = ras.block(ii, j);
            const q = wcIn(ii, j);
            const sv = blk[q];
            // The sign (in or out) stays; only the distance shrinks.
            if (sv > 0) {
              if (d < sv) blk[q] = d;
            } else if (-d > sv) blk[q] = -d;
          }
        }
      }
    }
  }
}

/**
 * The carve of a pack's water zones. `zones`: areas.json zones as the pack
 * stores them (rings in decimetres), or in metres with opts.metres. Returns
 * { version, cell, level, reach, blocks, box, zones: [{ id, box }], stats:
 * { zones, blocks, wetCells, km2 } }; zones of another kind are skipped.
 * Overlapping zones merge (the larger signed distance wins). Boxes are padded
 * by the bank. opts.clip { x0, z0, x1, z1 } (m) limits the carve to a box (a
 * river may run on for many kilometres past the pack's streets): outside it
 * nothing is carved, and the boxes are clipped to it.
 */
export function wcBuild(zones, opts) {
  const o = opts || {};
  const scale = o.metres ? 1 : 0.1;
  const c = WC_LIMITS.cell;
  const reach = WC_LIMITS.bank + c;
  const pad = WC_LIMITS.bank;
  const clip = o.clip || { x0: -Infinity, z0: -Infinity, x1: Infinity, z1: Infinity };
  const all = new Map();
  const list = [];
  let box = null;
  for (const z of zones || []) {
    if (!z || z.kind !== 'water' || !Array.isArray(z.outer) || z.outer.length < 6) continue;
    const rings = [z.outer]
      .concat(z.holes || [])
      .filter((r) => Array.isArray(r) && r.length >= 6)
      .map((r) => r.map((v) => v * scale));
    const zb = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
    for (let i = 0; i + 1 < rings[0].length; i += 2) {
      zb.x0 = Math.min(zb.x0, rings[0][i]);
      zb.x1 = Math.max(zb.x1, rings[0][i]);
      zb.z0 = Math.min(zb.z0, rings[0][i + 1]);
      zb.z1 = Math.max(zb.z1, rings[0][i + 1]);
    }
    if (zb.x1 + pad < clip.x0 || zb.x0 - pad > clip.x1 || zb.z1 + pad < clip.z0 || zb.z0 - pad > clip.z1) continue;
    const ras = wcRaster(reach);
    wcFill(ras, rings, zb, c, reach, clip);
    wcShore(ras, rings, c, reach, clip);
    for (const [k, b] of ras.blocks) {
      const a = all.get(k);
      if (!a) all.set(k, b);
      else for (let q = 0; q < b.length; q++) if (b[q] > a[q]) a[q] = b[q];
    }
    const pb = { x0: Math.max(clip.x0, zb.x0 - pad), z0: Math.max(clip.z0, zb.z0 - pad), x1: Math.min(clip.x1, zb.x1 + pad), z1: Math.min(clip.z1, zb.z1 + pad) };
    list.push({ id: z.id, box: pb });
    box = box ? { x0: Math.min(box.x0, pb.x0), z0: Math.min(box.z0, pb.z0), x1: Math.max(box.x1, pb.x1), z1: Math.max(box.z1, pb.z1) } : Object.assign({}, pb);
  }
  let wet = 0;
  for (const b of all.values()) for (let q = 0; q < b.length; q++) if (b[q] > 0) wet += 1;
  return {
    version: WC_VERSION,
    cell: c,
    level: WC_LIMITS.level,
    reach,
    blocks: all,
    box,
    zones: list,
    stats: { zones: list.length, blocks: all.size, wetCells: wet, km2: Math.round((wet * c * c) / 1000) / 1000 },
  };
}

/** Signed shore distance (m, + in the water) of cell (i, j), clamped to the reach. */
function wcCell(carve, i, j) {
  const b = carve.blocks.get(wcKey(Math.floor(i / WC_BLOCK), Math.floor(j / WC_BLOCK)));
  return b ? b[wcIn(i, j)] : -carve.reach;
}

/** Signed distance (m) to the nearest shore at world (x, z), + in the water, within ±reach. */
export function wcSigned(carve, x, z) {
  const reach = WC_LIMITS.bank + WC_LIMITS.cell;
  if (!carve || !carve.box) return -reach;
  const b = carve.box;
  if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return -reach;
  // Bilinear between cell centres.
  const c = carve.cell;
  const fx = x / c - 0.5;
  const fz = z / c - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const a = wcCell(carve, i, j) * (1 - tx) + wcCell(carve, i + 1, j) * tx;
  const d = wcCell(carve, i, j + 1) * (1 - tx) + wcCell(carve, i + 1, j + 1) * tx;
  return a * (1 - tz) + d * tz;
}

/** Depth (m, >= 0) the ground at world (x, z) is lowered by; 0 away from every water zone. */
export function wcDepth(carve, x, z) {
  return carve && carve.box ? wcProfile(wcSigned(carve, x, z)) : 0;
}

/**
 * True when the rectangle [x0, x1] x [z0, z1] (m) meets a stored block of the
 * raster: only there can the carve lower the ground. A quick test before
 * sampling wcDepth over a large area.
 */
export function wcTouches(carve, x0, z0, x1, z1) {
  if (!carve || !carve.box) return false;
  const b = carve.box;
  if (x1 < b.x0 || x0 > b.x1 || z1 < b.z0 || z0 > b.z1) return false;
  const span = WC_BLOCK * carve.cell;
  const i1 = Math.floor(x1 / span);
  const j1 = Math.floor(z1 / span);
  for (let i = Math.floor(x0 / span); i <= i1; i++) {
    for (let j = Math.floor(z0 / span); j <= j1; j++) if (carve.blocks.has(wcKey(i, j))) return true;
  }
  return false;
}

/** The water zones' boxes (m, padded by the bank): where the water surface may show. */
export function wcSurfaces(carve) {
  return carve && carve.zones ? carve.zones.map((r) => ({ id: r.id, x0: r.box.x0, z0: r.box.z0, x1: r.box.x1, z1: r.box.z1 })) : [];
}
