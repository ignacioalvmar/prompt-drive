// The Overpass query a world pack is built from (worlds-plan.md §4.7, WP12).
//
// One bounding-box query returns, as Overpass JSON:
//   1. drivable highway ways with their node ids (`out body`): the topology;
//   2. every node of those ways, with tags (`>; out body`): the recursion is
//      not a query statement, so ways leaving the box keep all their nodes;
//   3. turn restriction relations on those ways (stored, not enforced);
//   4. buildings, land use, water, woods and parks, ways and multipolygon
//      relations, with inline geometry (`out geom`).
// The importer reads exactly this shape (osm/parse.js). The query text is
// stored in the pack manifest, so a pack says how it was made. Fetching is the
// CLI's job (WP13): nothing in src/ does I/O.

/** Highway values the importer keeps (§4.7): routable classes plus `service` (scenery). */
export const OSM_ROAD_CLASSES = Object.freeze([
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
  'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified',
  'residential', 'living_street', 'service',
]);

/**
 * Largest box side a query may ask for, in degrees: about 17 km of latitude,
 * enough for a 10 km side of longitude up to 60° north or south (WP26).
 */
export const OSM_BBOX_MAX_DEG = 0.15;

/**
 * Check a box `{ south, west, north, east }` in degrees. Returns null when
 * valid, else a message.
 */
export function checkBbox(bbox) {
  if (!bbox || typeof bbox !== 'object') return 'bbox must be { south, west, north, east }';
  const { south, west, north, east } = bbox;
  for (const [k, v] of [['south', south], ['west', west], ['north', north], ['east', east]]) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'bbox.' + k + ' must be a finite number';
  }
  if (south < -89 || north > 89) return 'bbox latitudes must be within +-89';
  if (west < -180 || east > 180) return 'bbox longitudes must be within +-180';
  if (!(north > south) || !(east > west)) return 'bbox needs north > south and east > west';
  if (north - south > OSM_BBOX_MAX_DEG || east - west > OSM_BBOX_MAX_DEG) {
    return 'bbox sides must be at most ' + OSM_BBOX_MAX_DEG + ' degrees';
  }
  return null;
}

function fmt(v) {
  // Seven decimals is OSM's own precision (about 1 cm).
  return (Math.round(v * 1e7) / 1e7).toFixed(7).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Overpass QL text for `bbox`. Options: `timeout` in seconds (default 180).
 * Throws on a bad box.
 */
export function overpassQuery(bbox, opts) {
  const bad = checkBbox(bbox);
  if (bad) throw new Error('overpassQuery: ' + bad);
  const timeout = opts && Number.isInteger(opts.timeout) && opts.timeout > 0 ? opts.timeout : 180;
  const box = [bbox.south, bbox.west, bbox.north, bbox.east].map(fmt).join(',');
  const roads = OSM_ROAD_CLASSES.join('|');
  return [
    `[out:json][timeout:${timeout}][bbox:${box}];`,
    `way["highway"~"^(${roads})$"]["area"!="yes"]->.roads;`,
    '.roads out body qt;',
    '.roads >;',
    'out body qt;',
    'rel(bw.roads)["type"="restriction"];',
    'out body qt;',
    '(',
    '  way["building"];',
    '  rel["building"]["type"="multipolygon"];',
    '  way["landuse"];',
    '  rel["landuse"]["type"="multipolygon"];',
    '  way["natural"~"^(water|wood)$"];',
    '  rel["natural"~"^(water|wood)$"]["type"="multipolygon"];',
    '  way["waterway"="riverbank"];',
    '  way["leisure"~"^(park|garden)$"];',
    '  rel["leisure"~"^(park|garden)$"]["type"="multipolygon"];',
    ');',
    'out geom qt;',
  ].join('\n');
}
