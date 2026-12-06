/**
 * World registry: the kinds of world, which of them this build can load, and
 * how a world config resolves into what the engine needs (a steer table, an
 * optional pose for node 0 and a saved-progress suffix).
 *
 * A world config is plain JSON, so it can live in localStorage and travel over
 * the integration API later (worlds-plan.md §4.4):
 *
 *   { kind: 'rural' }                                   native generator
 *   { kind: 'test', test: 'basic' }                     built-in steer table
 *   { kind: 'test', segments: [[40, 0], [3, -1.13]] }   custom steer table
 *
 * Test worlds may add `pose: { x, z, a }` for node 0. The string form used by
 * `?world=` is 'rural', 'test:basic' or 'test:seg:40x0,3x-1.13'.
 *
 * Steer tables are run-length segments [count, bT]. T[k] creates node k + 1;
 * bT > 0 turns left and turns the heading by bT * 0.463 rad per 10 m node.
 * Beyond the table the steer is 0: the road must never end (the loader keeps
 * 2,000 nodes ahead of the car), so every table ends in an endless straight
 * run-out.
 *
 * A world may also stamp its own lanes (seam S3): `lanes` is a run-length
 * table [count, { forward, backward, width, vmax }] over node indices (see
 * packages/world-plan/src/stamps.js). Such a world controls the lane layout
 * and speed limit of every node, and the LaneRoads intent has no effect on
 * it. Custom tables take `lanes` next to `segments`; in the string form it
 * follows the steer table: 'test:seg:90x0,3x-1.13;lanes:60x1+1,120x2+2w3.2v25'
 * (<count>x<forward>+<backward>, then optional w<width m> and v<vmax m/s>).
 * Built-in tables carry their own lanes or none.
 *
 * A world may also decorate its own roadside (seam S5): `deco` is a run-length
 * table [count, profile] over node indices, profile one of DECO_PROFILES
 * (packages/world-plan/src/deco.js): 'rural' keeps the engine's walls, signs
 * and vegetation; 'urban', 'suburban', 'industrial' and 'motorway' remove the
 * engine's walls and warning signs and clear grass and trees to a distance
 * from the road. In the string form it follows the steer table (and lanes):
 * 'test:seg:300x0;deco:100xrural,200xurban'.
 *
 * Every guided kind also brings its own terrain profile (seam S4): the
 * engine builds the heightmap from it instead of the scene's topography.
 *
 * A synthetic kind lays out an endless road from the scene seed instead of a
 * table (worlds-plan.md §4.10): { kind: 'highway' }, { kind: 'suburban' } or
 * { kind: 'urban' }, string form 'highway', 'suburban' or 'urban'. Its
 * steers come from packages/world-plan/src/synth/highway.js, suburban.js or
 * urban.js through corridor/steer.js; the facade builds them once the engine
 * names the seed. It brings its own lanes and decoration (HIGHWAY_LANES and
 * HIGHWAY_DECO, SUBURBAN_*, URBAN_*) and takes no table, lanes, deco or pose.
 * A suburban world also plans its houses and cul-de-sacs from the seed
 * (packages/world-plan/src/suburb/plan.js, WP18), an urban world its street
 * wall and cross streets (urban/plan.js, WP19).
 *
 * Every guided world drives on one side of the road (its traffic hand,
 * worlds-plan.md WP11): `hand: 'left'` (the default: left-hand traffic, the
 * engine's own) or `hand: 'right'` (right-hand traffic: the ego, the
 * autopilot, traffic, the markings and the highway kit are mirrored). In the
 * string form it follows everything else: 'highway;hand:right',
 * 'suburban;hand:right', 'urban;hand:right',
 * 'test:lanes;hand:right', 'test:seg:300x0;lanes:300x2+1;hand:right'. The
 * rural road is left-hand traffic; a map world will bring its own hand.
 *
 * A map world names a pinned route through an OpenStreetMap pack,
 * '<mapId>@<version>' like the content maps under maps/<mapId>/<version>/:
 * { kind: 'map', map: 'ingolstadt-01@2026.12' }, string form
 * 'map:ingolstadt-01@2026.12' (`?map=ingolstadt-01@2026.12`). Only maps in
 * WORLD_MAPS load; another well-formed name answers unknown_map. A map world
 * takes no table, lanes, deco, pose or hand: its corridor.json brings them,
 * and the loader (loader.js) fetches it and checks it against the pins below
 * before the engine builds any road (worlds-plan.md WP15).
 *
 * One more map is not pinned: 'draft' (`map:draft`, `?map=draft`), the draft
 * route the world viewer (world-viewer.html) stores in this browser
 * (packages/world-plan/src/chain/draft.js). The facade registers it at boot
 * (setWorldDraftPin); without one, `map:draft` answers no_draft. Its id
 * names its corridor ('map:draft-<12 hex>'), so drafts never share progress.
 *
 * An open world (worlds-plan.md WP20, Appendix X) drives every street of a
 * pinned OpenStreetMap pack, not one route: { kind: 'open', pack:
 * 'ingolstadt-01@2026.12' }, string form 'open:ingolstadt-01@2026.12'. Only
 * packs in WORLD_OPEN_PACKS load (another well-formed name answers
 * unknown_pack). It takes no table, lanes, deco, pose or hand. The engine's
 * own road becomes an idle straight dummy far from the town, hidden; the
 * facade streams the pack's streets, buildings and land use in tiles round
 * the car and tells the engine's physics what ground the wheels are on.
 */

import { TERRAIN_PROFILES } from '../../packages/world-plan/src/terrain.js';
import { checkLaneSegments, compileStamps } from '../../packages/world-plan/src/stamps.js';
import { DECO_PROFILES, checkDecoSegments, compileDeco } from '../../packages/world-plan/src/deco.js';
import { HIGHWAY_VERSION, HIGHWAY_LANES, HIGHWAY_DECO } from '../../packages/world-plan/src/synth/highway.js';
import { SUBURBAN_VERSION, SUBURBAN_LANES, SUBURBAN_DECO } from '../../packages/world-plan/src/synth/suburban.js';
import { URBAN_VERSION, URBAN_LANES, URBAN_DECO } from '../../packages/world-plan/src/synth/urban.js';

/** Every kind the design knows about (worlds-plan.md §4.4). */
const WORLD_KINDS = ['rural', 'highway', 'suburban', 'urban', 'map', 'open', 'test'];

/** Traffic hands: the side of the road traffic keeps to (see header). */
const WORLD_HANDS = ['left', 'right'];

/** Kinds this build can load (every kind since WP19). */
const WORLD_AVAILABLE = { rural: true, highway: true, suburban: true, urban: true, map: true, open: true, test: true };

/**
 * Synthetic kinds: laid out from the scene seed by a generator, endless, with
 * their own lanes and decoration (see header).
 */
const WORLD_SYNTHETIC = {
  highway: {
    version: HIGHWAY_VERSION,
    label: 'Highway: endless, laid out from the scene seed; 3 lanes each way at 130 km/h, median, guardrails, overpasses, gantries',
    lanes: HIGHWAY_LANES,
    deco: HIGHWAY_DECO,
  },
  suburban: {
    version: SUBURBAN_VERSION,
    label: 'Suburban: endless curvy collector laid out from the scene seed; 1 lane each way at 50 km/h, kerbs and sidewalks, detached houses, cul-de-sacs',
    lanes: SUBURBAN_LANES,
    deco: SUBURBAN_DECO,
  },
  urban: {
    version: URBAN_VERSION,
    label: 'Urban: endless walk through a lattice of city blocks laid out from the scene seed; 1 lane each way at 50 km/h, street wall, cross streets, lit windows at night',
    lanes: URBAN_LANES,
    deco: URBAN_DECO,
  },
};

/**
 * Map worlds this build can load, by '<mapId>@<version>' (worlds-plan.md
 * WP12-WP15). Content maps pinned on the native road (synth-town-01) are not
 * map worlds: PromptDrive.content.map.apply loads them.
 *
 * Each entry pins one chain (worlds-plan.md §4.5): `corridorSha256` is the
 * SHA-256 of maps/<mapId>/<version>/corridor.json (its LF text), which pins
 * route.json (`routeSha256`, the SHA-256 of its canonical JSON) and the world
 * pack (`worldSha256`, the pack id: the SHA-256 of its canonical manifest).
 * `hand` is the corridor's traffic hand, needed before the corridor arrives
 * (the engine reads it while it builds its materials). A rebuilt map gets a
 * new version and new pins; test/world/map.test.js checks them against the
 * committed files.
 */
export const WORLD_MAPS = {
  'ingolstadt-01@2026.12': {
    label: 'Ingolstadt: 3.05 km from Neuburger Straße round the north of the old town to Goethestraße (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-01@2026.12',
    worldSha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
    routeSha256: 'd7bd35e70ddf9e0651e18269161f73c5fbc92cc4ceeb1bfa5acf5ada9975d6e0',
    corridorSha256: '99072e1afd3fbd192082263432b1af6c2e57a13a1dbf035b263299750101b5d2',
  },
};

/**
 * World packs an open world may drive (WP20), pinned like a map world's pack:
 * `world` names worlds/<id>/<version>/, `worldSha256` is the pack id (the
 * SHA-256 of its canonical manifest), `hand` its traffic hand. `regional`
 * (WP26): the pack is indexed on demand round the car (owIndex's regional
 * mode), as a 10 x 10 km pack must be to load in time.
 * test/world/open.test.js checks the pins against the committed files.
 */
export const WORLD_OPEN_PACKS = {
  'ingolstadt-01@2026.12': {
    label: 'Ingolstadt: every street of the 3 x 3 km pack round the old town (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-01@2026.12',
    worldSha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
  },
  'ingolstadt-10k@2026.12': {
    label: 'Ingolstadt region: every street of 10 x 10 km round the city (OpenStreetMap, right-hand traffic)',
    hand: 'right',
    world: 'ingolstadt-10k@2026.12',
    worldSha256: '59040e90fc172e23f250bd8a0912ba9d0a9698521edf2ad7a24e0ed4c7d115e8',
    regional: true,
  },
};

/**
 * Pose of an open world's dummy engine road (node 0): 25 km west of the
 * pack's origin, heading west, away from the town. The engine builds its road
 * there and never sees the car come near it.
 */
const WORLD_OPEN_DUMMY = Object.freeze({ x: -25000, z: 0, a: Math.PI });

/** '<mapId>@<version>': lower-case id, version of letters, digits and . _ - */
const WORLD_MAP_NAME = /^[a-z0-9][a-z0-9-]{0,63}@[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;

/** The map name of the stored draft route (see the header). */
const WORLD_DRAFT_MAP = 'draft';

/** Pin of the stored draft, set by the facade at boot; null when none is stored. */
let worldDraftPin = null;

/**
 * Register the stored draft (decodeWorldDraft's value) as map 'draft', or
 * clear it (null). Its pin is made from the draft itself: the loader then
 * checks the chain's links and the pack's hashes as for a pinned map.
 */
export function setWorldDraftPin(draft) {
  if (!draft) {
    worldDraftPin = null;
    return;
  }
  const km = typeof draft.length === 'number' ? ', ' + (draft.length / 1000).toFixed(2) + ' km' : '';
  worldDraftPin = {
    label: (draft.label || 'Draft route on ' + draft.world + km) + ' (draft, not pinned)',
    hand: draft.hand,
    world: draft.world,
    worldSha256: draft.worldSha256,
    routeSha256: draft.routeSha256,
    corridorSha256: draft.corridorSha256,
    draft: true,
    map: draft.map,
    files: { 'route.json': draft.files['route.json'], 'corridor.json': draft.files['corridor.json'] },
  };
}

/** Pin of map `name`: a pinned map, the registered draft, or null. */
function worldMapPin(name) {
  if (name === WORLD_DRAFT_MAP) return worldDraftPin;
  return hasOwn(WORLD_MAPS, name) ? WORLD_MAPS[name] : null;
}

const WORLD_KIND_LABELS = {
  rural: 'Rural (native road)',
  highway: 'Highway',
  suburban: 'Suburban',
  urban: 'Urban',
  map: 'Map (OpenStreetMap pack)',
  open: 'Open world (every street of an OpenStreetMap pack)',
  test: 'Test steer table (development)',
};

/**
 * Terrain profile per kind (packages/world-plan/src/terrain.js). Rural keeps
 * the topography the player picked; a guided road cannot steer round hills or
 * water, so every guided kind gets ground with no water and grades under 8%.
 * Map worlds stand on level ground (WP16): OpenStreetMap has no elevation,
 * and their buildings and side streets sit on the ground beside the road.
 * So do urban worlds (WP19): blocks, corner plazas and cross streets.
 */
const WORLD_KIND_TERRAIN = {
  rural: null,
  highway: 'gentle',
  suburban: 'gentle',
  urban: 'flat',
  map: 'flat',
  open: 'flat',
  test: 'gentle',
};

const WORLD_LIMITS = {
  // |bT| accepted in a table. The corridor builder caps itself at 1.5
  // (BT_MAX); test tables may go to 2.5 to probe the engine (Appendix E.4).
  steer: 2.5,
  // Total nodes in one table (1,000 km).
  nodes: 100000,
  // The car spawns 5 nodes past the head, so the first steers must be 0.
  straightStart: 6,
  // |x|, |z| of a pose, in metres.
  pose: 1e6,
};

// Built-in development tables. `basic` and `loop` are the WP0 spike tables
// (Appendix E.2 and E.8); `turns` is the WP0 drive table; `long` is the WP3
// acceptance corridor; `lanes` is the WP5 stamp test; `deco` is the WP6
// decoration test.
const WORLD_TEST_TABLES = {
  basic: {
    label: '90° at R = 300 m, 90° in 3 nodes, S-bend, 90° in 2 nodes',
    segments: [[40, 0], [47, 0.072], [20, 0], [3, -1.13], [20, 0], [5, 0.6], [5, -0.6], [20, 0], [2, -1.7]],
  },
  turns: {
    label: 'Tight left and right turns in both directions',
    segments: [
      [14, 0], [3, -1.13], [12, 0], [5, 0.6], [5, -0.6], [12, 0], [2, -1.7],
      [12, 0], [3, 1.13], [12, 0], [2, 1.7], [12, 0], [20, 0.072],
    ],
  },
  loop: {
    label: '270° loop that crosses its own start (clean at view LOD 2)',
    segments: [[40, 0], [45, 0.2262]],
  },
  long: {
    label: '5,000-node corridor of gentle alternating curves',
    segments: [[10, 0], [1000, 0.002], [1000, -0.002], [1000, 0.003], [1000, -0.003], [990, 0]],
  },
  lanes: {
    label: 'Lane stamps: 1+1, taper to 2+2 (90 km/h) with two 90° turns in 3 nodes, a 1+1 zone at 50 km/h, then 2+1',
    // Turns at nodes 91-93 (right) and 134-136 (left), both on the 2+2 road.
    segments: [[90, 0], [3, -1.13], [40, 0], [3, 1.13], [140, 0]],
    lanes: [
      [60, { forward: 1, backward: 1 }],
      [120, { forward: 2, backward: 2, width: 3.2, vmax: 25 }],
      [60, { forward: 1, backward: 1, vmax: 13.9 }],
      [1, { forward: 2, backward: 1, width: 3.5 }],
    ],
  },
  deco: {
    label: 'Decoration zones: rural 2+2, urban 2+2, suburban 1+1, rural 1+1; an 80° turn in 2 nodes in each',
    // Turns (2 nodes at the steer cap 1.5, where the engine puts up chevrons)
    // at nodes 81-82 (rural, right), 241-242 (urban, left), 431-432
    // (suburban, right) and 561-562 (rural, left). Zones: rural 0-159,
    // urban 160-379, suburban 380-519, rural from 520.
    segments: [[80, 0], [2, -1.5], [158, 0], [2, 1.5], [188, 0], [2, -1.5], [128, 0], [2, 1.5], [140, 0]],
    lanes: [
      [380, { forward: 2, backward: 2, width: 3.2 }],
      [1, { forward: 1, backward: 1 }],
    ],
    deco: [[160, 'rural'], [220, 'urban'], [140, 'suburban'], [1, 'rural']],
  },
};

function worldError(code, message) {
  return { ok: false, code: code, message: message };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** FNV-1a 32-bit, as 8 hex digits. Stable ids for custom tables and poses. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}

function segmentsText(segments) {
  return segments.map((s) => s[0] + 'x' + s[1]).join(',');
}

// [[60, { forward: 1, backward: 1, width: null, vmax: null }], ...] -> "60x1+1,..."
function lanesText(lanes) {
  return lanes
    .map((s) => s[0] + 'x' + s[1].forward + '+' + s[1].backward + (s[1].width != null ? 'w' + s[1].width : '') + (s[1].vmax != null ? 'v' + s[1].vmax : ''))
    .join(',');
}

// [[100, 'rural'], [200, 'urban']] -> "100xrural,200xurban"
function decoText(deco) {
  return deco.map((s) => s[0] + 'x' + s[1]).join(',');
}

// Text after "test:seg:" for a custom table: steer segments, then lanes and
// decoration if any.
function customText(cfg) {
  return segmentsText(cfg.segments) + (cfg.lanes ? ';lanes:' + lanesText(cfg.lanes) : '') + (cfg.deco ? ';deco:' + decoText(cfg.deco) : '');
}

/** Validate run-length segments; returns { ok, value } with a copy. */
function checkSegments(segments) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return worldError('bad_table', 'segments must be a non-empty array of [count, steer]');
  }
  const out = [];
  let total = 0;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    if (!Array.isArray(seg) || seg.length !== 2) {
      return worldError('bad_table', 'segment ' + s + ' must be [count, steer]');
    }
    const count = seg[0];
    const bT = seg[1];
    if (!Number.isInteger(count) || count < 1) {
      return worldError('bad_table', 'segment ' + s + ': count must be a positive integer');
    }
    if (typeof bT !== 'number' || !Number.isFinite(bT) || Math.abs(bT) > WORLD_LIMITS.steer) {
      return worldError('bad_table', 'segment ' + s + ': steer must be a finite number within ±' + WORLD_LIMITS.steer);
    }
    if (bT !== 0 && total < WORLD_LIMITS.straightStart) {
      return worldError('bad_table', 'the first ' + WORLD_LIMITS.straightStart + ' steers must be 0 (the car spawns on node 5)');
    }
    total += count;
    if (total > WORLD_LIMITS.nodes) {
      return worldError('bad_table', 'a table may hold at most ' + WORLD_LIMITS.nodes + ' nodes');
    }
    out.push([count, bT === 0 ? 0 : bT]);
  }
  return { ok: true, value: out };
}

function checkPose(pose) {
  if (!pose || typeof pose !== 'object') return worldError('bad_pose', 'pose must be { x, z, a }');
  const p = { x: pose.x, z: pose.z, a: pose.a };
  for (const k of ['x', 'z', 'a']) {
    if (typeof p[k] !== 'number' || !Number.isFinite(p[k])) {
      return worldError('bad_pose', 'pose.' + k + ' must be a finite number');
    }
  }
  if (Math.abs(p.x) > WORLD_LIMITS.pose || Math.abs(p.z) > WORLD_LIMITS.pose) {
    return worldError('bad_pose', 'pose x and z must be within ±' + WORLD_LIMITS.pose + ' m');
  }
  if (Math.abs(p.a) > Math.PI * 2) return worldError('bad_pose', 'pose.a must be within ±2π');
  return { ok: true, value: p };
}

// "40x0,47x0.072,3x-1.13" -> [[40, 0], [47, 0.072], [3, -1.13]]
function parseSegmentText(text) {
  const out = [];
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = /^\s*(\d+)x([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*$/i.exec(parts[p]);
    if (!m) return null;
    out.push([parseInt(m[1], 10), parseFloat(m[2])]);
  }
  return out;
}

// "60x1+1,120x2+2w3.2v25" -> [[60, { forward: 1, backward: 1 }], [120, { ..., width: 3.2, vmax: 25 }]]
// A space is read as "+" too: an unencoded "+" in ?world= arrives as a space.
function parseLaneText(text) {
  const out = [];
  const num = '((?:\\d+\\.?\\d*|\\.\\d+))';
  const re = new RegExp('^\\s*(\\d+)x(\\d+)[+ ](\\d+)(?:w' + num + ')?(?:v' + num + ')?\\s*$', 'i');
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = re.exec(parts[p]);
    if (!m) return null;
    const st = { forward: parseInt(m[2], 10), backward: parseInt(m[3], 10) };
    if (m[4] != null) st.width = parseFloat(m[4]);
    if (m[5] != null) st.vmax = parseFloat(m[5]);
    out.push([parseInt(m[1], 10), st]);
  }
  return out;
}

// "100xrural,200xurban" -> [[100, 'rural'], [200, 'urban']] (names unchecked)
function parseDecoText(text) {
  const out = [];
  const parts = String(text).split(',');
  for (let p = 0; p < parts.length; p++) {
    const m = /^\s*(\d+)x([a-z]+)\s*$/i.exec(parts[p]);
    if (!m) return null;
    out.push([parseInt(m[1], 10), m[2].toLowerCase()]);
  }
  return out;
}

/** "x,z,a" -> { x, z, a } (unchecked), or null when it is not three numbers. */
function parsePoseText(text) {
  const v = String(text).split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  return v.length === 3 ? { x: v[0], z: v[1], a: v[2] } : null;
}

/**
 * Parse the string form ('rural', 'test:basic', 'test:seg:40x0,3x-1.13') into
 * an unchecked config. Kinds without a parameter ('highway', ...) parse too,
 * so the caller gets `kind_unavailable` rather than `bad_spec` for them.
 */
function parseWorldSpec(text) {
  const whole = String(text == null ? '' : text).trim();
  if (!whole) return worldError('bad_spec', 'empty world spec');
  // A trailing ;hand:<left|right> belongs to every kind: take it out first.
  let hand;
  const pieces = whole.split(';');
  const kept = [pieces[0]];
  for (let p = 1; p < pieces.length; p++) {
    const m = /^\s*hand:\s*([a-z]*)\s*$/i.exec(pieces[p]);
    if (!m) {
      kept.push(pieces[p]);
      continue;
    }
    if (hand !== undefined) return worldError('bad_spec', ';hand: may be given once');
    if (p !== pieces.length - 1) return worldError('bad_spec', ';hand:<left|right> comes last');
    hand = m[1].toLowerCase();
    if (WORLD_HANDS.indexOf(hand) < 0) return worldError('bad_spec', ';hand: takes left or right');
  }
  const parsed = parseWorldBody(kept.join(';').trim());
  if (parsed.ok && hand !== undefined) parsed.value.hand = hand;
  return parsed;
}

// parseWorldSpec without the ;hand: suffix.
function parseWorldBody(spec) {
  if (!spec) return worldError('bad_spec', 'empty world spec');
  const colon = spec.indexOf(':');
  const kind = (colon < 0 ? spec : spec.slice(0, colon)).toLowerCase();
  const rest = colon < 0 ? '' : spec.slice(colon + 1);
  if (kind === 'map' && rest) return { ok: true, value: { kind: 'map', map: rest.trim() } };
  if (kind === 'open' && rest) return { ok: true, value: { kind: 'open', pack: rest.trim() } };
  if (kind !== 'test') {
    if (rest) return worldError('bad_spec', 'world "' + kind + '" takes no parameter');
    return { ok: true, value: { kind: kind } };
  }
  if (!rest) return worldError('bad_spec', 'use test:<name> or test:seg:<count>x<steer>,...');
  if (rest.indexOf('seg:') === 0) {
    const parts = rest.slice(4).split(';');
    const segments = parseSegmentText(parts[0]);
    if (!segments) return worldError('bad_spec', 'segments must look like 40x0,3x-1.13');
    const value = { kind: 'test', segments: segments };
    for (let p = 1; p < parts.length; p++) {
      const part = parts[p];
      if (part.indexOf('lanes:') === 0 && !value.lanes) {
        const lanes = parseLaneText(part.slice(6));
        if (!lanes) return worldError('bad_spec', 'lanes must look like 60x1+1,120x2+2w3.2v25');
        value.lanes = lanes;
      } else if (part.indexOf('deco:') === 0 && !value.deco) {
        const deco = parseDecoText(part.slice(5));
        if (!deco) return worldError('bad_spec', 'deco must look like 100xrural,200xurban');
        value.deco = deco;
      } else {
        return worldError('bad_spec', 'after the steer table only ;lanes:<count>x<forward>+<backward>,..., ;deco:<count>x<profile>,... and ;hand:<left|right> may follow, each once');
      }
    }
    return { ok: true, value: value };
  }
  if (rest.indexOf(';') >= 0) return worldError('bad_spec', 'built-in test tables carry their own lanes and decoration (only ;hand:<left|right> may follow); use test:seg:...;lanes:...;deco:...');
  return { ok: true, value: { kind: 'test', test: rest } };
}

/**
 * Turn a spec string or a config object into a canonical config, or an error
 * { ok: false, code, message } with code one of bad_spec, unknown_kind,
 * kind_unavailable, unknown_map, unknown_pack, unknown_test, bad_table, bad_lanes,
 * bad_deco, bad_pose, bad_config.
 */
function normaliseWorld(input) {
  let cfg = input;
  if (typeof input === 'string') {
    const parsed = parseWorldSpec(input);
    if (!parsed.ok) return parsed;
    cfg = parsed.value;
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return worldError('bad_config', 'a world is a spec string or { kind, ... }');
  }
  const kind = cfg.kind;
  if (WORLD_KINDS.indexOf(kind) < 0) {
    return worldError('unknown_kind', 'unknown world kind "' + kind + '"; known: ' + WORLD_KINDS.join(', '));
  }
  if (cfg.map != null && kind !== 'map') {
    return worldError('bad_config', 'only a map world takes map');
  }
  if (cfg.pack != null && kind !== 'open') {
    return worldError('bad_config', 'only an open world takes pack');
  }
  if (cfg.hand != null && WORLD_HANDS.indexOf(cfg.hand) < 0) {
    return worldError('bad_config', 'hand must be "left" or "right"');
  }
  // Canonical configs carry hand only for right-hand traffic.
  const right = cfg.hand === 'right';
  if ((kind === 'map' || kind === 'open') && cfg.hand != null) {
    return worldError('bad_config', 'a ' + kind + ' world brings its own traffic hand');
  }
  if (kind === 'open' && cfg.pack != null) {
    if (typeof cfg.pack !== 'string') return worldError('bad_config', 'pack must be a string "<worldId>@<version>"');
    if (!WORLD_MAP_NAME.test(cfg.pack)) return worldError('bad_spec', 'a pack is named <worldId>@<version>, e.g. ingolstadt-01@2026.12');
    if (!hasOwn(WORLD_OPEN_PACKS, cfg.pack)) {
      return worldError('unknown_pack', 'no open world on pack ' + cfg.pack + ' in this build (known: ' + Object.keys(WORLD_OPEN_PACKS).join(', ') + ')');
    }
  }
  // A named map is looked up before the kind's availability, so a caller
  // learns that this map is missing rather than that no map loads at all.
  if (kind === 'map' && cfg.map != null) {
    if (typeof cfg.map !== 'string') return worldError('bad_config', 'map must be a string "<mapId>@<version>"');
    if (cfg.map === WORLD_DRAFT_MAP) {
      if (!worldDraftPin) return worldError('no_draft', 'no draft route is stored in this browser; build one in world-viewer.html');
    } else if (!WORLD_MAP_NAME.test(cfg.map)) {
      return worldError('bad_spec', 'a map is named <mapId>@<version>, e.g. ingolstadt-01@2027.01');
    } else if (!hasOwn(WORLD_MAPS, cfg.map)) {
      const known = Object.keys(WORLD_MAPS);
      return worldError('unknown_map', 'no map world ' + cfg.map + ' in this build (' +
        (known.length ? 'known: ' + known.join(', ') : 'none ships yet') +
        '); content maps on the native road load with PromptDrive.content.map.apply');
    }
  }
  if (!WORLD_AVAILABLE[kind]) {
    return worldError('kind_unavailable', 'world kind "' + kind + '" is not available in this build yet');
  }
  if (kind === 'map') {
    if (cfg.map == null) {
      const known = Object.keys(WORLD_MAPS);
      return worldError('bad_config', 'a map world needs map "<mapId>@<version>"' + (known.length ? ' (known: ' + known.join(', ') + ')' : ''));
    }
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'a map world brings its own road, lanes, roadside and start pose; it takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: 'map', map: cfg.map } };
  }
  if (kind === 'open') {
    if (cfg.pack == null) {
      return worldError('bad_config', 'an open world needs pack "<worldId>@<version>" (known: ' + Object.keys(WORLD_OPEN_PACKS).join(', ') + ')');
    }
    if (cfg.map != null || cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'an open world drives every street of its pack; it takes no map, test, segments, lanes, deco or pose');
    }
    return { ok: true, value: { kind: 'open', pack: cfg.pack } };
  }
  if (kind === 'rural') {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the rural world takes no test, segments, lanes, deco or pose');
    }
    if (right) return worldError('bad_config', 'the rural road is left-hand traffic; right-hand traffic needs a guided world (highway, suburban, urban or test)');
    return { ok: true, value: { kind: 'rural' } };
  }
  if (hasOwn(WORLD_SYNTHETIC, kind)) {
    if (cfg.test != null || cfg.segments != null || cfg.lanes != null || cfg.deco != null || cfg.pose != null) {
      return worldError('bad_config', 'the ' + kind + ' world is laid out from the scene seed; it takes no test, segments, lanes, deco or pose');
    }
    return { ok: true, value: right ? { kind: kind, hand: 'right' } : { kind: kind } };
  }
  // kind === 'test'
  const out = { kind: 'test' };
  if ((cfg.test != null) === (cfg.segments != null)) {
    return worldError('bad_config', 'a test world needs exactly one of test or segments');
  }
  if (cfg.test != null) {
    if (typeof cfg.test !== 'string' || !hasOwn(WORLD_TEST_TABLES, cfg.test)) {
      return worldError('unknown_test', 'unknown test table "' + cfg.test + '"; known: ' + Object.keys(WORLD_TEST_TABLES).join(', '));
    }
    if (cfg.lanes != null || cfg.deco != null) {
      return worldError('bad_config', 'built-in test tables carry their own lanes and decoration; give lanes and deco with segments');
    }
    out.test = cfg.test;
  } else {
    const seg = checkSegments(cfg.segments);
    if (!seg.ok) return seg;
    out.segments = seg.value;
    if (cfg.lanes != null) {
      const lanes = checkLaneSegments(cfg.lanes);
      if (!lanes.ok) return lanes;
      out.lanes = lanes.value;
    }
    if (cfg.deco != null) {
      const deco = checkDecoSegments(cfg.deco);
      if (!deco.ok) return deco;
      out.deco = deco.value;
    }
  }
  if (cfg.pose != null) {
    const pose = checkPose(cfg.pose);
    if (!pose.ok) return pose;
    out.pose = pose.value;
  }
  if (right) out.hand = 'right';
  return { ok: true, value: out };
}

/** Traffic hand of a config: 'right' or 'left'. A map world's is pinned. */
function worldHand(cfg) {
  if (cfg && cfg.kind === 'map') {
    const pin = worldMapPin(cfg.map);
    return pin && pin.hand === 'right' ? 'right' : 'left';
  }
  if (cfg && cfg.kind === 'open') {
    const pin = hasOwn(WORLD_OPEN_PACKS, cfg.pack) ? WORLD_OPEN_PACKS[cfg.pack] : null;
    return pin && pin.hand === 'right' ? 'right' : 'left';
  }
  return cfg && cfg.hand === 'right' ? 'right' : 'left';
}

/** Canonical config -> spec string (pose not included; see `worldPose`). */
function worldSpec(cfg) {
  if (cfg && cfg.kind === 'map') return 'map:' + cfg.map;
  if (cfg && cfg.kind === 'open') return 'open:' + cfg.pack;
  const hand = worldHand(cfg) === 'right' ? ';hand:right' : '';
  if (!cfg || cfg.kind === 'rural') return 'rural';
  if (cfg.test) return 'test:' + cfg.test + hand;
  if (cfg.segments) return 'test:seg:' + customText(cfg) + hand;
  return String(cfg.kind) + hand;
}

/**
 * Stable id of a canonical config. Different geometry, lane stamps,
 * decoration or traffic hand, different id (a custom table without lanes or
 * decoration keeps its pre-WP5 id, one without decoration its WP5 id; a
 * left-hand world keeps its pre-WP11 id, a right-hand one adds '/rh').
 */
function worldId(cfg) {
  if (!cfg || cfg.kind === 'rural') return 'rural';
  // A map's name pins its geometry and its hand; a draft's corridor does.
  if (cfg.kind === 'map' && cfg.map === WORLD_DRAFT_MAP) return 'map:draft-' + (worldDraftPin ? worldDraftPin.corridorSha256.slice(0, 12) : 'none');
  if (cfg.kind === 'map') return 'map:' + cfg.map;
  // A pack's name pins its streets and its hand.
  if (cfg.kind === 'open') return 'open:' + cfg.pack;
  const hand = worldHand(cfg) === 'right' ? '/rh' : '';
  // A synthetic world is a function of the seed, which the progress key
  // already holds.
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) return cfg.kind + hand;
  let id = cfg.test ? 'test:' + cfg.test : 'test:seg:' + fnv1a(customText(cfg));
  if (cfg.pose) id += '@' + fnv1a(cfg.pose.x + ',' + cfg.pose.z + ',' + cfg.pose.a);
  return id + hand;
}

/**
 * Saved-progress suffix appended to the engine's config key (seam S6). Rural
 * has none, so native progress keys are unchanged; every other world saves
 * under its own key and cannot resume a rural drive or be resumed by one.
 */
export function worldSuffix(cfg) {
  const id = worldId(cfg);
  return id === 'rural' ? '' : '_world-' + id.replace(/[^A-Za-z0-9_-]/g, '-');
}

function expandWorldSegments(segments) {
  const table = [];
  for (let s = 0; s < segments.length; s++) {
    for (let n = 0; n < segments[s][0]; n++) table.push(segments[s][1]);
  }
  return table;
}

/** Name of the terrain profile a kind runs on, or null for native terrain. */
function worldTerrainName(kind) {
  const name = hasOwn(WORLD_KIND_TERRAIN, kind) ? WORLD_KIND_TERRAIN[kind] : null;
  return name && hasOwn(TERRAIN_PROFILES, name) ? name : null;
}

/** Lane stamp table of a canonical config (canonical copy), or null. */
function worldLanes(cfg) {
  if (!cfg || cfg.kind === 'rural') return null;
  const lanes = cfg.test ? WORLD_TEST_TABLES[cfg.test].lanes : cfg.lanes;
  if (!lanes) return null;
  // Built-in tables are written by hand: canonicalise (and check) them too.
  const res = checkLaneSegments(lanes);
  return res.ok ? res.value : null;
}

/**
 * Decoration table of a canonical config (canonical copy), or null. A table
 * that only holds 'rural' removes nothing, but is kept: it still marks the
 * world as decorating its own roadside.
 */
function worldDeco(cfg) {
  if (!cfg || cfg.kind === 'rural') return null;
  const deco = cfg.test ? WORLD_TEST_TABLES[cfg.test].deco : cfg.deco;
  if (!deco) return null;
  const res = checkDecoSegments(deco);
  return res.ok ? res.value : null;
}

/**
 * Lane width of stamp segments that leave width null: the road width of the
 * world's terrain profile, which is also the engine's base lane width there.
 */
function worldLaneWidth(terrain) {
  const p = terrain && hasOwn(TERRAIN_PROFILES, terrain) ? TERRAIN_PROFILES[terrain] : null;
  return p ? p.roadWidth : 3;
}

/**
 * Resolve a canonical config into the runtime descriptor the facade serves to
 * the engine. Rural resolves to an inactive descriptor (guided: false).
 */
function resolveWorld(cfg) {
  const id = worldId(cfg);
  if (!cfg || cfg.kind === 'rural') {
    return { id: id, kind: 'rural', spec: 'rural', label: WORLD_KIND_LABELS.rural, guided: false, hand: 'left', generator: null, segments: null, table: null, lanes: null, stamps: null, deco: null, decoCompiled: null, pose0: null, suffix: '', terrain: null };
  }
  const terrain = worldTerrainName(cfg.kind);
  const hand = worldHand(cfg);
  const handLabel = hand === 'right' ? ' (right-hand traffic)' : '';
  if (cfg.kind === 'map') {
    // The road, lanes, roadside and start pose arrive with the corridor: the
    // facade fills them in from the loader's result (WorldRoads.js adoptMap)
    // before the engine builds any road. Until then the descriptor holds the
    // pins. A draft's chain is named by its own corridor (draft.map).
    const pin = worldMapPin(cfg.map);
    return {
      id: id,
      kind: 'map',
      spec: worldSpec(cfg),
      label: pin.label,
      guided: true,
      hand: hand,
      generator: null,
      segments: null,
      table: null,
      lanes: null,
      stamps: null,
      deco: null,
      decoCompiled: null,
      pose0: null,
      suffix: worldSuffix(cfg),
      terrain: terrain,
      map: { name: pin.draft ? pin.map : cfg.map, pin: Object.assign({}, pin), draft: !!pin.draft },
    };
  }
  if (cfg.kind === 'open') {
    // The engine's road is an idle straight dummy (WORLD_OPEN_DUMMY) with
    // the native lanes and roadside, hidden; the facade loads the pack
    // (WorldRoads.js adoptOpen) before the engine builds it.
    const pin = WORLD_OPEN_PACKS[cfg.pack];
    return {
      id: id,
      kind: 'open',
      spec: worldSpec(cfg),
      label: pin.label,
      guided: true,
      hand: hand,
      generator: null,
      segments: [],
      table: [],
      lanes: null,
      stamps: null,
      deco: null,
      decoCompiled: null,
      pose0: Object.assign({}, WORLD_OPEN_DUMMY),
      suffix: worldSuffix(cfg),
      terrain: terrain,
      open: { name: cfg.pack, pin: Object.assign({}, pin) },
    };
  }
  if (hasOwn(WORLD_SYNTHETIC, cfg.kind)) {
    const syn = WORLD_SYNTHETIC[cfg.kind];
    const lanes = checkLaneSegments(syn.lanes).value;
    const deco = checkDecoSegments(syn.deco).value;
    return {
      id: id,
      kind: cfg.kind,
      spec: worldSpec(cfg),
      label: syn.label + handLabel,
      guided: true,
      hand: hand,
      // Steers come from the generator, seeded when the engine starts a road.
      generator: { kind: cfg.kind, version: syn.version },
      segments: null,
      table: null,
      lanes: lanes,
      stamps: compileStamps(lanes, worldLaneWidth(terrain)),
      deco: deco,
      decoCompiled: compileDeco(deco),
      pose0: null,
      suffix: worldSuffix(cfg),
      terrain: terrain,
    };
  }
  const segments = cfg.test ? WORLD_TEST_TABLES[cfg.test].segments : cfg.segments;
  const lanes = worldLanes(cfg);
  const deco = worldDeco(cfg);
  const extras = [lanes ? 'lane stamps' : null, deco ? 'decoration' : null].filter(Boolean);
  return {
    id: id,
    kind: cfg.kind,
    spec: worldSpec(cfg),
    label: (cfg.test ? WORLD_TEST_TABLES[cfg.test].label : 'Custom steer table' + (extras.length ? ' with ' + extras.join(' and ') : '')) + handLabel,
    guided: true,
    hand: hand,
    generator: null,
    segments: segments.map((s) => [s[0], s[1]]),
    table: expandWorldSegments(segments),
    lanes: lanes,
    stamps: lanes ? compileStamps(lanes, worldLaneWidth(terrain)) : null,
    deco: deco,
    decoCompiled: deco ? compileDeco(deco) : null,
    pose0: cfg.pose ? { x: cfg.pose.x, z: cfg.pose.z, a: cfg.pose.a } : null,
    suffix: worldSuffix(cfg),
    terrain: terrain,
  };
}

/** What can be selected, for tools and the (later) panel. */
function listWorlds() {
  return {
    kinds: WORLD_KINDS.map((kind) => ({
      kind: kind,
      label: WORLD_KIND_LABELS[kind],
      available: !!WORLD_AVAILABLE[kind],
      terrain: worldTerrainName(kind),
      // Laid out from the scene seed, endless (no table, no route end).
      synthetic: hasOwn(WORLD_SYNTHETIC, kind) && !!WORLD_AVAILABLE[kind],
    })),
    // Traffic hands a guided world may take (`hand`); 'left' is the default.
    hands: WORLD_HANDS.slice(),
    terrains: Object.keys(TERRAIN_PROFILES).map((name) => ({ name: name, label: TERRAIN_PROFILES[name].label })),
    decoProfiles: Object.keys(DECO_PROFILES).map((name) => Object.assign({ name: name }, DECO_PROFILES[name])),
    maps: Object.keys(WORLD_MAPS)
      .map((name) => ({ spec: 'map:' + name, map: name, label: WORLD_MAPS[name].label, hand: WORLD_MAPS[name].hand, world: WORLD_MAPS[name].world }))
      .concat(worldDraftPin ? [{ spec: 'map:' + WORLD_DRAFT_MAP, map: WORLD_DRAFT_MAP, label: worldDraftPin.label, hand: worldDraftPin.hand, world: worldDraftPin.world, draft: true }] : []),
    // Packs an open world drives (every street).
    open: Object.keys(WORLD_OPEN_PACKS).map((name) => ({ spec: 'open:' + name, pack: name, label: WORLD_OPEN_PACKS[name].label, hand: WORLD_OPEN_PACKS[name].hand, world: WORLD_OPEN_PACKS[name].world })),
    tests: Object.keys(WORLD_TEST_TABLES).map((name) => ({
      spec: 'test:' + name,
      label: WORLD_TEST_TABLES[name].label,
      nodes: WORLD_TEST_TABLES[name].segments.reduce((n, s) => n + s[0], 0),
      lanes: !!WORLD_TEST_TABLES[name].lanes,
      deco: !!WORLD_TEST_TABLES[name].deco,
    })),
  };
}
