// Self-proximity check of a corridor (worlds-plan.md §5, Appendix A, WP9).
//
// The engine builds terrain only in cells along its one road, and a cell
// keeps the node of the pass that built it. A road that comes back within
// `distance` of itself before `minNodes` nodes have passed meets cells still
// shaped for its first pass: the terrain covers the road (Appendix E.8). Two
// rules follow (SELF_PROXIMITY in constants.js): closer than 40 m needs 120
// nodes in between (hard), closer than 70 m needs 320 (cosmetic: distant
// terrain may pop over the road).
//
// Nodes up to `localNodes` apart along the road are the same pass, not a
// return: by default ceil(distance / STEP), the nodes a straight road needs
// to cover the distance. That suits gentle roads (highway); corner-heavy
// kinds need a turn-aware exemption (WP13, WP18).
//
// This file is free of imports and I/O.

/**
 * nodes: array of { x, z } (index = node index - first), rule: { distance,
 * minNodes, localNodes? }, opts: { first = 0, step = 10, report = 10 }.
 * Returns { ok, checked, violations, worst: { i, j, d } | null, sample: [...],
 * nearest: { i, j, d } | null } where nearest is the closest pair that is not
 * the same pass, at any separation.
 */
export function checkSelfProximity(nodes, rule, opts) {
  const o = opts || {};
  const first = o.first || 0;
  const step = o.step || 10;
  const report = o.report == null ? 10 : o.report;
  const D = rule.distance;
  const D2 = D * D;
  const local = rule.localNodes != null ? rule.localNodes : Math.ceil(D / step);
  const cell = D;
  const grid = new Map();
  const key = (cx, cz) => cx * 73856093 + cz * 19349663;
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const k = key(Math.floor(p.x / cell), Math.floor(p.z / cell));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(n);
  }
  let violations = 0;
  let checked = 0;
  let worst = null;
  let nearest = null;
  const sample = [];
  for (let n = 0; n < nodes.length; n++) {
    const p = nodes[n];
    const cx = Math.floor(p.x / cell);
    const cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (let t = 0; t < list.length; t++) {
          const m = list[t];
          if (m - n <= local) continue;
          const q = nodes[m];
          const ex = q.x - p.x;
          const ez = q.z - p.z;
          const d2 = ex * ex + ez * ez;
          if (d2 >= D2) continue;
          checked += 1;
          const d = Math.sqrt(d2);
          if (!nearest || d < nearest.d) nearest = { i: first + n, j: first + m, d: d };
          if (m - n < rule.minNodes) {
            violations += 1;
            if (!worst || d < worst.d) worst = { i: first + n, j: first + m, d: d };
            if (sample.length < report) sample.push({ i: first + n, j: first + m, d: d });
          }
        }
      }
    }
  }
  return { ok: violations === 0, checked: checked, violations: violations, worst: worst, sample: sample, nearest: nearest };
}
