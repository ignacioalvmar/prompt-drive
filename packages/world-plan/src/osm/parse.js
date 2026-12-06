// Read an Overpass JSON response (the shape osm/query.js asks for) into id
// maps (worlds-plan.md WP12). Pure: takes the parsed object or its text.
//
// Elements may arrive in any order (`qt` sorts by quad tile) and the same
// element may come twice (a way can be both a road and an area): duplicates
// are merged field by field. Everything downstream iterates in id order, so
// the output of the importer does not depend on the response order.

function bad(message) {
  return { ok: false, code: 'bad_osm', message };
}

const isId = (v) => Number.isSafeInteger(v) && v > 0;
const isTags = (v) => v == null || (typeof v === 'object' && !Array.isArray(v));

function cleanTags(tags) {
  const out = {};
  if (!tags) return out;
  for (const k of Object.keys(tags)) if (typeof tags[k] === 'string') out[k] = tags[k];
  return out;
}

function geomOf(list) {
  if (!Array.isArray(list)) return null;
  return list.map((p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? { lat: p.lat, lon: p.lon } : null));
}

/**
 * Parse Overpass JSON. Returns `{ ok: true, osm }` with
 * `osm = { meta: { osmBase, generator, copyright }, nodes, ways, relations }`
 * (Maps keyed by id), or `{ ok: false, code: 'bad_osm', message }`.
 *   node:     { id, lat, lon, tags }
 *   way:      { id, nodes: [id] | null, geometry: [{lat, lon} | null] | null, tags }
 *   relation: { id, members: [{ type, ref, role, geometry }], tags }
 */
export function readOverpass(input) {
  let json = input;
  if (typeof input === 'string') {
    try {
      json = JSON.parse(input);
    } catch (e) {
      return bad('not JSON: ' + e.message);
    }
  }
  if (!json || typeof json !== 'object' || !Array.isArray(json.elements)) return bad('expected an object with an "elements" array');
  const osm3s = json.osm3s && typeof json.osm3s === 'object' ? json.osm3s : {};
  const meta = {
    osmBase: typeof osm3s.timestamp_osm_base === 'string' ? osm3s.timestamp_osm_base : null,
    generator: typeof json.generator === 'string' ? json.generator : null,
    copyright: typeof osm3s.copyright === 'string' ? osm3s.copyright : null,
  };
  const nodes = new Map();
  const ways = new Map();
  const relations = new Map();
  for (let k = 0; k < json.elements.length; k++) {
    const el = json.elements[k];
    const where = 'element ' + k;
    if (!el || typeof el !== 'object') return bad(where + ' is not an object');
    if (!isId(el.id)) return bad(where + ' has no positive integer id');
    if (!isTags(el.tags)) return bad(where + ' has bad tags');
    const tags = cleanTags(el.tags);
    if (el.type === 'node') {
      const has = Number.isFinite(el.lat) && Number.isFinite(el.lon);
      const prev = nodes.get(el.id);
      if (!has && !prev) return bad('node ' + el.id + ' has no lat / lon');
      nodes.set(el.id, {
        id: el.id,
        lat: has ? el.lat : prev.lat,
        lon: has ? el.lon : prev.lon,
        tags: Object.assign({}, prev ? prev.tags : {}, tags),
      });
    } else if (el.type === 'way') {
      if (el.nodes != null && !(Array.isArray(el.nodes) && el.nodes.every(isId))) return bad('way ' + el.id + ' has bad node ids');
      const prev = ways.get(el.id);
      ways.set(el.id, {
        id: el.id,
        nodes: el.nodes ? el.nodes.slice() : prev ? prev.nodes : null,
        geometry: geomOf(el.geometry) || (prev ? prev.geometry : null),
        tags: Object.assign({}, prev ? prev.tags : {}, tags),
      });
    } else if (el.type === 'relation') {
      if (!Array.isArray(el.members)) return bad('relation ' + el.id + ' has no members');
      const members = [];
      for (const m of el.members) {
        if (!m || !isId(m.ref) || ['node', 'way', 'relation'].indexOf(m.type) < 0) return bad('relation ' + el.id + ' has a bad member');
        const mem = { type: m.type, ref: m.ref, role: typeof m.role === 'string' ? m.role : '' };
        if (m.type === 'way') mem.geometry = geomOf(m.geometry);
        else if (m.type === 'node' && Number.isFinite(m.lat) && Number.isFinite(m.lon)) mem.geometry = [{ lat: m.lat, lon: m.lon }];
        else mem.geometry = null;
        members.push(mem);
      }
      const prev = relations.get(el.id);
      // Keep the copy with geometry when one has it.
      const keep = prev && prev.members.some((m) => m.geometry) && !members.some((m) => m.geometry) ? prev.members : members;
      relations.set(el.id, { id: el.id, members: keep, tags: Object.assign({}, prev ? prev.tags : {}, tags) });
    } else {
      return bad(where + ' has unknown type ' + JSON.stringify(el.type));
    }
  }
  return { ok: true, osm: { meta, nodes, ways, relations } };
}

/** Ids of a Map in ascending order. */
export function sortedIds(map) {
  return Array.from(map.keys()).sort((a, b) => a - b);
}
