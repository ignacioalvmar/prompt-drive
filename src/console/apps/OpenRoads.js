/**
 * The street network of an open world for the nav and map apps (worlds-plan
 * WP25). On an open world the engine's own road is an idle dummy far from
 * the car, so the apps draw the pack's streets around the car instead
 * (WorldRoads.openStreetsNear), each as a ribbon of its half-width, with its
 * divider and lane lines in the nav view. Names are prefixed `or`.
 *
 * Frames: a street's points run in its edge order; the right of a direction
 * (tx, tz) is (-tz, tx) (forward is (sin h, cos h)). Forward lanes lie right
 * of the divider in right-hand traffic and left of it in left-hand traffic.
 */

import { CONSOLE_COLORS } from '../config.js';

/** WorldRoads when it runs an open world, else null. */
export function orWorld() {
  try {
    const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
    return wr && typeof wr._open === 'function' && wr._open() && typeof wr.openStreetsNear === 'function' ? wr : null;
  } catch (_e) {
    return null;
  }
}

/** The open world's car report (WorldRoads.open().car), or null. */
export function orCar(wr) {
  try {
    const o = wr && wr.open ? wr.open() : null;
    return o && o.car ? o.car : null;
  } catch (_e) {
    return null;
  }
}

/** Traffic hand: -1 right-hand, 1 left-hand. */
function orHand(wr) {
  try {
    return wr && wr._hand ? wr._hand() : -1;
  } catch (_e) {
    return -1;
  }
}

/** Flat polyline `pts` moved `off` metres to the right of its direction (mitred, capped). */
function orOffset(pts, off) {
  const n = pts.length / 2;
  const out = new Array(pts.length);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    // The mean of the adjacent segments' right normals.
    let rx = 0;
    let rz = 0;
    let cnt = 0;
    for (const [p, q] of [[a, i], [i, b]]) {
      if (p === q) continue;
      cnt += 1;
      const dx = pts[2 * q] - pts[2 * p];
      const dz = pts[2 * q + 1] - pts[2 * p + 1];
      const l = Math.hypot(dx, dz) || 1;
      rx += -dz / l;
      rz += dx / l;
    }
    const l = Math.hypot(rx, rz) || 1;
    // Mitre at an inner point (1 / cos of half the turn), at most twice the offset.
    const half = cnt === 2 ? Math.min(2, 2 / l) : 1;
    out[2 * i] = pts[2 * i] + (rx / l) * off * half;
    out[2 * i + 1] = pts[2 * i + 1] + (rz / l) * off * half;
  }
  return out;
}

function orPath(ctx, pts, project, more) {
  if (!more) ctx.beginPath();
  for (let k = 0; k + 1 < pts.length; k += 2) {
    const p = project(pts[k], pts[k + 1]);
    if (k === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
}

/**
 * Draw `streets` (openStreetsNear's) with `project(x, z) -> [sx, sy]` at
 * `k` px per metre: 'nav' draws the shoulder, surface, edge lines, divider
 * and lane lines; 'map' only casing and surface (the map app uses the cached
 * orDrawMapLayer instead).
 */
export function orDrawStreets(ctx, streets, project, k, mode, wr) {
  const nav = mode === 'nav';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const passes = nav
    ? [{ extra: 1.4, color: CONSOLE_COLORS.navShoulder }, { extra: 0, color: CONSOLE_COLORS.navRoad }]
    : [{ extra: 0, casing: true, color: CONSOLE_COLORS.mapRoadCasing }, { extra: 0, color: CONSOLE_COLORS.mapRoad }];
  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    // One stroke per line width (half-pixel steps), not one per street.
    const groups = new Map();
    for (const s of streets) {
      const w = 2 * (s.hw + pass.extra) * k;
      const lw = Math.round((pass.casing ? Math.max(2, w) + Math.max(2, w * 0.18) : Math.max(nav ? 2 : 1.5, w)) * 2) / 2;
      let g = groups.get(lw);
      if (!g) groups.set(lw, (g = []));
      g.push(s);
    }
    for (const [lw, g] of groups) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (const s of g) orPath(ctx, s.pts, project, true);
      ctx.stroke();
    }
  }
  if (!nav) return;
  const side = orHand(wr) < 0 ? 1 : -1;
  const edge = { color: CONSOLE_COLORS.navEdgeLine, width: Math.max(1.5, 0.14 * k) };
  const lane = { color: CONSOLE_COLORS.navLaneLine, width: Math.max(1, 0.11 * k), dash: [1.8 * k, 2.6 * k] };
  const divider = { color: CONSOLE_COLORS.navDivider, width: Math.max(1.5, 0.15 * k) };
  const line = (pts, off, st) => {
    orPath(ctx, off ? orOffset(pts, off) : pts, project);
    ctx.strokeStyle = st.color;
    ctx.lineWidth = st.width;
    ctx.setLineDash(st.dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  for (const s of streets) {
    if (!s.marked) continue;
    line(s.pts, s.hw, edge);
    line(s.pts, -s.hw, edge);
    const total = s.lanesF + s.lanesB;
    if (total < 1) continue;
    const lw = (2 * s.hw) / total;
    if (s.dratio > -1) {
      // Two ways: the divider, then each way's own lane boundaries.
      const base = s.dratio * s.hw;
      line(s.pts, side * base, divider);
      for (let j = 1; j < s.lanesF; j++) line(s.pts, side * (base + j * lw), lane);
      for (let j = 1; j < s.lanesB; j++) line(s.pts, side * (base - j * lw), lane);
    } else {
      for (let j = 1; j < total; j++) line(s.pts, -s.hw + j * lw, lane);
    }
  }
}

/**
 * The map app's street layer: every street within `reach` metres of the car,
 * as world-space paths (one per line width) cached in `cache` and rebuilt
 * only when the car has moved a quarter of the reach or the zoom changed;
 * each frame strokes them through one transform, `view` = { x, z, sin, cos,
 * k, ax, ay } (the map's heading-up projection).
 */
export function orDrawMapLayer(ctx, cache, wr, view, reach) {
  if (typeof Path2D === 'undefined') return;
  const k = view.k;
  if (!cache.groups || cache.k !== k || Math.hypot(view.x - cache.x, view.z - cache.z) > reach * 0.25) {
    let streets = [];
    try { streets = wr.openStreetsNear(view.x, view.z, reach * 1.3); } catch (_e) {}
    const passes = [{ casing: true, color: CONSOLE_COLORS.mapRoadCasing }, { color: CONSOLE_COLORS.mapRoad }];
    cache.groups = passes.map((pass) => {
      const byW = new Map();
      for (const s of streets) {
        const w = 2 * s.hw * k;
        const lw = Math.round((pass.casing ? Math.max(2, w) + Math.max(2, w * 0.18) : Math.max(1.5, w)) * 2) / 2;
        let p = byW.get(lw);
        if (!p) byW.set(lw, (p = new Path2D()));
        for (let q = 0; q + 1 < s.pts.length; q += 2) {
          if (q === 0) p.moveTo(s.pts[q], s.pts[q + 1]);
          else p.lineTo(s.pts[q], s.pts[q + 1]);
        }
      }
      return { color: pass.color, paths: Array.from(byW) };
    });
    cache.x = view.x;
    cache.z = view.z;
    cache.k = k;
  }
  // World (x, z) -> screen: sx = ax - k (dx cos - dz sin), sy = ay - k (dx sin + dz cos).
  const a = -k * view.cos;
  const b = -k * view.sin;
  const c = k * view.sin;
  const d = -k * view.cos;
  ctx.save();
  ctx.transform(a, b, c, d, view.ax - a * view.x - c * view.z, view.ay - b * view.x - d * view.z);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const g of cache.groups) {
    ctx.strokeStyle = g.color;
    for (const [lw, p] of g.paths) {
      ctx.lineWidth = lw / k;
      ctx.stroke(p);
    }
  }
  ctx.restore();
}

/** The content route's line (flat [x, z, ...], routeView().line) as a highlight. */
export function orDrawRoute(ctx, line, project, width) {
  if (!line || line.length < 4) return;
  orPath(ctx, line, project);
  ctx.strokeStyle = 'rgba(64,224,208,0.85)';
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}
