// OSM areas -> building footprints and land-use zones (worlds-plan.md §4.7,
// WP12).
//
// - Closed ways and `type=multipolygon` relations. A relation's member ways
//   are joined end to end into rings; each outer ring with the inner rings
//   inside it is one polygon (id `w<id>`, `r<id>`, or `r<id>:<k>` when a
//   relation has several outer rings). An element whose rings do not close is
//   dropped and counted.
// - Rings are integer decimetres in the engine frame, open (the first point is
//   not repeated), cleaned of repeated and collinear points and simplified
//   (Douglas-Peucker, AREA_RULES). Outer rings run counter-clockwise seen from
//   above (positive up-area, see geom/polygon.js), holes clockwise.
// - Buildings are pre-triangulated, holes included (geom/triangulate.js):
//   `tri` indexes the outer ring's points, then each hole's. Height comes from
//   `height` (explicit) or `building:levels` x 3 m (derived); otherwise it is
//   null and the scenery kit picks one.
// - Zones (land use, water, woods, parks) keep their rings only; slots and
//   ground use them for point-in-polygon tests.

import { osmIsBuilding, osmHeight, osmZone } from './tags.js';
import { sortedIds } from './parse.js';
import { polyAreaUp2, polyClean, polySimplifyRing, polyReverse, polyContains } from '../geom/polygon.js';
import { triangulatePolygon } from '../geom/triangulate.js';

/**
 * Simplification tolerance and smallest kept area, in decimetres and square
 * decimetres: buildings 0.2 m and 2 m2 (holes 1 m2), zones 1 m and 25 m2.
 */
export const AREA_RULES = Object.freeze({
  building: Object.freeze({ simplify: 2, minArea: 200, minHole: 100 }),
  zone: Object.freeze({ simplify: 10, minArea: 2500, minHole: 2500 }),
});

function bump(obj, key) {
  obj[key] = (obj[key] || 0) + 1;
}

// A polyline of [x, z, ...] from way-like geometry; null if a point is missing.
function lineOf(geometry, nodeIds, osm, toDm) {
  const out = [];
  if (geometry && geometry.length) {
    for (const p of geometry) {
      if (!p) return null;
      out.push(...toDm(p.lat, p.lon));
    }
    return out;
  }
  if (!nodeIds) return null;
  for (const id of nodeIds) {
    const n = osm.nodes.get(id);
    if (!n) return null;
    out.push(...toDm(n.lat, n.lon));
  }
  return out;
}

const sameEnd = (a, i, b, j) => a[i] === b[j] && a[i + 1] === b[j + 1];

// Join polylines into closed rings (open form); null if any does not close.
function joinRings(lines) {
  const left = lines.filter((l) => l.length >= 4).map((l) => l.slice());
  const rings = [];
  while (left.length) {
    const ring = left.shift();
    for (;;) {
      if (ring.length >= 8 && sameEnd(ring, 0, ring, ring.length - 2)) break;
      const e = ring.length - 2;
      let k = left.findIndex((l) => sameEnd(l, 0, ring, e));
      let seg;
      if (k >= 0) seg = left[k];
      else {
        k = left.findIndex((l) => sameEnd(l, l.length - 2, ring, e));
        if (k < 0) return null;
        seg = [];
        const l = left[k];
        for (let i = l.length - 2; i >= 0; i -= 2) seg.push(l[i], l[i + 1]);
      }
      left.splice(k, 1);
      for (let i = 2; i < seg.length; i++) ring.push(seg[i]);
    }
    ring.length -= 2;
    rings.push(ring);
  }
  return rings;
}

// Clean, simplify and orient a ring; null if it degenerates or is too small.
function shapeRing(ring, tol, minArea, outer) {
  let r = polyClean(ring);
  if (r.length < 6) return null;
  r = polyClean(polySimplifyRing(r, tol));
  if (r.length < 6) return null;
  const a2 = polyAreaUp2(r);
  if (Math.abs(a2) < 2 * minArea) return null;
  return a2 > 0 === outer ? r : polyReverse(r);
}

// Outer rings with the inner rings inside them: [{ outer, holes }].
function assemble(outers, inners) {
  const polys = outers.map((o) => ({ outer: o, holes: [], area: Math.abs(polyAreaUp2(o)) }));
  let orphans = 0;
  for (const h of inners) {
    let best = null;
    for (const p of polys) {
      if (polyContains(p.outer, h[0], h[1]) && (!best || p.area < best.area)) best = p;
    }
    if (best) best.holes.push(h);
    else orphans++;
  }
  return { polys, orphans };
}

/**
 * Build footprints and zones of a parsed response (osm/parse.js) with
 * `toDm(lat, lon) -> [x, z]` in integer decimetres. Returns
 * `{ areas: { buildings, zones }, report }`.
 */
export function buildAreas(osm, toDm) {
  const report = {
    buildings: 0,
    zones: 0,
    holes: 0,
    triangles: 0,
    height: { explicit: 0, derived: 0, none: 0 },
    dropped: {},
  };
  const buildings = [];
  const zones = [];

  // Each element -> raw rings { outers, inners } in decimetres, or a reason.
  const elements = [];
  for (const id of sortedIds(osm.ways)) {
    const w = osm.ways.get(id);
    const building = osmIsBuilding(w.tags);
    const zone = osmZone(w.tags);
    if (!building && !zone) continue;
    const line = lineOf(w.geometry, w.nodes, osm, toDm);
    let rings = null;
    let why = null;
    if (!line) why = 'missing_geometry';
    else if (line.length < 8 || !sameEnd(line, 0, line, line.length - 2)) why = 'open_ring';
    else rings = { outers: [line.slice(0, -2)], inners: [] };
    elements.push({ id: 'w' + id, tags: w.tags, building, zone, rings, why });
  }
  for (const id of sortedIds(osm.relations)) {
    const r = osm.relations.get(id);
    if (r.tags.type !== 'multipolygon') continue;
    const building = osmIsBuilding(r.tags);
    const zone = osmZone(r.tags);
    if (!building && !zone) continue;
    const outerLines = [];
    const innerLines = [];
    let why = null;
    for (const m of r.members) {
      if (m.type !== 'way') continue;
      const line = lineOf(m.geometry, null, osm, toDm);
      if (!line) {
        why = 'missing_geometry';
        break;
      }
      (m.role === 'inner' ? innerLines : outerLines).push(line);
    }
    let rings = null;
    if (!why) {
      const outers = joinRings(outerLines);
      const inners = joinRings(innerLines);
      if (!outers || !inners) why = 'open_ring';
      else if (!outers.length) why = 'no_outer';
      else rings = { outers, inners };
    }
    elements.push({ id: 'r' + id, tags: r.tags, building, zone, rings, why });
  }

  for (const el of elements) {
    if (!el.rings) {
      bump(report.dropped, el.why);
      continue;
    }
    for (const kind of ['building', 'zone']) {
      if (kind === 'building' ? !el.building : !el.zone) continue;
      const rule = AREA_RULES[kind];
      const outers = el.rings.outers.map((o) => shapeRing(o, rule.simplify, rule.minArea, true));
      const inners = el.rings.inners.map((h) => shapeRing(h, rule.simplify, rule.minHole, false)).filter(Boolean);
      const { polys, orphans } = assemble(outers.filter(Boolean), inners);
      if (orphans) report.dropped.orphan_inner = (report.dropped.orphan_inner || 0) + orphans;
      const small = outers.length - polys.length;
      if (small) report.dropped['small_' + kind] = (report.dropped['small_' + kind] || 0) + small;
      polys.forEach((p, k) => {
        const id = el.id + (polys.length > 1 ? ':' + k : '');
        if (kind === 'zone') {
          zones.push({ id, kind: el.zone.kind, tag: el.zone.tag, outer: p.outer, holes: p.holes });
          report.holes += p.holes.length;
          return;
        }
        const t = triangulatePolygon(p.outer, p.holes);
        if (!t.ok) {
          bump(report.dropped, 'triangulation_' + t.reason);
          return;
        }
        const h = osmHeight(el.tags);
        report.height[h.src || 'none']++;
        report.holes += p.holes.length;
        report.triangles += t.tri.length / 3;
        buildings.push({
          id,
          kind: el.tags.building,
          h: h.dm,
          hSrc: h.src,
          levels: h.levels,
          roof: typeof el.tags['roof:shape'] === 'string' ? el.tags['roof:shape'] : null,
          outer: p.outer,
          holes: p.holes,
          tri: t.tri,
        });
      });
    }
  }
  report.buildings = buildings.length;
  report.zones = zones.length;
  return { areas: { buildings, zones }, report };
}
