// Map chains: the route.json and corridor.json of `maps/<mapId>/<version>/`
// (worlds-plan.md §4.5, WP13). Pure: works on world objects and file texts;
// the CLI does the I/O.
//
// A map is one pinned chain: a world pack (by its SHA-256), a route request
// (waypoints, router options, traffic hand), the route found, and the
// corridor marched along it. route.json holds the request and the route,
// corridor.json what the engine needs (start pose, steer table, lane and
// decoration stamps, edges and junctions per node, a report) and pins
// route.json by its hash. Both are canonical JSON plus a newline, so a chain
// rebuilt from its route.json request must come out byte for byte the same:
// that is what `world:check` verifies. Bump WORLD_ROUTE_VERSION whenever the
// router or the corridor builder gives different output for the same input.

import { pkCanonicalJson, pkSha256Hex } from '../pack/hash.js';
import { WORLD_ID_RE, WORLD_VERSION_RE } from '../pack/pack.js';
import { createRouteGraph } from '../route/graph.js';
import { planRoute } from '../route/router.js';
import { buildRouteCorridor } from '../corridor/route-corridor.js';

export const MAP_ROUTE_FORMAT = 'prompt-drive/route';
export const MAP_CORRIDOR_FORMAT = 'prompt-drive/corridor';
export const MAP_CHAIN_FORMAT_VERSION = 1;

/** Version of the router and corridor builder; part of every chain. */
export const WORLD_ROUTE_VERSION = 1;

/** Files of a chain, in the order they are written. */
export const MAP_CHAIN_FILES = Object.freeze(['route.json', 'corridor.json']);

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

function fail(code, message, extra) {
  return Object.assign({ ok: false, code, message }, extra || {});
}

/** Canonical file text of a chain object. */
export function chainText(obj) {
  return pkCanonicalJson(obj) + '\n';
}

/**
 * Build a map chain. `input` = `{ world, worldSha256, map: { id, version },
 * request: { waypoints, options?, hand? } }` (`world` as importOsm or
 * decodeWorldPack return it; hand defaults to 'right'). Returns
 * `{ ok: true, files: { 'route.json', 'corridor.json' }, route, corridor,
 * warnings }` or `{ ok: false, code, message, where? }` with the router's and
 * corridor builder's codes, or `bad_request`.
 */
export function buildMapChain(input) {
  const inp = input || {};
  const world = inp.world;
  const map = inp.map || {};
  const req = inp.request || {};
  if (!world || !world.network || !world.areas || !world.projection) return fail('bad_request', 'a world (network, areas, projection) is required');
  if (typeof inp.worldSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(inp.worldSha256)) return fail('bad_request', 'worldSha256 must be the pack identity (64 hex digits)');
  if (typeof map.id !== 'string' || !WORLD_ID_RE.test(map.id)) return fail('bad_request', 'map id must match ' + WORLD_ID_RE);
  if (typeof map.version !== 'string' || !WORLD_VERSION_RE.test(map.version)) return fail('bad_request', 'map version must match ' + WORLD_VERSION_RE);
  if (!req || typeof req !== 'object') return fail('bad_request', 'request must be { waypoints, options?, hand? }');
  for (const k of Object.keys(req)) if (['waypoints', 'options', 'hand'].indexOf(k) < 0) return fail('bad_request', 'unknown request field "' + k + '"');
  const hand = req.hand == null ? 'right' : req.hand;
  if (hand !== 'left' && hand !== 'right') return fail('bad_request', 'hand must be "left" or "right"');

  const graph = createRouteGraph(world.network);
  const route = planRoute(graph, { waypoints: req.waypoints, options: req.options }, world.projection.origin);
  if (!route.ok) return route;
  const built = buildRouteCorridor(world, graph, route, { hand });
  if (!built.ok) return built;

  const onRoute = new Set(route.arcs.map((a) => a.from).concat(route.arcs.map((a) => a.to)));
  const restrictionWarnings = graph.warnings.filter((w) => {
    const r = world.network.restrictions.find((x) => x.id === w.id);
    return r && r.via.nodes.some((n) => onRoute.has(n));
  });
  const warnings = restrictionWarnings.concat(built.warnings);
  const worldPin = { id: world.id, version: world.version, sha256: inp.worldSha256 };
  const routeJson = {
    format: MAP_ROUTE_FORMAT,
    format_version: MAP_CHAIN_FORMAT_VERSION,
    map: { id: map.id, version: map.version },
    world: worldPin,
    builder: { name: '@hcis/world-plan', version: WORLD_ROUTE_VERSION },
    request: { waypoints: req.waypoints, options: route.options, hand },
    route: {
      arcs: route.arcs.map((a) => [a.id, a.dir]),
      vertices: [route.arcs[0].from].concat(route.arcs.map((a) => a.to)),
      snapped: route.waypoints.map((w) => ({ vertex: w.vertex, distance: r2(w.distance) })),
      length: r2(route.length),
      turns: route.turns.map((t) => [t.vertex, r1((t.angle * 180) / Math.PI)]),
    },
    warnings,
  };
  const routeText = chainText(routeJson);
  const corridorJson = Object.assign(
    {
      format: MAP_CORRIDOR_FORMAT,
      format_version: MAP_CHAIN_FORMAT_VERSION,
      map: { id: map.id, version: map.version },
      world: worldPin,
      route: pkSha256Hex(pkCanonicalJson(routeJson)),
      origin: world.projection.origin,
    },
    built.corridor,
  );
  return {
    ok: true,
    files: { 'route.json': routeText, 'corridor.json': chainText(corridorJson) },
    route: routeJson,
    corridor: corridorJson,
    warnings,
    build: built,
  };
}

/**
 * Rebuild a chain from its route.json and compare. `input` = `{ files:
 * { 'route.json', 'corridor.json' }, world, worldSha256 }`. Returns
 * `{ ok: true }` when both files come out byte for byte the same, else
 * `{ ok: false, code, message, files? }` with code `bad_chain` (route.json
 * unreadable or pinned to another world), `rebuild_failed` or `mismatch`.
 */
export function checkMapChain(input) {
  const f = (input && input.files) || {};
  let route;
  try {
    route = JSON.parse(f['route.json']);
  } catch (e) {
    return fail('bad_chain', 'route.json: ' + (typeof f['route.json'] === 'string' ? e.message : 'missing'));
  }
  if (!route || route.format !== MAP_ROUTE_FORMAT || route.format_version !== MAP_CHAIN_FORMAT_VERSION || !route.map || !route.world || !route.request) {
    return fail('bad_chain', 'route.json is not a ' + MAP_ROUTE_FORMAT + ' v' + MAP_CHAIN_FORMAT_VERSION + ' file');
  }
  if (route.world.sha256 !== input.worldSha256) {
    return fail('bad_chain', 'route.json pins world ' + route.world.id + '@' + route.world.version + ' ' + route.world.sha256 + ', but the pack is ' + input.worldSha256);
  }
  if (!route.builder || route.builder.version !== WORLD_ROUTE_VERSION) {
    return fail('mismatch', 'route.json was built by router v' + (route.builder && route.builder.version) + '; this is v' + WORLD_ROUTE_VERSION + ': rebuild the map', { files: ['route.json'] });
  }
  const built = buildMapChain({ world: input.world, worldSha256: input.worldSha256, map: route.map, request: route.request });
  if (!built.ok) return fail('rebuild_failed', built.code + ': ' + built.message);
  const differ = MAP_CHAIN_FILES.filter((name) => f[name] !== built.files[name]);
  if (differ.length) return fail('mismatch', differ.join(', ') + ' differ from a rebuild', { files: differ });
  return { ok: true };
}
