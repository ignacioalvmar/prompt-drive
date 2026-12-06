// World packs: write and read `worlds/<id>/<version>/` (worlds-plan.md §4.5,
// WP12). Pure: works on `{ fileName: text }` maps; the CLI (WP13) and the
// runtime loader (WP15) do the I/O.
//
// A pack holds
//   manifest.json  format, id, version, importer, source (query, box, OSM base
//                  timestamp), projection origin, licence, per-file SHA-256
//                  and byte size, and the import report (provenance counts);
//   network.json   vertices, edges, roundabouts, restrictions, points;
//   areas.json     building footprints (triangulated) and land-use zones;
//   LICENSE, NOTICE.md  the data licence and attribution (ODbL for OSM data).
// JSON files are canonical JSON (sorted keys, no whitespace) plus a newline.
// Coordinates are integer decimetres, and every point list is delta-encoded:
// [x0, z0, x1 - x0, z1 - z0, ...]. Names, refs, building kinds and roof shapes
// go through a per-file string table.
//
// A JSON file's hash is the SHA-256 of its canonical JSON, so reformatting a
// file does not break it but changing any value does; a text file's hash is
// over its text with CRLF read as LF. The pack's identity is the SHA-256 of the
// canonical manifest, which pins every file: a map pins a world by it.
// Reading fails closed: any missing file, bad hash, unknown format or bad
// content is an error, never a partial world.

import { pkSha256Hex, pkCanonicalJson, pkByteLength } from './hash.js';

export const WORLD_PACK_FORMAT = 'prompt-drive/world';
export const WORLD_PACK_FORMAT_VERSION = 1;
/** Largest file in a pack, in bytes (§4.5; 5 MiB until WP26 brought 10 × 10 km packs). */
export const WORLD_PACK_FILE_BUDGET = 16 * 1024 * 1024;
/** Files every pack carries besides manifest.json. */
export const WORLD_PACK_FILES = Object.freeze(['network.json', 'areas.json', 'LICENSE', 'NOTICE.md']);

/** World ids: lower-case, digits and dashes, like the content maps' ids. */
export const WORLD_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** World versions: like the content maps' versions ("2027.01", "2027.01.2"). */
export const WORLD_VERSION_RE = /^\d{4}\.\d{2}(\.\d+)?$/;

const PK_JSON = { 'network.json': true, 'areas.json': true };
const PK_SRC = ['explicit', 'derived', 'heuristic'];
const PK_ONEWAY_SRC = ['explicit', 'implied', 'default'];
const PK_VERTEX_KINDS = [null, 'roundabout', 'mini_roundabout'];

function pkFail(code, message, file) {
  return file ? { ok: false, code, file, message } : { ok: false, code, message };
}

/** [x0, z0, x1, z1, ...] -> [x0, z0, x1 - x0, z1 - z0, ...]. */
export function pkDelta(pts) {
  const out = new Array(pts.length);
  for (let k = 0; k < pts.length; k++) out[k] = k < 2 ? pts[k] : pts[k] - pts[k - 2];
  return out;
}

/** Inverse of pkDelta; null when the list is not integers in pairs. */
export function pkUndelta(arr) {
  if (!Array.isArray(arr) || arr.length % 2) return null;
  const out = new Array(arr.length);
  for (let k = 0; k < arr.length; k++) {
    if (!Number.isSafeInteger(arr[k])) return null;
    out[k] = k < 2 ? arr[k] : arr[k] + out[k - 2];
  }
  return out;
}

function pkStringTable(values) {
  const set = new Set();
  for (const v of values) if (typeof v === 'string') set.add(v);
  const strings = Array.from(set).sort();
  const index = new Map(strings.map((s, i) => [s, i]));
  return { strings, idx: (v) => (typeof v === 'string' ? index.get(v) : null) };
}

/** LICENSE and NOTICE.md texts for a world. */
export function worldLicenceTexts(world) {
  const s = world.source || {};
  if (s.kind === 'fixture') {
    return {
      LICENSE: 'Synthetic test data written for the Prompt Drive test suite.\nIt is not derived from OpenStreetMap. Same licence as Prompt Drive (MIT).\n',
      'NOTICE.md': '# ' + world.id + ' ' + world.version + '\n\nSynthetic test fixture (not OpenStreetMap data), imported by @hcis/world-plan importer v' + world.importer + '.\n',
    };
  }
  const b = s.bbox || {};
  return {
    LICENSE:
      'This world pack contains data from OpenStreetMap.\n' +
      '\n' +
      'Map data (c) OpenStreetMap contributors. It is made available under the\n' +
      'Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n' +
      'Any rights in individual contents of the database are licensed under the\n' +
      'Database Contents License: https://opendatacommons.org/licenses/dbcl/1-0/\n' +
      '\n' +
      'This pack is a derived database. Its producer offers it under the same\n' +
      'licence (ODbL 1.0, share-alike).\n',
    'NOTICE.md':
      '# ' + world.id + ' ' + world.version + '\n\n' +
      'Map data © OpenStreetMap contributors, available under the Open Database License (ODbL) 1.0.\n' +
      'See https://www.openstreetmap.org/copyright.\n\n' +
      '- Source: Overpass API response' + (s.osmBase ? ', OSM base ' + s.osmBase : '') + '\n' +
      '- Box (south, west, north, east): ' + [b.south, b.west, b.north, b.east].join(', ') + '\n' +
      '- Produced by @hcis/world-plan importer v' + world.importer + ': roads split into a network, small\n' +
      '  roundabouts collapsed, footprints simplified and triangulated, coordinates projected to a\n' +
      '  local metric frame at the origin in manifest.json and rounded to 0.1 m.\n',
  };
}

/**
 * Write a world (osm/import.js) as pack files. Returns
 * `{ ok: true, files: { name: text }, sha256 }` (sha256: the pack identity),
 * or `{ ok: false, code: 'too_large', file, message }`.
 */
export function encodeWorldPack(world) {
  const net = world.network;
  const ns = pkStringTable(net.edges.flatMap((e) => [e.name, e.ref]));
  const network = {
    strings: ns.strings,
    vertices: net.vertices,
    edges: net.edges.map((e) => Object.assign({}, e, { name: ns.idx(e.name), ref: ns.idx(e.ref), geom: pkDelta(e.geom) })),
    roundabouts: net.roundabouts,
    restrictions: net.restrictions,
    points: net.points,
  };
  const ar = world.areas;
  const as = pkStringTable(ar.buildings.flatMap((b) => [b.kind, b.roof]));
  const areas = {
    strings: as.strings,
    buildings: ar.buildings.map((b) =>
      Object.assign({}, b, { kind: as.idx(b.kind), roof: as.idx(b.roof), outer: pkDelta(b.outer), holes: b.holes.map(pkDelta) }),
    ),
    zones: ar.zones.map((z) => Object.assign({}, z, { outer: pkDelta(z.outer), holes: z.holes.map(pkDelta) })),
  };
  const texts = Object.assign(
    { 'network.json': pkCanonicalJson(network) + '\n', 'areas.json': pkCanonicalJson(areas) + '\n' },
    worldLicenceTexts(world),
  );
  const files = {};
  for (const name of WORLD_PACK_FILES) {
    const text = texts[name];
    const bytes = pkByteLength(text);
    if (bytes > WORLD_PACK_FILE_BUDGET) return pkFail('too_large', name + ' is ' + bytes + ' bytes, over the ' + WORLD_PACK_FILE_BUDGET + ' byte budget', name);
    files[name] = { sha256: pkHashText(name, text), bytes };
  }
  const manifest = {
    format: WORLD_PACK_FORMAT,
    format_version: WORLD_PACK_FORMAT_VERSION,
    id: world.id,
    version: world.version,
    importer: { name: '@hcis/world-plan', version: world.importer },
    source: world.source,
    projection: { origin: world.projection.origin, unit: 'dm', axes: 'x east, z south (north is -z), y up' },
    licence: world.source && world.source.kind === 'fixture'
      ? { id: 'MIT', attribution: null }
      : { id: 'ODbL-1.0', attribution: '© OpenStreetMap contributors' },
    files,
    report: world.report,
  };
  const out = Object.assign({ 'manifest.json': pkCanonicalJson(manifest) + '\n' }, texts);
  return { ok: true, files: out, sha256: pkSha256Hex(pkCanonicalJson(manifest)) };
}

// Hash of one pack file's text (canonical JSON for .json data, LF text
// otherwise); pre, if a string, is the LF text's SHA-256 computed already.
function pkHashText(name, text, pre) {
  if (PK_JSON[name]) return pkSha256Hex(pkCanonicalJson(JSON.parse(text)));
  return typeof pre === 'string' ? pre : pkSha256Hex(String(text).replace(/\r\n/g, '\n'));
}

/**
 * Hash of a parsed JSON pack file. The writer stores canonical JSON plus a
 * newline, so the stored text (less that newline) usually hashes to the
 * expected value as it is; equal hashes mean it is that canonical JSON, and
 * building it again is skipped (most of the time of a browser load). Any
 * other text is hashed as canonical JSON of its value, as before. pre, if a
 * string, is the SHA-256 of that text (less the newline) computed already.
 */
function pkHashJson(text, value, expect, pre) {
  const t = String(text);
  const body = t.endsWith('\n') ? t.slice(0, -1) : t;
  if (expect && body.length && body.indexOf('\r') < 0) {
    const fast = typeof pre === 'string' ? pre : pkSha256Hex(body);
    if (fast === expect) return fast;
  }
  return pkSha256Hex(pkCanonicalJson(value));
}

// --- Content checks (fail closed on any shape the writer never produces) ---

const pkIsInt = Number.isSafeInteger;
const pkIsStrOrNull = (v) => v === null || typeof v === 'string';
const pkIsIntOrNull = (v) => v === null || pkIsInt(v);
const pkIsBool = (v) => v === true || v === false;

function pkCheckNetwork(n) {
  if (!n || typeof n !== 'object') return 'network is not an object';
  for (const k of ['strings', 'vertices', 'edges', 'roundabouts', 'restrictions', 'points']) {
    if (!Array.isArray(n[k])) return 'network.' + k + ' is not a list';
  }
  if (!n.strings.every((s) => typeof s === 'string')) return 'network.strings holds a non-string';
  const vpos = new Map();
  for (const v of n.vertices) {
    if (!v || !pkIsInt(v.id) || v.id === 0 || !pkIsInt(v.x) || !pkIsInt(v.z) || PK_VERTEX_KINDS.indexOf(v.kind) < 0) return 'bad vertex ' + JSON.stringify(v);
    if (vpos.has(v.id)) return 'duplicate vertex ' + v.id;
    vpos.set(v.id, v);
  }
  const ids = new Set();
  const str = (i) => i === null || (pkIsInt(i) && i >= 0 && i < n.strings.length);
  for (const e of n.edges) {
    const where = 'edge ' + (e && e.id);
    if (!e || typeof e.id !== 'string' || !/^e\d+_\d+$/.test(e.id)) return 'bad edge id ' + JSON.stringify(e && e.id);
    if (ids.has(e.id)) return 'duplicate ' + where;
    ids.add(e.id);
    if (!vpos.has(e.from) || !vpos.has(e.to)) return where + ' joins an unknown vertex';
    if (!Array.isArray(e.ways) || !e.ways.length || !e.ways.every((w) => pkIsInt(w) && w > 0)) return where + ' has bad ways';
    if (typeof e.cls !== 'string' || !e.cls) return where + ' has no class';
    if (!pkIsBool(e.routable) || !pkIsBool(e.oneway) || !pkIsBool(e.bridge) || !pkIsBool(e.tunnel)) return where + ' has a bad flag';
    if (!pkIsBool(e.lanesClamped) || !pkIsBool(e.laneWClamped)) return where + ' has a bad clamp flag';
    if (!(e.noRoute === null || e.noRoute === 'class' || e.noRoute === 'access')) return where + ' has a bad noRoute';
    if (PK_ONEWAY_SRC.indexOf(e.onewaySrc) < 0) return where + ' has a bad onewaySrc';
    for (const k of ['lanesSrc', 'laneWSrc', 'vmaxSrc']) if (PK_SRC.indexOf(e[k]) < 0) return where + ' has a bad ' + k;
    if (!pkIsInt(e.lanesF) || e.lanesF < 1 || e.lanesF > 5 || !pkIsInt(e.lanesB) || e.lanesB < 0 || e.lanesB > 5) return where + ' has bad lanes';
    if (e.oneway ? e.lanesB !== 0 : e.lanesB < 1) return where + ' has lanes that disagree with oneway';
    if (!pkIsInt(e.laneW) || e.laneW < 24 || e.laneW > 38) return where + ' has a bad lane width';
    if (!pkIsIntOrNull(e.vmaxF) || !pkIsIntOrNull(e.vmaxB)) return where + ' has a bad speed limit';
    if (!str(e.name) || !str(e.ref)) return where + ' has a bad string index';
    if (!pkIsInt(e.layer) || e.layer < -5 || e.layer > 5) return where + ' has a bad layer';
    if (!(e.junction === null || e.junction === 'roundabout' || e.junction === 'circular')) return where + ' has a bad junction';
    const g = pkUndelta(e.geom);
    if (!g || g.length < 4) return where + ' has bad geometry';
    const a = vpos.get(e.from);
    const b = vpos.get(e.to);
    if (g[0] !== a.x || g[1] !== a.z || g[g.length - 2] !== b.x || g[g.length - 1] !== b.z) return where + ' does not end at its vertices';
  }
  for (const r of n.roundabouts) {
    if (!r || !pkIsInt(r.id) || !Array.isArray(r.ways) || !pkIsBool(r.collapsed) || !pkIsBool(r.closed)) return 'bad roundabout ' + JSON.stringify(r && r.id);
    if (r.collapsed && !vpos.has(r.vertex)) return 'roundabout ' + r.id + ' collapses to an unknown vertex';
  }
  for (const r of n.restrictions) {
    if (!r || !pkIsInt(r.id) || typeof r.type !== 'string' || !Array.isArray(r.from) || !Array.isArray(r.to) || !r.via) return 'bad restriction ' + JSON.stringify(r && r.id);
  }
  for (const p of n.points) {
    if (!p || !pkIsInt(p.node) || !pkIsInt(p.x) || !pkIsInt(p.z) || typeof p.kind !== 'string') return 'bad point ' + JSON.stringify(p && p.node);
  }
  return null;
}

function pkCheckRing(arr, min) {
  const r = pkUndelta(arr);
  return r && r.length >= 2 * min ? r : null;
}

function pkCheckAreas(a) {
  if (!a || typeof a !== 'object') return 'areas is not an object';
  for (const k of ['strings', 'buildings', 'zones']) if (!Array.isArray(a[k])) return 'areas.' + k + ' is not a list';
  if (!a.strings.every((s) => typeof s === 'string')) return 'areas.strings holds a non-string';
  const str = (i) => i === null || (pkIsInt(i) && i >= 0 && i < a.strings.length);
  const ids = new Set();
  for (const b of a.buildings) {
    const where = 'building ' + (b && b.id);
    if (!b || typeof b.id !== 'string' || ids.has('b' + b.id)) return 'bad or duplicate ' + where;
    ids.add('b' + b.id);
    if (!str(b.kind) || b.kind === null || !str(b.roof)) return where + ' has a bad string index';
    if (!pkIsIntOrNull(b.h) || !(b.hSrc === null || b.hSrc === 'explicit' || b.hSrc === 'derived')) return where + ' has a bad height';
    if (!(b.levels === null || (typeof b.levels === 'number' && isFinite(b.levels)))) return where + ' has bad levels';
    if (!pkCheckRing(b.outer, 3) || !Array.isArray(b.holes)) return where + ' has a bad outline';
    let count = b.outer.length >> 1;
    for (const h of b.holes) {
      if (!pkCheckRing(h, 3)) return where + ' has a bad hole';
      count += h.length >> 1;
    }
    if (!Array.isArray(b.tri) || !b.tri.length || b.tri.length % 3 || !b.tri.every((i) => pkIsInt(i) && i >= 0 && i < count)) return where + ' has bad triangles';
  }
  for (const z of a.zones) {
    const where = 'zone ' + (z && z.id);
    if (!z || typeof z.id !== 'string' || ids.has('z' + z.id)) return 'bad or duplicate ' + where;
    ids.add('z' + z.id);
    if (typeof z.kind !== 'string' || typeof z.tag !== 'string') return where + ' has a bad kind';
    if (!pkCheckRing(z.outer, 3) || !Array.isArray(z.holes) || !z.holes.every((h) => pkCheckRing(h, 3))) return where + ' has a bad outline';
  }
  return null;
}

/**
 * Read pack files `{ name: text }`. Options: `expect`, the pack identity a map
 * pins (manifest SHA-256); `hashes`, `{ name: hex }` SHA-256 of files' text
 * computed already (a JSON file's less its final newline, another's with LF
 * line ends; WP26: the browser's own digest). Returns `{ ok: true, world, sha256, extra }`
 * (`extra`: files the manifest does not list, ignored) or
 * `{ ok: false, code, file?, message }` with code `missing_file`, `bad_json`,
 * `bad_format`, `unsupported_version`, `hash_mismatch`, `pinned_mismatch` or
 * `bad_content`.
 */
export function decodeWorldPack(files, opts) {
  const f = files || {};
  if (typeof f['manifest.json'] !== 'string') return pkFail('missing_file', 'manifest.json is missing', 'manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(f['manifest.json']);
  } catch (e) {
    return pkFail('bad_json', 'manifest.json: ' + e.message, 'manifest.json');
  }
  if (!manifest || manifest.format !== WORLD_PACK_FORMAT) return pkFail('bad_format', 'manifest.json is not a ' + WORLD_PACK_FORMAT + ' manifest', 'manifest.json');
  if (manifest.format_version !== WORLD_PACK_FORMAT_VERSION) {
    return pkFail('unsupported_version', 'format_version ' + manifest.format_version + ' (this reader knows ' + WORLD_PACK_FORMAT_VERSION + ')', 'manifest.json');
  }
  if (typeof manifest.id !== 'string' || !WORLD_ID_RE.test(manifest.id) || typeof manifest.version !== 'string' || !WORLD_VERSION_RE.test(manifest.version)) {
    return pkFail('bad_format', 'manifest.json has a bad id or version', 'manifest.json');
  }
  const listed = manifest.files && typeof manifest.files === 'object' ? manifest.files : null;
  if (!listed || !WORLD_PACK_FILES.every((n) => listed[n] && typeof listed[n].sha256 === 'string')) {
    return pkFail('bad_format', 'manifest.json must list ' + WORLD_PACK_FILES.join(', ') + ' with their sha256', 'manifest.json');
  }
  if (!manifest.projection || !manifest.projection.origin || manifest.projection.unit !== 'dm') {
    return pkFail('bad_format', 'manifest.json has no projection origin in decimetres', 'manifest.json');
  }
  const sha256 = pkSha256Hex(pkCanonicalJson(manifest));
  if (opts && opts.expect != null && opts.expect !== sha256) {
    return pkFail('pinned_mismatch', 'pack is ' + sha256 + ', expected ' + opts.expect, 'manifest.json');
  }
  const parsed = {};
  const pre = (opts && opts.hashes) || {};
  for (const name of Object.keys(listed).sort()) {
    const text = f[name];
    if (typeof text !== 'string') return pkFail('missing_file', name + ' is missing', name);
    let hash;
    try {
      if (PK_JSON[name]) {
        parsed[name] = JSON.parse(text);
        hash = pkHashJson(text, parsed[name], listed[name].sha256, pre[name]);
      } else {
        hash = pkHashText(name, text, pre[name]);
      }
    } catch (e) {
      return pkFail('bad_json', name + ': ' + e.message, name);
    }
    if (hash !== listed[name].sha256) return pkFail('hash_mismatch', name + ' does not match its sha256 in manifest.json', name);
  }
  const n = parsed['network.json'];
  const a = parsed['areas.json'];
  const badN = pkCheckNetwork(n);
  if (badN) return pkFail('bad_content', badN, 'network.json');
  const badA = pkCheckAreas(a);
  if (badA) return pkFail('bad_content', badA, 'areas.json');
  const nstr = (i) => (i === null ? null : n.strings[i]);
  const astr = (i) => (i === null ? null : a.strings[i]);
  const world = {
    id: manifest.id,
    version: manifest.version,
    importer: manifest.importer ? manifest.importer.version : null,
    source: manifest.source,
    projection: { origin: manifest.projection.origin },
    network: {
      vertices: n.vertices,
      edges: n.edges.map((e) => Object.assign({}, e, { name: nstr(e.name), ref: nstr(e.ref), geom: pkUndelta(e.geom) })),
      roundabouts: n.roundabouts,
      restrictions: n.restrictions,
      points: n.points,
    },
    areas: {
      buildings: a.buildings.map((b) =>
        Object.assign({}, b, { kind: astr(b.kind), roof: astr(b.roof), outer: pkUndelta(b.outer), holes: b.holes.map(pkUndelta) }),
      ),
      zones: a.zones.map((z) => Object.assign({}, z, { outer: pkUndelta(z.outer), holes: z.holes.map(pkUndelta) })),
    },
    report: manifest.report,
  };
  const extra = Object.keys(f).filter((k) => k !== 'manifest.json' && !listed[k]).sort();
  return { ok: true, world, sha256, extra };
}
