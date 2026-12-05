#!/usr/bin/env node
/**
 * Route through a world pack and build the map chain (worlds-plan.md §4.6, WP13).
 *
 *   node packages/world-plan/cli/build-route.js --world <id>@<ver> --map <id>@<ver>
 *        (--wp <waypoint> --wp <waypoint> [--wp ...] | --request <file.json>)
 *        [--hand left|right] [--turn-penalty <m>] [--snap-max <m>]
 *        [--root <dir>] [--out <dir>] [--force] [--dry-run] [--json]
 *
 * Reads worlds/<id>/<ver>/ under --root (default: the current directory),
 * finds the route (route/router.js), marches the corridor along it
 * (corridor/route-corridor.js) and writes maps/<mapId>/<ver>/route.json and
 * corridor.json (chain/chain.js) and the content layer's road-graph.json and
 * slots.json (chain/content.js), then prints the corridor report. A waypoint
 * is a vertex (`v11001`, `vertex:11001` or `11001`), a position `lat,lon`, or
 * a local position `xz:<x>,<z>` in metres (x east, z south); positions snap to
 * the nearest vertex the route can use. --request reads `{ waypoints,
 * options?, hand? }` from a file instead. An existing map whose route.json or
 * corridor.json differ is left alone unless --force is given; its content
 * files are derived from them and always rewritten.
 *
 * Exit code 0 = built, 1 = the route or corridor is rejected (the message
 * says why and where), 2 = usage.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildMapChain } from '../src/chain/chain.js';
import { buildMapContent } from '../src/chain/content.js';
import { UsageError, parseArgs, parseIdVersion, parseNumbers, loadWorldDir, writeFiles, compareDir, rel, bytes } from './io.js';

const USAGE =
  'usage: build-route.js --world <id>@<ver> --map <id>@<ver> (--wp <waypoint>... | --request <file.json>)\n' +
  '       [--hand left|right] [--turn-penalty <m>] [--snap-max <m>] [--root <dir>] [--out <dir>]\n' +
  '       [--force] [--dry-run] [--json]\n' +
  '  waypoint: v<vertex> | vertex:<id> | <id> | <lat>,<lon> | xz:<x>,<z>';

/** One --wp argument -> a router waypoint. */
function parseWaypoint(text) {
  const t = String(text).trim();
  let m = /^(?:v|vertex:)?(\d+)$/.exec(t);
  if (m) return { vertex: Number(m[1]) };
  if ((m = /^xz:(.*)$/.exec(t))) {
    const [x, z] = parseNumbers(m[1], 2, 'waypoint ' + t);
    return { x, z };
  }
  const [lat, lon] = parseNumbers(t, 2, 'waypoint ' + t + ' (v<vertex>, <lat>,<lon> or xz:<x>,<z>)');
  return { lat, lon };
}

function main(argv) {
  const { opts, rest } = parseArgs(argv, {
    world: 'string', map: 'string', wp: 'list', request: 'string', hand: 'string', 'turn-penalty': 'string', 'snap-max': 'string',
    root: 'string', out: 'string', force: 'bool', 'dry-run': 'bool', json: 'bool',
  });
  if (rest.length) throw new UsageError('unexpected argument ' + rest[0]);
  if (!opts.world || !opts.map) throw new UsageError('--world and --map are required');
  const world = parseIdVersion(opts.world, '--world');
  const map = parseIdVersion(opts.map, '--map');
  let request;
  if (opts.request) {
    if (opts.wp) throw new UsageError('give either --wp or --request, not both');
    try {
      request = JSON.parse(fs.readFileSync(opts.request, 'utf8'));
    } catch (e) {
      throw new UsageError('--request: ' + e.message);
    }
  } else {
    if (!opts.wp || opts.wp.length < 2) throw new UsageError('give at least two waypoints (--wp start --wp end)');
    request = { waypoints: opts.wp.map(parseWaypoint) };
  }
  if (request && typeof request === 'object') {
    request = Object.assign({}, request);
    const options = Object.assign({}, request.options);
    if (opts['turn-penalty'] != null) options.turnPenalty = Number(opts['turn-penalty']);
    if (opts['snap-max'] != null) options.snapMax = Number(opts['snap-max']);
    if (Object.keys(options).length) request.options = options;
    if (opts.hand) request.hand = opts.hand;
  }

  const root = path.resolve(opts.root || '.');
  const worldDir = path.join(root, 'worlds', world.id, world.version);
  const pack = loadWorldDir(worldDir);
  if (!pack.ok) return report(opts, { ok: false, code: pack.code, message: rel(root, worldDir) + ': ' + pack.message });

  const t0 = Date.now();
  const chain = buildMapChain({ world: pack.world, worldSha256: pack.sha256, map, request });
  if (!chain.ok) return report(opts, { ok: false, code: chain.code, message: chain.message, where: chain.where });
  const content = buildMapContent({ world: pack.world, corridorText: chain.files['corridor.json'] });
  const ms = Date.now() - t0;
  if (!content.ok) return report(opts, { ok: false, code: content.code, message: 'content files: ' + content.message });
  const files = Object.assign({}, chain.files, content.files);

  const out = path.resolve(root, opts.out || path.join('maps', map.id, map.version));
  let state = 'dry-run';
  if (!opts['dry-run']) {
    state = compareDir(out, chain.files);
    if (state === 'different' && !opts.force) {
      return report(opts, { ok: false, code: 'exists', message: rel(root, out) + ' already holds a different chain: pass --force to replace it' });
    }
    // The content files follow from the chain: written whenever they differ.
    const all = compareDir(out, files);
    if (all !== 'same') writeFiles(out, files);
    state = all === 'same' ? 'unchanged' : 'wrote';
  }
  const r = chain.route.route;
  const c = chain.corridor;
  const sl = content.slots;
  return report(opts, {
    ok: true,
    map: map.id + '@' + map.version,
    world: world.id + '@' + world.version,
    worldSha256: pack.sha256,
    dir: rel(root, out),
    state,
    ms,
    route: { arcs: r.arcs.length, length: r.length, turns: r.turns.length, snapped: r.snapped },
    corridor: {
      nodes: c.nodes,
      routeEndNode: c.routeEndNode,
      lanes: c.lanes.length,
      deco: c.deco.length,
      junctions: c.junctions.length,
      hand: c.hand,
    },
    report: c.report,
    content: { graphNodes: content.graph.nodes.length, slots: sl.slots.length, excluded: sl.excluded, zones: sl.zones.counts },
    warnings: chain.warnings,
    files: Object.fromEntries(Object.keys(files).map((n) => [n, Buffer.byteLength(files[n], 'utf8')])),
  });
}

function report(opts, r) {
  if (opts.json) {
    console.log(JSON.stringify(r, null, 2));
    return r.ok ? 0 : 1;
  }
  if (!r.ok) {
    console.log('error ' + r.code + ': ' + r.message);
    if (r.where) console.log('  where ' + JSON.stringify(r.where));
    return 1;
  }
  const p = r.report;
  const snapped = r.route.snapped.filter((s) => s.distance > 0);
  console.log(r.map + ' on ' + r.world + ' (pack ' + r.worldSha256.slice(0, 12) + '), built in ' + r.ms + ' ms');
  console.log('  route     ' + r.route.arcs + ' arcs, ' + r.route.length + ' m, ' + r.route.turns + ' turns (sharpest ' + p.sharpestTurn + ' deg)' +
    (snapped.length ? ', ' + snapped.map((s) => 'snapped ' + s.distance + ' m to ' + s.vertex).join(', ') : ''));
  console.log('  corridor  steer table ' + r.corridor.nodes + ' nodes, route ends at node ' + r.corridor.routeEndNode + ', ' + r.corridor.hand + '-hand, ' +
    p.corners + ' corners, min radius ' + p.minRadius + ' m, max |bT| ' + p.maxSteer);
  console.log('  tracking  ' + p.tracking.max + ' m at node ' + p.tracking.node + ', centre-line offset up to ' + p.offset.max + ' m at node ' + p.offset.node);
  console.log('  proximity hard ' + p.selfProximity.hard.violations + '/' + p.selfProximity.hard.checked +
    ', cosmetic ' + p.selfProximity.cosmetic.violations + '/' + p.selfProximity.cosmetic.checked + ' (violations / close pairs checked)');
  console.log('  stamps    ' + r.corridor.lanes + ' lane segments, ' + r.corridor.deco + ' decoration segments, ' + r.corridor.junctions + ' junctions');
  const ex = r.content.excluded;
  console.log('  content   road graph ' + r.content.graphNodes + ' nodes, ' + r.content.slots + ' slots (' +
    Object.entries(r.content.zones).map(([z, n]) => z + ' ' + n).join(', ') + '); left out ' + ex.clearance + ' near junctions, ' +
    Object.entries(ex.blocked).map(([why, n]) => n + ' at a ' + why).join(', '));
  for (const w of r.warnings) {
    console.log('  warning   ' + w.code + ': ' + (w.message || 'restriction ' + w.id + ' (' + w.type + ') ignored: ' + w.reason));
  }
  console.log((r.state === 'dry-run' ? 'dry run, not written: ' : r.state + ' ') + r.dir + '  (' +
    Object.entries(r.files).map(([n, b]) => n + ' ' + bytes(b)).join(', ') + ')');
  return 0;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (e) {
  if (e instanceof UsageError) {
    console.error('build-route: ' + e.message + '\n' + USAGE);
    process.exit(2);
  }
  console.error('build-route: ' + (e && e.stack ? e.stack : e));
  process.exit(1);
}
