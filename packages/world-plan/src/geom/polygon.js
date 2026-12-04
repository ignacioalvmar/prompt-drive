// Planar polygon helpers on flat coordinate arrays (worlds-plan.md WP12).
//
// A ring is an open flat array [x0, z0, x1, z1, ...] in the engine frame
// (x east, z south), usually integer decimetres. "Up" orientation is
// counter-clockwise seen from above (three.js +y), which is counter-clockwise
// on a north-up map: outer rings have a positive up-area, holes a negative
// one, and a triangle with positive up-area faces +y.
//
// No imports and distinct top-level names (`poly*`), so the file can join the
// browser bundle later.

/**
 * Twice the signed up-area of a ring: + counter-clockwise seen from above.
 * Exact for integer coordinates of up to about 1e7.
 */
export function polyAreaUp2(ring) {
  const n = ring.length >> 1;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    s += ring[2 * i + 1] * ring[2 * j] - ring[2 * i] * ring[2 * j + 1];
  }
  return s;
}

/** Twice the up-area of triangle (a, b, c) given as coordinates. */
export function polyTriUp2(ax, az, bx, bz, cx, cz) {
  return (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
}

/** The ring with its vertex order reversed (same start vertex). */
export function polyReverse(ring) {
  const n = ring.length >> 1;
  const out = new Array(ring.length);
  out[0] = ring[0];
  out[1] = ring[1];
  for (let i = 1; i < n; i++) {
    out[2 * i] = ring[2 * (n - i)];
    out[2 * i + 1] = ring[2 * (n - i) + 1];
  }
  return out;
}

/**
 * Drop repeated points (including a closing copy of the first point) and
 * points on a straight line between their neighbours. Returns a new ring,
 * possibly with fewer than three points.
 */
export function polyClean(ring) {
  let pts = [];
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const x = ring[2 * i];
    const z = ring[2 * i + 1];
    const m = pts.length;
    if (m && pts[m - 2] === x && pts[m - 1] === z) continue;
    pts.push(x, z);
  }
  while (pts.length >= 4 && pts[0] === pts[pts.length - 2] && pts[1] === pts[pts.length - 1]) pts.length -= 2;
  // Remove collinear points until none is left (each pass may expose more).
  let changed = true;
  while (changed && pts.length >= 6) {
    changed = false;
    const k = pts.length >> 1;
    const keep = [];
    for (let i = 0; i < k; i++) {
      const p = (i + k - 1) % k;
      const q = (i + 1) % k;
      const cross = polyTriUp2(pts[2 * p], pts[2 * p + 1], pts[2 * i], pts[2 * i + 1], pts[2 * q], pts[2 * q + 1]);
      if (cross === 0 && !changed) {
        changed = true;
        continue;
      }
      keep.push(pts[2 * i], pts[2 * i + 1]);
    }
    pts = keep;
  }
  return pts;
}

function polySegDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = ax + t * dx - px;
  const ez = az + t * dz - pz;
  return ex * ex + ez * ez;
}

function polyDp(ring, i0, i1, tol2, keep) {
  // Douglas-Peucker between ring vertices i0 and i1 (i1 may wrap past the end).
  const n = ring.length >> 1;
  let best = -1;
  let bestD = tol2;
  const ax = ring[2 * (i0 % n)];
  const az = ring[2 * (i0 % n) + 1];
  const bx = ring[2 * (i1 % n)];
  const bz = ring[2 * (i1 % n) + 1];
  for (let i = i0 + 1; i < i1; i++) {
    const k = i % n;
    const d = polySegDist2(ring[2 * k], ring[2 * k + 1], ax, az, bx, bz);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return;
  keep[best % n] = 1;
  polyDp(ring, i0, best, tol2, keep);
  polyDp(ring, best, i1, tol2, keep);
}

/**
 * Douglas-Peucker simplification of a closed ring: no dropped vertex lies
 * farther than `tol` from the simplified outline. Vertex 0 and the vertex
 * farthest from it are always kept, so the result is deterministic.
 */
export function polySimplifyRing(ring, tol) {
  const n = ring.length >> 1;
  if (n <= 3 || !(tol > 0)) return ring.slice();
  let far = 0;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const dx = ring[2 * i] - ring[0];
    const dz = ring[2 * i + 1] - ring[1];
    const d = dx * dx + dz * dz;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[far] = 1;
  const tol2 = tol * tol;
  polyDp(ring, 0, far, tol2, keep);
  polyDp(ring, far, n, tol2, keep);
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(ring[2 * i], ring[2 * i + 1]);
  return out;
}

/** Is (x, z) inside the ring (even-odd rule)? Points on the outline may go either way. */
export function polyContains(ring, x, z) {
  const n = ring.length >> 1;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[2 * i];
    const zi = ring[2 * i + 1];
    const xj = ring[2 * j];
    const zj = ring[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
