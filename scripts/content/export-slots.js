#!/usr/bin/env node
/**
 * Slot export + reachability CLI (PromptDrive spec, "Slot export" and
 * "Reachability"). Reads a committed road graph and writes slots.json next to
 * it: candidate POI positions beside the road that WorlDrive's placer
 * consumes without loading the map.
 *
 *   node scripts/content/export-slots.js maps/synth-town-01/2026.11/road-graph.json
 *     [--spacing-nodes 5] [--offset-m 9] [--clearance-m 40] [--max-turn-rad 0.6]
 *     [--skip-start-m 300] [--out path] [--check]
 *
 * The rules live in packages/world-plan/src/chain/slots.js, shared with the
 * map-chain builder. Each slot: slot_id, x, y, road_node_id, side (left/right
 * of travel), heading (rad, direction of travel), zone_type, arc_m (network
 * distance from the start node).
 *
 * Rural graphs (captured from the sim, e.g. synth-town-01):
 * - Slots keep `clearance-m` from junction-like features. The synthetic road
 *   is a single chain without intersections, so the features are bridge
 *   ends and tight bends (heading change over +-3 nodes above max-turn-rad).
 * - zone_type is null: the synthetic maps define no zones.
 *
 * Map-world graphs (a `world` pin; written by `npm run world:route` beside
 * route.json and corridor.json, worlds-plan.md WP17) get the map rules of
 * chain/content.js: clearance from the corridor's real junctions, no slot
 * where its sign would stand in a building, on another street or on the road,
 * and zone types from the world pack's land use. Their options are fixed
 * (MAP_SLOT_OPTIONS), so `npm run world:check` rebuilds the same file; the
 * rule flags apply to rural graphs only.
 *
 * Both:
 * - Reachability: the vehicle starts at the map's start node and drives
 *   forward along the chain; slots behind the start, or beyond the exported
 *   extent, are unreachable and are excluded from the export (not flagged).
 * - Deterministic: same graph + options -> byte-identical slots.json.
 *
 * --check re-derives slots.json and exits 1 if the committed file differs.
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const REPO = path.join(__dirname, '..', '..');
const worldPlan = (rel) => import(pathToFileURL(path.join(REPO, 'packages', 'world-plan', rel)).href);

const RULE_FLAGS = ['--spacing-nodes', '--offset-m', '--clearance-m', '--max-turn-rad', '--skip-start-m'];

function parseArgs(argv) {
  const o = { spacingNodes: 5, offsetM: 9, clearanceM: 40, maxTurnRad: 0.6, skipStartM: 300, out: null, check: false, graph: null, ruleFlags: [] };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const num = () => Number(argv[++k]);
    if (RULE_FLAGS.indexOf(a) >= 0) o.ruleFlags.push(a);
    if (a === '--spacing-nodes') o.spacingNodes = num();
    else if (a === '--offset-m') o.offsetM = num();
    else if (a === '--clearance-m') o.clearanceM = num();
    else if (a === '--max-turn-rad') o.maxTurnRad = num();
    else if (a === '--skip-start-m') o.skipStartM = num();
    else if (a === '--out') o.out = argv[++k];
    else if (a === '--check') o.check = true;
    else if (!o.graph) o.graph = a;
  }
  if (!o.graph) {
    console.error('usage: export-slots.js <road-graph.json> [options]');
    process.exit(2);
  }
  return o;
}

/** Slots of a map world's graph: rebuilt from corridor.json and the pinned world pack. */
async function mapSlots(graphPath, graph, graphText) {
  const { buildMapContent } = await worldPlan('src/chain/content.js');
  const { loadWorldDir } = await worldPlan('cli/io.js');
  const dir = path.dirname(graphPath);
  const corridorPath = path.join(dir, 'corridor.json');
  if (!fs.existsSync(corridorPath)) throw new Error(`${graphPath} pins world ${graph.world.id}@${graph.world.version}, but ${corridorPath} is missing`);
  const pack = loadWorldDir(path.join(REPO, 'worlds', String(graph.world.id), String(graph.world.version)));
  if (!pack.ok) throw new Error(`world ${graph.world.id}@${graph.world.version}: ${pack.message}`);
  if (pack.sha256 !== graph.world.sha256) throw new Error(`${graphPath} pins world ${graph.world.sha256}, the pack is ${pack.sha256}`);
  const built = buildMapContent({ world: pack.world, corridorText: fs.readFileSync(corridorPath, 'utf8') });
  if (!built.ok) throw new Error(`${built.code}: ${built.message}`);
  if (built.files['road-graph.json'] !== graphText) throw new Error(`${graphPath} differs from its corridor.json: run npm run world:route for this map`);
  return { out: built.slots, text: built.files['slots.json'] };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const graphText = fs.readFileSync(o.graph, 'utf8').replace(/\r\n/g, '\n');
  const graph = JSON.parse(graphText);
  let out;
  let text;
  if (graph.world) {
    if (o.ruleFlags.length) {
      console.error(`${o.graph} is a map world's graph: its slot rules are fixed (MAP_SLOT_OPTIONS); drop ${o.ruleFlags.join(', ')}`);
      process.exit(2);
    }
    ({ out, text } = await mapSlots(o.graph, graph, graphText));
  } else {
    const { exportSlots, slotsText } = await worldPlan('src/chain/slots.js');
    out = exportSlots(graph, o);
    text = slotsText(out);
  }
  const outPath = o.out || path.join(path.dirname(o.graph), 'slots.json');
  if (o.check) {
    const cur = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8').replace(/\r\n/g, '\n') : '';
    if (cur !== text) {
      console.error(`slots out of date: ${outPath}`);
      process.exit(1);
    }
    console.log(`slots up to date: ${outPath} (${out.slots.length} slots)`);
  } else {
    fs.writeFileSync(outPath, text);
    console.log(`Wrote ${outPath}: ${out.slots.length} slots, reachable ${out.reachable.from}..${out.reachable.to}, excluded ${JSON.stringify(out.excluded)}`);
  }
}

main().catch((e) => {
  console.error('export-slots: ' + (e && e.message ? e.message : e));
  process.exit(1);
});
