// OSM extract -> world model (worlds-plan.md §4.5, §4.7, WP12).
//
// `importOsm(overpassJson, opts)` parses the response, pins a local metric
// projection (WGS84 -> ENU, x east, z south) at `opts.origin` or the centre of
// the box, quantises every coordinate to integer decimetres, and builds the
// road network (osm/network.js) and the areas (osm/areas.js). The result is
// the in-memory form of a world pack (pack/pack.js writes and reads it). Pure
// and deterministic: the same response gives the same world whatever the
// element order.

import { readOverpass } from './parse.js';
import { checkBbox } from './query.js';
import { buildNetwork } from './network.js';
import { buildAreas } from './areas.js';
import { createProjection } from '../projection.js';
import { WORLD_ID_RE, WORLD_VERSION_RE } from '../pack/pack.js';

/** Bumped whenever the importer's output for the same input changes. */
export const WORLD_IMPORTER_VERSION = 1;

/** Where the data came from: an Overpass response or a hand-written test fixture. */
export const WORLD_SOURCES = Object.freeze(['overpass', 'fixture']);

function fail(code, message) {
  return { ok: false, code, message };
}

// Extent of all coordinates in the response, as a box.
function extentOf(osm) {
  let s = Infinity;
  let w = Infinity;
  let n = -Infinity;
  let e = -Infinity;
  const add = (lat, lon) => {
    if (lat < s) s = lat;
    if (lat > n) n = lat;
    if (lon < w) w = lon;
    if (lon > e) e = lon;
  };
  for (const node of osm.nodes.values()) add(node.lat, node.lon);
  for (const way of osm.ways.values()) for (const p of way.geometry || []) if (p) add(p.lat, p.lon);
  for (const rel of osm.relations.values()) {
    for (const m of rel.members) for (const p of m.geometry || []) if (p) add(p.lat, p.lon);
  }
  return Number.isFinite(s) ? { south: s, west: w, north: n, east: e } : null;
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;

/**
 * Import an Overpass response (object or text). Options:
 *   id, version  world id and version (required; WORLD_ID_RE, WORLD_VERSION_RE)
 *   source       'overpass' (default) or 'fixture'
 *   bbox         the query box { south, west, north, east } (default: the data's extent)
 *   origin       projection origin { lat, lon } (default: the box centre, to 1e-6 deg)
 *   query        the query text (stored in the manifest)
 * Returns `{ ok: true, world }` or `{ ok: false, code, message }` with code
 * `bad_options`, `bad_osm` or `empty`.
 */
export function importOsm(input, opts) {
  const o = opts || {};
  if (typeof o.id !== 'string' || !WORLD_ID_RE.test(o.id)) return fail('bad_options', 'id must match ' + WORLD_ID_RE);
  if (typeof o.version !== 'string' || !WORLD_VERSION_RE.test(o.version)) return fail('bad_options', 'version must match ' + WORLD_VERSION_RE);
  const source = o.source == null ? 'overpass' : o.source;
  if (WORLD_SOURCES.indexOf(source) < 0) return fail('bad_options', 'source must be one of ' + WORLD_SOURCES.join(', '));
  if (o.query != null && typeof o.query !== 'string') return fail('bad_options', 'query must be a string');
  const parsed = readOverpass(input);
  if (!parsed.ok) return parsed;
  const osm = parsed.osm;
  let bbox = o.bbox;
  if (bbox != null) {
    const bad = checkBbox(bbox);
    if (bad) return fail('bad_options', bad);
    bbox = { south: bbox.south, west: bbox.west, north: bbox.north, east: bbox.east };
  } else {
    bbox = extentOf(osm);
    if (!bbox) return fail('empty', 'the response holds no coordinates');
  }
  const origin = o.origin
    ? { lat: o.origin.lat, lon: o.origin.lon }
    : { lat: round6((bbox.south + bbox.north) / 2), lon: round6((bbox.west + bbox.east) / 2) };
  let proj;
  try {
    proj = createProjection(origin);
  } catch (e) {
    return fail('bad_options', e.message);
  }
  // Integer decimetres; `|| 0` turns -0 into 0 so JSON round trips are exact.
  const toDm = (lat, lon) => {
    const p = proj.toLocal(lat, lon);
    return [Math.round(p.x * 10) || 0, Math.round(p.z * 10) || 0];
  };
  const net = buildNetwork(osm, toDm);
  const are = buildAreas(osm, toDm);
  return {
    ok: true,
    world: {
      id: o.id,
      version: o.version,
      importer: WORLD_IMPORTER_VERSION,
      source: {
        kind: source,
        osmBase: osm.meta.osmBase,
        generator: osm.meta.generator,
        copyright: osm.meta.copyright,
        bbox,
        query: o.query == null ? null : o.query,
      },
      projection: { origin },
      network: net.network,
      areas: are.areas,
      report: { network: net.report, areas: are.report },
    },
  };
}
