// Content slots (PromptDrive content spec, "Slot export" and "Reachability";
// worlds-plan.md WP17): candidate POI positions beside a road graph's chain,
// which WorlDrive's placer consumes without loading the map. Pure: works on a
// road-graph object; scripts/content/export-slots.js and the map-chain
// builder (chain/content.js) do the I/O.
//
// Each slot: slot_id, x, y, road_node_id, side (left / right of travel, by
// geometry: left is -normal whatever the traffic hand), heading (rad, the
// direction of travel), zone_type (null unless the map has zones), arc_m
// (network distance from the start node).
//
// Rules:
// - Every `spacingNodes`-th node gets a slot on each side, `offsetM` metres
//   beyond the carriageway edge (half_width + offsetM from the centre line).
// - Slots keep `clearanceM` (along the road) from junction-like features:
//   bridge ends and tight bends (heading change over +-3 nodes above
//   `maxTurnRad`), plus any features the caller adds (a map world's real
//   junctions).
// - Reachability: the vehicle starts at the graph's start node and drives
//   forward along the chain; slots behind the start or beyond the exported
//   extent are unreachable and are excluded from the export (not flagged).
//   The first `skipStartM` metres are left free.
// - A caller may block single slots (`blockedAt`: a building, a side street
//   or another pass of the road where the sign would stand) and name their
//   zone type (`zoneAt`).
// - Deterministic: the same graph, options and context give byte-identical
//   text (slotsText).
//
// Without a context this is, rule for rule and byte for byte, the exporter
// that wrote maps/synth-town-01/2026.11/slots.json.

export const SLOTS_FORMAT = 'promptdrive-slots/1';

/** Options of the synthetic maps (scripts/content/export-slots.js defaults). */
export const SLOT_DEFAULTS = Object.freeze({ spacingNodes: 5, offsetM: 9, clearanceM: 40, maxTurnRad: 0.6, skipStartM: 300 });

function slotAngleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

const slotR2 = (v) => Math.round(v * 100) / 100;

/** First (start node) and last node index a vehicle can reach on the chain. */
export function slotReachableRange(graph) {
  const idx = (id) => parseInt(String(id).replace(/^n_/, ''), 10);
  const start = idx(graph.start_node || graph.nodes[0].id);
  const last = graph.nodes[graph.nodes.length - 1].i;
  return { start, last };
}

/**
 * Slots of a road graph. `opts` as SLOT_DEFAULTS (missing keys take the
 * defaults). `ctx` (optional) = {
 *   header       object: keys written after start_node (hand, world, ...)
 *   features     [arc_m, ...]: more junction-like features
 *   blockedAt(x, y, node, side)  a reason string when no sign may stand
 *                at slot (x, y), else null; counted per reason
 *   reasons      [reason, ...]: the reasons blockedAt may give, in the
 *                order excluded.blocked lists them
 *   zoneAt(x, y, node, side)     zone type of the slot, or null
 *   options      object: more options to record (after the standard ones)
 *   summary(out) object: written after excluded (counts, rules)
 * }
 * Returns the slots object (slotsText writes it).
 */
export function exportSlots(graph, opts, ctx) {
  const o = Object.assign({}, SLOT_DEFAULTS, opts || {});
  const c = ctx || null;
  const nodes = graph.nodes;
  const byI = new Map(nodes.map((n) => [n.i, n]));
  const { start, last } = slotReachableRange(graph);
  const startArc = byI.get(start).arc_m;

  // Junction-like features: bridge ends and tight bends, and the caller's.
  const features = [];
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k];
    const prev = nodes[k - 1];
    if (prev && !!prev.bridge !== !!n.bridge) features.push(n.arc_m);
    const a = nodes[k - 3];
    const b = nodes[k + 3];
    if (a && b && slotAngleDiff(b.heading, a.heading) > o.maxTurnRad) features.push(n.arc_m);
  }
  if (c && Array.isArray(c.features)) for (const f of c.features) features.push(f);
  features.sort((x, y) => x - y);
  const nearFeature = (arc) => {
    // binary search for the closest feature
    let lo = 0;
    let hi = features.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (features[mid] < arc) lo = mid + 1;
      else hi = mid;
    }
    const cand = [features[lo], features[lo - 1]].filter((v) => v != null);
    return cand.some((f) => Math.abs(f - arc) < o.clearanceM);
  };

  const slots = [];
  let excludedUnreachable = 0;
  let excludedClearance = 0;
  const blocked = {};
  if (c && Array.isArray(c.reasons)) for (const r of c.reasons) blocked[r] = 0;
  for (const n of nodes) {
    if (n.i % o.spacingNodes !== 0) continue;
    if (n.i < start || n.i > last) { excludedUnreachable += 2; continue; }
    if (n.arc_m - startArc < o.skipStartM) continue;
    if (n.bridge || nearFeature(n.arc_m)) { excludedClearance += 2; continue; }
    const d = n.half_width + o.offsetM;
    const [nx, nz] = n.normal;
    // Convention (traffic/nav): +lateral (visually LEFT of travel) is -normal.
    for (const [side, sgn] of [['left', -1], ['right', 1]]) {
      const x = slotR2(n.x + sgn * nx * d);
      const y = slotR2(n.y + sgn * nz * d);
      if (c && c.blockedAt) {
        const why = c.blockedAt(x, y, n, side);
        if (why) {
          blocked[why] = (blocked[why] || 0) + 1;
          continue;
        }
      }
      slots.push({
        slot_id: `s_${n.i}_${side === 'left' ? 'L' : 'R'}`,
        x,
        y,
        road_node_id: n.id,
        side,
        heading: n.heading,
        zone_type: c && c.zoneAt ? c.zoneAt(x, y, n, side) : null,
        arc_m: slotR2(n.arc_m - startArc),
      });
    }
  }
  const excluded = { unreachable: excludedUnreachable, clearance: excludedClearance };
  if (c && (c.blockedAt || c.reasons)) excluded.blocked = blocked;
  const options = { spacing_nodes: o.spacingNodes, offset_m: o.offsetM, clearance_m: o.clearanceM, max_turn_rad: o.maxTurnRad, skip_start_m: o.skipStartM };
  if (c && c.options) Object.assign(options, c.options);
  const out = {
    format: SLOTS_FORMAT,
    map_id: graph.map_id,
    map_version: graph.map_version,
    coord_system: 'map_local',
    start_node: graph.start_node,
  };
  if (c && c.header) Object.assign(out, c.header);
  out.reachable = { from: `n_${start}`, to: `n_${last}`, rule: 'forward along the chain from start_node' };
  out.options = options;
  out.excluded = excluded;
  if (c && c.summary) Object.assign(out, c.summary({ slots }));
  out.slots = slots;
  return out;
}

/** slots.json text: header keys one per line, then one slot per line. */
export function slotsText(out) {
  const head = Object.assign({}, out);
  delete head.slots;
  const lines = ['{'];
  for (const [k, v] of Object.entries(head)) lines.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(v) + ',');
  lines.push('  "slots": [');
  out.slots.forEach((s, i) => lines.push('    ' + JSON.stringify(s) + (i < out.slots.length - 1 ? ',' : '')));
  lines.push('  ]', '}');
  return lines.join('\n') + '\n';
}
