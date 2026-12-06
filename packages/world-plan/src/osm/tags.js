// How OSM tags become road and building attributes (worlds-plan.md §4.7, WP12).
//
// Every derived value carries its provenance:
//   explicit   read straight from a tag (`lanes:forward=2`, `width=7`, `maxspeed=50`);
//   derived    computed from other tags (`lanes=4` on a two-way road -> 2 + 2,
//              `maxspeed=DE:urban` -> 50, `building:levels=4` -> 12 m);
//   heuristic  a default for the road class (no tag at all).
// Lane counts and widths are clamped to the engine's limits
// (src/lanes/config.js LANE_LIMITS) and say so (`clamped`).
//
// Directional tags (`lanes:forward`, `maxspeed:backward`) are relative to the
// way. A way tagged `oneway=-1` is reversed at import, so its directional tags
// swap here (`flipped`). Everything returned is relative to the edge as stored.

/** Engine lane limits (src/lanes/config.js LANE_LIMITS). */
export const OSM_LANE_LIMITS = Object.freeze({ forward: [1, 5], backward: [0, 5], width: [2.4, 3.75] });

/**
 * Per-class defaults used when tags say nothing (heuristic). `routable`
 * classes may carry a planned route (§4.7: motorway ... living_street);
 * `service` is scenery only. `oneLanes`: lanes of a one-way road; a two-way
 * road gets 1 + 1. `laneW` in metres. `kmh`: speed limit, urban German
 * defaults (map worlds are towns); null means no general limit.
 */
export const OSM_CLASS_DEFAULTS = Object.freeze({
  motorway: Object.freeze({ routable: true, oneLanes: 2, laneW: 3.5, kmh: null }),
  motorway_link: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.5, kmh: 80 }),
  trunk: Object.freeze({ routable: true, oneLanes: 2, laneW: 3.5, kmh: 100 }),
  trunk_link: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.5, kmh: 60 }),
  primary: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.25, kmh: 50 }),
  primary_link: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.25, kmh: 50 }),
  secondary: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.25, kmh: 50 }),
  secondary_link: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.25, kmh: 50 }),
  tertiary: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.0, kmh: 50 }),
  tertiary_link: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.0, kmh: 50 }),
  unclassified: Object.freeze({ routable: true, oneLanes: 1, laneW: 3.0, kmh: 50 }),
  residential: Object.freeze({ routable: true, oneLanes: 1, laneW: 2.75, kmh: 50 }),
  living_street: Object.freeze({ routable: true, oneLanes: 1, laneW: 2.75, kmh: 7 }),
  service: Object.freeze({ routable: false, oneLanes: 1, laneW: 2.5, kmh: 20 }),
});

/** Motor-vehicle access values that keep a road off any route (§4.7). */
export const OSM_NO_ACCESS = Object.freeze(['no', 'private', 'agricultural', 'forestry', 'emergency', 'military']);

/**
 * Zone speed codes (`maxspeed=DE:urban`, `maxspeed:type=DE:zone30`).
 * `null` means no general limit. Unknown country prefixes fall back to the
 * same words.
 */
export const OSM_SPEED_ZONES = Object.freeze({
  urban: 50,
  rural: 100,
  motorway: null,
  trunk: 100,
  living_street: 7,
  bicycle_road: 30,
  walk: 7,
});

/** Metres per storey when only `building:levels` is known. */
export const OSM_STOREY_M = 3;

/** Node tags kept as network points (stored, not used by the engine yet). */
export const OSM_POINT_KINDS = Object.freeze(['traffic_signals', 'stop', 'give_way', 'mini_roundabout']);

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Road class of a way, or null if the importer does not keep it. */
export function osmRoadClass(tags) {
  if (!tags || tags.area === 'yes') return null;
  const h = tags.highway;
  return typeof h === 'string' && hasOwn(OSM_CLASS_DEFAULTS, h) ? h : null;
}

/** First number of a tag value ("2", "2;3", " 2 "), or null. */
function osmFirstNumber(v) {
  if (typeof v !== 'string') return null;
  const m = /^\s*(-?\d+(?:[.,]\d+)?)/.exec(v.split(';')[0]);
  return m ? Number(m[1].replace(',', '.')) : null;
}

function osmCount(v) {
  const n = osmFirstNumber(v);
  return n != null && Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * A length tag in metres: "12", "12.5 m", "12m", "40 ft", "40'", "12'6\"".
 * Returns null when it cannot be read.
 */
export function osmParseLength(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(',', '.');
  let m = /^(\d+(?:\.\d+)?)\s*(m|metres?|meters?)?$/.exec(s);
  if (m) return Number(m[1]);
  m = /^(\d+(?:\.\d+)?)\s*(ft|feet)$/.exec(s);
  if (m) return Number(m[1]) * 0.3048;
  m = /^(\d+)\s*'\s*(?:(\d+(?:\.\d+)?)\s*")?$/.exec(s);
  if (m) return Number(m[1]) * 0.3048 + (m[2] ? Number(m[2]) * 0.0254 : 0);
  return null;
}

/**
 * Travel direction: `dir` 1 (one way along the way), -1 (one way against it;
 * the importer reverses the way), 0 (both ways). `src` 'explicit' (an
 * `oneway` tag), 'implied' (roundabouts, motorways) or 'default'.
 */
export function osmOneway(tags) {
  const v = tags && typeof tags.oneway === 'string' ? tags.oneway.trim().toLowerCase() : null;
  if (v === 'yes' || v === 'true' || v === '1') return { dir: 1, src: 'explicit' };
  if (v === '-1' || v === 'reverse') return { dir: -1, src: 'explicit' };
  if (v === 'no' || v === 'false' || v === '0') return { dir: 0, src: 'explicit' };
  // `reversible` / `alternating` change with time: treat as two-way.
  if (v === 'reversible' || v === 'alternating') return { dir: 0, src: 'explicit' };
  if (tags && (tags.junction === 'roundabout' || tags.junction === 'circular')) return { dir: 1, src: 'implied' };
  if (tags && tags.highway === 'motorway') return { dir: 1, src: 'implied' };
  return { dir: 0, src: 'default' };
}

/**
 * Can a car be routed along this road? `reason` says why not: 'class'
 * (`service`) or 'access' (`access` / `vehicle` / `motor_vehicle` /
 * `motorcar` no, private, ...; the most specific tag wins).
 */
export function osmRoutable(tags, cls) {
  if (!OSM_CLASS_DEFAULTS[cls] || !OSM_CLASS_DEFAULTS[cls].routable) return { routable: false, reason: 'class' };
  for (const k of ['motorcar', 'motor_vehicle', 'vehicle', 'access']) {
    const v = tags && typeof tags[k] === 'string' ? tags[k].trim().toLowerCase() : null;
    if (v == null || v === '') continue;
    return OSM_NO_ACCESS.indexOf(v) >= 0 ? { routable: false, reason: 'access' } : { routable: true, reason: null };
  }
  return { routable: true, reason: null };
}

function osmClamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Lanes `{ f, b, src, clamped, total }` relative to the stored edge. `oneway`
 * is the final direction flag (1 or 0); `flipped` is true when the way was
 * reversed (`oneway=-1`), which swaps `lanes:forward` and `lanes:backward`.
 * `total` is the lane count before clamping (what a `width` tag spans).
 */
export function osmLanes(tags, cls, oneway, flipped) {
  const t = tags || {};
  let F = osmCount(t['lanes:forward']);
  let B = osmCount(t['lanes:backward']);
  if (flipped) [F, B] = [B, F];
  const T = osmCount(t.lanes);
  const W = osmCount(t['lanes:both_ways']) || 0;
  const def = OSM_CLASS_DEFAULTS[cls] || OSM_CLASS_DEFAULTS.residential;
  let f;
  let b;
  let src;
  if (oneway) {
    b = 0;
    if (F != null && F > 0) {
      f = F;
      src = 'explicit';
    } else if (T != null && T - (B || 0) - W > 0) {
      f = T - (B || 0) - W;
      src = B || W ? 'derived' : 'explicit';
    } else {
      f = def.oneLanes;
      src = 'heuristic';
    }
  } else if (F != null && B != null) {
    f = F;
    b = B;
    src = 'explicit';
  } else if (T != null && (F != null || B != null)) {
    f = F != null ? F : T - B - W;
    b = B != null ? B : T - F - W;
    src = 'derived';
  } else if (T != null) {
    const n = T - W;
    f = Math.ceil(n / 2);
    b = Math.floor(n / 2);
    src = 'derived';
  } else if (F != null || B != null) {
    f = F != null ? F : 1;
    b = B != null ? B : 1;
    src = 'derived';
  } else {
    f = 1;
    b = 1;
    src = 'heuristic';
  }
  const L = OSM_LANE_LIMITS;
  const f2 = osmClamp(f, L.forward[0], L.forward[1]);
  const b2 = oneway ? 0 : osmClamp(b, 1, L.backward[1]);
  return { f: f2, b: b2, src, clamped: f2 !== f || b2 !== b, total: Math.max(1, f + (oneway ? 0 : Math.max(b, 0))) };
}

/**
 * Lane width `{ dm, src, clamped }` (decimetres): `width` (the carriageway)
 * split over the lanes is explicit, `est_width` derived, else the class
 * default. Clamped to the engine's 2.4-3.75 m.
 */
export function osmLaneWidth(tags, cls, lanesTotal) {
  const t = tags || {};
  const def = OSM_CLASS_DEFAULTS[cls] || OSM_CLASS_DEFAULTS.residential;
  const n = lanesTotal > 0 ? lanesTotal : 1;
  let m = null;
  let src = 'heuristic';
  const w = osmParseLength(t.width);
  const e = osmParseLength(t.est_width);
  if (w != null && w > 0) {
    m = w / n;
    src = 'explicit';
  } else if (e != null && e > 0) {
    m = e / n;
    src = 'derived';
  } else m = def.laneW;
  const [lo, hi] = OSM_LANE_LIMITS.width;
  const c = osmClamp(m, lo, hi);
  return { dm: Math.round(c * 10), src, clamped: c !== m };
}

// One speed value -> { kmh, src } or null when unreadable. kmh null = no limit.
function osmSpeedValue(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (s === 'none') return { kmh: null, src: 'explicit' };
  if (s === 'walk') return { kmh: OSM_SPEED_ZONES.walk, src: 'derived' };
  let m = /^(\d+(?:\.\d+)?)\s*(km\/h|kmh|kph)?$/.exec(s);
  if (m) return { kmh: Math.round(Number(m[1])), src: 'explicit' };
  m = /^(\d+(?:\.\d+)?)\s*mph$/.exec(s);
  if (m) return { kmh: Math.round(Number(m[1]) * 1.609344), src: 'explicit' };
  // Zone codes: "DE:urban", "DE:zone30", "DE:zone:30", "AT:rural".
  m = /^[a-z]{2}:(.+)$/.exec(s);
  if (m) {
    const z = m[1];
    const zone = /^zone:?(\d+)$/.exec(z);
    if (zone) return { kmh: Number(zone[1]), src: 'derived' };
    if (hasOwn(OSM_SPEED_ZONES, z)) return { kmh: OSM_SPEED_ZONES[z], src: 'derived' };
  }
  return null;
}

/**
 * Speed limits `{ f, b, src }` in km/h relative to the stored edge (null: no
 * limit). `maxspeed:forward` / `:backward` win over `maxspeed`; with neither,
 * a zone tag (`maxspeed:type`, `source:maxspeed`, `zone:maxspeed`) is
 * derived; with nothing, the class default is heuristic.
 */
export function osmMaxspeed(tags, cls, flipped) {
  const t = tags || {};
  let fw = osmSpeedValue(t['maxspeed:forward']);
  let bw = osmSpeedValue(t['maxspeed:backward']);
  if (flipped) [fw, bw] = [bw, fw];
  let main = osmSpeedValue(t.maxspeed);
  if (!main && !fw && !bw) {
    for (const k of ['maxspeed:type', 'source:maxspeed', 'zone:maxspeed']) {
      const z = osmSpeedValue(t[k]);
      if (z) {
        main = { kmh: z.kmh, src: 'derived' };
        break;
      }
    }
  }
  if (!main && !fw && !bw) {
    const def = OSM_CLASS_DEFAULTS[cls] || OSM_CLASS_DEFAULTS.residential;
    return { f: def.kmh, b: def.kmh, src: 'heuristic' };
  }
  const f = fw || main;
  const b = bw || main;
  const srcs = [f, b].filter(Boolean).map((x) => x.src);
  const src = srcs.indexOf('derived') >= 0 ? 'derived' : 'explicit';
  const def = OSM_CLASS_DEFAULTS[cls] || OSM_CLASS_DEFAULTS.residential;
  return { f: f ? f.kmh : def.kmh, b: b ? b.kmh : def.kmh, src };
}

/** `layer` as an integer in -5..5 (0 when absent or unreadable). */
export function osmLayer(tags) {
  const n = osmFirstNumber(tags && tags.layer);
  return n != null && Number.isInteger(n) ? osmClamp(n, -5, 5) : 0;
}

function osmFlag(v) {
  return typeof v === 'string' && v !== 'no' && v !== '' && v !== 'false';
}

/** Is this way a bridge / a tunnel (any value except "no")? */
export function osmBridge(tags) {
  return osmFlag(tags && tags.bridge);
}
export function osmTunnel(tags) {
  return osmFlag(tags && tags.tunnel);
}

/**
 * Building height `{ dm, src, levels }`: `height` is explicit, `building:levels`
 * x 3 m derived, else `{ dm: null, src: null }` (the scenery kit picks one).
 */
export function osmHeight(tags) {
  const t = tags || {};
  const lv = osmFirstNumber(t['building:levels']);
  const levels = lv != null && lv >= 0 && lv <= 200 ? lv : null;
  const h = osmParseLength(t.height);
  if (h != null && h > 0 && h <= 1000) return { dm: Math.round(h * 10), src: 'explicit', levels };
  if (levels != null && levels > 0) return { dm: Math.round(levels * OSM_STOREY_M * 10), src: 'derived', levels };
  return { dm: null, src: null, levels };
}

/** Is this element a building (and not `building=no`)? */
export function osmIsBuilding(tags) {
  return !!tags && typeof tags.building === 'string' && tags.building !== 'no';
}

/**
 * Zone of a land-use area: `{ kind, tag }` with kind one of residential,
 * commercial, industrial, rural, forest, green, water, other; or null when the
 * element is no zone the importer keeps.
 */
export function osmZone(tags) {
  if (!tags) return null;
  const lu = tags.landuse;
  if (typeof lu === 'string') {
    const tag = 'landuse=' + lu;
    if (lu === 'residential') return { kind: 'residential', tag };
    if (lu === 'commercial' || lu === 'retail') return { kind: 'commercial', tag };
    if (lu === 'industrial') return { kind: 'industrial', tag };
    if (['farmland', 'farmyard', 'meadow', 'orchard', 'vineyard', 'allotments', 'greenhouse_horticulture', 'plant_nursery'].indexOf(lu) >= 0) {
      return { kind: 'rural', tag };
    }
    if (lu === 'forest') return { kind: 'forest', tag };
    if (['grass', 'village_green', 'recreation_ground', 'cemetery'].indexOf(lu) >= 0) return { kind: 'green', tag };
    if (lu === 'reservoir' || lu === 'basin') return { kind: 'water', tag };
    return { kind: 'other', tag };
  }
  if (tags.natural === 'water' || tags.waterway === 'riverbank') {
    return { kind: 'water', tag: tags.natural === 'water' ? 'natural=water' : 'waterway=riverbank' };
  }
  if (tags.natural === 'wood') return { kind: 'forest', tag: 'natural=wood' };
  if (tags.leisure === 'park' || tags.leisure === 'garden') return { kind: 'green', tag: 'leisure=' + tags.leisure };
  return null;
}

/** Network point kind of a node (traffic signals, stop, give way, mini roundabout), or null. */
export function osmPointKind(tags) {
  const h = tags && tags.highway;
  return typeof h === 'string' && OSM_POINT_KINDS.indexOf(h) >= 0 ? h : null;
}
