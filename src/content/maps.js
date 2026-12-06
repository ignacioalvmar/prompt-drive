/**
 * Synthetic map registry (PromptDrive spec, "Stable road graph and map
 * versions"). A map is a pinned scene configuration plus the geometry it
 * produces. `map_version` changes whenever road geometry changes (new seed,
 * scene, topography, or an engine change to the midline generator).
 *
 * The fingerprint is a handful of live node positions captured from the real
 * sim; a pack is only accepted when the loaded scene reproduces them within
 * tolerance (fail closed). The committed road graph lives at
 * maps/<map_id>/<map_version>/road-graph.json, slots at .../slots.json.
 *
 * To add or re-version a map: load the sim with the scene below, run
 * `PromptDrive.content.map.exportGraph()` in the console (or the API), save the
 * JSON under maps/, run `node scripts/content/export-slots.js`, and paste the
 * printed fingerprint here.
 *
 * Map worlds (worlds-plan.md WP17) are pinned differently: `world` names the
 * map world the engine must run (WorldRoads, `map:<id>@<version>`), and `pins`
 * repeat its WORLD_MAPS pins (src/world/registry.js): the corridor.json text
 * hash and the world-pack id. Their road-graph.json and slots.json are not
 * captured but derived from the chain by `npm run world:route`, and
 * `npm run world:check` rebuilds them byte for byte. The seed and topography
 * play no part in a map world, so the scene pins only the scene name and the
 * start node; the fingerprint is the graph's own nodes (the live road equals
 * the corridor replay, WP15). Rebuilding the chain changes the pins: update
 * both registries in the same commit.
 *
 * Open worlds (worlds-plan.md WP25) are a whole street network: `kind: 'open'`,
 * `world` the open world (`open:<pack>@<version>`) and `pins.world_sha256` its
 * pack id (= WORLD_OPEN_PACKS). The pack is the geometry, so there is no
 * fingerprint and no start node; places are `<edge id>@<metres>`. Its
 * road-graph.json (the drivable edges) and slots.json are derived from the
 * pack by `npm run world:open-content`, and `npm run world:check` rebuilds
 * them byte for byte. Re-importing the pack changes the pin: update both
 * registries and the content files in the same commit.
 */

export const CONTENT_MAPS = [
  {
    map_id: 'synth-town-01',
    map_version: '2026.11',
    label: 'Synthetic town 01 (Hills, normal topography, seed b4e6eba7)',
    // Static scene config that reproduces this map (applied via config.set).
    scene: { seed: 'b4e6eba7', sceneName: 'Hills', topography: 'normal', startNode: 0 },
    // The engine places the ego 5 nodes past the generation head.
    start_node: 'n_5',
    // Captured 2026-11-07 from two independent loads (identical to the cm).
    // Indices stay <= 900 so the check passes at every view-LOD look-ahead;
    // nodes beyond are verified continuously against road-graph.json.
    fingerprint: {
      tolerance_m: 0.5,
      points: [
        [0, 0, 0], [50, -106.47, 460.45], [100, -3.14, 756.58], [200, -310.28, 1679.99],
        [300, -800.73, 2302.35], [500, -1763.99, 3774.95], [750, -3797.09, 3883.28], [900, -3892.58, 4641.46],
      ],
    },
  },
  {
    map_id: 'ingolstadt-01',
    map_version: '2026.12',
    label: 'Ingolstadt 01: 3.05 km round the north of the old town (map world, OpenStreetMap, right-hand traffic)',
    // The map world the engine must run, and its pins (= WORLD_MAPS).
    world: 'map:ingolstadt-01@2026.12',
    pins: {
      world_sha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
      corridor_sha256: '99072e1afd3fbd192082263432b1af6c2e57a13a1dbf035b263299750101b5d2',
    },
    hand: 'right',
    scene: { sceneName: 'Hills', startNode: 0 },
    start_node: 'n_5',
    // Nodes of the committed road-graph.json (the corridor replay).
    fingerprint: {
      tolerance_m: 0.5,
      points: [
        [0, -1298.9, -383.75], [50, -853.78, -266.9], [100, -582.44, -677.65], [150, -126.25, -861.02],
        [200, 342.93, -794.18], [250, 714.67, -540.2], [300, 1132.64, -741.29],
      ],
    },
  },
  {
    map_id: 'ingolstadt-01-open',
    map_version: '2026.12',
    label: 'Ingolstadt 01, every street: 3 x 3 km round the old town (open world, OpenStreetMap, right-hand traffic)',
    kind: 'open',
    // The open world the engine must run, and its pack pin (= WORLD_OPEN_PACKS).
    world: 'open:ingolstadt-01@2026.12',
    pins: {
      world_sha256: 'c01be2d55429cd3b525376edc12075ba5ba7293f75ed782f2094617c42ae07f2',
    },
    hand: 'right',
    scene: {},
    start_node: null,
    // The pack is the geometry: nothing to fingerprint.
    fingerprint: { tolerance_m: 0, points: [] },
  },
  {
    map_id: 'ingolstadt-10k-open',
    map_version: '2026.12',
    label: 'Ingolstadt region, every street: 10 x 10 km round the city (open world, OpenStreetMap, right-hand traffic)',
    kind: 'open',
    // The 10 x 10 km open world (WP26) and its pack pin (= WORLD_OPEN_PACKS).
    world: 'open:ingolstadt-10k@2026.12',
    pins: {
      world_sha256: '59040e90fc172e23f250bd8a0912ba9d0a9698521edf2ad7a24e0ed4c7d115e8',
    },
    hand: 'right',
    scene: {},
    start_node: null,
    fingerprint: { tolerance_m: 0, points: [] },
  },
];

export function mapsPath(entry, file) {
  return `./maps/${entry.map_id}/${entry.map_version}/${file}`;
}

export function findContentMap(mapId, mapVersion) {
  return CONTENT_MAPS.find((m) => m.map_id === mapId && (mapVersion == null || m.map_version === mapVersion)) || null;
}

/** Id of the world this page runs (WorldRoads), 'rural' when none is loaded. */
function activeWorldId() {
  try {
    const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
    const a = wr && wr.active ? wr.active() : null;
    return a && typeof a.id === 'string' ? a.id : 'rural';
  } catch (_e) {
    return 'rural';
  }
}

/** The open world WorldRoads runs ({ state, world: { sha256 }, error, ... }), or null. */
function liveOpenWorld() {
  try {
    const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
    return wr && wr.open ? wr.open() : null;
  } catch (_e) {
    return null;
  }
}

/** The map world WorldRoads runs ({ state, world, corridor, error, ... }), or null. */
function liveMapWorld() {
  try {
    const wr = typeof window !== 'undefined' ? window.WorldRoads : null;
    return wr && wr.map ? wr.map() : null;
  } catch (_e) {
    return null;
  }
}

const short = (sha) => (typeof sha === 'string' ? sha.slice(0, 12) : String(sha));

/** Compare the live scene config + road against a registry entry. */
export function checkLiveMap(entry, handles, roadGraph) {
  if (!entry) return { ok: false, code: 'map_unknown', message: 'Map not in this build\'s registry' };
  const h = handles || {};
  let live = null;
  try {
    const v = h.sceneConfig && h.sceneConfig.value;
    live = v ? { seed: v.seed, sceneName: v.sceneName, topography: v.topography } : null;
  } catch (_e) {
    live = null;
  }
  if (!live) return { ok: false, code: 'map_not_loaded', message: 'No map loaded yet' };
  for (const k of ['seed', 'sceneName', 'topography']) {
    if (entry.scene[k] != null && String(live[k]) !== String(entry.scene[k])) {
      return {
        ok: false,
        code: 'map_mismatch',
        message: `Map ${entry.map_id} ${entry.map_version} expected (${k} "${entry.scene[k]}"), loaded ${k} "${live[k]}"`,
      };
    }
  }
  // A map is pinned on the native rural road (no `world` field) or on one map
  // world. Any other world builds a different road; say so at once.
  const wantWorld = entry.world || 'rural';
  const liveWorld = activeWorldId();
  if (liveWorld !== wantWorld) {
    return {
      ok: false,
      code: 'map_mismatch',
      message: `Map ${entry.map_id} ${entry.map_version} expected world "${wantWorld}", loaded world "${liveWorld}"`,
    };
  }
  // An open world must have loaded, and loaded the pack this entry pins.
  if (entry.kind === 'open') {
    const ow = liveOpenWorld();
    if (!ow || ow.state === 'loading') return { ok: false, code: 'map_pending', message: `Open world ${wantWorld} is still loading` };
    if (ow.state !== 'ready') {
      const err = ow.error || {};
      return {
        ok: false,
        code: 'map_load_failed',
        message: `Open world ${wantWorld} failed to load` + (err.code ? ` (${err.code}${err.file ? ' in ' + err.file : ''})` : ''),
        detail: ow.error ? Object.assign({}, ow.error) : null,
      };
    }
    const sha = ow.world ? ow.world.sha256 : null;
    if (sha !== entry.pins.world_sha256) {
      return {
        ok: false,
        code: 'map_mismatch',
        message: `Map ${entry.map_id} ${entry.map_version} pins pack ${short(entry.pins.world_sha256)}, the open world runs pack ${short(sha)}`,
        detail: { expected: Object.assign({}, entry.pins), live: { world_sha256: sha } },
      };
    }
    if (!ow.drive) return { ok: false, code: 'map_load_failed', message: `Open world ${wantWorld} has no route graph to place content on` };
    return { ok: true };
  }
  // A map world must have loaded, and loaded the chain this entry pins.
  if (entry.pins) {
    const mw = liveMapWorld();
    if (!mw || mw.state === 'loading') return { ok: false, code: 'map_pending', message: `Map world ${wantWorld} is still loading` };
    if (mw.state !== 'ready') {
      const err = mw.error || {};
      return {
        ok: false,
        code: 'map_load_failed',
        message: `Map world ${wantWorld} failed to load` + (err.code ? ` (${err.code}${err.file ? ' in ' + err.file : ''})` : ''),
        detail: mw.error ? Object.assign({}, mw.error) : null,
      };
    }
    const live = { world_sha256: mw.world ? mw.world.sha256 : null, corridor_sha256: mw.corridor };
    if (live.world_sha256 !== entry.pins.world_sha256 || live.corridor_sha256 !== entry.pins.corridor_sha256) {
      return {
        ok: false,
        code: 'map_mismatch',
        message: `Map ${entry.map_id} ${entry.map_version} pins corridor ${short(entry.pins.corridor_sha256)} on pack ${short(entry.pins.world_sha256)}, ` +
          `the map world runs corridor ${short(live.corridor_sha256)} on pack ${short(live.world_sha256)}`,
        detail: { expected: Object.assign({}, entry.pins), live },
      };
    }
  }
  // The engine resumes from its saved per-map progress (localStorage
  // `<seed>_<scene>_<topography>_node`) and discards every node behind that
  // start while loading, so the fingerprint nodes would never appear. Report it
  // at once instead of waiting for geometry that cannot come.
  let startNode = null;
  try { startNode = h.sceneConfig.initialNode; } catch (_e) { startNode = null; }
  if (entry.scene.startNode != null && startNode != null && Number(startNode) !== Number(entry.scene.startNode)) {
    return {
      ok: false,
      code: 'map_start_offset',
      message: `Map ${entry.map_id} ${entry.map_version} must start at node ${entry.scene.startNode}, the sim resumed a previous drive at node ${startNode}`,
      detail: { expected: entry.scene.startNode, live: Number(startNode) },
    };
  }
  const pts = entry.fingerprint.points || [];
  if (!pts.length) return { ok: false, code: 'map_unpinned', message: `Map ${entry.map_id} ${entry.map_version} has no geometry fingerprint in this build` };
  const fp = roadGraph.fingerprint(pts.map((p) => p[0]));
  if (!fp) return { ok: false, code: 'map_pending', message: 'Road geometry not generated yet' };
  const tol = entry.fingerprint.tolerance_m || 0.5;
  for (let k = 0; k < pts.length; k++) {
    if (Math.abs(fp[k][1] - pts[k][1]) > tol || Math.abs(fp[k][2] - pts[k][2]) > tol) {
      return {
        ok: false,
        code: 'map_mismatch',
        message: `Map ${entry.map_id} ${entry.map_version} expected, loaded road differs at node n_${pts[k][0]}`,
        detail: { node: pts[k][0], expected: pts[k].slice(1), live: fp[k].slice(1) },
      };
    }
  }
  if (roadGraph.mismatches && roadGraph.mismatches.length) {
    return { ok: false, code: 'map_mismatch', message: `Map ${entry.map_id} ${entry.map_version} expected, live road differs from the committed graph`, detail: roadGraph.mismatches[0] };
  }
  return { ok: true };
}

/** Which registry map (if any) is live right now. */
export function identifyLiveMap(handles, roadGraph) {
  for (const m of CONTENT_MAPS) {
    const r = checkLiveMap(m, handles, roadGraph);
    if (r.ok) return { map_id: m.map_id, map_version: m.map_version };
  }
  return null;
}
