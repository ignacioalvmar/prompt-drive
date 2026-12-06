/**
 * World viewer, the pure part (world-viewer.html; no DOM, tested in Node).
 *
 * A decoded world pack (pack.js decodeWorldPack) as the viewer draws and
 * queries it: geometry in metres (x east, z south), grids for hit tests, the
 * OSM route of a chain and the engine road its corridor makes, and the route
 * builder the viewer runs in the page. Building a route uses chain.js
 * buildMapChain, as `world:route` does, in two passes: the clicked positions
 * are snapped by the router, then the chain is rebuilt on the snapped
 * vertices, so its files are byte for byte the ones the printed CLI command
 * writes.
 */
import { buildMapChain } from '../../packages/world-plan/src/chain/chain.js';
import { createProjection } from '../../packages/world-plan/src/projection.js';
import { runCorridor } from '../../packages/world-plan/src/recurrence.js';
import { ROUTE_DEFAULTS } from '../../packages/world-plan/src/route/router.js';

/** Grid cell (m) of the hit-test indexes. */
const CELL = 40;

/** Nodes of straight run-out drawn after a corridor's route end. */
export const RUNOUT_NODES = 30;

/** How a road class is drawn: colour, casing, minimum width (px) and draw order. */
export const ROAD_STYLES = {
  motorway: { color: '#e892a2', casing: '#c24e6b', min: 3, z: 9 },
  motorway_link: { color: '#e892a2', casing: '#c24e6b', min: 2, z: 8 },
  trunk: { color: '#f9b29c', casing: '#c84e2f', min: 3, z: 9 },
  trunk_link: { color: '#f9b29c', casing: '#c84e2f', min: 2, z: 8 },
  primary: { color: '#fcd6a4', casing: '#a06b00', min: 3, z: 7 },
  primary_link: { color: '#fcd6a4', casing: '#a06b00', min: 2, z: 6 },
  secondary: { color: '#f7fabf', casing: '#707d05', min: 2.5, z: 5 },
  secondary_link: { color: '#f7fabf', casing: '#707d05', min: 2, z: 4 },
  tertiary: { color: '#ffffff', casing: '#8f8f8f', min: 2.2, z: 3 },
  tertiary_link: { color: '#ffffff', casing: '#8f8f8f', min: 1.8, z: 3 },
  unclassified: { color: '#ffffff', casing: '#a8a8a8', min: 1.8, z: 2 },
  residential: { color: '#ffffff', casing: '#a8a8a8', min: 1.8, z: 2 },
  living_street: { color: '#ededed', casing: '#a8a8a8', min: 1.6, z: 2 },
  service: { color: '#ffffff', casing: '#bbbbbb', min: 1, z: 1 },
};
const ROAD_FALLBACK = { color: '#ffffff', casing: '#999999', min: 1.5, z: 0 };

/** Fill colours of the pack's zone kinds (areas.json). */
export const ZONE_COLORS = {
  residential: '#e3dfdb',
  commercial: '#f2dad9',
  industrial: '#ebdbe8',
  green: '#cdebb0',
  forest: '#add19e',
  rural: '#eef0d5',
  water: '#aad3df',
  other: '#e6e4dc',
};

export function roadStyle(cls) {
  return Object.prototype.hasOwnProperty.call(ROAD_STYLES, cls) ? ROAD_STYLES[cls] : ROAD_FALLBACK;
}

/** Colour modes for roads: what the import decided, or where each value came from. */
export const ROAD_COLOR_MODES = {
  cls: 'Road class',
  lanes: 'Lanes (both directions)',
  vmax: 'Speed limit',
  lanesSrc: 'Where the lane count came from',
  vmaxSrc: 'Where the speed limit came from',
  laneWSrc: 'Where the lane width came from',
  onewaySrc: 'Where one-way came from',
  routable: 'Routable or not',
};

const SRC_COLORS = { explicit: '#1b7f3b', derived: '#2f6fd0', heuristic: '#d0861b', default: '#8a8a8a', implied: '#7b4bc4' };
const LANE_COLORS = ['#b0b0b0', '#4daf4a', '#377eb8', '#984ea3', '#e41a1c', '#ff7f00', '#a65628'];
const VMAX_STOPS = [[10, '#7f2704'], [30, '#d94801'], [50, '#fd8d3c'], [70, '#41ab5d'], [100, '#2171b5'], [130, '#54278f']];

/** Legend rows [label, colour] of a colour mode (cls has none: the map style is its legend). */
export function roadLegend(mode) {
  if (mode === 'lanes') return LANE_COLORS.map((c, i) => [i === LANE_COLORS.length - 1 ? i + '+ lanes' : i + (i === 1 ? ' lane' : ' lanes'), c]);
  if (mode === 'vmax') return VMAX_STOPS.map(([v, c]) => ['≤ ' + v + ' km/h', c]);
  if (mode === 'routable') return [['routable', '#2f6fd0'], ['not routable', '#c0392b']];
  if (/Src$/.test(mode)) return Object.keys(SRC_COLORS).map((k) => [k, SRC_COLORS[k]]);
  return [];
}

/** Fill colour of an edge in a colour mode, or null for the class style. */
export function roadColor(e, mode) {
  if (!mode || mode === 'cls') return null;
  if (mode === 'lanes') return LANE_COLORS[Math.min(LANE_COLORS.length - 1, (e.lanesF || 0) + (e.lanesB || 0))];
  if (mode === 'vmax') {
    const v = Math.max(e.vmaxF || 0, e.vmaxB || 0);
    for (const [lim, c] of VMAX_STOPS) if (v <= lim) return c;
    return VMAX_STOPS[VMAX_STOPS.length - 1][1];
  }
  if (mode === 'routable') return e.routable ? '#2f6fd0' : '#c0392b';
  const src = e[mode];
  return SRC_COLORS[src] || '#cccccc';
}

function flatToPts(flat) {
  const pts = [];
  for (let k = 0; k + 1 < flat.length; k += 2) pts.push([flat[k] / 10, flat[k + 1] / 10]);
  return pts;
}

function bboxOf(rings) {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const ring of rings) {
    for (const [x, z] of ring) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  }
  return { x0, z0, x1, z1 };
}

function cellKey(i, j) {
  return i * 100003 + j;
}

function gridAdd(grid, bb, item) {
  const i0 = Math.floor(bb.x0 / CELL);
  const i1 = Math.floor(bb.x1 / CELL);
  const j0 = Math.floor(bb.z0 / CELL);
  const j1 = Math.floor(bb.z1 / CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const k = cellKey(i, j);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(item);
    }
  }
}

function gridNear(grid, x, z, r) {
  const out = new Set();
  const i0 = Math.floor((x - r) / CELL);
  const i1 = Math.floor((x + r) / CELL);
  const j0 = Math.floor((z - r) / CELL);
  const j1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const list = grid.get(cellKey(i, j));
      if (list) for (const it of list) out.add(it);
    }
  }
  return out;
}

function ringContains(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function polyContains(poly, x, z) {
  if (x < poly.bb.x0 || x > poly.bb.x1 || z < poly.bb.z0 || z > poly.bb.z1) return false;
  if (!ringContains(poly.outer, x, z)) return false;
  for (const h of poly.holes) if (ringContains(h, x, z)) return false;
  return true;
}

/** Closest point of segment a-b to p: { d2, t, x, z }. */
function segClosest(ax, az, bx, bz, px, pz) {
  const dx = bx - ax;
  const dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx;
  const z = az + t * dz;
  return { d2: (px - x) * (px - x) + (pz - z) * (pz - z), t, x, z };
}

/**
 * The viewer's model of a decoded pack (`pack` = decodeWorldPack's result:
 * { world, sha256 }). Geometry in metres.
 */
export function buildScene(pack) {
  const world = pack.world;
  const net = world.network;
  const projection = createProjection(world.projection.origin);

  const edges = net.edges.map((e, idx) => {
    const pts = flatToPts(e.geom);
    return { idx, e, pts, bb: bboxOf([pts]), style: roadStyle(e.cls) };
  });
  const edgeById = new Map(edges.map((ed) => [ed.e.id, ed]));
  const edgeGrid = new Map();
  for (const ed of edges) gridAdd(edgeGrid, ed.bb, ed);

  // Vertices with their degree and whether a routable edge uses them.
  const vertices = new Map();
  for (const v of net.vertices) vertices.set(v.id, { id: v.id, x: v.x / 10, z: v.z / 10, kind: v.kind || null, degree: 0, routable: false });
  for (const ed of edges) {
    for (const id of [ed.e.from, ed.e.to]) {
      const v = vertices.get(id);
      if (!v) continue;
      v.degree += 1;
      if (ed.e.routable) v.routable = true;
    }
  }

  const poly = (a) => {
    const outer = flatToPts(a.outer);
    const holes = (a.holes || []).map(flatToPts);
    return { a, outer, holes, bb: bboxOf([outer]) };
  };
  const buildings = world.areas.buildings.map(poly);
  const buildingGrid = new Map();
  for (const b of buildings) gridAdd(buildingGrid, b.bb, b);
  // Small zones on top: a park inside a residential area is the one you point at.
  const zones = world.areas.zones.map(poly).map((z) => Object.assign(z, { area: (z.bb.x1 - z.bb.x0) * (z.bb.z1 - z.bb.z0) }));
  const zonesBySize = zones.slice().sort((p, q) => q.area - p.area);

  const points = (net.points || []).map((p) => ({ p, x: p.x / 10, z: p.z / 10 }));
  const restrictions = (net.restrictions || [])
    .map((r) => {
      const via = r.via && r.via.nodes && r.via.nodes.length ? vertices.get(r.via.nodes[0]) : null;
      return via ? { r, x: via.x, z: via.z } : null;
    })
    .filter(Boolean);

  // Extent: the import's bbox when the manifest has one, else the data.
  let bounds = null;
  const src = world.source && world.source.bbox;
  if (src && [src.south, src.west, src.north, src.east].every(Number.isFinite)) {
    const sw = projection.toLocal(src.south, src.west);
    const ne = projection.toLocal(src.north, src.east);
    const nw = projection.toLocal(src.north, src.west);
    const se = projection.toLocal(src.south, src.east);
    bounds = {
      x0: Math.min(sw.x, nw.x),
      x1: Math.max(se.x, ne.x),
      z0: Math.min(nw.z, ne.z),
      z1: Math.max(sw.z, se.z),
      ring: [[nw.x, nw.z], [ne.x, ne.z], [se.x, se.z], [sw.x, sw.z]],
    };
  } else {
    const bb = bboxOf(edges.map((ed) => ed.pts));
    bounds = { x0: bb.x0, x1: bb.x1, z0: bb.z0, z1: bb.z1, ring: null };
  }

  return { world, sha256: pack.sha256, projection, edges, edgeById, edgeGrid, vertices, buildings, buildingGrid, zones, zonesBySize, points, restrictions, bounds };
}

/** The edge nearest (x, z) within maxDist metres: { ed, dist, x, z }, or null. */
export function nearestEdge(scene, x, z, maxDist) {
  let best = null;
  for (const ed of gridNear(scene.edgeGrid, x, z, maxDist)) {
    if (x < ed.bb.x0 - maxDist || x > ed.bb.x1 + maxDist || z < ed.bb.z0 - maxDist || z > ed.bb.z1 + maxDist) continue;
    const p = ed.pts;
    for (let k = 1; k < p.length; k++) {
      const c = segClosest(p[k - 1][0], p[k - 1][1], p[k][0], p[k][1], x, z);
      if (!best || c.d2 < best.d2) best = { ed, d2: c.d2, x: c.x, z: c.z };
    }
  }
  if (!best || best.d2 > maxDist * maxDist) return null;
  return { ed: best.ed, dist: Math.sqrt(best.d2), x: best.x, z: best.z };
}

/** The building at (x, z), or null. */
export function buildingAt(scene, x, z) {
  for (const b of gridNear(scene.buildingGrid, x, z, 0)) if (polyContains(b, x, z)) return b;
  return null;
}

/** The smallest zone at (x, z), or null. */
export function zoneAt(scene, x, z) {
  for (let i = scene.zonesBySize.length - 1; i >= 0; i--) {
    const zn = scene.zonesBySize[i];
    if (polyContains(zn, x, z)) return zn;
  }
  return null;
}

/** The vertex of a routable edge nearest (x, z) within maxDist: { v, dist }, or null. */
export function nearestRoutableVertex(scene, x, z, maxDist) {
  let best = null;
  for (const ed of gridNear(scene.edgeGrid, x, z, maxDist)) {
    if (!ed.e.routable) continue;
    for (const id of [ed.e.from, ed.e.to]) {
      const v = scene.vertices.get(id);
      if (!v) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d <= maxDist && (!best || d < best.dist)) best = { v, dist: d };
    }
  }
  return best;
}

/** Points [[x, z], ...] of a route.json's OSM route, in driving order. */
export function routeGeometry(scene, route) {
  const out = [];
  for (const [id, dir] of route.route.arcs) {
    const ed = scene.edgeById.get(id);
    if (!ed) continue;
    const pts = dir < 0 ? ed.pts.slice().reverse() : ed.pts;
    for (let k = out.length ? 1 : 0; k < pts.length; k++) out.push(pts[k]);
  }
  return out;
}

/** Expand [[count, value], ...] runs into one value per node. */
function expandRuns(runs) {
  const out = [];
  for (const [n, v] of runs || []) for (let i = 0; i < n; i++) out.push(v);
  return out;
}

/**
 * The engine road of a corridor.json: the nodes the car drives (pose0 and the
 * quantised steer table, replayed with the engine's recurrence), RUNOUT_NODES
 * of straight run-out after the route end, and the OSM edge under each node.
 */
export function corridorRoad(corridor) {
  const steer = expandRuns(corridor.steer.runs);
  const quant = corridor.steer.quant;
  const count = steer.length + RUNOUT_NODES;
  const nodes = runCorridor({ i: 0, x: corridor.pose0.x, z: corridor.pose0.z, a: corridor.pose0.a }, (k) => (k < steer.length ? steer[k] / quant : 0), count);
  const edgeIdx = expandRuns(corridor.edges.runs);
  const edgeAt = (k) => {
    const i = edgeIdx[k];
    if (i == null) return null;
    const [id, dir, name, ref, cls] = corridor.edges.list[i];
    return { id, dir, name, ref, cls };
  };
  // Arc length (m) along the engine road to each node.
  const along = [0];
  for (let k = 1; k < nodes.length; k++) along.push(along[k - 1] + Math.hypot(nodes[k].x - nodes[k - 1].x, nodes[k].z - nodes[k - 1].z));
  return {
    nodes,
    along,
    edgeAt,
    spawnNode: corridor.spawnNode,
    startNode: corridor.startNode,
    routeEndNode: corridor.routeEndNode,
    hand: corridor.hand,
  };
}

/** The node of a corridor road nearest (x, z) between `from` and `to`: { k, dist }. */
export function nearestNode(road, x, z, from, to) {
  let best = null;
  const a = Math.max(0, from == null ? 0 : from);
  const b = Math.min(road.nodes.length - 1, to == null ? road.nodes.length - 1 : to);
  for (let k = a; k <= b; k++) {
    const n = road.nodes[k];
    const d = Math.hypot(n.x - x, n.z - z);
    if (!best || d < best.dist) best = { k, dist: d };
  }
  return best;
}

/**
 * The engine places the car this many nodes after the first node it keeps
 * (DrivingController finalise(): head + 5): a fresh load stands it on the
 * corridor's spawnNode, `?node=N` on N + 5.
 */
export const ENGINE_SPAWN_OFFSET = 5;

/** `?node=` value that stands the car on node k, or null for the route's start. */
export function startNodeParam(road, k) {
  const n = k - ENGINE_SPAWN_OFFSET;
  return k > road.spawnNode && n > 0 ? n : null;
}

/** Default route options (the router's own). */
export const ROUTE_OPTION_DEFAULTS = { turnPenalty: ROUTE_DEFAULTS.turnPenalty, snapMax: ROUTE_DEFAULTS.snapMax };

/**
 * Route through a pack. `input` = `{ pack (decodeWorldPack's result), map:
 * { id, version }, waypoints: [{ x, z }, ...], hand, options: { turnPenalty,
 * snapMax } }`. Pass 1 lets the router snap the positions; pass 2 rebuilds on
 * the snapped vertices, as `world:route --wp v<id> ...` does. Returns
 * buildMapChain's result plus `request` (the CLI-equivalent request) and
 * `snapped` [{ vertex, distance }], or its failure.
 */
export function buildDraftChain(input) {
  const inp = input || {};
  const base = { world: inp.pack.world, worldSha256: inp.pack.sha256, map: inp.map };
  const options = Object.assign({}, inp.options);
  const first = buildMapChain(Object.assign({}, base, {
    request: { waypoints: inp.waypoints.map((w) => ({ x: Math.round(w.x * 10) / 10, z: Math.round(w.z * 10) / 10 })), options, hand: inp.hand },
  }));
  if (!first.ok) return first;
  const snapped = first.route.route.snapped;
  const request = { waypoints: snapped.map((s) => ({ vertex: s.vertex })), options, hand: inp.hand };
  const chain = buildMapChain(Object.assign({}, base, { request }));
  if (!chain.ok) return chain;
  return Object.assign(chain, { request, snapped: first.route.route.snapped });
}

/** The `world:route` command that writes the same chain under maps/<id>/<version>/. */
export function cliCommand(opts) {
  const o = opts || {};
  const parts = ['npm run world:route --', '--world ' + o.world, '--map ' + o.map];
  if (o.hand && o.hand !== 'right') parts.push('--hand ' + o.hand);
  const op = o.options || {};
  if (op.turnPenalty != null && op.turnPenalty !== ROUTE_DEFAULTS.turnPenalty) parts.push('--turn-penalty ' + op.turnPenalty);
  if (op.snapMax != null && op.snapMax !== ROUTE_DEFAULTS.snapMax) parts.push('--snap-max ' + op.snapMax);
  for (const w of o.waypoints || []) parts.push('--wp v' + w.vertex);
  return parts.join(' ');
}

/** A single-quoted JavaScript string literal. */
function jsQuote(text) {
  return "'" + String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
}

/** The WORLD_MAPS entry (src/world/registry.js) that pins a built chain. */
export function pinSnippet(opts) {
  const o = opts || {};
  return (
    "  '" + o.map + "': {\n" +
    '    label: ' + jsQuote(o.label || o.map) + ',\n' +
    "    hand: '" + o.hand + "',\n" +
    "    world: '" + o.world + "',\n" +
    "    worldSha256: '" + o.worldSha256 + "',\n" +
    "    routeSha256: '" + o.routeSha256 + "',\n" +
    "    corridorSha256: '" + o.corridorSha256 + "',\n" +
    '  },'
  );
}

/** Saved-progress keys (`<seed>_<scene>_<topo><suffix>_node`) of one world among `keys`. */
export function progressNodeKeys(keys, suffix) {
  const end = suffix + '_node';
  return keys.filter((k) => typeof k === 'string' && k.length > end.length && k.endsWith(end));
}
