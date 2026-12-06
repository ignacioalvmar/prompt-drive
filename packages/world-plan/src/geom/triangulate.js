// Triangulation of a polygon with holes (worlds-plan.md WP12, §4.7): the
// importer pre-triangulates building footprints so the browser needs no
// triangulator (three.js r144 in the engine exports no Shape / earcut).
//
// Ear clipping after joining each hole to the outline by a bridge (Eberly,
// "Triangulation by Ear Clipping", 2002). Rings are flat [x0, z0, ...] arrays
// in the engine frame; see polygon.js for the "up" orientation. Internally the
// math uses (X, Y) = (x, -z), where up-counter-clockwise is the usual
// counter-clockwise, so polyTriUp2 is the usual orientation test.
//
// Triangles come back counter-clockwise seen from above (they face +y), as
// indices into the vertices of the outer ring followed by those of each hole
// in order. The result is checked: every triangle has positive area and the
// areas add up exactly to the polygon's (outer minus holes), else ok: false.
//
// Its only import is polygon.js (polyTriUp2, polyAreaUp2), and its top-level
// names are prefixed `tri`, so it can join the one-scope browser bundle later.

import { polyTriUp2, polyAreaUp2 } from './polygon.js';

/** Largest vertex count (outer plus holes) attempted; ear clipping is O(n^3) at worst. */
export const TRI_MAX_VERTICES = 1500;

function triNode(i, x, z) {
  return { i, x, z, prev: null, next: null };
}

function triOrient(a, b, c) {
  return polyTriUp2(a.x, a.z, b.x, b.z, c.x, c.z);
}

function triSame(a, b) {
  return a.x === b.x && a.z === b.z;
}

// Circular list of a ring's vertices, oriented up-counter-clockwise when
// `ccw`, clockwise otherwise. Returns the first node.
function triRing(ring, base, ccw) {
  const n = ring.length >> 1;
  const area = polyAreaUp2(ring);
  const nodes = [];
  for (let k = 0; k < n; k++) nodes.push(triNode(base + k, ring[2 * k], ring[2 * k + 1]));
  if (area > 0 !== ccw) nodes.reverse();
  for (let k = 0; k < n; k++) {
    nodes[k].next = nodes[(k + 1) % n];
    nodes[k].prev = nodes[(k + n - 1) % n];
  }
  return nodes[0];
}

// In the (X, Y) = (x, -z) frame "right of M" is +x and "up" is -z.
function triInTriangle(a, b, c, p, inclusive) {
  const d1 = triOrient(a, b, p);
  const d2 = triOrient(b, c, p);
  const d3 = triOrient(c, a, p);
  if (inclusive) return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
  return (d1 > 0 && d2 > 0 && d3 > 0) || (d1 < 0 && d2 < 0 && d3 < 0);
}

// Does the segment from vertex `a` toward point `b` start inside the polygon
// (the outline runs counter-clockwise)?
function triLocallyInside(a, b) {
  const p = a.prev;
  const n = a.next;
  if (triOrient(p, a, n) >= 0) return triOrient(a, n, b) >= 0 && triOrient(a, b, p) >= 0;
  return triOrient(a, p, b) <= 0 || triOrient(a, b, n) <= 0;
}

// Join the hole whose list starts at `hole` (clockwise) to the outline list
// containing `outer` (counter-clockwise). Returns false if no bridge is found.
function triBridge(outer, hole) {
  // M: the hole vertex farthest along +x (ties: the one farthest "up", -z).
  let m = hole;
  let p = hole.next;
  while (p !== hole) {
    if (p.x > m.x || (p.x === m.x && p.z < m.z)) m = p;
    p = p.next;
  }
  const my = -m.z;
  // Nearest crossing of the ray M + t(+x) with an upward outline edge.
  let hit = null;
  let hitX = Infinity;
  p = outer;
  do {
    const q = p.next;
    const py = -p.z;
    const qy = -q.z;
    if (py <= my && qy >= my && qy !== py) {
      const x = p.x + ((my - py) * (q.x - p.x)) / (qy - py);
      if (x >= m.x && x < hitX) {
        hitX = x;
        hit = p;
      }
    }
    p = q;
  } while (p !== outer);
  if (!hit) return false;
  const q = hit.next;
  let best;
  if (hitX === hit.x && -hit.z === my) best = hit;
  else if (hitX === q.x && -q.z === my) best = q;
  else {
    best = hit.x > q.x ? hit : q;
    // A vertex inside triangle (M, I, P) may hide P; take the one seen at the
    // smallest angle from the ray (the closest on a tie).
    const ip = { x: hitX, z: m.z };
    const cand = best;
    let bestTan = Math.abs(-cand.z - my) / (cand.x - m.x || 1e-300);
    let bestDist = (cand.x - m.x) ** 2 + (cand.z - m.z) ** 2;
    p = outer;
    do {
      if (p !== cand && p.x >= m.x && triInTriangle(m, ip, cand, p, true) && triLocallyInside(p, m)) {
        const dx = p.x - m.x;
        const tan = dx > 0 ? Math.abs(-p.z - my) / dx : Infinity;
        const dist = dx * dx + (p.z - m.z) ** 2;
        if (tan < bestTan || (tan === bestTan && dist < bestDist)) {
          best = p;
          bestTan = tan;
          bestDist = dist;
        }
      }
      p = p.next;
    } while (p !== outer);
  }
  // Splice: best -> M -> (hole) -> M' -> best' -> best.next
  const m2 = triNode(m.i, m.x, m.z);
  const b2 = triNode(best.i, best.x, best.z);
  const bn = best.next;
  const mp = m.prev;
  best.next = m;
  m.prev = best;
  mp.next = m2;
  m2.prev = mp;
  m2.next = b2;
  b2.prev = m2;
  b2.next = bn;
  bn.prev = b2;
  return true;
}

function triIsEar(b, strict) {
  const a = b.prev;
  const c = b.next;
  if (triOrient(a, b, c) <= 0) return false;
  let p = c.next;
  while (p !== a) {
    if (!triSame(p, a) && !triSame(p, b) && !triSame(p, c) && triInTriangle(a, b, c, p, strict)) return false;
    p = p.next;
  }
  return true;
}

function triRemove(node) {
  node.prev.next = node.next;
  node.next.prev = node.prev;
}

/**
 * Triangulate `outer` with `holes` (flat rings, either orientation; holes
 * must lie inside the outer ring and not cross it or each other). Returns
 * `{ ok: true, tri }` with `tri` a flat list of vertex indices (three per
 * triangle, up-counter-clockwise), or `{ ok: false, reason }`.
 */
export function triangulatePolygon(outer, holes) {
  const hs = holes || [];
  let total = outer.length >> 1;
  for (const h of hs) total += h.length >> 1;
  if ((outer.length >> 1) < 3) return { ok: false, reason: 'too_few_points' };
  if (total > TRI_MAX_VERTICES) return { ok: false, reason: 'too_many_points' };
  const start = triRing(outer, 0, true);
  // Holes in order of decreasing max x, each bridged to the growing outline.
  let base = outer.length >> 1;
  const list = [];
  for (const h of hs) {
    if ((h.length >> 1) < 3) return { ok: false, reason: 'too_few_points' };
    let maxX = -Infinity;
    for (let k = 0; k < h.length; k += 2) maxX = Math.max(maxX, h[k]);
    list.push({ first: triRing(h, base, false), maxX, base });
    base += h.length >> 1;
  }
  list.sort((a, b) => b.maxX - a.maxX || a.base - b.base);
  for (const h of list) if (!triBridge(start, h.first)) return { ok: false, reason: 'no_bridge' };

  let count = 0;
  let p = start;
  do {
    count++;
    p = p.next;
  } while (p !== start);

  const tri = [];
  let ear = start;
  let stop = ear;
  let pass = 0;
  while (count > 2) {
    if (triIsEar(ear, pass === 0)) {
      tri.push(ear.prev.i, ear.i, ear.next.i);
      triRemove(ear);
      count--;
      ear = ear.next;
      stop = ear;
      pass = 0;
      continue;
    }
    ear = ear.next;
    if (ear !== stop) continue;
    // A full lap without an ear: relax the test, then drop a flat vertex.
    if (pass === 0) {
      pass = 1;
      continue;
    }
    let flat = null;
    let q = ear;
    do {
      if (triOrient(q.prev, q, q.next) === 0) {
        flat = q;
        break;
      }
      q = q.next;
    } while (q !== ear);
    if (!flat) return { ok: false, reason: 'no_ear' };
    ear = flat.next;
    triRemove(flat);
    count--;
    stop = ear;
    pass = 0;
  }

  // Check: positive triangles whose areas add up to the polygon's area.
  const pts = outer.slice();
  for (const h of hs) for (let k = 0; k < h.length; k++) pts.push(h[k]);
  let want = Math.abs(polyAreaUp2(outer));
  for (const h of hs) want -= Math.abs(polyAreaUp2(h));
  let got = 0;
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k];
    const b = tri[k + 1];
    const c = tri[k + 2];
    const s = polyTriUp2(pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1], pts[2 * c], pts[2 * c + 1]);
    if (s < 0) return { ok: false, reason: 'inverted' };
    got += s;
  }
  if (got !== want) return { ok: false, reason: 'area', got, want };
  // Zero-area triangles (from collinear vertices) add nothing: drop them.
  const out = [];
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k];
    const b = tri[k + 1];
    const c = tri[k + 2];
    if (polyTriUp2(pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1], pts[2 * c], pts[2 * c + 1]) > 0) out.push(a, b, c);
  }
  return { ok: true, tri: out };
}
